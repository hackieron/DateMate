<?php

namespace App\Services\Plans;

use App\Models\Couple;
use App\Models\DatePlan;
use App\Models\User;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Who a plan is for: just its creator (solo), the creator and their partner (couple), or one of
 * the creator's circles (group). Picked per plan, so circles never stop anyone planning alone.
 */
class PlanAudience
{
    public static function rules(): array
    {
        return [
            'party_type' => ['sometimes', Rule::in(DatePlan::PARTY_TYPES)],
            'group_id' => ['sometimes', 'nullable', 'integer'],
        ];
    }

    /** The default for a new plan: the user's usual choice, falling back sensibly. */
    public function defaults(User $user): array
    {
        $type = $user->mode();
        $group = $type === 'group' ? $user->circles()->first() : null;
        if ($type === 'group' && ! $group) {
            $type = $user->partner() ? 'couple' : 'solo';
        }

        return ['party_type' => $type, 'group_id' => $group?->id];
    }

    /**
     * Attributes for a plan from request data (`party_type`, `group_id`, `party_size`). A new
     * audience resets the people count unless one was sent. Only the plan's creator can change it.
     *
     * @return array<string, mixed>
     */
    public function resolve(User $user, array $data, ?DatePlan $plan = null): array
    {
        if (! array_key_exists('party_type', $data) && ! array_key_exists('group_id', $data)) {
            return $plan ? [] : [...$this->defaults($user), 'party_size' => $data['party_size'] ?? null];
        }

        $type = $data['party_type'] ?? ($plan?->party_type ?? 'couple');
        $group = null;
        if ($type === 'group') {
            $groupId = $data['group_id'] ?? $plan?->group_id;
            $group = $groupId ? $user->circles()->whereKey($groupId)->first() : null;
            if (! $group) {
                throw ValidationException::withMessages(['group_id' => 'Pick one of your circles.']);
            }
        }

        if ($plan && $plan->created_by !== $user->id
            && ($type !== $plan->party_type || ($group?->id) !== $plan->group_id)) {
            throw ValidationException::withMessages(['party_type' => 'Only the person who made this plan can change who it’s for.']);
        }

        $changed = ! $plan || $type !== $plan->party_type || ($group?->id) !== $plan->group_id;

        return [
            'party_type' => $type,
            'group_id' => $group?->id,
            ...($changed && ! isset($data['party_size']) ? ['party_size' => DatePlan::defaultSize($type, $group)] : []),
        ];
    }

    /** Fills in the default people count for a new plan. */
    public function sizeFor(array $attrs): int
    {
        $group = $attrs['group_id'] ? Couple::find($attrs['group_id']) : null;

        return DatePlan::defaultSize($attrs['party_type'], $group);
    }
}
