<?php

namespace App\Services\Couples;

use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CoupleService
{
    /**
     * Creates a fresh invite for the user's couple, starting a one-person couple if needed.
     * Any earlier open invite is revoked so only one code works at a time.
     */
    public function createInvite(User $user): CoupleInvite
    {
        return DB::transaction(function () use ($user) {
            $couple = $user->couple();

            if ($couple?->isComplete()) {
                throw new CoupleException('You are already linked with a partner.', 409);
            }

            if (! $couple) {
                $couple = Couple::create(['created_by' => $user->id]);
                $couple->members()->attach($user->id, ['joined_at' => now()]);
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

        return CoupleInvite::open()->where($column, $tokenOrCode)->with('inviter')->first();
    }

    public function accept(User $user, string $tokenOrCode): Couple
    {
        return DB::transaction(function () use ($user, $tokenOrCode) {
            $invite = $this->findOpen($tokenOrCode);

            if (! $invite) {
                throw new CoupleException('This invite is wrong, expired or already used.', 422);
            }

            // Lock so two people can't accept the same invite at the same moment.
            $invite = CoupleInvite::whereKey($invite->id)->lockForUpdate()->first();
            if ($invite->accepted_at) {
                throw new CoupleException('This invite was already used.', 422);
            }

            if ($invite->inviter_id === $user->id) {
                throw new CoupleException("That's your own invite. Send it to your partner instead.", 422);
            }

            $own = $user->couple();
            if ($own?->isComplete()) {
                throw new CoupleException('You are already linked with a partner.', 409);
            }

            $couple = $invite->couple;
            if ($couple->ended_at || $couple->isComplete()) {
                throw new CoupleException('This invite is no longer valid.', 422);
            }

            // The joining partner may have started their own empty couple by creating an invite.
            $own?->delete();

            $couple->members()->attach($user->id, ['joined_at' => now()]);
            $invite->forceFill(['accepted_at' => now(), 'accepted_by' => $user->id])->save();
            $couple->invites()->open()->delete();

            return $couple;
        });
    }

    /** Unlinks both partners. The couple row is kept (ended) for history. */
    public function leave(User $user): void
    {
        DB::transaction(function () use ($user) {
            $couple = $user->couple();
            if (! $couple) {
                return;
            }

            $couple->invites()->open()->delete();

            if (! $couple->isComplete()) {
                $couple->delete();

                return;
            }

            $couple->members()->detach();
            $couple->forceFill(['ended_at' => now()])->save();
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
