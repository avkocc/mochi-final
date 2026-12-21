<?php

namespace App\Support;

use Throwable;

/**
 * Stellt den Shop von selbst dauerhaft auf https um, sobald er einmal über https erreicht wurde.
 *
 * Hintergrund: Auf normalem Webspace wird oft eingerichtet, bevor das SSL-Zertifikat aktiv ist.
 * Dann stünde in der .env dauerhaft „http“ — mit unsicheren Cookies und http-Links in Mails
 * und bei der Zahlung. Niemand soll dafür die .env anfassen müssen.
 */
final class HttpsAutoSwitch
{
    public static function apply(?bool $secureRequest = null, ?string $marker = null): void
    {
        if (config('app.force_https', false)) {
            return;
        }

        try {
            $marker ??= storage_path('app/https-seen');
            $secureRequest ??= self::currentRequestIsSecure();

            if (! is_file($marker)) {
                if (! $secureRequest) {
                    return;
                }
                @file_put_contents($marker, date('c'));
            }

            $url = (string) config('app.url');
            config([
                'app.force_https' => true,
                'session.secure' => true,
                'app.url' => str_starts_with($url, 'http://') ? 'https://'.substr($url, 7) : $url,
            ]);
        } catch (Throwable) {
            // Im Zweifel bleibt alles, wie es in der .env steht.
        }
    }

    private static function currentRequestIsSecure(): bool
    {
        if (app()->runningInConsole()) {
            return false;
        }

        $https = strtolower((string) ($_SERVER['HTTPS'] ?? ''));

        return ($https !== '' && $https !== 'off') || (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
    }
}
