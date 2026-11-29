<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Two verified test accounts for trying the partner flow locally, without sending real email.
 * Run with: php artisan db:seed --class=DevUserSeeder
 * Sign in as ana@datemate.test or ben@datemate.test, password: password
 */
class DevUserSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            return;
        }

        foreach (['Ana' => 'ana@datemate.test', 'Ben' => 'ben@datemate.test'] as $name => $email) {
            User::updateOrCreate(['email' => $email], [
                'name' => $name,
                'password' => 'password',
            ])->forceFill(['email_verified_at' => now()])->save();
        }
    }
}
