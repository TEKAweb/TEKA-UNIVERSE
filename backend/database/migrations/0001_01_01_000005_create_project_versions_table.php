<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_versions', function (Blueprint $table) {
            $table->id();
            $table->ulid('project_id');
            $table->integer('version');
            $table->longText('manifest');
            $table->string('message')->nullable();
            $table->ulid('created_by')->nullable();
            $table->timestamp('created_at')->nullable();

            $table->unique(['project_id', 'version']);
            $table->foreign('project_id')->references('id')->on('projects')->cascadeOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_versions');
    }
};
