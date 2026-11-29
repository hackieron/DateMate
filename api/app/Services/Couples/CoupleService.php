<?php

namespace App\Services\Couples;

use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Linking people who plan together: a couple (2) or a group (up to Couple::GROUP_MAX).
 * Solo users have no couple row at all.
 */
class CoupleService
{
    /**
     * Creates a fresh invite for the user's couple or group, starting a one-person one (of the kind
     * the user picked) if needed. Any earlier open invite is revoked so only one code works at a time.
     */
    public function createInvite(User $user): CoupleInvite
    {
        return DB::transaction(function () use ($user) {
            $couple = $user->couple();
            $mode = $user->mode();

            if ($mode === 'solo' && ! $couple) {
                throw new CoupleException('You plan solo. Switch to couple or group to invite people.', 409);
            }

            if ($couple?->isFull()) {
                throw new CoupleException($couple->isGroup() ? 'Your group is full.' : 'You are already linked with a partner.', 409);
            }

            if (! $couple) {
                $couple = Couple::create(['created_by' => $user->id, 'kind' => $mode]);
                $couple->members()->attach($user->id, ['joined_at' => now()]);
            } elseif (! $couple->isLinked() && $couple->kind !== $mode) {
                // Still alone in it: follow the kind the user picked since.
                $couple->update(['kind' => $mode]);
            }

            $couple->invites()->open()->delete();

            return $couple->invites()->create([
                'inviter_id' => $user->id,
                'code' => $this->uniqueCode(),
                'token' => Str::random(40),
                'expires_at' => now()->addHours(CoupleInvite::TTL_HOURS),
            ]);
        });
    }

    /** Finds an open invite by its link token or its 6-digit code. */
    public function findOpen(string $tokenOrCode): ?CoupleInvite
    {
        $column = preg_match('/^\d{6}$/', $tokenOrCode) ? 'code' : 'token';

        return CoupleInvite::open()->where($column, $tokenOrCode)->with('inviter', 'couple')->first();
    }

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

            if ($invite->inviter_id === $user->id || $couple->members()->whereKey($user->id)->exists()) {
                throw new CoupleException("That's your own invite. Send it to the people you plan with instead.", 422);
            }

            $own = $user->couple();
            if ($own?->isLinked()) {
                throw new CoupleException($own->isGroup()
                    ? 'You are already in a group. Leave it first to join another.'
                    : 'You are already linked with a partner.', 409);
            }

            if ($couple->ended_at || $couple->isFull()) {
                throw new CoupleException('This invite is no longer valid.', 422);
            }

            // The joiner may have started their own empty couple or group by creating an invite.
            $own?->delete();

            $couple->members()->attach($user->id, ['joined_at' => now()]);
            $user->preferences()->update(['party' => $couple->kind]);

            // A couple invite works once. A group invite keeps working until the group is full.
            if (! $couple->isGroup() || $couple->isFull()) {
                $invite->forceFill(['accepted_at' => now(), 'accepted_by' => $user->id])->save();
                $couple->invites()->open()->delete();
            }

            return $couple;
        });
    }

    /**
     * Leaving a couple unlinks both partners. Leaving a group removes only the user; the rest carry
     * on. An ended couple row is kept for history.
     */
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

            if ($couple->isGroup()) {
                $couple->members()->detach($user->id);

                return;
            }

            $couple->invites()->open()->delete();
            $couple->members()->detach();
            $couple->forceFill(['ended_at' => now()])->save();
        });
    }

    /**
     * Switches who the user plans for. While linked, a couple can grow into a group, and a group of
     * two can become a couple; going solo means leaving first.
     */
    public function setMode(User $user, string $mode): void
    {
        DB::transaction(function () use ($user, $mode) {
            $couple = $user->couple();

            if ($couple?->isLinked()) {
                if ($mode === 'solo') {
                    throw new CoupleException($couple->isGroup()
                        ? 'Leave your group first to plan solo.'
                        : 'Unlink from your partner first to plan solo.', 409);
                }
                if ($mode === 'couple' && $couple->memberCount() > 2) {
                    throw new CoupleException('A couple is two people. This group has more.', 409);
                }
                $couple->update(['kind' => $mode]);
                if ($mode === 'couple') {
                    // A couple has one open invite at most, and it's not needed once both are in.
                    $couple->invites()->open()->delete();
                }
            } elseif ($couple) {
                // Waiting alone: a different choice drops the pending invite.
                if ($mode !== $couple->kind) {
                    $couple->delete();
                }
            }

            foreach ($couple?->isLinked() ? $couple->members : [$user] as $member) {
                $member->preferences()->update(['party' => $mode]);
            }
        });
    }

    private function uniqueCode(): string
    {
        do {
            $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        } while (CoupleInvite::open()->where('code', $code)->exists());

        return $code;
    }
}
