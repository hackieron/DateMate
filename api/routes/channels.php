<?php

use App\Models\DatePlan;
use Illuminate\Support\Facades\Broadcast;

// Each user's own feed of plan changes.
Broadcast::channel('user.{id}', fn ($user, $id) => (int) $user->id === (int) $id);

// Who's looking at a plan right now ("Ben is here").
Broadcast::channel('plan.{id}', function ($user, $id) {
    $plan = DatePlan::find($id);

    return $plan && $plan->canBeAccessedBy($user) ? ['id' => $user->id, 'name' => $user->name] : false;
});
