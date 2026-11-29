<?php

namespace App\Ai\Planning;

use App\Ai\AiUsage;
use App\Ai\LlmException;
use App\Ai\LlmRouter;
use App\Models\DatePlan;
use App\Models\Place;
use App\Models\PlanStop;
use App\Models\User;
use App\Services\Plans\PlanService;
use Illuminate\Support\Collection;

/**
 * Replaces one stop: "swap", "cheaper", "closer", "romantic", "indoor", "outdoor".
 * Candidates come from our database (filtered for the action); the AI only picks and explains.
 */
class StopTweaker
{
    public const ACTIONS = ['swap', 'cheaper', 'closer', 'romantic', 'indoor', 'outdoor'];

    private const LABELS = [
        'swap' => 'a different place of a similar kind',
        'cheaper' => 'a cheaper place of a similar kind',
        'closer' => 'a place closer to the previous stop',
        'romantic' => 'a more romantic place',
        'indoor' => 'an indoor place (e.g. it might rain)',
        'outdoor' => 'an outdoor place',
    ];

    public function __construct(
        private readonly CandidateFinder $finder,
        private readonly RuleBasedPlanner $rules,
        private readonly LlmRouter $router,
        private readonly AiUsage $usage,
        private readonly PlanService $plans,
    ) {}

    /** @return array{planner: string, note: string|null} */
    public function tweak(PlanStop $stop, string $action, User $user): array
    {
        $plan = $stop->plan;
        $current = $stop->place_id ? Place::query()->withCoordinates()->find($stop->place_id) : null;
        $prev = $this->neighbour($plan, $stop, -1);
        $anchor = $prev ?? $current;
        if (! $anchor) {
            throw new PlanningException('Add a place to this plan first.');
        }

        $ctx = PlanningContext::for($plan, $user, [
            'lat' => $anchor->lat, 'lng' => $anchor->lng,
            'setting' => in_array($action, ['indoor', 'outdoor'], true) ? $action : null,
        ]);
        $candidates = $this->candidates($ctx, $plan, $current, $prev, $action);

        if ($candidates->isEmpty()) {
            throw new PlanningException(match ($action) {
                'cheaper' => 'No cheaper options nearby.',
                'closer' => 'This is already about as close as it gets.',
                default => 'No other good options nearby. Try a different change.',
            });
        }

        $started = microtime(true);
        $response = null;
        $note = null;
        $choice = null;

        if ($this->usage->remaining($user, 'tweak') > 0 && $this->router->available()) {
            $ai = $this->router->run(
                $this->system($ctx),
                $this->prompt($ctx, $current, $action, $candidates),
                ['type' => 'object', 'properties' => ['place_id' => ['type' => 'integer'], 'reason' => ['type' => 'string']], 'required' => ['place_id', 'reason']],
                function (array $data) use ($candidates, $ctx) {
                    $c = $candidates->firstWhere('id', (int) ($data['place_id'] ?? 0));
                    if (! $c) {
                        throw new LlmException('place_id is not in the list', 'invalid');
                    }

                    return [$c, mb_substr($ctx->personalize(trim((string) ($data['reason'] ?? ''))), 0, 300)];
                },
            );
            if ($ai) {
                [$choice, $reason] = $ai['result'];
                $response = $ai['response'];
            } else {
                $note = 'The AI is busy, so DateMate picked the best match itself.';
            }
        }

        if (! $choice) {
            $choice = $candidates->first();
            $reason = $this->rules->reason($ctx, $choice);
        }
        $this->usage->log($user, 'tweak', $response, (int) ((microtime(true) - $started) * 1000), $this->router->errors);

        $place = Place::find($choice->id);

        // Keep the plan's one-line summary in step with the swap.
        if ($current && $plan->ai_summary && str_contains($plan->ai_summary, $current->name)) {
            $plan->forceFill(['ai_summary' => str_replace($current->name, $place->name, $plan->ai_summary)])->save();
        }

        $stop->update([
            'place_id' => $place->id,
            'custom_name' => null,
            'duration_min' => $this->plans->defaultDuration($place),
            'est_cost' => $this->plans->defaultCost($place),
            'ai_reason' => $reason ?: $this->rules->reason($ctx, $choice),
        ]);
        $this->plans->refreshTravel($plan);
        $this->plans->cascadeFrom($plan, $stop->fresh());

        return ['planner' => $response?->provider ?? 'rules', 'note' => $note];
    }

    /** @return Collection<int, Candidate> best first */
    private function candidates(PlanningContext $ctx, DatePlan $plan, ?Place $current, ?Place $prev, string $action): Collection
    {
        $inPlan = $plan->stops()->pluck('place_id')->filter()->all();
        $all = $this->finder->find($ctx, radiusKm: $action === 'closer' ? 1.5 : 3, exclude: $inPlan, limit: 60);

        $kind = fn (Candidate|Place $p) => match (true) {
            in_array($p->category, CandidateFinder::FOOD, true) => 'food',
            in_array($p->category, CandidateFinder::LIGHT, true) => 'light',
            default => 'activity',
        };
        $sameKind = fn (Candidate $c) => ! $current || $kind($c) === $kind($current);
        $currentCost = $current ? (int) round((($current->price_min ?? 0) + ($current->price_max ?? 0)) / 2 / ($current->price_per === 'group' ? 2 : 1)) : PHP_INT_MAX;
        $currentKm = $current && $prev
            ? Candidate::kmBetween((float) $current->lat, (float) $current->lng, (float) $prev->lat, (float) $prev->lng)
            : PHP_FLOAT_MAX;

        $filtered = match ($action) {
            'cheaper' => $all->filter(fn (Candidate $c) => $sameKind($c) && $c->pricePp !== null && $c->costPp() < $currentCost),
            'closer' => $all->filter(fn (Candidate $c) => $sameKind($c) && $prev && $c->distanceKmTo((float) $prev->lat, (float) $prev->lng) < $currentKm),
            'romantic' => $all->filter(fn (Candidate $c) => in_array($c->category, CandidateFinder::ROMANTIC, true)),
            'indoor', 'outdoor' => $all,   // already filtered by setting
            default => $all->filter($sameKind),
        };

        return $filtered->sortByDesc('score')->take(12)->values();
    }

    private function neighbour(DatePlan $plan, PlanStop $stop, int $direction): ?Place
    {
        $query = $plan->stops()->whereNotNull('place_id');
        $other = $direction < 0
            ? $query->where('position', '<', $stop->position)->reorder('position', 'desc')->first()
            : $query->where('position', '>', $stop->position)->first();

        return $other ? Place::query()->withCoordinates()->find($other->place_id) : null;
    }

    private function system(PlanningContext $ctx): string
    {
        if (! $ctx->isCouple()) {
            [$who, $refer] = $ctx->mode === 'solo' || $ctx->partySize() === 1
                ? ['someone planning a solo outing', '"Person A" or "you"']
                : ['a group of friends', '"Person A", "Person B" and so on, or "you all"'];

            return "You help $who in the Philippines adjust one stop of their plan. Pick exactly one place from "
                .'the list by its #id that best matches the request and their interests. Never invent places. '
                ."The reason is 1–2 warm sentences about why they'll enjoy it, using $refer.";
        }

        return 'You help a couple in the Philippines adjust one stop of their date plan. Pick exactly one place from '
            .'the list by its #id that best matches the request and the couple\'s interests. Never invent places. '
            .'The reason is 1–2 warm sentences about why they\'ll enjoy it, using "Partner A", "Partner B" or "you both".';
    }

    private function prompt(PlanningContext $ctx, ?Place $current, string $action, Collection $candidates): string
    {
        $interests = collect($ctx->interests)->map(fn ($w, $who) => $ctx->label($who).' likes: '.implode(', ', array_keys($w)))->implode("\n");

        return implode("\n", [
            'Current stop: '.($current ? "{$current->name} (".config("places.categories.{$current->category}.label").')' : 'a custom stop'),
            'They want: '.self::LABELS[$action],
            "Vibe: {$ctx->vibeLabel()}",
            $interests,
            '',
            'Options (#id | name | type | price | setting | distance | hours | who it fits):',
            $candidates->map(fn (Candidate $c) => $c->promptLine($ctx->isCouple() ? 'Partner' : 'Person'))->implode("\n"),
        ]);
    }
}
