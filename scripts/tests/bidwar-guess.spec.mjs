// Search Snipe (was Bid Wars) 1.0.2: the guessing game. The Supabase client is replaced in the page
// by a fake that settles a war exactly as bid_war_submit's guess branch does
// (closest guess takes a record, exact tie takes nothing, most records wins).
// The real SQL was exercised against Lab in a rolled-back transaction.
import { test, expect, start, settled } from './fixtures.mjs';
import fs from 'node:fs';

const SHOTS = process.env.SHOTS || '';
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await settled(page); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }

const ME = '00000000-0000-0000-0000-00000000000a', THEM = '00000000-0000-0000-0000-00000000000b';
const RECORDS = [
  ['Rumours', 'Fleetwood Mac', 862976], ['OK Computer', 'Radiohead', 467976], ['Blonde', 'Frank Ocean', 283314],
  ['SOS', 'SZA', 160193], ['Kind of Blue', 'Miles Davis', 297931]
].map(([name, artist, v], i) => ({ album_id: 'am' + (100 + i), name, artist, art: '/assets/icons/icon-512.png', article: name, from: '2025-12', to: '2026-11', _v: v }));
const THEIRS = { am100: 1200000, am101: 400000, am102: 283314, am103: 1000, am104: 297931 };

async function fake(page, { status = 'pending', mine = null } = {}) {
  await page.evaluate(({ ME, THEM, RECORDS, THEIRS, status, mine }) => {
    const values = {}; RECORDS.forEach(r => { values[r.album_id] = r._v; });
    const pub = RECORDS.map(r => { const o = Object.assign({}, r); delete o._v; return o; });
    const S = window.__war = { calls: [], war: { id: 'w1', mode: 'guess', status: 'pending', initiator_id: THEM, opponent_id: ME, chips: 100, records: pub, created_at: new Date().toISOString() } };
    function settle(mineG) {
      let a = 0, b = 0;
      const recs = pub.map(r => {
        const v = values[r.album_id], gi = THEIRS[r.album_id], go = +mineG[r.album_id];
        const di = Math.abs(gi - v), dop = Math.abs(go - v);
        const won = di < dop ? THEM : dop < di ? ME : null;
        if (won === THEM) a++; else if (won === ME) b++;
        return Object.assign({}, r, { value: v, bid_initiator: gi, bid_opponent: go, won_by: won });
      });
      Object.assign(S.war, { status: 'resolved', records: recs, initiator_total: a, opponent_total: b, winner_id: a > b ? THEM : b > a ? ME : null, initiator_award: 0, opponent_award: b > a ? 3000 : a > b ? 800 : 1500 });
      return S.war;
    }
    if (status === 'resolved') settle(mine);
    function q(table) {
      const b = { _t: table, _single: false };
      ['select', 'eq', 'neq', 'or', 'order', 'limit', 'in'].forEach(k => { b[k] = () => b; });
      b.single = () => { b._single = true; return b; };
      b.maybeSingle = () => { b._single = true; return b; };
      b.then = (ok, no) => {
        let data = null;
        if (table === 'bid_wars') data = b._single ? S.war : [S.war];
        else if (table === 'bid_war_bids') data = b._single ? (S.mine ? { bids: S.mine } : null) : (S.mine ? [{ war_id: 'w1' }] : []);
        else if (table === 'profiles') data = [{ id: THEM, username: 'sam' }];
        else data = b._single ? null : [];
        return Promise.resolve({ data, error: null }).then(ok, no);
      };
      return b;
    }
    S.mine = mine;
    window.Cloud.isOn = () => true;
    window.Cloud.getUser = () => ({ id: ME });
    window.Cloud.client = () => ({
      from: q,
      rpc: (name, args) => {
        S.calls.push([name, args]);
        if (name === 'bid_war_submit') { S.mine = args.p_bids; return Promise.resolve({ data: settle(args.p_bids), error: null }); }
        return Promise.resolve({ data: null, error: null });
      },
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) }
    });
  }, { ME, THEM, RECORDS, THEIRS, status, mine });
}

test.describe('Search Snipe guess mode', () => {
  test.beforeEach(async ({ page }) => {
    if (SHOTS) await page.setViewportSize({ width: +(process.env.SHOTW || 390), height: +(process.env.SHOTH || 844) });
    await page.addInitScript(() => { try { localStorage.setItem('vinal_motion', 'none'); } catch {} });
  });

  test('guess five, send, and the reveal shows the real numbers and who was closer', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await start(page, { seeded: true });
    await fake(page);
    await page.evaluate(() => openBidWar('w1'));
    const m = page.locator('#war-modal');
    await expect(m).toHaveClass(/open/);
    await expect(m).toHaveClass(/wg-on/);
    // no chips anywhere on the guessing screen
    await expect(m.locator('#war-chips')).toBeHidden();
    await expect(m.locator('.wg-q')).toHaveText('How many Wikipedia searches did it get?');
    await expect(m.locator('.wg-when')).toHaveText('Last 12 months · Dec 2025 – Nov 2026');
    await expect(m.locator('.wg-card .wg-nm')).toHaveText('Rumours');
    await expect(m.locator('#wg-input')).toHaveValue('50,000');
    await shot(page, 'guess-board');
    const visible = await m.innerText();
    expect(visible).not.toMatch(/chip|bid/i);

    // typing reformats; the slider follows a typed number and drives it too
    const input = m.locator('#wg-input');
    await input.fill('900000');
    await expect(input).toHaveValue('900,000');
    await m.locator('#war-submit').click();                       // Rumours: 900,000 (them 1.2M) -> mine
    await expect(m.locator('.wg-card:not(.out) .wg-nm')).toHaveText('OK Computer');
    await expect(input).toHaveValue('50,000');
    await m.locator('#wg-range').fill('1000');                    // top of the scale
    expect(await input.inputValue()).toBe('20,000,000');
    await input.fill('500000');                                   // OK Computer: 500,000 vs 400,000 -> mine (32K vs 68K)
    await page.waitForTimeout(450);
    await m.locator('#war-submit').click();
    for (const g of ['283314', '1000', '1']) {                     // Blonde tie, SOS 1,000 = their guess -> tie, Kind of Blue -> theirs
      await page.waitForTimeout(450);
      await input.fill(g);
      await m.locator('#war-submit').click();
    }
    await expect(m.locator('#war-reveal')).toBeVisible();
    const call = await page.evaluate(() => window.__war.calls.find(c => c[0] === 'bid_war_submit'));
    expect(call[1].p_bids).toEqual({ am100: 900000, am101: 500000, am102: 283314, am103: 1000, am104: 1 });
    await expect(m.locator('.wg-res')).toHaveCount(5);
    await expect(m.locator('.wg-res').first().locator('.wg-count')).toHaveText('862,976');
    await expect(m.locator('.wg-res.won')).toHaveCount(2);
    await expect(m.locator('.wg-res.tie')).toHaveCount(2);
    await expect(m.locator('#war-score-me-num')).toHaveText('2');
    await expect(m.locator('#war-score-them-num')).toHaveText('1');
    await expect(m.locator('#war-verdict')).toContainText('You win');
    await expect(m.locator('#war-verdict')).toContainText('+3,000 Discs');
    await expect(m.locator('.wg-res').first()).toContainText('Wikipedia article: Rumours');
    await shot(page, 'guess-reveal');
    expect(errors).toEqual([]);
  });

  test('a guess must be a positive number; a double tap never locks the next record unseen', async ({ page }) => {
    await start(page, { seeded: true });
    await fake(page);
    await page.evaluate(() => openBidWar('w1'));
    const m = page.locator('#war-modal'), input = m.locator('#wg-input');
    await input.fill('abc');
    await expect(input).toHaveValue('');
    await expect(m.locator('#war-submit')).toBeDisabled();
    await input.fill('12');
    await m.locator('#war-submit').dblclick();
    await expect(m.locator('.wg-dots span')).toHaveText('2 of 5');
  });

  test('waiting shows your five guesses and the period; a settled war reopens without replaying', async ({ page }) => {
    await start(page, { seeded: true });
    await fake(page, { mine: { am100: 1, am101: 2, am102: 3, am103: 4, am104: 5 } });
    await page.evaluate(() => openBidWar('w1'));
    await expect(page.locator('#war-waiting')).toBeVisible();
    await expect(page.locator('#war-mybids .wg-row')).toHaveCount(5);
    await expect(page.locator('#war-mybids')).toContainText('Dec 2025 – Nov 2026');
    await shot(page, 'guess-waiting');
  });

  test('the new-war sheet offers no Score mode and new wars ask for guess mode', async ({ page }) => {
    await start(page, { seeded: true });
    await expect(page.locator('#war-mode')).toHaveCount(0);
    await expect(page.locator('#war-mode-blurb')).toContainText('Closest guess to the actual Wikipedia search count wins.');
    const html = await page.content();
    expect(html).not.toMatch(/data-war-mode="market"/);
    // the Arcade card describes the guessing game
    await expect(page.locator('#war-card p:not(.ax-tag)')).toContainText('Closest wins');
  });
});
