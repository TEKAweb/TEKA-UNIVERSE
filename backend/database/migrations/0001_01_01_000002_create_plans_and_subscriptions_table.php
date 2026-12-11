<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('plans', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('code')->unique();
            $table->string('name');
            $table->text('description')->nullable();
            // NULL means "pricing pending payment integration" — never a fabricated number.
            $table->decimal('price_monthly', 10, 2)->nullable();
            $table->enum('pricing_status', ['pending_integration', 'active'])->default('pending_integration');
            $table->integer('credits_monthly');
            $table->integer('max_projects');
            $table->json('features');
            $table->integer('sort')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('subscriptions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('user_id');
            $table->ulid('plan_id');
            $table->enum('status', ['active', 'pending_payment', 'canceled', 'past_due'])->default('active');
            $table->date('current_period_start')->nullable();
            $table->date('current_period_end')->nullable();
            // Stays NULL until a payment provider is integrated.
            $table->string('provider')->nullable();
            $table->string('provider_ref')->nullable();
            $table->timestamps();

            $table->index('user_id');
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('plan_id')->references('id')->on('plans')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('subscriptions');
        Schema::dropIfExists('plans');
    }
};
