<?php

namespace App\Services\Plans;

use App\Models\DatePlan;
use App\Models\PlanStop;
use App\Services\Places\OpeningHours;
use Illuminate\Support\Carbon;

/**
 * Plain-rules checks on a plan (no AI, so it's free and instant). Each issue may carry a
 * one-tap fix the app can apply, e.g. {"action": "set_start", "stop_id": 5, "start_time": "19:15"}.
 *
 * @phpstan-type Issue array{type: string, severity: 'warning'|'info', stop_id: int|null, message: string, fix: array|null}
 */
class PlanValidator
{
    private const MEAL_WINDOWS = [['lunch', 690, 810], ['dinner', 1080, 1230]]; // 11:30–13:30, 18:00–20:30

    public function __construct(private readonly PlanService $plans) {}

    /** @return list<Issue> */
    public function check(DatePlan $plan): array
    {
        $stops = $plan->stops()->with('place')->get();
        $issues = [];

        $prevEnd = null;
        foreach ($stops as $i => $stop) {
            $start = $stop->startMinutes();

            if ($prevEnd !== null) {
                $earliest = $prevEnd + (int) $stop->travel_min;
                if ($start < $earliest) {
                    $fixed = $this->plans->time((int) ceil($earliest / 5) * 5);
                    $issues[] = $this->issue('tight', 'warning', $stop, $stop->travel_min
                        ? "Not enough time to get to {$stop->name()} (about {$stop->travel_min} min away). Start at ".$this->pretty($fixed).'?'
                        : "{$stop->name()} starts before the previous stop ends.",
                        ['action' => 'set_start', 'stop_id' => $stop->id, 'start_time' => $fixed]);
                } elseif ($start - $earliest > 90) {
                    $issues[] = $this->issue('gap', 'info', $stop,
                        'There\'s a '.$this->duration($start - $earliest)." free gap before {$stop->name()}.",
                        ['action' => 'auto_schedule']);
                }
            }

            if ($stop->place && ($hours = $stop->place->hours)) {
                $at = Carbon::parse($plan->date->toDateString().' '.$stop->start_time, config('places.timezone'));
                if (OpeningHours::isOpenAt($hours, $at) === false) {
                    $issues[] = $this->issue('closed', 'warning', $stop,
                        "{$stop->name()} is usually closed at ".$this->pretty($stop->start_time).' that day.', null);
                } elseif (OpeningHours::isOpenAt($hours, $at->copy()->addMinutes($stop->duration_min - 1)) === false) {
                    $issues[] = $this->issue('closes_early', 'warning', $stop,
                        "{$stop->name()} closes before you'd leave. Consider a shorter visit or an earlier start.", null);
                }
            }

            $prevEnd = $stop->endMinutes();
        }

        if ($plan->budget_total !== null) {
            $total = $this->estimatedTotal($stops, $plan->partySize());
            if ($total > $plan->budget_total) {
                $over = $total - $plan->budget_total;
                $issues[] = [
                    'type' => 'over_budget', 'severity' => 'warning', 'stop_id' => null,
                    'message' => '₱'.number_format($total).' estimated '.$plan->partyLabel().' is ₱'.number_format($over).' over your ₱'.number_format($plan->budget_total).' budget.',
                    'fix' => null,
                ];
            }
        }

        if ($missing = $this->missedMeal($stops)) {
            $issues[] = [
                'type' => 'no_meal', 'severity' => 'info', 'stop_id' => null,
                'message' => "Your plan runs through $missing but has no food stop.",
                'fix' => ['action' => 'add_food'],
            ];
        }

        return $issues;
    }

    /** Estimated spend for everyone going (stop costs are per person), PHP. */
    public function estimatedTotal($stops, int $people = 2): int
    {
        return (int) $stops->sum(fn (PlanStop $s) => ($s->est_cost ?? 0) * $people);
    }

    /** "lunch" / "dinner" when the plan covers most of that window without a meal stop. */
    private function missedMeal($stops): ?string
    {
        if ($stops->isEmpty() || $stops->contains(fn (PlanStop $s) => in_array($s->place?->category, config('places.meal_categories'), true))) {
            return null;
        }
        $from = $stops->min(fn (PlanStop $s) => $s->startMinutes());
        $to = $stops->max(fn (PlanStop $s) => $s->endMinutes());

        foreach (self::MEAL_WINDOWS as [$meal, $start, $end]) {
            if (min($to, $end) - max($from, $start) >= 60) {
                return $meal;
            }
        }

        return null;
    }

    private function issue(string $type, string $severity, PlanStop $stop, string $message, ?array $fix): array
    {
        return ['type' => $type, 'severity' => $severity, 'stop_id' => $stop->id, 'message' => $message, 'fix' => $fix];
    }

    private function pretty(string $time): string
    {
        return Carbon::createFromFormat('H:i', substr($time, 0, 5))->format('g:i A');
    }

    private function duration(int $minutes): string
    {
        return $minutes >= 60 ? intdiv($minutes, 60).'h'.($minutes % 60 ? ' '.($minutes % 60).'m' : '') : "$minutes min";
    }
}
