<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Interest;
use App\Models\User;
use App\Models\UserPreference;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ProfileController extends Controller
{
    /** All interests, grouped by category, in display order. */
    public function interests(): JsonResponse
    {
        $groups = Interest::orderBy('sort')->get(['id', 'slug', 'name', 'category', 'emoji'])
            ->groupBy('category')
            ->map(fn ($items, $category) => ['category' => $category, 'interests' => $items->values()])
            ->values();

        return response()->json(['categories' => $groups]);
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->profile($request->user()));
    }

    public function updateInterests(Request $request): JsonResponse
    {
        $data = $request->validate([
            'interests' => ['required', 'array', 'min:'.User::MIN_INTERESTS, 'max:25'],
            'interests.*.id' => ['required', 'integer', 'distinct', 'exists:interests,id'],
            'interests.*.weight' => ['required', 'integer', 'between:1,3'],
        ], [
            'interests.min' => 'Pick at least '.User::MIN_INTERESTS.' things you enjoy.',
        ]);

        $request->user()->interests()->sync(
            collect($data['interests'])->mapWithKeys(fn ($i) => [$i['id'] => ['weight' => $i['weight']]])->all()
        );

        return response()->json($this->profile($request->user()));
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $data = $request->validate([
            'budget_per_date' => ['required', 'integer', 'between:100,100000'],
            'vibe' => ['required', 'integer', 'between:1,5'],
            'setting' => ['required', Rule::in(UserPreference::SETTINGS)],
            'transport' => ['required', Rule::in(UserPreference::TRANSPORT)],
            'max_travel_km' => ['required', 'integer', 'between:1,100'],
            'diet' => ['present', 'array'],
            'diet.*' => ['string', 'distinct', Rule::in(UserPreference::DIETS)],
            'party' => ['sometimes', Rule::in(UserPreference::PARTIES)],
        ]);

        // `party` is only who the user usually plans for: each plan picks its own audience.
        $user = $request->user();
        $user->preferences()->updateOrCreate([], $data);
        $user->unsetRelation('preferences');

        return response()->json($this->profile($request->user()));
    }

    private function profile(User $user): array
    {
        $user->load('interests', 'preferences');

        return [
            'user' => new UserResource($user),
            'interests' => $user->interests->map(fn ($i) => [
                'id' => $i->id,
                'slug' => $i->slug,
                'name' => $i->name,
                'emoji' => $i->emoji,
                'weight' => $i->pivot->weight,
            ])->values(),
            'preferences' => $user->preferences?->only([
                'budget_per_date', 'vibe', 'setting', 'transport', 'max_travel_km', 'diet', 'party',
            ]),
        ];
    }
}
