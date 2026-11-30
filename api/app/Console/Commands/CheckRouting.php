<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Checks that street routing works: asks OpenRouteService for one short drive in Makati. The
 * free-hosting container runs it on every start (docker/render/start.sh), so the result is in
 * the server's logs. Never prints the key. Uses one of the 2,000 free daily routes.
 */
class CheckRouting extends Command
{
    protected $signature = 'routing:check';

    protected $description = 'Check that OpenRouteService (street routes and directions) answers with the configured key';

    public function handle(): int
    {
        $key = (string) config('services.openrouteservice.key');
        $url = rtrim((string) config('services.openrouteservice.url'), '/');
        $this->line("Routing service: $url");

        if ($key === '') {
            $this->warn('Routing: no ORS_API_KEY is set, so plan maps use straight lines with estimated times.');

            return self::FAILURE;
        }
        $this->line('Routing key: '.strlen($key).' characters'.($key !== trim($key) || str_contains($key, '"') ? ' (Problem: it has spaces or quotes around it)' : ''));

        try {
            // Ayala Triangle to Greenbelt, Makati.
            $res = Http::timeout(10)->withHeaders(['Authorization' => trim($key)])
                ->post("$url/v2/directions/driving-car/geojson", [
                    'coordinates' => [[121.0244, 14.5573], [121.0213, 14.5523]],
                    'instructions' => true,
                ]);
        } catch (Throwable $e) {
            $this->error('Routing check FAILED: no answer from the routing service: '.$e->getMessage());

            return self::FAILURE;
        }

        $segment = $res->json('features.0.properties.segments.0');
        if (! $res->ok() || ! $segment) {
            $why = match (true) {
                in_array($res->status(), [401, 403], true) => 'the key was rejected. Check ORS_API_KEY.',
                $res->status() === 429 => 'the free daily or per-minute limit is used up.',
                default => 'unexpected answer.',
            };
            $this->error("Routing check FAILED (HTTP {$res->status()}): $why ".mb_substr($res->body(), 0, 200));

            return self::FAILURE;
        }

        $this->info(sprintf(
            'Routing OK: street route found (%.1f km, %d steps). Plan maps follow real streets.',
            $segment['distance'] / 1000,
            count($segment['steps'] ?? []),
        ));

        return self::SUCCESS;
    }
}
