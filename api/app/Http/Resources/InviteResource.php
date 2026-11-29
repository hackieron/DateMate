<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\CoupleInvite */
class InviteResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'code' => $this->code,
            'link' => $this->link(),
            'expires_at' => $this->expires_at->toIso8601String(),
        ];
    }
}
