<?php

namespace App\Http\Controllers\Api;

use App\Ai\AiUsage;
use App\Ai\LlmRouter;
use App\Ai\Planning\PlanGenerator;
use App\Ai\Planning\StopTweaker;
use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\DatePlan;
use App\Models\PlanStop;
use App\Models\User;
use App\Services\Plans\PlanBroadcaster;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AiController extends Controller
{
    public function __construct(
        private readonly AiUsage $usage,
        private readonly PlanBroadcaster $broadcast,
    ) {}

    /** How many AI plans/tweaks are left today, and whether real AI is set up. */
    public function usage(Request $request, LlmRouter $router): JsonResponse
    {
        return response()->json([
            'ai_enabled' => $router->available() !== [],
            'plans_left' => $this->usage->remaining($request->user(), 'plan'),
            'tweaks_left' => $this->usage->remaining($request->user(), 'tweak'),
        ]);
    }

    /** Fills (or refills) a plan with AI-chosen stops around an area. */
    public function generate(Request $request, int $id, PlanGenerator $generator): JsonResponse
    {
        $plan = $this->plan($request->user(), $id);
        $options = $request->validate([
            'lat' => ['required', 'numeric', 'between:4,22'],     // the Philippines
            'lng' => ['required', 'numeric', 'between:116,127'],
            'radius_km' => ['nullable', 'numeric', 'between:0.5,30'],
            'stops' => ['nullable', 'integer', 'between:2,5'],
            'vibe' => ['nullable', 'integer', 'between:1,5'],
            'setting' => ['nullable', Rule::in(['indoor', 'outdoor', 'any'])],
        ], ['lat.between' => 'Pick an area in the Philippines.', 'lng.between' => 'Pick an area in the Philippines.']);

        $meta = $generator->generate($plan, $request->user(), $options);

        return $this->respond($request->user(), $plan, $meta);
    }

    public function tweak(Request $request, int $stopId, StopTweaker $tweaker): JsonResponse
    {
        $stop = PlanStop::findOrFail($stopId);
        $plan = $this->plan($request->user(), $stop->plan_id);
        $data = $request->validate(['action' => ['required', Rule::in(StopTweaker::ACTIONS)]]);

        $meta = $tweaker->tweak($stop, $data['action'], $request->user());

        return $this->respond($request->user(), $plan, $meta);
    }

    private function respond(User $user, DatePlan $plan, array $meta): JsonResponse
    {
        $plan = $plan->fresh();
        $this->broadcast->changed($plan, $user);

        return response()->json(['plan' => new PlanResource($plan), ...$meta]);
    }

    private function plan(User $user, int $id): DatePlan
    {
        $plan = DatePlan::find($id);
        abort_unless($plan && $plan->canBeAccessedBy($user), 404, 'Plan not found.');

        return $plan;
    }
}
