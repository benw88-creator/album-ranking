import { test, expect, start } from './fixtures.mjs';

// SEARCH RECALL ON THE iPHONE PATH (2026-12-07), against LIVE Apple: LIVE_APPLE=1, WebKit.
// The app is made to believe it is the native build (Native.on, Rights ON) with Capacitor's
// CapacitorHttp registered, so name searches leave through nativeSearch() -> nativePromise exactly
// as on the phone (here forwarded to Node's fetch with the app's URLSession User-Agent, VINALL/1.01:
// WebKit's own iPhone UA gets Apple's 301 to musics://, the very failure the native transport avoids);
// lookups use the page's fetch as on the phone. VINALL's own API
// is refused (Native.api is the production host; never touched from Lab tests).
// Checks: a partial artist name finds that artist's records, an artist + title still being typed
// finds the title, a niche artist + title stays first, and each query costs at most one search
// plus one expansion lookup (album search: two searches).
test.skip(!process.env.LIVE_APPLE, 'live Apple: set LIVE_APPLE=1');
test.describe.configure({ mode: 'serial' });

async function boot(page) {
  await page.exposeFunction('__nativeGet', async (url) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'VINALL/1.01', Accept: 'application/json' } });
    return { status: r.status, data: r.status === 200 ? await r.json() : null };
  });
  await page.addInitScript(() => {
    window.__search = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', platform: 'ios', Plugins: {},
      PluginHeaders: [{ name: 'CapacitorHttp' }], nativeCallback: () => {}, addListener: () => ({ remove() {} }),
      nativePromise: (plugin, method, o) => {
        if (plugin !== 'CapacitorHttp') return Promise.reject(new Error('no native in tests'));
        window.__search.push(o.url);
        return window.__nativeGet(o.url);
      } };
  });
  await page.route(/^https:\/\/(www\.)?vinall\.xyz/, (r) => r.fulfill({ status: 503, json: {} }));
  await page.route(/^https:\/\/itunes\.apple\.com\/lookup\?/, (r) => r.continue());   // the fixtures stub every other origin; lookups are live
  await start(page);
  expect(await page.evaluate(() => [Native.on, Rights.ON])).toEqual([true, true]);
  await page.evaluate(() => goToView('rate'));
  await expect(page.locator('#search-input')).toBeEnabled();
}
async function search(page, kind, q) {
  await page.locator(`#search-seg [data-stype="${kind}"]`).click();
  const s0 = await page.evaluate(() => window.__search.length), e0 = await page.evaluate(() => Rights._q().expand);
  const rows = page.locator(kind === 'track' ? '#suggestions .suggestion.is-song' : '#suggestions .suggestion');
  const first = () => rows.first().textContent({ timeout: 500 }).catch(() => '');
  const prev = await first();
  await page.locator('#search-input').fill(q);
  await expect.poll(first, { timeout: 20000 }).not.toBe(prev);   // this query's answer, not the last one's
  await page.waitForTimeout(400);
  const top = await rows.evaluateAll((els) => els.slice(0, 3).map((e) => [e.querySelector('.s-name')?.textContent || '', e.querySelector('.s-artist')?.textContent || '']));
  const searches = (await page.evaluate(() => window.__search)).slice(s0).filter((u) => new URL(u).searchParams.get('term') === q);   // not background name resolution
  const looked = (await page.evaluate(() => Rights._q().expand)) - e0;   // apple.js expansion lookups (the rest are rows' own sleeves/tracklists)
  console.log(`${kind} "${q}": ${searches.length} search(es), ${looked} expansion lookup(s); top: ${top.map((t) => t.join(' / ')).join(' | ')}`);
  for (const u of searches) expect(u).toMatch(/^https:\/\/itunes\.apple\.com\/search\?/);
  expect(searches.length).toBeLessThanOrEqual(kind === 'track' ? 1 : 2);
  expect(looked).toBeLessThanOrEqual(1);
  return top;
}

test('partial names and titles being typed find the popular record; niche artist + title still first', async ({ page }) => {
  test.setTimeout(150000);
  await boot(page);
  expect((await search(page, 'track', 'radioh'))[0][1]).toMatch(/^Radiohead/);
  expect((await search(page, 'track', 'frank ocean nik'))[0]).toEqual([expect.stringMatching(/^Nikes/), expect.stringMatching(/^Frank Ocean/)]);
  expect((await search(page, 'track', 'twilight sad sick'))[0]).toEqual([expect.stringMatching(/^Sick$/), expect.stringMatching(/Twilight Sad/)]);
  expect((await search(page, 'album', 'arctic monk'))[0][1]).toMatch(/^Arctic Monkeys/);
  expect((await search(page, 'album', 'twilight sad no one can ever know'))[0][0]).toMatch(/^No One Can Ever Know/);
});
