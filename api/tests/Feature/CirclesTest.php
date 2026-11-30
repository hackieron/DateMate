<?php

namespace Tests\Feature;

use App\Events\PlanChanged;
use App\Models\Couple;
use App\Models\CoupleInvite;
use App\Models\DatePlan;
use App\Models\Interest;
use App\Models\Place;
use App\Models\User;
use App\Services\Couples\CoupleService;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Circles (many named groups per user) and per-plan audiences: a plan is for its creator alone,
 * the creator and their partner, or one circle, whatever circles the creator is in.
 */
class CirclesTest extends TestCase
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

    /** @return array{id: int, code: string} */
    private function circle(User $owner, string $name = 'Barkada', ?string $emoji = '🎤'): array
    {
        $circle = $this->actingAs($owner)->postJson('/api/circles', ['name' => $name, 'emoji' => $emoji])
            ->assertCreated()->json('circle');

        return ['id' => $circle['id'], 'code' => $circle['invite']['code']];
    }

    private function join(User $user, string $code)
    {
        return $this->actingAs($user)->postJson('/api/invites/accept', ['invite' => $code]);
    }

    private function link(User $a, User $b): void
    {
        $couples = app(CoupleService::class);
        $couples->accept($b, $couples->createInvite($a)->code);
    }

    private function plan(User $user, array $data = [])
    {
        return $this->actingAs($user)->postJson('/api/plans', [
            'title' => 'Out', 'date' => '2026-12-05', 'start_time' => '17:00', ...$data,
        ]);
    }

    private function place(): Place
    {
        static $osm = 1;

        return Place::create([
            'osm_type' => 'n', 'osm_id' => $osm++, 'name' => 'Spot', 'category' => 'cafe',
            'location' => Place::point(14.55, 121.05), 'setting' => 'indoor', 'tags' => [],
            'price_min' => 200, 'price_max' => 400, 'price_per' => 'person', 'price_source' => 'category',
        ]);
    }

    // ---- Circles -----------------------------------------------------------------------------

    public function test_create_a_named_circle_with_a_code(): void
    {
        $ana = $this->person('Ana');

        $circle = $this->actingAs($ana)->postJson('/api/circles', ['name' => '  Barkada ', 'emoji' => '🎤'])
            ->assertCreated()
            ->assertJsonPath('circle.kind', 'group')
            ->assertJsonPath('circle.name', 'Barkada')
            ->assertJsonPath('circle.emoji', '🎤')
            ->assertJsonPath('circle.is_owner', true)
            ->assertJsonPath('circle.max_members', Couple::GROUP_MAX)
            ->json('circle');
        $this->assertMatchesRegularExpression('/^\d{6}$/', $circle['invite']['code']);

        $this->actingAs($ana)->getJson('/api/circles')->assertOk()
            ->assertJsonCount(1, 'circles')
            ->assertJsonPath('circles.0.upcoming_plans', 0)
            ->assertJsonPath('max_circles', Couple::MAX_CIRCLES);
        $this->actingAs($ana)->postJson('/api/circles', ['name' => ''])->assertUnprocessable();
        $this->actingAs($ana)->postJson('/api/circles', ['name' => str_repeat('x', 41)])->assertUnprocessable();
    }

    public function test_one_person_can_have_a_partner_and_several_circles(): void
    {
        [$ana, $ben, $cara, $dan] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara'), $this->person('Dan')];
        $this->link($ana, $ben);
        $barkada = $this->circle($ana, 'Barkada');
        $work = $this->circle($dan, 'Work friends', '💼');

        $this->join($cara, $barkada['code'])->assertOk()->assertJsonPath('kind', 'group')->assertJsonPath('circle.name', 'Barkada');
        $this->join($ana, $work['code'])->assertOk();
        $this->join($cara, $work['code'])->assertOk();

        $names = collect($this->actingAs($ana)->getJson('/api/circles')->json('circles'))->pluck('name')->sort()->values()->all();
        $this->assertSame(['Barkada', 'Work friends'], $names);
        $this->actingAs($ana)->getJson('/api/couple')->assertJsonPath('couple.linked', true);
        $this->actingAs($ana)->getJson('/api/auth/me')->assertJsonPath('has_partner', true)->assertJsonPath('circles_count', 2);

        // Joining circles never touches the partner link.
        $this->actingAs($ben)->getJson('/api/couple')->assertJsonPath('couple.linked', true);
        $this->actingAs($ben)->getJson('/api/circles')->assertJsonCount(0, 'circles');
    }

    public function test_circle_code_works_for_many_until_full(): void
    {
        $owner = $this->person('Owner');
        $circle = $this->circle($owner);
        for ($i = 1; $i < Couple::GROUP_MAX; $i++) {
            $this->join($this->person("Friend $i"), $circle['code'])->assertOk();
        }

        $this->join($this->person('Late'), $circle['code'])->assertUnprocessable();
        $this->actingAs($owner)->postJson("/api/circles/{$circle['id']}/invites")->assertStatus(409);
        $this->actingAs($owner)->getJson("/api/circles/{$circle['id']}")
            ->assertJsonPath('circle.complete', true)->assertJsonPath('circle.invite', null)->assertJsonCount(Couple::GROUP_MAX, 'circle.members');
    }

    public function test_joining_twice_and_invite_preview(): void
    {
        $ana = $this->person('Ana');
        $ben = $this->person('Ben');
        $circle = $this->circle($ana, 'Barkada', '🎤');

        $this->actingAs($ben)->getJson("/api/invites/{$circle['code']}")->assertOk()
            ->assertJsonPath('kind', 'group')->assertJsonPath('name', 'Barkada')->assertJsonPath('emoji', '🎤')
            ->assertJsonPath('member_count', 1)->assertJsonPath('already_member', false);
        $this->join($ben, $circle['code'])->assertOk();
        $this->join($ben, $circle['code'])->assertUnprocessable();
        $this->actingAs($ben)->getJson("/api/invites/{$circle['code']}")->assertJsonPath('already_member', true);
        $this->join($ana, $circle['code'])->assertUnprocessable();
    }

    public function test_there_is_a_limit_on_circles_per_person(): void
    {
        $ana = $this->person('Ana');
        $couples = app(CoupleService::class);
        for ($i = 0; $i < Couple::MAX_CIRCLES; $i++) {
            $couples->createCircle($ana, "Circle $i", null);
        }

        $this->actingAs($ana)->postJson('/api/circles', ['name' => 'One more'])->assertStatus(409);
        $other = $couples->createCircle($this->person('Ben'), 'Ben’s', null);
        $this->join($ana, $other->invites()->open()->value('code'))->assertStatus(409);
    }

    public function test_rename_new_code_and_members_only(): void
    {
        $ana = $this->person('Ana');
        $ben = $this->person('Ben');
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code'])->assertOk();

        $this->actingAs($ben)->patchJson("/api/circles/{$circle['id']}", ['name' => 'Karaoke crew', 'emoji' => '🎶'])->assertOk()
            ->assertJsonPath('circle.name', 'Karaoke crew')->assertJsonPath('circle.emoji', '🎶');
        $newCode = $this->actingAs($ben)->postJson("/api/circles/{$circle['id']}/invites")->assertCreated()->json('code');
        $this->assertNotSame($circle['code'], $newCode);
        $this->assertSame(1, CoupleInvite::open()->where('couple_id', $circle['id'])->count());

        $outsider = $this->person('Eve');
        $this->actingAs($outsider)->getJson("/api/circles/{$circle['id']}")->assertNotFound();
        $this->actingAs($outsider)->patchJson("/api/circles/{$circle['id']}", ['name' => 'Mine'])->assertNotFound();
        $this->actingAs($outsider)->postJson("/api/circles/{$circle['id']}/invites")->assertNotFound();
    }

    public function test_leaving_and_removing_people(): void
    {
        [$ana, $ben, $cara] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara')];
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code'])->assertOk();
        $this->join($cara, $circle['code'])->assertOk();

        // Only the owner removes people.
        $this->actingAs($ben)->deleteJson("/api/circles/{$circle['id']}/members/{$cara->id}")->assertForbidden();
        $this->actingAs($ana)->deleteJson("/api/circles/{$circle['id']}/members/{$cara->id}")->assertOk()->assertJsonCount(2, 'circle.members');
        $this->actingAs($cara)->getJson("/api/circles/{$circle['id']}")->assertNotFound();

        // The owner leaving hands the circle on.
        $this->actingAs($ana)->deleteJson("/api/circles/{$circle['id']}/members/me")->assertOk();
        $this->actingAs($ben)->getJson("/api/circles/{$circle['id']}")->assertJsonPath('circle.is_owner', true)->assertJsonCount(1, 'circle.members');

        // The last one out deletes it.
        $this->actingAs($ben)->deleteJson("/api/circles/{$circle['id']}/members/me")->assertOk();
        $this->assertNull(Couple::find($circle['id']));
    }

    public function test_shared_interests_count_people_in_the_circle(): void
    {
        $this->seed(InterestSeeder::class);
        [$ana, $ben, $cara] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara')];
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code']);
        $this->join($cara, $circle['code']);
        $pick = function (User $u, array $slugs) {
            foreach ($slugs as $slug) {
                $u->interests()->attach(Interest::where('slug', $slug)->value('id'), ['weight' => 1]);
            }
        };
        $pick($ana, ['coffee', 'movies', 'parks']);
        $pick($ben, ['coffee', 'movies', 'karaoke']);
        $pick($cara, ['coffee', 'karaoke', 'museums']);

        $shared = $this->actingAs($ana)->getJson("/api/circles/{$circle['id']}")->json('circle.shared_interests');
        $this->assertSame(['coffee', 3], [$shared[0]['slug'], $shared[0]['count']]);
        $this->assertEqualsCanonicalizing(['coffee', 'movies', 'karaoke'], array_column($shared, 'slug'));
    }

    // ---- Who a plan is for -------------------------------------------------------------------

    public function test_each_plan_picks_its_own_audience(): void
    {
        [$ana, $ben, $cara, $dan] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara'), $this->person('Dan')];
        $this->link($ana, $ben);
        $circle = $this->circle($ana);
        $this->join($cara, $circle['code']);
        $this->join($dan, $circle['code']);

        $solo = $this->plan($ana, ['party_type' => 'solo'])->assertCreated()
            ->assertJsonPath('plan.party.type', 'solo')->assertJsonPath('plan.party_size', 1)->json('plan.id');
        $couple = $this->plan($ana, ['party_type' => 'couple'])->assertCreated()->assertJsonPath('plan.party_size', 2)->json('plan.id');
        $group = $this->plan($ana, ['party_type' => 'group', 'group_id' => $circle['id']])->assertCreated()
            ->assertJsonPath('plan.party.group.name', 'Barkada')->assertJsonPath('plan.party_size', 3)->json('plan.id');

        $sees = fn (User $u, int $id) => $this->actingAs($u)->getJson("/api/plans/$id")->status() === 200;
        $this->assertSame([true, true, true], [$sees($ana, $solo), $sees($ana, $couple), $sees($ana, $group)]);
        $this->assertSame([false, true, false], [$sees($ben, $solo), $sees($ben, $couple), $sees($ben, $group)]);
        $this->assertSame([false, false, true], [$sees($cara, $solo), $sees($cara, $couple), $sees($cara, $group)]);

        $listed = fn (User $u) => collect($this->actingAs($u)->getJson('/api/plans')->json('upcoming'))->pluck('id')->sort()->values()->all();
        $this->assertSame([$solo, $couple, $group], $listed($ana));
        $this->assertSame([$couple], $listed($ben));
        $this->assertSame([$group], $listed($dan));
        $this->actingAs($dan)->getJson('/api/plans')->assertJsonPath('upcoming.0.party.group.name', 'Barkada');
        $this->actingAs($dan)->getJson('/api/circles')->assertJsonPath('circles.0.upcoming_plans', 1);
        $this->actingAs($dan)->getJson("/api/circles/{$circle['id']}")->assertJsonPath('plans.0.id', $group);
    }

    public function test_default_audience_follows_the_usual_choice(): void
    {
        $solo = $this->person('Sol', 'solo');
        $this->plan($solo)->assertJsonPath('plan.party.type', 'solo')->assertJsonPath('plan.party_size', 1);

        $grouper = $this->person('Gia', 'group');
        // No circle yet: falls back to solo (no partner).
        $this->plan($grouper)->assertJsonPath('plan.party.type', 'solo');
        $circle = $this->circle($grouper);
        $this->join($this->person('Hal'), $circle['code']);
        $this->plan($grouper)->assertJsonPath('plan.party.type', 'group')->assertJsonPath('plan.party.group.id', $circle['id']);

        $this->actingAs($grouper)->putJson('/api/me/mode', ['mode' => 'solo'])->assertOk()->assertJsonPath('user.mode', 'solo');
        $this->plan($grouper)->assertJsonPath('plan.party.type', 'solo');
        $this->actingAs($grouper)->putJson('/api/me/mode', ['mode' => 'crowd'])->assertUnprocessable();
    }

    public function test_only_your_own_circles_and_only_the_creator_changes_audience(): void
    {
        [$ana, $ben, $cara] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara')];
        $this->link($ana, $ben);
        $mine = $this->circle($ana);
        $theirs = $this->circle($cara, 'Not yours');

        $this->plan($ana, ['party_type' => 'group', 'group_id' => $theirs['id']])->assertUnprocessable()->assertJsonValidationErrors('group_id');
        $this->plan($ana, ['party_type' => 'group'])->assertUnprocessable();

        $id = $this->plan($ana, ['party_type' => 'couple'])->json('plan.id');
        $this->actingAs($ben)->patchJson("/api/plans/$id", ['party_type' => 'solo'])->assertUnprocessable()->assertJsonValidationErrors('party_type');
        $this->actingAs($ben)->patchJson("/api/plans/$id", ['title' => 'Ben can still edit'])->assertOk()->assertJsonPath('plan.can_change_party', false);

        // Moving it to a circle: Ben loses it, hears about it, and the count resets to the circle's.
        $this->join($cara, $mine['code']);
        Event::fake([PlanChanged::class]);
        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_type' => 'group', 'group_id' => $mine['id']])->assertOk()
            ->assertJsonPath('plan.party.type', 'group')->assertJsonPath('plan.party_size', 2);
        Event::assertDispatched(PlanChanged::class, fn ($e) => collect($e->memberIds)->sort()->values()->all() === collect([$ana->id, $ben->id, $cara->id])->sort()->values()->all());
        $this->actingAs($ben)->getJson("/api/plans/$id")->assertNotFound();
        $this->actingAs($cara)->getJson("/api/plans/$id")->assertOk();

        // A hand-set count stays when sent along.
        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_type' => 'solo', 'party_size' => 3])->assertJsonPath('plan.party_size', 3);
    }

    public function test_leaving_a_circle_hides_its_plans_but_not_your_own(): void
    {
        [$ana, $ben] = [$this->person('Ana'), $this->person('Ben')];
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code']);
        $anas = $this->plan($ana, ['party_type' => 'group', 'group_id' => $circle['id']])->json('plan.id');
        $bens = $this->plan($ben, ['party_type' => 'group', 'group_id' => $circle['id']])->json('plan.id');

        $this->actingAs($ben)->deleteJson("/api/circles/{$circle['id']}/members/me")->assertOk();
        $this->actingAs($ben)->getJson("/api/plans/$anas")->assertNotFound();
        $this->actingAs($ben)->getJson("/api/plans/$bens")->assertOk();
        $this->actingAs($ana)->getJson("/api/plans/$bens")->assertOk();

        // The circle disappears with its last member; plans stay with their creators.
        $this->actingAs($ana)->deleteJson("/api/circles/{$circle['id']}/members/me")->assertOk();
        $this->assertNull(DatePlan::find($anas)->group_id);
        $this->actingAs($ana)->getJson("/api/plans/$anas")->assertOk()->assertJsonPath('plan.party.group', null);
    }

    public function test_group_plan_is_broadcast_to_the_circle(): void
    {
        [$ana, $ben, $cara] = [$this->person('Ana'), $this->person('Ben'), $this->person('Cara')];
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code']);
        $this->join($cara, $circle['code']);
        Event::fake([PlanChanged::class]);

        $id = $this->plan($ben, ['party_type' => 'group', 'group_id' => $circle['id']])->json('plan.id');
        $this->actingAs($cara)->patchJson("/api/plans/$id", ['title' => 'Karaoke'])->assertOk();

        Event::assertDispatched(PlanChanged::class, fn ($e) => collect($e->memberIds)->sort()->values()->all() === collect([$ana->id, $ben->id, $cara->id])->sort()->values()->all());
    }

    // ---- People count ------------------------------------------------------------------------

    public function test_solo_budget_and_spend_are_for_one_person(): void
    {
        $solo = $this->person('Sol', 'solo');
        $place = Place::create([
            'osm_type' => 'n', 'osm_id' => 99, 'name' => 'Kape', 'category' => 'cafe',
            'location' => Place::point(14.55, 121.05), 'setting' => 'indoor', 'tags' => [],
            'price_min' => 400, 'price_max' => 800, 'price_per' => 'person', 'price_source' => 'category',
        ]);
        $id = $this->plan($solo, ['budget_total' => 500])->json('plan.id');
        $plan = $this->actingAs($solo)->postJson("/api/plans/$id/stops", ['place_id' => $place->id])->assertCreated()->json('plan');

        $this->assertSame(600, $plan['totals']['estimated']);
        $issue = collect($plan['issues'])->firstWhere('type', 'over_budget');
        $this->assertStringContainsString('estimated for you', $issue['message']);

        $this->actingAs($solo)->putJson("/api/stops/{$plan['stops'][0]['id']}/complete", ['spent_total' => 450])->assertOk();
        $this->assertDatabaseHas('place_price_reports', ['place_id' => $place->id, 'user_id' => $solo->id, 'amount_per_person' => 450]);
    }

    public function test_party_size_drives_totals_and_can_be_changed(): void
    {
        $ana = $this->person('Ana');
        $place = $this->place();
        $id = $this->plan($ana, ['party_size' => 6])->assertCreated()->json('plan.id');
        $plan = $this->actingAs($ana)->postJson("/api/plans/$id/stops", ['place_id' => $place->id])->json('plan');
        $this->assertSame(1800, $plan['totals']['estimated']);   // ₱300 × 6

        $plan = $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => 4])->assertOk()->json('plan');
        $this->assertSame(1200, $plan['totals']['estimated']);
        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => 0])->assertUnprocessable();
        $this->actingAs($ana)->patchJson("/api/plans/$id", ['party_size' => DatePlan::MAX_PARTY + 1])->assertUnprocessable();

        $this->actingAs($ana)->putJson("/api/stops/{$plan['stops'][0]['id']}/complete", ['spent_total' => 1000])->assertOk();
        $this->assertDatabaseHas('place_price_reports', ['place_id' => $place->id, 'amount_per_person' => 250]);
    }

    public function test_preferences_save_the_usual_choice(): void
    {
        $user = User::factory()->create();
        $prefs = ['budget_per_date' => 1000, 'vibe' => 3, 'setting' => 'any', 'transport' => 'walk', 'max_travel_km' => 5, 'diet' => []];

        $this->actingAs($user)->putJson('/api/me/preferences', [...$prefs, 'party' => 'group'])->assertOk()
            ->assertJsonPath('preferences.party', 'group')->assertJsonPath('user.mode', 'group');
        $this->actingAs($user)->putJson('/api/me/preferences', [...$prefs, 'party' => 'crowd'])->assertUnprocessable();
    }

    public function test_partner_still_works_on_its_own(): void
    {
        [$ana, $ben] = [$this->person('Ana'), $this->person('Ben')];
        $circle = $this->circle($ana);
        $this->join($ben, $circle['code']);

        // Being in a circle together doesn't make them partners, and they can still link.
        $this->actingAs($ana)->getJson('/api/auth/me')->assertJsonPath('has_partner', false);
        $code = $this->actingAs($ana)->postJson('/api/couple/invites')->assertCreated()->json('code');
        $this->join($ben, $code)->assertOk()->assertJsonPath('kind', 'couple')->assertJsonPath('couple.linked', true);

        // Unlinking leaves the circle alone.
        $this->actingAs($ben)->deleteJson('/api/couple')->assertOk();
        $this->actingAs($ben)->getJson("/api/circles/{$circle['id']}")->assertOk()->assertJsonCount(2, 'circle.members');
    }
}
