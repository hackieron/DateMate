<?php

namespace App\Ai;

use RuntimeException;

class LlmException extends RuntimeException
{
    /** quota | unavailable | invalid | config */
    public function __construct(string $message, public readonly string $reason = 'unavailable')
    {
        parent::__construct($message);
    }
}
