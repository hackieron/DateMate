<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CoupleResource;
use App\Http\Resources\InviteResource;
use App\Http\Resources\UserResource;
use App\Models\UserPreference;
use App\Services\Couples\CoupleException;
use App\Services\Couples\CoupleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** The user's partner link. Circles (groups) are in CircleController; invites work for both. */
class CoupleController extends Controller
{
    public function __construct(private readonly CoupleService $couples) {}

    /** The signed-in user's couple, or {"couple": null}. */
    public function show(Request $request): JsonResponse
    {
        $couple = $request->user()->couple();

        return response()->json(['couple' => $couple ? new CoupleResource($couple) : null]);
    }

    public function update(Request $request): JsonResponse
    {
        $couple = $request->user()->couple() ?? throw new CoupleException('You are not linked with a partner yet.', 404);

        $couple->update($request->validate([
            'name' => ['nullable', 'string', 'max:60'],
            'anniversary' => ['nullable', 'date', 'before_or_equal:today'],
        ]));

        return response()->json(['couple' => new CoupleResource($couple)]);
    }

    public function invite(Request $request): InviteResource
    {
        return new InviteResource($this->couples->createInvite($request->user()));
    }

    /** Shows who sent an invite, and whether it's for a partner or a circle, before accepting. */
    public function preview(Request $request, string $tokenOrCode): JsonResponse
    {
        $invite = $this->couples->findOpen($tokenOrCode)
            ?? throw new CoupleException('This invite is wrong, expired or already used.', 404);
        $couple = $invite->couple;

        return response()->json([
            'inviter' => ['name' => $invite->inviter->name, 'avatar_url' => $invite->inviter->avatar_url],
            'is_own' => $invite->inviter_id === $request->user()->id,
            'kind' => $couple->kind,
            'name' => $couple->isGroup() ? $couple->name : null,
            'emoji' => $couple->isGroup() ? $couple->emoji : null,
            'member_count' => $couple->memberCount(),
            'already_member' => $couple->hasMember($request->user()),
            'expires_at' => $invite->expires_at->toIso8601String(),
        ]);
    }

    /** Joins a partner or a circle. Returns {kind, couple} or {kind, circle}. */
    public function accept(Request $request): JsonResponse
    {
        $data = $request->validate(['invite' => ['required', 'string', 'max:64']]);

        $couple = $this->couples->accept($request->user(), trim($data['invite']))->fresh();

        return response()->json([
            'kind' => $couple->kind,
            $couple->isGroup() ? 'circle' : 'couple' => new CoupleResource($couple),
        ]);
    }

    /** Who the user usually plans for: the default audience for new plans. */
    public function mode(Request $request): JsonResponse
    {
        $data = $request->validate(['mode' => ['required', Rule::in(UserPreference::PARTIES)]]);
        $user = $request->user();

        $user->preferences()->update(['party' => $data['mode']]);
        $user->unsetRelation('preferences');

        return response()->json(['user' => new UserResource($user)]);
    }

    public function leave(Request $request): JsonResponse
    {
        $this->couples->leave($request->user());

        return response()->json(['couple' => null]);
    }
}
