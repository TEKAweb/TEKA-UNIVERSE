<?php

namespace Database\Seeders;

use App\Models\CreditWallet;
use App\Models\GenerationRun;
use App\Models\Plan;
use App\Models\Project;
use App\Models\Subscription;
use App\Models\User;
use App\Services\Credits\CreditLedger;
use App\Support\ManifestBlueprint;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

final class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            [
                'code' => 'free',
                'name' => 'Free',
                'description' => 'Everything you need to imagine your first universe — a few projects, monthly credits, no card required.',
                'credits_monthly' => 200,
                'max_projects' => 3,
                'features' => ['exports' => 'basic', 'support' => 'community', 'custom_domains' => false],
                'sort' => 1,
            ],
            [
                'code' => 'pro',
                'name' => 'Pro',
                'description' => 'For builders shipping client work: generous credits, more projects and priority help.',
                'credits_monthly' => 2000,
                'max_projects' => 50,
                'features' => ['exports' => 'full', 'support' => 'priority', 'custom_domains' => true],
                'sort' => 2,
            ],
            [
                'code' => 'business',
                'name' => 'Business',
                'description' => 'Studios and teams: the full universe, dedicated support and volume limits.',
                'credits_monthly' => 6000,
                'max_projects' => 250,
                'features' => ['exports' => 'full', 'support' => 'dedicated', 'custom_domains' => true, 'team_seats' => 10],
                'sort' => 3,
            ],
        ];

        $planModels = [];
        foreach ($plans as $plan) {
            $planModels[$plan['code']] = Plan::create(array_merge($plan, [
                'price_monthly' => null, // pricing pending payment integration — never fabricated
                'pricing_status' => 'pending_integration',
                'is_active' => true,
            ]));
        }

        // --- Demo user -----------------------------------------------------------
        $demo = User::create([
            'name' => 'Demo Operator',
            'email' => 'demo@teka.universe',
            'password' => 'demo-teka-2026', // hashed by the model cast
            'locale' => 'en',
            'theme' => 'dark',
        ]);

        $freePlan = $planModels['free'];

        Subscription::create([
            'user_id' => $demo->id,
            'plan_id' => $freePlan->id,
            'status' => 'active',
            'current_period_start' => now()->toDateString(),
            'current_period_end' => now()->addDays((int) config('teka.credits.allowance_reset_days', 30))->toDateString(),
        ]);

        // Wallet: created with future allowance reset, then topped up to 500.
        $demo->walletOrFail();
        app(CreditLedger::class)->grant($demo, 500, 'admin_grant');
        $demo->refresh();

        // --- Sample projects ------------------------------------------------------
        $samples = [
            [
                'name' => 'Nova Studio',
                'category' => 'agency',
                'description' => 'Campaign site for a small creative studio.',
                'headline' => 'Campaigns with a spine',
                'subline' => 'Strategy, film and digital for brands that would rather lead than follow.',
            ],
            [
                'name' => 'Orbit Shop',
                'category' => 'shop',
                'description' => 'Small-batch homeware storefront.',
                'headline' => 'Objects made to be kept',
                'subline' => 'Small-batch homeware from workshops we visit in person.',
            ],
            [
                'name' => 'Lumen Portfolio',
                'category' => 'portfolio',
                'description' => 'Personal portfolio with selected work.',
                'headline' => 'Work that speaks quietly, and clearly',
                'subline' => 'Selected projects in brand, product and type.',
            ],
        ];

        foreach ($samples as $sample) {
            $manifest = ManifestBlueprint::withHeadline(
                ManifestBlueprint::minimalProject($sample['name']),
                $sample['headline'],
                $sample['subline'],
            );

            Project::create([
                'user_id' => $demo->id,
                'name' => $sample['name'],
                'slug' => Str::slug($sample['name']).'-demo',
                'description' => $sample['description'],
                'category' => $sample['category'],
                'status' => 'draft',
                'tech_stack' => ['framework' => 'teka-static'],
                'manifest' => $manifest,
            ]);
        }

        // One demo generation run so the dashboard has history (kept standalone,
        // no project linkage, deterministic local-engine prompt).
        GenerationRun::create([
            'user_id' => $demo->id,
            'mode' => 'prompt_to_website',
            'prompt' => 'A minimal landing page for a fictional tea brand called Fern & Fable',
            'language' => 'en',
            'status' => 'succeeded',
            'driver' => 'teka-local-v1',
            'stages' => [
                ['key' => 'intent', 'status' => 'done', 'ms' => 4],
                ['key' => 'requirements', 'status' => 'done', 'ms' => 6],
                ['key' => 'page_plan', 'status' => 'done', 'ms' => 5],
                ['key' => 'design_system', 'status' => 'done', 'ms' => 3],
                ['key' => 'components', 'status' => 'done', 'ms' => 9],
                ['key' => 'codegen', 'status' => 'done', 'ms' => 11],
                ['key' => 'dependency_validation', 'status' => 'done', 'ms' => 2],
                ['key' => 'compile', 'status' => 'done', 'ms' => 4],
                ['key' => 'error_detection', 'status' => 'done', 'ms' => 2],
                ['key' => 'refinement', 'status' => 'done', 'ms' => 3],
            ],
            'result_manifest' => ManifestBlueprint::withHeadline(
                ManifestBlueprint::minimalProject('Fern & Fable'),
                'Tea, brewed slowly',
            ),
            'result_pages' => [
                ['id' => 'pg_home', 'name' => 'Home', 'path' => '/', 'blocks' => 1],
            ],
            'credits_spent' => 25,
        ]);

        $wallet = CreditWallet::query()->where('user_id', $demo->id)->first();
        $this->command?->info('Seeded plans, demo user ('.$wallet?->balance.' credits), and 3 sample projects.');
    }
}
