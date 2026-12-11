<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Thrown when a plan quota (e.g. max_projects) is exceeded. Rendered as
 * HTTP 422 by bootstrap/app.php with code "quota_exceeded".
 */
final class QuotaExceededException extends RuntimeException
{
}
