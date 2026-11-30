<?php

namespace App\Http\Resources;

use App\Models\Place;
use App\Models\PlanStop;
use App\Services\Plans\PlanService;
use App\Services\Plans\PlanValidator;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Full plan for the plan screen: stops (with place info), checklist, issues, totals and route.
 *
 * @mixin \App\Models\DatePlan
 */
class PlanResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $this->loadMissing('creator', 'checklist');
        $stops = $this->stops()->with('place')->get();
        $this->setRelation('stops', $stops);

        // Places with coordinates, for the stop cards and the map.
        $places = Place::query()->withCoordinates()->whereIn('id', $stops->pluck('place_id')->filter())->get()->keyBy('id');
        PlaceResource::$now = null;
        PlaceResource::$favorites = [];
        PlaceResource::$photos = [];

        $validator = app(PlanValidator::class);
        $estimated = $validator->estimatedTotal($stops, $this->partySize());
        $spent = $stops->whereNotNull('spent_total')->sum('spent_total');

        return [
            'id' => $this->id,
            'title' => $this->title,
            'date' => $this->date->toDateString(),
            'start_time' => substr($this->start_time, 0, 5),
            'budget_total' => $this->budget_total,
            'party_size' => $this->partySize(),
            // Who it's for (solo, couple or a circle). Only the creator can change it.
            'party' => $this->audience(),
            'can_change_party' => $this->created_by === $request->user()?->id,
            'transport' => $this->transport,
            'status' => $this->status,
            'notes' => $this->notes,
            'ai_summary' => $this->ai_summary,
            'created_by' => ['id' => $this->creator->id, 'name' => $this->creator->name],
            'stops' => $stops->map(fn (PlanStop $s) => [
                'id' => $s->id,
                'position' => $s->position,
                'name' => $s->name(),
                'place' => $s->place_id && isset($places[$s->place_id]) ? (new PlaceResource($places[$s->place_id]))->resolve($request) : null,
                'start_time' => substr($s->start_time, 0, 5),
                'end_time' => app(PlanService::class)->time($s->endMinutes()),
                'duration_min' => $s->duration_min,
                'est_cost' => $s->est_cost,
                'travel_min' => $s->travel_min,
                'travel_m' => $s->travel_m,
                'notes' => $s->notes,
                'ai_reason' => $s->ai_reason,
                'completed_at' => $s->completed_at?->toIso8601String(),
                'completed_by' => $s->completed_by,
                'spent_total' => $s->spent_total,
            ])->values(),
            'checklist' => $this->checklist->map(fn ($c) => [
                'id' => $c->id,
                'label' => $c->label,
                'done' => $c->done_at !== null,
                'done_by' => $c->done_by,
            ])->values(),
            'totals' => [
                'estimated' => $estimated,
                'spent' => (int) $spent,
                'stops_done' => $stops->whereNotNull('completed_at')->count(),
                'stops' => $stops->count(),
                'end_time' => $stops->isEmpty() ? null : app(PlanService::class)->time($stops->max(fn (PlanStop $s) => $s->endMinutes())),
            ],
            'issues' => $validator->check($this->resource),
            'route' => app(PlanService::class)->routeGeometry($this->resource),
        ];
    }
}
