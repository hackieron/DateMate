<?php

namespace App\Console\Commands;

use App\Services\Places\OpenPhotoFinder;
use Illuminate\Console\Command;

class FetchPlacePhotos extends Command
{
    protected $signature = 'places:photos';

    protected $description = 'Find openly licensed Wikimedia photos for places that link to one (free, safe to re-run)';

    public function handle(OpenPhotoFinder $finder): int
    {
        $this->info('Asking Wikidata and Wikimedia Commons...');
        $result = $finder->run();
        $this->info("{$result['candidates']} places point to a Commons file; saved {$result['saved']} reusable photos, removed {$result['removed']}.");

        return self::SUCCESS;
    }
}
