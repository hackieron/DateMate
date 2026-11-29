<?php

namespace App\Ai;

final class LlmResponse
{
    /**
     * @param  array<string, mixed>  $data  decoded JSON object
     */
    public function __construct(
        public readonly array $data,
        public readonly string $provider,
        public readonly string $model,
        public readonly ?int $tokensIn = null,
        public readonly ?int $tokensOut = null,
    ) {}
}
