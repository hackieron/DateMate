<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

/**
 * A couple (2 people) or a circle (`kind = group`, up to GROUP_MAX). A user has at most one couple
 * but can be in many circles. The table keeps its original "couples" name.
 */
class Couple extends Model
{
    public const KINDS = ['couple', 'group'];

    public const GROUP_MAX = 10;

    protected $fillable = ['name', 'anniversary', 'created_by', 'kind', 'emoji'];

    /** Circles one person can be in at once. */
    public const MAX_CIRCLES = 20;

    protected $attributes = ['kind' => 'couple'];

    protected function casts(): array
    {
        return [
            'anniversary' => 'date',
            'ended_at' => 'datetime',
        ];
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'couple_members')->withPivot('joined_at');
    }

    public function invites(): HasMany
    {
        return $this->hasMany(CoupleInvite::class);
    }

    public function isGroup(): bool
    {
        return $this->kind === 'group';
    }

    public function maxMembers(): int
    {
        return $this->isGroup() ? self::GROUP_MAX : 2;
    }

    public function memberCount(): int
    {
        return $this->members()->count();
    }

    /** No room for anyone else. */
    public function isFull(): bool
    {
        return $this->memberCount() >= $this->maxMembers();
    }

    /** At least two people, so plans and favorites are shared. */
    public function isLinked(): bool
    {
        return $this->memberCount() >= 2;
    }

    /** @return Collection<int, User> */
    public function othersThan(User $user)
    {
        return $this->members->reject(fn (User $m) => $m->id === $user->id)->values();
    }

    public function hasMember(User $user): bool
    {
        return $this->members()->whereKey($user->id)->exists();
    }

    /** The other person in a couple (the first other member of a group). */
    public function partnerOf(User $user): ?User
    {
        return $this->othersThan($user)->first();
    }
}
