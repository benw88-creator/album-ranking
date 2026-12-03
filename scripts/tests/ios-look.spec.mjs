// LOOK=<dir>: screenshots of the main places and sheets of the Apple build at
// 390x844 (WebKit), for a visual review of the Apple-style pass. Skipped
// unless LOOK is set. The checks themselves live in ios-audit.spec.mjs.
import { test, start } from './fixtures.mjs';
import path from 'node:path';
import { setup } from './ios-setup.mjs';

const LOOK = process.env.LOOK;
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

test('look: places and sheets at 390x844', async ({ page }) => {
  test.skip(!LOOK, 'set LOOK=<dir>');
  test.setTimeout(240000);
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: [{ id: 'am7', name: 'Frank Ocean', images: [] }, { id: 'am8', name: 'SZA', images: [] }] } }));
  await setup(page);
  // A coloured sleeve (sage, like the canvas's), so the album wash has a colour to take.
  const sharp = (await import('sharp')).default;
  const sleeve = await sharp({ create: { width: 600, height: 600, channels: 3, background: '#9aa695' } })
    .composite([{ input: Buffer.from('<svg width="600" height="600"><radialGradient id="g" cx="62%" cy="38%" r="60%"><stop offset="0" stop-color="#eef0e6"/><stop offset=".5" stop-color="#c9d0c1"/><stop offset="1" stop-color="#8f9a88"/></radialGradient><rect width="600" height="600" fill="url(#g)"/><rect x="348" width="2" height="600" fill="#1e221c" opacity=".55"/></svg>') }])
    .png().toBuffer();
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ body: sleeve, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }));
  await start(page);
  await page.evaluate(() => Cloud.ready);
  const only = (process.env.LOOK_ONLY || '').split(',').filter(Boolean);
  const want = n => !only.length || only.includes(n);
  const shot = n => page.screenshot({ path: path.join(LOOK, n + '.png') });
  for (const v of ['home', 'foryou', 'rate', 'games', 'profile', 'albums', 'rewards', 'about', 'choice', 'crate']) {
    if (!want(v)) continue;
    await page.evaluate(m => window.goToView(m), v);
    await page.waitForTimeout(v === 'foryou' ? 2500 : 900);
    await shot(v);
  }
  const sheets = [
    ['album', () => openAlbum({ id: 'am1000', name: 'Blonde', artist: 'Frank Ocean', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/x.jpg/100x100bb.jpg' })],
    ['ratesheet', () => window.RateSheet && RateSheet.open({ id: 'am1000', name: 'Blonde', artist: 'Frank Ocean', art: 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/x.jpg/100x100bb.jpg' })],
    ['settings', () => openSettings()],
    ['coverfire', () => openAlbumBlitz()]
  ];
  for (const [n, fn] of sheets) {
    if (!want(n)) continue;
    await page.evaluate(m => window.goToView(m), 'games');
    await page.evaluate(fn);
    await page.waitForTimeout(1200);
    await shot('sheet-' + n);
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')));
    await page.waitForTimeout(300);
  }
});

// For You with a feed in it (website build, mocked chart and previews).
test.describe('look: For You', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test('for you', async ({ page }) => {
    test.skip(!LOOK, 'set LOOK=<dir>');
    await page.route(/chart-artists/, r => r.fulfill({ json: { items: [501, 502, 503].map(id => ({ id: String(id), name: 'Artist ' + id, images: [] })) } }));
    await page.route(/\/api\/catalogue/, r => {
      const u = new URL(r.request().url());
      if (u.searchParams.get('path') !== 'artist-albums') return r.fallback();
      const aid = u.searchParams.get('id');
      return r.fulfill({ json: { items: Array.from({ length: 3 }, (_, n) => ({ id: aid + n, name: 'Record ' + aid + '-' + n, album_type: 'album', release_date: '2016-01-01', images: [{ url: '/assets/icons/icon-512.png' }] })) } });
    });
    await page.route(/\/api\/preview/, r => r.fulfill({ json: { cover: '/assets/icons/icon-512.png', tracks: Array.from({ length: 6 }, (_, i) => ({ title: 'Pink + White ' + i, artist: 'x', duration: 180, preview: '/test-preview.wav', rank: 900 - i })) } }));
    await start(page);
    await page.evaluate(() => goToView('foryou'));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(LOOK, 'foryou-feed.png') });
  });
});
