// Arcade 1.0.2 friend challenges (assets/challenge.js) and friends-only boards.
// Two players in one page: an in-page fake with the arcade_challenge_* contract
// (supabase/migrations/20261213120000_arcade_friend_challenges.sql) and an
// identity switch. The real functions, their permissions and server-side
// scoring are checked against Lab by scripts/sql-checks/arcade-challenges.sql.
import { test, expect, start } from './fixtures.mjs';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const SONGS = ['Hey Jude', 'Let It Be', 'Come Together', 'Yesterday', 'Here Comes The Sun', 'Something', 'Help!', 'Blackbird',
  'Penny Lane', 'In My Life', 'Strawberry Fields Forever', 'Eleanor Rigby', 'Twist And Shout', 'Get Back', 'Revolution',
  'Paint It, Black', 'Day Tripper', 'Drive My Car', 'Taxman', 'Michelle', 'Girl', 'Norwegian Wood', 'Nowhere Man', 'Rain',
  'Help Me', 'Across The Universe'];

async function fake(page, opts = {}) {
  await page.evaluate(({ A, B, opts }) => {
    const S = window.__ac = { me: A, rows: {}, decks: {}, calls: [], offline: false, friends: opts.friends !== false, board: opts.board || null };
    const P = { [A]: { id: A, username: 'ayo' }, [B]: { id: B, username: 'bea' } };
    const scoreOf = (g, r) => g === 'songrush' ? (r.ev || []).filter(e => e[0] >= 0).length * 100 : g === 'higherlower' ? (r.streak || 0) * 10 : (r.correct || 0) * 1000;
    const view = (c, me) => {
      const init = c.initiator_id === me, foe = init ? c.opponent_id : c.initiator_id;
      const m = init ? c.i : c.o, t = init ? c.o : c.i, show = m.done || c.status !== 'pending';
      return { id: c.id, game: c.game, params: c.params, status: c.status, role: init ? 'initiator' : 'opponent', expires_at: new Date(Date.now() + 72 * 3600e3).toISOString(),
        foe: P[foe], mine: { started: !!m.started, done: !!m.done, score: m.score }, theirs: { started: !!t.started, done: !!t.done, score: show ? t.score : null },
        turn: c.status === 'pending' && !m.done, outcome: c.status !== 'resolved' ? null : c.winner == null ? 'draw' : c.winner === me ? 'won' : 'lost' };
    };
    const side = (c) => c.initiator_id === S.me ? c.i : c.o;
    const api = {
      social_friends: () => S.friends ? [P[S.me === A ? B : A]] : [],
      arcade_challenge_list: () => Object.values(S.rows).filter(c => c.initiator_id === S.me || c.opponent_id === S.me).map(c => view(c, S.me)),
      arcade_challenge_create: ({ p_game, p_opponent, p_label, p_deck }) => {
        const id = 'c' + (Object.keys(S.rows).length + 1);
        S.rows[id] = { id, game: p_game, initiator_id: S.me, opponent_id: p_opponent, params: { label: p_label || 'Value' }, status: 'pending', i: {}, o: {} };
        S.decks[id] = p_deck;
        return view(S.rows[id], S.me);
      },
      arcade_challenge_start: ({ p_id }) => {
        const c = S.rows[p_id]; if (!c) return { error: 'not_found' };
        if (c.status !== 'pending') return { error: c.status };
        const m = side(c); if (m.done) return { error: 'already_played' }; if (m.started) return { error: 'in_progress' };
        m.started = 1;
        return { challenge: view(c, S.me), deck: S.decks[p_id], started_at: new Date().toISOString(), now: new Date().toISOString(), remaining: c.game === 'higherlower' ? 2 : null };
      },
      arcade_challenge_submit: ({ p_id, p_result }) => {
        const c = S.rows[p_id], m = side(c);
        if (m.done) return { challenge: view(c, S.me), duplicate: true };
        m.done = 1; m.result = p_result; m.score = scoreOf(c.game, p_result);
        if (c.i.done && c.o.done) { c.status = 'resolved'; c.winner = c.i.score > c.o.score ? c.initiator_id : c.o.score > c.i.score ? c.opponent_id : null; }
        return { challenge: view(c, S.me) };
      },
      arcade_challenge_decline: ({ p_id }) => { const c = S.rows[p_id]; c.status = 'declined'; return { challenge: view(c, S.me) }; },
      game_board: () => S.board || { rows: [], total: 0, me: null, friends: 0 }
    };
    const chain = () => { const q = { then: (f, r) => Promise.resolve({ data: [], error: null }).then(f, r) }; return new Proxy(q, { get: (t, k) => k === 'then' ? t.then : () => chain() }); };
    window.Cloud.isOn = () => true;
    window.Cloud.getUser = () => ({ id: S.me });
    window.Cloud.client = () => ({
      rpc: (name, args) => {
        S.calls.push([name, args]);
        if (S.offline && name === 'arcade_challenge_submit') return Promise.reject(new TypeError('Load failed'));
        return Promise.resolve({ data: api[name] ? api[name](args || {}) : null, error: null });
      },
      from: () => chain(),
      auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 't' } } }) }
    });
    window.__as = (u) => { S.me = u; window.dispatchEvent(new Event('vinall-viewer-change')); };
  }, { A, B, opts });
}
async function routeSongs(page) {
  await page.route('**/api/catalogue?path=artist-songs*', r => {
    const name = new URL(r.request().url()).searchParams.get('name');
    return r.fulfill({ json: { artist: { id: '1', name }, songs: SONGS, total: SONGS.length, degraded: false, source: 'deezer' } });
  });
}
const lastCall = (page, n) => page.evaluate((n) => { const c = window.__ac.calls.filter(x => x[0] === n); return c.length ? c[c.length - 1][1] : null; }, n);

test.describe('friend challenges', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('vinal_motion', 'none'); } catch {} }); });

  test('Song Rush: challenge a friend, both play the same list, the winner and both scores', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await routeSongs(page);
    await start(page);
    await fake(page);
    await page.evaluate(() => goToView('games'));
    await page.locator('#sr-card').click();
    await page.locator('#sr-pick-in').fill('Test');
    await page.locator('#sr-results [data-sr-artist="Test Artist"]').click();
    await expect(page.locator('#sr-ready')).toHaveText(/Test Artist · \d+ songs/);
    const strip = page.locator('#sr-lobby .ac-strip');
    await expect(strip).toBeVisible();
    await strip.locator('.ac-go').click();
    await expect(page.locator('#ac-sheet')).toHaveClass(/open/);
    await page.locator('#ac-sheet [data-ac="pick"]').click();
    await page.waitForFunction(() => SongRush._test().st && SongRush._test().st.deadline > 0);
    await expect(page.locator('#sr-vs')).toHaveText(/vs bea/);
    const deck = (await lastCall(page, 'arcade_challenge_create')).p_deck;
    expect(deck.s).toEqual(SONGS);
    await page.locator('#sr-input').fill('hey jude');
    await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(1);
    await page.evaluate(() => SongRush._test().setDeadline(30));
    await expect(page.locator('#sr-over')).toBeVisible();
    await expect(page.locator('#sr-o-vs .ac-vs')).toContainText('Waiting for bea');
    const sub = (await lastCall(page, 'arcade_challenge_submit')).p_result;
    expect(sub.ev.length).toBe(1); expect(sub.ev[0][0]).toBe(0);
    await page.locator('#sr-close').click();

    // Bea: the challenge is waiting; accept and play the sealed list.
    await page.evaluate((B) => window.__as(B), B);
    await page.evaluate(() => Challenge.inbox('songrush'));
    const row = page.locator('#ac-sheet .ac-row.ac-turn');
    await expect(row).toContainText('ayo');
    await row.locator('[data-ac="play"]').click();
    await page.waitForFunction(() => SongRush._test().st && SongRush._test().st.deadline > 0);
    await expect(page.locator('#sr-vs')).toHaveText(/vs ayo/);
    await expect(page.locator('#sr-total')).toHaveText(String(SONGS.length));
    await page.locator('#sr-input').fill('let it be');
    await page.locator('#sr-input').fill('come together');
    await expect(page.locator('#sr-chips .sr-chip')).toHaveCount(2);
    await page.evaluate(() => SongRush._test().setDeadline(30));
    await expect(page.locator('#sr-o-vs .ac-vs')).toHaveClass(/ac-won/);
    await expect(page.locator('#sr-o-vs .ac-vs-row')).toContainText('200');
    await expect(page.locator('#sr-o-vs .ac-vs-row')).toContainText('100');
    expect(errors).toEqual([]);
  });

  test('Higher or Lower: plays the sealed chain in order, files the streak, Value mode only', async ({ page }) => {
    await start(page);
    await fake(page);
    const chain = [1, 2, 3, 4, 5, 6].map(i => ({ n: 'Album ' + i, a: 'Artist', v: i * 1000 }));
    await page.evaluate((chain) => { const S = window.__ac; S.rows.c9 = { id: 'c9', game: 'higherlower', initiator_id: S.me === '00000000-0000-4000-8000-00000000000a' ? '00000000-0000-4000-8000-00000000000b' : S.me, opponent_id: '00000000-0000-4000-8000-00000000000a', params: { label: 'Value' }, status: 'pending', i: { started: 1, done: 1, score: 30 }, o: {} }; S.decks.c9 = { c: chain }; }, chain);
    await page.evaluate(() => Challenge.inbox('higherlower'));
    await page.locator('#ac-sheet [data-ac="play"]').click();
    await expect(page.locator('#hl-play')).toBeVisible();
    await expect(page.locator('#hl-vs-banner')).toContainText('vs bea');
    await expect(page.locator('#hl-left-nm')).toHaveText('Album 1');
    await expect(page.locator('#hl-right-nm')).toHaveText('Album 2');
    await page.locator('#hl-higher').click();
    await expect(page.locator('#hl-right-nm')).toHaveText('Album 3');
    expect(await page.evaluate(() => Challenge._q().c9.r.streak)).toBe(1);   // the run survives a crash
    await page.locator('#hl-higher').click();
    await expect(page.locator('#hl-right-nm')).toHaveText('Album 4');
    await page.locator('#hl-lower').click();                                 // wrong: 4 > 3
    await expect(page.locator('#hl-over')).toBeVisible({ timeout: 4000 });
    await expect(page.locator('#hl-vs .ac-vs')).toHaveClass(/ac-lost/);
    expect((await lastCall(page, 'arcade_challenge_submit')).p_result.streak).toBe(2);
    expect(await page.evaluate(() => Object.keys(Challenge._q()).length)).toBe(0);
    // Back on the start screen the strip shows in Value mode only.
    await page.locator('#hl-again').click();
    await expect(page.locator('#hl-start .ac-strip')).toBeVisible();
    await page.locator('#hl-mode [data-hl-mode="rating"]').click();
    await expect(page.locator('#hl-start .ac-strip')).toBeHidden();
  });

  test('Tracklist: the opponent gets the same albums and the exact same tracks', async ({ page }) => {
    await start(page);
    await fake(page);
    const r = [1, 2, 3, 4, 5].map(i => ({ n: 'Record ' + i, y: '2001', t: ['Song ' + i + 'a', 'Song ' + i + 'b'] }));
    await page.evaluate((r) => { const S = window.__ac; S.rows.c7 = { id: 'c7', game: 'tracklist', initiator_id: '00000000-0000-4000-8000-00000000000b', opponent_id: S.me, params: { label: 'Some Artist' }, status: 'pending', i: { started: 1, done: 1, score: 4000 }, o: {} }; S.decks.c7 = { pool: 12, r }; }, r);
    await page.evaluate(() => Challenge.inbox());
    await page.locator('#ac-sheet [data-ac="play"]').click();
    await expect(page.locator('#g-view-play')).toBeVisible();
    await expect(page.locator('#g-ac-vs-b')).toContainText('vs bea');
    for (let i = 1; i <= 5; i++) {
      await expect(page.locator('#g-track-ol li')).toHaveText(['Song ' + i + 'a', 'Song ' + i + 'b']);
      await page.locator('#g-guess-input').fill(i <= 4 ? 'Record ' + i : 'wrong');
      await page.locator('#g-guess-btn').click();
      await page.locator('#g-next-btn').click();
    }
    await expect(page.locator('#g-view-end')).toBeVisible();
    expect((await lastCall(page, 'arcade_challenge_submit')).p_result.correct).toBe(4);
    await expect(page.locator('#g-ac-vs .ac-vs')).toHaveClass(/ac-draw/);
    await expect(page.locator('#g-again-btn')).toBeHidden();
    // The start screen's strip belongs to Tracklist only.
    await page.evaluate(() => { document.querySelector('#game').classList.remove('open'); });
  });

  test('offline: a result is kept on the device and filed when the connection returns; decline', async ({ page }) => {
    await routeSongs(page);
    await start(page);
    await fake(page);
    await page.evaluate(() => { const S = window.__ac; S.rows.c5 = { id: 'c5', game: 'songrush', initiator_id: '00000000-0000-4000-8000-00000000000b', opponent_id: S.me, params: { label: 'The Beatles' }, status: 'pending', i: { started: 1, done: 1, score: 100 }, o: {} }; S.decks.c5 = { s: Array.from({ length: 30 }, (_, i) => 'Song ' + i) }; S.offline = true; });
    await page.evaluate(() => Challenge.inbox('songrush'));
    await page.locator('#ac-sheet [data-ac="play"]').click();
    await page.waitForFunction(() => SongRush._test().st && SongRush._test().st.deadline > 0);
    await page.locator('#sr-input').fill('song 3');
    await page.evaluate(() => SongRush._test().setDeadline(30));
    await expect(page.locator('#sr-o-vs .ac-vs')).toContainText('back online');
    expect(await page.evaluate(() => Object.keys(Challenge._q()))).toEqual(['c5']);
    await page.evaluate(() => { window.__ac.offline = false; window.dispatchEvent(new Event('online')); });
    await page.waitForFunction(() => window.__ac.rows.c5.o.done === 1);
    expect(await page.evaluate(() => Object.keys(Challenge._q()).length)).toBe(0);
    // a second challenge, declined
    await page.locator('#sr-close').click();
    await page.evaluate(() => { const S = window.__ac; S.rows.c6 = { id: 'c6', game: 'songrush', initiator_id: '00000000-0000-4000-8000-00000000000b', opponent_id: S.me, params: { label: 'Oasis' }, status: 'pending', i: {}, o: {} }; S.decks.c6 = { s: [] }; });
    await page.evaluate(() => Challenge.inbox('songrush'));
    await page.locator('#ac-sheet [data-row="c6"] [data-ac="decline"]').click();
    await expect(page.locator('#ac-sheet [data-row="c6"]')).toContainText('Declined');
  });

  test('no friends: the picker and the boards show Add Friends; boards are friends only', async ({ page }) => {
    await start(page);
    await fake(page, { friends: false });
    await page.evaluate(() => { Challenge.pick('songrush'); });
    await expect(page.locator('#ac-sheet .sx-empty [data-ac="people"]')).toBeVisible();
    await expect(page.locator('#ac-sheet .sx-empty [data-ac="invite"]')).toBeVisible();
    await page.locator('#ac-sheet [data-ac="close"]').click();
    await page.evaluate(() => { window.__ac.board = { rows: [{ user_id: '00000000-0000-4000-8000-00000000000a', username: 'ayo', score: 45, elapsed_ms: 9000 }], total: 1, friends: 0, me: { rank: 1, score: 45, elapsed_ms: 9000 } }; });
    await page.evaluate(() => Boards.open({ game: 'higherlower' }));
    await expect(page.locator('#gb-list .gb-nofriends')).toBeVisible();
    await expect(page.locator('#gb-me')).toContainText('45');
    await expect(page.locator('#leaderboard-modal [data-who]')).toHaveCount(0);
    expect((await lastCall(page, 'game_board')).p_friends).toBe(true);
    await page.locator('#gb-list [data-ac="people"]').click();
    await expect(page.locator('#leaderboard-modal')).not.toHaveClass(/open/);
  });

  test('a challenge notification opens that challenge', async ({ page }) => {
    await start(page);
    await fake(page);
    await page.evaluate(() => { const S = window.__ac; S.rows.c3 = { id: 'c3', game: 'tracklist', initiator_id: '00000000-0000-4000-8000-00000000000b', opponent_id: S.me, params: { label: 'Blur' }, status: 'pending', i: {}, o: {} }; S.decks.c3 = {}; });
    await page.evaluate(() => Go.notif({ id: 'n1', type: 'arcade_challenge', actor_id: '00000000-0000-4000-8000-00000000000b', data: { username: 'bea', game: 'tracklist', challenge_id: 'c3', label: 'Blur' } }));
    await expect(page.locator('#ac-sheet')).toHaveClass(/open/);
    await expect(page.locator('#ac-sheet [data-row="c3"]')).toHaveClass(/ac-focus/);
    expect(await page.evaluate(() => notifText({ type: 'arcade_challenge', data: { username: 'bea', game: 'tracklist', label: 'Blur' } }))).toContain('Guess from Tracklist');
  });
});
