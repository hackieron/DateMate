<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlanStop extends Model
{
    protected $fillable = [
        'plan_id', 'place_id', 'custom_name', 'position', 'start_time', 'duration_min',
        'est_cost', 'notes', 'ai_reason',
    ];

    protected function casts(): array
    {
        return ['completed_at' => 'datetime'];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(DatePlan::class, 'plan_id');
    }

    public function place(): BelongsTo
    {
        return $this->belongsTo(Place::class);
    }

    /** Minutes after midnight. */
    public function startMinutes(): int
    {
        [$h, $m] = explode(':', $this->start_time);

        return (int) $h * 60 + (int) $m;
    }

    public function endMinutes(): int
    {
        return $this->startMinutes() + $this->duration_min;
    }

    public function name(): string
    {
        return $this->place?->name ?? $this->custom_name ?? 'Stop';
    }
}
