<?php

namespace App\Ai\Planning;

use App\Ai\AiUsage;
use App\Ai\LlmException;
use App\Ai\LlmResponse;
use App\Ai\LlmRouter;
use App\Models\DatePlan;
use App\Models\User;
use App\Services\Plans\PlanService;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Builds a whole date plan: candidates from our database → one AI call to choose, order and
 * explain the stops (or the rule-based planner) → stops written and scheduled with real travel times.
 */
class PlanGenerator
{
    public function __construct(
        private readonly CandidateFinder $finder,
        private readonly RuleBasedPlanner $rules,
        private readonly LlmRouter $router,
        private readonly AiUsage $usage,
        private readonly PlanService $plans,
    ) {}

    /**
     * @return array{planner: string, note: string|null}
     *
     * @throws PlanningException when there's nothing suitable nearby
     */
    public function generate(DatePlan $plan, User $user, array $options): array
    {
        $ctx = PlanningContext::for($plan, $user, $options);
        $candidates = $this->finder->find($ctx);

        if ($candidates->count() < 2) {
            throw new PlanningException('Not enough spots match nearby. Try a bigger area, a higher budget, or "In or out".');
        }

        $started = microtime(true);
        $response = null;
        $note = null;

        if ($this->usage->remaining($user, 'plan') <= 0) {
            $note = "You've used today's AI plans, so this one was made with DateMate's built-in planner.";
        } elseif (! $this->router->available()) {
            $note = null;
        } else {
            $ai = $this->router->run($this->system(), $this->prompt($ctx, $candidates), $this->schema(),
                fn (array $data) => $this->validate($data, $ctx, $candidates));
            if ($ai) {
                $draft = $ai['result'];
                $response = $ai['response'];
            } else {
                $note = 'The AI planner is busy right now, so this plan was made with DateMate\'s built-in planner.';
            }
        }

        $draft ??= $this->rules->plan($ctx, $candidates);
        $this->usage->log($user, 'plan', $response, (int) ((microtime(true) - $started) * 1000), $this->router->errors);

        $this->apply($plan, $draft, $candidates);

        return ['planner' => $response?->provider ?? 'rules', 'note' => $note];
    }

    /** Replaces the plan's stops with the draft and schedules them. */
    private function apply(DatePlan $plan, PlanDraft $draft, Collection $candidates): void
    {
        DB::transaction(function () use ($plan, $draft) {
            $plan->stops()->delete();
            foreach ($draft->stops as $i => $stop) {
                $this->plans->addStop($plan, [
                    'place_id' => $stop['place_id'],
                    'duration_min' => $stop['duration_min'],
                    'ai_reason' => $stop['reason'],
                    'position' => $i,
                ]);
            }
            $this->plans->autoSchedule($plan);

            $plan->forceFill(['ai_summary' => $draft->summary, 'status' => 'planned'])->save();
            if ($draft->title && in_array($plan->title, ['Date night', ''], true)) {
                $plan->update(['title' => $draft->title]);
            }

            $existing = $plan->checklist()->pluck('label')->map(fn ($l) => mb_strtolower($l))->all();
            $pos = (int) $plan->checklist()->max('position');
            foreach ($draft->checklist as $item) {
                if (! in_array(mb_strtolower($item), $existing, true)) {
                    $plan->checklist()->create(['label' => $item, 'position' => ++$pos]);
                }
            }
        });
    }

    private function system(): string
    {
        return <<<'TXT'
        You are DateMate's date planner for couples in the Philippines. You build one realistic date
        itinerary from a list of real places. Rules:
        - Only use places from the list, by their #id. Never invent places.
        - Choose the requested number of stops, in the order the couple should visit them.
        - Keep stops close to each other and the total cost (per person × 2) within the budget.
        - Prefer places both partners enjoy; balance each partner's favorites; match the vibe.
        - If the date runs over lunch (11:30–13:30) or dinner (18:00–20:30), include a meal stop.
        - Prefer places marked "open at start time"; avoid ones that open later for the first stop.
        - Respect food needs (e.g. no pork, halal, vegetarian) when choosing food stops.
        - Each reason is 1–2 warm, specific sentences about why THIS couple will enjoy it. Refer to the
          partners as "Partner A" and "Partner B" (or "you both").
        - duration_min is how long to stay (15–240).
        - checklist: 2–5 short practical to-dos for this specific date (e.g. book a table, bring cash).
        - title: a short, cute plan name (max 40 characters). summary: one sentence about the date.
        TXT;
    }

    private function prompt(PlanningContext $ctx, Collection $candidates): string
    {
        $interests = collect($ctx->interests)->map(fn ($weights, $who) => "Partner $who likes: ".
            collect($weights)->map(fn ($w, $slug) => $slug.($w >= 2 ? ' (loves)' : ''))->implode(', '))->implode("\n");

        $budget = $ctx->plan->budget_total ? '₱'.number_format($ctx->plan->budget_total).' total for two' : 'no fixed budget';

        return implode("\n", array_filter([
            'Date: '.$ctx->plan->date->format('l, F j').', starting '.date('g:i A', strtotime($ctx->plan->start_time)),
            "Budget: $budget",
            "Getting around: {$ctx->plan->transport}",
            "Vibe: {$ctx->vibeLabel()}",
            $ctx->setting ? "Setting: {$ctx->setting} only" : null,
            $ctx->diet ? 'Food needs: '.implode(', ', $ctx->diet) : null,
            "Number of stops: {$ctx->stops}",
            $ctx->hasPartner() ? null : '(Planning for Partner A; their partner hasn\'t set interests yet.)',
            $interests,
            '',
            'Places (#id | name | type | price | setting | distance from area | hours | who it fits):',
            $candidates->map(fn (Candidate $c) => $c->promptLine())->implode("\n"),
        ], fn ($l) => $l !== null));
    }

    private function schema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'title' => ['type' => 'string'],
                'summary' => ['type' => 'string'],
                'stops' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'place_id' => ['type' => 'integer'],
                            'duration_min' => ['type' => 'integer'],
                            'reason' => ['type' => 'string'],
                        ],
                        'required' => ['place_id', 'duration_min', 'reason'],
                    ],
                ],
                'checklist' => ['type' => 'array', 'items' => ['type' => 'string']],
            ],
            'required' => ['title', 'summary', 'stops', 'checklist'],
        ];
    }

    /** Turns the AI's JSON into a draft, or rejects it with a reason the model can fix. */
    public function validate(array $data, PlanningContext $ctx, Collection $candidates): PlanDraft
    {
        $ids = $candidates->pluck('id')->all();
        $stops = [];

        foreach (array_values((array) ($data['stops'] ?? [])) as $s) {
            $id = (int) ($s['place_id'] ?? 0);
            if (! in_array($id, $ids, true)) {
                throw new LlmException("place_id $id is not in the list", 'invalid');
            }
            if (in_array($id, array_column($stops, 'place_id'), true)) {
                throw new LlmException("place_id $id is used twice", 'invalid');
            }
            $reason = trim((string) ($s['reason'] ?? ''));
            $stops[] = [
                'place_id' => $id,
                'duration_min' => max(15, min(240, (int) ($s['duration_min'] ?? 60))),
                'reason' => mb_substr($ctx->personalize($reason !== '' ? $reason : 'A great fit for you two.'), 0, 300),
            ];
        }

        if (count($stops) < 2 || count($stops) > $ctx->stops + 1) {
            throw new LlmException('choose exactly '.$ctx->stops.' stops', 'invalid');
        }

        return new PlanDraft(
            title: mb_substr(trim((string) ($data['title'] ?? '')), 0, 60) ?: null,
            summary: mb_substr($ctx->personalize(trim((string) ($data['summary'] ?? ''))), 0, 300),
            stops: $stops,
            checklist: collect((array) ($data['checklist'] ?? []))
                ->map(fn ($i) => mb_substr(trim((string) $i), 0, 80))->filter()->unique()->take(5)->values()->all(),
        );
    }
}
