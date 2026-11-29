<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Collection;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
        'avatar_url',
        'birthday',
        'google_id',
        'apple_id',
    ];

    /**
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'google_id',
        'apple_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'birthday' => 'date',
            'password' => 'hashed',
        ];
    }

    public const MIN_INTERESTS = 3;

    public function hasVerifiedEmail(): bool
    {
        return $this->email_verified_at !== null;
    }

    /** Active couple or group (a user has at most one). */
    public function couples(): BelongsToMany
    {
        return $this->belongsToMany(Couple::class, 'couple_members')->withPivot('joined_at');
    }

    public function couple(): ?Couple
    {
        return $this->couples()->first();
    }

    /** Everyone else the user plans with (their partner, or the rest of their group). */
    public function companions(): Collection
    {
        return $this->couple()?->othersThan($this) ?? collect();
    }

    /** The user plus everyone they plan with. Plans, favorites, photos and AI limits are shared by these. */
    public function circleIds(): array
    {
        return [$this->id, ...$this->companions()->pluck('id')->all()];
    }

    /**
     * Who the user plans for: the kind of couple or group they are linked in, otherwise the choice in
     * their preferences (a couple or group still waiting for people to join, or solo).
     */
    public function mode(): string
    {
        $couple = $this->couple();
        if ($couple?->isLinked()) {
            return $couple->kind;
        }

        // A fresh read: the cached relation may be from before the preferences were saved.
        return $this->preferences()->value('party') ?? ($couple?->kind ?? 'couple');
    }

    /** How many people a new plan is for, by default. */
    public function defaultPartySize(): int
    {
        return match ($this->mode()) {
            'solo' => 1,
            'group' => max(3, $this->couple()?->memberCount() ?? 0),
            default => 2,
        };
    }

    public function interests(): BelongsToMany
    {
        return $this->belongsToMany(Interest::class, 'user_interests')->withPivot('weight');
    }

    public function preferences(): HasOne
    {
        return $this->hasOne(UserPreference::class);
    }

    /** Finished first-run setup: picked interests and saved preferences. */
    public function isOnboarded(): bool
    {
        return $this->preferences()->exists() && $this->interests()->count() >= self::MIN_INTERESTS;
    }
}
