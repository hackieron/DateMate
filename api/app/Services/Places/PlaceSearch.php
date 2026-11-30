<?php

namespace App\Services\Places;

use App\Models\Place;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Shared filters for the place list and map endpoints.
 *
 * Filters (all optional):
 *   category   comma list of category keys
 *   setting    indoor | outdoor   (places marked "both" match either)
 *   max_price  PHP per person; places with unknown price are kept
 *   match      me | us (or couple)   only categories that fit my interests / the ones we share
 *   open_at    ISO datetime or "now"; drops places known to be closed then (unknown hours are kept)
 *   q          name search
 */
class PlaceSearch
{
    public function __construct(private readonly PlaceClassifier $classifier) {}

    public function apply(Builder $query, array $filters, User $user): void
    {
        $categories = $this->list($filters['category'] ?? null);

        if ($match = $filters['match'] ?? null) {
            $fromInterests = $this->classifier->categoriesFor($this->interestSlugs($user, $match));
            $categories = $categories ? array_values(array_intersect($categories, $fromInterests)) : $fromInterests;
            // Asked to match interests but nothing fits: return nothing rather than everything.
            $categories = $categories ?: ['__none__'];
        }

        if ($categories) {
            $query->whereIn('places.category', $categories);
        }

        if (in_array($filters['setting'] ?? null, ['indoor', 'outdoor'], true)) {
            $query->whereIn('places.setting', [$filters['setting'], 'both']);
        }

        if (isset($filters['max_price'])) {
            // Group prices (e.g. a staycation room) are compared per person, for two.
            $query->where(fn ($q) => $q->whereNull('places.price_min')
                ->orWhereRaw("(CASE WHEN places.price_per = 'group' THEN places.price_min / 2 ELSE places.price_min END) <= ?", [(int) $filters['max_price']]));
        }

        if ($term = trim((string) ($filters['q'] ?? ''))) {
            $query->where('places.name', 'ilike', '%'.addcslashes($term, '%_\\').'%');
        }
    }

    /** Drops places known to be closed at the requested time (needs PHP: hours are JSON). */
    public function filterOpen(Collection $places, ?string $openAt): Collection
    {
        if (! $openAt) {
            return $places;
        }
        $at = $this->localTime($openAt);

        return $places->filter(fn (Place $p) => OpeningHours::isOpenAt($p->hours, $at) !== false)->values();
    }

    public function localTime(?string $value): Carbon
    {
        $tz = config('places.timezone');

        return ! $value || $value === 'now' ? Carbon::now($tz) : Carbon::parse($value)->setTimezone($tz);
    }

    /**
     * Interest slugs for "me" or "us" ("couple" is the older name for "us"): the ones you
     * share with your partner, or both of yours if you share none. Without a partner, yours.
     */
    public function interestSlugs(User $user, string $who): array
    {
        $mine = $user->interests()->pluck('slug')->all();
        $others = $who === 'me' ? collect() : collect([$user->partner()])->filter();
        if ($others->isEmpty()) {
            return $mine;
        }

        $everyone = [$mine, ...$others->map(fn (User $u) => $u->interests()->pluck('slug')->all())];
        $counts = array_count_values(array_merge(...$everyone));
        $shared = array_keys(array_filter($counts, fn ($n) => $n >= 2));

        return $shared ?: array_keys($counts);
    }

    private function list(mixed $value): array
    {
        $items = is_array($value) ? $value : explode(',', (string) $value);

        return array_values(array_filter(array_map('trim', $items)));
    }
}
