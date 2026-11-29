<?php

namespace App\Ai\Planning;

use Illuminate\Support\Collection;

/**
 * Free, instant planner used when no AI is configured, the daily AI limit is reached, or every
 * AI provider fails. Builds a classic arc (date, solo or group): something to do, a meal, then a sweet/chill finish.
 */
class RuleBasedPlanner
{
    /** Slot kinds per stop count. */
    private const ARCS = [
        2 => ['activity', 'food'],
        3 => ['activity', 'food', 'finish'],
        4 => ['activity', 'food', 'activity', 'finish'],
        5 => ['finish', 'activity', 'food', 'activity', 'finish'],
    ];

    /** Keep consecutive stops close together. */
    private const MAX_HOP_KM = 2.5;

    /** @param Collection<int, Candidate> $candidates */
    public function plan(PlanningContext $ctx, Collection $candidates): PlanDraft
    {
        $arc = self::ARCS[max(2, min(5, $ctx->stops))];
        $budgetLeft = $ctx->budgetPerPerson();
        $chosen = [];

        foreach ($arc as $i => $slot) {
            $prev = end($chosen) ?: null;
            $unused = $candidates->reject(fn (Candidate $c) => in_array($c->id, array_column($chosen, 'id'), true));
            if ($budgetLeft !== null) {
                $unused = $this->affordable($unused, $budgetLeft, count($arc) - $i - 1);
            }

            $pool = $this->poolFor($unused, $slot, $chosen);
            if ($pool->isEmpty()) {
                continue;
            }

            $near = $prev ? $pool->filter(fn (Candidate $c) => $c->distanceKmTo($prev->lat, $prev->lng) <= self::MAX_HOP_KM) : $pool;
            $pick = ($near->isNotEmpty() ? $near : $pool)
                ->sortByDesc(fn (Candidate $c) => $c->score - ($prev ? 0.4 * $c->distanceKmTo($prev->lat, $prev->lng) : 0))
                ->first();

            $chosen[] = $pick;
            if ($budgetLeft !== null) {
                $budgetLeft -= $pick->costPp();
            }
        }

        return new PlanDraft(
            title: null,
            summary: $this->summary($ctx, $chosen),
            stops: array_map(fn (Candidate $c) => ['place_id' => $c->id, 'duration_min' => null, 'reason' => $this->reason($ctx, $c)], $chosen),
            checklist: $this->checklist($ctx, $chosen),
        );
    }

    /**
     * What can be spent on this stop while still leaving enough for the cheapest spots to fill
     * the later ones. If the budget can't stretch to every stop, anything that fits now will do.
     */
    private function affordable(Collection $unused, float $budgetLeft, int $later): Collection
    {
        $now = $unused->filter(fn (Candidate $c) => $c->costPp() <= $budgetLeft);

        $leavesEnough = $now->filter(function (Candidate $c) use ($unused, $budgetLeft, $later) {
            $cheapest = $unused->reject(fn (Candidate $x) => $x->id === $c->id)
                ->map(fn (Candidate $x) => $x->costPp())->sort()->take($later);

            return $c->costPp() + $cheapest->sum() <= $budgetLeft;
        });

        return $leavesEnough->isNotEmpty() ? $leavesEnough : $now;
    }

    /**
     * The spots to choose from for one slot. The couple asked for a number of stops, so when
     * nothing matches the slot we relax what we're looking for rather than skip it.
     */
    private function poolFor(Collection $unused, string $slot, array $chosen): Collection
    {
        $used = array_map(fn (Candidate $c) => $c->category, $chosen);
        // Don't repeat a category (two cafés in a row is a dull date) while there's a choice.
        $fresh = $unused->reject(fn (Candidate $c) => in_array($c->category, $used, true));

        foreach ([
            fn () => $fresh->filter(fn (Candidate $c) => $this->fitsSlot($c, $slot)),
            fn () => $fresh->reject(fn (Candidate $c) => $c->isFood()),
            fn () => $unused->reject(fn (Candidate $c) => $c->isFood()),
            // A second meal is the last resort.
            fn () => $unused,
        ] as $choose) {
            if (($pool = $choose())->isNotEmpty()) {
                return $pool;
            }
        }

        return $unused;
    }

    private function fitsSlot(Candidate $c, string $slot): bool
    {
        return match ($slot) {
            'food' => $c->isFood(),
            'finish' => $c->isLight() || in_array($c->category, ['viewpoint', 'park', 'bar'], true),
            default => ! $c->isFood() && ! $c->isLight(),
        };
    }

    public function reason(PlanningContext $ctx, Candidate $c): string
    {
        $label = fn (array $slugs) => collect($slugs)->map(fn ($s) => $this->interestName($s))->implode(' & ');

        // "loves" only for interests picked as ♥ (weight 2+), otherwise "likes"/"enjoy".
        $loves = fn (string $who, array $slugs) => max(array_map(fn ($s) => $ctx->interests[$who][$s] ?? 0, $slugs) ?: [0]) >= 2;

        if (count($c->fits) > 2) {
            // A group: what most of the people it fits share, or just who it fits.
            $who = array_keys($c->fits);
            $shared = array_values(array_intersect(...array_values($c->fits)));
            $all = count($who) === count($ctx->interests);
            $names = $this->nameList(array_map(fn ($k) => $ctx->names[$k], $who));
            $why = $shared
                ? ($all ? 'You all enjoy' : "$names all enjoy")." {$label($shared)}."
                : "Something for $names.";
        } elseif (count($c->fits) === 2) {
            [$x, $y] = array_keys($c->fits);
            // "You both" for a couple; in a group, name the two it fits.
            $both = count($ctx->interests) === 2;
            $shared = array_values(array_intersect($c->fits[$x], $c->fits[$y]));
            $why = $shared
                ? ($both ? 'You both ' : "{$ctx->names[$x]} and {$ctx->names[$y]} both ").($loves($x, $shared) && $loves($y, $shared) ? 'love' : 'enjoy')." {$label($shared)}."
                : "{$ctx->names[$x]} likes {$label($c->fits[$x])} and {$ctx->names[$y]} likes {$label($c->fits[$y])}.";
        } elseif ($c->fits) {
            $who = array_key_first($c->fits);
            $verb = $loves($who, $c->fits[$who]) ? 'love' : 'like';
            $why = ($ctx->hasPartner() ? "{$ctx->names[$who]} {$verb}s" : "You $verb")." {$label($c->fits[$who])}.";
        } elseif ($c->isFood()) {
            $why = 'A good spot to eat between stops.';
        } else {
            $why = $ctx->hasPartner() || $ctx->partySize() > 1 ? 'Something new to try together.' : 'Something new to try.';
        }

        $extras = array_filter([
            $c->km <= 1 ? 'Close by' : null,
            $c->pricePp && $c->pricePp['max'] === 0 ? 'free' : null,
        ]);

        return trim($why.($extras ? ' '.ucfirst(implode(', ', $extras)).'.' : ''));
    }

    private function summary(PlanningContext $ctx, array $chosen): string
    {
        $names = array_map(fn (Candidate $c) => $c->name, $chosen);
        $route = count($names) > 1 ? implode(', ', array_slice($names, 0, -1)).' and '.end($names) : ($names[0] ?? 'a few spots');

        $kind = match (true) {
            $ctx->mode === 'solo' || $ctx->partySize() === 1 => 'solo outing',
            $ctx->mode === 'group' => 'group outing',
            default => 'date',
        };

        return 'A '.$ctx->vibeLabel().' '.count($chosen)."-stop $kind: $route, all close to each other.";
    }

    /** "Ana", "Ana and Ben", "Ana, Ben and Cy". */
    private function nameList(array $names): string
    {
        return count($names) > 1 ? implode(', ', array_slice($names, 0, -1)).' and '.end($names) : ($names[0] ?? '');
    }

    private function checklist(PlanningContext $ctx, array $chosen): array
    {
        $cats = array_map(fn (Candidate $c) => $c->category, $chosen);
        $items = [];
        if (array_intersect($cats, ['restaurant'])) {
            $items[] = 'Book a table';
        }
        if (array_intersect($cats, ['cinema', 'theater'])) {
            $items[] = 'Buy tickets in advance';
        }
        if (array_intersect(array_map(fn (Candidate $c) => $c->setting, $chosen), ['outdoor', 'both'])) {
            $items[] = 'Bring an umbrella';
        }
        if (in_array('beach', $cats, true)) {
            $items[] = 'Sunscreen and a towel';
        }
        if ($ctx->plan->transport === 'commute') {
            $items[] = 'Load your beep card / bring small bills';
        }

        return $items;
    }

    private function interestName(string $slug): string
    {
        static $names = null;
        $names ??= \App\Models\Interest::pluck('name', 'slug')->all();

        return $names[$slug] ?? str_replace('-', ' ', $slug);
    }
}
