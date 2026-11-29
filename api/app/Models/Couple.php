<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Couple extends Model
{
    public const MAX_MEMBERS = 2;

    protected $fillable = ['name', 'anniversary', 'created_by'];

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

    public function isComplete(): bool
    {
        return $this->members()->count() >= self::MAX_MEMBERS;
    }

    public function partnerOf(User $user): ?User
    {
        return $this->members->firstWhere(fn (User $m) => $m->id !== $user->id);
    }
}
