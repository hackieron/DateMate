<?php

/*
 * Free AI providers, tried in order. If one is missing a key, out of quota, down, or returns
 * something unusable, the next is tried; if all fail, the rule-based planner takes over.
 *
 * Model names change over time: run `php artisan ai:check` after setting keys to see which
 * models your keys can use, then set GEMINI_MODEL / GROQ_MODEL in .env.
 */
return [
    'providers' => ['gemini', 'groq'],

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
        'url' => 'https://generativelanguage.googleapis.com/v1beta',
    ],

    'groq' => [
        'key' => env('GROQ_API_KEY'),
        'model' => env('GROQ_MODEL', 'openai/gpt-oss-120b'),
        'url' => 'https://api.groq.com/openai/v1',
    ],

    'timeout' => 40,

    // Per couple or group (or per solo user) per day, to stay inside free-tier quotas.
    'daily_limits' => [
        'plan' => (int) env('AI_DAILY_PLANS', 5),
        'tweak' => (int) env('AI_DAILY_TWEAKS', 20),
    ],
];
