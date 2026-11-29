<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A plan belongs to whoever made it; their current partner can see and edit it too.
        Schema::create('date_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('title', 100);
            $table->date('date');
            $table->time('start_time');
            // Total for the two of them, in PHP.
            $table->unsignedInteger('budget_total')->nullable();
            $table->string('transport', 10);   // car | commute | walk
            $table->string('status', 12)->default('planned');  // planned | in_progress | done
            $table->text('notes')->nullable();
            $table->text('ai_summary')->nullable();
            $table->timestamps();
            $table->index(['created_by', 'date']);
        });

        Schema::create('plan_stops', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('date_plans')->cascadeOnDelete();
            $table->foreignId('place_id')->nullable()->constrained()->nullOnDelete();
            // For stops that aren't on the map ("Pick up flowers").
            $table->string('custom_name', 100)->nullable();
            $table->unsignedSmallInteger('position');
            $table->time('start_time');
            $table->unsignedSmallInteger('duration_min');
            // Per person estimate, PHP.
            $table->unsignedInteger('est_cost')->nullable();
            // Travel from the previous stop, filled by the routing service.
            $table->unsignedSmallInteger('travel_min')->nullable();
            $table->unsignedInteger('travel_m')->nullable();
            $table->string('notes', 500)->nullable();
            $table->text('ai_reason')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->nullOnDelete();
            // What they actually spent here, for two, PHP.
            $table->unsignedInteger('spent_total')->nullable();
            $table->timestamps();
            $table->index(['plan_id', 'position']);
        });

        Schema::create('plan_checklist_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('date_plans')->cascadeOnDelete();
            $table->string('label', 200);
            $table->unsignedSmallInteger('position');
            $table->timestamp('done_at')->nullable();
            $table->foreignId('done_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('plan_checklist_items');
        Schema::dropIfExists('plan_stops');
        Schema::dropIfExists('date_plans');
    }
};
