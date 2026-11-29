<?php

namespace App\Ai;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Daily AI limits per couple (both partners share one allowance) and the usage log. */
class AiUsage
{
    public function remaining(User $user, string $kind): int
    {
        $limit = (int) config("ai.daily_limits.$kind", 0);
        $used = DB::table('ai_requests')
            ->whereIn('user_id', $this->coupleIds($user))
            ->where('kind', $kind)
            ->where('provider', '<>', 'rules')   // the free rule-based planner isn't limited
            ->where('created_at', '>=', Carbon::now(config('places.timezone'))->startOfDay()->utc())
            ->count();

        return max(0, $limit - $used);
    }

    public function log(User $user, string $kind, ?LlmResponse $response, int $ms, array $errors): void
    {
        DB::table('ai_requests')->insert([
            'user_id' => $user->id,
            'kind' => $kind,
            'provider' => $response?->provider ?? 'rules',
            'model' => $response?->model,
            'success' => $response !== null,
            'tokens_in' => $response?->tokensIn,
            'tokens_out' => $response?->tokensOut,
            'duration_ms' => $ms,
            'error' => $errors ? mb_substr(implode(' | ', $errors), 0, 300) : null,
            'created_at' => now(),
        ]);
    }

    private function coupleIds(User $user): array
    {
        $partner = $user->couple()?->partnerOf($user);

        return array_values(array_filter([$user->id, $partner?->id]));
    }
}
