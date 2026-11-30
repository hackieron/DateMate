<?php

namespace App\Ai\Planning;

use App\Models\DatePlan;
use App\Models\User;

/**
 * Everything the planners need about one request. People are "A" (the person asking), then
 * "B", "C"… for their partner or the rest of their group. Real names never go into AI prompts;
 * they're called "Partner A/B" (couples) or "Person A/B/C…" (solo and groups), and the names are
 * swapped back in afterwards.
 */
final class PlanningContext
{
    /**
     * @param  array<string, array<string, int>>  $interests  ['A' => [slug => weight], 'B' => [...]]
     * @param  array<string, string>  $names  ['A' => 'Ana', 'B' => 'Ben']
     * @param  string  $mode  solo | couple | group
     */
    public function __construct(
        public readonly DatePlan $plan,
        public readonly float $lat,
        public readonly float $lng,
        public readonly float $radiusKm,
        public readonly int $stops,
        public readonly int $vibe,
        public readonly ?string $setting,
        public readonly array $interests,
        public readonly array $names,
        public readonly array $diet,
        public readonly string $mode = 'couple',
    ) {}

    public static function for(DatePlan $plan, User $user, array $options): self
    {
        // Whoever the plan is for: just the asker, them and their partner, or the circle's members.
        $others = match ($plan->party_type) {
            'solo' => [],
            'group' => $plan->group?->members()->whereKeyNot($user->id)->orderByPivot('joined_at')->orderBy('users.id')->get()->all() ?? [],
            default => array_filter([$user->partner()]),
        };
        $people = [];
        foreach ([$user, ...$others] as $i => $person) {
            $people[chr(ord('A') + $i)] = $person;
        }

        $interests = array_map(
            fn (User $u) => $u->interests()->get()->mapWithKeys(fn ($i) => [$i->slug => (int) $i->pivot->weight])->all(),
            $people,
        );
        $prefs = $user->preferences;
        $diet = collect($people)->flatMap(fn (User $u) => $u->preferences?->diet ?? [])->unique()->values()->all();

        return new self(
            plan: $plan,
            lat: (float) $options['lat'],
            lng: (float) $options['lng'],
            radiusKm: (float) ($options['radius_km'] ?? min(10, $prefs?->max_travel_km ?? 5)),
            stops: (int) ($options['stops'] ?? 3),
            vibe: (int) ($options['vibe'] ?? $prefs?->vibe ?? 3),
            setting: in_array($options['setting'] ?? null, ['indoor', 'outdoor'], true) ? $options['setting'] : null,
            interests: $interests,
            names: array_map(fn (User $u) => strtok($u->name, ' '), $people),
            diet: $diet,
            mode: $plan->party_type ?? 'couple',
        );
    }

    /** Someone else's interests are known too (a linked partner or group). */
    public function hasPartner(): bool
    {
        return count($this->interests) > 1;
    }

    public function isCouple(): bool
    {
        return $this->mode === 'couple';
    }

    /** How many people the plan is for (can be more than the people using the app). */
    public function partySize(): int
    {
        return $this->plan->partySize();
    }

    /** "Partner A" for couples, "Person A" otherwise. */
    public function label(string $who): string
    {
        return ($this->isCouple() ? 'Partner ' : 'Person ').$who;
    }

    /** What the AI should call this outing and the people on it. */
    public function outing(): string
    {
        return match (true) {
            $this->mode === 'solo' || $this->partySize() === 1 => 'a solo outing for one person',
            $this->mode === 'group' => 'a group outing for '.$this->partySize().' friends',
            default => 'a date for a couple',
        };
    }

    /** Budget per person in PHP, or null for no limit. */
    public function budgetPerPerson(): ?int
    {
        return $this->plan->budget_total !== null ? intdiv($this->plan->budget_total, $this->partySize()) : null;
    }

    public function vibeLabel(): string
    {
        return ['', 'very chill', 'chill', 'balanced', 'adventurous', 'thrill-seeking'][max(1, min(5, $this->vibe))];
    }

    /** Swap "Partner A" / "Person B" labels for first names in text from the AI. */
    public function personalize(string $text): string
    {
        foreach ($this->names as $key => $name) {
            $text = preg_replace("/\\b(?:Partner|Person) $key\\b/", $name, $text);
        }

        return $text;
    }
}
