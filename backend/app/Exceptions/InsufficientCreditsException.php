<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Thrown by App\Services\Credits\CreditLedger when a charge exceeds the
 * wallet balance. Rendered as HTTP 402 by bootstrap/app.php with
 * code "insufficient_credits".
 */
final class InsufficientCreditsException extends RuntimeException
{
}
