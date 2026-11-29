<?php

namespace App\Services\Places;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Sleep;

/**
 * Finds openly licensed Wikimedia Commons photos for places whose own OpenStreetMap tags point
 * to one. Brand entries (usually logos), Commons categories and other websites are ignored.
 * Only public file names and Wikidata ids are sent.
 */
class OpenPhotoFinder
{
    private const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';

    private const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';

    private const BATCH = 50;

    private const ATTEMPTS = 5;

    private const PAUSE_SECONDS = 3;

    // Wikimedia asks clients to identify themselves. Deliberately no personal details.
    private const USER_AGENT = 'DateMate/1.0 (date planner app; place photo lookup)';

    /** @return array{candidates: int, saved: int, removed: int} */
    public function run(): array
    {
        $files = $this->fileTags();
        $entities = $this->entityTags(array_keys($files));
        $images = $this->entityImages(array_values(array_unique($entities)));
        foreach ($entities as $placeId => $entity) {
            if (isset($images[$entity])) {
                $files[$placeId] = $images[$entity];
            }
        }

        $details = $this->fileDetails(array_values(array_unique($files)));
        $rows = [];
        foreach ($files as $placeId => $file) {
            if (isset($details[$file])) {
                $rows[] = ['place_id' => $placeId, ...$details[$file], 'created_at' => now(), 'updated_at' => now()];
            }
        }

        // Reached only if every request worked, so a network failure never removes saved photos.
        $removed = DB::transaction(function () use ($rows) {
            foreach (array_chunk($rows, 500) as $chunk) {
                DB::table('place_open_photos')->upsert($chunk, ['place_id'], ['url', 'author', 'license', 'source_url', 'updated_at']);
            }

            return DB::table('place_open_photos')->whereNotIn('place_id', array_column($rows, 'place_id'))->delete();
        });

        return ['candidates' => count($files), 'saved' => count($rows), 'removed' => $removed];
    }

    /** A wikimedia_commons=File: tag, else a direct Commons image link. @return array<int, string> */
    private function fileTags(): array
    {
        $files = [];
        $rows = DB::table('places')->selectRaw("id, tags->>'wikimedia_commons' AS commons, tags->>'image' AS image")
            ->whereRaw("(tags->>'wikimedia_commons' IS NOT NULL OR tags->>'image' IS NOT NULL)")->orderBy('id')->get();

        foreach ($rows as $row) {
            $file = str_starts_with((string) $row->commons, 'File:') ? $this->normalize(substr($row->commons, 5)) : null;
            $file ??= $this->fileFromUrl((string) $row->image);
            if ($file) {
                $files[$row->id] = $file;
            }
        }

        return $files;
    }

    /** The place's own Wikidata entry, for places without a file tag. @return array<int, string> */
    private function entityTags(array $skip): array
    {
        return DB::table('places')->selectRaw("id, tags->>'wikidata' AS entity")
            ->whereRaw("tags->>'wikidata' ~ '^Q[0-9]+$'")->whereNotIn('id', $skip)->orderBy('id')
            ->pluck('entity', 'id')->all();
    }

    private function fileFromUrl(string $url): ?string
    {
        $parts = parse_url($url);
        $host = strtolower($parts['host'] ?? '');
        $path = $parts['path'] ?? '';

        $name = match (true) {
            $host === 'commons.wikimedia.org' && preg_match('#^/wiki/(?:File:|Special:FilePath/)([^/]+)$#', $path, $m) === 1 => $m[1],
            $host === 'upload.wikimedia.org' && preg_match('#^/wikipedia/commons/(?:thumb/)?[0-9a-f]/[0-9a-f]{2}/([^/]+)#', $path, $m) === 1 => $m[1],
            default => null,
        };

        return $name === null ? null : $this->normalize(rawurldecode($name));
    }

    private function normalize(string $name): ?string
    {
        $name = trim(str_replace('_', ' ', $name));

        // "|" separates titles in API requests, so a name containing it can't be asked for.
        return $name === '' || str_contains($name, '|') ? null : mb_strtoupper(mb_substr($name, 0, 1)).mb_substr($name, 1);
    }

    /** Each entry's main image (property P18). @return array<string, string> */
    private function entityImages(array $entities): array
    {
        $images = [];
        foreach (array_chunk($entities, self::BATCH) as $chunk) {
            $data = $this->get(self::WIKIDATA_API, ['action' => 'wbgetentities', 'props' => 'claims', 'ids' => implode('|', $chunk)]);
            foreach ($data['entities'] ?? [] as $id => $entity) {
                $value = $entity['claims']['P18'][0]['mainsnak']['datavalue']['value'] ?? null;
                if (is_string($value) && ($file = $this->normalize($value))) {
                    $images[$id] = $file;
                }
            }
        }

        return $images;
    }

    /** Thumbnail, author and license for each file that is a photo we may reuse. */
    private function fileDetails(array $files): array
    {
        $details = [];
        foreach (array_chunk($files, self::BATCH) as $chunk) {
            $data = $this->get(self::COMMONS_API, [
                'action' => 'query', 'prop' => 'imageinfo', 'iiprop' => 'url|mime|extmetadata', 'iiurlwidth' => 500,
                'titles' => implode('|', array_map(fn ($f) => "File:$f", $chunk)),
            ]);
            foreach ($data['query']['pages'] ?? [] as $page) {
                $info = $page['imageinfo'][0] ?? null;
                $detail = $info ? $this->reusable($info) : null;
                if ($detail) {
                    $details[substr($page['title'], 5)] = $detail;
                }
            }
        }

        return $details;
    }

    private function reusable(array $info): ?array
    {
        $meta = $info['extmetadata'] ?? [];
        $license = trim((string) ($meta['LicenseShortName']['value'] ?? ''));
        // Public domain, CC0, CC BY and CC BY-SA. Never non-commercial or no-derivatives.
        $free = preg_match('/^(CC0|CC[ -]BY(-SA)?\b|Public domain)/i', $license) === 1
            && preg_match('/\b(NC|ND)\b/i', $license) !== 1;

        if (! $free || ! in_array($info['mime'] ?? '', ['image/jpeg', 'image/png', 'image/webp'], true)
            || empty($info['thumburl']) || empty($info['descriptionurl'])) {
            return null;
        }

        $author = trim(html_entity_decode(strip_tags((string) ($meta['Artist']['value'] ?? '')), ENT_QUOTES));
        $author = trim(preg_replace('/\s+/', ' ', $author));
        // "CC BY" licenses require naming the author, so without one the photo isn't used.
        if ($author === '' && preg_match('/^CC[ -]BY/i', $license) === 1) {
            return null;
        }

        return [
            'url' => $info['thumburl'],
            'author' => $author === '' ? null : mb_substr($author, 0, 200),
            'license' => mb_substr($license, 0, 60),
            'source_url' => $info['descriptionurl'],
        ];
    }

    private function get(string $url, array $query): array
    {
        for ($attempt = 1; ; $attempt++) {
            $response = Http::withUserAgent(self::USER_AGENT)->timeout(30)
                ->get($url, [...$query, 'format' => 'json', 'formatversion' => 2]);

            if ($response->status() !== 429 || $attempt === self::ATTEMPTS) {
                break;
            }
            // Told to slow down: wait as long as Wikimedia asks.
            $wait = (int) $response->header('Retry-After');
            Sleep::for(min(120, max(5, $wait ?: 30 * $attempt)))->seconds();
        }

        $data = $response->throw()->json();
        // One request at a time with a pause, to stay well within Wikimedia's limits.
        Sleep::for(self::PAUSE_SECONDS)->seconds();

        return $data ?? [];
    }
}
