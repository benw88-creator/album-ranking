// VX_QUIET (1.0.2 early community): crowd counts hidden, functions kept.
import { test, expect, start } from './fixtures.mjs';

test('quiet: zero follower counts drop out and the stat row re-divides at 375', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page, { seeded: true });
  expect(await page.evaluate(() => window.VX_QUIET)).toBe(true);
  const r = await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'view-profile';
    document.body.appendChild(host);
    const one = (f, g) => {
      host.innerHTML = YouDash.html({ prof: { id: 'u', username: 'me' }, nAlbums: 12, nSongs: 3, followers: f, following: g });
      const s = host.querySelector('.yd-stats');
      // the row is Albums, Songs, [Followers], [Following], Day streak; it re-divides by data-n
      return { n: s.querySelectorAll('.yd-st').length, cols: 'repeat(' + s.dataset.n, fol: !!host.querySelector('#stat-followers'), fing: !!host.querySelector('#stat-following'), over: s.scrollWidth > s.clientWidth + 1 };
    };
    return [one(0, 0), one(4, 0), one(2, 7)];
  });
  expect(r[0]).toMatchObject({ n: 3, fol: false, fing: false, over: false });
  expect(r[0].cols).toContain('repeat(3');
  expect(r[1]).toMatchObject({ n: 4, fol: true, fing: false });
  expect(r[2]).toMatchObject({ n: 5, fol: true, fing: true });
});
