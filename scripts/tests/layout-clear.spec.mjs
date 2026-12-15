// 1.0.2 app shell: on every page the floating nav shows on, the page's last piece of
// content can be scrolled completely clear of the nav (and of the home indicator),
// at 375x667, 390x844 and 430x932, with and without a simulated 34px bottom inset.
import { test, expect, start } from './fixtures.mjs';
import { setup } from './ios-setup.mjs';
import { insets } from './safe-area.mjs';

const PAGES = ['home', 'profile', 'games', 'albums', 'songs', 'liked', 'rate', 'about', 'favourites', 'achievements', 'passport', 'rewards', 'people', 'yourmusic', 'lists', 'artist'];
const SIZES = [[375, 667], [390, 844], [430, 932]];

async function measure(page) {
  return page.evaluate(async () => {
    const se = document.scrollingElement;
    for (let i = 0; i < 3; i++) { se.scrollTo({ top: se.scrollHeight, behavior: 'instant' }); window.dispatchEvent(new Event('scroll')); await new Promise(r => setTimeout(r, 220)); }
    const nav = document.querySelector('nav.modes');
    const nr = nav.getBoundingClientRect();
    const navOn = getComputedStyle(nav).display !== 'none' && +getComputedStyle(nav).opacity > 0.1 && nr.height > 0;
    const view = document.querySelector('[id^="view-"]:not([style*="display: none"]).active, #view-' + document.body.dataset.section);
    const sel = 'button, a, img, input, h1, h2, h3, h4, p, li, [role=button], .cal-hc, .inf-card';
    let low = null, lowB = -1;
    for (const el of document.querySelectorAll(sel)) {
      if (!view || !view.contains(el) && !(document.getElementById('u2-home') || {}).contains?.(el)) continue;
      if (el.closest('nav.modes, .modal, [aria-hidden="true"], .u2-rest')) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity < 0.05 || cs.position === 'fixed') continue;
      const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight + 2000) continue;
      let bot = r.bottom;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a); if (o.overflow !== 'visible' || o.overflowY !== 'visible') bot = Math.min(bot, a.getBoundingClientRect().bottom); }
      if (bot - r.top < 4) continue;
      if (bot > lowB) { lowB = bot; low = (el.id || el.className || el.tagName).toString().slice(0, 40); }
    }
    const locked = se.scrollHeight > innerHeight + 2 && [document.documentElement, document.body].some(e => getComputedStyle(e).overflowY === 'hidden');
    return { locked, navOn, navTop: Math.round(nr.top), lowB: Math.round(lowB), low, vh: innerHeight };
  });
}

for (const sab of [0, 34]) for (const [w, h] of SIZES) {
  test(`every page clears the nav at ${w}x${h}, inset ${sab}`, async ({ page }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: w, height: h });
    await setup(page);
    await start(page);
    await page.waitForTimeout(800);
    const navTop = await insets(page, sab ? 47 : 20, sab);
    expect(navTop).toBe(h - 8 - 66 - sab); // the simulated inset really moved the nav
    const bad = [];
    for (const p of PAGES) {
      const ok = await page.evaluate(p => { try { goToView(p); return document.body.dataset.section === p; } catch { return false; } }, p);
      if (!ok) continue;
      await page.waitForTimeout(450);
      const m = await measure(page);
      if (m.navOn && m.lowB > m.navTop - 8) bad.push(`${p}: ${m.low} ends ${m.lowB}, nav top ${m.navTop}`);
      if (m.locked) bad.push(`${p}: page overflows but cannot be scrolled by touch`);
      if (!m.navOn && m.lowB > m.vh - sab) bad.push(`${p}: ${m.low} under the home indicator`);
      const over = await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
      if (over > 1) bad.push(`${p}: ${over}px horizontal overflow`);
    }
    if (bad.length) console.log('LAYOUT', w, h, sab, JSON.stringify(bad, null, 1));
    expect(bad).toEqual([]);
  });
}
