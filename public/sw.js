/*
 * Mochi Cards – der Service Worker wurde bewusst abgeschaltet.
 *
 * Er sollte eine Offline-Seite liefern, hat auf iPhones aber Seitenaufrufe und das Nachladen von
 * Skripten verzögert (der Worker muss erst starten, bevor irgendeine Anfrage durchgeht). Ein Shop
 * braucht keine Offline-Ansicht – also räumt sich diese Version auf allen Geräten selbst weg:
 * kein fetch-Handler (nichts wird mehr abgefangen), Zwischenspeicher leeren, Registrierung löschen.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            try {
                const keys = await caches.keys();
                await Promise.all(keys.map((key) => caches.delete(key)));
            } catch (e) {
                /* egal */
            }
            await self.registration.unregister();
        })(),
    );
});
