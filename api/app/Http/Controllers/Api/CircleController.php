<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CoupleResource;
use App\Http\Resources\InviteResource;
use App\Models\Couple;
use App\Models\DatePlan;
use App\Services\Couples\CoupleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Circles: named groups a user can create, join (many at once), rename and leave. */
class CircleController extends Controller
{
    public function __construct(private readonly CoupleService $couples) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $circles = $user->circles()->with('members.interests')->get();
        $today = now(config('places.timezone'))->toDateString();
        $upcoming = DatePlan::where('party_type', 'group')->whereIn('group_id', $circles->pluck('id'))
            ->where('date', '>=', $today)->where('status', '!=', 'done')
            ->selectRaw('group_id, COUNT(*) AS n')->groupBy('group_id')->pluck('n', 'group_id');

        return response()->json([
            'circles' => $circles->map(fn (Couple $c) => [
                ...(new CoupleResource($c))->resolve($request),
                'upcoming_plans' => (int) ($upcoming[$c->id] ?? 0),
            ])->values(),
            'max_circles' => Couple::MAX_CIRCLES,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(required: true));
        $circle = $this->couples->createCircle($request->user(), trim($data['name']), $data['emoji'] ?? null);

        return response()->json(['circle' => new CoupleResource($circle->fresh())], 201);
    }

    /** One circle, with its upcoming plans. */
    public function show(Request $request, int $id): JsonResponse
    {
        $circle = $this->couples->circleFor($request->user(), $id);
        $today = now(config('places.timezone'))->toDateString();
        $plans = DatePlan::where('party_type', 'group')->where('group_id', $id)
            ->where('date', '>=', $today)->where('status', '!=', 'done')
            ->with('creator:id,name')->orderBy('date')->orderBy('start_time')->limit(10)->get();

        return response()->json([
            'circle' => new CoupleResource($circle),
            'plans' => $plans->map(fn (DatePlan $p) => [
                'id' => $p->id,
                'title' => $p->title,
                'date' => $p->date->toDateString(),
                'start_time' => substr($p->start_time, 0, 5),
                'party_size' => $p->partySize(),
                'created_by' => $p->creator->name,
            ]),
        ]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $circle = $this->couples->circleFor($request->user(), $id);
        $data = $request->validate($this->rules(required: false));
        if (isset($data['name'])) {
            $data['name'] = trim($data['name']);
        }
        $circle->update($data);

        return response()->json(['circle' => new CoupleResource($circle->fresh())]);
    }

    public function invite(Request $request, int $id): InviteResource
    {
        return new InviteResource($this->couples->circleInvite($request->user(), $id));
    }

    public function leave(Request $request, int $id): JsonResponse
    {
        $this->couples->leaveCircle($request->user(), $id);

        return response()->json(['left' => true]);
    }

    public function removeMember(Request $request, int $id, int $userId): JsonResponse
    {
        $this->couples->removeFromCircle($request->user(), $id, $userId);

        return response()->json(['circle' => new CoupleResource($this->couples->circleFor($request->user(), $id))]);
    }

    private function rules(bool $required): array
    {
        return [
            'name' => [$required ? 'required' : 'sometimes', 'string', 'min:1', 'max:40'],
            'emoji' => ['sometimes', 'nullable', 'string', 'max:16'],
        ];
    }
}
