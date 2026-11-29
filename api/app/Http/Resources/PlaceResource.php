<?php

namespace App\Http\Resources;

use App\Services\Places\OpeningHours;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;

/**
 * @mixin \App\Models\Place
 *
 * Context passed in through additional():
 *   now        Carbon (Manila time) used for open_now
 *   favorites  list of place ids the user (or anyone they plan with) saved
 */
class PlaceResource extends JsonResource
{
    public static ?Carbon $now = null;

    /** @var array<int, true> */
    public static array $favorites = [];

    /** @var array<int, array{url: string, credit: ?string, source_url: ?string}> by place id; see PlacePhotos::covers() */
    public static array $photos = [];

    public function toArray(Request $request): array
    {
        $cat = config("places.categories.{$this->category}");
        $now = self::$now ?? Carbon::now(config('places.timezone'));

        return [
            'id' => $this->id,
            'name' => $this->name,
            'category' => ['key' => $this->category, 'label' => $cat['label'] ?? $this->category, 'emoji' => $cat['emoji'] ?? '📍'],
            'cuisine' => $this->cuisine ? str_replace(['_', ';'], [' ', ', '], $this->cuisine) : null,
            'setting' => $this->setting,
            'lat' => $this->lat !== null ? (float) $this->lat : null,
            'lng' => $this->lng !== null ? (float) $this->lng : null,
            'distance_m' => $this->distance_m !== null ? (int) round($this->distance_m) : null,
            'address' => $this->address,
            'city' => $this->city,
            'price' => $this->price_min === null ? null : [
                'min' => $this->price_min,
                'max' => $this->price_max,
                'per' => $this->price_per,
                'source' => $this->price_source,
                'estimated' => $this->price_source !== 'reports' && $this->price_source !== 'osm',
            ],
            'open_now' => OpeningHours::isOpenAt($this->hours, $now),
            'today_hours' => OpeningHours::describeDay($this->hours, OpeningHours::DAYS[$now->dayOfWeekIso - 1]),
            'favorite' => isset(self::$favorites[$this->id]),
            'photo' => self::$photos[$this->id] ?? null,
        ];
    }
}
