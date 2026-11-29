<?php

namespace Tests\Unit;

use App\Services\Auth\InvalidSocialToken;
use App\Services\Auth\SocialTokenVerifier;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Signs real RS256 tokens with a throwaway key and serves its public half as a fake JWKS.
 */
class SocialTokenVerifierTest extends TestCase
{
    private string $privateKey;

    protected function setUp(): void
    {
        parent::setUp();

        $opts = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'config' => base_path('tests/Fixtures/openssl.cnf'),
        ];
        $key = openssl_pkey_new($opts);
        $this->assertNotFalse($key, 'OpenSSL could not generate a test key: '.openssl_error_string());
        openssl_pkey_export($key, $pem, null, $opts);
        $this->privateKey = $pem;
        $rsa = openssl_pkey_get_details($key)['rsa'];
        $b64 = fn (string $v) => rtrim(strtr(base64_encode($v), '+/', '-_'), '=');

        Http::fake(['www.googleapis.com/*' => Http::response(['keys' => [[
            'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => 'test-key',
            'n' => $b64($rsa['n']), 'e' => $b64($rsa['e']),
        ]]])]);

        config(['services.google.client_ids' => ['my-app.apps.googleusercontent.com']]);
    }

    private function token(array $overrides = []): string
    {
        return JWT::encode(array_merge([
            'iss' => 'https://accounts.google.com',
            'aud' => 'my-app.apps.googleusercontent.com',
            'sub' => '1234567890',
            'email' => 'Fay@Gmail.com',
            'email_verified' => true,
            'name' => 'Fay',
            'iat' => time(),
            'exp' => time() + 3600,
        ], $overrides), $this->privateKey, 'RS256', 'test-key');
    }

    public function test_valid_token_returns_profile(): void
    {
        $profile = app(SocialTokenVerifier::class)->verify('google', $this->token());

        $this->assertSame('1234567890', $profile->subject);
        $this->assertSame('fay@gmail.com', $profile->email);
        $this->assertTrue($profile->emailVerified);
        $this->assertSame('Fay', $profile->name);
    }

    public function test_wrong_audience_is_rejected(): void
    {
        $this->expectException(InvalidSocialToken::class);
        app(SocialTokenVerifier::class)->verify('google', $this->token(['aud' => 'someone-else']));
    }

    public function test_wrong_issuer_is_rejected(): void
    {
        $this->expectException(InvalidSocialToken::class);
        app(SocialTokenVerifier::class)->verify('google', $this->token(['iss' => 'https://evil.example']));
    }

    public function test_expired_token_is_rejected(): void
    {
        $this->expectException(InvalidSocialToken::class);
        app(SocialTokenVerifier::class)->verify('google', $this->token(['exp' => time() - 3600]));
    }

    public function test_tampered_token_is_rejected(): void
    {
        [$h, $p, $s] = explode('.', $this->token());
        $payload = json_decode(base64_decode(strtr($p, '-_', '+/')), true);
        $payload['sub'] = 'attacker';
        $p = rtrim(strtr(base64_encode(json_encode($payload)), '+/', '-_'), '=');

        $this->expectException(InvalidSocialToken::class);
        app(SocialTokenVerifier::class)->verify('google', "$h.$p.$s");
    }

    public function test_unconfigured_provider_is_rejected(): void
    {
        config(['services.google.client_ids' => []]);

        $this->expectException(InvalidSocialToken::class);
        app(SocialTokenVerifier::class)->verify('google', $this->token());
    }
}
