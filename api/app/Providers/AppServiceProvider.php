<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Symfony\Component\Mailer\Bridge\Brevo\Transport\BrevoTransportFactory;
use Symfony\Component\Mailer\Transport\Dsn;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        // Return resources as plain objects ({"id": 1}) rather than {"data": {...}}.
        JsonResource::withoutWrapping();

        // MAIL_MAILER=brevo: email through Brevo's HTTPS API (BREVO_API_KEY), for hosts that
        // block SMTP ports, such as Render's free tier.
        Mail::extend('brevo', fn () => (new BrevoTransportFactory)->create(
            new Dsn('brevo+api', 'default', (string) config('services.brevo.key'))
        ));

        // Sign-in, sign-up and code checks: 10 attempts per minute per email + IP.
        RateLimiter::for('auth', fn (Request $request) => Limit::perMinute(10)
            ->by(strtolower((string) $request->input('email')).'|'.$request->ip()));

        // Invite codes are only 6 digits, so guessing is kept very slow per user.
        RateLimiter::for('invites', fn (Request $request) => [
            Limit::perMinute(5)->by('invites-min:'.$request->user()?->id),
            Limit::perHour(30)->by('invites-hour:'.$request->user()?->id),
        ]);
    }
}
