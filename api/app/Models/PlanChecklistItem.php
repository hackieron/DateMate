<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PlanChecklistItem extends Model
{
    protected $fillable = ['plan_id', 'label', 'position'];

    protected function casts(): array
    {
        return ['done_at' => 'datetime'];
    }
}
