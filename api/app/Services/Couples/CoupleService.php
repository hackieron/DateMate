<?php

namespace App\Services\Couples;

use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Linking people who plan together. A user has at most one partner (a couple of 2) and can be in
 * any number of circles (groups of up to Couple::GROUP_MAX, at most Couple::MAX_CIRCLES each).
 * Every plan picks its own audience, so being in circles never stops anyone planning solo or as a couple.
 */
class CoupleService
{
    // ---- Partner ---------------------------------------------------------------------------

    /**
     * A fresh invite for the user's partner, starting a one-person couple if needed. Any earlier
     * open invite is revoked so only one code works at a time.
     */
    public function createInvite(User $user): CoupleInvite
    {
        return DB::transaction(function () use ($user) {
            $couple = $user->couple();
            if ($couple?->isFull()) {
                throw new CoupleException('You are already linked with a partner.', 409);
            }

            if (! $couple) {
                $couple = Couple::create(['created_by' => $user->id, 'kind' => 'couple']);
                $couple->members()->attach($user->id, ['joined_at' => now()]);
            }

            return $this->freshInvite($couple, $user);
        });
    }

    /** Unlinks both partners. The couple row is kept (ended) for history. Circles aren't touched. */
    public function leave(User $user): void
    {
        DB::transaction(function () use ($user) {
            $couple = $user->couple();
            if (! $couple) {
                return;
            }

            if (! $couple->isLinked()) {
                $couple->delete();

                return;
            }

            $couple->invites()->open()->delete();
            $couple->members()->detach();
            $couple->forceFill(['ended_at' => now()])->save();
        });
    }

    // ---- Circles ---------------------------------------------------------------------------

    public function createCircle(User $user, string $name, ?string $emoji): Couple
    {
        return DB::transaction(function () use ($user, $name, $emoji) {
            $this->ensureRoomForCircle($user);
            $circle = Couple::create(['created_by' => $user->id, 'kind' => 'group', 'name' => $name, 'emoji' => $emoji]);
            $circle->members()->attach($user->id, ['joined_at' => now()]);
            $this->freshInvite($circle, $user);

            return $circle;
        });
    }

    /** A circle the user is in, or 404. */
    public function circleFor(User $user, int $id): Couple
    {
        return $user->circles()->whereKey($id)->first()
            ?? throw new CoupleException('That circle was not found.', 404);
    }

    /** A new code for a circle (any member can make one). The old code stops working. */
    public function circleInvite(User $user, int $id): CoupleInvite
    {
        return DB::transaction(function () use ($user, $id) {
            $circle = $this->circleFor($user, $id);
            if ($circle->isFull()) {
                throw new CoupleException('This circle is full.', 409);
            }

            return $this->freshInvite($circle, $user);
        });
    }

    /** Leaves one circle. The last person out deletes it; its plans stay with their creators. */
    public function leaveCircle(User $user, int $id): void
    {
        DB::transaction(function () use ($user, $id) {
            $circle = $this->circleFor($user, $id);
            $circle->members()->detach($user->id);

            if ($circle->memberCount() === 0) {
                $circle->delete();
            } elseif ($circle->created_by === $user->id) {
                // Someone has to be able to remove members: hand it to whoever joined first.
                $next = $circle->members()->orderByPivot('joined_at')->first();
                $circle->forceFill(['created_by' => $next->id])->save();
            }
        });
    }

    /** The circle's creator can remove someone else from it. */
    public function removeFromCircle(User $user, int $id, int $memberId): void
    {
        DB::transaction(function () use ($user, $id, $memberId) {
            $circle = $this->circleFor($user, $id);
            if ($circle->created_by !== $user->id) {
                throw new CoupleException('Only the person who runs this circle can remove people.', 403);
            }
            if ($memberId === $user->id) {
                throw new CoupleException('To leave your own circle, use "Leave circle".', 422);
            }
            if (! $circle->members()->whereKey($memberId)->exists()) {
                throw new CoupleException('That person is not in this circle.', 404);
            }
            $circle->members()->detach($memberId);
        });
    }

    // ---- Invites (both kinds) --------------------------------------------------------------

    /** Finds an open invite by its link token or its 6-digit code. */
    public function findOpen(string $tokenOrCode): ?CoupleInvite
    {
        $column = preg_match('/^\d{6}$/', $tokenOrCode) ? 'code' : 'token';

        return CoupleInvite::open()->where($column, $tokenOrCode)->with('inviter', 'couple')->first();
    }

    /** Joins the couple or circle behind an invite. */
    public function accept(User $user, string $tokenOrCode): Couple
    {
        return DB::transaction(function () use ($user, $tokenOrCode) {
            $invite = $this->findOpen($tokenOrCode);
            if (! $invite) {
                throw new CoupleException('This invite is wrong, expired or already used.', 422);
            }

            // Lock so two people can't take the last place at the same moment.
            $invite = CoupleInvite::whereKey($invite->id)->lockForUpdate()->first();
            $couple = Couple::whereKey($invite->couple_id)->lockForUpdate()->first();
            if ($invite->accepted_at) {
                throw new CoupleException('This invite was already used.', 422);
            }

            if ($couple->hasMember($user)) {
                throw new CoupleException($couple->isGroup()
                    ? "You're already in this circle."
                    : "That's your own invite. Send it to your partner instead.", 422);
            }

            if ($couple->ended_at || $couple->isFull()) {
                throw new CoupleException($couple->isGroup() ? 'This circle is full.' : 'This invite is no longer valid.', 422);
            }

            if ($couple->isGroup()) {
                $this->ensureRoomForCircle($user);
            } else {
                $own = $user->couple();
                if ($own?->isLinked()) {
                    throw new CoupleException('You are already linked with a partner.', 409);
                }
                // The joiner may have started their own empty couple by creating an invite.
                $own?->delete();
            }

            $couple->members()->attach($user->id, ['joined_at' => now()]);

            // A partner invite works once. A circle invite keeps working until the circle is full.
            if (! $couple->isGroup() || $couple->isFull()) {
                $invite->forceFill(['accepted_at' => now(), 'accepted_by' => $user->id])->save();
                $couple->invites()->open()->delete();
            }

            return $couple;
        });
    }

    private function freshInvite(Couple $couple, User $by): CoupleInvite
    {
        $couple->invites()->open()->delete();

        return $couple->invites()->create([
            'inviter_id' => $by->id,
            'code' => $this->uniqueCode(),
            'token' => Str::random(40),
            'expires_at' => now()->addHours(CoupleInvite::TTL_HOURS),
        ]);
    }

    private function ensureRoomForCircle(User $user): void
    {
        if ($user->circles()->count() >= Couple::MAX_CIRCLES) {
            throw new CoupleException('You can be in up to '.Couple::MAX_CIRCLES.' circles. Leave one first.', 409);
        }
    }

    private function uniqueCode(): string
    {
        do {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        } while (CoupleInvite::open()->where('code', $code)->exists());

        return $code;
    }
}
