<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CoupleResource;
use App\Http\Resources\InviteResource;
use App\Services\Couples\CoupleException;
use App\Services\Couples\CoupleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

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
        $couple = $request->user()->couple() ?? throw new CoupleException('You are not in a couple yet.', 404);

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

    /** Shows who sent an invite before the user accepts it. */
    public function preview(Request $request, string $tokenOrCode): JsonResponse
    {
        $invite = $this->couples->findOpen($tokenOrCode)
            ?? throw new CoupleException('This invite is wrong, expired or already used.', 404);

        return response()->json([
            'inviter' => ['name' => $invite->inviter->name, 'avatar_url' => $invite->inviter->avatar_url],
            'is_own' => $invite->inviter_id === $request->user()->id,
            'expires_at' => $invite->expires_at->toIso8601String(),
        ]);
    }

    public function accept(Request $request): JsonResponse
    {
        $data = $request->validate(['invite' => ['required', 'string', 'max:64']]);

        $couple = $this->couples->accept($request->user(), trim($data['invite']));

        return response()->json(['couple' => new CoupleResource($couple->fresh())]);
    }

    public function leave(Request $request): JsonResponse
    {
        $this->couples->leave($request->user());

        return response()->json(['couple' => null]);
    }
}
