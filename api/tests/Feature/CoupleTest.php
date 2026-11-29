<?php

namespace Tests\Feature;

use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\Interest;
use App\Models\User;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CoupleTest extends TestCase
{
    use RefreshDatabase;

    private function invite(User $user): array
    {
        return $this->actingAs($user)->postJson('/api/couple/invites')->assertCreated()->json();
    }

    public function test_no_couple_by_default(): void
    {
        $this->actingAs(User::factory()->create())->getJson('/api/couple')
            ->assertOk()->assertExactJson(['couple' => null]);
    }

    public function test_unverified_users_are_blocked(): void
    {
        $this->actingAs(User::factory()->unverified()->create())->getJson('/api/couple')->assertForbidden();
    }

    public function test_creating_an_invite_starts_a_solo_couple(): void
    {
        $ana = User::factory()->create();
        $invite = $this->invite($ana);

        $this->assertMatchesRegularExpression('/^\d{6}$/', $invite['code']);
        $this->assertStringStartsWith('datemate://invite/', $invite['link']);

        $this->actingAs($ana)->getJson('/api/couple')
            ->assertJsonPath('couple.complete', false)
            ->assertJsonCount(1, 'couple.members')
            ->assertJsonPath('couple.invite.code', $invite['code']);
    }

    public function test_new_invite_replaces_the_old_one(): void
    {
        $ana = User::factory()->create();
        $first = $this->invite($ana);
        $second = $this->invite($ana);

        $this->assertSame(1, CoupleInvite::open()->count());
        $this->actingAs(User::factory()->create())
            ->postJson('/api/invites/accept', ['invite' => $first['code']])->assertUnprocessable();
        $this->assertNotSame($first['link'], $second['link']);
    }

    public function test_partner_joins_with_code_and_both_see_the_couple(): void
    {
        $ana = User::factory()->create(['name' => 'Ana']);
        $ben = User::factory()->create(['name' => 'Ben']);
        $code = $this->invite($ana)['code'];

        $this->actingAs($ben)->getJson("/api/invites/$code")
            ->assertOk()->assertJsonPath('inviter.name', 'Ana')->assertJsonPath('is_own', false);

        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code])
            ->assertOk()
            ->assertJsonPath('couple.complete', true)
            ->assertJsonPath('couple.invite', null)
            ->assertJsonCount(2, 'couple.members');

        $this->actingAs($ana)->getJson('/api/couple')->assertJsonPath('couple.complete', true);
        $this->actingAs($ana)->getJson('/api/auth/me')->assertJsonPath('has_partner', true);
    }

    public function test_partner_joins_with_link_token(): void
    {
        $ana = User::factory()->create();
        $token = str_replace('datemate://invite/', '', $this->invite($ana)['link']);

        $this->actingAs(User::factory()->create())
            ->postJson('/api/invites/accept', ['invite' => $token])->assertOk();
    }

    public function test_cannot_accept_own_invite(): void
    {
        $ana = User::factory()->create();
        $code = $this->invite($ana)['code'];

        $this->actingAs($ana)->getJson("/api/invites/$code")->assertJsonPath('is_own', true);
        $this->actingAs($ana)->postJson('/api/invites/accept', ['invite' => $code])->assertUnprocessable();
    }

    public function test_invite_can_only_be_used_once(): void
    {
        $code = $this->invite(User::factory()->create())['code'];
        $this->actingAs(User::factory()->create())->postJson('/api/invites/accept', ['invite' => $code])->assertOk();

        $this->actingAs(User::factory()->create())->postJson('/api/invites/accept', ['invite' => $code])
            ->assertUnprocessable();
    }

    public function test_expired_invite_is_rejected(): void
    {
        $code = $this->invite(User::factory()->create())['code'];
        $this->travel(CoupleInvite::TTL_HOURS + 1)->hours();

        $this->actingAs(User::factory()->create())->postJson('/api/invites/accept', ['invite' => $code])
            ->assertUnprocessable();
    }

    public function test_linked_user_cannot_join_another_couple_or_invite(): void
    {
        [$ana, $ben, $cara] = User::factory()->count(3)->create();
        $code = $this->invite($ana)['code'];
        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code])->assertOk();

        $this->actingAs($ben)->postJson('/api/couple/invites')->assertStatus(409);
        $code = $this->invite($cara)['code'];
        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code])
            ->assertStatus(409);
    }

    public function test_joiner_with_own_pending_invite_drops_their_solo_couple(): void
    {
        [$ana, $ben] = User::factory()->count(2)->create();
        $this->invite($ben);
        $code = $this->invite($ana)['code'];
        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code])->assertOk();

        $this->assertSame(1, Couple::count());
        $this->assertSame(1, CoupleInvite::count());
    }

    public function test_leaving_unlinks_both_and_keeps_history(): void
    {
        [$ana, $ben] = User::factory()->count(2)->create();
        $code = $this->invite($ana)['code'];
        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code]);

        $this->actingAs($ana)->deleteJson('/api/couple')->assertOk();

        $this->actingAs($ben)->getJson('/api/couple')->assertExactJson(['couple' => null]);
        $this->assertNotNull(Couple::first()->ended_at);
        $this->invite($ben); // Ben can invite someone new.
    }

    public function test_update_couple_name_and_anniversary(): void
    {
        $ana = User::factory()->create();
        $this->invite($ana);

        $this->actingAs($ana)->patchJson('/api/couple', ['name' => 'Ana & Ben', 'anniversary' => '2024-02-14'])
            ->assertOk()
            ->assertJsonPath('couple.name', 'Ana & Ben')
            ->assertJsonPath('couple.anniversary', '2024-02-14');
    }

    public function test_shared_interests_are_listed(): void
    {
        $this->seed(InterestSeeder::class);
        [$ana, $ben] = User::factory()->count(2)->create();
        $coffee = Interest::where('slug', 'coffee')->first();
        $hiking = Interest::where('slug', 'hiking')->first();
        $movies = Interest::where('slug', 'movies')->first();
        $ana->interests()->attach([$coffee->id => ['weight' => 2], $hiking->id => ['weight' => 1]]);
        $ben->interests()->attach([$coffee->id => ['weight' => 2], $movies->id => ['weight' => 1]]);

        $code = $this->invite($ana)['code'];

        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => $code])
            ->assertJsonCount(1, 'couple.shared_interests')
            ->assertJsonPath('couple.shared_interests.0.slug', 'coffee');
    }

    public function test_invite_guessing_is_rate_limited(): void
    {
        $ben = User::factory()->create();

        for ($i = 0; $i < 5; $i++) {
            $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => '00000'.$i]);
        }

        $this->actingAs($ben)->postJson('/api/invites/accept', ['invite' => '000009'])->assertStatus(429);
    }
}
