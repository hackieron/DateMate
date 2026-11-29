<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\DatePlan;
use App\Models\PlanChecklistItem;
use App\Models\PlanStop;
use App\Models\User;
use App\Services\Places\PriceResolver;
use App\Services\Plans\PlanBroadcaster;
use App\Services\Plans\PlanService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PlanController extends Controller
{
    public function __construct(
        private readonly PlanService $plans,
        private readonly PlanBroadcaster $broadcast,
    ) {}

    // ---- Plans -------------------------------------------------------------------------

    /** Upcoming first (soonest first), then past (most recent first). */
    public function index(Request $request): JsonResponse
    {
        $today = now(config('places.timezone'))->toDateString();
        $plans = DatePlan::visibleTo($request->user())->with('creator')->withCount([
            'stops',
            'stops as stops_done_count' => fn ($q) => $q->whereNotNull('completed_at'),
        ])->get();

        $row = fn (DatePlan $p) => [
            'id' => $p->id,
            'title' => $p->title,
            'date' => $p->date->toDateString(),
            'start_time' => substr($p->start_time, 0, 5),
            'status' => $p->status,
            'budget_total' => $p->budget_total,
            'stops' => $p->stops_count,
            'stops_done' => $p->stops_done_count,
            'created_by' => $p->creator->name,
        ];

        [$upcoming, $past] = $plans->partition(fn (DatePlan $p) => $p->date->toDateString() >= $today && $p->status !== 'done');

        return response()->json([
            'upcoming' => $upcoming->sortBy(fn ($p) => $p->date->toDateString().$p->start_time)->map($row)->values(),
            'past' => $past->sortByDesc(fn ($p) => $p->date->toDateString().$p->start_time)->map($row)->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->planRules(required: true));
        $user = $request->user();

        $plan = DatePlan::create([
            ...$data,
            'created_by' => $user->id,
            'transport' => $data['transport'] ?? $user->preferences?->transport ?? 'commute',
            'budget_total' => array_key_exists('budget_total', $data) ? $data['budget_total'] : $user->preferences?->budget_per_date,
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
        $plan->update($data);

        if (array_key_exists('transport', $data)) {
            $this->plans->refreshTravel($plan);
        }

        return $this->changed($request->user(), $plan);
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
        ]);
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

    /** Marks a stop done during the date, optionally with what was spent (for two). */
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
                ['amount_per_person' => (int) round($data['spent_total'] / 2), 'created_at' => now(), 'updated_at' => now()],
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
            'transport' => ['sometimes', Rule::in(DatePlan::TRANSPORT)],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ];
    }

    /** Responds with the fresh plan and tells the partner's app. */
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
