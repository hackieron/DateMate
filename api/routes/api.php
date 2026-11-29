<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CoupleController;
use App\Http\Controllers\Api\PlaceController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\EmailVerificationController;
use App\Http\Controllers\Api\SocialAuthController;
use Illuminate\Support\Facades\Route;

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
    Route::get('interests', [ProfileController::class, 'interests']);
    Route::get('me/profile', [ProfileController::class, 'show']);
    Route::put('me/interests', [ProfileController::class, 'updateInterests']);
    Route::put('me/preferences', [ProfileController::class, 'updatePreferences']);

    Route::get('couple', [CoupleController::class, 'show']);
    Route::patch('couple', [CoupleController::class, 'update']);
    Route::delete('couple', [CoupleController::class, 'leave']);
    Route::post('couple/invites', [CoupleController::class, 'invite'])->middleware('throttle:10,1');
    Route::get('places', [PlaceController::class, 'index']);
    Route::get('places/map', [PlaceController::class, 'map']);
    Route::get('places/categories', [PlaceController::class, 'categories']);
    Route::get('places/{id}', [PlaceController::class, 'show'])->whereNumber('id');
    Route::put('places/{id}/favorite', [PlaceController::class, 'favorite'])->whereNumber('id');
    Route::delete('places/{id}/favorite', [PlaceController::class, 'unfavorite'])->whereNumber('id');
    Route::put('places/{id}/price-report', [PlaceController::class, 'reportPrice'])->whereNumber('id')->middleware('throttle:20,1');
    Route::get('favorites', [PlaceController::class, 'favorites']);

    Route::middleware('throttle:invites')->group(function () {
        Route::get('invites/{tokenOrCode}', [CoupleController::class, 'preview']);
        Route::post('invites/accept', [CoupleController::class, 'accept']);
    });
});
