<?php

namespace App\Http\Resources;

use App\Models\CoupleInvite;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Couple */
class CoupleResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $this->loadMissing('members.interests');
        $members = $this->members;
        $complete = $members->count() >= 2;

        // Interests both partners picked, strongest combined weight first.
        $shared = [];
        if ($complete) {
            [$a, $b] = [$members[0]->interests->keyBy('id'), $members[1]->interests->keyBy('id')];
            $shared = $a->intersectByKeys($b)
                ->sortByDesc(fn ($i) => $i->pivot->weight + $b[$i->id]->pivot->weight)
                ->map(fn ($i) => ['slug' => $i->slug, 'name' => $i->name, 'emoji' => $i->emoji])
                ->values();
        }

        /** @var CoupleInvite|null $invite */
        $invite = $complete ? null : $this->invites()->open()->latest('id')->first();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'anniversary' => $this->anniversary?->toDateString(),
            'complete' => $complete,
            'members' => $members->map(fn (User $m) => [
                'id' => $m->id,
                'name' => $m->name,
                'avatar_url' => $m->avatar_url,
                'is_me' => $m->id === $request->user()?->id,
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
