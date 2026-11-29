<?php

namespace App\Services\Plans;

use App\Events\PlanChanged;
use App\Models\DatePlan;
use App\Models\User;
use Throwable;

class PlanBroadcaster
{
    /**
     * Live updates are a nice-to-have: if the WebSocket server (Reverb) is down, the edit
     * still succeeds and the others' apps pick it up on their next refresh.
     */
    public function changed(DatePlan $plan, User $by, string $change = 'updated', ?array $memberIds = null): void
    {
        try {
            event(new PlanChanged($plan->id, $memberIds ?? $plan->memberIds(), $by->id, $change));
        } catch (Throwable $e) {
            report($e);
        }
    }
}
