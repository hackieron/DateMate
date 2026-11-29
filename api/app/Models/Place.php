<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * A date spot imported from OpenStreetMap. `location` is a PostGIS geography point;
 * use scopeWithCoordinates() to read lat/lng and Place::point() to write it.
 *
 * @property float|null $lat
 * @property float|null $lng
 * @property float|null $distance_m
 */
class Place extends Model
{
    protected $guarded = [];

    protected $hidden = ['location'];

    protected function casts(): array
    {
        return [
            'hours' => 'array',
            'tags' => 'array',
            'seen_at' => 'datetime',
        ];
    }

    public static function point(float $lat, float $lng): \Illuminate\Contracts\Database\Query\Expression
    {
        return DB::raw(sprintf('ST_SetSRID(ST_MakePoint(%F, %F), 4326)::geography', $lng, $lat));
    }

    public function scopeWithCoordinates(Builder $query): void
    {
        if ($query->getQuery()->columns === null) {
            $query->select('places.*');
        }
        $query->selectRaw('ST_Y(places.location::geometry) AS lat, ST_X(places.location::geometry) AS lng');
    }

    /** Adds distance_m from a point and keeps places within $meters. */
    public function scopeNear(Builder $query, float $lat, float $lng, float $meters): void
    {
        $point = 'ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography';
        $query->selectRaw("ST_Distance(places.location, $point) AS distance_m", [$lng, $lat])
            ->whereRaw("ST_DWithin(places.location, $point, ?)", [$lng, $lat, $meters]);
    }

    public function priceReports(): HasMany
    {
        return $this->hasMany(PlacePriceReport::class);
    }
}
