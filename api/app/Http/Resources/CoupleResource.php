<?php

namespace App\Http\Resources;

use App\Models\CoupleInvite;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;

/** A couple or a circle (`kind`). @mixin \App\Models\Couple */
class CoupleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $this->loadMissing('members.interests');
        // Owner first, then in the order people joined.
        $members = $this->members->sortBy(fn (User $m) => [$m->id !== $this->created_by, (string) $m->pivot->joined_at, $m->id])->values();
        $linked = $members->count() >= 2;
        $full = $members->count() >= $this->maxMembers();

        // Interests at least two people picked (for a couple, the ones both picked), picked by the
        // most people first, then by combined weight.
        $shared = [];
        if ($linked) {
            $shared = $members->flatMap(fn (User $m) => $m->interests)
                ->groupBy('id')
                ->filter(fn ($picks) => $picks->count() >= 2)
                ->sortBy([
                    fn ($a, $b) => $b->count() <=> $a->count(),
                    fn ($a, $b) => $b->sum('pivot.weight') <=> $a->sum('pivot.weight'),
                ])
                ->map(fn ($picks) => [
                    'slug' => $picks[0]->slug,
                    'name' => $picks[0]->name,
                    'emoji' => $picks[0]->emoji,
                    'count' => $picks->count(),
                ])
                ->values();
        }

        /** @var CoupleInvite|null $invite */
        $invite = $full ? null : $this->invites()->open()->latest('id')->first();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'emoji' => $this->emoji,
            'anniversary' => $this->anniversary?->toDateString(),
            'kind' => $this->kind,
            'max_members' => $this->maxMembers(),
            // Who runs a circle (can remove people). Passed on when they leave.
            'owner_id' => $this->created_by,
            'is_owner' => $this->created_by === $request->user()?->id,
            // At least two people in it.
            'linked' => $linked,
            // No room for anyone else (a couple once both partners are in).
            'complete' => $full,
            'members' => $members->map(fn (User $m) => [
                'id' => $m->id,
                'name' => $m->name,
                'avatar_url' => $m->avatar_url,
                'is_me' => $m->id === $request->user()?->id,
                'joined_at' => $m->pivot->joined_at ? Carbon::parse($m->pivot->joined_at)->toIso8601String() : null,
                'interests' => $m->interests->map(fn ($i) => [
                    'slug' => $i->slug,
                    'name' => $i->name,
                    'emoji' => $i->emoji,
                    'weight' => $i->pivot->weight,
                ])->values(),
            ])->values(),
            'shared_interests' => $shared,
            'invite' => $invite ? new InviteResource($invite) : null,
        ];
    }
}
