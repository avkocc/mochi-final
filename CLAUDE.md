# Mochi Cards – Hinweise für Claude

Online-Shop und Website des TCG-Ladens **Mochi Cards** in Speyer (Pokémon, Magic, One Piece …).
Live: https://mochi-cards.de · Admin: https://mochi-cards.de/admin („Mochi Hub“).

Die Betreiber sind keine Entwickler. Antworte auf Deutsch, in einfachen Worten, Schritt für Schritt.
Alles, was sie im Alltag brauchen, muss im Admin gehen – niemals „trag das in die .env ein“ oder „führ diesen Befehl aus“.

## Technik

- Laravel 13, PHP ≥ 8.3 (live: 8.5), Filament 5 (Admin), Livewire 4 + Alpine, Tailwind 4, Vite.
- Datenbank: SQLite (`database/database.sqlite`).
- Zahlung **nur über SumUp** (gehostete Kasse). Kein Stripe/PayPal.
- Rechnungen als PDF (dompdf, `resources/views/pdf/invoice.blade.php`), fortlaufende Nummern `RE-JJJJ-00001`.

## Betrieb: normaler Webspace bei All-Inkl – kein SSH, kein Cronjob

- Die Domain zeigt auf den Hauptordner; die Haupt-`.htaccess` leitet nach `public/` um.
- **Updates** laufen nur so: GitHub-Action „Webspace-Paket“ (`.github/workflows/webspace.yml`) baut
  `mochi-cards-webspace.zip` + `mochi-setup.php` → beide per WebFTP hochladen → `https://mochi-cards.de/mochi-setup.php`
  öffnen. Der Helfer entpackt, behält `.env`, `database/` und `storage/` und löscht sich selbst.
- Datenbank-Migrationen laufen automatisch beim nächsten Seitenaufruf (`app/Services/WebCronRunner.php`).
- Zeitgesteuerte Aufgaben (offene Zahlungen abgleichen, SumUp-Kassenverkäufe holen) laufen ebenfalls über
  `WebCronRunner`, ausgelöst durch Seitenaufrufe (`WEB_CRON=true` in der `.env`, setzt der Installer). Queue ist `sync`.
- Darum: keine Lösungen vorschlagen, die SSH, Artisan auf dem Server, Supervisor, Redis oder Node auf dem Server brauchen.
  Gebaute Assets (`public/build`) und `vendor/` stecken im ZIP.

## Zugangsdaten und Einstellungen

- SumUp-Schlüssel, Postfach (SMTP), Turnstile usw. werden im Admin unter **Konfiguration → Zugangsdaten & Technik**
  gepflegt, verschlüsselt in der Tabelle `settings` gespeichert und beim Start über `app/Support/RuntimeConfig.php`
  in die Config geschrieben. Sie überschreiben die `.env`.
- Shop-Daten für Rechnungen (Firmenname, Adresse, Steuernummer, Versand): `ManageMerchantSettings`.
- Rechtstexte: `ManageLegalSettings`. Startseite/Highlight-Karte: `ManageSiteSettings`. Wartungsmodus: `ManageSystemServices`.

## Wichtige Abläufe

- **Bestellung**: `app/Livewire/Shop/CheckoutPage.php` reserviert den Bestand 30 Min., leitet zu SumUp.
  Bezahlt wird über Webhook (`/webhooks/payment/sumup`) **oder** Rückkehr des Kunden – beide prüfen bei SumUp nach
  (`PaymentProviderService::verifySumUpCheckout`, Betrag + Referenz). Abschluss zentral in
  `app/Services/Payments/PaymentCompletionService.php` (Rechnungsnummer, Mails mit PDF, Glocke im Admin).
- **Laden = Shop**: Artikelnummer (SKU) im Shop = Artikelnummer in der SumUp-Kasse. Kassenverkäufe werden über die
  SumUp Sales API geholt und ziehen Shop-Bestand ab (`app/Services/SumUp/SumUpSalesSync.php`, Admin-Seite „Kasse & Shop“).
  Der Shop-Bestand ist führend; SumUp hat keine Schreib-API für den Katalog (Import per CSV).
- E-Mails werden sofort gesendet (kein `ShouldQueue`), weil es keinen Queue-Worker gibt.

## Regeln, die schon einmal wehgetan haben

- **Keine CSS-Filter** (`filter: blur()`, `drop-shadow`, `backdrop-filter`) im Shop. Auf iPhones (WebKit) kostete das
  mehrere Sekunden pro Bildaufbau; die Seite wirkte eingefroren. Am Ende von `resources/css/app.css` werden sie global
  abgeschaltet – nicht wieder einführen. Weiche Effekte mit Farbverläufen lösen. Keine View Transitions, keine
  scroll-gekoppelten Animationen, kein Service Worker (`public/sw.js` räumt sich absichtlich selbst weg).
- Alles mit `x-show`, das groß über der Seite liegt (Abdunklungen, Menüs), braucht `x-cloak` **und** `style="display: none;"`,
  sonst liegt es sichtbar über der Seite, bis Alpine gestartet ist.
- HTML aus dem Admin immer über `App\Support\SafeHtml::clean()` ausgeben (`{!! !!}` nur damit).
- E-Mail-Adressen werden klein gespeichert und verglichen (`User::email()`), weil SQLite Groß-/Kleinschreibung unterscheidet.
- Wartungsmodus-Middleware (`BlockStorefrontDuringMaintenance`) muss `admin*`, `livewire*` und Webhooks durchlassen
  (Livewire 4 nutzt `livewire-<kenner>/update`).
- Bestellungen im Admin mit `forceFill()->save()` ändern, nicht mit `update()` (Felder sind nicht mass-assignable).

## Entwickeln und Testen

```bash
composer install && npm ci && npm run build
cp .env.example .env && php artisan key:generate
touch database/database.sqlite && php artisan migrate --seed
php artisan serve        # Demo-Admin aus dem Seeder: admin@mochicards.test / password (nur lokal!)
php artisan test         # Feature-Tests in tests/Feature
composer audit           # Sicherheitsprüfung, muss sauber sein
```

- Jede Änderung braucht einen passenden Test; CI (`.github/workflows/ci.yml`) testet PHP 8.3, 8.4 und 8.5 und bricht bei
  bekannten Sicherheitslücken ab (`composer audit`). Rote CI-Läufe ohne Code-Änderung bedeuten meist: neue Warnung →
  `composer update` und `composer.lock` committen.
- `.github/workflows/preview.yml` macht Screenshots (Handy + Desktop) auf den Branch `preview-screenshots`.
- Vor dem Hochladen auf den Server: Lauf „Webspace-Paket“ muss grün sein.
