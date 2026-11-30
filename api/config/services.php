<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'brevo' => [
        'key' => env('BREVO_API_KEY'),
    ],

    // Street routes with turn-by-turn steps (driving and walking). Free key, no card:
    // https://openrouteservice.org/dev/#/signup. Without one, OSRM or estimates are used.
    'openrouteservice' => [
        'key' => env('ORS_API_KEY'),
        // api.openrouteservice.org was retired on 2026-11-24 (HTTP 410); same keys, new host.
        'url' => env('ORS_URL', 'https://api.heigit.org/openrouteservice'),
    ],

    // Self-hosted OSRM (infra/osm/prepare-osrm.sh). When it's down, travel times are estimated.
    'osrm' => [
        'url' => env('OSRM_URL', 'http://127.0.0.1:5000'),
    ],

    // Audiences accepted when verifying sign-in tokens sent by the mobile app.
    'google' => [
        'client_ids' => array_filter(explode(',', (string) env('GOOGLE_CLIENT_IDS', ''))),
    ],

    'apple' => [
        'client_ids' => array_filter(explode(',', (string) env('APPLE_CLIENT_IDS', ''))),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
