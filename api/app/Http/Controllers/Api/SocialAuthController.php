<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\Auth\InvalidSocialToken;
use App\Services\Auth\SocialProfile;
use App\Services\Auth\SocialTokenVerifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class SocialAuthController extends Controller
{
    public function __invoke(Request $request, string $provider, SocialTokenVerifier $verifier): JsonResponse
    {
        $data = $request->validate([
            'id_token' => ['required', 'string'],
            // Apple only sends the user's name on the very first sign-in, from the device.
            'name' => ['nullable', 'string', 'max:100'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        try {
            $profile = $verifier->verify($provider, $data['id_token']);
        } catch (InvalidSocialToken $e) {
            throw ValidationException::withMessages(['id_token' => $e->getMessage()]);
        }

        $user = $this->findOrCreate($profile, $data['name'] ?? null);
        $created = $user->wasRecentlyCreated;

        return response()->json([
            'token' => AuthController::tokenFor($user, $data['device_name'] ?? null),
            'user' => new UserResource($user),
        ], $created ? 201 : 200);
    }

    private function findOrCreate(SocialProfile $profile, ?string $name): User
    {
        $column = $profile->provider.'_id';

        if ($user = User::where($column, $profile->subject)->first()) {
            return $user;
        }

        if (! $profile->email) {
            throw ValidationException::withMessages(['id_token' => 'Your account did not share an email address.']);
        }

        $existing = User::where('email', $profile->email)->first();

        if ($existing) {
            // Only link to an existing account when the provider vouches for the email,
            // otherwise anyone could take over an account by claiming its address.
            if (! $profile->emailVerified) {
                throw ValidationException::withMessages(['id_token' => 'Please sign in with your password first.']);
            }

            $existing->forceFill([
                $column => $profile->subject,
                'email_verified_at' => $existing->email_verified_at ?? now(),
                'avatar_url' => $existing->avatar_url ?? $profile->avatarUrl,
            ])->save();

            return $existing;
        }

        $user = User::create([
            'name' => $profile->name ?? $name ?? strstr($profile->email, '@', true),
            'email' => $profile->email,
            'avatar_url' => $profile->avatarUrl,
            $column => $profile->subject,
        ]);

        if ($profile->emailVerified) {
            $user->forceFill(['email_verified_at' => now()])->save();
        }

        return $user;
    }
}
