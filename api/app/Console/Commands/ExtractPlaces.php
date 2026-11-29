<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Process;

/**
 * Cuts the date-spot objects out of the Philippines OSM extract with osmium (run in Docker,
 * so nothing needs installing) and writes them as GeoJSON lines for `places:import`.
 */
class ExtractPlaces extends Command
{
    protected $signature = 'places:extract
        {--pbf=philippines-latest.osm.pbf : OSM extract inside infra/osm/data}
        {--bbox= : Optional "minLng,minLat,maxLng,maxLat" to cut an area first (e.g. Metro Manila)}';

    protected $description = 'Extract date spots from the OSM extract into infra/osm/data/places.geojsonseq';

    public function handle(): int
    {
        $dataDir = realpath(base_path('../infra/osm/data'));
        $pbf = $this->option('pbf');

        if (! $dataDir || ! is_file("$dataDir/$pbf")) {
            $this->error("Missing infra/osm/data/$pbf. Download it from https://download.geofabrik.de/asia/philippines.html");

            return self::FAILURE;
        }

        $filters = collect($this->tagValues())
            ->map(fn ($values, $key) => in_array('*', $values, true) ? "nwr/$key" : "nwr/$key=".implode(',', $values))
            ->values()
            ->implode(' ');

        $source = "/data/$pbf";
        $steps = ['apt-get update -qq', 'apt-get install -y -qq osmium-tool > /dev/null'];
        if ($bbox = $this->option('bbox')) {
            if (! preg_match('/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/', $bbox)) {
                $this->error('--bbox must look like 120.90,14.35,121.15,14.80');

                return self::FAILURE;
            }
            $steps[] = "osmium extract --bbox $bbox $source -o /data/area.osm.pbf --overwrite";
            $source = '/data/area.osm.pbf';
        }
        $steps[] = "osmium tags-filter $source $filters -o /data/places.osm.pbf --overwrite";
        $steps[] = 'osmium export /data/places.osm.pbf -f geojsonseq -a type,id --geometry-types=point,polygon -o /data/places.geojsonseq --overwrite';

        $this->info('Running osmium in Docker (first run downloads a small Debian image)…');
        $result = Process::timeout(1800)->run(
            ['docker', 'run', '--rm', '-v', "$dataDir:/data", 'debian:bookworm-slim', 'sh', '-c', implode(' && ', $steps)],
            fn ($type, $out) => $this->output->write($out),
        );

        if (! $result->successful()) {
            $this->error('osmium failed.');

            return self::FAILURE;
        }

        $this->info('Wrote infra/osm/data/places.geojsonseq ('.round(filesize("$dataDir/places.geojsonseq") / 1048576, 1).' MB).');
        $this->line('Next: php artisan places:import');

        return self::SUCCESS;
    }

    /** OSM tag key => values used by any category in config/places.php. */
    private function tagValues(): array
    {
        $keys = [];
        foreach (config('places.categories') as $def) {
            foreach ($def['match'] as $key => $values) {
                $keys[$key] = array_values(array_unique([...($keys[$key] ?? []), ...$values]));
            }
        }

        // "cuisine" alone isn't a place; milk tea shops are already caught by amenity=cafe/fast_food.
        unset($keys['cuisine']);

        return $keys;
    }
}
