<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('user_id');
            $table->string('name');
            $table->string('slug');
            $table->text('description')->nullable();
            $table->enum('category', ['website', 'landing', 'portfolio', 'shop', 'dashboard', 'blog', 'other'])->default('website');
            $table->enum('status', ['draft', 'published', 'archived'])->default('draft');
            $table->json('tech_stack');
            $table->longText('manifest');
            $table->string('preview_token')->nullable()->unique();
            $table->timestamp('last_opened_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['user_id', 'slug']);
            $table->index(['user_id', 'status']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('projects');
    }
};
