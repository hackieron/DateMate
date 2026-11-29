<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Uploaded by users; shown only to the uploader and their current partner.
        Schema::create('place_photos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('place_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('file', 64);
            $table->timestamps();
            $table->index(['place_id', 'user_id']);
        });

        // Openly licensed Wikimedia photos (places:photos). Separate so a re-import can't overwrite them.
        Schema::create('place_open_photos', function (Blueprint $table) {
            $table->foreignId('place_id')->primary()->constrained()->cascadeOnDelete();
            $table->string('url', 1000);
            $table->string('author', 200)->nullable();
            $table->string('license', 60);
            $table->string('source_url', 1000);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('place_open_photos');
        Schema::dropIfExists('place_photos');
    }
};
