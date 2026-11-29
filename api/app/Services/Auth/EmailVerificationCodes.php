<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Notifications\EmailVerificationCode;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Throwable;

/**
 * 6-digit email verification codes. Easier to use on a phone than a link.
 * Codes are stored hashed in the cache and expire after 15 minutes.
 */
class EmailVerificationCodes
{
    public const TTL_MINUTES = 15;

    public const MAX_ATTEMPTS = 5;

    public function send(User $user): void
    {
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        Cache::put($this->key($user), [
            'hash' => Hash::make($code),
            'attempts' => 0,
        ], now()->addMinutes(self::TTL_MINUTES));

        try {
            $user->notify(new EmailVerificationCode($code, self::TTL_MINUTES));
        } catch (Throwable $e) {
            // A mail outage (bad SMTP login, quota hit) must not block sign-up;
            // the user can tap "Send a new code" once mail works again.
            report($e);
        }
    }

    public function verify(User $user, string $code): bool
    {
        $entry = Cache::get($this->key($user));

        if (! $entry || $entry['attempts'] >= self::MAX_ATTEMPTS) {
            return false;
        }

        if (! Hash::check($code, $entry['hash'])) {
            $entry['attempts']++;
            Cache::put($this->key($user), $entry, now()->addMinutes(self::TTL_MINUTES));

            return false;
        }

        Cache::forget($this->key($user));
        $user->forceFill(['email_verified_at' => now()])->save();

        return true;
    }

    private function key(User $user): string
    {
        return "email-verify:{$user->id}";
    }
}
