<?php

namespace Tests\Feature;

use App\Events\PlanChanged;
use App\Models\DatePlan;
use App\Models\Place;
use App\Models\User;
use App\Services\Couples\CoupleService;
use App\Services\Places\OpeningHours;
use App\Services\Plans\RoutingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PlanTest extends TestCase
{
    use RefreshDatabase;

    private User $ana;

    private User $ben;

    protected function setUp(): void
    {
        parent::setUp();
        // Routing always falls back to the distance estimate in tests.
        config(['services.osrm.url' => 'http://osrm.test']);
        Http::fake(['osrm.test/*' => Http::response(null, 500)]);

        $this->ana = User::factory()->create(['name' => 'Ana']);
        $this->ben = User::factory()->create(['name' => 'Ben']);
        $couples = app(CoupleService::class);
        $couples->accept($this->ben, $couples->createInvite($this->ana)->code);
    }

    private function place(string $name, string $category, float $lat, float $lng, array $attrs = []): Place
    {
        static $osmId = 1;

        return Place::create([
            'osm_type' => 'n', 'osm_id' => $osmId++, 'name' => $name, 'category' => $category,
            'location' => Place::point($lat, $lng), 'setting' => 'indoor', 'tags' => [],
            'hours' => OpeningHours::parse($attrs['hours'] ?? null), 'opening_hours' => $attrs['hours'] ?? null,
            'price_min' => $attrs['price_min'] ?? 200, 'price_max' => $attrs['price_max'] ?? 400,
            'price_per' => 'person', 'price_source' => 'category',
        ]);
    }

    private function newPlan(array $overrides = [], ?User $as = null): array
    {
        return $this->actingAs($as ?? $this->ana)->postJson('/api/plans', [
            'title' => 'Anniversary', 'date' => '2026-12-05', 'start_time' => '17:00', 'transport' => 'walk',
            'budget_total' => 3000, ...$overrides,
        ])->assertCreated()->json('plan');
    }

    private function addStop(int $planId, array $data, ?User $as = null)
    {
        return $this->actingAs($as ?? $this->ana)->postJson("/api/plans/$planId/stops", $data);
    }

    public function test_create_plan_uses_preferences_as_defaults(): void
    {
        $this->ana->preferences()->create([
            'budget_per_date' => 2500, 'vibe' => 3, 'setting' => 'any', 'transport' => 'car', 'max_travel_km' => 10, 'diet' => [],
        ]);

        $plan = $this->actingAs($this->ana)->postJson('/api/plans', [
            'title' => 'Friday night', 'date' => '2026-12-04', 'start_time' => '18:30',
        ])->assertCreated()->json('plan');

        $this->assertSame('car', $plan['transport']);
        $this->assertSame(2500, $plan['budget_total']);
        $this->assertSame('18:30', $plan['start_time']);
        $this->assertSame('Ana', $plan['created_by']['name']);
    }

    public function test_partner_sees_and_edits_plan_but_others_cannot(): void
    {
        $plan = $this->newPlan();
        $stranger = User::factory()->create();

        $this->actingAs($this->ben)->getJson('/api/plans')->assertJsonPath('upcoming.0.id', $plan['id']);
        $this->actingAs($this->ben)->patchJson("/api/plans/{$plan['id']}", ['title' => 'Our anniversary'])
            ->assertOk()->assertJsonPath('plan.title', 'Our anniversary');

        $this->actingAs($stranger)->getJson("/api/plans/{$plan['id']}")->assertNotFound();
        $this->actingAs($stranger)->getJson('/api/plans')->assertJsonCount(0, 'upcoming');
    }

    public function test_unlinking_hides_partner_plans(): void
    {
        $plan = $this->newPlan();
        app(CoupleService::class)->leave($this->ben);

        $this->actingAs($this->ben)->getJson("/api/plans/{$plan['id']}")->assertNotFound();
        $this->actingAs($this->ana)->getJson("/api/plans/{$plan['id']}")->assertOk();
    }

    public function test_stops_are_timed_back_to_back_with_travel(): void
    {
        $plan = $this->newPlan();
        // ~1.1 km apart: walking estimate = 1.1 × 1.25 / 4.5 km/h ≈ 19 min.
        $cafe = $this->place('Café', 'cafe', 14.5500, 121.0500);
        $cinema = $this->place('Cinema', 'cinema', 14.5600, 121.0500);

        $this->addStop($plan['id'], ['place_id' => $cafe->id])->assertCreated();
        $response = $this->addStop($plan['id'], ['place_id' => $cinema->id])->assertCreated();

        $stops = $response->json('plan.stops');
        $this->assertSame(['Café', 'Cinema'], array_column($stops, 'name'));
        $this->assertSame('17:00', $stops[0]['start_time']);
        $this->assertSame(60, $stops[0]['duration_min']);          // café default
        $this->assertSame(300, $stops[0]['est_cost']);             // midpoint of 200–400
        $this->assertEqualsWithDelta(19, $stops[1]['travel_min'], 2);
        $this->assertSame('18:20', $stops[1]['start_time']);       // 18:00 + ~19 min, rounded up to 5
        $this->assertSame(150, $stops[1]['duration_min']);
        $this->assertSame('LineString', $response->json('plan.route.type'));
        $this->assertSame('estimate', $response->json('plan.route.source'));
        $this->assertSame(1200, $response->json('plan.totals.estimated'));
    }

    public function test_third_stop_starts_after_the_second_not_the_first(): void
    {
        $plan = $this->newPlan();
        $this->addStop($plan['id'], ['place_id' => $this->place('A', 'cafe', 14.5500, 121.05)->id]);
        $this->addStop($plan['id'], ['place_id' => $this->place('B', 'cinema', 14.5510, 121.05)->id]);
        $stops = $this->addStop($plan['id'], ['place_id' => $this->place('C', 'restaurant', 14.5520, 121.05)->id])
            ->json('plan.stops');

        $this->assertSame('18:05', $stops[1]['start_time']);   // café ends 18:00 + 2 min walk
        $this->assertSame('20:40', $stops[2]['start_time']);   // cinema ends 20:35 + 2 min walk
        $this->assertSame([], collect($this->actingAs($this->ana)->getJson("/api/plans/{$plan['id']}")->json('plan.issues'))
            ->where('type', 'tight')->all());
    }

    public function test_commuters_walk_short_hops(): void
    {
        $legs = app(RoutingService::class)->route([['lat' => 14.5500, 'lng' => 121.05], ['lat' => 14.5525, 'lng' => 121.05]], 'commute')['legs'];

        // ~280 m straight (~375 m on foot): about 5 minutes, not a 10+ minute wait for a ride.
        $this->assertLessThanOrEqual(6, $legs[0]['minutes']);
    }

    public function test_custom_stop_without_a_place(): void
    {
        $plan = $this->newPlan();
        $this->addStop($plan['id'], ['custom_name' => 'Buy flowers', 'duration_min' => 15])
            ->assertCreated()
            ->assertJsonPath('plan.stops.0.name', 'Buy flowers')
            ->assertJsonPath('plan.stops.0.place', null);

        $this->addStop($plan['id'], [])->assertJsonValidationErrors(['place_id', 'custom_name']);
    }

    public function test_tight_schedule_is_flagged_with_a_fix_and_auto_schedule_resolves_it(): void
    {
        $plan = $this->newPlan();
        $this->addStop($plan['id'], ['place_id' => $this->place('A', 'cafe', 14.55, 121.05)->id]);
        $stop = $this->addStop($plan['id'], ['place_id' => $this->place('B', 'museum', 14.56, 121.05)->id])
            ->json('plan.stops.1');

        $response = $this->actingAs($this->ana)->patchJson("/api/stops/{$stop['id']}", ['start_time' => '17:30'])->assertOk();
        $issue = collect($response->json('plan.issues'))->firstWhere('type', 'tight');
        $this->assertSame($stop['id'], $issue['stop_id']);
        $this->assertSame(['action' => 'set_start', 'stop_id' => $stop['id'], 'start_time' => '18:20'], $issue['fix']);

        $fixed = $this->actingAs($this->ana)->postJson("/api/plans/{$plan['id']}/auto-schedule")->assertOk();
        $this->assertNull(collect($fixed->json('plan.issues'))->firstWhere('type', 'tight'));
        $this->assertSame('18:20', $fixed->json('plan.stops.1.start_time'));
    }

    public function test_closed_place_and_budget_and_meal_issues(): void
    {
        // 2026-12-05 is a Saturday.
        $plan = $this->newPlan(['budget_total' => 1000, 'start_time' => '17:30']);
        $museum = $this->place('Museum', 'museum', 14.55, 121.05, ['hours' => 'Mo-Fr 09:00-17:00', 'price_min' => 500, 'price_max' => 700]);
        $this->addStop($plan['id'], ['place_id' => $museum->id, 'duration_min' => 180]);

        $issues = collect($this->actingAs($this->ana)->getJson("/api/plans/{$plan['id']}")->json('plan.issues'))->keyBy('type');

        $this->assertStringContainsString('usually closed', $issues['closed']['message']);
        $this->assertSame('₱1,200 estimated for two is ₱200 over your ₱1,000 budget.', $issues['over_budget']['message']);
        $this->assertSame(['action' => 'add_food'], $issues['no_meal']['fix']);
    }

    public function test_reorder_and_remove_stops(): void
    {
        $plan = $this->newPlan();
        $ids = [];
        foreach (['A', 'B', 'C'] as $i => $name) {
            $ids[] = $this->addStop($plan['id'], ['place_id' => $this->place($name, 'cafe', 14.55 + $i / 100, 121.05)->id])
                ->json("plan.stops.$i.id");
        }

        $this->actingAs($this->ben)->putJson("/api/plans/{$plan['id']}/stops/order", ['stop_ids' => [$ids[2], $ids[0], $ids[1]]])
            ->assertOk()->assertJsonPath('plan.stops.0.name', 'C')->assertJsonPath('plan.stops.0.travel_min', null);

        $this->actingAs($this->ana)->putJson("/api/plans/{$plan['id']}/stops/order", ['stop_ids' => [$ids[0]]])
            ->assertJsonValidationErrors('stop_ids');

        $this->actingAs($this->ana)->deleteJson("/api/stops/{$ids[0]}")
            ->assertOk()
            ->assertJsonCount(2, 'plan.stops')
            ->assertJsonPath('plan.stops.1.position', 1);
    }

    public function test_completing_stops_tracks_spend_status_and_feeds_price_reports(): void
    {
        $plan = $this->newPlan();
        $a = $this->addStop($plan['id'], ['place_id' => $this->place('A', 'cafe', 14.55, 121.05)->id])->json('plan.stops.0');
        $b = $this->addStop($plan['id'], ['place_id' => $this->place('B', 'cafe', 14.551, 121.05)->id])->json('plan.stops.1');

        $this->actingAs($this->ben)->putJson("/api/stops/{$a['id']}/complete", ['spent_total' => 700])
            ->assertOk()
            ->assertJsonPath('plan.status', 'in_progress')
            ->assertJsonPath('plan.totals.spent', 700)
            ->assertJsonPath('plan.stops.0.completed_by', $this->ben->id);
        $this->assertDatabaseHas('place_price_reports', ['user_id' => $this->ben->id, 'amount_per_person' => 350]);

        $this->actingAs($this->ana)->putJson("/api/stops/{$b['id']}/complete")->assertJsonPath('plan.status', 'done');
        $this->actingAs($this->ana)->deleteJson("/api/stops/{$b['id']}/complete")->assertJsonPath('plan.status', 'in_progress');
    }

    public function test_checklist(): void
    {
        $plan = $this->newPlan();
        $item = $this->actingAs($this->ana)->postJson("/api/plans/{$plan['id']}/checklist", ['label' => 'Book a table'])
            ->assertCreated()->json('plan.checklist.0');

        $this->actingAs($this->ben)->patchJson("/api/checklist/{$item['id']}", ['done' => true])
            ->assertJsonPath('plan.checklist.0.done', true)
            ->assertJsonPath('plan.checklist.0.done_by', $this->ben->id);

        $this->actingAs($this->ana)->deleteJson("/api/checklist/{$item['id']}")->assertJsonCount(0, 'plan.checklist');
    }

    public function test_changes_are_broadcast_to_both_partners(): void
    {
        Event::fake([PlanChanged::class]);
        $plan = $this->newPlan();

        $this->actingAs($this->ben)->patchJson("/api/plans/{$plan['id']}", ['title' => 'New title']);

        Event::assertDispatched(PlanChanged::class, fn (PlanChanged $e) => $e->planId === $plan['id']
            && $e->byUserId === $this->ben->id
            && collect($e->broadcastOn())->map->name->sort()->values()->all()
                === collect(["private-user.{$this->ana->id}", "private-user.{$this->ben->id}"])->sort()->values()->all());
    }

    public function test_delete_plan(): void
    {
        $plan = $this->newPlan();
        $this->actingAs($this->ben)->deleteJson("/api/plans/{$plan['id']}")->assertOk();
        $this->assertSame(0, DatePlan::count());
    }

    public function test_plan_list_splits_upcoming_and_past(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1));
        $this->newPlan(['date' => '2026-11-20', 'title' => 'Old']);
        $this->newPlan(['date' => '2026-12-10', 'title' => 'Later']);
        $this->newPlan(['date' => '2026-12-03', 'title' => 'Soon']);

        $this->actingAs($this->ana)->getJson('/api/plans')
            ->assertJsonPath('upcoming.0.title', 'Soon')
            ->assertJsonPath('upcoming.1.title', 'Later')
            ->assertJsonPath('past.0.title', 'Old');
    }

    public function test_plan_list_without_a_range_is_capped(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 1));
        foreach (range(1, 8) as $i) {
            $this->newPlan(['date' => "2026-12-1$i", 'title' => "Next $i"]);
            $this->newPlan(['date' => "2026-10-1$i", 'title' => "Before $i"]);
        }

        $this->actingAs($this->ana)->getJson('/api/plans')
            ->assertJsonCount(6, 'upcoming')->assertJsonPath('upcoming.0.title', 'Next 1')
            ->assertJsonCount(6, 'past')->assertJsonPath('past.0.title', 'Before 8');
    }

    public function test_plan_list_for_a_date_range_includes_both_ends_only(): void
    {
        foreach (['2026-11-28', '2026-11-29', '2026-12-31', '2027-01-09', '2027-01-10'] as $date) {
            $this->newPlan(['date' => $date, 'title' => $date]);
        }
        $url = '/api/plans?from=2026-11-29&to=2027-01-09';

        $response = $this->actingAs($this->ben)->getJson($url)->assertOk()->assertJsonPath('truncated', false);
        $this->assertSame(['2026-11-29', '2026-12-31', '2027-01-09'], array_column($response->json('plans'), 'date'));
        $this->actingAs(User::factory()->create())->getJson($url)->assertJsonCount(0, 'plans');
    }

    public function test_plan_list_rejects_bad_or_too_long_ranges(): void
    {
        $get = fn (string $query) => $this->actingAs($this->ana)->getJson("/api/plans?$query");

        $get('from=2028-01-01&to=2028-12-31')->assertOk();       // a whole leap year
        $get('from=2028-01-01&to=2029-01-01')->assertJsonValidationErrors('to');
        $get('from=2026-12-10&to=2026-12-01')->assertJsonValidationErrors('to');
        $get('from=2026-12-01')->assertJsonValidationErrors('to');
        $get('from=December&to=2026-12-31')->assertJsonValidationErrors('from');
    }

    public function test_plan_list_cover_comes_from_a_stop(): void
    {
        $plan = $this->newPlan();
        $this->actingAs($this->ana)->getJson('/api/plans')->assertJsonPath('upcoming.0.cover', null);

        $cafe = $this->place('Café', 'cafe', 14.55, 121.05);
        $museum = $this->place('Museum', 'museum', 14.551, 121.05);
        $this->addStop($plan['id'], ['custom_name' => 'Flowers']);
        $this->addStop($plan['id'], ['place_id' => $cafe->id]);
        $this->addStop($plan['id'], ['place_id' => $museum->id]);
        $this->travelTo(now()->setDate(2026, 12, 1));

        // No photos yet: the first spot's type.
        $this->actingAs($this->ana)->getJson('/api/plans')
            ->assertJsonPath('upcoming.0.cover', ['category' => 'cafe', 'url' => null, 'credit' => null]);

        DB::table('place_open_photos')->insert([
            'place_id' => $museum->id, 'url' => 'https://upload.test/museum.jpg', 'author' => 'Juan', 'license' => 'CC BY 4.0',
            'source_url' => 'https://commons.test/museum', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($this->ana)->getJson('/api/plans')
            ->assertJsonPath('upcoming.0.cover.category', 'museum')
            ->assertJsonPath('upcoming.0.cover.url', 'https://upload.test/museum.jpg')
            ->assertJsonPath('upcoming.0.cover.credit', 'Juan · CC BY 4.0 · Wikimedia Commons');
    }

    public function test_routing_uses_osrm_when_available(): void
    {
        config(['services.osrm.url' => 'http://osrm-up.test']);
        Http::fake(['osrm-up.test/*' => Http::response(['routes' => [[
            'legs' => [['duration' => 600, 'distance' => 3000]],
            'geometry' => ['type' => 'LineString', 'coordinates' => [[121.05, 14.55], [121.06, 14.56]]],
        ]]])]);

        $route = app(RoutingService::class)->route([['lat' => 14.55, 'lng' => 121.05], ['lat' => 14.56, 'lng' => 121.06]], 'car');

        $this->assertSame('osrm', $route['source']);
        $this->assertSame(14, $route['legs'][0]['minutes']); // 10 min free-flow × 1.4 traffic
        $this->assertSame(3000, $route['legs'][0]['meters']);
    }

    public function test_broadcast_auth_for_plan_presence_channel(): void
    {
        Event::fake([PlanChanged::class]);
        $plan = $this->newPlan();
        // Channel rules are registered on the active broadcaster, so switch first, then load them.
        config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.key' => 'k', 'broadcasting.connections.reverb.secret' => 's', 'broadcasting.connections.reverb.app_id' => '1']);
        require base_path('routes/channels.php');
        $stranger = User::factory()->create();

        $this->actingAs($this->ben)->postJson('/api/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-plan.{$plan['id']}"])
            ->assertOk()->assertJsonStructure(['auth', 'channel_data']);
        $this->actingAs($stranger)->postJson('/api/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-plan.{$plan['id']}"])
            ->assertForbidden();
        $this->actingAs($stranger)->postJson('/api/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "private-user.{$this->ana->id}"])
            ->assertForbidden();
    }
}
