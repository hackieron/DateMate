<?php

namespace Tests\Feature\Places;

use App\Models\Place;
use App\Services\Places\OsmImporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class OsmImportTest extends TestCase
{
    use RefreshDatabase;

    private function importFixture(): array
    {
        return app(OsmImporter::class)->import(base_path('tests/Fixtures/places.geojsonseq'));
    }

    public function test_imports_named_date_spots_only(): void
    {
        $result = $this->importFixture();

        $this->assertSame(4, $result['imported']);
        $this->assertSame(2, $result['skipped']); // the bank and the unnamed café
        $this->assertEqualsCanonicalizing(
            ['cafe', 'fast_food', 'mall', 'park'],
            Place::pluck('category')->all(),
        );
    }

    public function test_stores_location_hours_setting_and_price(): void
    {
        $this->importFixture();

        $cafe = Place::withCoordinates()->where('osm_id', 1001)->first();
        $this->assertEqualsWithDelta(14.5508, $cafe->lat, 0.0001);
        $this->assertEqualsWithDelta(121.0509, $cafe->lng, 0.0001);
        $this->assertSame('both', $cafe->setting);
        $this->assertSame([[420, 1320]], $cafe->hours['mo']);
        $this->assertSame('category', $cafe->price_source);

        $this->assertSame('brand', Place::where('osm_id', 1002)->value('price_source'));
        $this->assertSame(0, Place::where('osm_id', 1005)->value('price_max'));
    }

    public function test_area_gets_a_point_inside_it(): void
    {
        $this->importFixture();

        $mall = Place::withCoordinates()->where('osm_type', 'w')->where('osm_id', 2001)->first();
        $this->assertTrue($mall->lat > 14.55 && $mall->lat < 14.552);
        $this->assertTrue($mall->lng > 121.053 && $mall->lng < 121.055);
    }

    public function test_reimport_updates_and_prunes_but_keeps_reported_prices(): void
    {
        $this->importFixture();
        $cafe = Place::where('osm_id', 1001)->first();
        $cafe->forceFill(['price_min' => 250, 'price_max' => 300, 'price_source' => 'reports'])->save();
        DB::table('places')->insert([
            'osm_type' => 'n', 'osm_id' => 9999, 'name' => 'Closed Down Café', 'category' => 'cafe',
            'location' => Place::point(14.5, 121.0), 'setting' => 'indoor', 'tags' => '{}',
            'seen_at' => now()->subMonth(),
        ]);

        $this->travel(1)->minutes();
        $result = $this->importFixture();

        $this->assertSame(1, $result['removed']);
        $this->assertSame(4, Place::count());
        $this->assertSame('reports', $cafe->fresh()->price_source);
        $this->assertSame(250, $cafe->fresh()->price_min);
    }

    public function test_keep_option_skips_pruning(): void
    {
        DB::table('places')->insert([
            'osm_type' => 'n', 'osm_id' => 9999, 'name' => 'Cebu Café', 'category' => 'cafe',
            'location' => Place::point(10.3, 123.9), 'setting' => 'indoor', 'tags' => '{}', 'seen_at' => now()->subDay(),
        ]);

        $result = app(OsmImporter::class)->import(base_path('tests/Fixtures/places.geojsonseq'), prune: false);

        $this->assertSame(0, $result['removed']);
        $this->assertSame(5, Place::count());
    }
}
