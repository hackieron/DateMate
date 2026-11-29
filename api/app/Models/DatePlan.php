<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DatePlan extends Model
{
    public const TRANSPORT = ['car', 'commute', 'walk'];

    public const MAX_PARTY = 20;

    public const STATUSES = ['planned', 'in_progress', 'done'];

    protected $fillable = ['created_by', 'title', 'date', 'start_time', 'budget_total', 'party_size', 'transport', 'status', 'notes'];

    protected function casts(): array
    {
        return ['date' => 'date'];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function stops(): HasMany
    {
        return $this->hasMany(PlanStop::class, 'plan_id')->orderBy('position');
    }

    public function checklist(): HasMany
    {
        return $this->hasMany(PlanChecklistItem::class, 'plan_id')->orderBy('position');
    }

    /** Ids of the people who can see this plan: its creator and whoever the creator plans with now. */
    public function memberIds(): array
    {
        return $this->creator?->circleIds() ?? [];
    }

    public function canBeAccessedBy(User $user): bool
    {
        return in_array($user->id, $this->memberIds(), true);
    }

    /** Plans made by the user or anyone they plan with now (partner or group). */
    public function scopeVisibleTo(Builder $query, User $user): void
    {
        $query->whereIn('created_by', $user->circleIds());
    }

    /** "for you", "for two" or "for 5": who a total amount covers. */
    public function partyLabel(): string
    {
        return match ($this->partySize()) {
            1 => 'for you',
            2 => 'for two',
            default => 'for '.$this->partySize(),
        };
    }

    public function partySize(): int
    {
        return max(1, (int) ($this->party_size ?? 2));
    }
}
