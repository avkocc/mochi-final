// Temporär: misst den neuen Code-Stand in WebKit (iPhone-Emulation) und prüft, dass kein CSS-Filter mehr aktiv ist.
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.env.LAB_BASE || 'http://127.0.0.1:8008';
const out = 'lab-out';
mkdirSync(out, { recursive: true });
const rows = [];
const browser = await webkit.launch();
for (const path of ['/', '/shop', '/events', '/cart', '/ueber-uns', '/kontakt']) {
    const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    const t0 = Date.now();
    const resp = await page.goto(base + path, { waitUntil: 'load' }).catch(() => null);
    const loadMs = Date.now() - t0;
    await page.evaluate(() => document.getElementById('mochi-cookie-banner')?.remove()).catch(() => {});
    await page.waitForTimeout(600);
    const shots = [];
    for (let i = 0; i < 3; i++) { const s = Date.now(); await page.screenshot({ type: 'jpeg', quality: 50 }).catch(() => {}); shots.push(Date.now() - s); }
    const info = await page.evaluate(async () => {
        const withFilter = []; let backdrop = 0;
        for (const el of document.querySelectorAll('body *')) { const cs = getComputedStyle(el); if (cs.filter && cs.filter !== 'none') withFilter.push(el.tagName + '.' + String(el.className).slice(0, 50) + ' ' + cs.filter); const bf = cs.backdropFilter || cs.webkitBackdropFilter; if (bf && bf !== 'none' && cs.display !== 'none') backdrop++; }
        const res = []; const step = Math.max(60, Math.round((document.documentElement.scrollHeight - innerHeight) / 12));
        for (let i = 1; i <= 12; i++) { const s = performance.now(); window.scrollTo(0, i * step); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); res.push(Math.round(performance.now() - s)); }
        window.scrollTo(0, 0);
        return { withFilter: withFilter.slice(0, 8), filterCount: withFilter.length, backdropCount: backdrop, frames: res, alpine: typeof window.Alpine };
    }).catch((e) => ({ err: String(e).slice(0, 200) }));
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const row = { seite: path, status: resp?.status(), loadMs, bildMs: med(shots), scrollFrameMedMs: info.frames ? med(info.frames) : null, scrollFrameMaxMs: info.frames ? Math.max(...info.frames) : null, filterCount: info.filterCount, withFilter: info.withFilter, backdropCount: info.backdropCount, alpine: info.alpine, errors };
    rows.push(row); console.log(JSON.stringify(row));
    await page.screenshot({ path: `${out}/neu${path.replace(/\//g, '_') || '_'}.jpg`, type: 'jpeg', quality: 72, fullPage: path === '/' }).catch(() => {});
    await ctx.close();
}
writeFileSync(`${out}/messung.json`, JSON.stringify(rows, null, 1));
await browser.close();
