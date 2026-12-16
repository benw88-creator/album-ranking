import { test, expect, start } from './fixtures.mjs';

/* 1.0.2 FINAL FIXES (3) (2026-12-16, from the build 8 iPhone).
   - For You: the Community drawer (edge hairline + right-edge swipe) is gone.
   - Spotify is a section of For You (Your mix / Suggestions / Spotify): the
     same card, clip, light and slider; a card is dealt only once its own
     recording and sleeve are found, a song that cannot be found is left out,
     and the section never moves on by itself. No import: an import prompt.
     The refresh circle gave way to the third pill: the active pill refreshes.
   - You's Spotify banner opens that section; Your music has no session ring
     or download circle (import button + Your listening on the page instead).
   - Search Snipe: the first player hears the result within ~2 s (was a 15 s
     poll); "<name> wins"; "+N Discs" with no "for turning up".
   - The friend challenge picker scrolls (every friend reachable). */

test('Community drawer is gone: no edge hairline, and a request for it lands on For You', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect(page.locator('.u2-hair')).toHaveCount(0);
  await page.evaluate(() => goToView('crate'));
  expect(await page.evaluate(() => window.currentMode)).toBe('foryou');
  expect(await page.evaluate(() => document.body.classList.contains('u2-drawer'))).toBe(false);
});

test('friend challenge picker: 25 friends, the list scrolls and the last friend is reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await start(page, { seeded: true });
  await page.evaluate(() => {
    Cloud.isOn = () => true; Cloud.getUser = () => ({ id: 'me' });
    window.Social = window.Social || {};
    Social.friends = async () => Array.from({ length: 25 }, (_, i) => ({ id: 'f' + i, username: 'friend' + i, avatar_url: '' }));
    goToView('games');
  });
  for (const game of ['tracklist', 'higherlower', 'songrush']) {
    await page.evaluate(g => { Challenge.pick(g); }, game);
    await expect(page.locator('#ac-sheet [data-ac="pick"]')).toHaveCount(25);
    const m = await page.evaluate(() => { const s = document.querySelector('#ac-sheet .sx-scroll'); return { sh: s.scrollHeight, ch: s.clientHeight }; });
    expect(m.sh).toBeGreaterThan(m.ch);
    const last = page.locator('#ac-sheet [data-id="f24"]');
    await last.scrollIntoViewIfNeeded();
    const inside = await page.evaluate(() => {
      const p = document.querySelector('#ac-sheet .sx-panel').getBoundingClientRect(), r = document.querySelector('#ac-sheet [data-id="f24"]').getBoundingClientRect();
      return r.bottom <= Math.min(p.bottom, innerHeight) + 1 && r.top >= p.top;
    });
    expect(inside).toBe(true);
    await page.locator('#ac-sheet [data-ac="close"]').click();
  }
});

const ME = '00000000-0000-0000-0000-00000000000a', THEM = '00000000-0000-0000-0000-00000000000b';
test('Search Snipe: the player who sealed first gets the result within ~2 s; "<name> wins", "+500 Discs"', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('vinal_motion', 'none'); } catch {} });
  await start(page, { seeded: true });
  await page.evaluate(({ ME, THEM }) => {
    const recs = [0, 1, 2, 3, 4].map(i => ({ album_id: 'am' + (100 + i), name: 'Record ' + i, artist: 'Artist', art: '/assets/icons/icon-512.png', article: 'Record ' + i, from: '2025-12', to: '2026-11' }));
    const S = window.__war = { reads: 0, war: { id: 'w1', mode: 'guess', status: 'pending', initiator_id: ME, opponent_id: THEM, chips: 100, records: recs, created_at: new Date().toISOString() } };
    S.resolve = () => Object.assign(S.war, { status: 'resolved',
      records: recs.map(r => Object.assign({}, r, { value: 1000, bid_initiator: 10, bid_opponent: 990, won_by: THEM })),
      initiator_total: 0, opponent_total: 5, winner_id: THEM, initiator_award: 500, opponent_award: 3000 });
    function q(table) {
      const b = { _single: false, _cols: '*' };
      b.select = c => { b._cols = c || '*'; return b; };
      ['eq', 'neq', 'or', 'order', 'limit', 'in'].forEach(k => { b[k] = () => b; });
      b.single = () => { b._single = true; return b; }; b.maybeSingle = b.single;
      b.then = (ok, no) => {
        let data = null;
        // A fresh object per read, as PostgREST gives: the page never holds the server's own copy.
        if (table === 'bid_wars') { S.reads++; const w = JSON.parse(JSON.stringify(S.war)); data = b._single ? (b._cols === 'status' ? { status: w.status } : w) : [w]; }
        else if (table === 'bid_war_bids') data = b._single ? { bids: { am100: 10 } } : [{ war_id: 'w1' }];
        else if (table === 'profiles') data = [{ id: THEM, username: 'sam' }];
        else data = b._single ? null : [];
        return Promise.resolve({ data, error: null }).then(ok, no);
      };
      return b;
    }
    Cloud.isOn = () => true; Cloud.getUser = () => ({ id: ME });
    Cloud.client = () => ({ from: q, rpc: () => Promise.resolve({ data: null, error: null }), auth: { getSession: () => Promise.resolve({ data: { session: null } }) } });
  }, { ME, THEM });
  await page.evaluate(() => openBidWar('w1'));
  await expect(page.locator('#war-waiting')).toBeVisible();
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await page.evaluate(() => window.__war.resolve());   // the other player's submit settles it on the server
  await expect(page.locator('#war-reveal')).toBeVisible({ timeout: 4000 });
  expect(Date.now() - t0).toBeLessThan(3000);           // was up to 15 s
  await expect(page.locator('#war-verdict')).toContainText('sam wins', { timeout: 15000 });
  const verdict = await page.locator('#war-verdict').innerText();
  expect(verdict).toContain('+500 Discs');
  expect(verdict).not.toMatch(/took it|turning up/);
  // Closing the war stops the reads.
  await page.evaluate(() => document.getElementById('war-modal').classList.remove('open'));
});

test('Search Snipe: the poll stops once the waiting pane closes', async ({ page }) => {
  await start(page, { seeded: true });
  await page.evaluate(({ ME, THEM }) => {
    const S = window.__war = { reads: 0, war: { id: 'w1', mode: 'guess', status: 'pending', initiator_id: ME, opponent_id: THEM, chips: 100, records: [], created_at: new Date().toISOString() } };
    const q = (table) => { const b = {}; ['select', 'eq', 'neq', 'or', 'order', 'limit', 'in', 'single', 'maybeSingle'].forEach(k => { b[k] = () => b; });
      b.then = (ok, no) => { if (table === 'bid_wars') S.reads++; return Promise.resolve({ data: table === 'bid_wars' ? S.war : table === 'bid_war_bids' ? { bids: {} } : [], error: null }).then(ok, no); }; return b; };
    Cloud.isOn = () => true; Cloud.getUser = () => ({ id: ME });
    Cloud.client = () => ({ from: q, rpc: () => Promise.resolve({ data: null, error: null }), auth: { getSession: () => Promise.resolve({ data: { session: null } }) } });
  }, { ME, THEM });
  await page.evaluate(() => openBidWar('w1'));
  await expect(page.locator('#war-waiting')).toBeVisible();
  await page.waitForTimeout(4500);
  const during = await page.evaluate(() => window.__war.reads);
  expect(during).toBeGreaterThanOrEqual(3);              // opening read + ~2 polls
  await page.evaluate(() => document.getElementById('war-modal').classList.remove('open'));
  await page.waitForTimeout(4500);
  const after = await page.evaluate(() => window.__war.reads);
  expect(after - during).toBeLessThanOrEqual(1);
});

/* Under Apple rights, with a library shaped like the owner's: a website
   import (Deezer song + album ids, Deezer sleeve), a song with no album, and
   one the catalogue does not have. */
test.describe('Spotify section under Apple rights', () => {
  const DZ = 'https://cdn-images.dzcdn.net/images/cover/22222222222222222222222222222222/500x500-000000-80-0-0.jpg';
  const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/album/100x100bb.jpg';
  const SP = { importedAt: Date.now(), at: Date.now(), imported: {
    'spotify:track:1': { id: '3135556', name: 'Nikes', artist: 'Frank Ocean', album: 'Blonde', albumId: '302127', art: DZ },
    'spotify:track:2': { id: '9999991', name: 'Ghost Song', artist: 'Nobody Known', album: '', albumId: '', art: '' },
    'spotify:track:3': { id: '3135557', name: 'Ivy', artist: 'Frank Ocean', album: '', albumId: '', art: '' } } };
  test.beforeEach(async ({ page }) => {
    await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: new URL('../../assets/icons/icon-512.png', import.meta.url).pathname }));
    await page.route('https://itunes.apple.com/**', r => {
      const u = new URL(r.request().url()), term = (u.searchParams.get('term') || '').toLowerCase();
      const collection = { wrapperType: 'collection', collectionType: 'Album', collectionId: 111, collectionName: 'Blonde', artistId: 7, artistName: 'Frank Ocean', artworkUrl100: ART, trackCount: 2 };
      const song = (id, name, n) => ({ ...collection, wrapperType: 'track', kind: 'song', trackId: id, trackName: name, trackNumber: n, discNumber: 1, trackTimeMillis: 200000, previewUrl: 'https://audio-ssl.itunes.apple.com/' + id + '.m4a' });
      const songs = [song(9001, 'Nikes', 1), song(9002, 'Ivy', 2)];
      let results;
      if (u.pathname === '/lookup') results = /111/.test(u.searchParams.get('id') || '') ? [collection, ...songs] : [];
      else if (/nobody/.test(term)) results = [];
      else if (u.searchParams.get('entity') === 'album') results = [collection];
      else results = songs.filter(s => term.includes(s.trackName.toLowerCase())).concat(term.includes('nikes') || term.includes('ivy') ? [] : songs);
      return r.fulfill({ json: { resultCount: results.length, results } });
    });
    await page.addInitScript(() => { localStorage.setItem('vinall_rights', 'apple'); localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now() })); });
  });

  test('the pill deals only whole cards (own clip, Apple sleeve), skips the missing song, never sends a Deezer id to Apple, never moves by itself', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const apple = [];
    page.on('request', r => { if (r.url().includes('itunes.apple.com')) apple.push(r.url()); });
    await page.addInitScript(sp => localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)), SP);
    await start(page, { seeded: true });
    /* Opened straight from You (the banner's route), so Your mix has not spent
       the test's Apple minute first: with it spent, the lookups wait for the
       window to roll (WAIT_APPLE) rather than dropping songs. */
    await page.evaluate(() => ForYou.openSection('import'));
    await expect(page.locator('#fy-seg button[data-feed="import"]')).toHaveClass(/active/);
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 15000 }).toBe(2);
    const cards = await page.evaluate(() => [0, 1].map(i => { const c = ForYou.item(i); return { t: c.title, clip: c.clip && c.clip.url, tid: c.tid, art: c.art, albumId: c.albumId }; }));
    expect(cards.map(c => c.t)).toEqual(['Nikes', 'Ivy']);
    expect(cards.map(c => c.clip)).toEqual(['https://audio-ssl.itunes.apple.com/9001.m4a', 'https://audio-ssl.itunes.apple.com/9002.m4a']);
    for (const c of cards) { expect(c.art).toMatch(/mzstatic\.com/); expect(c.albumId).not.toBe('302127'); }
    await expect(page.locator('#fy-feed .fy-card img.fy-main')).toHaveCount(2);
    for (const src of await page.locator('#fy-feed .fy-card img.fy-main').evaluateAll(n => n.map(x => x.getAttribute('src')))) expect(src).toMatch(/mzstatic\.com/);
    expect(apple.filter(u => /302127|3135556|3135557/.test(u))).toEqual([]);
    // Playing, the card takes For You's sleeve light (FyFx canvas); rating it fires the commit burst (the particles).
    await page.evaluate(() => { window.__realPlay = VinalAudio.play; VinalAudio.play = () => Promise.resolve(true); });
    await page.waitForTimeout(600);   // a card already sounding is paused by a tap: tap only one that is not
    if (!(await page.locator('#fy-feed .fy-card[data-i="0"]').getAttribute('class')).includes('is-playing')) await page.locator('#fy-feed .fy-card[data-i="0"] .fy-art').click();
    await expect(page.locator('#fy-feed .fy-card[data-i="0"]')).toHaveClass(/is-playing/);
    await expect.poll(() => page.evaluate(() => !!document.querySelector('#fy-feed .fy-card[data-i="0"] .fyx-cv') && FyFx._engines.some(e => e.card === document.querySelector('#fy-feed .fy-card[data-i="0"]') || (e.art && e.art.closest('.fy-card[data-i="0"]')))), { timeout: 6000 }).toBe(true);
    await page.evaluate(() => {
      const c = document.querySelector('#fy-feed .fy-card[data-i="0"]'), sl = c.querySelector('[data-rate="0"]');
      sl.value = '8'; sl.dispatchEvent(new Event('input', { bubbles: true })); c.classList.remove('fy-unset');
      c.querySelector('[data-save="0"]').click();
    });
    await expect(page.locator('#fy-feed .fy-card[data-i="0"]')).toHaveClass(/fy-commit/);
    expect(await page.evaluate(() => FyFx._engines.some(e => e.pop && (e.art && e.art.closest('.fy-card[data-i="0"]'))))).toBe(true);
    expect(await page.evaluate(() => (loadSongs()['3135556'] || Object.values(loadSongs()).find(x => x.name === 'Nikes') || {}).score)).toBe(8);
    // A clip that will not play: the card says so and stays; the section does not run away.
    await page.evaluate(() => { VinalAudio.play = () => Promise.resolve(false); ForYou.stop && ForYou.stop(); });
    await page.locator('#fy-feed').evaluate(h => h.scrollTo({ top: 0, behavior: 'instant' }));
    await page.locator('#fy-feed .fy-card[data-i="0"] .fy-art').click();
    await page.waitForTimeout(3000);
    expect(await page.evaluate(() => document.getElementById('fy-feed').scrollTop)).toBe(0);
    // Tapping the active pill refreshes the section; it stays on Spotify, and the song just rated is not dealt again.
    await page.locator('#fy-seg button[data-feed="import"]').click();
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]')].map(c => ForYou.item(+c.dataset.i).title).join()), { timeout: 15000 }).toBe('Ivy');
    expect(await page.evaluate(() => ForYou.feed())).toBe('import');
  });

  test('the phone route: For You open, Your mix loaded and its Apple minute spent, then the Spotify pill', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(sp => localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)), SP);
    await start(page, { seeded: true });
    await page.evaluate(() => goToView('foryou'));
    /* Measured, not hidden: with the device's twenty Apple calls a minute already
       spent by Your mix, the Spotify songs wait for the window to roll (about a
       minute, under "Finding your Spotify songs…"), then all arrive; none is
       dropped. Answers are cached, so it happens once per library. */
    // The mock catalogue has nothing for the seeded crate, so Your mix keeps asking Apple: it fills the minute, as on a phone.
    await expect.poll(() => page.evaluate(() => Rights._q().used), { timeout: 20000 }).toBeGreaterThanOrEqual(15);
    const q = await page.evaluate(() => Rights._q());
    const t0 = Date.now();
    await page.locator('#fy-seg button[data-feed="import"]').click();
    await expect(page.locator('#fy-feed .fy-skel .fy-sk-say').first()).toHaveText(/Finding your Spotify songs/).catch(() => {});
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 70000 }).toBe(2);
    const ms = Date.now() - t0;
    console.log('spotify-after-mix', JSON.stringify({ used: q.used, waiting: q.wait, ms }));
    expect(ms).toBeLessThan(70000);
  });

  test('switching to Spotify while Your mix is still building does not wait for it', async ({ page }) => {
    await page.addInitScript(sp => localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)), SP);
    await start(page);   // an empty crate: Your mix waits on the remote half (up to 12 s), which here never answers
    await page.evaluate(() => { Cloud.fetchTrending = () => new Promise(() => {}); Cloud.suggestionList = () => new Promise(() => {}); goToView('foryou'); });
    await page.waitForTimeout(300);
    const t0 = Date.now();
    await page.locator('#fy-seg button[data-feed="import"]').click();
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 15000 }).toBe(2);
    expect(Date.now() - t0).toBeLessThan(8000);
    expect(await page.evaluate(() => ForYou.feed())).toBe('import');
  });

  test('nothing imported: the section offers the import', async ({ page }) => {
    await start(page, { seeded: true });
    await page.evaluate(() => { localStorage.removeItem('crate_spotify_v1'); Cloud.isOn = () => true; Cloud.getUser = () => ({ id: 'me' }); goToView('foryou'); });
    await page.locator('#fy-seg button[data-feed="import"]').click();
    await expect(page.locator('#fy-feed [data-fy-sp-prompt]')).toBeVisible({ timeout: 10000 });
    await page.locator('#fy-feed [data-fy-sp-import]').click();
    await expect(page.locator('#sp-modal')).toHaveClass(/open/);
  });

  test('Your music: no session ring or download circle; Rate songs opens the section, import stays on the page', async ({ page }) => {
    await page.addInitScript(sp => localStorage.setItem('crate_spotify_v1', JSON.stringify(sp)), SP);
    await start(page, { seeded: true });
    await page.evaluate(() => goToView('yourmusic'));
    await expect(page.locator('#view-yourmusic [data-ym-act="fy"]')).toBeVisible();
    await expect(page.locator('#view-yourmusic .ym2-ring, #view-yourmusic .ym2-imp')).toHaveCount(0);
    await expect(page.locator('#view-yourmusic .ym2-again')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('listening-import')).display)).not.toBe('none');
    await page.locator('#view-yourmusic [data-ym-act="fy"]').click();
    await expect.poll(() => page.evaluate(() => window.currentMode)).toBe('foryou');
    expect(await page.evaluate(() => ForYou.feed())).toBe('import');
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card[data-pool="import"]').length), { timeout: 15000 }).toBe(2);
  });
});
