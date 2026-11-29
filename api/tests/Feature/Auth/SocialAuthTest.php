<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Services\Auth\InvalidSocialToken;
use App\Services\Auth\SocialProfile;
use App\Services\Auth\SocialTokenVerifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class SocialAuthTest extends TestCase
{
    use RefreshDatabase;

    private function fakeProfile(SocialProfile|InvalidSocialToken $result): void
    {
        $this->mock(SocialTokenVerifier::class, function ($mock) use ($result) {
            $expectation = $mock->shouldReceive('verify')->with(Mockery::any(), 'tok');
            $result instanceof InvalidSocialToken ? $expectation->andThrow($result) : $expectation->andReturn($result);
        });
    }

    public function test_new_google_user_is_created_and_verified(): void
    {
        $this->fakeProfile(new SocialProfile('google', 'g-123', 'cara@gmail.com', true, 'Cara', 'https://img/p.png'));

        $this->postJson('/api/auth/social/google', ['id_token' => 'tok'])
            ->assertCreated()
            ->assertJsonPath('user.email', 'cara@gmail.com')
            ->assertJsonPath('user.email_verified', true)
            ->assertJsonPath('user.has_password', false);

        $this->assertDatabaseHas('users', ['google_id' => 'g-123']);
    }

    public function test_returning_user_signs_in(): void
    {
        $user = User::factory()->create(['apple_id' => 'a-1']);
        $this->fakeProfile(new SocialProfile('apple', 'a-1', null, false));

        $this->postJson('/api/auth/social/apple', ['id_token' => 'tok'])
            ->assertOk()->assertJsonPath('user.id', $user->id);
    }

    public function test_links_existing_email_account_only_when_email_verified(): void
    {
        $user = User::factory()->create(['email' => 'dan@example.com']);

        $this->fakeProfile(new SocialProfile('google', 'g-9', 'dan@example.com', false));
        $this->postJson('/api/auth/social/google', ['id_token' => 'tok'])->assertUnprocessable();
        $this->assertNull($user->fresh()->google_id);

        $this->fakeProfile(new SocialProfile('google', 'g-9', 'dan@example.com', true));
        $this->postJson('/api/auth/social/google', ['id_token' => 'tok'])
            ->assertOk()->assertJsonPath('user.id', $user->id);
        $this->assertSame('g-9', $user->fresh()->google_id);
    }

    public function test_apple_name_from_device_is_used(): void
    {
        $this->fakeProfile(new SocialProfile('apple', 'a-2', 'relay@privaterelay.appleid.com', true));

        $this->postJson('/api/auth/social/apple', ['id_token' => 'tok', 'name' => 'Eli'])
            ->assertCreated()->assertJsonPath('user.name', 'Eli');
    }

    public function test_invalid_token_is_rejected(): void
    {
        $this->fakeProfile(new InvalidSocialToken('bad'));

        $this->postJson('/api/auth/social/google', ['id_token' => 'tok'])
            ->assertUnprocessable()->assertJsonValidationErrors('id_token');
    }

    public function test_unknown_provider_404s(): void
    {
        $this->postJson('/api/auth/social/facebook', ['id_token' => 'tok'])->assertNotFound();
    }
}
