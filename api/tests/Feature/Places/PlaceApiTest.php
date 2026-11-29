<?php

namespace Tests\Feature\Places;

use App\Models\Interest;
use App\Models\Place;
use App\Models\User;
use App\Services\Couples\CoupleService;
use App\Services\Places\OpeningHours;
use Database\Seeders\InterestSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PlaceApiTest extends TestCase
{
    use RefreshDatabase;

    // Around BGC, Taguig.
    private const LAT = 14.5500;

    private const LNG = 121.0500;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(InterestSeeder::class);
        $this->user = User::factory()->create();
        // Monday 12:00 noon, Manila.
        Carbon::setTestNow(Carbon::parse('2026-11-30 12:00', 'Asia/Manila'));
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function place(string $name, string $category, float $dLat, array $attrs = []): Place
    {
        static $osmId = 1;
        $hours = $attrs['opening_hours'] ?? null;

        return Place::create([
            'osm_type' => 'n', 'osm_id' => $osmId++, 'name' => $name, 'category' => $category,
            'location' => Place::point(self::LAT + $dLat, self::LNG), 'setting' => $attrs['setting'] ?? 'indoor',
            'tags' => [], 'hours' => OpeningHours::parse($hours), 'opening_hours' => $hours,
            'price_min' => $attrs['price_min'] ?? 200, 'price_max' => $attrs['price_max'] ?? 400,
            'price_per' => $attrs['price_per'] ?? 'person', 'price_source' => 'category',
        ]);
    }

    private function search(array $params = [], ?User $as = null)
    {
        return $this->actingAs($as ?? $this->user)
            ->getJson('/api/places?'.http_build_query(['lat' => self::LAT, 'lng' => self::LNG, ...$params]));
    }

    public function test_lists_nearby_places_closest_first_within_radius(): void
    {
        $this->place('Far Café', 'cafe', 0.02);    // ~2.2 km
        $this->place('Near Café', 'cafe', 0.001);  // ~110 m
        $this->place('Very Far', 'cafe', 0.2);     // ~22 km

        $this->search(['radius_km' => 5])
            ->assertOk()
            ->assertJsonCount(2, 'places')
            ->assertJsonPath('places.0.name', 'Near Café')
            ->assertJsonPath('places.0.category.emoji', '☕')
            ->assertJsonPath('places.1.name', 'Far Café');

        $this->assertEqualsWithDelta(111, $this->search()->json('places.0.distance_m'), 5);
    }

    public function test_filters_by_category_setting_and_price(): void
    {
        $this->place('Café', 'cafe', 0.001);
        $this->place('Park', 'park', 0.002, ['setting' => 'outdoor', 'price_min' => 0, 'price_max' => 0]);
        $this->place('Fancy', 'restaurant', 0.003, ['price_min' => 1500, 'price_max' => 3000]);
        $this->place('Hotel', 'hotel', 0.004, ['price_min' => 3000, 'price_max' => 5000, 'price_per' => 'group']);

        $names = fn ($r) => collect($r->json('places'))->pluck('name')->all();

        $this->assertSame(['Café', 'Fancy'], $names($this->search(['category' => 'cafe,restaurant'])));
        $this->assertSame(['Park'], $names($this->search(['setting' => 'outdoor'])));
        $this->assertSame(['Café', 'Park'], $names($this->search(['max_price' => 500])));
    }

    public function test_max_price_compares_group_prices_per_person(): void
    {
        $this->place('Café', 'cafe', 0.001);
        $this->place('Fancy', 'restaurant', 0.003, ['price_min' => 1500, 'price_max' => 3000]);
        $this->place('Hotel', 'hotel', 0.004, ['price_min' => 3000, 'price_max' => 5000, 'price_per' => 'group']);

        $names = collect($this->search(['max_price' => 1499])->json('places'))->pluck('name')->all();
        $this->assertSame(['Café'], $names);

        $names = collect($this->search(['max_price' => 1500])->json('places'))->pluck('name')->all();
        $this->assertSame(['Café', 'Fancy', 'Hotel'], $names);
    }

    public function test_open_at_drops_closed_places_but_keeps_unknown_hours(): void
    {
        $this->place('Open', 'cafe', 0.001, ['opening_hours' => 'Mo-Su 10:00-22:00']);
        $this->place('Closed', 'cafe', 0.002, ['opening_hours' => 'Mo-Su 18:00-23:00']);
        $this->place('Unknown', 'cafe', 0.003);

        $response = $this->search(['open_at' => 'now']);

        $this->assertSame(['Open', 'Unknown'], collect($response->json('places'))->pluck('name')->all());
        $response->assertJsonPath('places.0.open_now', true)->assertJsonPath('places.1.open_now', null);
    }

    public function test_match_couple_uses_shared_interests(): void
    {
        $partner = User::factory()->create();
        $movies = Interest::where('slug', 'movies')->value('id');
        $coffee = Interest::where('slug', 'coffee')->value('id');
        $karaoke = Interest::where('slug', 'karaoke')->value('id');
        $this->user->interests()->attach([$movies => ['weight' => 1], $coffee => ['weight' => 2]]);
        $partner->interests()->attach([$coffee => ['weight' => 1], $karaoke => ['weight' => 1]]);
        $invite = app(CoupleService::class)->createInvite($this->user);
        app(CoupleService::class)->accept($partner, $invite->code);

        $this->place('Cinema', 'cinema', 0.001);
        $this->place('Café', 'cafe', 0.002);
        $this->place('Karaoke', 'karaoke', 0.003);

        $this->assertSame(['Cinema', 'Café'], collect($this->search(['match' => 'me'])->json('places'))->pluck('name')->all());
        $this->assertSame(['Café'], collect($this->search(['match' => 'couple'])->json('places'))->pluck('name')->all());
    }

    public function test_name_search(): void
    {
        $this->place('Kape Kanto', 'cafe', 0.001);
        $this->place('Other', 'cafe', 0.002);

        $this->search(['q' => 'kape'])->assertJsonCount(1, 'places')->assertJsonPath('places.0.name', 'Kape Kanto');
    }

    public function test_map_returns_geojson_inside_bbox(): void
    {
        $this->place('Inside', 'cafe', 0.001);
        $this->place('Outside', 'cafe', 0.5);

        $this->actingAs($this->user)->getJson('/api/places/map?bbox=121.0,14.5,121.1,14.6&category=cafe')
            ->assertOk()
            ->assertJsonPath('type', 'FeatureCollection')
            ->assertJsonCount(1, 'features')
            ->assertJsonPath('features.0.properties.name', 'Inside')
            ->assertJsonPath('features.0.geometry.coordinates.0', self::LNG);
    }

    public function test_details_include_hours_and_good_for(): void
    {
        $place = $this->place('Cinema', 'cinema', 0.001, ['opening_hours' => 'Mo-Su 10:00-23:00']);

        $this->actingAs($this->user)->getJson("/api/places/{$place->id}")
            ->assertOk()
            ->assertJsonPath('place.name', 'Cinema')
            ->assertJsonPath('place.open_now', true)
            ->assertJsonPath('hours.0.day', 'Mo')
            ->assertJsonPath('hours.0.hours', '10:00 AM – 11:00 PM')
            ->assertJsonPath('good_for.0.slug', 'movies')
            ->assertJsonPath('osm_url', "https://www.openstreetmap.org/node/{$place->osm_id}");
    }

    public function test_favorites_are_shared_with_partner(): void
    {
        $partner = User::factory()->create(['name' => 'Ben']);
        app(CoupleService::class)->accept($partner, app(CoupleService::class)->createInvite($this->user)->code);
        $place = $this->place('Café', 'cafe', 0.001);

        $this->actingAs($partner)->putJson("/api/places/{$place->id}/favorite")->assertOk();

        $this->actingAs($this->user)->getJson('/api/favorites')
            ->assertJsonCount(1, 'places')
            ->assertJsonPath('places.0.saved_by_partner', true)
            ->assertJsonPath('places.0.saved_by_me', false);
        $this->actingAs($this->user)->getJson("/api/places/{$place->id}")
            ->assertJsonPath('saved_by_partner', true)
            ->assertJsonPath('partner_name', 'Ben')
            ->assertJsonPath('place.favorite', true);

        $this->actingAs($partner)->deleteJson("/api/places/{$place->id}/favorite")->assertOk();
        $this->actingAs($this->user)->getJson('/api/favorites')->assertJsonCount(0, 'places');
    }

    public function test_price_reports_replace_estimate_after_three(): void
    {
        $place = $this->place('Café', 'cafe', 0.001);

        foreach ([300, 350, 900] as $i => $amount) {
            $response = $this->actingAs(User::factory()->create())
                ->putJson("/api/places/{$place->id}/price-report", ['amount_per_person' => $amount])->assertOk();
            $this->assertSame($i < 2 ? 'category' : 'reports', $response->json('place.price.source'));
        }

        $response->assertJsonPath('place.price.min', 300)
            ->assertJsonPath('place.price.max', 350)
            ->assertJsonPath('place.price.estimated', false)
            ->assertJsonPath('price_reports', 3);
    }

    public function test_reporting_twice_updates_my_report(): void
    {
        $place = $this->place('Café', 'cafe', 0.001);
        $this->actingAs($this->user)->putJson("/api/places/{$place->id}/price-report", ['amount_per_person' => 300]);
        $this->actingAs($this->user)->putJson("/api/places/{$place->id}/price-report", ['amount_per_person' => 400])
            ->assertJsonPath('my_price_report', 400)
            ->assertJsonPath('price_reports', 1);
    }

    public function test_validation(): void
    {
        $this->actingAs($this->user)->getJson('/api/places')->assertJsonValidationErrors(['lat', 'lng']);
        $this->search(['setting' => 'space'])->assertJsonValidationErrors('setting');
        $this->actingAs($this->user)->getJson('/api/places/map?bbox=nope')->assertJsonValidationErrors('bbox');
        $this->actingAs($this->user)->getJson('/api/places/999999')->assertNotFound();
    }

    public function test_categories_endpoint(): void
    {
        $this->actingAs($this->user)->getJson('/api/places/categories')
            ->assertOk()
            ->assertJsonFragment(['key' => 'cafe', 'label' => 'Café', 'emoji' => '☕', 'setting' => 'indoor']);
    }
}
