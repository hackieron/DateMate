<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Verified test accounts for trying the couple and group flows locally, without sending real email.
 * Run with: php artisan db:seed --class=DevUserSeeder
 * Sign in as ana@, ben@, cara@, dan@, eli@ or fay@datemate.test, password: password
 */
class DevUserSeeder extends Seeder
{
    public function run(): void
    {
        if (app()->isProduction()) {
            return;
        }

        foreach (['Ana' => 'ana@datemate.test', 'Ben' => 'ben@datemate.test', 'Cara' => 'cara@datemate.test', 'Dan' => 'dan@datemate.test', 'Eli' => 'eli@datemate.test', 'Fay' => 'fay@datemate.test'] as $name => $email) {
            User::updateOrCreate(['email' => $email], [
                'name' => $name,
                'password' => 'password',
            ])->forceFill(['email_verified_at' => now()])->save();
        }
    }
}
