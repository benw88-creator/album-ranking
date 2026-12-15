// VINALL Pro (Lab): the Pro page free and subscribed, the mock paywall, Pro
// looks on the profile, and the licence rules (no artwork on any Pro
// surface, no promotion to 13-17 accounts). Every request is answered
// locally; nothing reaches Supabase. SHOTS=<dir> writes phone screenshots.
import { test, expect, start } from './fixtures.mjs';
import path from 'node:path';

const SHOTS = process.env.SHOTS;
async function shot(page, name, full) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full }); }
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
// Lab baseline 2026-12-09 (= iOS 1.0.1 (6)): Pro is off everywhere, the ?pro=1 / vinall_pro opt-in included.
// Only the 'Pro shows nowhere' tests run; the Pro feature tests need the 1.02 code on archive/lab-premium /
// archive/1.02-*. Delete this skip when Pro (or its successor) returns to main.
const PRO_OFF = 'Pro is off in the 1.0.1 (6) baseline; feature tests return with the 1.02 work (archive/1.02-*)';
test.beforeEach(({}, info) => { test.skip(!/Pro shows nowhere/.test(info.title), PRO_OFF); });

const ME = '00000000-0000-4000-8000-000000000001';
const DAY = 864e5;
// Forty albums by real artists in the Wikidata set, a year of history and
// a dozen changes of mind 30+ days apart.
function crate() {
  const rows = [
    ['Kendrick Lamar', 'To Pimp a Butterfly', 2015, 96], ['Kendrick Lamar', 'good kid, m.A.A.d city', 2012, 93], ['Kendrick Lamar', 'DAMN.', 2017, 88],
    ['Frank Ocean', 'Blonde', 2016, 97], ['Frank Ocean', 'channel ORANGE', 2012, 91], ['SZA', 'Ctrl', 2017, 86], ['SZA', 'SOS', 2022, 80],
    ['Radiohead', 'In Rainbows', 2007, 92], ['Radiohead', 'OK Computer', 1997, 90], ['Radiohead', 'Kid A', 2000, 89],
    ['Tyler, the Creator', 'IGOR', 2019, 90], ['Tyler, the Creator', 'Flower Boy', 2017, 87], ['Little Simz', 'Sometimes I Might Be Introvert', 2021, 92],
    ['Doechii', 'Alligator Bites Never Heal', 2024, 84], ['Laufey', 'Bewitched', 2023, 70], ['Charli XCX', 'Brat', 2024, 82],
    ['Taylor Swift', 'Folklore', 2020, 64], ['Taylor Swift', '1989', 2014, 58], ['Drake', 'Take Care', 2011, 78], ['Drake', 'Views', 2016, 55],
    ['Björk', 'Homogenic', 1997, 85], ['Aphex Twin', 'Selected Ambient Works 85-92', 1992, 83], ['Stormzy', 'Gang Signs & Prayer', 2017, 79],
    ['Central Cee', '23', 2022, 68], ['Kanye West', 'My Beautiful Dark Twisted Fantasy', 2010, 95], ['Kanye West', 'Graduation', 2007, 88],
    ['Beyoncé', 'Lemonade', 2016, 87], ['Rihanna', 'Anti', 2016, 81], ['The Weeknd', 'House of Balloons', 2011, 84],
    ['Childish Gambino', 'Awaken, My Love!', 2016, 83], ['Solange', 'A Seat at the Table', 2016, 88], ['Erykah Badu', 'Baduizm', 1997, 86],
    ['D\'Angelo', 'Voodoo', 2000, 93], ['Lauryn Hill', 'The Miseducation of Lauryn Hill', 1998, 94], ['OutKast', 'Aquemini', 1998, 90],
    ['A Tribe Called Quest', 'The Low End Theory', 1991, 91], ['Nas', 'Illmatic', 1994, 92], ['MF DOOM', 'Mm..Food', 2004, 87],
    ['Billie Eilish', 'Happier Than Ever', 2021, 72], ['Arctic Monkeys', 'AM', 2013, 74]
  ];
  const now = Date.now(), o = {};
  rows.forEach(([artist, name, year, score], i) => {
    const t0 = now - (380 - i * 8) * DAY, h = [{ s: score, t: t0 }];
    if (i % 3 === 0) { h[0].s = Math.min(100, score - (i % 2 ? -9 : 12)); h.push({ s: score, t: t0 + (40 + i) * DAY }); }
    o['a' + i] = { id: 'a' + i, name, artist, year: String(year), genre: '', art: 'https://is1-ssl.mzstatic.com/x/' + i + '.jpg', score, savedAt: t0, ratedAt: h[h.length - 1].t, history: h };
  });
  return o;
}

async function signIn(page, opts = {}) {
  const user = { id: ME, email: 'tester@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: opts.band || 'adult' } };
  const db = { pro: !!opts.pro, look: null, rpcs: [], saves: [] };
  const profile = () => ({ id: ME, username: 'tester', bio: '', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public',
    pro_until: db.pro ? new Date(Date.now() + 365 * DAY).toISOString() : null, pro_look: db.look });
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, async r => {
    if (r.request().method() !== 'GET') {
      const body = JSON.parse(r.request().postData() || '{}'); db.saves.push(body);
      // The pin trigger: a look only sticks while Pro.
      if ('pro_look' in body) db.look = db.pro ? body.pro_look : db.look;
    }
    const single = r.request().headers().accept?.includes('object+json');
    return r.fulfill({ json: single ? profile() : [profile()] });
  });
  await page.route(/supabase\.co\/rest\/v1\/rpc\/pro_/, async r => {
    const name = r.request().url().split('/rpc/')[1].split('?')[0]; db.rpcs.push(name);
    if (name === 'pro_mock_set') {
      if (db.fail) return r.fulfill({ status: 500, json: { message: 'boom', code: 'XX000' } });
      const a = JSON.parse(r.request().postData() || '{}');
      if (!db.noGrant) { db.pro = !!a.p_on; if (db.pro) db.ever = true; else db.look = null; }
    }
    const status = db.pro ? 'active' : db.ever ? 'expired' : null;
    return r.fulfill({ json: { pro: db.pro, status, environment: status && 'lab-mock', product: status && 'vinall_pro_annual_mock', will_renew: db.pro,
      expires_at: status && new Date(Date.now() + (db.pro ? 365 : -3) * DAY).toISOString(), since: status && new Date(Date.now() - 40 * DAY).toISOString() } });
  });
  db.ever = !!(opts.pro || opts.lapsed);
  await page.addInitScript(([u, albums, opts]) => {
    const now = Math.floor(Date.now() / 1000);
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: now + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
    if (!opts.hidden) localStorage.setItem('vinall_pro', '1');   // Pro is hidden until 1.02 unless a tester opts in
  }, [user, crate(), opts]);
  return db;
}
async function boot(page) {
  await start(page);
  await page.evaluate(() => Cloud.ready);
  const gate = page.locator('#age-gate [data-band="adult"]');
  if (await gate.isVisible().catch(() => false)) await gate.click();
}
async function openPro(page) {
  await boot(page);
  await page.evaluate(() => goToView('pro'));
  await expect(page.locator('#view-pro .pl, #view-pro .pm').first()).toBeVisible();
  await risen(page);
}
// Everything that rises in on scroll has risen.
const risen = page => page.evaluate(() => document.querySelectorAll('#view-pro .pro-rv').forEach(e => e.classList.add('in')));
const noArt = async page => {
  const srcs = await page.locator('#view-pro img, #pro-pay img, #pro-shelf img, .pro-dna-entry img').evaluateAll(els => els.map(e => e.getAttribute('src') || ''));
  expect(srcs.filter(s => /mzstatic|dzcdn|scdn|apple\.com/.test(s))).toEqual([]);
};
const fits = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
async function cards(page, prefix, sels) {
  if (!SHOTS) return;
  for (const [i, sel] of sels.entries()) {
    const l = page.locator(sel).first();
    await l.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await l.screenshot({ path: path.join(SHOTS, prefix + '-' + i + '.png') });
  }
}

test('free: a landing built from your own records, the working frosted, no artwork, nothing wider than the phone', async ({ page }) => {
  await signIn(page);
  await openPro(page);
  await expect(page.locator('.pl-h')).toHaveText('Go deeper into your music.');
  expect(await page.locator('.pl-type').textContent()).toMatch(/^The |Still pressing/);
  await expect(page.locator('.pl .px-print.frost')).toHaveCount(1);
  await expect(page.locator('.pl .pf p')).toHaveCount(0);
  await expect(page.locator('.pl-redact')).toHaveCount(1);
  await expect(page.locator('.pl-counts b').first()).not.toHaveText('0');
  await expect(page.locator('.pl-ch .pl-ch-h .px-eyebrow')).toHaveText(['Music DNA', 'Deeper stats', 'Profile perks']);
  // No development labels on the page a person sees.
  expect(await page.locator('#view-pro').textContent()).not.toMatch(/lab test/i);
  // Only what exists is offered: no games anywhere in the pitch.
  expect(await page.locator('#view-pro').textContent()).not.toMatch(/minigame|game mode/i);
  await noArt(page); await fits(page);
  await shot(page, 'pro-landing', true);
  await cards(page, 'landing', ['.pl-hero', '.pl-ch >> nth=0', '.pl-ch >> nth=1', '.pl-ch >> nth=2', '.pl-close']);
});

test('the sheet: yearly first with its renewal price, monthly on tap, Restore and legal links; joining shows the welcome, then the member space', async ({ page }) => {
  const db = await signIn(page);
  await openPro(page);
  await page.locator('.pl-hero [data-pro-pay]').click();
  const pay = page.locator('#pro-pay');
  await expect(pay).toHaveClass(/open/);
  await expect(pay.locator('.ps-list li')).toHaveCount(3);
  await expect(pay.locator('.ps-plan').first()).toContainText('£14.99');
  await expect(pay.locator('.ps-plan').first()).toHaveAttribute('aria-checked', 'true');
  await expect(pay.locator('.ps-buy')).toHaveText('Start free trial');
  await expect(pay.locator('.ps-fine')).toContainText('then £14.99 a year');
  await expect(pay.locator('[data-pro-restore]')).toBeVisible();
  await expect(pay.locator('a[href="/terms.html"]')).toBeVisible();
  await expect(pay.locator('a[href="/privacy.html"]')).toBeVisible();
  await page.waitForTimeout(900);
  await shot(page, 'pro-sheet');
  await pay.locator('.ps-plan[data-plan="month"]').click();
  await expect(pay.locator('.ps-buy')).toHaveText('Subscribe for £1.99 a month');
  await expect(pay.locator('.ps-plan[data-plan="month"]')).toHaveAttribute('aria-checked', 'true');
  await pay.locator('.ps-plan[data-plan="year"]').click();
  await noArt(page);
  await pay.locator('[data-pro-buy]').click();
  // The activation plays only after pro_state() says Pro.
  const act = page.locator('#pro-act');
  await expect(act).toBeVisible();
  expect(db.rpcs).toContain('pro_mock_set');
  expect(db.rpcs.lastIndexOf('pro_state')).toBeGreaterThan(db.rpcs.indexOf('pro_mock_set'));
  await expect(act.locator('.pa-line')).toHaveText('Go deeper into your music.');
  await expect(act.locator('.px-mcard .mc-name')).toHaveText('tester');
  await expect(pay).not.toHaveClass(/open/);
  await page.waitForTimeout(1300);
  await page.waitForTimeout(2600);
  await shot(page, 'pro-welcome');
  // It settles by itself into the member space, card first.
  await expect(act).toHaveCount(0, { timeout: 8000 });
  await expect(page.locator('#view-pro .pm')).toBeVisible();
  await risen(page);
  await expect(page.locator('.px-tabs [data-pro-tab="dna"]')).toHaveClass(/on/);
  await expect(page.locator('.px-type .pf:not(.frost)')).toHaveCount(4);
  await expect(page.locator('.px-type .pf p').first()).not.toHaveText('');
  await expect(page.locator('.px-artist-top h3')).toBeVisible();
  await expect(page.locator('.px-why li')).toHaveCount(3);
  await expect(page.locator('#pro-membership')).toContainText('Renews');
  await expect(page.locator('#view-pro [data-pro-pay]')).toHaveCount(0);
  await noArt(page); await fits(page);
  await page.waitForTimeout(1100);
  await shot(page, 'pro-member-dna', true);
  await cards(page, 'member', ['.pm-top', '.px-type', '.px-artist', '#pro-membership']);
});

test('member: Stats and Looks tabs; Which artist never names an artist you rate three or more records by', async ({ page }) => {
  const db = await signIn(page, { pro: true });
  await openPro(page);
  const artist = await page.locator('.px-artist-top h3').textContent();
  expect(['Kendrick Lamar', 'Radiohead']).not.toContain(artist);
  await page.locator('[data-pro-tab="stats"]').click();
  await risen(page);
  await expect(page.locator('.px-moves li').first()).toBeVisible();
  await expect(page.locator('.mp-sleeve')).toBeVisible();
  await page.locator('.mp-spines button').nth(1).click();
  await expect(page.locator('.mp-spines button').nth(1)).toHaveAttribute('aria-selected', 'true');
  await risen(page); await fits(page);
  await cards(page, 'stats', ['.px-tl', '.px-mp']);
  await page.locator('[data-pro-tab="looks"]').click();
  await risen(page);
  for (const [k, v] of [['name', 'foil'], ['vinyl', 'marbled'], ['bg', 'grooves']]) await page.locator(`.lk[data-look="${k}"][data-v="${v}"]`).click();
  await expect(page.locator('.lk[data-look="bg"][data-v="grooves"]')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => db.look && db.look.bg).toBe('grooves');
  expect(db.look).toEqual({ name: 'foil', vinyl: 'marbled', bg: 'grooves' });
  await fits(page);
  await cards(page, 'looks', ['.px-looks']);
  await page.evaluate(() => goToView('profile'));
  await expect(page.locator('#view-profile .prof-name .pro-badge')).toHaveText('PRO');
  await expect(page.locator('#view-profile .prof-head, #view-profile .yd-head')).toHaveClass(/prolook-bg-grooves/);
  await shot(page, 'pro-profile');
});

for (const hidden of [true, false]) test('baseline: ' + (hidden ? 'without' : 'even with') + ' the old tester opt-in Pro shows nowhere (Shop, About You, Settings, Pro page, menu)', async ({ page }) => {
  await signIn(page, { hidden });
  await boot(page);
  expect(await page.evaluate(() => Pro.surface())).toBe(false);
  await page.evaluate(() => goToView('rewards'));
  await expect(page.locator('#store')).toBeAttached();
  await page.waitForTimeout(300);
  await expect(page.locator('#pro-shelf')).toHaveCount(0);
  await page.evaluate(() => goToView('about'));
  await page.waitForTimeout(300);
  await expect(page.locator('.pro-dna-entry')).toHaveCount(0);
  await expect(page.locator('#set-pro')).toHaveCount(0);
  await expect(page.locator('#view-pro [data-pro-pay]')).toHaveCount(0);
});
test('Pro across the app: About You, the Shop and Settings show the free version to free accounts', async ({ page }) => {
  await signIn(page);
  await boot(page);
  await page.evaluate(() => Pro.load());
  await page.evaluate(() => goToView('about'));
  await expect(page.locator('#view-about .pro-dna-entry')).toContainText('You press as');
  await expect(page.locator('#view-about .pro-dna-entry')).toContainText('with Pro');
  await page.evaluate(() => goToView('rewards'));
  await expect(page.locator('#pro-shelf')).toContainText('Included with Pro');
  await expect(page.locator('#pro-shelf [data-pro-pay]')).toHaveText('See Pro');
  await noArt(page);
  if (SHOTS) { await page.locator('#pro-shelf').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await page.locator('#pro-shelf').screenshot({ path: path.join(SHOTS, 'shop-free.png') }); }
  await page.evaluate(() => openSettings());
  await expect(page.locator('#set-pro')).toContainText('Not a member');
  await expect(page.locator('#set-pro [data-pro-restore]')).toBeVisible();
  await page.locator('#set-pro [data-pro-pay]').click();
  await expect(page.locator('#pro-pay')).toHaveClass(/open/);
});

test('members see member versions everywhere and never an upgrade prompt', async ({ page }) => {
  await signIn(page, { pro: true });
  await boot(page);
  await page.evaluate(() => Pro.load());
  await page.evaluate(() => goToView('about'));
  await expect(page.locator('#view-about .pro-dna-entry')).toContainText('Your four axes');
  if (SHOTS) await page.locator('#view-about .pro-dna-entry').screenshot({ path: path.join(SHOTS, 'about-member.png') });
  await page.evaluate(() => goToView('rewards'));
  await expect(page.locator('#pro-shelf')).toContainText('Your Pro look');
  await expect(page.locator('#pro-shelf [data-pro-pay]')).toHaveCount(0);
  await page.evaluate(() => openSettings());
  await expect(page.locator('#set-pro')).toContainText('Member');
  await expect(page.locator('#set-pro [data-pro-pay]')).toHaveCount(0);
  if (SHOTS) { await page.waitForTimeout(400); await page.locator('#settings-modal .modal-panel').screenshot({ path: path.join(SHOTS, 'settings-member.png') }); }
  await page.locator('#set-pro [data-pro-open]').click();
  await expect(page.locator('#view-pro .pm')).toBeVisible();
});

test('the membership card floats, tilts toward a finger, springs back flat, and the silk carries light', async ({ page }) => {
  await signIn(page, { pro: true });
  await openPro(page);
  const card = page.locator('#view-pro .pm-top .px-mcard');
  await expect(card).toBeVisible();
  const v = p => card.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p).trim(), p);
  // At rest it floats: the tilt moves on its own.
  const a = await v('--ry'); await page.waitForTimeout(900); const b = await v('--ry');
  expect(a).not.toBe(b);
  expect(await card.evaluate(el => getComputedStyle(el, '::before').animationName)).toBe('mcEdge');
  expect(await page.locator('#view-pro .pm-top .px-mcard .rb-g').count()).toBeGreaterThan(2);
  const snapCard = async n => { if (SHOTS) { const bb = await card.boundingBox(); await page.screenshot({ path: path.join(SHOTS, n), clip: { x: bb.x - 20, y: bb.y - 20, width: bb.width + 40, height: bb.height + 40 } }); } };
  await snapCard('card-float.png');
  // A finger near the top right corner tips that corner away.
  const box = await card.boundingBox();
  await card.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + box.width * .9, clientY: box.y + box.height * .1, bubbles: true });
  await expect(card).toHaveClass(/held/);
  expect(parseFloat(await v('--ry'))).toBeGreaterThan(5);
  expect(parseFloat(await v('--rx'))).toBeGreaterThan(4);
  await snapCard('card-held.png');
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true })));
  await expect(card).toHaveClass(/back/);
  // ...and it springs back to flat, then floats again.
  await expect.poll(() => v('--ry').then(parseFloat), { timeout: 3000 }).toBeLessThan(5);
  await expect(card).not.toHaveClass(/back|held/, { timeout: 3000 });
});


test('a lapsed member is welcomed back, and ending the Lab membership takes Pro away', async ({ page }) => {
  const db = await signIn(page, { pro: true });
  await openPro(page);
  await expect(page.locator('[data-pro-end]')).toHaveCount(0);
  page.evaluate(() => Pro._endLab());
  await page.locator('#ask-yes').click();
  await expect(page.locator('#view-pro .pl')).toBeVisible();
  expect(db.pro).toBe(false);
  await expect(page.locator('.pl-hero .pl-kicker')).toContainText('Your membership ended');
  await expect(page.locator('.pl-hero [data-pro-pay]')).toHaveText('Rejoin Pro');
});

test('13-17 accounts are never shown Pro promotion', async ({ page }) => {
  await signIn(page, { band: '13-17' });
  await start(page);
  await page.evaluate(() => Cloud.ready);
  const gate = page.locator('#age-gate [data-band="13-17"]');
  if (await gate.isVisible().catch(() => false)) await gate.click();
  await page.evaluate(() => Pro.load());
  await page.evaluate(() => goToView('about'));
  await expect(page.locator('#view-about .pro-dna-entry')).toHaveCount(0);
  await page.evaluate(() => goToView('rewards'));
  await expect(page.locator('#pro-shelf')).toHaveCount(0);
  const prompts = await page.evaluate(() => Discover.sources.map(f => { try { return f() || []; } catch (e) { return []; } }).flat().map(p => p.id));
  expect(prompts).not.toContain('tastetype');
});

test('a free adult with a pressed type gets the Taste Type prompt; it goes through Discover, never a popup', async ({ page }) => {
  await signIn(page);
  await boot(page);
  await page.evaluate(() => Promise.all([Pro.load(), Pro.typeNow()]));
  const prompts = await page.evaluate(() => Discover.sources.map(f => { try { return f() || []; } catch (e) { return []; } }).flat().map(p => p.id));
  expect(prompts).toContain('tastetype');
  await expect(page.locator('#pro-pay')).toHaveCount(0);
});

test('a failed purchase says so, charges nothing and celebrates nothing; an unconfirmed one does not celebrate either', async ({ page }) => {
  const db = await signIn(page);
  await openPro(page);
  await page.locator('.pl-hero [data-pro-pay]').click();
  const pay = page.locator('#pro-pay');
  db.fail = true;
  await pay.locator('[data-pro-buy]').click();
  await expect(pay.locator('.ps-err')).toContainText('Nothing was charged');
  await expect(pay.locator('[data-pro-buy]')).toBeEnabled();
  await expect(page.locator('#pro-act')).toHaveCount(0);
  db.fail = false; db.noGrant = true;
  await pay.locator('[data-pro-buy]').click();
  await expect(pay.locator('.ps-err')).toContainText('couldn’t confirm');
  await expect(page.locator('#pro-act')).toHaveCount(0);
  await expect(page.locator('#view-pro .pl')).toBeVisible();
});

test('the activation can be skipped, and reduced motion gets the same reveal as fades', async ({ page }) => {
  await signIn(page);
  await openPro(page);
  await page.locator('.pl-hero [data-pro-pay]').click();
  await page.locator('#pro-pay [data-pro-buy]').click();
  await expect(page.locator('#pro-act')).toBeVisible();
  await page.locator('#pro-act .pa-skip').click();
  await expect(page.locator('#pro-act')).toHaveCount(0, { timeout: 2000 });
  await expect(page.locator('#view-pro .pm-top .px-mcard')).toBeVisible();
  await expect(page.locator('#view-pro .pm-top .px-mcard')).toHaveCSS('visibility', 'visible');
});

test('reduced motion: no drawing, no flight, still a clear confirmation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await openPro(page);
  await page.locator('.pl-hero [data-pro-pay]').click();
  await page.locator('#pro-pay [data-pro-buy]').click();
  await expect(page.locator('#pro-act .pa-state')).toContainText('active');
  await expect(page.locator('#pro-act')).toHaveCount(0, { timeout: 6000 });
  await expect(page.locator('#view-pro .pm')).toBeVisible();
});

test('members: PRO in the brand header on Home; free accounts keep the tagline', async ({ page }) => {
  await signIn(page, { pro: true });
  await boot(page);
  await page.evaluate(() => Pro.load());
  await page.evaluate(() => goToView('home'));
  await expect(page.locator('header .brand-text .brand-pro')).toHaveText('PRO');
  if (SHOTS) await page.locator('.wrap > header').screenshot({ path: path.join(SHOTS, 'header-member.png') });
  page.evaluate(() => Pro._endLab());
  await page.locator('#ask-yes').click();
  await expect(page.locator('header .brand-text .brand-pro')).toHaveCount(0);
});

// RECORD=<dir>: the purchase and activation as numbered 30fps frames, for
// review (ffmpeg makes the video). Live screen recording drops frames during
// compositor animations, so time is virtual: setTimeout is queued and every
// animation is paused and stepped, one frame per screenshot.
test('recording: the purchase and activation, frame by frame', async ({ page }) => {
  test.skip(!process.env.RECORD, 'set RECORD=<dir>');
  test.setTimeout(240000);
  await signIn(page);
  await openPro(page);
  await page.locator('.pl-hero [data-pro-pay]').click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const vt = window.__vt = { now: 0, q: [], id: 1 };
    window.setTimeout = (fn, ms, ...a) => { const id = vt.id++; vt.q.push({ at: vt.now + (+ms || 0), fn: () => fn(...a), id }); return id; };
    window.clearTimeout = id => { vt.q = vt.q.filter(x => x.id !== id); };
    window.__step = dt => {
      vt.now += dt;
      for (;;) { vt.q.sort((x, y) => x.at - y.at); const n = vt.q[0]; if (!n || n.at > vt.now) break; vt.q.shift(); try { n.fn(); } catch (e) {} }
      for (const a of document.getAnimations()) {
        if (!a.__vt) { a.__vt = 1; a.pause(); a.currentTime = 0; continue; }
        const end = a.effect.getComputedTiming().endTime;
        const t = (a.currentTime || 0) + dt;
        if (Number.isFinite(end) && t >= end) { a.finish(); a.__vt = 2; } else if (a.__vt === 1) a.currentTime = t;
      }
    };
  });
  const dir = process.env.RECORD, dt = 1000 / 30;
  let f = 0, after = -1;
  const snap = () => page.screenshot({ path: path.join(dir, 'f' + String(f++).padStart(4, '0') + '.png') });
  for (let i = 0; i < 12; i++) { await page.evaluate(d => __step(d), dt); await snap(); }
  await page.locator('#pro-pay [data-pro-buy]').dispatchEvent('click');
  for (let i = 0; i < 400; i++) {
    await page.evaluate(d => __step(d), dt);
    await page.waitForTimeout(15);
    await snap();
    const gone = await page.locator('#pro-act').count() === 0 && f > 40;
    if (gone && after < 0) after = 40;
    if (after >= 0 && --after === 0) break;
  }
});

// SHOWCASE=<dir>: every Pro surface, settled (reduced motion so nothing is
// caught mid-reveal), at iPhone size and on a desktop window.
for (const [vw, vh, tag] of [[390, 844, 'phone'], [1280, 820, 'desk']]) {
  test('showcase: ' + tag, async ({ browser }) => {
    test.skip(!process.env.SHOWCASE, 'set SHOWCASE=<dir>');
    test.setTimeout(120000);
    const dir = process.env.SHOWCASE;
    const shotTo = async (page, name, sel) => {
      await page.waitForTimeout(500);
      const o = { path: path.join(dir, tag + '-' + name + '.png') };
      if (sel) await page.locator(sel).first().screenshot(o); else await page.screenshot(o);
    };
    for (const pro of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, reducedMotion: 'reduce', serviceWorkers: 'block' });
      const page = await ctx.newPage();
      await page.context().route('**/*', async route => {
        const u = new URL(route.request().url());
        if (u.hostname.endsWith('supabase.co')) return route.fulfill({ json: u.pathname.includes('/auth/') ? { user: null, session: null } : [], headers: { 'content-range': '0-0/0' } });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ json: [] });
        if (!/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) return route.fulfill({ body: '' });
        return route.continue();
      });
      await signIn(page, { pro });
      await openPro(page);
      await page.evaluate(() => { document.querySelectorAll('.discover-dock, #discover, [class*="disc-"]').forEach(e => e.remove()); });
      const who = pro ? 'member' : 'free';
      await shotTo(page, who + '-top');
      if (!pro) {
        for (const [i, sel] of ['.pl-ch >> nth=0', '.pl-ch >> nth=1', '.pl-ch >> nth=2', '.pl-close'].entries()) {
          await page.locator(sel).scrollIntoViewIfNeeded(); await shotTo(page, 'free-ch' + i, sel);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator('.pl-hero [data-pro-pay]').click();
        await page.waitForTimeout(700);
        await shotTo(page, 'sheet');
        await page.locator('#pro-pay .modal-close').click();
      } else {
        for (const [i, sel] of ['.px-type', '.px-artist', '#pro-membership'].entries()) { await page.locator(sel).scrollIntoViewIfNeeded(); await shotTo(page, 'dna' + i, sel); }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator('[data-pro-tab="stats"]').click(); await page.waitForTimeout(300);
        for (const [i, sel] of ['.px-tl', '.px-mp'].entries()) { await page.locator(sel).scrollIntoViewIfNeeded(); await shotTo(page, 'stats' + i, sel); }
        await page.locator('[data-pro-tab="looks"]').click(); await page.waitForTimeout(300);
        await shotTo(page, 'looks', '.px-looks');
        await page.evaluate(() => goToView('home')); await shotTo(page, 'home-header', '.wrap > header');
        await page.evaluate(() => goToView('profile')); await page.waitForTimeout(800); await shotTo(page, 'profile');
      }
      await page.evaluate(() => goToView('about')); await page.waitForTimeout(600);
      if (await page.locator('.pro-dna-entry').count()) { await page.locator('.pro-dna-entry').scrollIntoViewIfNeeded(); await shotTo(page, who + '-about', '.pro-dna-entry'); }
      await page.evaluate(() => goToView('rewards')); await page.waitForTimeout(600);
      if (await page.locator('#pro-shelf').count()) { await page.locator('#pro-shelf').scrollIntoViewIfNeeded(); await shotTo(page, who + '-shop', '#pro-shelf'); }
      await page.evaluate(() => openSettings()); await page.waitForTimeout(600);
      await shotTo(page, who + '-settings', '#set-pro');
      await ctx.close();
    }
  });
}
