<?php

namespace App\Console\Commands;

use App\Ai\LlmException;
use App\Ai\Providers\GeminiProvider;
use App\Ai\Providers\GroqProvider;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

/**
 * Checks the free AI keys in .env: lists models each key can use and sends a tiny test prompt.
 */
class AiCheck extends Command
{
    protected $signature = 'ai:check';

    protected $description = 'Test the Gemini and Groq API keys and list usable models';

    public function handle(GeminiProvider $gemini, GroqProvider $groq): int
    {
        $ok = false;

        foreach ([$gemini, $groq] as $provider) {
            $this->newLine();
            $this->info(strtoupper($provider->name()).' (model: '.$provider->model().')');

            if (! $provider->isConfigured()) {
                $this->line('  No key set. Add '.strtoupper($provider->name()).'_API_KEY to api/.env.');

                continue;
            }

            $models = $this->models($provider->name());
            if ($models !== null) {
                $this->line('  Models this key can use: '.($models ? implode(', ', array_slice($models, 0, 15)) : '(none listed)'));
                if ($models && ! in_array($provider->model(), $models, true)) {
                    $this->warn("  The configured model isn't in that list; set ".strtoupper($provider->name()).'_MODEL in .env.');
                }
            }

            try {
                $res = $provider->json(
                    'You reply with JSON only.',
                    'Reply with {"ok": true, "greeting": "<a 3-word hello in Filipino>"}',
                    ['type' => 'object', 'properties' => ['ok' => ['type' => 'boolean'], 'greeting' => ['type' => 'string']], 'required' => ['ok', 'greeting']],
                );
                $this->line('  Test call works: '.json_encode($res->data, JSON_UNESCAPED_UNICODE));
                $ok = true;
            } catch (LlmException $e) {
                $this->error('  Test call failed ('.$e->reason.'): '.$e->getMessage());
            }
        }

        $this->newLine();
        $this->line($ok ? 'AI planning is ready.' : 'No working AI provider: plans will use the built-in rule-based planner.');

        return self::SUCCESS;
    }

    /** @return list<string>|null */
    private function models(string $provider): ?array
    {
        try {
            if ($provider === 'gemini') {
                $res = Http::timeout(15)->withHeaders(['x-goog-api-key' => config('ai.gemini.key')])
                    ->get(config('ai.gemini.url').'/models', ['pageSize' => 100]);

                return collect($res->json('models', []))
                    ->filter(fn ($m) => in_array('generateContent', $m['supportedGenerationMethods'] ?? [], true))
                    ->map(fn ($m) => str_replace('models/', '', $m['name']))
                    ->filter(fn ($n) => str_contains($n, 'flash'))
                    ->values()->all();
            }

            $res = Http::timeout(15)->withToken(config('ai.groq.key'))->get(config('ai.groq.url').'/models');

            return collect($res->json('data', []))->pluck('id')->sort()->values()->all();
        } catch (\Throwable) {
            return null;
        }
    }
}
