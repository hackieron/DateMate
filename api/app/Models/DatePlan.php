<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DatePlan extends Model
{
    public const TRANSPORT = ['car', 'commute', 'walk'];

    public const STATUSES = ['planned', 'in_progress', 'done'];

    protected $fillable = ['created_by', 'title', 'date', 'start_time', 'budget_total', 'transport', 'status', 'notes'];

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

    /** Ids of the people who can see this plan: its creator and the creator's current partner. */
    public function memberIds(): array
    {
        $creator = $this->creator;
        $partner = $creator?->couple()?->partnerOf($creator);

        return array_values(array_filter([$creator?->id, $partner?->id]));
    }

    public function canBeAccessedBy(User $user): bool
    {
        return in_array($user->id, $this->memberIds(), true);
    }

    /** Plans made by the user or their current partner. */
    public function scopeVisibleTo(Builder $query, User $user): void
    {
        $partner = $user->couple()?->partnerOf($user);
        $query->whereIn('created_by', array_filter([$user->id, $partner?->id]));
    }
}
