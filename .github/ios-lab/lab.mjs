// Temporär: prüft die Vermutung „Seite ist abgedunkelt, solange das JavaScript (Alpine/Livewire) noch nicht läuft“.
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = 'https://mochi-cards.de';
const out = 'lab-out';
mkdirSync(out, { recursive: true });
const log = [];
const browser = await webkit.launch();

for (const mode of ['normal', 'livewire-blockiert']) {
    const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('mochi_cookie_consent_v1', JSON.stringify({ level: 'essential', ts: Date.now() })); } catch (e) {} });
    const page = await ctx.newPage();
    if (mode !== 'normal') await page.route(/livewire.*\.js/, (r) => r.abort());
    for (const path of ['/shop', '/', '/events', '/cart']) {
        await page.goto(base + path, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForTimeout(1500);
        const info = await page.evaluate(() => {
            const vis = [];
            for (const el of document.querySelectorAll('[x-show]')) { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (cs.display !== 'none' && r.width * r.height > 0) vis.push({ el: el.tagName + '.' + String(el.className).slice(0, 60), show: el.getAttribute('x-show'), cloak: el.hasAttribute('x-cloak'), bg: cs.backgroundColor, pos: cs.position, rect: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }); }
            return { alpine: typeof window.Alpine, visibleXShow: vis, hitMid: (() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return e ? e.tagName + '.' + String(e.className).slice(0, 60) : null; })() };
        }).catch((e) => ({ err: String(e).slice(0, 200) }));
        log.push({ mode, path, info });
        console.log(mode, path, JSON.stringify(info).slice(0, 900));
        await page.screenshot({ path: `${out}/${mode}${path.replace(/\//g, '_') || '_'}.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
    }
    await ctx.close();
}
writeFileSync(`${out}/diag.json`, JSON.stringify(log, null, 1));
await browser.close();
