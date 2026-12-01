<?php

namespace App\Services\Plans;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Travel between stops, one leg at a time, along real streets where possible:
 * 1. OpenRouteService (free key, ORS_API_KEY): driving and walking routes with turn-by-turn steps.
 * 2. The self-hosted OSRM server (OSRM_URL), driving only, no steps.
 * 3. An estimate from straight-line distance, so plans always work.
 *
 * Commuting (jeepney, MRT, Grab…) isn't something these model, so it follows the roads with
 * driving time plus waiting/transfer overhead, and short hops are walked.
 */
class RoutingService
{
    /** Average door-to-door speeds used when estimating, km/h. */
    private const SPEED = ['car' => 20.0, 'commute' => 14.0, 'walk' => 4.5];

    /** Straight line → real path detour factor. */
    private const DETOUR = ['car' => 1.35, 'commute' => 1.35, 'walk' => 1.25];

    /** Commuters walk short hops instead of waiting for a ride. */
    private const COMMUTE_WALK_UNDER_M = 800;

    /** Street routes rarely change; keep them a week. */
    private const CACHE_DAYS = 7;

    /** Why the last route() call fell back to straight lines, for the app and the logs. */
    private ?string $problem = null;

    /** What each problem means, in words the app can show. */
    public const PROBLEMS = [
        'no_key' => 'No routing key is set on the server (ORS_API_KEY).',
        'bad_key' => 'The routing service rejected the server\x27s key.',
        'quota' => 'The free daily limit of street routes is used up. It tries again later.',
        'unavailable' => 'The routing service didn\x27t answer. It tries again in a few minutes.',
        'no_route' => 'No street route was found between these places.',
    ];

    /**
     * @param  list<array{lat: float, lng: float}>  $points  in visiting order
     * @return array{
     *     legs: list<array{minutes: int, meters: int, mode: string, source: string, start: int, end: int, steps: list<array{text: string, meters: int}>}>,
     *     geometry: array|null,
     *     source: string
     * }
     *
     * `geometry` is one line through every leg; each leg's `start`/`end` are indexes into its
     * coordinates, so the app can draw walking and riding parts differently.
     *
     * Pass `$private` when a point is where someone is right now: the route isn't cached, and
     * the routing service's replies (which can repeat coordinates) are kept out of the logs.
     */
    public function route(array $points, string $transport, bool $private = false): array
    {
        if (count($points) < 2) {
            return ['legs' => [], 'geometry' => null, 'source' => 'none'];
        }

        $this->problem = null;
        $coordinates = [];
        $legs = [];
        for ($i = 1; $i < count($points); $i++) {
            $leg = $this->leg($points[$i - 1], $points[$i], $transport, $private);

            // Legs join end to start, so skip each leg's first point after the first leg.
            $line = $leg['line'];
            if ($coordinates !== []) {
                array_shift($line);
            }
            $start = max(0, count($coordinates) - 1);
            array_push($coordinates, ...$line);

            unset($leg['line']);
            $legs[] = [...$leg, 'start' => $start, 'end' => count($coordinates) - 1];
        }

        $sources = array_unique(array_column($legs, 'source'));

        return [
            'legs' => $legs,
            'geometry' => ['type' => 'LineString', 'coordinates' => $coordinates],
            // The weakest source wins, so the app can say when some legs are only estimates.
            'source' => in_array('estimate', $sources, true) ? 'estimate' : (in_array('osrm', $sources, true) ? 'osrm' : 'ors'),
            // Set only when some leg is a straight line: one of the PROBLEMS keys.
            'problem' => in_array('estimate', $sources, true) ? ($this->problem ?? 'unavailable') : null,
        ];
    }

    /** @return array{minutes: int, meters: int, mode: string, source: string, steps: list<array>, line: list<array{float, float}>} */
    private function leg(array $from, array $to, string $transport, bool $private): array
    {
        $straightM = $this->haversineKm($from, $to) * 1000;
        $walk = $transport === 'walk' || ($transport === 'commute' && $straightM * self::DETOUR['walk'] < self::COMMUTE_WALK_UNDER_M);
        $mode = $walk ? 'walk' : 'drive';

        $found = $this->openRouteService($from, $to, $mode, $private) ?? ($walk ? null : $this->osrm($from, $to, $private));
        if ($found) {
            $seconds = $found['duration'];
            $minutes = $walk ? max(1, (int) ceil($seconds / 60)) : $this->adjust((int) ceil($seconds / 60), $transport);

            return [
                'minutes' => $minutes,
                'meters' => (int) round($found['distance']),
                'mode' => $mode,
                'source' => $found['source'],
                'steps' => $found['steps'],
                'line' => $found['line'],
            ];
        }

        $km = $straightM / 1000 * self::DETOUR[$walk ? 'walk' : $transport];
        $minutes = (int) ceil($km / self::SPEED[$walk ? 'walk' : $transport] * 60);

        return [
            'minutes' => max(1, $transport === 'commute' && ! $walk ? $minutes + 10 : $minutes),
            'meters' => (int) round($km * 1000),
            'mode' => $mode,
            'source' => 'estimate',
            'steps' => [],
            'line' => [[$from['lng'], $from['lat']], [$to['lng'], $to['lat']]],
        ];
    }

    /** Driving time → time for the chosen way of getting around. */
    private function adjust(int $drivingMinutes, string $transport): int
    {
        // Free-flow routing times are optimistic in PH traffic.
        $driving = (int) ceil($drivingMinutes * 1.4);

        return $transport === 'commute' ? (int) ceil($driving * 1.3) + 10 : max(1, $driving);
    }

    /** @return array{duration: float, distance: float, steps: list<array>, line: list<array>, source: string}|null */
    private function openRouteService(array $from, array $to, string $mode, bool $private): ?array
    {
        $key = (string) config('services.openrouteservice.key');
        if ($key === '') {
            $this->problem ??= 'no_key';

            return null;
        }
        if ($down = Cache::get('ors:down')) {
            // Still backing off from an earlier failure (already logged then).
            $this->problem ??= is_string($down) ? $down : 'unavailable';

            return null;
        }
        $profile = $mode === 'walk' ? 'foot-walking' : 'driving-car';

        $cacheKey = $private ? null : "ors:$profile:".$this->pairKey($from, $to);

        return $this->remember($cacheKey, function () use ($from, $to, $profile, $key, $private) {
            try {
                $res = Http::timeout(6)->withHeaders(['Authorization' => trim($key)])
                    ->post(rtrim(config('services.openrouteservice.url'), '/')."/v2/directions/$profile/geojson", [
                        'coordinates' => [[$from['lng'], $from['lat']], [$to['lng'], $to['lat']]],
                        'instructions' => true,
                        'language' => 'en',
                        'units' => 'm',
                    ]);
            } catch (Throwable $e) {
                return $this->orsFailed('unavailable', 5, 'no answer: '.$e->getMessage());
            }

            // Out of free quota, a bad key, or ORS is down: estimate for a while.
            if ($res->status() === 429) {
                return $this->orsFailed('quota', 15, 'HTTP 429 (free daily or per-minute limit reached)');
            }
            if (in_array($res->status(), [401, 403], true)) {
                return $this->orsFailed('bad_key', 5, 'HTTP '.$res->status().' (key rejected): '.$res->body());
            }
            if ($res->serverError()) {
                return $this->orsFailed('unavailable', 5, 'HTTP '.$res->status());
            }
            $feature = $res->json('features.0');
            if (! $res->ok() || ! $feature) {
                // e.g. no road near a stop; the estimate covers it.
                $this->problem ??= 'no_route';
                Log::warning('OpenRouteService found no route', [
                    'profile' => $profile,
                    'status' => $res->status(),
                    ...($private ? [] : ['body' => mb_substr($res->body(), 0, 300)]),
                ]);

                return null;
            }

            $segment = $feature['properties']['segments'][0] ?? [];

            return [
                'duration' => (float) ($segment['duration'] ?? $feature['properties']['summary']['duration'] ?? 0),
                'distance' => (float) ($segment['distance'] ?? $feature['properties']['summary']['distance'] ?? 0),
                'steps' => $this->steps($segment['steps'] ?? []),
                'line' => $this->roundLine($feature['geometry']['coordinates'] ?? []),
                'source' => 'ors',
            ];
        });
    }

    /** @return array{duration: float, distance: float, steps: list<array>, line: list<array>, source: string}|null */
    private function osrm(array $from, array $to, bool $private): ?array
    {
        // No routing server configured (free hosting): travel times are estimated.
        if (! config('services.osrm.url') || Cache::get('osrm:down')) {
            return null;
        }

        return $this->remember($private ? null : 'osrm:'.$this->pairKey($from, $to), function () use ($from, $to) {
            $coords = sprintf('%.5F,%.5F;%.5F,%.5F', $from['lng'], $from['lat'], $to['lng'], $to['lat']);
            try {
                $res = Http::timeout(3)->get(rtrim(config('services.osrm.url'), '/')."/route/v1/driving/$coords", [
                    'overview' => 'full',
                    'geometries' => 'geojson',
                ]);
            } catch (Throwable) {
                // Don't keep hammering a server that isn't running.
                Cache::put('osrm:down', true, now()->addMinutes(5));

                return null;
            }
            $route = $res->json('routes.0');
            if (! $res->ok() || ! $route) {
                return null;
            }

            return [
                'duration' => (float) ($route['duration'] ?? $route['legs'][0]['duration'] ?? 0),
                'distance' => (float) ($route['distance'] ?? $route['legs'][0]['distance'] ?? 0),
                'steps' => [],
                'line' => $this->roundLine($route['geometry']['coordinates'] ?? []),
                'source' => 'osrm',
            ];
        });
    }

    /** Logs a failed OpenRouteService call and stops asking it for a while. */
    private function orsFailed(string $problem, int $minutes, string $detail): null
    {
        $this->problem ??= $problem;
        Cache::put('ors:down', $problem, now()->addMinutes($minutes));
        Log::warning("OpenRouteService failed ({$problem}), using straight lines for {$minutes} min: ".mb_substr($detail, 0, 300));

        return null;
    }

    /** Caches found routes (unless the key is null); a miss (null) isn't cached, so it's tried again next time. */
    private function remember(?string $key, callable $find): ?array
    {
        if ($key !== null && is_array($hit = Cache::get($key))) {
            return $hit;
        }
        $found = $find();
        if ($found && count($found['line']) >= 2) {
            if ($key !== null) {
                Cache::put($key, $found, now()->addDays(self::CACHE_DAYS));
            }

            return $found;
        }

        return null;
    }

    /**
     * ORS steps → short instructions. The arrival step is dropped: the app names the next stop.
     *
     * @return list<array{text: string, meters: int}>
     */
    private function steps(array $steps): array
    {
        $out = [];
        foreach ($steps as $step) {
            if (($step['type'] ?? null) === 10 || empty($step['instruction'])) {
                continue;
            }
            $out[] = ['text' => (string) $step['instruction'], 'meters' => (int) round($step['distance'] ?? 0)];
        }

        return $out;
    }

    /** Five decimals is about a metre: plenty for a map, and it keeps responses small. */
    private function roundLine(array $coordinates): array
    {
        return array_map(fn ($p) => [round((float) $p[0], 5), round((float) $p[1], 5)], $coordinates);
    }

    private function pairKey(array $from, array $to): string
    {
        return sprintf('%.5F,%.5F;%.5F,%.5F', $from['lng'], $from['lat'], $to['lng'], $to['lat']);
    }

    private function haversineKm(array $a, array $b): float
    {
        $dLat = deg2rad($b['lat'] - $a['lat']);
        $dLng = deg2rad($b['lng'] - $a['lng']);
        $h = sin($dLat / 2) ** 2 + cos(deg2rad($a['lat'])) * cos(deg2rad($b['lat'])) * sin($dLng / 2) ** 2;

        return 6371 * 2 * asin(min(1, sqrt($h)));
    }
}
