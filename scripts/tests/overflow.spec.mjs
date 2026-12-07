import { test, expect, start } from './fixtures.mjs';
// Nothing on a phone may scroll or spill sideways: not the page in any view,
// and not the content of any game sheet (2026-10-21, Cover Fire and friends).
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

function spill() {
  const W = document.documentElement.clientWidth;
  const out = [];
  if (document.scrollingElement.scrollWidth > W + 1) out.push('page ' + document.scrollingElement.scrollWidth);
  // html/body clip sideways overflow (overflow-x: clip), so scrollWidth above can never see a
  // spill: also name any visible element in the open view that runs past the screen edge and is
  // not inside something that scrolls or clips it on purpose (chip rails, drawers).
  // offsetParent is null for a fixed view (The Crate drawer), so ask the style, not offsetParent
  const view = [...document.querySelectorAll('.view, section[id^="view-"]')].find(v => { const c = getComputedStyle(v); return c.display !== 'none' && c.visibility !== 'hidden' && (v.offsetParent || c.position === 'fixed'); });
  const held = n => { for (let a = n.parentElement; a && a !== view && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); if (c.overflowX !== 'visible' || c.position === 'fixed') return true; } return false; };
  if (view) view.querySelectorAll('*').forEach(n => {
    const r = n.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= W + 1 || r.left >= W) return;
    const c = getComputedStyle(n);
    if (c.position === 'fixed' || c.visibility === 'hidden' || held(n)) return;
    out.push(view.id + ' ' + (n.id ? '#' + n.id : n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0]) + ' right=' + Math.round(r.right));
  });
  document.querySelectorAll('.modal.open .modal-panel').forEach(p => {
    if (p.scrollWidth > p.clientWidth + 1) {
      // Name the widest child so a failure says where to look.
      let worst = null, wr = 0;
      p.querySelectorAll('*').forEach(n => { const r = n.getBoundingClientRect(); if (r.width && r.right > wr && getComputedStyle(n).position !== 'fixed') { wr = r.right; worst = n; } });
      out.push(p.parentElement.id + ' ' + p.scrollWidth + '>' + p.clientWidth + ' ' + (worst ? (worst.id || worst.className) : ''));
    }
  });
  return out;
}

const OLD_VIEWS = ['home', 'crate', 'albums', 'songs', 'foryou', 'games', 'collection', 'rewards', 'profile'];
// UI2 (default on the Lab host, so what Lab users see) gets every place and pushed page.
const U2_VIEWS = [...OLD_VIEWS, 'liked', 'choice', 'people', 'rate', 'wars', 'achievements', 'grooves', 'replay', 'about', 'yourmusic', 'passport'];
const ui2 = page => page.addInitScript(() => localStorage.setItem('vinall_ui2', '1'));

for (const [label, views, pre] of [['', OLD_VIEWS, null], [' (UI2)', U2_VIEWS, ui2]]) {
  test('no view spills sideways at 375px' + label, async ({ page }) => {
    if (pre) await pre(page);
    await start(page, { seeded: true });
    if (pre) expect(await page.evaluate(() => document.documentElement.classList.contains('u2'))).toBe(true);
    for (const mode of views) {
      await page.evaluate(m => window.goToView(m), mode);
      await page.waitForTimeout(350);
      expect(await page.evaluate(spill), mode).toEqual([]);
    }
  });

  test('no game sheet spills sideways at 375px' + label, async ({ page }) => {
    if (pre) await pre(page);
    await start(page, { seeded: true });
    for (const open of ['openEarworm', 'openDailyDrop', 'openAlbumBlitz', 'openHigherLower']) {
      await page.evaluate(fn => window[fn] && window[fn](), open);
      await page.waitForTimeout(500);
      expect(await page.evaluate(spill), open).toEqual([]);
      await page.keyboard.press('Escape');
      await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
    }
  });
}
