<?php

namespace App\Ai\Planning;

use App\Models\DatePlan;
use App\Models\User;

/**
 * Everything the planners need about one request. Partners are "A" (the person asking) and
 * "B"; real names never go into AI prompts and are swapped back in afterwards.
 */
final class PlanningContext
{
    /**
     * @param  array<string, array<string, int>>  $interests  ['A' => [slug => weight], 'B' => [...]]
     * @param  array<string, string>  $names  ['A' => 'Ana', 'B' => 'Ben']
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
    ) {}

    public static function for(DatePlan $plan, User $user, array $options): self
    {
        $partner = $user->couple()?->partnerOf($user);
        $people = array_filter(['A' => $user, 'B' => $partner]);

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
        );
    }

    public function hasPartner(): bool
    {
        return isset($this->interests['B']);
    }

    /** Budget per person in PHP, or null for no limit. */
    public function budgetPerPerson(): ?int
    {
        return $this->plan->budget_total !== null ? intdiv($this->plan->budget_total, 2) : null;
    }

    public function vibeLabel(): string
    {
        return ['', 'very chill', 'chill', 'balanced', 'adventurous', 'thrill-seeking'][max(1, min(5, $this->vibe))];
    }

    /** Swap "Partner A/B" (and "A"/"B" labels) for first names in text from the AI. */
    public function personalize(string $text): string
    {
        foreach ($this->names as $key => $name) {
            $text = preg_replace("/\\bPartner $key\\b/", $name, $text);
        }

        return $text;
    }
}
