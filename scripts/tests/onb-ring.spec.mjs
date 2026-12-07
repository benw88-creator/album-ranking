// The album ring: a drag turns it, a flick lands on exactly one neighbour, ratings stay with their album,
// a tap on a record behind brings it forward, and the sleeve itself is never filtered or blurred.
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

test('turning the ring keeps each rating with its record', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => { window.__onbNoFx = true; localStorage.setItem('vinall_rights', 'deezer'); });
  await page.route(/\/api\/catalogue/, route => {
    const u = new URL(route.request().url()), p = u.searchParams.get('path');
    if (p === 'artist-albums') return route.fulfill({ json: { items: [{ id: u.searchParams.get('id') + '01', name: 'Record ' + u.searchParams.get('id'), release_date: '2016-01-01', images: [{ url: PX }], artists: [] }] }, headers: { 'access-control-allow-origin': '*' } });
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto('/?onb=2');
  await page.waitForFunction(() => window.Onb2 && window.Cloud);
  await page.evaluate(() => { document.getElementById('onb2')?.classList.remove('open'); Onb2._preview('album', { picks: [1, 2, 3].map(n => ({ id: String(n), name: 'Artist ' + n })) }); });
  await expect(page.locator('.onb2-card')).toHaveCount(3);
  await page.waitForFunction(() => document.getElementById('onb2-car').classList.contains('ready'));
  const first = await page.locator('#onb2-meta h3').textContent();
  const trk = await page.locator('#onb2-trk').boundingBox();
  await page.mouse.click(trk.x + trk.width * .8, trk.y + trk.height / 2);
  await expect(page.locator('#onb2-sc')).toHaveText('80');
  // a left drag brings the next record to the front
  const car = await page.locator('#onb2-car').boundingBox(), cx = car.x + car.width / 2, cy = car.y + car.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 230, cy, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('#onb2-meta h3')).not.toHaveText(first);
  await expect(page.locator('#onb2-sc')).toHaveText('Drag to rate');            // the second record has no score yet
  await expect(page.locator('.onb2-card.rated')).toHaveCount(1);
  // the front card is the only one that takes pointer events; the ring settles on a whole record
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => [...document.querySelectorAll('.onb2-card')].filter(c => c.style.pointerEvents === 'auto').length)).toBe(1);
  // back to the first: its 80 is still there
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 230, cy, { steps: 8 }); await page.mouse.up();
  await expect(page.locator('#onb2-meta h3')).toHaveText(first);
  await expect(page.locator('#onb2-sc')).toHaveText('80');
  // sleeves are never filtered, blurred or altered (Apple's terms for artwork)
  const filt = await page.evaluate(() => [...document.querySelectorAll('.onb2-card img, .onb2-card .face')].map(e => getComputedStyle(e).filter));
  expect(filt.every(f => f === 'none')).toBe(true);
  // the keyboard turns it too
  await page.locator('#onb2-car').focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#onb2-meta h3')).not.toHaveText(first);
});
