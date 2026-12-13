// Temporär: Welche Effekte kosten auf der Startseite beim Scrollen noch Zeit? (WebKit, iPhone-Emulation)
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = process.env.LAB_BASE || 'http://127.0.0.1:8008';
mkdirSync('lab-out', { recursive: true });
const all = '*,*::before,*::after';
const variants = {
    'A wie jetzt': '',
    'B ohne backdrop-filter': `${all}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}`,
    'C ohne Animationen': `${all}{animation:none!important}`,
    'D ohne Schatten': `${all}{box-shadow:none!important;text-shadow:none!important}`,
    'E ohne mix-blend': `${all}{mix-blend-mode:normal!important}`,
    'F ohne Bilder': 'img,svg{visibility:hidden!important}',
    'G ohne Hintergrund-Ebene': '#mochi-parallax-root{display:none!important}',
    'H B+C+D+E': `${all}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation:none!important;box-shadow:none!important;mix-blend-mode:normal!important}`,
};
const rows = [];
const browser = await webkit.launch();
for (const [name, css] of Object.entries(variants)) {
    const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
    const page = await ctx.newPage();
    await page.goto(base + '/', { waitUntil: 'load' }).catch(() => {});
    await page.evaluate(() => document.getElementById('mochi-cookie-banner')?.remove()).catch(() => {});
    if (css) await page.addStyleTag({ content: css });
    await page.waitForTimeout(1200);
    const run = () => page.evaluate(async () => {
        const res = []; const step = Math.max(60, Math.round((document.documentElement.scrollHeight - innerHeight) / 14));
        for (let i = 1; i <= 14; i++) { const s = performance.now(); window.scrollTo(0, i * step); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); res.push(Math.round(performance.now() - s)); }
        window.scrollTo(0, 0); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return res;
    }).catch(() => []);
    const first = await run(); const second = await run();
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const row = { variante: name, ersterDurchlaufSummeMs: sum(first), zweiterDurchlaufSummeMs: sum(second), erster: first, zweiter: second };
    rows.push(row); console.log(JSON.stringify(row));
    await ctx.close();
}
writeFileSync('lab-out/messung.json', JSON.stringify(rows, null, 1));
await browser.close();
