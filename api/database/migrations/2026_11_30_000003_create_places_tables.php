<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement('CREATE EXTENSION IF NOT EXISTS postgis');

        Schema::create('places', function (Blueprint $table) {
            $table->id();
            // OpenStreetMap identity: n = node, w = way, r = relation.
            $table->char('osm_type', 1);
            $table->bigInteger('osm_id');
            $table->string('name');
            $table->string('category', 32)->index();
            $table->string('cuisine')->nullable();
            $table->string('brand')->nullable();
            $table->geography('location', subtype: 'point', srid: 4326);
            $table->string('address')->nullable();
            $table->string('city')->nullable()->index();
            $table->string('opening_hours')->nullable();
            // Parsed hours: {"mo": [[600, 1320]], ...} minutes after midnight; null = unknown.
            $table->json('hours')->nullable();
            $table->string('setting', 10);   // indoor | outdoor | both
            $table->string('phone')->nullable();
            $table->string('website')->nullable();
            $table->jsonb('tags');
            $table->unsignedInteger('price_min')->nullable();
            $table->unsignedInteger('price_max')->nullable();
            $table->string('price_per', 10)->nullable();     // person | entry | group
            $table->string('price_source', 12)->nullable();  // reports | osm | brand | category
            $table->timestamp('seen_at')->nullable();
            $table->timestamps();

            $table->unique(['osm_type', 'osm_id']);
            $table->spatialIndex('location');
        });

        Schema::create('place_price_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('place_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('amount_per_person');
            $table->timestamps();
            $table->unique(['place_id', 'user_id']);
        });

        Schema::create('favorites', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('place_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->useCurrent();
            $table->primary(['user_id', 'place_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('favorites');
        Schema::dropIfExists('place_price_reports');
        Schema::dropIfExists('places');
    }
};
