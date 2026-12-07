// Tutorial, 1.01 final pass: the streak dial keeps knob, number, reward and button in step through a drag; artists are
// a field of names (no photographs) behind ONE search field; the album step says how to reach the other records;
// the final loading screen draws nothing under its bar.
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });
const NAMES = ['Taylor Swift', 'Kendrick Lamar', 'SZA', 'Radiohead', 'Fleetwood Mac', 'Billie Eilish', 'Frank Ocean', 'Arctic Monkeys', 'Dua Lipa', 'The Weeknd', 'Little Simz', 'Björk'];

async function open(page, step, o = {}) {
  await setup(page);
  await page.addInitScript(() => { window.__onbNoFx = true; localStorage.setItem('vinall_ui2', '1'); localStorage.setItem('vinall_rights', 'deezer'); });
  await page.route(/\/api\/catalogue/, route => {
    const p = new URL(route.request().url()).searchParams.get('path');
    if (p === 'chart-artists') return route.fulfill({ json: { items: NAMES.map((n, i) => ({ id: String(500 + i), name: n, images: [{ url: '/assets/icons/icon-512.png' }] })) } });
    return route.fulfill({ status: 404, body: '{}' });
  });
  await page.goto('/?onb=2');
  await page.waitForFunction(() => window.Onb2 && window.Cloud);
  await page.evaluate(([s, o]) => { localStorage.removeItem('vinall_onb_artists_v1'); document.getElementById('onb2')?.classList.remove('open'); Onb2._preview(s, o); }, [step, o]);
}

test('streak dial: the knob follows the finger, the readout changes only past a midpoint, and everything agrees on release', async ({ page }) => {
  await open(page, 'streak', { goal: 3 });
  const dial = await page.locator('#onb2-dial').boundingBox();
  const pad = 18, y = dial.y + 20, xAt = p => dial.x + pad + (dial.width - pad * 2) * p;
  await page.mouse.move(xAt(0), y); await page.mouse.down();
  const seen = [];
  for (let i = 0; i <= 40; i++) {
    const p = i / 40;
    await page.mouse.move(xAt(p), y);
    seen.push(await page.evaluate(() => ({
      knob: +getComputedStyle(document.getElementById('onb2-knob')).getPropertyValue('--p'),
      n: document.getElementById('onb2-n').textContent, btn: document.getElementById('onb2-go').textContent.trim(),
      now: document.getElementById('onb2-dial').getAttribute('aria-valuenow')
    })).then(s => ({ ...s, p })));
  }
  for (const s of seen) {
    expect(Math.abs(s.knob - s.p), `knob at ${s.p.toFixed(3)}`).toBeLessThan(.02);                 // never snapped back mid-drag
    expect(s.btn).toBe(`Commit to ${s.n} days`);                                                  // one source of truth
    expect(s.now).toBe(s.n);
  }
  // hysteresis: a finger just past the 3/7 midpoint has not flipped yet
  expect(seen.find(s => s.p === 0.175).n).toBe('3');
  expect(seen.at(-1).n).toBe('30');
  // the readout never flips back and forth on a one-way drag
  const order = seen.map(s => s.n).filter((n, i, a) => i === 0 || n !== a[i - 1]);
  expect(order).toEqual(['3', '7', '14', '30']);
  await page.mouse.move(xAt(.6), y); await page.mouse.up();
  await expect(page.locator('#onb2-n')).toHaveText('14');
  await expect.poll(() => page.evaluate(() => +getComputedStyle(document.getElementById('onb2-knob')).getPropertyValue('--p'))).toBeCloseTo(2 / 3, 3);
  await expect(page.locator('#onb2-r')).not.toHaveText('');
});

test('artists: names only, no photographs or initials; one search field; a tap picks and unpicks', async ({ page }) => {
  await open(page, 'artists');
  await expect(page.locator('.onb2-art')).toHaveCount(NAMES.length);
  await expect(page.locator('#onb2-grid img, .onb2-art .ph, .onb2-art em')).toHaveCount(0);
  const inp = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('onb2-q')); return { bg: cs.backgroundColor, bw: cs.borderTopWidth, r: cs.borderTopLeftRadius, pl: cs.paddingLeft }; });
  expect(inp).toEqual({ bg: 'rgba(0, 0, 0, 0)', bw: '0px', r: '0px', pl: '0px' });   // the label is the capsule; the input draws none
  const box = await page.locator('.onb2-search').boundingBox(), ib = await page.locator('#onb2-q').boundingBox();
  expect(ib.y).toBeGreaterThanOrEqual(box.y); expect(ib.y + ib.height).toBeLessThanOrEqual(box.y + box.height + .5);
  expect(ib.x + ib.width).toBeLessThanOrEqual(box.x + box.width);
  const first = page.locator('.onb2-art').first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#onb2-go')).toHaveText(/1\/3/);
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  // every name carries its own colour
  const hues = await page.locator('.onb2-art').evaluateAll(els => new Set(els.map(e => e.style.getPropertyValue('--h'))).size);
  expect(hues).toBeGreaterThan(3);
});

test('final loading screen: nothing drawn under the bar, the job list still there for VoiceOver', async ({ page }) => {
  await open(page, 'welcome', { name: 'Ben', goal: 7 });
  await expect(page.locator('#onb2-bar')).toBeVisible();
  const bar = await page.locator('#onb2-bar').boundingBox();
  const below = await page.evaluate(y => [...document.querySelectorAll('#onb2 .onb2-fin *')].filter(e => {
    if (!e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return false;
    for (let a = e; a; a = a.parentElement) { const ar = a.getBoundingClientRect(); if (ar.width <= 1 || ar.height <= 1) return false; }   // inside a visually-hidden box
    const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.top > y;
  }).map(e => e.textContent.trim()), bar.y + bar.height);
  expect(below).toEqual([]);
  await expect(page.locator('#onb2-jobs li')).not.toHaveCount(0);
});
