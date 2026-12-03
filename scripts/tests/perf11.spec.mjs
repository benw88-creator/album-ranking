// Before/after numbers for the 1.1 responsiveness pass. MEASURE=1 only.
// Counts the network requests a REVISIT makes, which is what a user waits on.
import { test, expect, start } from './fixtures.mjs';

const ME = '00000000-0000-4000-8000-000000000001';
test.use({ viewport: { width: 390, height: 844 } });

async function signIn(page) {
  const user = { id: ME, email: 't@example.test', aud: 'authenticated', role: 'authenticated', created_at: new Date().toISOString(), user_metadata: { age_band: 'adult' } };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => {
    const row = { id: ME, username: 'tester', top3: [], discs: 100, lifetime_xp: 100, ratings_visibility: 'public', fav_artist: { id: '42', name: 'Test Artist' } };
    return r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? row : [row] });
  });
  await page.route(/supabase\.co\/rest\/v1\/crate_feed/, r => r.fulfill({ json: Array.from({ length: 6 }, (_, i) => ({ id: 'f' + i, user_id: 'u' + i, username: 'p' + i, album_id: String(100 + i), album_name: 'Record ' + (100 + i), album_artist: 'Test Artist', album_art: '/assets/icons/icon-512.png', score: 80, created_at: new Date().toISOString() })) }));
  await page.addInitScript(u => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
  }, user);
}
function counter(page, re) { const c = { n: 0 }; page.on('request', r => { if (re.test(r.url())) c.n++; }); return c; }

test('revisit request counts', async ({ page }) => {
  test.skip(!process.env.MEASURE, 'MEASURE=1 only');
  await signIn(page);
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: Array.from({ length: 24 }, (_, i) => ({ id: String(500 + i), name: 'Chart Artist ' + (i + 1), images: [] })) } }));
  await start(page, { seeded: true });
  await page.evaluate(() => Cloud.ready);
  const out = {};

  const feed = counter(page, /rest\/v1\/crate_feed/);
  await page.evaluate(() => goToView('crate')); await page.waitForTimeout(1200);
  await page.evaluate(() => goToView('home')); await page.waitForTimeout(400);
  feed.n = 0;
  await page.evaluate(() => goToView('crate')); await page.waitForTimeout(1200);
  out.communityRevisit_feedRequests = feed.n;

  const prof = counter(page, /rest\/v1\/profiles/);
  await page.evaluate(() => goToView('home')); await page.waitForTimeout(800);
  prof.n = 0;
  await page.evaluate(() => goToView('games')); await page.waitForTimeout(300);
  await page.evaluate(() => goToView('home')); await page.waitForTimeout(800);
  out.homeRevisit_profileRequests = prof.n;

  const chart = counter(page, /chart-artists/);
  await page.evaluate(() => goToView('games')); await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => typeof window.goToView === 'function');
  const go = page.locator('#splash-cta'); if (await go.isVisible()) await go.click();
  chart.n = 0;
  const shown = await page.evaluate(async () => {
    document.getElementById('game').classList.add('open');
    const t = document.querySelector('#g-mode-seg button[data-gmode="popular"]');
    if (t) t.click();
    await new Promise(r => setTimeout(r, 30));
    const h = document.getElementById('g-popular');
    return h ? h.textContent.slice(0, 40) : 'no panel';
  });
  await page.waitForTimeout(600);
  out.popularAfterRelaunch_chartRequests = chart.n;
  out.popularAfterRelaunch_firstPaint = shown;
  console.log('MEASURE ' + JSON.stringify(out));
  expect(out).toBeTruthy();
});
