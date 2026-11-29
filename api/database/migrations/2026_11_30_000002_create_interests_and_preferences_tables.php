<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('interests', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('category');
            $table->string('emoji', 16);
            $table->unsignedSmallInteger('sort')->default(0);
        });

        Schema::create('user_interests', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('interest_id')->constrained()->cascadeOnDelete();
            // 1 = like, 2 = love, 3 = favorite. Used to weight recommendations.
            $table->unsignedTinyInteger('weight')->default(1);
            $table->primary(['user_id', 'interest_id']);
        });

        Schema::create('user_preferences', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            // Typical spend for one date, for two people, in PHP.
            $table->unsignedInteger('budget_per_date');
            // 1 = chill ... 5 = adventurous
            $table->unsignedTinyInteger('vibe');
            $table->string('setting', 10);      // indoor | outdoor | any
            $table->string('transport', 10);    // car | commute | walk
            $table->unsignedSmallInteger('max_travel_km');
            $table->json('diet');               // e.g. ["vegetarian","no_pork"]
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_preferences');
        Schema::dropIfExists('user_interests');
        Schema::dropIfExists('interests');
    }
};
