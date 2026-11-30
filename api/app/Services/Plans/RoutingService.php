<?php

namespace App\Services\Plans;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Travel time between stops. Driving uses the self-hosted OSRM server when it's running;
 * otherwise (and for walking) it estimates from straight-line distance, so plans always work.
 *
 * Commuting (jeepney, MRT, Grab…) isn't something OSRM models, so it's driving time plus
 * waiting/transfer overhead, which is roughly how it feels in Metro Manila traffic.
 */
class RoutingService
{
    /** Average door-to-door speeds used when estimating, km/h. */
    private const SPEED = ['car' => 20.0, 'commute' => 14.0, 'walk' => 4.5];

    /** Straight line → real path detour factor. */
    private const DETOUR = ['car' => 1.35, 'commute' => 1.35, 'walk' => 1.25];

    /** Commuters walk short hops instead of waiting for a ride. */
    private const COMMUTE_WALK_UNDER_M = 800;

    /**
     * @param  list<array{lat: float, lng: float}>  $points  in visiting order
     * @return array{legs: list<array{minutes: int, meters: int}>, geometry: array|null, source: string}
     */
    public function route(array $points, string $transport): array
    {
        if (count($points) < 2) {
            return ['legs' => [], 'geometry' => null, 'source' => 'none'];
        }

        if ($transport !== 'walk' && ($osrm = $this->osrm($points))) {
            $legs = array_map(fn ($leg) => [
                'minutes' => $transport === 'commute' && $leg['distance'] < self::COMMUTE_WALK_UNDER_M
                    ? $this->walkMinutes($leg['distance'])
                    : $this->adjust((int) ceil($leg['duration'] / 60), $transport),
                'meters' => (int) round($leg['distance']),
            ], $osrm['legs']);

            return ['legs' => $legs, 'geometry' => $osrm['geometry'], 'source' => 'osrm'];
        }

        $legs = [];
        for ($i = 1; $i < count($points); $i++) {
            $km = $this->haversineKm($points[$i - 1], $points[$i]) * self::DETOUR[$transport];
            $minutes = (int) ceil($km / self::SPEED[$transport] * 60);
            $legs[] = [
                'minutes' => match (true) {
                    $transport === 'commute' && $km * 1000 < self::COMMUTE_WALK_UNDER_M => $this->walkMinutes($km * 1000),
                    $transport === 'commute' => $minutes + 10,
                    default => max(1, $minutes),
                },
                'meters' => (int) round($km * 1000),
            ];
        }

        return [
            'legs' => $legs,
            'geometry' => ['type' => 'LineString', 'coordinates' => array_map(fn ($p) => [$p['lng'], $p['lat']], $points)],
            'source' => 'estimate',
        ];
    }

    private function walkMinutes(float $meters): int
    {
        return max(1, (int) ceil($meters / 1000 / self::SPEED['walk'] * 60));
    }

    /** Driving time → time for the chosen way of getting around. */
    private function adjust(int $drivingMinutes, string $transport): int
    {
        // Free-flow OSRM times are optimistic in PH traffic.
        $driving = (int) ceil($drivingMinutes * 1.4);

        return $transport === 'commute' ? (int) ceil($driving * 1.3) + 10 : max(1, $driving);
    }

    /** @return array{legs: list<array{duration: float, distance: float}>, geometry: array}|null */
    private function osrm(array $points): ?array
    {
        // No routing server configured (free hosting): travel times are estimated.
        if (! config('services.osrm.url')) {
            return null;
        }
        $coords = implode(';', array_map(fn ($p) => sprintf('%.5F,%.5F', $p['lng'], $p['lat']), $points));

        return Cache::remember("osrm:$coords", now()->addDay(), function () use ($coords) {
            // Don't keep hammering a server that isn't running.
            if (Cache::get('osrm:down')) {
                return null;
            }
            try {
                $res = Http::timeout(3)->get(rtrim(config('services.osrm.url'), '/')."/route/v1/driving/$coords", [
                    'overview' => 'simplified',
                    'geometries' => 'geojson',
                ]);
                $route = $res->json('routes.0');
                if (! $res->ok() || ! $route) {
                    return null;
                }

                return ['legs' => $route['legs'], 'geometry' => $route['geometry']];
            } catch (Throwable) {
                Cache::put('osrm:down', true, now()->addMinutes(5));

                return null;
            }
        }) ?: null;
    }

    private function haversineKm(array $a, array $b): float
    {
        $dLat = deg2rad($b['lat'] - $a['lat']);
        $dLng = deg2rad($b['lng'] - $a['lng']);
        $h = sin($dLat / 2) ** 2 + cos(deg2rad($a['lat'])) * cos(deg2rad($b['lat'])) * sin($dLng / 2) ** 2;

        return 6371 * 2 * asin(min(1, sqrt($h)));
    }
}
