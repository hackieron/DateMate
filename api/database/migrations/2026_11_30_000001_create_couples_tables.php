<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('couples', function (Blueprint $table) {
            $table->id();
            $table->string('name')->nullable();
            $table->date('anniversary')->nullable();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            // Set when the partners unlink. Members are removed; the row stays for history.
            $table->timestamp('ended_at')->nullable();
            $table->timestamps();
        });

        Schema::create('couple_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('couple_id')->constrained()->cascadeOnDelete();
            // A user belongs to at most one active couple.
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->timestamp('joined_at');
        });

        Schema::create('couple_invites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('couple_id')->constrained()->cascadeOnDelete();
            $table->foreignId('inviter_id')->constrained('users')->cascadeOnDelete();
            $table->char('code', 6)->index();
            $table->string('token', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('accepted_at')->nullable();
            $table->foreignId('accepted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('couple_invites');
        Schema::dropIfExists('couple_members');
        Schema::dropIfExists('couples');
    }
};
