<?php

namespace App\Services\Places;

use App\Models\User;
use App\Services\Images\UploadedPicture;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/** Photos of places: couples' own uploads (private to them) and openly licensed Wikimedia ones. */
class PlacePhotos
{
    public const MAX_PER_PERSON = 5;

    private const MAX_SIDE = 1280;

    public function add(User $user, int $placeId, string $base64): void
    {
        if (DB::table('place_photos')->where(['place_id' => $placeId, 'user_id' => $user->id])->count() >= self::MAX_PER_PERSON) {
            throw ValidationException::withMessages(['image' => 'You can add up to '.self::MAX_PER_PERSON.' photos of a place. Delete one first.']);
        }

        $source = UploadedPicture::decode($base64);
        [$width, $height] = [imagesx($source), imagesy($source)];
        $scale = min(1, self::MAX_SIDE / max($width, $height));
        $jpeg = UploadedPicture::jpeg($source, max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)), 0, 0, $width, $height);

        $file = Str::random(40).'.jpg';
        Storage::disk(config('filesystems.uploads'))->put("place-photos/$file", $jpeg);
        DB::table('place_photos')->insert([
            'place_id' => $placeId, 'user_id' => $user->id, 'file' => $file, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** Only the person who uploaded a photo can delete it; anyone else gets "not found". */
    public function delete(User $user, int $photoId): void
    {
        $photo = DB::table('place_photos')->where(['id' => $photoId, 'user_id' => $user->id])->first();
        abort_unless((bool) $photo, 404);

        DB::table('place_photos')->where('id', $photo->id)->delete();
        Storage::disk(config('filesystems.uploads'))->delete("place-photos/{$photo->file}");
    }

    /** Photos of one place by the user and their partner, newest first. */
    public function forCouple(User $user, int $placeId): Collection
    {
        return DB::table('place_photos')->where('place_photos.place_id', $placeId)->whereIn('place_photos.user_id', $this->coupleIds($user))
            ->join('users', 'users.id', '=', 'place_photos.user_id')
            ->orderByDesc('place_photos.id')->get(['place_photos.id', 'place_photos.user_id', 'users.name'])
            ->map(fn ($p) => [
                'id' => $p->id,
                'url' => $this->url($p->id),
                'mine' => $p->user_id === $user->id,
                // First name of whoever added it, for "Added by Ben".
                'by' => strtok($p->name, ' '),
            ]);
    }

    /**
     * The one photo to show per place: the couple's newest, else the Wikimedia one.
     *
     * @param  array<int>  $placeIds
     * @return array<int, array{url: string, credit: ?string, source_url: ?string}>
     */
    public function covers(User $user, array $placeIds): array
    {
        if ($placeIds === []) {
            return [];
        }

        $covers = [];
        foreach (DB::table('place_open_photos')->whereIn('place_id', $placeIds)->get() as $p) {
            $covers[$p->place_id] = [
                'url' => $p->url,
                'credit' => implode(' · ', array_filter([$p->author, $p->license, 'Wikimedia Commons'])),
                'source_url' => $p->source_url,
            ];
        }
        // Oldest first, so the newest upload is the one left in place.
        foreach (DB::table('place_photos')->whereIn('place_id', $placeIds)->whereIn('user_id', $this->coupleIds($user))->orderBy('id')->get() as $p) {
            $covers[$p->place_id] = ['url' => $this->url($p->id), 'credit' => null, 'source_url' => null];
        }

        return $covers;
    }

    public function response(int $photoId): Response
    {
        $file = DB::table('place_photos')->where('id', $photoId)->value('file');
        abort_unless($file && Storage::disk(config('filesystems.uploads'))->exists("place-photos/$file"), 404);

        return Storage::disk(config('filesystems.uploads'))->response("place-photos/$file", null, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'private, max-age=86400',
        ]);
    }

    /**
     * A signed, server-relative link, so image views work without a login header. It expires
     * between one and two days from now; rounding to midnight keeps it stable for caching.
     */
    private function url(int $photoId): string
    {
        return URL::temporarySignedRoute('place-photos.file', now()->startOfDay()->addDays(2), ['photo' => $photoId], absolute: false);
    }

    private function coupleIds(User $user): array
    {
        return $user->coupleIds();
    }
}
