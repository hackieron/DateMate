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

    public const PARTY_TYPES = ['solo', 'couple', 'group'];

    public const STATUSES = ['planned', 'in_progress', 'done'];

    protected $fillable = ['created_by', 'title', 'date', 'start_time', 'budget_total', 'party_size', 'party_type', 'group_id', 'transport', 'status', 'notes'];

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

    /** The circle a group plan is for. */
    public function group(): BelongsTo
    {
        return $this->belongsTo(Couple::class, 'group_id');
    }

    /**
     * Ids of the people who can see and edit this plan: its creator, plus their current partner (a
     * couple plan) or the circle's current members (a group plan). Solo plans are the creator's only.
     */
    public function memberIds(): array
    {
        $ids = match ($this->party_type) {
            'solo' => [$this->created_by],
            'group' => [$this->created_by, ...($this->group?->members()->pluck('users.id')->all() ?? [])],
            default => $this->creator?->coupleIds() ?? [$this->created_by],
        };

        return array_values(array_unique($ids));
    }

    public function canBeAccessedBy(User $user): bool
    {
        return in_array($user->id, $this->memberIds(), true);
    }

    /** Plans the user made, their partner's couple plans, and plans for any circle they're in. */
    public function scopeVisibleTo(Builder $query, User $user): void
    {
        $partner = $user->partner();
        $circles = $user->circles()->pluck('couples.id')->all();

        $query->where(function (Builder $q) use ($user, $partner, $circles) {
            $q->where('created_by', $user->id);
            if ($partner) {
                $q->orWhere(fn (Builder $c) => $c->where('party_type', 'couple')->where('created_by', $partner->id));
            }
            if ($circles) {
                $q->orWhere(fn (Builder $g) => $g->where('party_type', 'group')->whereIn('group_id', $circles));
            }
        });
    }

    /** Who it's for, for responses: {type, group: {id, name, emoji} | null}. */
    public function audience(): array
    {
        return [
            'type' => $this->party_type ?? 'couple',
            'group' => $this->party_type === 'group' && $this->group
                ? ['id' => $this->group->id, 'name' => $this->group->name, 'emoji' => $this->group->emoji]
                : null,
        ];
    }

    /** How many people a plan for this audience is for, unless set by hand. */
    public static function defaultSize(string $type, ?Couple $group): int
    {
        return match ($type) {
            'solo' => 1,
            'group' => max(2, $group?->memberCount() ?? 2),
            default => 2,
        };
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
