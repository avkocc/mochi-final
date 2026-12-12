// Temporär: prüft den aktuellen Code-Stand in WebKit (iPhone-Emulation) – mit und ohne laufendes JavaScript.
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.env.LAB_BASE || 'http://127.0.0.1:8008';
const out = 'lab-out';
mkdirSync(out, { recursive: true });
const log = [];
const browser = await webkit.launch();

for (const mode of ['normal', 'ohne-js']) {
    const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => log.push({ mode, pageerror: String(e).slice(0, 300) }));
    if (mode !== 'normal') await page.route(/livewire.*\.js/, (r) => r.abort());
    for (const path of ['/shop', '/', '/events', '/cart']) {
        await page.goto(base + path, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForTimeout(1200);
        const info = await page.evaluate(() => {
            document.getElementById('mochi-cookie-banner')?.remove();
            const big = [];
            for (const el of document.querySelectorAll('[x-show], [x-cloak]')) { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (cs.display !== 'none' && r.width * r.height > innerWidth * innerHeight * 0.4) big.push(el.tagName + '.' + String(el.className).slice(0, 60)); }
            const hit = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + String(e.className).slice(0, 50) : null; };
            return { alpine: typeof window.Alpine, swRegs: 'serviceWorker' in navigator, bigOverlays: big, hitMid: hit(innerWidth / 2, innerHeight / 2), scripts: [...document.scripts].map((s) => s.src).filter(Boolean).map((s) => s.replace(location.origin, '')) };
        }).catch((e) => ({ err: String(e).slice(0, 200) }));
        log.push({ mode, path, info });
        console.log(mode, path, JSON.stringify(info).slice(0, 700));
        await page.screenshot({ path: `${out}/${mode}${path.replace(/\//g, '_') || '_'}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
    }
    // Tab-Leiste muss auch ohne JavaScript funktionieren (normale Links).
    await page.goto(base + '/shop', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.evaluate(() => document.getElementById('mochi-cookie-banner')?.remove()).catch(() => {});
    await page.locator('.app-tabbar a', { hasText: 'Events' }).first().tap({ timeout: 8000 }).catch((e) => log.push({ mode, tapfail: String(e).slice(0, 300) }));
    await page.waitForTimeout(1500);
    log.push({ mode, afterTabTap: page.url() });
    console.log(mode, 'afterTabTap', page.url());
    await ctx.close();
}
writeFileSync(`${out}/diag.json`, JSON.stringify(log, null, 1));
await browser.close();
