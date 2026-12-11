<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('credit_wallets', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('user_id')->unique();
            $table->integer('balance')->default(0);
            $table->integer('monthly_allowance')->default(0);
            $table->date('allowance_reset_at')->nullable();
            $table->timestamps();

            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });

        Schema::create('credit_transactions', function (Blueprint $table) {
            $table->id();
            $table->ulid('wallet_id');
            $table->integer('amount'); // signed: negative = charge, positive = grant/refund
            $table->integer('balance_after');
            $table->string('reason', 64);
            $table->string('reference_type')->nullable();
            $table->string('reference_id')->nullable()->index();
            $table->json('meta')->nullable();
            $table->timestamp('created_at')->nullable();

            $table->foreign('wallet_id')->references('id')->on('credit_wallets')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('credit_transactions');
        Schema::dropIfExists('credit_wallets');
    }
};
