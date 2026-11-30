<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Circles: a user keeps at most one partner (a "couple" row) but can be in any number of groups
 * ("circles", `kind = group`) at once. Each plan says who it's for: just its creator, the creator
 * and their partner, or one circle.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('couple_members', function (Blueprint $table) {
            // Many circles per user now; "one partner" is enforced in CoupleService.
            $table->dropUnique(['user_id']);
            $table->unique(['couple_id', 'user_id']);
            $table->index('user_id');
        });

        Schema::table('couples', function (Blueprint $table) {
            $table->string('emoji', 16)->nullable();   // a circle's icon
        });

        Schema::table('date_plans', function (Blueprint $table) {
            $table->string('party_type', 10)->default('couple');   // solo | couple | group
            // The circle a group plan is for. A deleted circle leaves the plan to its creator.
            $table->foreignId('group_id')->nullable()->constrained('couples')->nullOnDelete();
        });

        // Plans made while their creator was in a group are that group's plans; one-person plans are solo.
        DB::statement(<<<'SQL'
            UPDATE date_plans SET party_type = 'group', group_id = cm.couple_id
            FROM couple_members cm JOIN couples c ON c.id = cm.couple_id AND c.kind = 'group'
            WHERE cm.user_id = date_plans.created_by
            SQL);
        DB::table('date_plans')->where('party_type', 'couple')->where('party_size', 1)->update(['party_type' => 'solo']);
    }

    public function down(): void
    {
        Schema::table('date_plans', function (Blueprint $table) {
            $table->dropConstrainedForeignId('group_id');
            $table->dropColumn('party_type');
        });
        Schema::table('couples', fn (Blueprint $table) => $table->dropColumn('emoji'));
        Schema::table('couple_members', function (Blueprint $table) {
            $table->dropIndex(['user_id']);
            $table->dropUnique(['couple_id', 'user_id']);
            $table->unique('user_id');
        });
    }
};
