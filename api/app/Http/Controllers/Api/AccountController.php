<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Services\Auth\Avatars;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/** The signed-in user's own account: name, password and profile picture. */
class AccountController extends Controller
{
    public function update(Request $request): UserResource
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:100']]);
        $request->user()->update($data);

        return new UserResource($request->user());
    }

    /** Changing (or, for social-only accounts, first setting) a password signs out other devices. */
    public function password(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'current_password' => [$user->password ? 'required' : 'nullable', 'string'],
            'password' => ['required', 'confirmed', Password::min(8)],
        ]);

        if ($user->password && ! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages(['current_password' => 'That is not your current password.']);
        }

        $user->update(['password' => $data['password']]);
        $user->tokens()->whereKeyNot($user->currentAccessToken()->getKey())->delete();

        return response()->json(['user' => new UserResource($user)]);
    }

    public function storeAvatar(Request $request, Avatars $avatars): UserResource
    {
        // Base64 in JSON works the same from the web and Android pickers. ~8 MB of image.
        $data = $request->validate(['image' => ['required', 'string', 'max:11000000']]);
        $avatars->replace($request->user(), $data['image']);

        return new UserResource($request->user());
    }

    public function destroyAvatar(Request $request, Avatars $avatars): UserResource
    {
        $avatars->remove($request->user());

        return new UserResource($request->user());
    }

    /** Public so image views can load it without a token; file names are long and random. */
    public function showAvatar(string $file, Avatars $avatars): Response
    {
        return $avatars->response($file);
    }
}
