// The iPhone audit (Lab, 2026-11-19): every place and sheet of the Apple build
// (Rights.ON), signed in with a real-sized crate, at the three iPhone widths
// App Review uses — 375×667 (SE, the tightest), 390×844 and 430×932. Each
// screen must not spill sideways and no visible control may sit off the right
// edge. SHOTS=<dir> also writes a screenshot of every screen for a human look.
import { test, expect, start } from './fixtures.mjs';
import path from 'node:path';

const SHOTS = process.env.SHOTS;
import { setup } from './ios-setup.mjs';

// Sideways spill, and visible controls whose box runs off the right edge
// (anything inside a sideways scroller is meant to).
function problems() {
  const W = document.documentElement.clientWidth, out = [];
  if (document.scrollingElement.scrollWidth > W + 1) out.push('page scrolls sideways (' + document.scrollingElement.scrollWidth + ')');
  document.querySelectorAll('.modal.open .modal-panel').forEach(p => { if (p.scrollWidth > p.clientWidth + 1) out.push((p.parentElement.id || 'sheet') + ' spills ' + p.scrollWidth + '>' + p.clientWidth); });
  const inScroller = n => { for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o !== 'visible') return true; } return false; };
  document.querySelectorAll('button, a, input, [role="tab"]').forEach(n => {
    if (n.closest('.activity:not(.open)')) return;   // a closed drawer waits off-screen on purpose
    const r = n.getBoundingClientRect(), cs = getComputedStyle(n);
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return;
    if (r.bottom < 0 || r.top > innerHeight) return;
    if ((r.right > W + 1 || r.left < -1) && !inScroller(n)) out.push('off-screen: ' + (n.id || n.className || n.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  });
  return out;
}

const VIEWS = ['home', 'foryou', 'rate', 'crate', 'albums', 'songs', 'liked', 'choice', 'games', 'wars', 'collection', 'rewards', 'achievements',
  'profile', 'people', 'grooves', 'replay', 'about', 'yourmusic', 'passport', 'pro'];
const SHEETS = [
  ['settings', () => window.openSettings && openSettings()],
  ['earworm', () => window.openEarworm && openEarworm()],
  ['dailydrop', () => window.openDailyDrop && openDailyDrop()],
  ['coverfire', () => window.openAlbumBlitz && openAlbumBlitz()],
  ['higherlower', () => window.openHigherLower && openHigherLower()],
  ['bidwar', () => window.openBidWar && openBidWar()],
  ['rocketrun', () => window.RocketRunHost && RocketRunHost.open()],
  ['charades', () => { const c = document.getElementById('charades-card'); if (c) c.click(); }],
  ['album', () => window.openAlbum && openAlbum({ id: 'am1000', name: 'Blonde', artist: 'Frank Ocean', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/x.jpg/100x100bb.jpg' })]
];

for (const [w, h, tag] of [[375, 667, 'se'], [390, 844, '15'], [430, 932, 'max']]) {
  test.describe('iPhone ' + tag, () => {
    test.use({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
    test('every place and sheet fits ' + w + '×' + h, async ({ page }) => {
      test.setTimeout(180000);
      await setup(page);
      await start(page);
      await page.evaluate(() => Cloud.ready);
      const found = {};
      const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + '-' + name + '.png') }); };
      for (const v of VIEWS) {
        await page.evaluate(m => window.goToView(m), v);
        await page.waitForTimeout(700);
        const p = await page.evaluate(problems); if (p.length) found[v] = p;
        await shot(v);
      }
      await page.evaluate(m => window.goToView(m), 'games');
      for (const [name, fn] of SHEETS) {
        await page.evaluate(fn);
        await page.waitForTimeout(900);
        const p = await page.evaluate(problems); if (p.length) found[name] = p;
        await shot('sheet-' + name);
        await page.keyboard.press('Escape');
        await page.evaluate(() => { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); if (window.RocketRunHost) try { RocketRunHost.close(); } catch (e) {} });
        await page.waitForTimeout(250);
      }
      expect(found).toEqual({});
    });
  });
}
