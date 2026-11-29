<?php

namespace App\Services\Images;

use Illuminate\Validation\ValidationException;

/**
 * A base64 picture from the app, checked and decoded. Saving it again as a new JPEG rejects
 * anything that isn't really an image and drops metadata such as the GPS position.
 */
class UploadedPicture
{
    private const MAX_PIXELS = 25_000_000;

    public static function decode(string $base64): \GdImage
    {
        $bytes = base64_decode(preg_replace('#^data:image/[\w.+-]+;base64,#', '', $base64), true);
        $info = $bytes ? @getimagesizefromstring($bytes) : false;

        if (! $info || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            self::fail('Choose a JPEG, PNG or WebP picture.');
        }
        // Checked before decoding: a tiny file can declare a huge size and exhaust memory.
        if ($info[0] * $info[1] > self::MAX_PIXELS) {
            self::fail('That picture is too large. Choose one under 25 megapixels.');
        }

        $image = @imagecreatefromstring($bytes) ?: self::fail('That picture could not be read.');

        return $info[2] === IMAGETYPE_JPEG ? self::upright($image, $bytes) : $image;
    }

    /** Resamples part of a picture onto a white canvas (behind transparent PNGs) and returns JPEG bytes. */
    public static function jpeg(\GdImage $source, int $width, int $height, int $x, int $y, int $cropWidth, int $cropHeight): string
    {
        $target = imagecreatetruecolor($width, $height);
        imagefill($target, 0, 0, imagecolorallocate($target, 255, 255, 255));
        imagecopyresampled($target, $source, 0, 0, $x, $y, $width, $height, $cropWidth, $cropHeight);

        ob_start();
        imagejpeg($target, null, 85);

        return ob_get_clean();
    }

    /** Applies the camera's rotation flag, which is lost when the metadata is dropped. */
    private static function upright(\GdImage $image, string $bytes): \GdImage
    {
        if (! function_exists('exif_read_data')) {
            return $image;
        }
        $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
        $angle = [3 => 180, 6 => -90, 8 => 90][$exif['Orientation'] ?? 1] ?? 0;

        return $angle ? imagerotate($image, $angle, 0) : $image;
    }

    private static function fail(string $message): never
    {
        throw ValidationException::withMessages(['image' => $message]);
    }
}
