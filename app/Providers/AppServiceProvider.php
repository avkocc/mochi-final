<?php

namespace App\Providers;

use App\Models\CmsPage;
use App\Models\Product;
use App\Models\Setting;
use App\Models\SiteSetting;
use App\Observers\ProductObserver;
use App\Support\FeaturedProductImageOptimizer;
use App\Support\ShopBranding;
use App\Support\ShopTypography;
use App\Support\StorefrontLayoutCache;
use Illuminate\Support\Facades\Cache;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Technische Einstellungen aus dem Admin (SumUp, Postfach, …) überschreiben die .env —
        // vor dem Start aller Dienste, damit Mailer, Checkout und Admin-Panel sie sehen.
        $this->app->booting(static fn () => \App\Support\RuntimeConfig::apply());

        // SSL erst nach der Einrichtung aktiviert? Dann stellt sich der Shop selbst auf https um.
        $this->app->booting(static fn () => \App\Support\HttpsAutoSwitch::apply());
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        if (config('app.force_https', false)) {
            self::enforceHttpsAbsoluteUrls();
        }

        // observe() fasst die DB nicht an — kein Schema::hasTable() (= 1 Query) pro Request nötig.
        Product::observe(ProductObserver::class);

        // Langlebige Queue-Worker: Request-Memo der Settings vor jedem Job leeren.
        Queue::before(static fn () => Setting::flushMemo());

        // Admin-/Profil-Passwörter: mindestens 10 Zeichen, Buchstaben + Zahlen.
        Password::defaults(static fn () => Password::min(10)->letters()->numbers());

        // Production: Lazy-Loading-Verstöße nur loggen (N+1 früh erkennen, ohne Seiten zu brechen).
        Model::preventLazyLoading(! $this->app->isProduction());
        Model::handleLazyLoadingViolationUsing(static function ($model, string $relation): void {
            if (app()->isProduction()) {
                return;
            }
            logger()->warning('lazy-loading', ['model' => $model::class, 'relation' => $relation]);
        });

        SiteSetting::saved(function (SiteSetting $setting): void {
            if (! $setting->wasChanged('featured_product_image_path')) {
                return;
            }

            $path = $setting->featured_product_image_path;
            if (is_string($path) && (str_starts_with($path, 'http://') || str_starts_with($path, 'https://'))) {
                return;
            }

            FeaturedProductImageOptimizer::optimize($path);
        });

        View::share('siteName', config('mochicards.site_name'));

        View::composer('pages.legal-impressum', fn ($view) => $view->with(
            'legalHtml',
            self::legalHtmlWithCmsFallback(
                'legal_impressum',
                'impressum',
                'Bitte den Impressumstext im Admin unter <strong>Konfiguration → Rechtstexte</strong> pflegen.'
            )
        ));
        View::composer('pages.legal-agb', fn ($view) => $view->with(
            'legalHtml',
            self::legalHtmlWithCmsFallback(
                'legal_agb',
                null,
                'Bitte die AGB im Admin unter <strong>Konfiguration → Rechtstexte</strong> pflegen.'
            )
        ));
        View::composer('pages.legal-datenschutz', fn ($view) => $view->with(
            'legalHtml',
            self::legalHtmlWithCmsFallback(
                'legal_privacy',
                'datenschutz',
                'Bitte die Datenschutzerklärung im Admin unter <strong>Konfiguration → Rechtstexte</strong> pflegen.'
            )
        ));
        View::composer('pages.legal-widerruf', fn ($view) => $view->with(
            'legalHtml',
            self::legalHtmlWithCmsFallback(
                'legal_widerruf',
                'widerruf',
                'Bitte den Widerrufstext im Admin unter <strong>Konfiguration → Rechtstexte</strong> pflegen.'
            )
        ));

        $frontLayoutKeys = [
            'layouts.app',
            'home',
            'events.index',
            'events.calendar',
            'events.show',
            'posts.index',
            'posts.show',
            'pages.show',
            'pages.shop',
            'pages.cart',
            'pages.checkout',
            'pages.checkout-success',
            'pages.product',
            'pages.about',
            'pages.service',
            'pages.legal-impressum',
            'pages.legal-agb',
            'pages.legal-datenschutz',
            'pages.legal-widerruf',
        ];

        View::composer($frontLayoutKeys, function ($view) {
            $data = Cache::remember(StorefrontLayoutCache::KEY, now()->addMinutes(10), function (): array {
                $slugs = ['impressum', 'widerruf', 'datenschutz'];
                $bySlug = CmsPage::query()->whereIn('slug', $slugs)->get()->keyBy('slug');

                $footerLegalLink = static function (string $slug, string $fallbackLabel, string $fallbackRouteName) use ($bySlug): array {
                    $page = $bySlug->get($slug);

                    return [
                        'label' => $page ? (string) $page->title : $fallbackLabel,
                        'url' => $page ? route('pages.show', $page) : route($fallbackRouteName),
                    ];
                };

                $settings = SiteSetting::current();
                $instagramUrl = $settings->instagram_url ?: config('mochicards.instagram_url');
                $tiktokFromSettings = trim((string) ($settings->tiktok_url ?? ''));
                $tiktokUrl = $tiktokFromSettings !== ''
                    ? $tiktokFromSettings
                    : trim((string) config('mochicards.tiktok_url'));
                $footerCarouselUrls = [];
                foreach ($settings->footerImagePaths() as $path) {
                    $footerCarouselUrls[] = Storage::disk('public')->url($path);
                }

                return [
                    'footerLegalLinks' => [
                        $footerLegalLink('impressum', 'Impressum', 'legal.impressum'),
                        $footerLegalLink('widerruf', 'Widerruf', 'legal.widerruf'),
                        $footerLegalLink('datenschutz', 'Datenschutz', 'legal.datenschutz'),
                        ['label' => 'AGB', 'url' => route('legal.agb')],
                        ['label' => 'Kontakt', 'url' => route('contact')],
                        ['label' => 'Über uns', 'url' => route('about')],
                        ['label' => 'Shop', 'url' => route('shop')],
                    ],
                    'instagramUrl' => $instagramUrl,
                    'tiktokUrl' => $tiktokUrl,
                    'footerCarouselUrls' => $footerCarouselUrls,
                    'heroLearnMoreUrl' => $settings->hero_learn_more_url ?: route('posts.index'),
                    'backgroundAnimationsEnabled' => (bool) ($settings->background_animations ?? true),
                    'shopDisplayName' => ShopBranding::displayName(),
                    'shopLogoUrl' => ShopBranding::logoUrl(),
                    'shopLogoIsPlaceholder' => ShopBranding::usesPlaceholderLogo(),
                    'shopFontFamily' => ShopTypography::normalizeFamily(
                        (string) (Setting::get('font_family') ?: ShopTypography::DEFAULT_FAMILY)
                    ),
                ];
            });

            $view->with($data);
        });
    }

    /**
     * Absolute URLs (route/url/asset) und Storage/Vite-Basis auf https erzwingen.
     * Verhindert Mixed Content, wenn APP_URL noch http:// enthält oder gecacht wurde.
     */
    public static function enforceHttpsAbsoluteUrls(): void
    {
        URL::forceScheme('https');

        $publicDiskUrl = config('filesystems.disks.public.url');
        if (is_string($publicDiskUrl) && str_starts_with($publicDiskUrl, 'http://')) {
            config([
                'filesystems.disks.public.url' => 'https://'.substr($publicDiskUrl, strlen('http://')),
            ]);
        }

        $assetUrl = config('app.asset_url');
        if (is_string($assetUrl) && str_starts_with($assetUrl, 'http://')) {
            config([
                'app.asset_url' => 'https://'.substr($assetUrl, strlen('http://')),
            ]);
        }
    }

    private static function legalHtmlWithCmsFallback(string $settingKey, ?string $cmsSlug, string $placeholder): string
    {
        // Kein Schema::hasTable() pro Aufruf: Fehler (z. B. vor der Migration) fangen wir ab.
        try {
            $html = Setting::get($settingKey);
            if (is_string($html) && trim($html) !== '') {
                return $html;
            }

            if ($cmsSlug !== null) {
                $body = CmsPage::query()->where('slug', $cmsSlug)->value('body');
                if (filled($body)) {
                    return (string) $body;
                }
            }
        } catch (\Throwable) {
            // DB nicht bereit → Platzhalter.
        }

        return '<p class="text-mochi-muted">'.$placeholder.'</p>';
    }
}
