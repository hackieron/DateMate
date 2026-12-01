<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CircleController;
use App\Http\Controllers\Api\CoupleController;
use App\Http\Controllers\Api\PlaceController;
use App\Http\Controllers\Api\PlacePhotoController;
use App\Http\Controllers\Api\PlanController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\EmailVerificationController;
use App\Http\Controllers\Api\SocialAuthController;
use Illuminate\Support\Facades\Route;

// Lets the app confirm a server address really is DateMate (used by the "Server" screen).
Route::get('ping', fn () => response()->json(['app' => 'datemate']));

// Profile pictures (see AccountController::showAvatar).
Route::get('avatars/{file}', [AccountController::class, 'showAvatar'])->where('file', '[A-Za-z0-9]{40}\.jpg');

// Place photos use signed links instead of a login header (see PlacePhotos::url).
Route::get('place-photos/{photo}/file', [PlacePhotoController::class, 'file'])
    ->whereNumber('photo')->middleware('signed:relative')->name('place-photos.file');

Route::prefix('auth')->group(function () {
    Route::middleware('throttle:auth')->group(function () {
        Route::post('register', [AuthController::class, 'register']);
        Route::post('login', [AuthController::class, 'login']);
        Route::post('social/{provider}', SocialAuthController::class)->whereIn('provider', ['google', 'apple']);
    });

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('logout', [AuthController::class, 'logout']);
        Route::post('email/verify', [EmailVerificationController::class, 'verify'])->middleware('throttle:auth');
        Route::post('email/resend', [EmailVerificationController::class, 'resend'])->middleware('throttle:3,1');
    });
});

// Everything below needs a signed-in user with a verified email.
Route::middleware(['auth:sanctum', 'verified.email'])->group(function () {
    Route::patch('me', [AccountController::class, 'update']);
    Route::put('me/password', [AccountController::class, 'password'])->middleware('throttle:6,1');
    Route::put('me/avatar', [AccountController::class, 'storeAvatar'])->middleware('throttle:10,1');
    Route::delete('me/avatar', [AccountController::class, 'destroyAvatar']);
    Route::get('interests', [ProfileController::class, 'interests']);
    Route::get('me/profile', [ProfileController::class, 'show']);
    Route::put('me/interests', [ProfileController::class, 'updateInterests']);
    Route::put('me/preferences', [ProfileController::class, 'updatePreferences']);

    Route::get('couple', [CoupleController::class, 'show']);
    Route::patch('couple', [CoupleController::class, 'update']);
    Route::delete('couple', [CoupleController::class, 'leave']);
    Route::put('me/mode', [CoupleController::class, 'mode']);
    Route::post('couple/invites', [CoupleController::class, 'invite'])->middleware('throttle:10,1');

    // Circles: named groups. A user can be in many.
    Route::get('circles', [CircleController::class, 'index']);
    Route::post('circles', [CircleController::class, 'store'])->middleware('throttle:10,1');
    Route::get('circles/{id}', [CircleController::class, 'show'])->whereNumber('id');
    Route::patch('circles/{id}', [CircleController::class, 'update'])->whereNumber('id');
    Route::post('circles/{id}/invites', [CircleController::class, 'invite'])->whereNumber('id')->middleware('throttle:10,1');
    Route::delete('circles/{id}/members/me', [CircleController::class, 'leave'])->whereNumber('id');
    Route::delete('circles/{id}/members/{userId}', [CircleController::class, 'removeMember'])->whereNumber(['id', 'userId']);

    Route::get('places', [PlaceController::class, 'index']);
    Route::get('places/map', [PlaceController::class, 'map']);
    Route::get('places/categories', [PlaceController::class, 'categories']);
    Route::get('places/{id}', [PlaceController::class, 'show'])->whereNumber('id');
    Route::put('places/{id}/favorite', [PlaceController::class, 'favorite'])->whereNumber('id');
    Route::delete('places/{id}/favorite', [PlaceController::class, 'unfavorite'])->whereNumber('id');
    Route::put('places/{id}/price-report', [PlaceController::class, 'reportPrice'])->whereNumber('id')->middleware('throttle:20,1');
    Route::post('places/{id}/photos', [PlacePhotoController::class, 'store'])->whereNumber('id')->middleware('throttle:10,1');
    Route::delete('place-photos/{id}', [PlacePhotoController::class, 'destroy'])->whereNumber('id');
    Route::get('favorites', [PlaceController::class, 'favorites']);

    Route::get('plans', [PlanController::class, 'index']);
    Route::post('plans', [PlanController::class, 'store']);
    Route::get('plans/{id}', [PlanController::class, 'show'])->whereNumber('id');
    Route::patch('plans/{id}', [PlanController::class, 'update'])->whereNumber('id');
    Route::delete('plans/{id}', [PlanController::class, 'destroy'])->whereNumber('id');
    Route::post('plans/{id}/auto-schedule', [PlanController::class, 'autoSchedule'])->whereNumber('id');
    Route::post('plans/{id}/stops', [PlanController::class, 'addStop'])->whereNumber('id');
    Route::put('plans/{id}/stops/order', [PlanController::class, 'reorder'])->whereNumber('id');
    Route::patch('stops/{id}', [PlanController::class, 'updateStop'])->whereNumber('id');
    Route::delete('stops/{id}', [PlanController::class, 'removeStop'])->whereNumber('id');
    Route::put('stops/{id}/complete', [PlanController::class, 'completeStop'])->whereNumber('id');
    Route::delete('stops/{id}/complete', [PlanController::class, 'uncompleteStop'])->whereNumber('id');
    // Its own limiter bucket: live directions mustn't use up other routes' allowance.
    Route::post('plans/{id}/directions', [PlanController::class, 'directions'])->whereNumber('id')->middleware('throttle:20,1,directions');
    Route::post('plans/{id}/checklist', [PlanController::class, 'addChecklistItem'])->whereNumber('id');
    Route::patch('checklist/{id}', [PlanController::class, 'updateChecklistItem'])->whereNumber('id');
    Route::delete('checklist/{id}', [PlanController::class, 'removeChecklistItem'])->whereNumber('id');

    Route::get('ai/usage', [AiController::class, 'usage']);
    Route::middleware('throttle:10,1')->group(function () {
        Route::post('plans/{id}/generate', [AiController::class, 'generate'])->whereNumber('id');
        Route::post('stops/{id}/tweak', [AiController::class, 'tweak'])->whereNumber('id');
    });

    Route::middleware('throttle:invites')->group(function () {
        Route::get('invites/{tokenOrCode}', [CoupleController::class, 'preview']);
        Route::post('invites/accept', [CoupleController::class, 'accept']);
    });
});
