<?php

namespace Database\Factories;

use App\Support\ManifestBlueprint;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<\App\Models\User>
 */
class UserFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'email_verified_at' => now(),
            'password' => 'password', // hashed automatically by the model cast
            'locale' => 'en',
            'theme' => 'dark',
            'avatar_color' => '#8657FF',
            'is_admin' => false,
            'remember_token' => Str::random(10),
        ];
    }

    public function unverified(): static
    {
        return $this->state(fn (array $attributes) => [
            'email_verified_at' => null,
        ]);
    }

    public function persian(): static
    {
        return $this->state(fn (array $attributes) => [
            'locale' => 'fa',
        ]);
    }
}
