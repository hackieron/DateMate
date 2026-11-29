<?php

namespace App\Ai\Planning;

use App\Models\Place;
use App\Services\Places\OpeningHours;
use App\Services\Places\PlaceClassifier;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Picks a short, varied list of good places for one person, a couple or a group from the database,
 * scored by everyone's interests, budget, opening hours, vibe and distance. Both planners (AI and rules)
 * choose only from this list, so they can't invent places or pick something unsuitable.
 */
class CandidateFinder
{
    public const FOOD = ['restaurant', 'fast_food'];

    public const LIGHT = ['cafe', 'dessert', 'milk_tea'];

    private const ACTIVE = ['sports', 'escape_room', 'theme_park', 'nature', 'viewpoint', 'arcade', 'bowling', 'karaoke', 'beach'];

    private const CALM = ['cafe', 'park', 'museum', 'gallery', 'spa', 'dessert', 'cinema', 'bookstore', 'theater'];

    public const ROMANTIC = ['viewpoint', 'dessert', 'park', 'theater', 'gallery', 'bar', 'spa', 'beach', 'restaurant'];

    /** Categories that don't make sense as a stop in a few-hours date. */
    private const SKIP = ['hotel'];

    public function __construct(private readonly PlaceClassifier $classifier) {}

    /**
     * @param  list<int>  $exclude  place ids already used
     * @return Collection<int, Candidate>
     */
    public function find(PlanningContext $ctx, ?float $lat = null, ?float $lng = null, ?float $radiusKm = null, array $exclude = [], int $limit = 25): Collection
    {
        $lat ??= $ctx->lat;
        $lng ??= $ctx->lng;
        $slugs = collect($ctx->interests)->flatMap(fn ($i) => array_keys($i))->unique()->all();
        // Interest categories, plus food and light bites so every plan can include a meal.
        $categories = array_values(array_diff(
            array_unique([...$this->classifier->categoriesFor($slugs), ...self::FOOD, ...self::LIGHT]),
            self::SKIP,
        ));

        $query = Place::query()->withCoordinates()
            ->near($lat, $lng, ($radiusKm ?? $ctx->radiusKm) * 1000)
            ->whereIn('category', $categories)
            ->whereNotIn('places.id', $exclude ?: [0])
            ->orderBy('distance_m')
            ->limit(600);

        if ($ctx->setting) {
            $query->whereIn('setting', [$ctx->setting, 'both']);
        }
        if ($budget = $ctx->budgetPerPerson()) {
            $query->where(fn ($q) => $q->whereNull('price_min')->orWhere('price_min', '<=', $budget));
        }

        $start = Carbon::parse($ctx->plan->date->toDateString().' '.$ctx->plan->start_time, config('places.timezone'));

        $scored = $query->get()
            ->map(fn (Place $p) => $this->candidate($p, $ctx, $start))
            ->filter()
            ->sortByDesc('score')
            ->values();

        return $this->diversify($scored, $limit);
    }

    /** Keeps variety: at most 4 per category, and always some food options. */
    private function diversify(Collection $scored, int $limit): Collection
    {
        $picked = collect();
        $perCategory = [];
        foreach ($scored as $c) {
            if (($perCategory[$c->category] ?? 0) >= 4) {
                continue;
            }
            $perCategory[$c->category] = ($perCategory[$c->category] ?? 0) + 1;
            $picked->push($c);
            if ($picked->count() >= $limit) {
                break;
            }
        }

        $food = $picked->filter(fn (Candidate $c) => $c->isFood())->count();
        if ($food < 4) {
            $extra = $scored->filter(fn (Candidate $c) => $c->isFood() && ! $picked->contains('id', $c->id))->take(4 - $food);
            $picked = $picked->concat($extra);
        }

        return $picked->values();
    }

    private function candidate(Place $p, PlanningContext $ctx, Carbon $start): ?Candidate
    {
        // Known to be closed for the whole evening/afternoon of the date: skip.
        $openAtStart = OpeningHours::isOpenAt($p->hours, $start);
        $openLater = OpeningHours::isOpenAt($p->hours, $start->copy()->addHours(2));
        if ($openAtStart === false && $openLater === false) {
            return null;
        }

        $serves = $this->classifier->interests($p->category, $p->cuisine);
        $fits = [];
        $interestScore = 0.0;
        foreach ($ctx->interests as $who => $weights) {
            $w = max(array_map(fn ($s) => $weights[$s] ?? 0, $serves ?: ['']) ?: [0]);
            if ($w > 0) {
                $interestScore += $w;
                $fits[$who] = array_values(array_filter($serves, fn ($s) => isset($weights[$s])));
            }
        }
        // Groups add up more weights; scale them back to a couple's range so distance etc. still count.
        $score = $interestScore * 2 / max(2, count($ctx->interests));
        if (count($fits) >= 2) {
            $score += 2;   // something at least two of them enjoy
            $score += (count($fits) - 2) * 2 / max(2, count($ctx->interests));   // more so the more people it fits
        }

        $km = $p->distance_m / 1000;
        $score -= 0.25 * $km;
        $score += $p->hours !== null ? 0.3 : 0;
        $score -= $p->brand ? 0.4 : 0;   // local spots over big chains for a date
        if ($ctx->vibe >= 4 && in_array($p->category, self::ACTIVE, true)) {
            $score += 1;
        }
        if ($ctx->vibe <= 2 && in_array($p->category, self::CALM, true)) {
            $score += 1;
        }
        // Tiny deterministic jitter so similar places don't always tie the same way.
        $score += (crc32($p->id.$ctx->plan->id) % 100) / 1000;

        $pricePp = $p->price_min === null ? null : [
            'min' => $p->price_per === 'group' ? intdiv($p->price_min, 2) : $p->price_min,
            'max' => $p->price_per === 'group' ? intdiv($p->price_max, 2) : $p->price_max,
        ];

        return new Candidate(
            id: $p->id,
            name: $p->name,
            category: $p->category,
            label: config("places.categories.{$p->category}.label", $p->category),
            cuisine: $p->cuisine ? str_replace(['_', ';'], [' ', ', '], $p->cuisine) : null,
            setting: $p->setting,
            km: round($km, 1),
            lat: (float) $p->lat,
            lng: (float) $p->lng,
            pricePp: $pricePp,
            priceEstimated: ! in_array($p->price_source, ['reports', 'osm'], true),
            openAtStart: $openAtStart,
            fits: $fits,
            score: round($score, 3),
        );
    }
}
