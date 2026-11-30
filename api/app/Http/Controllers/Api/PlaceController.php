<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlaceResource;
use App\Models\Place;
use App\Models\User;
use App\Services\Places\OpeningHours;
use App\Services\Places\PlaceClassifier;
use App\Services\Places\PlacePhotos;
use App\Services\Places\PlaceSearch;
use App\Services\Places\PriceResolver;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class PlaceController extends Controller
{
    public function __construct(
        private readonly PlaceSearch $search,
        private readonly PlaceClassifier $classifier,
        private readonly PlacePhotos $photos,
    ) {}

    /** Places near a point, closest first. */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lng' => ['required', 'numeric', 'between:-180,180'],
            'radius_km' => ['nullable', 'numeric', 'between:0.1,50'],
            'limit' => ['nullable', 'integer', 'between:1,50'],
            'offset' => ['nullable', 'integer', 'min:0'],
            ...$this->filterRules(),
        ]);

        $limit = (int) ($data['limit'] ?? 30);
        $offset = (int) ($data['offset'] ?? 0);

        $query = Place::query()->withCoordinates()
            ->near((float) $data['lat'], (float) $data['lng'], ($data['radius_km'] ?? 5) * 1000)
            ->orderBy('distance_m')->orderBy('id');
        $this->search->apply($query, $data, $request->user());

        // Opening hours are filtered in PHP, so fetch extra rows to still fill the page.
        $rows = $query->offset($offset)->limit(isset($data['open_at']) ? $limit * 4 : $limit + 1)->get();
        $rows = $this->search->filterOpen($rows, $data['open_at'] ?? null);

        $this->prepareResource($request->user(), $data['open_at'] ?? null, $rows->take($limit)->pluck('id')->all());

        return response()->json([
            'places' => PlaceResource::collection($rows->take($limit)),
            'has_more' => $rows->count() > $limit,
        ]);
    }

    /** Lightweight GeoJSON markers inside the visible map area. */
    public function map(Request $request): JsonResponse
    {
        $data = $request->validate([
            'bbox' => ['required', 'regex:/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/'],
            ...$this->filterRules(),
        ]);
        [$w, $s, $e, $n] = array_map('floatval', explode(',', $data['bbox']));

        $query = Place::query()->withCoordinates()
            ->whereRaw('ST_Intersects(places.location, ST_MakeEnvelope(?, ?, ?, ?, 4326)::geography)', [$w, $s, $e, $n])
            ->orderBy('id')
            ->limit(2000);
        $this->search->apply($query, $data, $request->user());
        $rows = $this->search->filterOpen($query->get(), $data['open_at'] ?? null);

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $rows->map(fn (Place $p) => [
                'type' => 'Feature',
                'id' => $p->id,
                'geometry' => ['type' => 'Point', 'coordinates' => [(float) $p->lng, (float) $p->lat]],
                'properties' => [
                    'id' => $p->id,
                    'name' => $p->name,
                    'category' => $p->category,
                    'emoji' => config("places.categories.{$p->category}.emoji", '📍'),
                    'price_min' => $p->price_min,
                ],
            ])->values(),
            'truncated' => $rows->count() >= 2000,
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $place = Place::query()->withCoordinates()->findOrFail($id);
        $user = $request->user();
        $this->prepareResource($user, null, [$place->id]);
        $tz = config('places.timezone');

        $companions = collect([$user->partner()])->filter();
        $savedBy = DB::table('favorites')->where('place_id', $id)
            ->whereIn('user_id', $user->coupleIds())->pluck('user_id')->all();
        $savedByOthers = $companions->filter(fn (User $u) => in_array($u->id, $savedBy, true))->pluck('name')->values();

        $interests = $this->classifier->interests($place->category, $place->cuisine);
        $tags = $place->tags ?? [];

        return response()->json([
            'place' => new PlaceResource($place),
            'photos' => $this->photos->forCouple($user, $id),
            'hours' => $place->hours === null ? null : collect(OpeningHours::DAYS)->map(fn ($d) => [
                'day' => ucfirst($d),
                'hours' => OpeningHours::describeDay($place->hours, $d),
            ]),
            'hours_raw' => $place->opening_hours,
            'phone' => $place->phone,
            'website' => $place->website,
            'facts' => array_values(array_filter([
                ($tags['outdoor_seating'] ?? null) === 'yes' ? 'Outdoor seating' : null,
                ($tags['air_conditioning'] ?? null) === 'yes' ? 'Air-conditioned' : null,
                in_array($tags['internet_access'] ?? null, ['wlan', 'yes'], true) ? 'Wi-Fi' : null,
                ($tags['wheelchair'] ?? null) === 'yes' ? 'Wheelchair accessible' : null,
                in_array($tags['diet:vegetarian'] ?? null, ['yes', 'only'], true) ? 'Vegetarian options' : null,
                in_array($tags['diet:halal'] ?? null, ['yes', 'only'], true) ? 'Halal' : null,
                ($tags['reservation'] ?? null) === 'required' ? 'Reservation required' : null,
            ])),
            'good_for' => DB::table('interests')->whereIn('slug', $interests)->orderBy('sort')->get(['slug', 'name', 'emoji']),
            'saved_by_me' => in_array($user->id, $savedBy, true),
            // Names of the others in the couple or group who saved it.
            'saved_by_others' => $savedByOthers,
            'my_price_report' => DB::table('place_price_reports')->where(['place_id' => $id, 'user_id' => $user->id])->value('amount_per_person'),
            'price_reports' => DB::table('place_price_reports')->where('place_id', $id)->count(),
            'osm_url' => 'https://www.openstreetmap.org/'.['n' => 'node', 'w' => 'way', 'r' => 'relation'][$place->osm_type]."/{$place->osm_id}",
            'local_time' => now($tz)->toIso8601String(),
        ]);
    }

    /** Category list for filter chips. */
    public function categories(): JsonResponse
    {
        return response()->json(['categories' => collect(config('places.categories'))
            ->map(fn ($c, $key) => ['key' => $key, 'label' => $c['label'], 'emoji' => $c['emoji'], 'setting' => $c['setting']])
            ->values()]);
    }

    public function favorite(Request $request, int $id): JsonResponse
    {
        Place::findOrFail($id);
        DB::table('favorites')->insertOrIgnore(['user_id' => $request->user()->id, 'place_id' => $id, 'created_at' => now()]);

        return response()->json(['favorite' => true]);
    }

    public function unfavorite(Request $request, int $id): JsonResponse
    {
        DB::table('favorites')->where(['user_id' => $request->user()->id, 'place_id' => $id])->delete();

        return response()->json(['favorite' => false]);
    }

    /** Places saved by me or anyone I plan with, newest first. */
    public function favorites(Request $request): JsonResponse
    {
        $user = $request->user();
        $ids = $user->coupleIds();

        $places = Place::query()->withCoordinates()
            ->join('favorites', 'favorites.place_id', '=', 'places.id')
            ->whereIn('favorites.user_id', $ids)
            ->selectRaw('MAX(favorites.created_at) AS saved_at, bool_or(favorites.user_id = ?) AS mine, bool_or(favorites.user_id <> ?) AS theirs', [$user->id, $user->id])
            ->groupBy('places.id')
            ->orderByDesc('saved_at')
            ->limit(200)
            ->get();

        $this->prepareResource($user, null, $places->pluck('id')->all());

        return response()->json(['places' => $places->map(fn (Place $p) => [
            ...(new PlaceResource($p))->resolve($request),
            'saved_by_me' => (bool) $p->mine,
            'saved_by_others' => (bool) $p->theirs,
        ])]);
    }

    /** "What did you pay?" — enough reports replace the estimate for everyone. */
    public function reportPrice(Request $request, int $id, PriceResolver $prices): JsonResponse
    {
        $place = Place::findOrFail($id);
        $data = $request->validate(['amount_per_person' => ['required', 'integer', 'between:0,50000']]);

        DB::table('place_price_reports')->updateOrInsert(
            ['place_id' => $id, 'user_id' => $request->user()->id],
            ['amount_per_person' => $data['amount_per_person'], 'created_at' => now(), 'updated_at' => now()],
        );
        $prices->refresh($place);

        return $this->show($request, $id);
    }

    private function filterRules(): array
    {
        return [
            'category' => ['nullable', 'string', 'max:500'],
            'setting' => ['nullable', Rule::in(['indoor', 'outdoor', 'any'])],
            'max_price' => ['nullable', 'integer', 'min:0'],
            'match' => ['nullable', Rule::in(['me', 'us', 'couple'])],
            'open_at' => ['nullable', 'string', 'max:40'],
            'q' => ['nullable', 'string', 'max:100'],
        ];
    }

    /** @param array<int> $placeIds the places about to be returned */
    private function prepareResource(User $user, ?string $openAt, array $placeIds): void
    {
        PlaceResource::$photos = $this->photos->covers($user, $placeIds);
        PlaceResource::$now = $this->search->localTime($openAt);
        PlaceResource::$favorites = DB::table('favorites')->whereIn('user_id', $user->coupleIds())
            ->pluck('place_id')->flip()->map(fn () => true)->all();
    }
}
