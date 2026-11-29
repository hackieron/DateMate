<?php

namespace App\Ai\Providers;

use App\Ai\LlmException;
use App\Ai\LlmProvider;
use App\Ai\LlmResponse;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/** Groq (free tier, open models) via its OpenAI-compatible API in JSON mode. */
class GroqProvider implements LlmProvider
{
    public function name(): string
    {
        return 'groq';
    }

    public function model(): string
    {
        return (string) config('ai.groq.model');
    }

    public function isConfigured(): bool
    {
        return filled(config('ai.groq.key'));
    }

    public function json(string $system, string $user, array $schema): LlmResponse
    {
        // JSON mode doesn't take a schema, so the schema goes into the instructions.
        $system .= "\n\nReply with a single JSON object matching this JSON schema, and nothing else:\n"
            .json_encode($schema, JSON_UNESCAPED_SLASHES);

        try {
            $res = Http::timeout(config('ai.timeout'))
                ->withToken(config('ai.groq.key'))
                ->post(config('ai.groq.url').'/chat/completions', [
                    'model' => $this->model(),
                    'messages' => [
                        ['role' => 'system', 'content' => $system],
                        ['role' => 'user', 'content' => $user],
                    ],
                    'response_format' => ['type' => 'json_object'],
                    'temperature' => 0.8,
                ]);
        } catch (ConnectionException $e) {
            throw new LlmException('Groq unreachable: '.$e->getMessage());
        }

        if ($res->status() === 429) {
            throw new LlmException('Groq quota reached', 'quota');
        }
        if ($res->failed()) {
            throw new LlmException("Groq HTTP {$res->status()}: ".mb_substr($res->body(), 0, 200), in_array($res->status(), [400, 401, 404], true) ? 'config' : 'unavailable');
        }

        $data = json_decode((string) $res->json('choices.0.message.content'), true);
        if (! is_array($data)) {
            throw new LlmException('Groq returned no JSON', 'invalid');
        }

        return new LlmResponse(
            $data, $this->name(), $this->model(),
            $res->json('usage.prompt_tokens'),
            $res->json('usage.completion_tokens'),
        );
    }
}
