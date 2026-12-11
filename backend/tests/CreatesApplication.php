<?php

namespace Tests;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;

/**
 * Boots the Laravel 12 application for the test suite. Kept as an explicit
 * trait (Laravel 8-10 style) so Tests\TestCase::createApplication() is
 * deterministic and auditable.
 */
trait CreatesApplication
{
    /**
     * Create the application and bootstrap its console kernel.
     */
    public function createApplication(): Application
    {
        $app = require __DIR__.'/../bootstrap/app.php';

        $app->make(Kernel::class)->bootstrap();

        return $app;
    }
}
