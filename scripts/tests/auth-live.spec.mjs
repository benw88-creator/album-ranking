// LAB ONLY, LIVE (1.0.2 final): the real sign-in screen against Lab Supabase Auth + real email.
// LAB_ACCOUNTS=<the KEEP file written by scripts/lab-otp-live.mjs, outside the repo>.
// 1) a kept confirmed account signs in through the screen and is still signed in after a reload;
// 2) a brand-new account signs up through the screen, gets its code by email, enters it, lands in the app.
import { test, expect } from '@playwright/test';   // not fixtures.mjs: it mocks every supabase.co call
import fs from 'node:fs';
test.skip(!process.env.LAB_ACCOUNTS, 'set LAB_ACCOUNTS=<file outside the repo>');
test.describe.configure({ mode: 'serial' });
// The signed-in user id, from Supabase's stored session (the app keeps `user` in a closure).
const SID = () => { window.sid = () => { try { const k = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k)); return k && JSON.parse(localStorage.getItem(k)).user.id; } catch (e) { return null; } }; };

const signedIn = async (page) => {
  await page.waitForFunction(() => !!sid(), null, { timeout: 30000 });
  // A first sign-in asks the age band (AgeCheck): a test account is an adult.
  const adult = page.getByRole('button', { name: '18 or over' });
  // It opens once the profile has been read, a few seconds after the session.
  try { await adult.waitFor({ state: 'visible', timeout: 10000 }); await adult.click(); } catch (e) {}
};
async function openEmail(page) {
  await page.goto('/');
  await expect(page.locator('#auth-modal')).toBeVisible({ timeout: 15000 });
  if (await page.locator('#auth-email-open').isVisible()) await page.locator('#auth-email-open').click();
  await expect(page.locator('#auth-email')).toBeVisible();
}

test('kept account: sign in on the screen, still signed in after a reload', async ({ page }) => {
  test.setTimeout(90000);
  await page.addInitScript(SID);
  const { accounts } = JSON.parse(fs.readFileSync(process.env.LAB_ACCOUNTS, 'utf8'));
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await openEmail(page);
  if ((await page.locator('#auth-toggle').textContent()) !== 'Create an account') await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill(accounts[0].email);
  await page.locator('#auth-pass').fill(accounts[0].password);
  const t0 = Date.now();
  await page.locator('#auth-submit').click();
  await signedIn(page);
  console.log('signed in after', Date.now() - t0, 'ms');
  const id = await page.evaluate(() => sid());
  await page.reload();
  await page.waitForFunction(() => !!sid(), null, { timeout: 20000 });
  expect(await page.evaluate(() => sid())).toBe(id);
  expect(await page.evaluate(() => document.documentElement.className)).toMatch(/vx-session/);
  expect(errs).toEqual([]);
});

test('new account: sign up on the screen, code from the email, into the app', async ({ page }) => {
  test.setTimeout(150000);
  await page.addInitScript(SID);
  const mt = async (p, o = {}, tok) => (await fetch('https://api.mail.tm' + p, { ...o, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) } })).json();
  const dom = (await mt('/domains'))['hydra:member'][0].domain, rnd = Math.random().toString(36).slice(2, 10);
  const address = `vinall-lab-${rnd}@${dom}`, ipw = 'Pw-' + rnd + 'xZ9';
  await mt('/accounts', { method: 'POST', body: JSON.stringify({ address, password: ipw }) });
  const { token } = await mt('/token', { method: 'POST', body: JSON.stringify({ address, password: ipw }) });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await openEmail(page);
  if ((await page.locator('#auth-toggle').textContent()) !== 'Log in') await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill(address);
  await page.locator('#auth-pass').fill('Lab-' + rnd + '-5W');
  await page.locator('#auth-submit').click();
  await expect(page.locator('#auth-code')).toBeVisible({ timeout: 20000 });
  let code = null;
  for (let i = 0; i < 30 && !code; i++) {
    const l = (await mt('/messages', {}, token))['hydra:member'] || [];
    if (l.length) { const m = await mt('/messages/' + l[0].id, {}, token); code = ((m.subject + ' ' + m.text).match(/\b(\d{6})\b/) || [])[1]; }
    else await page.waitForTimeout(2500);
  }
  expect(code).toMatch(/^\d{6}$/);
  await page.locator('#auth-code').fill(code);
  if (await page.locator('#auth-code-box button[type="submit"], #auth-view-code .auth-submit').first().isVisible().catch(() => false)) await page.locator('#auth-code-box button[type="submit"], #auth-view-code .auth-submit').first().click().catch(() => {});
  await page.waitForFunction(() => !!sid(), null, { timeout: 30000 });
  console.log('NEW LAB TEST USER (delete in Lab):', address);
  expect(errs).toEqual([]);
});

// 3) Spotify import through the real sheet, signed in as the second kept account (a first import), with files in both of
// Spotify's export formats (Account data: YourLibrary + StreamingHistory_music; Extended:
// Streaming_History_Audio_*). Real matching against the live catalogue. Not a person's real export.
test('Spotify import: both export formats, matched and brought in', async ({ page }) => {
  test.setTimeout(180000);
  // The local server has no /api: the deployed Lab routes answer (matching needs /api/catalogue?path=spotify-match).
  await page.route(/^http:\/\/127\.0\.0\.1:\d+\/api\/catalogue\?path=spotify-match/, async (route) => {
    const u = new URL(route.request().url());
    for (let i = 0; i < 3; i++) {
      try { return await route.fulfill({ response: await route.fetch({ url: 'https://vinall-lab.vercel.app' + u.pathname + u.search }) }); }
      catch (e) { if (i === 2) return route.fulfill({ status: 502, body: '' }); }
    }
  });
  const { accounts } = JSON.parse(fs.readFileSync(process.env.LAB_ACCOUNTS, 'utf8'));
  await page.addInitScript(SID);
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await openEmail(page);
  if ((await page.locator('#auth-toggle').textContent()) !== 'Create an account') await page.locator('#auth-toggle').click();
  await page.locator('#auth-email').fill(accounts[1].email);
  await page.locator('#auth-pass').fill(accounts[1].password);
  await page.locator('#auth-submit').click();
  await signedIn(page);
  const songs = [['Radiohead', 'Karma Police', 'OK Computer'], ['Frank Ocean', 'Nikes', 'Blonde'], ['The Strokes', 'Last Nite', 'Is This It'],
    ['Daft Punk', 'One More Time', 'Discovery'], ['Kate Bush', 'Running Up That Hill (A Deal With God)', 'Hounds of Love'], ['Arctic Monkeys', 'Do I Wanna Know?', 'AM']];
  const lib = { tracks: songs.map(([a, t, al], i) => ({ artist: a, album: al, track: t, uri: 'spotify:track:VinallLabTestTrack0000' + i })),
    albums: songs.slice(0, 3).map(([a, , al], i) => ({ artist: a, album: al, uri: 'spotify:album:VinallLabTestAlbum0000' + i })) };
  const basic = songs.flatMap(([a, t], i) => [0, 1, 2].map(k => ({ endTime: `2026-11-${10 + i} 2${k}:00`, artistName: a, trackName: t, msPlayed: 180000 })));
  const ext = songs.map(([a, t, al], i) => ({ ts: `2026-10-0${i + 1}T20:00:00Z`, ms_played: 200000, master_metadata_track_name: t, master_metadata_album_artist_name: a, master_metadata_album_album_name: al, spotify_track_uri: 'spotify:track:VinallLabTestTrack0000' + i }));
  await page.evaluate(() => SpotifyBridge.open());
  await expect(page.locator('#sp-file')).toBeAttached({ timeout: 10000 });
  await page.locator('#sp-file').setInputFiles([
    { name: 'YourLibrary.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lib)) },
    { name: 'StreamingHistory_music_0.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(basic)) },
    { name: 'Streaming_History_Audio_2026.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ext)) }]);
  await expect(page.locator('[data-sp="start"]')).toBeVisible({ timeout: 15000 });
  const t0 = Date.now();
  await page.locator('[data-sp="start"]').click();
  // Records with several close editions come back for review: take the first (closest) one each time.
  let reviewed = 0;
  while (Date.now() - t0 < 150000) {
    if (/Your Spotify is in/i.test(await page.locator('#sp-modal').innerText().catch(() => ''))) break;
    const o = page.locator('#sp-modal .sp-rv-o[data-pick="0"]');
    if (await o.isVisible().catch(() => false)) { await o.click(); reviewed++; }
    await page.waitForTimeout(300);
  }
  console.log('reviewed', reviewed);
  const txt = (await page.locator('#sp-modal').innerText()).replace(/\s+/g, ' ').slice(0, 400);
  console.log('Spotify import finished after', Date.now() - t0, 'ms:', txt);
  const m = txt.match(/(\d+) records? not on/);
  expect(m ? +m[1] : 0).toBeLessThanOrEqual(2);   // 9 well-known records: nearly all should match
  expect(errs).toEqual([]);
});
