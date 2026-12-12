// Temporäres Diagnose-Skript: lädt die Live-Seite in WebKit (iPhone-Emulation) und protokolliert,
// warum die Seite abgedunkelt wirkt / nicht reagiert. Wird nach der Fehlersuche wieder entfernt.
import { webkit, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.env.LAB_BASE || 'https://mochi-cards.de';
const out = 'lab-out';
mkdirSync(out, { recursive: true });
const log = [];
const note = (k, v) => { log.push({ t: Date.now(), k, v }); console.log(k, JSON.stringify(v).slice(0, 600)); };

const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15'], locale: 'de-DE', colorScheme: 'dark' });
const page = await ctx.newPage();
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) note('console.' + m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => note('pageerror', String(e).slice(0, 400)));
page.on('requestfailed', (r) => note('requestfailed', r.url().slice(0, 160) + ' ' + (r.failure()?.errorText || '')));
page.on('response', (r) => { if (r.status() >= 400) note('http' + r.status(), r.url().slice(0, 160)); });

let n = 0;
const shot = async (name) => { n++; await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 70 }).catch((e) => note('shotfail', String(e).slice(0, 200))); };

const diag = (label) => page.evaluate((label) => {
    const chain = (el) => { const res = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (parseFloat(cs.opacity) < 1 || cs.filter !== 'none' || cs.visibility !== 'visible' || cs.mixBlendMode !== 'normal') res.push({ el: e.tagName + '.' + String(e.className).slice(0, 50), op: cs.opacity, filter: cs.filter, vis: cs.visibility, blend: cs.mixBlendMode, anim: cs.animationName }); } return res; };
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { rect: [r.x | 0, r.y | 0, r.width | 0, r.height | 0], dimChain: chain(el) }; };
    const covers = []; const vw = innerWidth, vh = innerHeight;
    for (const el of document.querySelectorAll('body *')) { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; if (cs.position !== 'fixed' && cs.position !== 'absolute' && cs.position !== 'sticky') continue; const r = el.getBoundingClientRect(); if (r.width * r.height < vw * vh * 0.5) continue; covers.push({ el: el.tagName + '#' + el.id + '.' + String(el.className).slice(0, 70), pos: cs.position, z: cs.zIndex, op: cs.opacity, bg: cs.backgroundColor, pe: cs.pointerEvents, rect: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }); }
    const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 60) : null; };
    const anims = document.getAnimations().map((a) => ({ name: a.animationName || a.constructor.name, state: a.playState, time: a.currentTime == null ? null : String(a.currentTime).slice(0, 12), progress: a.effect?.getComputedTiming?.().progress, target: a.effect?.target ? a.effect.target.tagName + '.' + String(a.effect.target.className).slice(0, 40) : null, pseudo: a.effect?.pseudoElement || null, timeline: a.timeline?.constructor?.name }));
    return {
        label, url: location.pathname, scrollY, inner: [innerWidth, innerHeight], docH: document.documentElement.scrollHeight,
        htmlStyle: document.documentElement.getAttribute('style'), htmlClass: document.documentElement.className, bodyStyle: document.body.getAttribute('style'), bodyClass: document.body.className.slice(0, 160),
        overflow: [getComputedStyle(document.documentElement).overflow, getComputedStyle(document.body).overflow],
        h1: pick('main h1'), logo: pick('#mochi-site-header img'), card: pick('main .mochi-collectible-card'), tabbar: pick('.app-tabbar'), footer: pick('footer'),
        covers, hit: { top: at(vw / 2, 120), mid: at(vw / 2, vh / 2), tab1: at(vw * 0.1, vh - 30), tab2: at(vw * 0.3, vh - 30), tab5: at(vw * 0.9, vh - 30) },
        anims, alpine: typeof window.Alpine, livewire: typeof window.Livewire, sw: !!navigator.serviceWorker?.controller,
        supports: { viewTimeline: CSS.supports('animation-timeline: view()'), vt: typeof document.startViewTransition },
    };
}, label).then((d) => note('diag', d)).catch((e) => note('diagfail', String(e).slice(0, 300)));

// Misst, wie lange der Haupt-Thread blockiert ist (größte Lücke zwischen 50-ms-Takten).
const stall = (ms, label) => page.evaluate(({ ms }) => new Promise((res) => { let last = performance.now(), max = 0, gaps = []; const iv = setInterval(() => { const now = performance.now(); const g = now - last; if (g > 120) gaps.push(Math.round(g)); max = Math.max(max, g); last = now; }, 50); setTimeout(() => { clearInterval(iv); res({ maxGapMs: Math.round(max), longGaps: gaps.slice(0, 20) }); }, ms); }), { ms }).then((d) => note('stall.' + label, d)).catch((e) => note('stallfail', String(e).slice(0, 200)));

const visit = async (path, label) => {
    const t0 = Date.now();
    await page.goto(base + path, { waitUntil: 'commit' }).catch((e) => note('gotofail', String(e).slice(0, 200)));
    await page.waitForTimeout(250); await shot(label + '-250ms'); await diag(label + '-250ms');
    await page.waitForTimeout(900); await shot(label + '-1200ms'); await diag(label + '-1200ms');
    await page.waitForLoadState('load').catch(() => {}); note('loaded.' + label, Date.now() - t0);
    await stall(2500, label);
    await shot(label + '-settled'); await diag(label + '-settled');
};

// 1) Erster Besuch (Cookie-Banner offen)
await visit('/shop', 'a-erstbesuch-shop');
const essential = page.getByRole('button', { name: /Nur notwendige/i }).first();
if (await essential.isVisible().catch(() => false)) { await essential.tap().catch((e) => note('cookietapfail', String(e).slice(0, 200))); note('cookie', 'bestätigt'); }
await page.waitForTimeout(500); await shot('a-nach-cookie'); await diag('a-nach-cookie');

// 2) Wiederkehrender Besuch (Service Worker aktiv, Cookie beantwortet) – so wie auf dem Handy des Nutzers
await visit('/shop', 'b-wiederkehrend-shop');
await page.evaluate(() => window.scrollTo(0, 200)); await page.waitForTimeout(400); await shot('b-gescrollt'); await diag('b-gescrollt');
await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);

// 3) Tab-Leiste antippen: Start → Shop → Events → Shop
for (const name of ['Start', 'Shop', 'Events', 'Shop']) {
    const link = page.locator('.app-tabbar a', { hasText: name }).first();
    const t0 = Date.now();
    await link.tap({ timeout: 8000 }).catch((e) => note('tapfail.' + name, String(e).slice(0, 300)));
    await page.waitForTimeout(200); await shot('c-tap-' + name + '-200ms'); await diag('c-tap-' + name + '-200ms');
    await page.waitForTimeout(1500); await shot('c-tap-' + name + '-1700ms'); await diag('c-tap-' + name + '-1700ms');
    note('tap.' + name, { ms: Date.now() - t0, url: page.url() });
}

// 4) Startseite direkt + „In den Warenkorb“
await visit('/', 'd-start');
await page.goto(base + '/shop', { waitUntil: 'load' }).catch(() => {});
const add = page.getByRole('button', { name: /In den Warenkorb/i }).first();
if (await add.isVisible().catch(() => false)) { await add.tap().catch((e) => note('addtapfail', String(e).slice(0, 300))); await page.waitForTimeout(300); await shot('e-warenkorb-300ms'); await diag('e-warenkorb-300ms'); await page.waitForTimeout(2000); await shot('e-warenkorb-2300ms'); await diag('e-warenkorb-2300ms'); }

writeFileSync(`${out}/diag.json`, JSON.stringify(log, null, 1));
await browser.close();
