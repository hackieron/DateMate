<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\DatePlan;
use App\Models\Place;
use App\Models\PlanChecklistItem;
use App\Models\PlanStop;
use App\Models\User;
use App\Services\Places\PlacePhotos;
use App\Services\Places\PriceResolver;
use App\Services\Plans\PlanAudience;
use App\Services\Plans\PlanBroadcaster;
use App\Services\Plans\PlanService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PlanController extends Controller
{
    /** A leap year, first and last day included. */
    private const MAX_RANGE_DAYS = 366;

    private const RANGE_LIMIT = 500;

    private const PREVIEW_LIMIT = 6;

    public function __construct(
        private readonly PlanService $plans,
        private readonly PlanBroadcaster $broadcast,
        private readonly PlacePhotos $photos,
        private readonly PlanAudience $audience,
    ) {}

    // ---- Plans -------------------------------------------------------------------------

    /**
     * Never every plan at once.
     *
     * With `from` and `to` (at most a year): the plans dated in that range, oldest first.
     * Without: just the next few upcoming plans (soonest first) and the latest past ones.
     */
    public function index(Request $request): JsonResponse
    {
        $range = $request->validate([
            'from' => ['required_with:to', 'date_format:Y-m-d'],
            'to' => ['required_with:from', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $user = $request->user();

        if ($range) {
            if (Carbon::parse($range['from'])->diffInDays(Carbon::parse($range['to'])) >= self::MAX_RANGE_DAYS) {
                throw ValidationException::withMessages(['to' => 'Ask for a year or less at a time.']);
            }
            $plans = $this->listQuery($user)->whereBetween('date', [$range['from'], $range['to']])
                ->orderBy('date')->orderBy('start_time')->orderBy('id')->limit(self::RANGE_LIMIT + 1)->get();

            return response()->json([
                'plans' => $this->rows($user, $plans->take(self::RANGE_LIMIT)),
                'truncated' => $plans->count() > self::RANGE_LIMIT,
            ]);
        }

        $today = now(config('places.timezone'))->toDateString();
        $upcoming = $this->listQuery($user)->where('date', '>=', $today)->where('status', '!=', 'done')
            ->orderBy('date')->orderBy('start_time')->orderBy('id')->limit(self::PREVIEW_LIMIT)->get();
        $past = $this->listQuery($user)->where(fn ($q) => $q->where('date', '<', $today)->orWhere('status', 'done'))
            ->orderByDesc('date')->orderByDesc('start_time')->orderByDesc('id')->limit(self::PREVIEW_LIMIT)->get();

        return response()->json([
            'upcoming' => $this->rows($user, $upcoming),
            'past' => $this->rows($user, $past),
        ]);
    }

    private function listQuery(User $user): Builder
    {
        return DatePlan::visibleTo($user)
            ->with(['creator', 'group:id,name,emoji', 'stops:id,plan_id,place_id,position', 'stops.place:id,category'])
            ->withCount(['stops', 'stops as stops_done_count' => fn ($q) => $q->whereNotNull('completed_at')]);
    }

    /** Plans as list lines. Photos for all of them are looked up together. */
    private function rows(User $user, Collection $plans): array
    {
        $placeIds = $plans->flatMap(fn (DatePlan $p) => $p->stops->pluck('place_id'))->filter()->unique()->values()->all();
        $photos = $this->photos->covers($user, $placeIds);

        return $plans->map(function (DatePlan $p) use ($photos) {
            // The first stop with a photo, else the first spot's type, so its icon can be shown.
            $spots = $p->stops->filter(fn (PlanStop $s) => $s->place !== null);
            $stop = $spots->first(fn (PlanStop $s) => isset($photos[$s->place_id])) ?? $spots->first();

            return [
                'id' => $p->id,
                'title' => $p->title,
                'date' => $p->date->toDateString(),
                'start_time' => substr($p->start_time, 0, 5),
                'status' => $p->status,
                'budget_total' => $p->budget_total,
                'party_size' => $p->partySize(),
                'party' => $p->audience(),
                'stops' => $p->stops_count,
                'stops_done' => $p->stops_done_count,
                'created_by' => $p->creator->name,
                'cover' => $stop ? [
                    'category' => $stop->place->category,
                    'url' => $photos[$stop->place_id]['url'] ?? null,
                    'credit' => $photos[$stop->place_id]['credit'] ?? null,
                ] : null,
            ];
        })->values()->all();
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->planRules(required: true));
        $user = $request->user();

        $audience = $this->audience->resolve($user, $data);
        $plan = DatePlan::create([
            ...$data,
            ...$audience,
            'created_by' => $user->id,
            'transport' => $data['transport'] ?? $user->preferences?->transport ?? 'commute',
            'budget_total' => array_key_exists('budget_total', $data) ? $data['budget_total'] : $user->preferences?->budget_per_date,
            'party_size' => $data['party_size'] ?? $audience['party_size'] ?? $this->audience->sizeFor($audience),
        ]);

        $this->broadcast->changed($plan, $user);

        return response()->json(['plan' => new PlanResource($plan)], 201);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json(['plan' => new PlanResource($this->plan($request->user(), $id))]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $data = $request->validate([...$this->planRules(required: false), 'status' => ['sometimes', Rule::in(DatePlan::STATUSES)]]);
        $before = $plan->memberIds();
        $plan->update([...$data, ...$this->audience->resolve($request->user(), $data, $plan)]);

        if (array_key_exists('transport', $data)) {
            $this->plans->refreshTravel($plan);
        }

        // A new audience: people who lost the plan hear about it too, so it leaves their lists.
        $plan = $plan->fresh();
        $this->broadcast->changed($plan, $request->user(), 'updated', array_values(array_unique([...$before, ...$plan->memberIds()])));

        return response()->json(['plan' => new PlanResource($plan)]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $members = $plan->memberIds();
        $plan->delete();
        $this->broadcast->changed($plan, $request->user(), 'deleted', $members);

        return response()->json(['deleted' => true]);
    }

    /** Re-times all stops back to back. */
    public function autoSchedule(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $this->plans->autoSchedule($plan);

        return $this->changed($request->user(), $plan);
    }

    // ---- Stops ---------------------------------------------------------------------------

    public function addStop(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $data = $request->validate([
            'place_id' => ['nullable', 'integer', 'exists:places,id', 'required_without:custom_name'],
            'custom_name' => ['nullable', 'string', 'max:100', 'required_without:place_id'],
            'position' => ['nullable', 'integer', 'min:0'],
            'start_time' => ['nullable', 'date_format:H:i'],
            'duration_min' => ['nullable', 'integer', 'between:5,1440'],
            'est_cost' => ['nullable', 'integer', 'between:0,100000'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        if ($plan->stops()->count() >= 12) {
            return response()->json(['message' => 'A plan can have up to 12 stops.'], 422);
        }

        $this->plans->addStop($plan, $data);

        return $this->changed($request->user(), $plan, 201);
    }

    public function updateStop(Request $request, int $stopId): JsonResponse
    {
        [$plan, $stop] = $this->stop($request->user(), $stopId);
        $data = $request->validate([
            'start_time' => ['sometimes', 'date_format:H:i'],
            'duration_min' => ['sometimes', 'integer', 'between:5,1440'],
            'est_cost' => ['sometimes', 'nullable', 'integer', 'between:0,100000'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:500'],
            'custom_name' => ['sometimes', 'string', 'max:100'],
            // Swapping in a place the person picked themselves.
            'place_id' => ['sometimes', 'integer', 'exists:places,id'],
        ]);

        $placeId = (int) ($data['place_id'] ?? 0);
        unset($data['place_id']);
        if ($placeId && $placeId !== $stop->place_id) {
            // What happened at a finished stop, and what was spent there, belongs to that place.
            if ($stop->completed_at) {
                throw ValidationException::withMessages(['place_id' => 'Mark this stop not done before replacing it.']);
            }
            $this->plans->replacePlace($plan, $stop, Place::findOrFail($placeId));
            $stop->refresh();
        }
        $stop->update($data);

        return $this->changed($request->user(), $plan);
    }

    public function removeStop(Request $request, int $stopId): JsonResponse
    {
        [$plan, $stop] = $this->stop($request->user(), $stopId);
        $this->plans->removeStop($stop);

        return $this->changed($request->user(), $plan);
    }

    public function reorder(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $ids = $plan->stops()->pluck('id')->all();
        $data = $request->validate([
            'stop_ids' => ['required', 'array', 'size:'.count($ids)],
            'stop_ids.*' => ['integer', 'distinct', Rule::in($ids)],
        ]);
        $this->plans->reorder($plan, $data['stop_ids']);

        return $this->changed($request->user(), $plan);
    }

    /** Marks a stop done during the date, optionally with what was spent (for everyone going). */
    public function completeStop(Request $request, int $stopId, PriceResolver $prices): JsonResponse
    {
        [$plan, $stop] = $this->stop($request->user(), $stopId);
        $data = $request->validate(['spent_total' => ['nullable', 'integer', 'between:0,200000']]);
        $user = $request->user();

        $stop->forceFill([
            'completed_at' => now(),
            'completed_by' => $user->id,
            'spent_total' => $data['spent_total'] ?? $stop->spent_total,
        ])->save();

        // Real spending is the best price data there is: count it as this user's report.
        if ($stop->place && isset($data['spent_total'])) {
            DB::table('place_price_reports')->updateOrInsert(
                ['place_id' => $stop->place_id, 'user_id' => $user->id],
                ['amount_per_person' => (int) round($data['spent_total'] / $plan->partySize()), 'created_at' => now(), 'updated_at' => now()],
            );
            $prices->refresh($stop->place);
        }

        $this->syncStatus($plan);

        return $this->changed($user, $plan);
    }

    public function uncompleteStop(Request $request, int $stopId): JsonResponse
    {
        [$plan, $stop] = $this->stop($request->user(), $stopId);
        $stop->forceFill(['completed_at' => null, 'completed_by' => null])->save();
        $this->syncStatus($plan);

        return $this->changed($request->user(), $plan);
    }

    // ---- Live directions -----------------------------------------------------------------

    /** The way from the caller's current position to a stop. A POST, so the position stays out of URLs. */
    public function directions(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $data = $request->validate([
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lng' => ['required', 'numeric', 'between:-180,180'],
            'stop_id' => ['required', 'integer'],
        ]);
        $stop = $plan->stops()->with('place')->find($data['stop_id']);
        abort_unless($stop, 404, 'Stop not found.');
        if (! $stop->place) {
            throw ValidationException::withMessages(['stop_id' => 'That stop has no place on the map.']);
        }

        return response()->json([
            'directions' => $this->plans->directions($plan, $stop, ['lat' => (float) $data['lat'], 'lng' => (float) $data['lng']]),
        ]);
    }

    // ---- Checklist -----------------------------------------------------------------------

    public function addChecklistItem(Request $request, int $id): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $data = $request->validate(['label' => ['required', 'string', 'max:200']]);

        if ($plan->checklist()->count() >= 50) {
            return response()->json(['message' => 'That checklist is full (50 items).'], 422);
        }
        $plan->checklist()->create([
            'label' => $data['label'],
            'position' => (int) $plan->checklist()->max('position') + 1,
        ]);

        return $this->changed($request->user(), $plan, 201);
    }

    public function updateChecklistItem(Request $request, int $itemId): JsonResponse
    {
        [$plan, $item] = $this->checklistItem($request->user(), $itemId);
        $data = $request->validate([
            'label' => ['sometimes', 'string', 'max:200'],
            'done' => ['sometimes', 'boolean'],
        ]);

        if (isset($data['label'])) {
            $item->label = $data['label'];
        }
        if (array_key_exists('done', $data)) {
            $item->done_at = $data['done'] ? ($item->done_at ?? now()) : null;
            $item->done_by = $data['done'] ? $request->user()->id : null;
        }
        $item->save();

        return $this->changed($request->user(), $plan);
    }

    public function removeChecklistItem(Request $request, int $itemId): JsonResponse
    {
        [$plan, $item] = $this->checklistItem($request->user(), $itemId);
        $item->delete();

        return $this->changed($request->user(), $plan);
    }

    // ---- Helpers ---------------------------------------------------------------------------

    private function planRules(bool $required): array
    {
        $req = $required ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'max:100'],
            'date' => [$req, 'date_format:Y-m-d'],
            'start_time' => [$req, 'date_format:H:i'],
            'budget_total' => ['sometimes', 'nullable', 'integer', 'between:0,1000000'],
            'party_size' => ['sometimes', 'integer', 'between:1,'.DatePlan::MAX_PARTY],
            ...PlanAudience::rules(),
            'transport' => ['sometimes', Rule::in(DatePlan::TRANSPORT)],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ];
    }

    /** Responds with the fresh plan and tells the others' apps. */
    private function changed(User $user, DatePlan $plan, int $status = 200): JsonResponse
    {
        $plan = $plan->fresh();
        $this->broadcast->changed($plan, $user);

        return response()->json(['plan' => new PlanResource($plan)], $status);
    }

    private function syncStatus(DatePlan $plan): void
    {
        $done = $plan->stops()->whereNotNull('completed_at')->count();
        $total = $plan->stops()->count();
        $plan->update(['status' => $total > 0 && $done === $total ? 'done' : ($done > 0 ? 'in_progress' : 'planned')]);
    }

    /** 404 (not 403) for plans outside the couple, so ids don't leak. */
    private function plan(User $user, int $id): DatePlan
    {
        $plan = DatePlan::find($id);
        abort_unless($plan && $plan->canBeAccessedBy($user), 404, 'Plan not found.');

        return $plan;
    }

    /** @return array{DatePlan, PlanStop} */
    private function stop(User $user, int $stopId): array
    {
        $stop = PlanStop::with('place')->findOrFail($stopId);

        return [$this->plan($user, $stop->plan_id), $stop];
    }

    /** @return array{DatePlan, PlanChecklistItem} */
    private function checklistItem(User $user, int $itemId): array
    {
        $item = PlanChecklistItem::findOrFail($itemId);

        return [$this->plan($user, $item->plan_id), $item];
    }
}
