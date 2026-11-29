<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\EmailVerificationCode;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class EmailAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_returns_token_and_sends_code(): void
    {
        Notification::fake();

        $response = $this->postJson('/api/auth/register', [
            'name' => 'Ana',
            'email' => 'Ana@Example.com',
            'password' => 'secret-pass',
            'password_confirmation' => 'secret-pass',
        ]);

        $response->assertCreated()
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email']])
            ->assertJsonPath('user.email', 'ana@example.com')
            ->assertJsonPath('user.email_verified', false);

        Notification::assertSentTo(User::first(), EmailVerificationCode::class);
    }

    public function test_register_rejects_duplicate_email(): void
    {
        User::factory()->create(['email' => 'ana@example.com']);

        $this->postJson('/api/auth/register', [
            'name' => 'Ana',
            'email' => 'ana@example.com',
            'password' => 'secret-pass',
            'password_confirmation' => 'secret-pass',
        ])->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    public function test_login_with_correct_and_wrong_password(): void
    {
        User::factory()->create(['email' => 'ben@example.com', 'password' => 'right-pass']);

        $this->postJson('/api/auth/login', ['email' => 'ben@example.com', 'password' => 'wrong-pass'])
            ->assertUnprocessable();

        $this->postJson('/api/auth/login', ['email' => 'BEN@example.com', 'password' => 'right-pass'])
            ->assertOk()->assertJsonStructure(['token', 'user']);
    }

    public function test_social_only_account_cannot_log_in_with_password(): void
    {
        User::factory()->create(['email' => 'g@example.com', 'password' => null, 'google_id' => 'abc']);

        $this->postJson('/api/auth/login', ['email' => 'g@example.com', 'password' => 'anything'])
            ->assertUnprocessable();
    }

    public function test_me_and_logout_use_the_token(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('id', $user->id);
        $this->withToken($token)->postJson('/api/auth/logout')->assertOk();

        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_me_requires_auth(): void
    {
        $this->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_verify_email_with_code(): void
    {
        Notification::fake();
        $user = User::factory()->unverified()->create();
        $this->actingAs($user)->postJson('/api/auth/email/resend')->assertOk();

        $code = null;
        Notification::assertSentTo($user, EmailVerificationCode::class, function ($n) use (&$code) {
            $code = $n->code;

            return true;
        });

        $wrong = $code === '000000' ? '111111' : '000000';
        $this->actingAs($user)->postJson('/api/auth/email/verify', ['code' => $wrong])->assertUnprocessable();
        $this->actingAs($user)->postJson('/api/auth/email/verify', ['code' => $code])
            ->assertOk()->assertJsonPath('email_verified', true);

        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    public function test_code_locks_after_too_many_wrong_attempts(): void
    {
        Notification::fake();
        $user = User::factory()->unverified()->create();
        $this->actingAs($user)->postJson('/api/auth/email/resend');

        $code = null;
        Notification::assertSentTo($user, EmailVerificationCode::class, function ($n) use (&$code) {
            $code = $n->code;

            return true;
        });
        $wrong = $code === '000000' ? '111111' : '000000';

        for ($i = 0; $i < 5; $i++) {
            $this->actingAs($user)->postJson('/api/auth/email/verify', ['code' => $wrong]);
        }

        $this->actingAs($user)->postJson('/api/auth/email/verify', ['code' => $code])->assertUnprocessable();
    }
}
