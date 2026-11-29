<?php

namespace App\Services\Auth;

final class SocialProfile
{
    public function __construct(
        public readonly string $provider,
        public readonly string $subject,
        public readonly ?string $email,
        public readonly bool $emailVerified,
        public readonly ?string $name = null,
        public readonly ?string $avatarUrl = null,
    ) {}
}
