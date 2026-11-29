<?php

namespace Tests\Feature;

use App\Events\PlanChanged;
use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\DatePlan;
use App\Models\Interest;
use App\Models\Place;
use App\Models\User;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Planning solo, as a couple, or as a group of up to Couple::GROUP_MAX. */
class GroupAndSoloTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.osrm.url' => 'http://osrm.test']);
        Http::fake(['osrm.test/*' => Http::response(null, 500)]);
    }

    private function person(string $name, string $party = 'couple'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->preferences()->create([
            'budget_per_date' => 3000, 'vibe' => 3, 'setting' => 'any', 'transport' => 'commute',
            'max_travel_km' => 10, 'diet' => [], 'party' => $party,
        ]);

        return $user;
    }

    private function invite(User $user): string
    {
        return $this->actingAs($user)->postJson('/api/couple/invites')->assertCreated()->json('code');
    }

    private function join(User $user, string $code)
    {
        return $this->actingAs($user)->postJson('/api/invites/accept', ['invite' => $code]);
    }

    /** @return array{0: User, 1: User, 2: User} Ana's group with Ben and Cara in it. */
    private function group(): array
    {
        $ana = $this->person('Ana', 'group');
        $ben = $this->person('Ben');
        $cara = $this->person('Cara');
        $code = $this->invite($ana);
        $this->join($ben, $code)->assertOk();
        $this->join($cara, $code)->assertOk();

        return [$ana, $ben, $cara];
    }

    private function plan(User $user, array $data = [])
    {
        return $this->actingAs($user)->postJson('/api/plans', [
            'title' => 'Out', 'date' => '2026-12-05', 'start_time' => '17:00', ...$data,
        ]);
    }

    // ---- Solo --------------------------------------------------------------------------------

    public function test_solo_user_plans_for_one_and_cannot_invite(): void
    {
        $solo = $this->person('Sol', 'solo');

        $this->actingAs($solo)->getJson('/api/auth/me')
            ->assertJsonPath('mode', 'solo')->assertJsonPath('has_partner', false);
        $this->actingAs($solo)->postJson('/api/couple/invites')->assertStatus(409);

        $plan = $this->plan($solo, ['budget_total' => 500])->assertCreated()->json('plan');
        $this->assertSame(1, $plan['party_size']);
    }

    public function test_solo_budget_and_spend_are_for_one_person(): void
    {
        $solo = $this->person('Sol', 'solo');
        $place = Place::create([
            'osm_type' => 'n', 'osm_id' => 1, 'name' => 'Kape', 'category' => 'cafe',
            'location' => Place::point(14.55, 121.05), 'setting' => 'indoor', 'tags' => [],
            'price_min' => 400, 'price_max' => 800, 'price_per' => 'person', 'price_source' => 'category',
        ]);
        $id = $this->plan($solo, ['budget_total' => 500])->json('plan.id');
        $plan = $this->actingAs($solo)->postJson("/api/plans/$id/stops", ['place_id' => $place->id])->assertCreated()->json('plan');

        // ₱600 per person, for one.
        $this->assertSame(600, $plan['totals']['estimated']);
        $issue = collect($plan['issues'])->firstWhere('type', 'over_budget');
        $this->assertStringContainsString('estimated for you', $issue['message']);

        $this->actingAs($solo)->putJson("/api/stops/{$plan['stops'][0]['id']}/complete", ['spent_total' => 450])->assertOk();
        $this->assertDatabaseHas('place_price_reports', ['place_id' => $place->id, 'user_id' => $solo->id, 'amount_per_person' => 450]);
    }

    public function test_switching_to_solo_drops_a_pending_invite(): void
    {
        $ana = $this->person('Ana');
        $code = $this->invite($ana);

        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'solo'])->assertOk()
            ->assertJsonPath('user.mode', 'solo')
            ->assertJsonPath('couple', null);
        $this->assertSame(0, CoupleInvite::open()->count());
        $this->join($this->person('Ben'), $code)->assertUnprocessable();
    }

    public function test_linked_users_must_leave_before_going_solo(): void
    {
        $ana = $this->person('Ana');
        $this->join($this->person('Ben'), $this->invite($ana))->assertOk();

        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'solo'])->assertStatus(409);
        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'nobody'])->assertUnprocessable();
    }

    public function test_preferences_save_and_return_the_party(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/api/me/preferences', [
            'budget_per_date' => 1000, 'vibe' => 3, 'setting' => 'any', 'transport' => 'walk',
            'max_travel_km' => 5, 'diet' => [], 'party' => 'group',
        ])->assertOk()->assertJsonPath('preferences.party', 'group')->assertJsonPath('user.mode', 'group');

        $this->actingAs($user)->putJson('/api/me/preferences', [
            'budget_per_date' => 1000, 'vibe' => 3, 'setting' => 'any', 'transport' => 'walk',
            'max_travel_km' => 5, 'diet' => [], 'party' => 'crowd',
        ])->assertUnprocessable()->assertJsonValidationErrors('party');
    }

    // ---- Groups ------------------------------------------------------------------------------

    public function test_group_invite_lets_several_people_join(): void
    {
        [$ana, $ben, $cara] = $this->group();

        $couple = $this->actingAs($cara)->getJson('/api/couple')->assertOk()
            ->assertJsonPath('couple.kind', 'group')
            ->assertJsonPath('couple.linked', true)
            ->assertJsonPath('couple.complete', false)
            ->assertJsonPath('couple.max_members', Couple::GROUP_MAX)
            ->assertJsonCount(3, 'couple.members')
            ->json('couple');
        // The same code keeps working until the group is full.
        $this->assertNotNull($couple['invite']);

        foreach ([$ana, $ben, $cara] as $u) {
            $this->actingAs($u)->getJson('/api/auth/me')->assertJsonPath('mode', 'group')->assertJsonPath('has_partner', true);
        }
        $this->actingAs($ben)->getJson('/api/invites/'.$couple['invite']['code'])
            ->assertJsonPath('kind', 'group')->assertJsonPath('member_count', 3);
    }

    public function test_group_fills_up(): void
    {
        $owner = $this->person('Owner', 'group');
        $code = $this->invite($owner);
        for ($i = 1; $i < Couple::GROUP_MAX; $i++) {
            $this->join($this->person("Friend $i"), $code)->assertOk();
        }

        $this->join($this->person('Late'), $code)->assertUnprocessable();
        $this->actingAs($owner)->postJson('/api/couple/invites')->assertStatus(409);
        $this->actingAs($owner)->getJson('/api/couple')->assertJsonPath('couple.complete', true)->assertJsonPath('couple.invite', null);
    }

    public function test_group_member_cannot_join_another_group(): void
    {
        [, $ben] = $this->group();
        $other = $this->person('Dan', 'group');

        $this->join($ben, $this->invite($other))->assertStatus(409);
        $this->assertSame(3, User::find($ben->id)->couple()->memberCount());
    }

    public function test_leaving_a_group_removes_only_the_leaver(): void
    {
        [$ana, $ben, $cara] = $this->group();
        $plan = $this->plan($ana)->json('plan.id');

        $this->actingAs($cara)->getJson("/api/plans/$plan")->assertOk();
        $this->actingAs($cara)->deleteJson('/api/couple')->assertOk();

        $this->actingAs($cara)->getJson("/api/plans/$plan")->assertNotFound();
        $this->actingAs($ben)->getJson("/api/plans/$plan")->assertOk();
        $this->actingAs($ana)->getJson('/api/couple')->assertJsonCount(2, 'couple.members')->assertJsonPath('couple.linked', true);
        $this->assertNull(Couple::first()->ended_at);
    }

    public function test_plans_are_shared_and_broadcast_to_the_whole_group(): void
    {
        [$ana, $ben, $cara] = $this->group();
        Event::fake([PlanChanged::class]);

        $plan = $this->plan($ben)->assertCreated()->json('plan');
        $this->assertSame(3, $plan['party_size']);

        $this->actingAs($cara)->patchJson("/api/plans/{$plan['id']}", ['title' => 'Karaoke night'])->assertOk();
        $this->actingAs($ana)->getJson('/api/plans')->assertJsonPath('upcoming.0.title', 'Karaoke night');
        Event::assertDispatched(PlanChanged::class, fn ($e) => collect($e->memberIds)->sort()->values()->all() === collect([$ana->id, $ben->id, $cara->id])->sort()->values()->all());

        // An outsider sees nothing.
        $this->actingAs($this->person('Eve'))->getJson("/api/plans/{$plan['id']}")->assertNotFound();
    }

    public function test_party_size_drives_totals_and_can_be_changed(): void
    {
        [$ana] = $this->group();
        $place = Place::create([
            'osm_type' => 'n', 'osm_id' => 7, 'name' => 'Videoke', 'category' => 'karaoke',
            'location' => Place::point(14.55, 121.05), 'setting' => 'indoor', 'tags' => [],
            'price_min' => 200, 'price_max' => 400, 'price_per' => 'person', 'price_source' => 'category',
        ]);
        $id = $this->plan($ana, ['party_size' => 6])->assertCreated()->json('plan.id');
        $plan = $this->actingAs($ana)->postJson("/api/plans/$id/stops", ['place_id' => $place->id])->json('plan');
        $this->assertSame(6, $plan['party_size']);
        $this->assertSame(1800, $plan['totals']['estimated']);   // ₱300 × 6

        $plan = $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => 4])->assertOk()->json('plan');
        $this->assertSame(1200, $plan['totals']['estimated']);

        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => 0])->assertUnprocessable();
        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => DatePlan::MAX_PARTY + 1])->assertUnprocessable();

        // Spend is split by the party size for the price report.
        $this->actingAs($ana)->putJson("/api/stops/{$plan['stops'][0]['id']}/complete", ['spent_total' => 1000])->assertOk();
        $this->assertDatabaseHas('place_price_reports', ['place_id' => $place->id, 'amount_per_person' => 250]);
    }

    public function test_group_shared_interests_count_two_or_more_people(): void
    {
        $this->seed(InterestSeeder::class);
        [$ana, $ben, $cara] = $this->group();
        $pick = function (User $u, array $slugs) {
            foreach ($slugs as $slug) {
                $u->interests()->attach(Interest::where('slug', $slug)->value('id'), ['weight' => 1]);
            }
        };
        $pick($ana, ['coffee', 'movies', 'parks']);
        $pick($ben, ['coffee', 'movies', 'karaoke']);
        $pick($cara, ['coffee', 'karaoke', 'museums']);

        $shared = $this->actingAs($ana)->getJson('/api/couple')->json('couple.shared_interests');

        $this->assertSame('coffee', $shared[0]['slug']);
        $this->assertSame(3, $shared[0]['count']);
        $this->assertEqualsCanonicalizing(['coffee', 'movies', 'karaoke'], array_column($shared, 'slug'));
    }

    public function test_group_favorites_and_saves_are_shared(): void
    {
        [$ana, $ben, $cara] = $this->group();
        $place = Place::create([
            'osm_type' => 'n', 'osm_id' => 9, 'name' => 'Park', 'category' => 'park',
            'location' => Place::point(14.55, 121.05), 'setting' => 'outdoor', 'tags' => [],
        ]);
        $this->actingAs($ben)->putJson("/api/places/{$place->id}/favorite")->assertOk();
        $this->actingAs($cara)->putJson("/api/places/{$place->id}/favorite")->assertOk();

        $this->actingAs($ana)->getJson('/api/favorites')->assertJsonCount(1, 'places')
            ->assertJsonPath('places.0.saved_by_others', true)->assertJsonPath('places.0.saved_by_me', false);
        $names = $this->actingAs($ana)->getJson("/api/places/{$place->id}")->json('saved_by_others');
        $this->assertEqualsCanonicalizing(['Ben', 'Cara'], $names);
    }

    // ---- Switching between couple and group --------------------------------------------------

    public function test_a_couple_can_grow_into_a_group_but_not_back_once_bigger(): void
    {
        $ana = $this->person('Ana');
        $ben = $this->person('Ben');
        $this->join($ben, $this->invite($ana))->assertOk();
        $this->actingAs($ana)->getJson('/api/couple')->assertJsonPath('couple.kind', 'couple')->assertJsonPath('couple.complete', true);
        $this->actingAs($ana)->postJson('/api/couple/invites')->assertStatus(409);

        $this->actingAs($ben)->putJson('/api/me/mode', ['mode' => 'group'])->assertOk()
            ->assertJsonPath('couple.kind', 'group')->assertJsonPath('couple.complete', false);
        $this->actingAs($ana)->getJson('/api/auth/me')->assertJsonPath('mode', 'group');

        $this->join($this->person('Cara'), $this->invite($ana))->assertOk();
        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'couple'])->assertStatus(409);
    }

    public function test_a_group_of_two_can_become_a_couple(): void
    {
        $ana = $this->person('Ana', 'group');
        $this->join($this->person('Ben'), $this->invite($ana))->assertOk();

        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'couple'])->assertOk()
            ->assertJsonPath('couple.kind', 'couple')
            ->assertJsonPath('couple.complete', true)
            ->assertJsonPath('couple.invite', null);
        $this->assertSame(0, CoupleInvite::open()->count());
    }

    public function test_couple_unlinking_still_ends_it_for_both(): void
    {
        $ana = $this->person('Ana');
        $ben = $this->person('Ben');
        $this->join($ben, $this->invite($ana))->assertOk();

        $this->actingAs($ana)->deleteJson('/api/couple')->assertOk();

        $this->actingAs($ben)->getJson('/api/couple')->assertExactJson(['couple' => null]);
        $this->assertNotNull(Couple::first()->ended_at);
    }

    public function test_pending_invite_follows_the_chosen_kind(): void
    {
        $ana = $this->person('Ana');
        $this->invite($ana);
        $this->actingAs($ana)->getJson('/api/couple')->assertJsonPath('couple.kind', 'couple');

        // Switching while still alone drops the couple invite; the next invite is for a group.
        $this->actingAs($ana)->putJson('/api/me/mode', ['mode' => 'group'])->assertOk()->assertJsonPath('couple', null);
        $this->invite($ana);
        $this->actingAs($ana)->getJson('/api/couple')->assertJsonPath('couple.kind', 'group');
    }
}
