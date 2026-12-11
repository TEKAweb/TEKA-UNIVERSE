<?php

return [

    /*
    |--------------------------------------------------------------------------
    | TEKA UNIVERSE product configuration
    |--------------------------------------------------------------------------
    | Server-enforced credit costs, plan limits, AI drivers and preview
    | serving rules. Clients never compute billing state.
    */

    'credits' => [
        'signup_bonus' => 150,
        'costs' => [
            'prompt_to_website' => 25,
            'ai_redesign' => 15,
            'ai_refactor' => 12,
            'ai_bug_fix' => 10,
            'prompt_to_component' => 8,
            'prompt_to_section' => 5,
            'content_generation' => 4,
        ],
        'allowance_reset_days' => 30,
    ],

    'plans' => [
        'free' => ['credits_monthly' => 200, 'max_projects' => 3],
        'pro' => ['credits_monthly' => 2000, 'max_projects' => 50],
        'business' => ['credits_monthly' => 6000, 'max_projects' => 250],
    ],

    'ai' => [
        'default_driver' => env('AI_DRIVER', 'local'),
        'drivers' => [
            'local' => [],
            'openai' => [
                'key' => env('AI_OPENAI_KEY'),
                'base_url' => env('AI_OPENAI_BASE_URL', 'https://api.openai.com/v1'),
                'model' => env('AI_OPENAI_MODEL', 'gpt-4o-mini'),
            ],
            'anthropic' => [
                'key' => env('AI_ANTHROPIC_KEY'),
                'model' => env('AI_ANTHROPIC_MODEL', 'claude-3-5-sonnet-20241022'),
            ],
        ],
        'max_prompt_bytes' => 8192,
    ],

    'preview' => [
        'disk' => 'previews',
        'ttl_days' => 30,
        'csp' => "default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'",
    ],

];
