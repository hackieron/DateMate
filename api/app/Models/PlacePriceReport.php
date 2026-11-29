<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PlacePriceReport extends Model
{
    protected $fillable = ['place_id', 'user_id', 'amount_per_person'];
}
