<?php

namespace App\Services\Auth;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Throwable;

/**
 * Verifies ID tokens that the mobile app gets from Google / Apple sign-in,
 * using each provider's public signing keys (JWKS). No client secret needed.
 */
class SocialTokenVerifier
{
    private const PROVIDERS = [
        'google' => [
            'jwks' => 'https://www.googleapis.com/oauth2/v3/certs',
            'issuers' => ['accounts.google.com', 'https://accounts.google.com'],
        ],
        'apple' => [
            'jwks' => 'https://appleid.apple.com/auth/keys',
            'issuers' => ['https://appleid.apple.com'],
        ],
    ];

    /**
     * @throws InvalidSocialToken
     */
    public function verify(string $provider, string $idToken): SocialProfile
    {
        $config = self::PROVIDERS[$provider] ?? throw new InvalidArgumentException("Unknown provider [$provider].");
        $audiences = config("services.$provider.client_ids", []);

        if ($audiences === []) {
            throw new InvalidSocialToken("Sign in with $provider is not configured on the server.");
        }

        try {
            $claims = (array) JWT::decode($idToken, JWK::parseKeySet($this->keys($provider, $config['jwks'])));
        } catch (Throwable $e) {
            throw new InvalidSocialToken('Token signature or expiry is invalid.', previous: $e);
        }

        if (! in_array($claims['iss'] ?? null, $config['issuers'], true)) {
            throw new InvalidSocialToken('Token issuer is invalid.');
        }

        $aud = (array) ($claims['aud'] ?? []);
        if (array_intersect($aud, $audiences) === []) {
            throw new InvalidSocialToken('Token was issued for a different app.');
        }

        $emailVerified = filter_var($claims['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN);

        return new SocialProfile(
            provider: $provider,
            subject: (string) $claims['sub'],
            email: isset($claims['email']) ? strtolower($claims['email']) : null,
            emailVerified: $emailVerified,
            name: $claims['name'] ?? null,
            avatarUrl: $claims['picture'] ?? null,
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function keys(string $provider, string $url): array
    {
        return Cache::remember("jwks:$provider", now()->addHours(6), fn () => Http::timeout(10)->get($url)->throw()->json());
    }
}
