<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Checks that pictures can be saved: writes, reads back and deletes a small file on the uploads
 * disk. The free-hosting container runs it on every start (docker/render/start.sh), so the
 * result is in the server's logs. Never prints secrets.
 */
class CheckUploads extends Command
{
    protected $signature = 'uploads:check';

    protected $description = 'Check that the uploads disk (local or S3 bucket) can be written and read';

    public function handle(): int
    {
        $disk = (string) config('filesystems.uploads');
        $this->line("Uploads disk: $disk");

        if ($disk !== 's3') {
            $this->warn('Pictures are saved on this server\'s own disk. On free hosting that disk is wiped on every restart; set UPLOADS_DISK=s3.');

            return $this->probe($disk);
        }

        $s3 = (array) config('filesystems.disks.s3');
        $this->line('Bucket: '.$this->show($s3['bucket'] ?? null));
        $this->line('Endpoint: '.$this->show($s3['endpoint'] ?? null));
        $this->line('Region: '.$this->show($s3['region'] ?? null));
        $this->line('Path-style: '.(filter_var($s3['use_path_style_endpoint'] ?? false, FILTER_VALIDATE_BOOL) ? 'yes' : 'no'));
        $key = (string) ($s3['key'] ?? '');
        $secret = (string) ($s3['secret'] ?? '');
        $this->line('Key ID: '.($key === '' ? '(empty)' : substr($key, 0, 4).'… ('.strlen($key).' characters)'));
        $this->line('Secret key: '.($secret === '' ? '(empty)' : strlen($secret).' characters'));

        foreach (['bucket', 'endpoint', 'region', 'key', 'secret'] as $name) {
            $value = (string) ($s3[$name] ?? '');
            if ($value === '') {
                $this->warn("Problem: the $name is empty.");
            } elseif ($value !== trim($value)) {
                $this->warn("Problem: the $name starts or ends with a space.");
            } elseif (Str::contains($value, ['"', "'"])) {
                $this->warn("Problem: the $name contains quotes. Remove them from the setting.");
            }
        }
        $endpoint = (string) ($s3['endpoint'] ?? '');
        if ($endpoint !== '' && ! str_starts_with($endpoint, 'https://')) {
            $this->warn('Problem: the endpoint should start with https://');
        }

        return $this->probe($disk);
    }

    private function probe(string $disk): int
    {
        $path = 'healthcheck/'.Str::random(16).'.txt';
        $content = 'datemate '.now()->toIso8601String();

        try {
            $storage = Storage::disk($disk);
            $storage->put($path, $content);
            $read = $storage->get($path);
            $storage->delete($path);
        } catch (Throwable $e) {
            // The S3 error (e.g. SignatureDoesNotMatch, NoSuchBucket) is in the previous exception.
            $cause = $e->getPrevious() ?? $e;
            $this->error('Uploads check FAILED: '.class_basename($e).': '.Str::limit($e->getMessage(), 300));
            if ($cause !== $e && ! str_contains($e->getMessage(), $cause->getMessage())) {
                $this->error('Cause: '.class_basename($cause).': '.Str::limit($cause->getMessage(), 300));
            }

            return self::FAILURE;
        }

        if ($read !== $content) {
            $this->error('Uploads check FAILED: the file read back differs from what was written.');

            return self::FAILURE;
        }

        $this->info(($disk === 's3' ? 'Bucket OK' : 'Uploads OK').': a test file was written, read back and deleted.');

        return self::SUCCESS;
    }

    private function show(mixed $value): string
    {
        return ($value === null || $value === '') ? '(empty)' : (string) $value;
    }
}
