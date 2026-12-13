// Temporär: misst in WebKit (iPhone-Emulation), welche CSS-Effekte das Zeichnen der Seite teuer machen.
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.env.LAB_BASE || 'https://mochi-cards.de';
const out = 'lab-out';
mkdirSync(out, { recursive: true });
const rows = [];

const variants = {
    'V0 wie live': '',
    'V1 ohne backdrop-filter': '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    'V2 V1 + ohne filter': '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important}',
    'V3 V2 + ohne mix-blend': '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;mix-blend-mode:normal!important}',
    'V4 V3 + ohne Hintergrund-Ebene': '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;mix-blend-mode:normal!important}#mochi-parallax-root{display:none!important}',
    'V5 nur Hintergrund-Ebene aus': '#mochi-parallax-root{display:none!important}',
    'V6 V3 + ohne Animationen/Schatten': '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;mix-blend-mode:normal!important;animation:none!important;box-shadow:none!important}',
};

const browser = await webkit.launch();
for (const [name, css] of Object.entries(variants)) {
    for (const path of ['/', '/shop']) {
        const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
        await ctx.addInitScript((css) => {
            try { localStorage.setItem('mochi_cookie_consent', 'essential'); localStorage.setItem('mochi-cookie-consent', 'essential'); } catch (e) {}
            if (css) { const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); }; if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true }); }
            window.__fcp = null;
            try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__fcp = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); } catch (e) {}
        }, css);
        const page = await ctx.newPage();
        const t0 = Date.now();
        await page.goto(base + path, { waitUntil: 'load' }).catch(() => {});
        const loadMs = Date.now() - t0;
        await page.evaluate(() => document.getElementById('mochi-cookie-banner')?.remove()).catch(() => {});
        await page.waitForTimeout(800);
        // Wie lange braucht ein kompletter Neuaufbau des Bildes? (Bild der sichtbaren Fläche, 3 Messungen)
        const shots = [];
        for (let i = 0; i < 3; i++) { const s = Date.now(); await page.screenshot({ type: 'jpeg', quality: 50 }).catch(() => {}); shots.push(Date.now() - s); }
        // Bildfolge beim Scrollen: 12 Schritte, jeweils auf das nächste gezeichnete Bild warten.
        const frames = await page.evaluate(async () => {
            const res = []; const step = Math.max(60, Math.round((document.documentElement.scrollHeight - innerHeight) / 12));
            for (let i = 1; i <= 12; i++) { const s = performance.now(); window.scrollTo(0, i * step); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); res.push(Math.round(performance.now() - s)); }
            window.scrollTo(0, 0);
            return res;
        }).catch(() => []);
        const fcp = await page.evaluate(() => window.__fcp).catch(() => null);
        const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
        const row = { variante: name, seite: path, loadMs, fcpMs: fcp, bildMs: med(shots), bildAlle: shots, scrollFrameMedMs: frames.length ? med(frames) : null, scrollFrameMaxMs: frames.length ? Math.max(...frames) : null };
        rows.push(row); console.log(JSON.stringify(row));
        if (name.startsWith('V0') || name.startsWith('V3')) await page.screenshot({ path: `${out}/${name.slice(0, 2)}${path.replace(/\//g, '_') || '_'}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
        await ctx.close();
    }
}
writeFileSync(`${out}/messung.json`, JSON.stringify(rows, null, 1));
await browser.close();
