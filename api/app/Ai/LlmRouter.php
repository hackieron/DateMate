<?php

namespace App\Ai;

use App\Ai\Providers\GeminiProvider;
use App\Ai\Providers\GroqProvider;
use Closure;
use Illuminate\Support\Facades\Log;

/**
 * Tries each configured provider in order (config/ai.php). A reply that fails validation gets
 * one "please fix this" retry on the same provider before moving on. Returns null when every
 * provider failed, so the caller can fall back to rules.
 */
class LlmRouter
{
    /** @var list<string> errors from the last run, for logging */
    public array $errors = [];

    /** @param array<string, LlmProvider>|null $providers */
    public function __construct(private ?array $providers = null)
    {
        $this->providers ??= [
            'gemini' => app(GeminiProvider::class),
            'groq' => app(GroqProvider::class),
        ];
    }

    /** @return list<LlmProvider> configured providers in order */
    public function available(): array
    {
        return collect(config('ai.providers'))
            ->map(fn ($name) => $this->providers[$name] ?? null)
            ->filter(fn (?LlmProvider $p) => $p?->isConfigured())
            ->values()
            ->all();
    }

    /**
     * @template T
     *
     * @param  Closure(array): T  $validate  turns the raw JSON into a result, or throws LlmException('…', 'invalid')
     * @return array{result: T, response: LlmResponse}|null
     */
    public function run(string $system, string $user, array $schema, Closure $validate): ?array
    {
        $this->errors = [];

        foreach ($this->available() as $provider) {
            $prompt = $user;
            for ($attempt = 1; $attempt <= 2; $attempt++) {
                try {
                    $response = $provider->json($system, $prompt, $schema);

                    return ['result' => $validate($response->data), 'response' => $response];
                } catch (LlmException $e) {
                    $this->errors[] = "{$provider->name()}: {$e->getMessage()}";
                    // The app only says the AI is busy, so keep the real reason (a retired model, a bad key) findable.
                    Log::warning("AI {$provider->name()} ({$provider->model()}) failed [{$e->reason}]: {$e->getMessage()}");

                    if ($e->reason !== 'invalid' || $attempt === 2) {
                        break;
                    }
                    // Small models sometimes slip; tell it what was wrong once.
                    $prompt = $user."\n\nYour previous answer was rejected: {$e->getMessage()}. Follow the rules exactly.";
                }
            }
        }

        return null;
    }
}
