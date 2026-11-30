<?php

namespace App\Ai\Providers;

use App\Ai\LlmException;
use App\Ai\LlmProvider;
use App\Ai\LlmResponse;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/** Google Gemini API (free tier via Google AI Studio key), JSON output with a response schema. */
class GeminiProvider implements LlmProvider
{
    public function name(): string
    {
        return 'gemini';
    }

    public function model(): string
    {
        return (string) config('ai.gemini.model');
    }

    public function isConfigured(): bool
    {
        return filled(config('ai.gemini.key'));
    }

    public function json(string $system, string $user, array $schema): LlmResponse
    {
        try {
            $res = Http::timeout(config('ai.timeout'))
                ->withHeaders(['x-goog-api-key' => config('ai.gemini.key')])
                ->post(config('ai.gemini.url')."/models/{$this->model()}:generateContent", [
                    'systemInstruction' => ['parts' => [['text' => $system]]],
                    'contents' => [['role' => 'user', 'parts' => [['text' => $user]]]],
                    'generationConfig' => [
                        'responseMimeType' => 'application/json',
                        'responseSchema' => $schema,
                        'temperature' => 0.8,
                    ],
                ]);
        } catch (ConnectionException $e) {
            throw new LlmException('Gemini unreachable: '.$e->getMessage());
        }

        if ($res->status() === 429) {
            throw new LlmException('Gemini quota reached', 'quota');
        }
        if ($res->failed()) {
            throw new LlmException("Gemini HTTP {$res->status()}: ".mb_substr($res->body(), 0, 200), in_array($res->status(), [400, 401, 403, 404], true) ? 'config' : 'unavailable');
        }

        $text = $res->json('candidates.0.content.parts.0.text');
        $data = is_string($text) ? json_decode($text, true) : null;
        if (! is_array($data)) {
            throw new LlmException('Gemini returned no JSON ('.($res->json('candidates.0.finishReason') ?? 'no candidate').')', 'invalid');
        }

        return new LlmResponse(
            $data, $this->name(), $this->model(),
            $res->json('usageMetadata.promptTokenCount'),
            $res->json('usageMetadata.candidatesTokenCount'),
        );
    }
}
