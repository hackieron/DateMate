<?php

namespace App\Services\Plans;

use App\Models\DatePlan;
use App\Models\Place;
use App\Models\PlanStop;
use Illuminate\Support\Facades\DB;

class PlanService
{
    public function __construct(private readonly RoutingService $routing) {}

    /**
     * Adds a stop at the end (or at $position), timed to start right after the previous one.
     *
     * @param  array{place_id?: int|null, custom_name?: string|null, position?: int|null, start_time?: string|null, duration_min?: int|null, est_cost?: int|null, notes?: string|null}  $data
     */
    public function addStop(DatePlan $plan, array $data): PlanStop
    {
        return DB::transaction(function () use ($plan, $data) {
            $place = isset($data['place_id']) ? Place::find($data['place_id']) : null;
            $count = $plan->stops()->count();
            $position = min($data['position'] ?? $count, $count);

            // Make room.
            $plan->stops()->where('position', '>=', $position)->increment('position');

            $stop = $plan->stops()->create([
                'place_id' => $place?->id,
                'custom_name' => $place ? null : ($data['custom_name'] ?? 'Stop'),
                'position' => $position,
                'start_time' => $data['start_time'] ?? $plan->start_time,
                'duration_min' => $data['duration_min'] ?? $this->defaultDuration($place),
                'est_cost' => array_key_exists('est_cost', $data) ? $data['est_cost'] : $this->defaultCost($place),
                'notes' => $data['notes'] ?? null,
                'ai_reason' => $data['ai_reason'] ?? null,
            ]);

            $this->refreshTravel($plan);

            if (! isset($data['start_time'])) {
                $this->fitStop($plan, $stop->fresh());
            }

            return $stop->fresh('place');
        });
    }

    /**
     * Puts another place in a stop's slot. How long, the cost and the travel times follow the new
     * place, and the plan's one-line summary keeps naming what's really in it.
     */
    public function replacePlace(DatePlan $plan, PlanStop $stop, Place $place, ?string $reason = null): void
    {
        DB::transaction(function () use ($plan, $stop, $place, $reason) {
            $old = $stop->place;
            if ($old && $plan->ai_summary && str_contains($plan->ai_summary, $old->name)) {
                $plan->forceFill(['ai_summary' => str_replace($old->name, $place->name, $plan->ai_summary)])->save();
            }

            $stop->update([
                'place_id' => $place->id,
                'custom_name' => null,
                'duration_min' => $this->defaultDuration($place),
                'est_cost' => $this->defaultCost($place),
                'ai_reason' => $reason,
            ]);
            $stop->unsetRelation('place');
            $this->refreshTravel($plan);
            $this->cascadeFrom($plan, $stop->fresh());
        });
    }

    /** @param list<int> $stopIds full list in the new order */
    public function reorder(DatePlan $plan, array $stopIds): void
    {
        DB::transaction(function () use ($plan, $stopIds) {
            foreach (array_values($stopIds) as $i => $id) {
                $plan->stops()->whereKey($id)->update(['position' => $i]);
            }
            $this->refreshTravel($plan);
        });
    }

    public function removeStop(PlanStop $stop): void
    {
        DB::transaction(function () use ($stop) {
            $plan = $stop->plan;
            $stop->delete();
            $plan->stops()->where('position', '>', $stop->position)->decrement('position');
            $this->refreshTravel($plan);
        });
    }

    /** Re-times every stop back to back from the plan's start, including travel time. */
    public function autoSchedule(DatePlan $plan): void
    {
        $this->refreshTravel($plan);
        $t = $this->minutes($plan->start_time);

        foreach ($plan->stops()->get() as $i => $stop) {
            if ($i > 0) {
                $t = $this->roundUp($t + (int) $stop->travel_min);
            }
            $stop->update(['start_time' => $this->time($t)]);
            $t += $stop->duration_min;
        }
    }

    /**
     * After a stop changed: start it right after the previous one, then push later stops back
     * only where they'd now overlap (times the couple set by hand are otherwise kept).
     */
    public function cascadeFrom(DatePlan $plan, PlanStop $changed): void
    {
        $this->fitStop($plan, $changed);

        $prevEnd = $changed->fresh()->endMinutes();
        foreach ($plan->stops()->where('position', '>', $changed->position)->get() as $stop) {
            $earliest = $this->roundUp($prevEnd + (int) $stop->travel_min);
            if ($stop->startMinutes() < $earliest) {
                $stop->update(['start_time' => $this->time($earliest)]);
            }
            $prevEnd = $stop->fresh()->endMinutes();
        }
    }

    /** Recomputes travel time from each stop's previous located stop. */
    public function refreshTravel(DatePlan $plan): void
    {
        $stops = $plan->stops()->with('place')->get();
        $located = $stops->filter(fn (PlanStop $s) => $s->place !== null)->values();

        $points = $located->map(fn (PlanStop $s) => $this->point($s->place))->all();
        $route = $this->routing->route($points, $plan->transport);

        foreach ($stops as $stop) {
            $idx = $located->search(fn (PlanStop $s) => $s->id === $stop->id);
            $leg = $idx !== false && $idx > 0 ? $route['legs'][$idx - 1] ?? null : null;
            $stop->forceFill([
                'travel_min' => $leg['minutes'] ?? ($stop->position > 0 ? 0 : null),
                'travel_m' => $leg['meters'] ?? null,
            ])->save();
        }
    }

    /** Route line through the located stops, for the map. */
    public function routeGeometry(DatePlan $plan): ?array
    {
        $located = $plan->stops->filter(fn (PlanStop $s) => $s->place !== null)->values();
        $points = $located->map(fn (PlanStop $s) => $this->point($s->place))->all();

        $route = $this->routing->route($points, $plan->transport);
        if (! $route['geometry']) {
            return null;
        }

        // Each leg says which stops it joins, and where it sits in the line (start/end indexes).
        $legs = array_map(fn (array $leg, int $i) => [
            'from_stop' => $located[$i]->id,
            'to_stop' => $located[$i + 1]->id,
            ...$leg,
        ], $route['legs'], array_keys($route['legs']));

        return [
            ...$route['geometry'],
            'source' => $route['source'],
            // Why some legs are straight lines (null when every leg follows streets).
            'problem' => $route['problem'],
            'problem_text' => $route['problem'] ? RoutingService::PROBLEMS[$route['problem']] : null,
            'legs' => $legs,
        ];
    }

    /**
     * The way from where someone is now to one stop, for live directions. Nothing about their
     * position is stored.
     *
     * @param  array{lat: float, lng: float}  $from
     */
    public function directions(DatePlan $plan, PlanStop $stop, array $from): array
    {
        $route = $this->routing->route([$from, $this->point($stop->place)], $plan->transport, private: true);
        $leg = $route['legs'][0];

        return [
            'to_stop' => $stop->id,
            'mode' => $leg['mode'],
            'minutes' => $leg['minutes'],
            'meters' => $leg['meters'],
            'source' => $leg['source'],
            'steps' => $leg['steps'],
            'coordinates' => $route['geometry']['coordinates'],
            'problem_text' => $route['problem'] ? RoutingService::PROBLEMS[$route['problem']] : null,
        ];
    }

    public function point(Place $place): array
    {
        if (! isset($place->lat)) {
            $place = Place::query()->withCoordinates()->find($place->id);
        }

        return ['lat' => (float) $place->lat, 'lng' => (float) $place->lng];
    }

    /** Starts a new stop right after the one before it. */
    private function fitStop(DatePlan $plan, PlanStop $stop): void
    {
        // reorder(): the relation is already sorted ascending; we want the closest earlier stop.
        $prev = $plan->stops()->where('position', '<', $stop->position)->reorder('position', 'desc')->first();
        $start = $prev
            ? $this->roundUp($prev->endMinutes() + (int) $stop->travel_min)
            : $this->minutes($plan->start_time);

        $stop->update(['start_time' => $this->time($start)]);
    }

    public function defaultDuration(?Place $place): int
    {
        return $place ? config("places.durations.{$place->category}", config('places.default_duration')) : 30;
    }

    /** Midpoint of the price range, per person. */
    public function defaultCost(?Place $place): ?int
    {
        if (! $place || $place->price_min === null) {
            return null;
        }
        $mid = (int) round(($place->price_min + $place->price_max) / 2);

        return $place->price_per === 'group' ? (int) round($mid / 2) : $mid;
    }

    public function minutes(string $time): int
    {
        [$h, $m] = explode(':', $time);

        return (int) $h * 60 + (int) $m;
    }

    /** HH:MM, wrapping past midnight. */
    public function time(int $minutes): string
    {
        $minutes = (($minutes % 1440) + 1440) % 1440;

        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    private function roundUp(int $minutes): int
    {
        return (int) ceil($minutes / 5) * 5;
    }
}
