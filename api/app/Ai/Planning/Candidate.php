<?php

namespace App\Ai\Planning;

final class Candidate
{
    /**
     * @param  array{min: int, max: int}|null  $pricePp  per person, PHP
     * @param  array<string, list<string>>  $fits  partner key => interest slugs this place serves
     */
    public function __construct(
        public readonly int $id,
        public readonly string $name,
        public readonly string $category,
        public readonly string $label,
        public readonly ?string $cuisine,
        public readonly string $setting,
        public readonly float $km,
        public readonly float $lat,
        public readonly float $lng,
        public readonly ?array $pricePp,
        public readonly bool $priceEstimated,
        public readonly ?bool $openAtStart,
        public readonly array $fits,
        public readonly float $score,
    ) {}

    public function isFood(): bool
    {
        return in_array($this->category, CandidateFinder::FOOD, true);
    }

    public function isLight(): bool
    {
        return in_array($this->category, CandidateFinder::LIGHT, true);
    }

    /** Rough per-person cost used for budgeting. */
    public function costPp(): int
    {
        return $this->pricePp ? (int) round(($this->pricePp['min'] + $this->pricePp['max']) / 2) : 0;
    }

    public function distanceKmTo(float $lat, float $lng): float
    {
        return self::kmBetween($this->lat, $this->lng, $lat, $lng);
    }

    /** Straight-line (haversine) distance in km. */
    public static function kmBetween(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $h = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        return 6371 * 2 * asin(min(1, sqrt($h)));
    }

    /** One line for the AI prompt. No names, emails or home locations. */
    /** @param  string  $prefix  "Partner" for couples, "Person" for solo and groups */
    public function promptLine(string $prefix = 'Partner'): string
    {
        $price = $this->pricePp
            ? ($this->pricePp['max'] === 0 ? 'free' : "₱{$this->pricePp['min']}–{$this->pricePp['max']}/person".($this->priceEstimated ? ' (est.)' : ''))
            : 'price unknown';
        $open = match ($this->openAtStart) {
            true => 'open at start time',
            false => 'opens later',
            null => 'hours unknown',
        };
        $fits = collect($this->fits)->map(fn ($slugs, $who) => "$prefix $who: ".implode(', ', $slugs))->implode('; ');

        return sprintf(
            '#%d | %s | %s%s | %s | %s | %.1f km | %s%s',
            $this->id, $this->name, $this->label, $this->cuisine ? " ({$this->cuisine})" : '',
            $price, $this->setting, $this->km, $open, $fits ? " | fits $fits" : '',
        );
    }
}
