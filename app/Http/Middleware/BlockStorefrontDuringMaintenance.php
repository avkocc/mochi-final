<?php

namespace App\Http\Middleware;

use App\Models\Setting;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Shop-Wartung aus dem Admin schaltbar; Admin- und Webhook-Routen bleiben erreichbar.
 */
class BlockStorefrontDuringMaintenance
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($this->shouldBypass($request)) {
            return $next($request);
        }

        if (Setting::get('storefront_maintenance', false) === true) {
            return response()
                ->view('pages.storefront-maintenance', [], Response::HTTP_SERVICE_UNAVAILABLE);
        }

        return $next($request);
    }

    protected function shouldBypass(Request $request): bool
    {
        $path = $request->path();

        if (in_array($path, ['up', 'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'admin-manifest.webmanifest', 'sw.js'], true)) {
            return true;
        }

        if (str_starts_with($path, 'admin')) {
            return true;
        }

        if (str_starts_with($path, 'webhooks/')) {
            return true;
        }

        // Livewire 4 hängt einen Kenner an („livewire-ebef74b6/update“). Früher stand hier nur „livewire/“ –
        // dadurch schlug im Wartungsmodus jede Livewire-Anfrage fehl, auch die Admin-Anmeldung.
        if (str_starts_with($path, 'livewire')) {
            return true;
        }

        // Angemeldete Admins sehen den Shop trotz Wartung (zum Prüfen vor dem Freischalten).
        if ($request->user()?->isAdmin()) {
            return true;
        }

        return false;
    }
}
