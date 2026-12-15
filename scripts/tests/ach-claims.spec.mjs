// Achievements claims 1.0.2. The Supabase client is replaced in the page by a
// fake whose `wallet_claim_milestone` answers as the Lab function does (ok /
// already with claimed_as / the daily-cap error / no answer at all). The real
// SQL is exercised against Lab by scripts/sql-checks/comp-claims.sql.
//
// The crate is the owner's real Lab crate for Malcolm Todd: rated under the
// Spotify-era id, the Deezer id, and once with no id at all.
import { test, expect, start, settled } from './fixtures.mjs';
import fs from 'node:fs';

const SHOTS = process.env.SHOTS || '';
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await settled(page); await card(page).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }

const ME = '00000000-0000-0000-0000-0000000000a1';
const SP = '7eKkW1zo5uzW8kUntiiBvz', DZ = '193142737';
const CRATE = {
  '479290625': { id: '479290625', name: 'Demos Before Prom', artist: 'Malcolm Todd', artistId: DZ, score: 97 },
  '567736181': { id: '567736181', name: 'Sweet Boy', artist: 'Malcolm Todd', artistId: '', score: 91 },
  '1Dvdo6WBmDQWtvbyRasB7w': { id: '1Dvdo6WBmDQWtvbyRasB7w', name: 'Shower Shoes', artist: 'Malcolm Todd', artistId: SP, score: 97 },
  '2jX6yKrWw9bY7JAYHhhtqZ': { id: '2jX6yKrWw9bY7JAYHhhtqZ', name: 'Sweet Boy', artist: 'Malcolm Todd', artistId: SP, score: 89 },
  '2kxdruQ1hg4Kt4mZSRR7I6': { id: '2kxdruQ1hg4Kt4mZSRR7I6', name: 'Malcolm Todd (still)', artist: 'Malcolm Todd', artistId: SP, score: 83 },
  '3IKW2jLFBTUGEIwJha62vD': { id: '3IKW2jLFBTUGEIwJha62vD', name: 'Do That Again', artist: 'Malcolm Todd', artistId: SP, score: 60 },
  '6IkS2cDHxaYVkJueCPSdFs': { id: '6IkS2cDHxaYVkJueCPSdFs', name: 'Malcolm Todd', artist: 'Malcolm Todd', artistId: SP, score: 87 },
};
const STUDIO = ['Sweet Boy', 'Malcolm Todd', 'Demos Before Prom', 'Shower Shoes', 'Do That Again']
  .map((name, i) => ({ id: 'dz' + i, name, art: '/assets/icons/icon-512.png', year: '2024', kind: 'album' }));

// claims: rows the server holds. mode: how wallet_claim_milestone answers.
async function fake(page, { claims = {}, mode = 'ok', claimsError = false } = {}) {
  await page.evaluate(({ ME, claims, mode, claimsError, DZ, STUDIO }) => {
    const S = window.__ach = { calls: [], claims: Object.assign({}, claims), mode, claimsError, release: null, discs: 1000 };
    _studioMem[DZ] = STUDIO;
    function q(table) {
      const b = {};
      ['select', 'eq', 'neq', 'or', 'order', 'limit', 'in', 'range', 'gte', 'lte'].forEach(k => { b[k] = () => b; });
      b.single = b.maybeSingle = () => b;
      b.then = (ok, no) => {
        if (table === 'milestone_claims') {
          if (S.claimsError) return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(ok, no);
          return Promise.resolve({ data: Object.keys(S.claims).map(k => ({ key: k, awarded: S.claims[k] })), error: null }).then(ok, no);
        }
        return Promise.resolve({ data: [], error: null }).then(ok, no);
      };
      return b;
    }
    function answer(key) {
      if (S.mode === 'cap') return { data: null, error: { message: 'Two discography rewards a day — come back tomorrow for this one' } };
      if (S.mode === 'already-as') return { data: { ok: false, already: true, earned: 0, key, claimed_as: 'comp:older', awarded: 4000, discs: S.discs }, error: null };
      if (S.claims[key] != null) return { data: { ok: false, already: true, earned: 0, key, claimed_as: key, awarded: S.claims[key], discs: S.discs }, error: null };
      const earned = key.startsWith('comp:') ? 4000 : 500;
      S.claims[key] = earned; S.discs += earned;
      return { data: { ok: true, already: false, key, earned, discs: S.discs }, error: null };
    }
    window.Cloud.isOn = () => true;
    window.Cloud.getUser = () => ({ id: ME });
    window.Cloud.client = () => ({
      from: q,
      rpc: (name, args) => {
        S.calls.push([name, args]);
        if (name !== 'wallet_claim_milestone') return Promise.resolve({ data: null, error: null });
        if (S.mode === 'refuse') return Promise.resolve({ data: null, error: { message: 'Rate at least two of their albums first' } });
        if (S.mode === 'hang') return new Promise(res => { S.release = () => { S.mode = 'ok'; res(answer(args.p_key)); }; });
        return new Promise(res => setTimeout(() => res(answer(args.p_key)), 250));
      },
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) }
    });
  }, { ME, claims, mode, claimsError, DZ, STUDIO });
}

async function openAchievements(page) {
  await page.evaluate(async () => {
    try { await Wallet.loadClaims(true); } catch (e) {}
    if (window.NavBadges) { window.__achClaimsLoaded = false; NavBadges.loadClaims(); }
    setMode('achievements');
  });
  await expect(page.locator('#view-achievements')).toBeVisible();
}
const card = page => page.locator('#compach-' + DZ);
const claims = page => page.evaluate(() => window.__ach.calls.filter(c => c[0] === 'wallet_claim_milestone').map(c => c[1].p_key));

test.describe('Achievement claims', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ CRATE }) => {
      try { localStorage.setItem('vinal_motion', 'none'); localStorage.setItem('crate_albums_v1', JSON.stringify(CRATE)); } catch {}
    }, { CRATE });
    await start(page);
  });

  test('Malcolm Todd paid under the Spotify-era id: the card reads Claimed and the badge is 0', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000, ['comp:' + SP]: 4000 } });
    await openAchievements(page);
    await expect(card(page)).toContainText('Claimed');
    await expect(card(page).locator('[data-claim]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.compClaimableCount())).toBe(0);
    await expect.poll(() => page.evaluate(() => NavBadges.get('profile'))).toBe(0);
    await shot(page, 'claimed-under-old-id');
  });

  test('a complete, unclaimed artist: one claim, paid once, then Claimed; the badge drops to 0', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000 } });
    await openAchievements(page);
    await expect.poll(() => page.evaluate(() => NavBadges.get('profile'))).toBe(1);
    const b = card(page).locator('[data-claim]');
    await expect(b).toHaveAttribute('data-claim', 'comp:' + DZ);
    // Rapid taps, plus the whole page redrawn mid-flight (a fresh, enabled button).
    await b.click(); await b.click({ force: true }).catch(() => {});
    await page.evaluate(() => renderAchievements());
    await card(page).locator('[data-claim]').click({ timeout: 2000 }).catch(() => {});
    await expect(card(page)).toContainText('Claimed', { timeout: 8000 });
    expect(await claims(page)).toEqual(['comp:' + DZ]);
    await expect.poll(() => page.evaluate(() => NavBadges.get('profile'))).toBe(0);
    // After a restart the claim is read back from the server, not remembered.
    await page.reload(); await page.waitForFunction(() => typeof window.goToView === 'function');
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000, ['comp:' + DZ]: 4000 } });
    await openAchievements(page);
    await expect(card(page)).toContainText('Claimed');
  });

  test('a refused claim says why, stays said, and the button comes back', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000 }, mode: 'cap' });
    await openAchievements(page);
    await card(page).locator('[data-claim]').click();
    await expect(card(page).locator('.ach-err')).toContainText('Two discography rewards a day');
    await page.waitForTimeout(1500);
    await shot(page, 'refused-says-why');
    await expect(card(page).locator('.ach-err')).toContainText('Two discography rewards a day');
    await expect(card(page).locator('[data-claim]')).toHaveText(/^Claim/);
    await expect(card(page).locator('[data-claim]')).toBeEnabled();
  });

  test('already, paid under another id: nothing paid, says so, turns to Claimed', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000 }, mode: 'already-as' });
    await openAchievements(page);
    await card(page).locator('[data-claim]').click();
    await expect(card(page).locator('.ach-err')).toContainText('Already claimed for this artist');
    await expect(card(page)).toContainText('Claimed', { timeout: 5000 });
    await expect(card(page).locator('[data-claim]')).toHaveCount(0);
    // The server balance did not move, and the wallet shows the server's figure.
    expect(await page.evaluate(() => window.__ach.discs)).toBe(1000);
    expect(await page.evaluate(() => Wallet.get().discs)).toBe(1000);
  });

  test('no answer: never stuck on "…"; a late answer still lands as Claimed', async ({ page }) => {
    test.setTimeout(60000);
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000 }, mode: 'hang' });
    await openAchievements(page);
    const b = card(page).locator('[data-claim]');
    await b.click();
    await expect(b).toHaveText('…');
    await expect(card(page).locator('.ach-err')).toContainText('No answer from the server yet', { timeout: 20000 });
    await expect(card(page).locator('[data-claim]')).toHaveText(/^Claim/);
    await page.evaluate(() => window.__ach.release());
    await expect(card(page)).toContainText('Claimed', { timeout: 5000 });
    expect(await claims(page)).toEqual(['comp:' + DZ]);
  });

  test('a failed claims read is not cached as "nothing claimed": badge stays quiet, next read recovers', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000, ['comp:' + SP]: 4000 }, claimsError: true });
    const r = await page.evaluate(() => Wallet.loadClaims(true).then(() => 'ok', () => 'rejected'));
    expect(r).toBe('rejected');
    expect(await page.evaluate(() => Wallet.claimedMilestone('albums:1'))).toBe(false);
    await page.evaluate(() => { window.__achClaimsLoaded = false; NavBadges.loadClaims(); });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => NavBadges.get('profile'))).toBe(0);
    await page.evaluate(() => { window.__ach.claimsError = false; });
    await openAchievements(page);
    expect(await page.evaluate(() => Wallet.claimedMilestone('albums:1'))).toBe(true);
    await expect(card(page)).toContainText('Claimed');
    await expect.poll(() => page.evaluate(() => NavBadges.get('profile'))).toBe(0);
  });

  test('a one-album artist: complete, but no Claim and no badge (the server pays from two albums)', async ({ page }) => {
    await page.evaluate(() => {
      const al = loadAlbums(); al.solo = { id: 'solo', name: 'Solo (Deluxe)', artist: 'One Act', artistId: '555', score: 70 };
      al.solo2 = { id: 'solo2', name: 'Solo', artist: 'One Act', artistId: 'sp555', score: 72 };
      localStorage.setItem('crate_albums_v1', JSON.stringify(al));
    });
    expect(await page.evaluate(() => !!loadAlbums().solo2)).toBe(true);
    await fake(page, { claims: { 'albums:5': 1000, 'albums:1': 500, ['comp:' + SP]: 4000 }, mode: 'refuse' });
    await page.evaluate(() => { _studioMem['555'] = [{ id: 's', name: 'Solo', art: '', year: '2020' }]; });
    await openAchievements(page);
    const c = page.locator('#compach-555');
    await expect(c).toContainText('Discs start at two albums');
    await expect(c.locator('[data-claim]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => NavBadges.get('profile'))).toBe(0);
  });

  test('a claim confirmed while the claims read keeps failing stays Claimed after a redraw', async ({ page }) => {
    await fake(page, { claims: { 'albums:1': 500, 'albums:5': 1000 }, claimsError: true });
    await openAchievements(page);
    await card(page).locator('[data-claim]').click();
    await expect(card(page)).toContainText('Claimed', { timeout: 8000 });
    await page.evaluate(() => renderAchievements());
    await page.waitForTimeout(500);
    await expect(card(page)).toContainText('Claimed');
    await expect(card(page).locator('[data-claim]')).toHaveCount(0);
  });
});
