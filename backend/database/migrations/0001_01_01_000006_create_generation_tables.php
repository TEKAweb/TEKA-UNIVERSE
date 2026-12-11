<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('generation_runs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('user_id');
            $table->ulid('project_id')->nullable();
            $table->string('mode', 40);
            $table->text('prompt');
            $table->string('style_direction')->nullable();
            $table->enum('language', ['en', 'fa'])->default('en');
            $table->enum('status', ['queued', 'running', 'succeeded', 'failed', 'canceled'])->default('queued');
            $table->string('driver')->nullable();
            $table->json('stages')->nullable();
            $table->longText('result_manifest')->nullable();
            $table->json('result_pages')->nullable();
            $table->integer('tokens_in')->default(0);
            $table->integer('tokens_out')->default(0);
            $table->integer('credits_spent')->default(0);
            $table->text('error')->nullable();
            $table->string('preview_token')->nullable()->unique();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('project_id')->references('id')->on('projects')->nullOnDelete();
        });

        Schema::create('generation_events', function (Blueprint $table) {
            $table->id();
            $table->ulid('run_id');
            $table->string('stage', 40);
            $table->string('message');
            $table->enum('level', ['info', 'warning', 'error'])->default('info');
            $table->json('payload')->nullable();
            $table->timestamp('created_at')->nullable();

            $table->index(['run_id', 'id']);
            $table->foreign('run_id')->references('id')->on('generation_runs')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('generation_events');
        Schema::dropIfExists('generation_runs');
    }
};
