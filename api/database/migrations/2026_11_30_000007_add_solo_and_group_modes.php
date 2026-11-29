<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * DateMate plans for one person (solo), two (couple) or a group of up to Couple::GROUP_MAX.
 * The "couples" tables hold both couples and groups; `kind` tells them apart.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('couples', function (Blueprint $table) {
            $table->string('kind', 10)->default('couple');   // couple | group
        });

        Schema::table('user_preferences', function (Blueprint $table) {
            // Who the user plans for while not linked with anyone: solo | couple | group.
            $table->string('party', 10)->default('couple');
        });

        Schema::table('date_plans', function (Blueprint $table) {
            // How many people go. Budgets, cost estimates and price reports divide by this.
            $table->unsignedTinyInteger('party_size')->default(2);
        });
    }

    public function down(): void
    {
        Schema::table('date_plans', fn (Blueprint $table) => $table->dropColumn('party_size'));
        Schema::table('user_preferences', fn (Blueprint $table) => $table->dropColumn('party'));
        Schema::table('couples', fn (Blueprint $table) => $table->dropColumn('kind'));
    }
};
