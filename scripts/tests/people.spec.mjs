// People 1.0.2 redesign: People (Friends | Invite), Reach, Notifications inbox.
// Signed in against mocked Supabase: every request is answered here, nothing
// reaches Lab or production. Server rules (caps, awards) are the server's: the
// fixture only echoes the shapes referral_state/referral_check return.
import { test, expect } from './fixtures.mjs';

const ME = '33333333-3333-4333-8333-333333333333';
const uid = n => '33333333-3333-4333-8333-3333333333' + String(n).padStart(2, '0');
const NAMES = ['mara', 'jonah', 'priya', 'theo', 'ines', 'kwame', 'lotte', 'sami'];
const PEOPLE = NAMES.map((n, i) => ({ id: uid(i), username: n, avatar_url: '', bio: '', ratings_visibility: 'public', top3: [] }));

async function signedIn(page, { friends = 0, followers = 0, notifs = false, noSpec = false } = {}) {
  const now = Date.now();
  const iso = ms => new Date(now - ms).toISOString();
  const user = { id: ME, email: 'people@example.test', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { age_band: 'adult' }, created_at: iso(0) };
  const token = [Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: ME, role: 'authenticated', aud: 'authenticated', exp: Math.floor(now / 1000) + 3600 })).toString('base64url'), 'fixture'].join('.');
  const crate = {};
  for (let i = 0; i < 8; i++) crate[String(500 + i)] = { id: String(500 + i), name: 'Record ' + i, artist: 'Artist', art: '/assets/icons/icon-512.png', score: 60 + i, ratedAt: now - i * 1000, savedAt: now - i * 1000 };
  const st = { follows: [], redeemed: [], used: 0, checks: [], redeems: [] };
  const FR = PEOPLE.slice(0, friends);
  const FOLLOWERS = PEOPLE.slice(0, friends + followers);
  await page.addInitScript(({ user, token, crate }) => {
    localStorage.setItem('sb-cqfxyebejpkyhswolrwi-auth-token', JSON.stringify({ access_token: token, refresh_token: 'fixture-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, user }));
    localStorage.setItem('crate_albums_v1', JSON.stringify(crate));
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, step: 9, v: 3 }));
    localStorage.setItem('vinall_local_owner', user.id);
    localStorage.setItem('vinall_ui2', '1');
  }, { user, token, crate });
  await page.route('**/auth/v1/user**', route => route.fulfill({ json: user }));
  await page.route('**/rest/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/rest/v1/')[1];
    const single = (req.headers().accept || '').includes('object+json');
    let body = null; try { body = req.postDataJSON(); } catch {}
    const json = j => route.fulfill({ json: j, headers: { 'content-range': '0-0/0' } });
    if (name === 'rpc/social_friends') return json(FR);
    if (name === 'rpc/referral_my_code') return json('K7R');
    if (name === 'rpc/referral_state') return json({ spec: noSpec ? undefined : { award: 25000, max_redeem: 10, max_paid: 10 }, used: st.used, invited: 0, paid: 0, capped: false, redeemed: st.redeemed });
    if (name === 'rpc/referral_check') { st.checks.push(body.p_code); return json(body.p_code === 'M4P' ? { ok: true, username: 'mara', award: 25000 } : { ok: false, reason: 'unknown_code' }); }
    if (name === 'rpc/referral_redeem') { st.redeems.push(body.p_code); st.used++; st.redeemed.push({ username: 'mara' }); return json({ ok: true, award: 25000, username: 'mara', reason: 'paid' }); }
    if (name === 'rpc/find_user_by_username') { const h = PEOPLE.find(p => p.username === body.uname); return json(h ? [h] : []); }
    if (name.startsWith('rpc/')) return json(null);
    const q = url.searchParams;
    if (name === 'profiles') {
      const ids = /^in\.\((.*)\)$/.exec(q.get('id') || '');
      if (ids) { const want = ids[1].split(',').map(s => s.replace(/"/g, '')); return json(PEOPLE.filter(p => want.includes(p.id))); }
      const p = { id: ME, username: 'tess', discs: 0, ratings_visibility: 'public', owned_themes: ['classic'] };
      return json(single ? p : [p]);
    }
    if (name === 'follows') {
      if (req.method() === 'POST') { st.follows.push(body); return json([]); }
      if (q.get('follower_id') === 'eq.' + ME) {
        const mine = FR.map(p => ({ following_id: p.id })).concat(st.follows.map(f => ({ following_id: f.following_id })));
        const one = q.get('following_id');
        if (one) { const hit = mine.find(r => 'eq.' + r.following_id === one); return json(single ? (hit || null) : (hit ? [hit] : [])); }
        return json(mine);
      }
      if (q.get('following_id') === 'eq.' + ME) return json(FOLLOWERS.map((p, i) => ({ follower_id: p.id, created_at: iso(i * 3600e3) })));
      return json([]);
    }
    if (name === 'notifications') {
      if (req.method() !== 'GET') return json([]);
      return json(notifs ? [
        { id: 'n1', user_id: ME, actor_id: PEOPLE[7].id, type: 'follow', read: false, created_at: iso(60e3), data: { username: 'sami' } },
        { id: 'n2', user_id: ME, actor_id: PEOPLE[0].id, type: 'suggestion', read: true, created_at: iso(86400e3), data: { username: 'mara', kind: 'album', item: { id: '500', name: 'Record 0', artist: 'Artist' } } },
      ] : []);
    }
    return json(single ? null : []);
  });
  await page.goto('/');
  await page.waitForFunction(() => typeof window.goToView === 'function' && window.Cloud && Cloud.isOn && Cloud.isOn());
  return st;
}
const openPeople = async page => { await page.evaluate(() => Go.people()); await expect(page.locator('#view-people')).toBeVisible(); };
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));

test('zero friends: invite card with the real code and award, no dead sections, no overflow at 375', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signedIn(page);
  await openPeople(page);
  const hero = page.locator('#sx-people .pz-hero');
  await expect(hero).toBeVisible();
  await expect(hero.locator('[data-reach-code]')).toHaveText('K7R');
  await expect(hero.locator('[data-reach-award]')).toHaveText('25,000');
  await expect(page.locator('#pz-following-sec')).toBeHidden();
  await expect(page.locator('#pz-tab-invite .pz-tab-tag')).toHaveText('+25,000');
  await noOverflow(page);
  // "Code K7R" goes to the Invite tab.
  await hero.locator('[data-pz-goinvite]').click();
  await expect(page.locator('#pz-invite')).toBeVisible();
  await expect(page.locator('#pz-find')).toBeHidden();
  await expect(page.locator('#reach-copy')).toContainText('K7R');
  await noOverflow(page);
});

test('Invite tab: share glyph is not the house, every Reach control is there, Go.people(reach) selects it', async ({ page }) => {
  await signedIn(page);
  await page.evaluate(() => Go.people('reach'));
  await expect(page.locator('#pz-tab-invite')).toHaveAttribute('aria-selected', 'true');
  for (const id of ['reach-copy', 'reach-share', 'reach-sms', 'reach-link', 'reach-claim', 'reach-claim-in', 'reach-claim-go']) await expect(page.locator('#' + id)).toHaveCount(1);
  const share = await page.locator('#reach-share').innerHTML();
  expect(share).toContain('<svg');
  expect(share).not.toContain('M2 13V7.6L8 2');            // ICONS.share is drawn as a house
  await expect(page.locator('.rx3-slots i')).toHaveCount(10); // max_paid from referral_state
  await expect(page.locator('.rx3-left')).toHaveText('10 of 10 left');
  await expect(page.locator('.rx3-rules')).toContainText('25,000');
  await expect(page.locator('.rx3-rules')).toContainText('up to 10');
  // Tabs: Friends again, by click.
  await page.locator('#pz-tab-find').click();
  await expect(page.locator('#pz-find')).toBeVisible();
  await expect(page.locator('#pz-invite')).toBeHidden();
});

// 1.0.2 QA: a state that comes back without its spec never draws "+0 each / up to 0 friends".
test('Invite tab: a referral state without its spec says invites are unavailable, never zeros', async ({ page }) => {
  await signedIn(page, { noSpec: true });
  await page.evaluate(() => Go.people('reach'));
  await expect(page.locator('#reach-body')).toContainText('Invites aren’t available just now');
  await expect(page.locator('#reach-body')).not.toContainText('+0');
});

test('redeem: a wrong code is refused before the server pays, a right one redeems once', async ({ page }) => {
  const st = await signedIn(page);
  await page.evaluate(() => Go.people('reach'));
  const inp = page.locator('#reach-claim-in'), go = page.locator('#reach-claim-go'), msg = page.locator('#reach-claim-msg');
  await inp.fill('o0i');
  await expect(msg).toContainText('never use O, 0, I, 1 or L');
  await expect(go).toBeDisabled();
  await inp.fill('Q2Q');
  await expect(msg).toContainText('No one has that code');
  await expect(go).toBeDisabled();
  await inp.fill('K7R');
  await expect(msg).toContainText('your own code');
  await inp.fill('m4p');
  await expect(inp).toHaveValue('M4P');
  await expect(msg).toContainText('@mara');
  await expect(go).toBeEnabled();
  await go.click();
  await expect.poll(() => st.redeems).toEqual(['M4P']);
  await expect(page.locator('.rx3-list li')).toHaveCount(1);
  await expect(page.locator('.rx3-left')).toHaveText('9 of 10 left');
});

test('search: exact username, follow from the result, unknown name explained', async ({ page }) => {
  const st = await signedIn(page);
  await openPeople(page);
  await page.locator('#people-search').fill('nobody_here');
  await expect(page.locator('#people-result')).toContainText('No one called');
  await page.locator('#people-search').fill('priya');
  const row = page.locator('#people-result .pz-row');
  await expect(row).toContainText('priya');
  await row.locator('[data-pz-follow]').click();
  await expect.poll(() => st.follows.map(f => f.following_id)).toEqual([PEOPLE[2].id]);
  await expect(row.locator('.pz-follow')).toHaveText('Following');
});

test('populated: requests, friends strip with an invite tile, following list; no overflow at 375', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const st = await signedIn(page, { friends: 6, followers: 2 });
  await openPeople(page);
  await expect(page.locator('#sx-people .pz-fr:not(.pz-fr-add)')).toHaveCount(6);
  await expect(page.locator('#sx-people .pz-fr-add')).toHaveCount(1);
  await expect(page.locator('#sx-people .sx-pp-row')).toHaveCount(2);
  await expect(page.locator('#sx-people .pz-hero')).toHaveCount(0);
  await expect(page.locator('#pz-following-sec')).toBeVisible();
  await expect(page.locator('#pz-following-n')).toHaveText('6');
  await noOverflow(page);
  await page.locator('#sx-people [data-sx-fb2]').first().click();
  await expect.poll(() => st.follows.length).toBe(1);
  // A friend opens their profile.
  await page.locator('#sx-people .pz-fr').first().click();
  await expect.poll(() => page.evaluate(() => window.currentMode + ':' + new URLSearchParams(location.search).get('u'))).toBe('profile:' + PEOPLE[0].id);
});

test('notifications: empty inbox explains itself and routes to both tabs; populated keeps one invite row', async ({ page }) => {
  await signedIn(page);
  await page.evaluate(() => openNotifPanel());
  const list = page.locator('#notif-list');
  await expect(list.locator('.sx-ib-kinds li')).toHaveCount(3);
  await list.locator('[data-sx-people]').click();
  await expect(page.locator('#view-people')).toBeVisible();
  await expect(page.locator('#pz-find')).toBeVisible();
  await page.evaluate(() => openNotifPanel());
  await list.locator('.sx-ib-empty-a [data-sx-invite]').click();
  await expect(page.locator('#pz-invite')).toBeVisible();
});

test('notifications populated: requests first, invite row last', async ({ page }) => {
  await signedIn(page, { notifs: true });
  await page.evaluate(() => openNotifPanel());
  const list = page.locator('#notif-list');
  await expect(list.locator('.sx-ib')).toHaveCount(2);
  await expect(list.locator('.sx-ib-h').first()).toContainText('Requests');
  await expect(list.locator('[data-sx-fb]')).toHaveCount(1);
  await expect(list.locator('.sx-ib-inv')).toHaveCount(1);
  await expect(list.locator('.sx-ib-empty')).toHaveCount(0);
});
