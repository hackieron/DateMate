<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UserPreference extends Model
{
    public const SETTINGS = ['indoor', 'outdoor', 'any'];

    public const TRANSPORT = ['car', 'commute', 'walk'];

    public const PARTIES = ['solo', 'couple', 'group'];

    public const DIETS = ['vegetarian', 'vegan', 'halal', 'no_pork', 'no_seafood', 'no_alcohol', 'no_spicy'];

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['user_id', 'budget_per_date', 'vibe', 'setting', 'transport', 'max_travel_km', 'diet', 'party'];

    protected function casts(): array
    {
        return ['diet' => 'array'];
    }
}
