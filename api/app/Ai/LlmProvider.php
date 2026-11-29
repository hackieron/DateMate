<?php

namespace App\Ai;

/**
 * A chat model that answers with one JSON object. Implementations must not retry or fall back
 * themselves; LlmRouter does that across providers.
 */
interface LlmProvider
{
    /** Short id stored in ai_requests ("gemini", "groq"). */
    public function name(): string;

    public function model(): string;

    /** Has an API key. */
    public function isConfigured(): bool;

    /**
     * @param  array<string, mixed>  $schema  JSON schema (OpenAPI subset) of the expected object
     *
     * @throws LlmException
     */
    public function json(string $system, string $user, array $schema): LlmResponse;
}
