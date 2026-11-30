<?php

namespace Tests\Feature;

use App\Models\Interest;
use App\Models\Place;
use App\Models\User;
use App\Services\Couples\CoupleService;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AiPlanningTest extends TestCase
{
    use RefreshDatabase;

    private const LAT = 14.5500;

    private const LNG = 121.0500;

    private User $ana;

    private User $ben;

    /** @var array<string, Place> */
    private array $places = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(InterestSeeder::class);
        config([
            'services.osrm.url' => 'http://osrm.test',
            'ai.gemini.key' => null,
            'ai.groq.key' => null,
            'ai.gemini.url' => 'https://gemini.test/v1beta',
            'ai.groq.url' => 'https://groq.test/v1',
        ]);
        Http::fake(['osrm.test/*' => Http::response(null, 500)]);

        $this->ana = User::factory()->create(['name' => 'Ana Santos', 'email' => 'ana@example.com']);
        $this->ben = User::factory()->create(['name' => 'Ben Cruz', 'email' => 'ben@example.com']);
        $couples = app(CoupleService::class);
        $couples->accept($this->ben, $couples->createInvite($this->ana)->code);

        $this->likes($this->ana, ['coffee' => 2, 'movies' => 1, 'parks' => 1]);
        $this->likes($this->ben, ['coffee' => 2, 'movies' => 2, 'samgyup' => 1]);

        // A small neighbourhood around BGC.
        $this->spot('Kape Kanto', 'cafe', 0.001, 180, 400);
        $this->spot('Sweet Spot', 'dessert', 0.002, 120, 300);
        $this->spot('Uptown Cinema', 'cinema', 0.003, 350, 600, 'entry');
        $this->spot('Burgos Park', 'park', 0.004, 0, 0, 'entry', 'outdoor');
        $this->spot('Seoul Grill', 'restaurant', 0.005, 500, 700, 'person', 'indoor', 'korean');
        $this->spot('Tapsi Place', 'fast_food', 0.006, 120, 250);
        $this->spot('Fancy Steak', 'restaurant', 0.007, 2500, 4000);
        $this->spot('Far Away Café', 'cafe', 0.5, 180, 400);   // ~55 km away
    }

    private function likes(User $user, array $weights): void
    {
        foreach ($weights as $slug => $w) {
            $user->interests()->attach(Interest::where('slug', $slug)->value('id'), ['weight' => $w]);
        }
    }

    private function spot(string $name, string $cat, float $dLat, int $min, int $max, string $per = 'person', string $setting = 'indoor', ?string $cuisine = null): void
    {
        static $osm = 1;
        $this->places[$name] = Place::create([
            'osm_type' => 'n', 'osm_id' => $osm++, 'name' => $name, 'category' => $cat, 'cuisine' => $cuisine,
            'location' => Place::point(self::LAT + $dLat, self::LNG), 'setting' => $setting, 'tags' => [],
            'price_min' => $min, 'price_max' => $max, 'price_per' => $per, 'price_source' => 'category',
        ]);
    }

    private function plan(array $overrides = []): int
    {
        return $this->actingAs($this->ana)->postJson('/api/plans', [
            'title' => 'Date night', 'date' => '2026-12-05', 'start_time' => '17:00', 'transport' => 'walk',
            'budget_total' => 3000, ...$overrides,
        ])->json('plan.id');
    }

    private function generate(int $planId, array $body = [])
    {
        return $this->actingAs($this->ana)->postJson("/api/plans/$planId/generate", ['lat' => self::LAT, 'lng' => self::LNG, 'stops' => 3, ...$body]);
    }

    /** Fake Gemini reply that picks the first N place ids it was offered. */
    private function geminiPicks(int $n = 3, string $reason = 'Partner A and Partner B both love this.'): \Closure
    {
        return function (Request $request) use ($n, $reason) {
            preg_match_all('/#(\d+) \|/', $request['contents'][0]['parts'][0]['text'], $m);
            $stops = array_map(fn ($id) => ['place_id' => (int) $id, 'duration_min' => 75, 'reason' => $reason], array_slice($m[1], 0, $n));

            return Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
                'title' => 'Coffee & a Movie', 'summary' => 'A cozy night for Partner A and Partner B.',
                'stops' => $stops, 'checklist' => ['Buy movie tickets', 'Bring a jacket'],
            ])]]]]], 'usageMetadata' => ['promptTokenCount' => 900, 'candidatesTokenCount' => 200]]);
        };
    }

    public function test_rule_based_plan_without_ai_keys(): void
    {
        $planId = $this->plan();
        $response = $this->generate($planId)->assertOk()->assertJsonPath('planner', 'rules');

        $stops = $response->json('plan.stops');
        $this->assertCount(3, $stops);
        $this->assertNotContains('Far Away Café', array_column($stops, 'name'));
        $this->assertNotContains('Fancy Steak', array_column($stops, 'name'));   // over the ₱1,500/person budget
        // A meal is always part of the arc.
        $this->assertNotEmpty(array_intersect(['restaurant', 'fast_food'], array_map(fn ($s) => $s['place']['category']['key'], $stops)));
        $this->assertSame('17:00', $stops[0]['start_time']);
        $this->assertNotEmpty($stops[0]['ai_reason']);
        $this->assertStringContainsString('3-stop', $response->json('plan.ai_summary'));
        $this->assertLessThanOrEqual(3000, $response->json('plan.totals.estimated'));
        $this->assertDatabaseHas('ai_requests', ['provider' => 'rules', 'kind' => 'plan', 'success' => false]);
    }

    public function test_rule_based_reasons_blend_both_partners(): void
    {
        $response = $this->generate($this->plan(), ['stops' => 4])->assertOk();
        $reasons = implode(' ', array_column($response->json('plan.stops'), 'ai_reason'));

        // Coffee is ♥ for both; movies is ♥ for Ben only.
        $this->assertMatchesRegularExpression('/You both (love|enjoy)|Ana|Ben/', $reasons);
        $this->assertStringNotContainsString('Partner A', $reasons);
    }

    public function test_rule_based_plan_has_the_number_of_stops_asked_for(): void
    {
        foreach ([2, 3, 4, 5] as $wanted) {
            $response = $this->generate($this->plan(), ['stops' => $wanted])->assertOk()->assertJsonPath('note', null);

            $stops = $response->json('plan.stops');
            $this->assertCount($wanted, $stops, "asked for $wanted stops");
            $this->assertCount($wanted, array_unique(array_column($stops, 'name')));
            $this->assertLessThanOrEqual(3000, $response->json('plan.totals.estimated'));
        }
    }

    public function test_a_shorter_plan_says_why(): void
    {
        // Only two cafés and desserts fit this budget outdoors or in, besides the free park.
        Place::query()->whereIn('name', ['Uptown Cinema', 'Seoul Grill', 'Tapsi Place', 'Fancy Steak'])->delete();

        $response = $this->generate($this->plan(), ['stops' => 5])->assertOk();

        $this->assertCount(3, $response->json('plan.stops'));
        $this->assertSame('Only 3 spots fit this area and budget, so this plan has 3 stops instead of 5.', $response->json('note'));
    }

    public function test_ai_answer_with_too_few_stops_is_rejected(): void
    {
        config(['ai.gemini.key' => 'g']);
        Http::fake(['gemini.test/*' => $this->geminiPicks(3)]);

        $response = $this->generate($this->plan(), ['stops' => 4])->assertOk()->assertJsonPath('planner', 'rules');

        $this->assertCount(4, $response->json('plan.stops'));
    }

    public function test_gemini_plan_is_personalized_and_prompt_is_private(): void
    {
        config(['ai.gemini.key' => 'test-key']);
        Http::fake(['gemini.test/*' => $this->geminiPicks()]);

        $planId = $this->plan();
        $response = $this->generate($planId)->assertOk()
            ->assertJsonPath('planner', 'gemini')
            ->assertJsonPath('plan.title', 'Coffee & a Movie')
            ->assertJsonPath('plan.ai_summary', 'A cozy night for Ana and Ben.')
            ->assertJsonPath('plan.stops.0.ai_reason', 'Ana and Ben both love this.')
            ->assertJsonPath('plan.stops.0.duration_min', 75);

        $this->assertContains('Buy movie tickets', array_column($response->json('plan.checklist'), 'label'));

        Http::assertSent(function (Request $request) {
            if (! str_contains($request->url(), 'gemini.test')) {
                return false;
            }
            $prompt = json_encode($request->data());

            return $request->hasHeader('x-goog-api-key', 'test-key')
                && ! str_contains($prompt, 'Ana') && ! str_contains($prompt, 'Ben')
                && ! str_contains($prompt, '@example.com')
                && str_contains($prompt, 'Partner A likes')
                && $request['generationConfig']['responseMimeType'] === 'application/json';
        });
        $this->assertDatabaseHas('ai_requests', ['provider' => 'gemini', 'success' => true, 'tokens_in' => 900]);
    }

    public function test_invented_place_gets_one_retry_then_falls_over_to_groq(): void
    {
        config(['ai.gemini.key' => 'g', 'ai.groq.key' => 'q']);
        $groqPick = $this->places['Kape Kanto']->id;
        Http::fake([
            'gemini.test/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
                'title' => 'x', 'summary' => 'x', 'checklist' => [],
                'stops' => [['place_id' => 999999, 'duration_min' => 60, 'reason' => 'made up'], ['place_id' => 999998, 'duration_min' => 60, 'reason' => 'made up']],
            ])]]]]]]),
            'groq.test/*' => Http::response(['choices' => [['message' => ['content' => json_encode([
                'title' => 'Groq date', 'summary' => 'Nice.', 'checklist' => ['Bring cash'],
                'stops' => [
                    ['place_id' => $groqPick, 'duration_min' => 60, 'reason' => 'Coffee first.'],
                    ['place_id' => $this->places['Seoul Grill']->id, 'duration_min' => 90, 'reason' => 'Samgyup for Partner B.'],
                ],
            ])]]], 'usage' => ['prompt_tokens' => 800, 'completion_tokens' => 150]]),
        ]);

        $response = $this->generate($this->plan(), ['stops' => 2])->assertOk()->assertJsonPath('planner', 'groq');

        $this->assertSame('Samgyup for Ben.', $response->json('plan.stops.1.ai_reason'));
        Http::assertSentCount(3 + count(Http::recorded(fn ($r) => str_contains($r->url(), 'osrm.test'))));
        $retry = collect(Http::recorded())->map(fn ($pair) => $pair[0])
            ->filter(fn ($r) => str_contains($r->url(), 'gemini.test'))->values()[1];
        $this->assertStringContainsString('previous answer was rejected', $retry['contents'][0]['parts'][0]['text']);
    }

    public function test_quota_error_and_total_failure_fall_back_to_rules_with_a_note(): void
    {
        config(['ai.gemini.key' => 'g', 'ai.groq.key' => 'q']);
        Http::fake(['gemini.test/*' => Http::response([], 429), 'groq.test/*' => Http::response([], 503)]);

        $this->generate($this->plan())->assertOk()
            ->assertJsonPath('planner', 'rules')
            ->assertJsonPath('note', "The AI planner is busy right now, so this plan was made with DateMate's built-in planner.");

        $this->assertStringContainsString('gemini: Gemini quota reached', \DB::table('ai_requests')->value('error'));
    }

    public function test_daily_limit_is_shared_by_the_couple_and_rules_take_over(): void
    {
        config(['ai.gemini.key' => 'g', 'ai.daily_limits.plan' => 1]);
        Http::fake(['gemini.test/*' => $this->geminiPicks()]);

        $this->generate($this->plan())->assertJsonPath('planner', 'gemini');
        $this->actingAs($this->ben)->getJson('/api/ai/usage')->assertJsonPath('plans_left', 0)->assertJsonPath('ai_enabled', true);

        $planId = $this->plan();
        $this->actingAs($this->ben)->postJson("/api/plans/$planId/generate", ['lat' => self::LAT, 'lng' => self::LNG])
            ->assertOk()->assertJsonPath('planner', 'rules')->assertJsonFragment(['note' => "You've used today's AI plans, so this one was made with DateMate's built-in planner."]);
    }

    public function test_regenerating_replaces_stops_and_keeps_checklist(): void
    {
        $planId = $this->plan();
        $this->actingAs($this->ana)->postJson("/api/plans/$planId/checklist", ['label' => 'Gift']);
        $this->generate($planId);
        $response = $this->generate($planId, ['stops' => 2])->assertOk();

        $this->assertCount(2, $response->json('plan.stops'));
        $this->assertContains('Gift', array_column($response->json('plan.checklist'), 'label'));
        $this->assertSame(count(array_unique(array_column($response->json('plan.checklist'), 'label'))), count($response->json('plan.checklist')));
    }

    public function test_generate_validation_and_nothing_nearby(): void
    {
        $planId = $this->plan();
        $this->generate($planId, ['lat' => 40.7, 'lng' => -74.0])->assertJsonValidationErrors(['lat', 'lng']);
        // Tiny budget: nothing fits (only the free park).
        $poor = $this->plan(['budget_total' => 100]);
        $this->generate($poor, ['setting' => 'indoor'])->assertUnprocessable()->assertJsonStructure(['message']);

        $stranger = User::factory()->create();
        $this->actingAs($stranger)->postJson("/api/plans/$planId/generate", ['lat' => self::LAT, 'lng' => self::LNG])->assertNotFound();
    }

    public function test_tweak_cheaper_closer_indoor_and_swap(): void
    {
        $planId = $this->plan(['budget_total' => null]);
        $this->actingAs($this->ana)->postJson("/api/plans/$planId/stops", ['place_id' => $this->places['Kape Kanto']->id]);
        $dinner = $this->actingAs($this->ana)->postJson("/api/plans/$planId/stops", ['place_id' => $this->places['Fancy Steak']->id])
            ->json('plan.stops.1.id');

        $cheaper = $this->actingAs($this->ben)->postJson("/api/stops/$dinner/tweak", ['action' => 'cheaper'])->assertOk();
        $this->assertContains($cheaper->json('plan.stops.1.name'), ['Seoul Grill', 'Tapsi Place']);
        $this->assertNotEmpty($cheaper->json('plan.stops.1.ai_reason'));
        $this->assertSame('rules', $cheaper->json('planner'));

        $swap = $this->actingAs($this->ana)->postJson("/api/stops/$dinner/tweak", ['action' => 'swap'])->assertOk();
        $this->assertNotSame($cheaper->json('plan.stops.1.name'), $swap->json('plan.stops.1.name'));
        $this->assertContains($swap->json('plan.stops.1.place.category.key'), ['restaurant', 'fast_food']);

        $outdoor = $this->actingAs($this->ana)->postJson("/api/stops/$dinner/tweak", ['action' => 'outdoor'])->assertOk();
        $this->assertSame('Burgos Park', $outdoor->json('plan.stops.1.name'));
        // The new stop starts right after the café (ends 18:00) plus a few minutes' walk.
        $this->assertContains($outdoor->json('plan.stops.1.start_time'), ['18:05', '18:10']);
    }

    public function test_tweak_with_no_options_explains_why(): void
    {
        $planId = $this->plan(['budget_total' => null]);
        $stop = $this->actingAs($this->ana)->postJson("/api/plans/$planId/stops", ['place_id' => $this->places['Tapsi Place']->id])
            ->json('plan.stops.0.id');

        $this->actingAs($this->ana)->postJson("/api/stops/$stop/tweak", ['action' => 'cheaper'])
            ->assertUnprocessable()->assertJsonPath('message', 'No cheaper options nearby.');
        $this->actingAs($this->ana)->postJson("/api/stops/$stop/tweak", ['action' => 'teleport'])->assertJsonValidationErrors('action');
    }

    public function test_tweak_uses_ai_pick_when_available(): void
    {
        config(['ai.gemini.key' => 'g']);
        $planId = $this->plan(['budget_total' => null]);
        $stop = $this->actingAs($this->ana)->postJson("/api/plans/$planId/stops", ['place_id' => $this->places['Fancy Steak']->id])
            ->json('plan.stops.0.id');
        $target = $this->places['Seoul Grill']->id;
        Http::fake(['gemini.test/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
            'place_id' => $target, 'reason' => 'Partner B gets his samgyup fix.',
        ])]]]]]])]);

        $this->actingAs($this->ana)->postJson("/api/stops/$stop/tweak", ['action' => 'cheaper'])
            ->assertOk()
            ->assertJsonPath('planner', 'gemini')
            ->assertJsonPath('plan.stops.0.name', 'Seoul Grill')
            ->assertJsonPath('plan.stops.0.ai_reason', 'Ben gets his samgyup fix.');
    }

    // ---- Solo and groups ---------------------------------------------------------------------

    /** A circle with Ana, Ben and Cara. Returns Cara and the circle's id. */
    private function makeGroup(): array
    {
        $couples = app(CoupleService::class);
        $circle = $couples->createCircle($this->ana, 'Barkada', null);
        $cara = User::factory()->create(['name' => 'Cara Reyes', 'email' => 'cara@example.com']);
        $code = $circle->invites()->open()->value('code');
        $couples->accept($this->ben, $code);
        $couples->accept($cara, $code);
        $this->likes($cara, ['coffee' => 1, 'desserts' => 2, 'parks' => 1]);

        return [$cara, $circle->id];
    }

    public function test_group_prompt_uses_person_labels_party_size_and_stays_private(): void
    {
        [$cara, $circleId] = $this->makeGroup();
        config(['ai.gemini.key' => 'test-key']);
        Http::fake(['gemini.test/*' => $this->geminiPicks(3, 'Person A, Person B and Person C will love this.')]);

        // A couple plan, switched to the circle right in the planner.
        $planId = $this->plan(['budget_total' => 5000]);
        $this->generate($planId, ['party_type' => 'group', 'group_id' => $circleId, 'party_size' => 5])->assertOk()
            ->assertJsonPath('planner', 'gemini')
            ->assertJsonPath('plan.party.type', 'group')
            ->assertJsonPath('plan.party_size', 5)
            ->assertJsonPath('plan.stops.0.ai_reason', 'Ana, Ben and Cara will love this.');

        Http::assertSent(function (Request $request) {
            if (! str_contains($request->url(), 'gemini.test')) {
                return false;
            }
            $prompt = json_encode($request->data(), JSON_UNESCAPED_UNICODE);

            return str_contains($prompt, 'Person A likes') && str_contains($prompt, 'Person C likes')
                && ! str_contains($prompt, 'Partner A')
                && str_contains($prompt, 'a group of 5 friends')
                && str_contains($prompt, '₱5,000 total for 5')
                && str_contains($prompt, 'interests are known for 3 of them')
                && ! str_contains($prompt, 'Cara') && ! str_contains($prompt, 'cara@example.com');
        });
        // The daily AI allowance is shared with a partner, not with a whole circle.
        $this->actingAs($this->ben)->getJson('/api/ai/usage')->assertJsonPath('plans_left', config('ai.daily_limits.plan') - 1);
        $this->actingAs($cara)->getJson('/api/ai/usage')->assertJsonPath('plans_left', config('ai.daily_limits.plan'));
        $this->actingAs($cara)->getJson("/api/plans/$planId")->assertOk();
    }

    public function test_group_rule_based_plan_budgets_per_person_by_party_size(): void
    {
        [, $circleId] = $this->makeGroup();
        // ₱3,000 for 6 is ₱500 each: the cinema (₱350–600) is still fine, Fancy Steak is not.
        $response = $this->generate($this->plan(['party_type' => 'group', 'group_id' => $circleId, 'party_size' => 6]))->assertOk()->assertJsonPath('planner', 'rules');

        $names = array_column($response->json('plan.stops'), 'name');
        $this->assertNotContains('Fancy Steak', $names);
        $this->assertStringContainsString('group outing', $response->json('plan.ai_summary'));
        $this->assertStringNotContainsString('Person ', implode(' ', array_column($response->json('plan.stops'), 'ai_reason')));
        $this->assertLessThanOrEqual(3000, $response->json('plan.totals.estimated'));
    }

    public function test_solo_plan_is_planned_for_one(): void
    {
        $solo = User::factory()->create(['name' => 'Sol Tan', 'email' => 'sol@example.com']);
        $solo->preferences()->create([
            'budget_per_date' => 800, 'vibe' => 3, 'setting' => 'any', 'transport' => 'walk', 'max_travel_km' => 5, 'diet' => [], 'party' => 'solo',
        ]);
        $this->likes($solo, ['coffee' => 2, 'movies' => 1, 'bookstores' => 1]);
        config(['ai.gemini.key' => 'test-key']);
        Http::fake(['gemini.test/*' => $this->geminiPicks(2, 'Person A gets a quiet coffee.')]);

        $planId = $this->actingAs($solo)->postJson('/api/plans', [
            'title' => 'Me time', 'date' => '2026-12-05', 'start_time' => '17:00', 'transport' => 'walk',
        ])->assertCreated()->assertJsonPath('plan.party_size', 1)->json('plan.id');

        $this->actingAs($solo)->postJson("/api/plans/$planId/generate", ['lat' => self::LAT, 'lng' => self::LNG, 'stops' => 2])
            ->assertOk()->assertJsonPath('plan.stops.0.ai_reason', 'Sol gets a quiet coffee.');

        Http::assertSent(function (Request $request) {
            if (! str_contains($request->url(), 'gemini.test')) {
                return false;
            }
            $prompt = json_encode($request->data(), JSON_UNESCAPED_UNICODE);

            return str_contains($prompt, 'one person going out on their own')
                && str_contains($prompt, 'Planning a solo outing for Person A')
                && str_contains($prompt, '₱800 total for you')
                && ! str_contains($prompt, 'Person B') && ! str_contains($prompt, 'Sol');
        });

        // Without AI, the built-in planner talks to one person.
        config(['ai.gemini.key' => null]);
        $response = $this->actingAs($solo)->postJson("/api/plans/$planId/generate", ['lat' => self::LAT, 'lng' => self::LNG, 'stops' => 3])
            ->assertOk()->assertJsonPath('planner', 'rules');
        $this->assertStringContainsString('solo outing', $response->json('plan.ai_summary'));
        $this->assertStringNotContainsString('You both', implode(' ', array_column($response->json('plan.stops'), 'ai_reason')));
    }
}
