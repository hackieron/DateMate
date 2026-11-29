<?php

namespace App\Ai\Planning;

use Illuminate\Http\JsonResponse;
use RuntimeException;

class PlanningException extends RuntimeException
{
    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], 422);
    }
}
