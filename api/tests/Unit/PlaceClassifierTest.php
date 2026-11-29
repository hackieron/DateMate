<?php

namespace Tests\Unit;

use App\Services\Places\PlaceClassifier;
use App\Services\Places\PriceResolver;
use Tests\TestCase;

class PlaceClassifierTest extends TestCase
{
    private PlaceClassifier $classifier;

    protected function setUp(): void
    {
        parent::setUp();
        $this->classifier = new PlaceClassifier;
    }

    public function test_categories_from_tags(): void
    {
        $cases = [
            'cafe' => ['amenity' => 'cafe'],
            'milk_tea' => ['amenity' => 'cafe', 'cuisine' => 'coffee_shop;bubble_tea'],
            'restaurant' => ['amenity' => 'restaurant', 'cuisine' => 'korean'],
            'mall' => ['shop' => 'mall'],
            'park' => ['leisure' => 'park'],
            'karaoke' => ['amenity' => 'karaoke_box'],
            'museum' => ['tourism' => 'museum'],
        ];

        foreach ($cases as $expected => $tags) {
            $this->assertSame($expected, $this->classifier->category($tags), json_encode($tags));
        }
    }

    public function test_non_date_spots_are_ignored(): void
    {
        $this->assertNull($this->classifier->category(['amenity' => 'bank']));
        $this->assertNull($this->classifier->category(['cuisine' => 'bubble_tea'])); // cuisine alone isn't a place
        $this->assertNull($this->classifier->category(['shop' => 'hardware']));
    }

    public function test_setting(): void
    {
        $this->assertSame('indoor', $this->classifier->setting('cafe', []));
        $this->assertSame('both', $this->classifier->setting('cafe', ['outdoor_seating' => 'yes']));
        $this->assertSame('outdoor', $this->classifier->setting('park', []));
    }

    public function test_interest_mapping(): void
    {
        $this->assertSame(['samgyup'], $this->classifier->interests('restaurant', 'korean'));
        $this->assertSame([], $this->classifier->interests('restaurant', null));
        $this->assertSame([], $this->classifier->interests('restaurant', 'asian'));
        $this->assertContains('cinema', $this->classifier->categoriesFor(['movies']));
        $this->assertContains('restaurant', $this->classifier->categoriesFor(['samgyup']));
    }

    public function test_price_sources(): void
    {
        $prices = new PriceResolver;

        $this->assertSame(['min' => 0, 'max' => 0, 'per' => 'entry', 'source' => 'osm'], $prices->fromTags('museum', 'National Museum', ['fee' => 'no']));
        $this->assertSame(150, $prices->fromTags('fast_food', 'Jollibee Ayala', [])['min']);
        $this->assertSame('brand', $prices->fromTags('fast_food', 'X', ['brand' => 'Jollibee'])['source']);
        $this->assertSame(['min' => 180, 'max' => 400, 'per' => 'person', 'source' => 'category'], $prices->fromTags('cafe', 'Some Café', []));
        $this->assertSame(250, $prices->fromTags('park', 'Eco Park', ['fee' => 'PHP 250'])['min']);
    }
}
