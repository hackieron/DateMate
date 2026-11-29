<?php

namespace App\Ai\Planning;

/** A proposed plan from either planner, before it's written to the database. */
final class PlanDraft
{
    /**
     * @param  list<array{place_id: int, duration_min: int|null, reason: string}>  $stops
     * @param  list<string>  $checklist
     */
    public function __construct(
        public readonly ?string $title,
        public readonly string $summary,
        public readonly array $stops,
        public readonly array $checklist,
    ) {}
}
