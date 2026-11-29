<?php

namespace App\Services\Places;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Imports date spots from a GeoJSON-sequence file made by `osmium export -f geojsonseq -a type,id`.
 * Points keep their position; areas (malls, parks) use a point inside the shape.
 * Re-running updates existing rows and removes places that disappeared from the map.
 */
class OsmImporter
{
    private const BATCH = 500;

    private const COLUMNS = [
        'osm_type', 'osm_id', 'name', 'category', 'cuisine', 'brand', 'address', 'city',
        'opening_hours', 'hours', 'setting', 'phone', 'website', 'tags',
        'price_min', 'price_max', 'price_per', 'price_source',
    ];

    public function __construct(
        private readonly PlaceClassifier $classifier,
        private readonly PriceResolver $prices,
    ) {}

    /**
     * @param  callable(int $imported, int $skipped): void|null  $progress
     * @return array{imported: int, skipped: int, removed: int}
     */
    public function import(string $path, ?callable $progress = null, bool $prune = true): array
    {
        $handle = @fopen($path, 'r') ?: throw new RuntimeException("Can't open $path");
        $startedAt = Carbon::now();
        $batch = [];
        $imported = $skipped = 0;

        while (($line = fgets($handle)) !== false) {
            // geojsonseq lines start with the ASCII record separator.
            $feature = json_decode(ltrim($line, "\x1e \t"), true);
            $row = is_array($feature) ? $this->toRow($feature) : null;

            if ($row === null) {
                $skipped++;

                continue;
            }

            $batch[] = $row;
            if (count($batch) >= self::BATCH) {
                $imported += $this->flush($batch, $startedAt);
                $batch = [];
                $progress && $progress($imported, $skipped);
            }
        }
        fclose($handle);

        $imported += $this->flush($batch, $startedAt);
        $progress && $progress($imported, $skipped);

        // Places not in this file are gone from OSM (or no longer qualify).
        // Skip pruning for partial files (e.g. one city) so other areas aren't wiped.
        $removed = $prune && $imported > 0
            ? DB::table('places')
                ->where(fn ($q) => $q->where('seen_at', '<', $startedAt)->orWhereNull('seen_at'))
                // Deleting a place would delete the photos people took of it.
                ->whereNotIn('id', DB::table('place_photos')->select('place_id'))
                ->delete()
            : 0;

        return compact('imported', 'skipped', 'removed');
    }

    /** @return array<string, mixed>|null row with an extra 'geometry' key */
    public function toRow(array $feature): ?array
    {
        $props = $feature['properties'] ?? [];
        $geometry = $feature['geometry'] ?? null;
        $name = trim((string) ($props['name:en'] ?? $props['name'] ?? ''));

        if ($name === '' || ! $geometry || ! in_array($geometry['type'] ?? '', ['Point', 'Polygon', 'MultiPolygon'], true)) {
            return null;
        }

        $tags = array_filter($props, fn ($v, $k) => is_string($v) && ! str_starts_with($k, '@'), ARRAY_FILTER_USE_BOTH);
        $category = $this->classifier->category($tags);
        if (! $category) {
            return null;
        }

        $osmType = substr((string) ($props['@type'] ?? 'node'), 0, 1);
        $osmId = (int) ($props['@id'] ?? 0);
        if (! $osmId) {
            return null;
        }

        $price = $this->prices->fromTags($category, $name, $tags);
        $street = trim(($tags['addr:housenumber'] ?? '').' '.($tags['addr:street'] ?? ''));
        $address = implode(', ', array_filter([$street, $tags['addr:barangay'] ?? $tags['addr:suburb'] ?? null]));

        return [
            'osm_type' => $osmType,
            'osm_id' => $osmId,
            'name' => mb_substr($name, 0, 255),
            'category' => $category,
            'cuisine' => isset($tags['cuisine']) ? mb_substr($tags['cuisine'], 0, 255) : null,
            'brand' => isset($tags['brand']) ? mb_substr($tags['brand'], 0, 255) : null,
            'address' => $address !== '' ? mb_substr($address, 0, 255) : null,
            'city' => isset($tags['addr:city']) ? mb_substr($tags['addr:city'], 0, 255) : null,
            'opening_hours' => isset($tags['opening_hours']) ? mb_substr($tags['opening_hours'], 0, 255) : null,
            'hours' => ($h = OpeningHours::parse($tags['opening_hours'] ?? null)) ? json_encode($h) : null,
            'setting' => $this->classifier->setting($category, $tags),
            'phone' => isset($tags['phone']) ? mb_substr($tags['phone'], 0, 255) : (isset($tags['contact:phone']) ? mb_substr($tags['contact:phone'], 0, 255) : null),
            'website' => isset($tags['website']) ? mb_substr($tags['website'], 0, 255) : (isset($tags['contact:website']) ? mb_substr($tags['contact:website'], 0, 255) : null),
            'tags' => json_encode($tags, JSON_UNESCAPED_UNICODE),
            'price_min' => $price['min'] ?? null,
            'price_max' => $price['max'] ?? null,
            'price_per' => $price['per'] ?? null,
            'price_source' => $price['source'] ?? null,
            'geometry' => json_encode($geometry),
        ];
    }

    private function flush(array $rows, Carbon $seenAt): int
    {
        // osmium can emit the same object twice; Postgres rejects duplicate keys in one upsert.
        $rows = array_values(array_column(
            array_map(fn ($r) => $r + ['_key' => $r['osm_type'].$r['osm_id']], $rows), null, '_key'
        ));
        if ($rows === []) {
            return 0;
        }

        $placeholders = [];
        $bindings = [];
        foreach ($rows as $row) {
            $placeholders[] = '('.implode(', ', array_fill(0, count(self::COLUMNS), '?'))
                .', ST_PointOnSurface(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326))::geography, ?, ?, ?)';
            foreach (self::COLUMNS as $col) {
                $bindings[] = $row[$col];
            }
            array_push($bindings, $row['geometry'], $seenAt, $seenAt, $seenAt);
        }

        $cols = implode(', ', self::COLUMNS);
        // Keep a price that came from couples' reports; refresh everything else.
        $updates = collect(self::COLUMNS)->reject(fn ($c) => in_array($c, ['osm_type', 'osm_id'], true))
            ->map(fn ($c) => str_starts_with($c, 'price_')
                ? "$c = CASE WHEN places.price_source = 'reports' THEN places.$c ELSE EXCLUDED.$c END"
                : "$c = EXCLUDED.$c")
            ->implode(', ');

        DB::statement(
            "INSERT INTO places ($cols, location, seen_at, created_at, updated_at) VALUES ".implode(', ', $placeholders)
            ." ON CONFLICT (osm_type, osm_id) DO UPDATE SET $updates, location = EXCLUDED.location,"
            .' seen_at = EXCLUDED.seen_at, updated_at = EXCLUDED.updated_at',
            $bindings,
        );

        return count($rows);
    }
}
