<?php

namespace App\Console\Commands;

use App\Services\Places\OsmImporter;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ImportPlaces extends Command
{
    protected $signature = 'places:import
        {file? : GeoJSON-sequence file (default: infra/osm/data/places.geojsonseq)}
        {--keep : Don\'t remove places missing from this file (use for partial/area files)}';

    protected $description = 'Load date spots from an osmium GeoJSON export into the places table';

    public function handle(OsmImporter $importer): int
    {
        $file = $this->argument('file') ?? base_path('../infra/osm/data/places.geojsonseq');

        if (! is_file($file)) {
            $this->error("Missing $file. Run: php artisan places:extract");

            return self::FAILURE;
        }

        $this->info("Importing $file …");
        $result = $importer->import(
            $file,
            fn ($imported, $skipped) => $this->output->write("\r  imported $imported, skipped $skipped   "),
            prune: ! $this->option('keep'),
        );
        $this->newLine();

        $this->table(['Imported', 'Skipped (unnamed / not a date spot)', 'Removed (gone from map)'], [array_values($result)]);
        $this->table(['Category', 'Places'], DB::table('places')->select('category', DB::raw('count(*)'))
            ->groupBy('category')->orderByDesc(DB::raw('count(*)'))->get()->map(fn ($r) => (array) $r)->all());

        return self::SUCCESS;
    }
}
