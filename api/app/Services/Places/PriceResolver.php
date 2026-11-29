<?php

namespace App\Services\Places;

use App\Models\Place;
use Illuminate\Support\Facades\DB;

/**
 * Picks the best free price estimate for a place, most trustworthy first:
 *   1. reports  — median of what DateMate couples said they paid (needs a few reports)
 *   2. osm      — "fee=no" (free entry) or an explicit charge in the map data
 *   3. brand    — known PH chains (config/places.php "brands")
 *   4. category — typical range for that kind of place
 *
 * @phpstan-type Price array{min: int, max: int, per: string, source: string}
 */
class PriceResolver
{
    /** @return Price|null */
    public function fromTags(string $category, ?string $name, array $tags): ?array
    {
        $per = config("places.categories.$category.price.2", 'person');

        if (($tags['fee'] ?? null) === 'no') {
            return ['min' => 0, 'max' => 0, 'per' => 'entry', 'source' => 'osm'];
        }

        foreach (['charge', 'fee'] as $key) {
            if (isset($tags[$key]) && preg_match('/(\d[\d,]*)\s*(?:php|₱|peso)|(?:php|₱)\s*(\d[\d,]*)/i', $tags[$key], $m)) {
                $amount = (int) str_replace(',', '', $m[1] ?: $m[2]);

                return ['min' => $amount, 'max' => $amount, 'per' => 'entry', 'source' => 'osm'];
            }
        }

        $label = trim(($tags['brand'] ?? '').' '.$name);
        foreach (config('places.brands') as [$pattern, $min, $max, $brandPer]) {
            if (preg_match($pattern, $label)) {
                return ['min' => $min, 'max' => $max, 'per' => $brandPer, 'source' => 'brand'];
            }
        }

        $range = config("places.categories.$category.price");

        return $range ? ['min' => $range[0], 'max' => $range[1], 'per' => $per, 'source' => 'category'] : null;
    }

    /**
     * Re-derives a place's stored price, letting enough user reports override the estimate.
     */
    public function refresh(Place $place): void
    {
        $amounts = DB::table('place_price_reports')->where('place_id', $place->id)
            ->orderBy('amount_per_person')->pluck('amount_per_person');

        if ($amounts->count() >= config('places.min_reports')) {
            $place->forceFill([
                // Middle half of reports, so one odd answer doesn't skew the range.
                'price_min' => (int) $amounts->get(intdiv($amounts->count() - 1, 4)),
                'price_max' => (int) $amounts->get(intdiv(($amounts->count() - 1) * 3, 4)),
                'price_per' => 'person',
                'price_source' => 'reports',
            ])->save();

            return;
        }

        $price = $this->fromTags($place->category, $place->name, $place->tags ?? []);
        $place->forceFill([
            'price_min' => $price['min'] ?? null,
            'price_max' => $price['max'] ?? null,
            'price_per' => $price['per'] ?? null,
            'price_source' => $price['source'] ?? null,
        ])->save();
    }
}
