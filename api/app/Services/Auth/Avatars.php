<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Profile pictures on the default local disk. `users.avatar_url` holds a server-relative path
 * (the app adds its current server address, which can change), or a provider's full URL for
 * social accounts that never uploaded one.
 */
class Avatars
{
    private const SIZE = 512;

    private const MAX_PIXELS = 25_000_000;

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

    /**
     * Re-encodes the upload as a small square JPEG. That rejects anything that isn't really an
     * image and drops metadata such as the GPS position a photo was taken at.
     */
    private function squareJpeg(string $base64): string
    {
        $bytes = base64_decode(preg_replace('#^data:image/[\w.+-]+;base64,#', '', $base64), true);
        $info = $bytes ? @getimagesizefromstring($bytes) : false;

        if (! $info || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            $this->fail('Choose a JPEG, PNG or WebP picture.');
        }
        // Checked before decoding: a tiny file can declare a huge size and exhaust memory.
        if ($info[0] * $info[1] > self::MAX_PIXELS) {
            $this->fail('That picture is too large. Choose one under 25 megapixels.');
        }

        $source = @imagecreatefromstring($bytes) ?: $this->fail('That picture could not be read.');
        if ($info[2] === IMAGETYPE_JPEG) {
            $source = $this->upright($source, $bytes);
        }

        [$width, $height] = [imagesx($source), imagesy($source)];
        $side = min($width, $height);
        $target = imagecreatetruecolor(self::SIZE, self::SIZE);
        imagefill($target, 0, 0, imagecolorallocate($target, 255, 255, 255)); // behind transparent PNGs
        imagecopyresampled($target, $source, 0, 0, intdiv($width - $side, 2), intdiv($height - $side, 2), self::SIZE, self::SIZE, $side, $side);

        ob_start();
        imagejpeg($target, null, 85);

        return ob_get_clean();
    }

    /** Applies the camera's rotation flag, which is lost when the metadata is dropped. */
    private function upright(\GdImage $image, string $bytes): \GdImage
    {
        if (! function_exists('exif_read_data')) {
            return $image;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
        $angle = [3 => 180, 6 => -90, 8 => 90][$exif['Orientation'] ?? 1] ?? 0;

        return $angle ? imagerotate($image, $angle, 0) : $image;
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['image' => $message]);
    }
}
