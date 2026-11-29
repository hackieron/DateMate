<?php

namespace App\Ai\Planning;

use Illuminate\Support\Collection;

/**
 * Free, instant planner used when no AI is configured, the daily AI limit is reached, or every
 * AI provider fails. Builds a classic date arc: something to do, a meal, then a sweet/chill finish.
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

        foreach ($arc as $slot) {
            $prev = end($chosen) ?: null;
            $pool = $candidates
                ->reject(fn (Candidate $c) => in_array($c->id, array_column($chosen, 'id'), true))
                // Don't repeat a category (two cafés in a row is a dull date).
                ->reject(fn (Candidate $c) => in_array($c->category, array_map(fn ($x) => $x->category, $chosen), true))
                ->filter(fn (Candidate $c) => $this->fitsSlot($c, $slot))
                ->filter(fn (Candidate $c) => $budgetLeft === null || $c->costPp() <= $budgetLeft);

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

        if (isset($c->fits['A'], $c->fits['B'])) {
            $shared = array_values(array_intersect($c->fits['A'], $c->fits['B']));
            $why = $shared
                ? 'You both '.($loves('A', $shared) && $loves('B', $shared) ? 'love' : 'enjoy')." {$label($shared)}."
                : "{$ctx->names['A']} likes {$label($c->fits['A'])} and {$ctx->names['B']} likes {$label($c->fits['B'])}.";
        } elseif ($c->fits) {
            $who = array_key_first($c->fits);
            $verb = $loves($who, $c->fits[$who]) ? 'love' : 'like';
            $why = ($ctx->hasPartner() ? "{$ctx->names[$who]} {$verb}s" : "You $verb")." {$label($c->fits[$who])}.";
        } elseif ($c->isFood()) {
            $why = 'A good spot to eat between stops.';
        } else {
            $why = 'Something new to try together.';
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

        return 'A '.$ctx->vibeLabel().' '.count($chosen)."-stop date: $route, all close to each other.";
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
