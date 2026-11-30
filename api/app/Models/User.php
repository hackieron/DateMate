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

    /** Every couple and circle the user is in. */
    public function couples(): BelongsToMany
    {
        return $this->belongsToMany(Couple::class, 'couple_members')->withPivot('joined_at');
    }

    /** The user's couple with a partner (or waiting for one). A user has at most one. */
    public function couple(): ?Couple
    {
        return $this->couples()->where('kind', 'couple')->first();
    }

    /** Groups ("circles") the user is in; there can be many. Newest joined first. */
    public function circles(): BelongsToMany
    {
        return $this->couples()->where('kind', 'group')->orderByPivot('joined_at', 'desc');
    }

    public function partner(): ?User
    {
        return $this->couple()?->partnerOf($this);
    }

    /** The user and their partner. Saved spots, photos and the daily AI limits are shared by these. */
    public function coupleIds(): array
    {
        return array_values(array_filter([$this->id, $this->partner()?->id]));
    }

    /**
     * Who the user usually plans for (solo, couple or group): the default audience for new plans.
     * Each plan still picks its own.
     */
    public function mode(): string
    {
        // A fresh read: the cached relation may be from before the preferences were saved.
        return $this->preferences()->value('party') ?? 'couple';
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
