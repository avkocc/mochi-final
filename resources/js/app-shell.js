/**
 * App-Shell: macht den Shop auf Handy/Tablet/Desktop installierbar und app-artig.
 *  - entfernt früher registrierte Service Worker (machten auf iPhones Probleme)
 *  - markiert <html> mit .is-standalone, wenn als installierte App geöffnet
 *  - merkt sich das Install-Event, damit ein Button `[data-app-install]` es auslösen kann
 */
export function initAppShell() {
    const html = document.documentElement;

    const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches ||
        window.navigator.standalone === true;
    html.classList.toggle('is-standalone', standalone);

    // Kein Service Worker mehr (siehe public/sw.js): früher registrierte Worker werden hier entfernt,
    // damit sie auf keinem Gerät mehr Anfragen abfangen oder verzögern.
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker
            .getRegistrations()
            .then((registrations) => registrations.forEach((registration) => registration.unregister()))
            .catch(() => {});
        if ('caches' in window) {
            caches
                .keys()
                .then((keys) => keys.filter((key) => key.startsWith('mochi-')).forEach((key) => caches.delete(key)))
                .catch(() => {});
        }
    }

    let deferredPrompt = null;
    const syncInstallButtons = () => {
        document.querySelectorAll('[data-app-install]').forEach((btn) => {
            btn.hidden = !deferredPrompt;
        });
    };

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        syncInstallButtons();
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        syncInstallButtons();
    });

    document.addEventListener('click', async (event) => {
        const btn = event.target.closest?.('[data-app-install]');
        if (!btn || !deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice.catch(() => null);
        deferredPrompt = null;
        syncInstallButtons();
    });

    document.addEventListener('livewire:navigated', syncInstallButtons);
}
