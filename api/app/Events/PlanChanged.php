<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/**
 * Tells everyone in the couple or group that a plan changed so they refetch it.
 * Sent immediately (no queue worker needed). Payload is tiny on purpose: the app refetches.
 */
class PlanChanged implements ShouldBroadcastNow
{
    /**
     * @param  list<int>  $memberIds
     */
    public function __construct(
        public readonly int $planId,
        public readonly array $memberIds,
        public readonly int $byUserId,
        public readonly string $change,   // updated | deleted
    ) {}

    public function broadcastOn(): array
    {
        return array_map(fn (int $id) => new PrivateChannel("user.$id"), $this->memberIds);
    }

    public function broadcastAs(): string
    {
        return 'plan.changed';
    }

    public function broadcastWith(): array
    {
        return ['plan_id' => $this->planId, 'by' => $this->byUserId, 'change' => $this->change];
    }
}
