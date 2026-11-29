<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\User */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'email_verified' => $this->hasVerifiedEmail(),
            'avatar_url' => $this->avatar_url,
            'birthday' => $this->birthday?->toDateString(),
            'has_password' => $this->password !== null,
            'onboarded' => $this->isOnboarded(),
            // Linked with at least one other person (a partner or a group).
            'has_partner' => (bool) $this->couple()?->isLinked(),
            'mode' => $this->mode(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
