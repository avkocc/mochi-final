<?php

namespace Tests\Feature;

use App\Filament\Pages\Auth\Login;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Tests\TestCase;

class StorefrontMaintenanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Setting::set('storefront_maintenance', true, 'boolean');
    }

    public function test_shop_is_closed_for_visitors(): void
    {
        $this->get('/shop')->assertStatus(503);
    }

    public function test_admin_login_page_and_livewire_endpoint_stay_reachable(): void
    {
        $this->get('/admin/login')->assertOk();

        $route = collect(app('router')->getRoutes()->getRoutes())
            ->first(fn ($r) => str_starts_with($r->uri(), 'livewire') && str_ends_with($r->uri(), '/update'));
        $this->assertNotNull($route, 'Livewire-Update-Route nicht gefunden');
        $endpoint = '/'.$route->uri();
        $response = $this->postJson($endpoint, ['components' => []]);
        $this->assertNotSame(503, $response->getStatusCode(), 'Livewire-Endpunkt darf im Wartungsmodus nicht gesperrt sein ('.$endpoint.')');
    }

    public function test_admin_can_log_in_during_maintenance(): void
    {
        $admin = User::factory()->admin()->create(['password' => bcrypt('geheim-12345')]);

        Livewire::test(Login::class)
            ->fillForm(['email' => $admin->email, 'password' => 'geheim-12345'])
            ->call('authenticate')
            ->assertHasNoFormErrors();

        $this->assertAuthenticatedAs($admin);
    }

    public function test_admin_login_ignores_upper_case_in_email(): void
    {
        Setting::set('storefront_maintenance', false, 'boolean');
        $admin = User::factory()->admin()->create(['email' => 'Mochicardsp@Gmail.com', 'password' => bcrypt('geheim-12345')]);
        $this->assertSame('mochicardsp@gmail.com', $admin->fresh()->email);

        foreach (['mochicardsp@gmail.com', 'MOCHICARDSP@GMAIL.COM', 'Mochicardsp@gmail.com'] as $typed) {
            $this->app['auth']->forgetGuards();
            Livewire::test(Login::class)
                ->fillForm(['email' => $typed, 'password' => 'geheim-12345'])
                ->call('authenticate')
                ->assertHasNoFormErrors();
            $this->assertAuthenticatedAs($admin);
        }
    }

    public function test_logged_in_admin_still_sees_the_shop(): void
    {
        $this->actingAs(User::factory()->admin()->create())->get('/shop')->assertOk();
    }
}
