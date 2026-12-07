// K1: /api/catalogue?path=artist-albums 502'd in bursts on a signed-out cold
// load (Deezer's ~50 req / 5 s quota). Covers the route's back-off and 429,
// the missing warm-up behind the sign-in gate, and For You's honest state.
import { test, expect, start } from './fixtures.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const route = pathToFileURL(path.resolve(import.meta.dirname, '../../api/catalogue.js')).href;
function call(handler, query) {
  return new Promise(resolve => {
    const res = { headers: {}, code: 200, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, headers: this.headers, body: b }); }, end() { resolve({ code: this.code, headers: this.headers }); } };
    handler({ method: 'GET', headers: {}, query }, res);
  });
}

test('route: a Deezer quota answer is retried, then surfaces as 429 + Retry-After, never 502', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'node-side check, once');
  test.setTimeout(20000);
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } }), { status: 200 }); };
  try {
    // Playwright's loader hands a no-package .js back as CommonJS-wrapped.
    const mod = await import(route), handler = mod.default.default || mod.default;
    const r = await call(handler, { path: 'artist-albums', id: '27', include_groups: 'album' });
    expect(r.code).toBe(429);
    expect(r.headers['retry-after']).toBe('5');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(calls).toBe(3);
    // A list whose album lookups hit the quota is served, but not edge-cached for a week.
    calls = 0;
    globalThis.fetch = async u => {
      calls++;
      if (/\/artist\/\d+\/albums/.test(u)) return new Response(JSON.stringify({ data: [{ id: 1, title: 'Record', record_type: 'album', cover_xl: 'x' }] }));
      return new Response(JSON.stringify({ error: { code: 4, message: 'Quota limit exceeded' } }));
    };
    const d = await call(handler, { path: 'artist-albums', id: '28', include_groups: 'album' });
    expect(d.code).toBe(200);
    expect(d.headers['cache-control']).toBe('public, s-maxage=300');
  } finally { globalThis.fetch = real; }
});

test('signed out, nothing fetches discographies behind the sign-in screen', async ({ page }) => {
  let discographies = 0;
  page.on('request', r => { if (/path=artist-albums/.test(r.url())) discographies++; });
  await page.addInitScript(() => { window.__vinallTest = true; window.__vinallGate = true; });
  await page.goto('/');
  await expect(page.locator('#auth-modal')).toHaveClass(/open/);
  await page.waitForTimeout(4000);
  expect(discographies).toBe(0);
});

test('For You says the catalogue failed and retries, instead of "rate a few records"', async ({ page }) => {
  let fail = true;
  await page.route(/\/api\/catalogue\?/, route => {
    const p = new URL(route.request().url()).searchParams.get('path');
    if (p === 'chart-artists') return route.fulfill({ json: { items: Array.from({ length: 8 }, (_, i) => ({ id: String(500 + i), name: 'Chart ' + i })) } });
    if (fail && p === 'artist-albums') return route.fulfill({ status: 502, json: { error: { status: 502 } } });
    return route.fallback();
  });
  await start(page);
  const reports = [];
  await page.exposeFunction('__k1report', m => reports.push(m));
  await page.evaluate(() => { const r = window.reportIssue; window.reportIssue = (m, x) => { __k1report(m); return r && r(m, x); }; goToView('foryou'); });
  await expect(page.locator('#fy-feed [data-fy-retry]')).toBeVisible({ timeout: 25000 });
  await expect(page.locator('#fy-feed')).toContainText('Couldn’t reach the music catalogue');
  await expect(page.locator('#fy-feed')).not.toContainText('Rate a few records');
  expect(reports).toContain('foryou empty after catalogue failures');
  fail = false;
  await page.locator('#fy-feed [data-fy-retry]').click();
  await expect(page.locator('#fy-feed .fy-card').first()).toBeVisible({ timeout: 25000 });
});
