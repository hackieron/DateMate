<?php

namespace App\Services\Places;

/**
 * Maps OpenStreetMap tags to a DateMate category, using config/places.php.
 */
class PlaceClassifier
{
    /** @param array<string, string> $tags */
    public function category(array $tags): ?string
    {
        foreach (config('places.categories') as $key => $def) {
            if ($this->matchesAny($tags, $def['match']) && $this->matchesAll($tags, $def['needs'] ?? [])) {
                return $key;
            }
        }

        return null;
    }

    /** indoor | outdoor | both */
    public function setting(string $category, array $tags): string
    {
        $default = config("places.categories.$category.setting", 'indoor');

        if ($default === 'indoor' && ($tags['outdoor_seating'] ?? null) === 'yes') {
            return 'both';
        }
        if (($tags['indoor'] ?? null) === 'yes' || ($tags['covered'] ?? null) === 'yes') {
            return $default === 'outdoor' ? 'both' : 'indoor';
        }

        return $default;
    }

    /** Interest slugs this place is good for. */
    public function interests(string $category, ?string $cuisine): array
    {
        $slugs = config("places.categories.$category.interests", []);

        if ($category === 'restaurant') {
            // Only claim a food interest when the cuisine says so (korean → samgyup); a restaurant
            // with an unknown cuisine isn't "for" buffet or samgyup lovers in particular.
            $map = config('places.cuisine_interests');

            return collect(explode(';', (string) $cuisine))->map(fn ($c) => $map[trim($c)] ?? null)
                ->filter()->unique()->values()->all();
        }

        return $slugs;
    }

    /** Categories that serve any of the given interest slugs. */
    public function categoriesFor(array $interestSlugs): array
    {
        return collect(config('places.categories'))
            ->filter(fn ($def) => array_intersect($def['interests'], $interestSlugs) !== [])
            ->keys()
            ->all();
    }

    private function matchesAny(array $tags, array $match): bool
    {
        foreach ($match as $key => $values) {
            if ($this->tagMatches($tags[$key] ?? null, $values)) {
                return true;
            }
        }

        return false;
    }

    private function matchesAll(array $tags, array $needs): bool
    {
        foreach ($needs as $key => $values) {
            if (! $this->tagMatches($tags[$key] ?? null, $values)) {
                return false;
            }
        }

        return true;
    }

    private function tagMatches(?string $value, array $allowed): bool
    {
        if ($value === null) {
            return false;
        }
        if (in_array('*', $allowed, true)) {
            return true;
        }

        // OSM lists multiple values with ";" (e.g. cuisine=coffee_shop;bubble_tea).
        foreach (explode(';', $value) as $v) {
            if (in_array(trim($v), $allowed, true)) {
                return true;
            }
        }

        return false;
    }
}
