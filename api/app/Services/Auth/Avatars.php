<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Images\UploadedPicture;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Profile pictures on the default local disk. `users.avatar_url` holds a server-relative path
 * (the app adds its current server address, which can change), or a provider's full URL for
 * social accounts that never uploaded one.
 */
class Avatars
{
    private const SIZE = 512;

    private const PREFIX = '/api/avatars/';

    public function replace(User $user, string $base64): void
    {
        $jpeg = $this->squareJpeg($base64);
        $file = Str::random(40).'.jpg';
        Storage::disk('local')->put("avatars/$file", $jpeg);

        $this->deleteFile($user);
        $user->update(['avatar_url' => self::PREFIX.$file]);
    }

    public function remove(User $user): void
    {
        $this->deleteFile($user);
        $user->update(['avatar_url' => null]);
    }

    public function response(string $file): Response
    {
        abort_unless(Storage::disk('local')->exists("avatars/$file"), 404);

        return Storage::disk('local')->response("avatars/$file", null, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'public, max-age=31536000, immutable',
        ]);
    }

    private function deleteFile(User $user): void
    {
        if ($user->avatar_url && str_starts_with($user->avatar_url, self::PREFIX)) {
            Storage::disk('local')->delete('avatars/'.basename($user->avatar_url));
        }
    }

    /** Re-encodes the upload as a small square JPEG, cropped from the middle. */
    private function squareJpeg(string $base64): string
    {
        $source = UploadedPicture::decode($base64);
        [$width, $height] = [imagesx($source), imagesy($source)];
        $side = min($width, $height);

        return UploadedPicture::jpeg($source, self::SIZE, self::SIZE, intdiv($width - $side, 2), intdiv($height - $side, 2), $side, $side);
    }
}
