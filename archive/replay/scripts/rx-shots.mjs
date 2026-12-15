// Replay visual pass: every stage, settled, at iPhone sizes, with an emulated
// safe area (headless WebKit reports zero insets).
// PORT=<port> OUT=<dir> [SIZES=375x667,390x844,430x932] [ONLY=minutes,genres] node scripts/rx-shots.mjs
import { webkit } from 'playwright';
import fs from 'node:fs';
const PORT = process.env.PORT || 4173, OUT = process.env.OUT || '/tmp/rx-shots';
const SIZES = (process.env.SIZES || '375x667,390x844,430x932').split(',').map((s) => s.split('x').map(Number));
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
fs.mkdirSync(OUT, { recursive: true });
const SETTLE = { intro: 3200, minutes: 7200, genres: 4200, critic: 600, albums: 600, songs: 600, verdict: 2000, universe: 3600, eras: 1200, world: 4200, dna: 4000, know: 2600, golden: 3200, summary: 2500 };
const browser = await webkit.launch();
const report = [];
for (const [w, h] of SIZES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((h) => { const st = document.createElement('style'); st.textContent = '#rx{--st:' + (h > 700 ? 47 : 20) + 'px;--sb:' + (h > 700 ? 34 : 0) + 'px}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); }, h);
  await page.goto(`http://127.0.0.1:${PORT}/replay.html`);
  await page.waitForFunction(() => window.RxReplay && window.RxReplay._state());
  const pages = (await page.evaluate(() => RxReplay._state().pages));
  for (const id of pages) {
    if (ONLY && !ONLY.includes(id)) continue;
    await page.evaluate((id) => RxReplay.go(id), id);
    await page.waitForTimeout(SETTLE[id] || 2000);
    const tag = `${w}x${h}-${String(pages.indexOf(id) + 1).padStart(2, '0')}-${id}`;
    if (['critic', 'albums', 'songs'].includes(id)) {
      await page.screenshot({ path: `${OUT}/${tag}-a.png` });
      if (id === 'critic') { await page.locator('#rx .rx-range').last().fill('78'); await page.locator('#rx .rx-p:last-child .rx-wait').click(); await page.waitForTimeout(3200); }
      else {
        const want = id === 'albums' ? 3 : 5;
        const picks = page.locator('#rx .rx-p:last-child .rxg-pick');
        for (let k = 0; k < want; k++) await picks.nth(k).click();
        await page.screenshot({ path: `${OUT}/${tag}-b.png` });
        await page.locator('#rx .rx-p:last-child .rx-wait').click(); await page.waitForTimeout(id === 'albums' ? 5400 : 6000);
      }
    }
    if (id === 'verdict') { for (let k = 0; k < 3; k++) { await page.screenshot({ path: `${OUT}/${tag}-${k}.png` }); await page.evaluate(() => RxReplay._next()); await page.waitForTimeout(900); } await page.waitForTimeout(800); }
    if (id === 'eras') { await page.screenshot({ path: `${OUT}/${tag}-0.png` }); await page.evaluate(() => RxReplay._next()); await page.waitForTimeout(1200); }
    const over = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight, out = [];
      document.querySelectorAll('#rx .rx-p:last-child *').forEach((el) => {
        if (el.closest('canvas, .rxi-names, .rxi-beam, .rxe-wash, .rxgr-spot, .rx-sl-mark, .rxe-ch:not(.on), .rxv-case:not(.on), .rxd-scan, [hidden], .rxu-cv, .rxwp-gl, .rxh-grooves')) return;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity === 0) return;
        if (r.right > W + 1 || r.left < -1 || r.bottom > H + 1) out.push((typeof el.className === 'string' ? el.className : el.tagName).slice(0, 40) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + ' b' + Math.round(r.bottom));
        // text clipped inside its own box
        if ((el.scrollWidth > el.clientWidth + 2) && cs.overflow === 'visible' && el.children.length === 0 && el.textContent.trim()) out.push('wide-text ' + (el.className || el.tagName) + ' ' + el.textContent.slice(0, 20));
      });
      return out.slice(0, 6);
    });
    if (over.length) report.push(`${w}x${h} ${id}: ${over.join(' | ')}`);
    await page.screenshot({ path: `${OUT}/${tag}.png` });
  }
  if (errs.length) report.push(`${w}x${h} errors: ${errs.slice(0, 5).join(' | ')}`);
  await page.close();
}
await browser.close();
console.log(report.length ? report.join('\n') : 'no overflow, no errors');
