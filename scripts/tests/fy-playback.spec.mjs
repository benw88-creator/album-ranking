import { test, expect, start } from './fixtures.mjs';

/* FOR YOU: THE SONG ON THE CARD IS THE SONG YOU HEAR (1.0.2).

   Every preview url in this fixture names its own recording (`?k=<album>~<n>`),
   and a trace transport records each url the feed hands to the audio engine
   together with the card that was loading at that moment. A url whose
   recording is not that card's (title AND album) is a wrong song, whatever
   the reason: stash restore, a stale clip's retry, a slow answer landing late,
   a by-name search matching a sibling or another version.

   Each album holds the traps the real catalogues have: a plain song and its
   (Live) version, an "Intro" that every album shares, a non-Latin title, and
   a song whose title is a prefix of another ("Love" / "Love Story"). */

const ARTISTS = [501, 502, 503, 504];
const songsOf = alb => [
  alb + ' Love', alb + ' Love Story', alb + ' One', alb + ' One (Live)', 'Intro', '夜に駆ける ' + alb.slice(-2), alb + ' Two', alb + ' Three'
];

async function fixture(page, opts = {}) {
  const state = { stale: new Set(), byName: 0, gen: 0 };
  await page.route(/chart-artists/, r => r.fulfill({ json: { items: ARTISTS.map(id => ({ id: String(id), name: 'Artist ' + id, images: [] })) } }));
  await page.route(/\/api\/catalogue/, r => {
    const u = new URL(r.request().url());
    if ((u.searchParams.get('path') || '') !== 'artist-albums') return r.fallback();
    const aid = u.searchParams.get('id');
    return r.fulfill({ json: { items: Array.from({ length: 6 }, (_, n) => ({
      id: aid + n, name: 'A' + aid + '-R' + n, album_type: 'album', release_date: (2010 + n) + '-01-01',
      images: [{ url: '/assets/icons/icon-512.png' }], artists: [{ id: aid, name: 'Artist ' + aid }] })) } });
  });
  await page.route(/\/api\/preview/, async r => {
    const u = new URL(r.request().url());
    const album = u.searchParams.get('album'), track = u.searchParams.get('track');
    if (opts.delay) await new Promise(ok => setTimeout(ok, opts.delay(album || track)));
    if (track) {
      // A by-name song search. Real catalogues answer with whatever their
      // index ranks first; here that is another version of the song.
      state.byName++;
      return r.fulfill({ json: { tracks: [{ id: '9', title: track + ' (Live)', preview: '/test-preview.wav?k=SEARCH~' + encodeURIComponent(track) }] } });
    }
    const gen = ++state.gen;
    return r.fulfill({ json: { cover: '/assets/icons/icon-512.png', artist: 'x', tracks: songsOf(album).map((title, n) => ({
      id: album.replace(/\D/g, '') + '0' + n, title, ms: 200000,
      preview: '/test-preview.wav?k=' + encodeURIComponent(album + '~' + n) + '&g=' + gen + (state.stale.has(album) ? '&stale=1' : '') })) } });
  });
  // The trace transport: replaces the fixture's local-test provider.
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    if (!window.VinalAudio) return;
    window.__plays = [];
    VinalAudio.register('trace', {
      label: 'Trace', link: () => null,
      // A by-name resolve answers like a real catalogue search can: another
      // version. Counted, because the feed must never need one.
      resolve: t => { window.__byName = (window.__byName || 0) + 1; return Promise.resolve({ url: '/test-preview.wav?k=SEARCH~' + encodeURIComponent(t.title || '') }); },
      // A clip that runs 40x fast when a test asks (window.__fast), so its end and the loop are reached.
      play: function (res) { this.t0 = performance.now();
        // The card asking: the one loading, or (the clip's loop) the one already playing.
        const card = document.querySelector('#fy-feed .fy-card.is-loading') || document.querySelector('#fy-feed .fy-card.is-playing');
        const t = card && card.querySelector('.fy-title'), a = card && card.querySelector('.fy-alb');
        window.__plays.push({ url: res.url, i: card ? +card.dataset.i : null, title: t ? t.textContent : null, album: a ? a.textContent : null });
        return Promise.resolve(!/stale=1/.test(res.url));
      },
      stop: function () { this.t0 = null; },
      position: function () { return window.__fast && this.t0 != null ? (performance.now() - this.t0) / 1000 * 40 : 0; }
    });
    VinalAudio.use('trace');
  }));
  return state;
}

// The recording a url names, and the one a card names.
const urlRec = url => { const k = decodeURIComponent((/[?&]k=([^&]+)/.exec(url) || [])[1] || ''); return k; };
const cardRec = (title, album) => { if (!album) return 'no card was loading'; const n = songsOf(album).indexOf(title); return n < 0 ? '?' : album + '~' + n; };
async function assertPlaysMatch(page) {
  const plays = await page.evaluate(() => window.__plays);
  for (const p of plays) expect(urlRec(p.url), `card ${p.i} "${p.title}" (${p.album}) played ${p.url}`).toBe(cardRec(p.title, p.album));
  return plays;
}
const cards = page => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-end)').length);
async function goCard(page, i) {
  await page.evaluate(i => { const f = document.getElementById('fy-feed'); f.scrollTop = i * f.clientHeight; }, i);
}
async function tapPlay(page, i) {
  await page.evaluate(i => document.querySelector('#fy-feed [data-play="' + i + '"]').click(), i);
}
const visible = page => page.evaluate(() => { const f = document.getElementById('fy-feed'); return Math.round(f.scrollTop / f.clientHeight); });

test('a restored card plays its own recording, never the album\'s first song', async ({ page }) => {
  await fixture(page);
  await start(page);
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(5);
  // Settle on card 0 so the stash holds the cards after it, then leave the app.
  await goCard(page, 0); await page.waitForTimeout(400);
  const before = await page.evaluate(() => [1, 2, 3, 4].map(i => ForYou.item(i)).filter(Boolean).map(c => ({ title: c.title, album: c.albumName })));
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const stash = await page.evaluate(() => Object.keys(localStorage).filter(k => /fy_stash/.test(k)).map(k => JSON.parse(localStorage.getItem(k)))[0]);
  expect(stash && stash.items.length).toBeGreaterThan(1);
  await page.reload();
  await page.waitForFunction(() => typeof window.goToView === 'function');
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(1);
  const shown = await page.evaluate(n => Array.from({ length: n }, (_, i) => ForYou.item(i)).map(c => c && c.title), stash.items.length);
  expect(shown).toEqual(stash.items.map(c => c.title));
  expect(before.map(c => c.title)).toEqual(expect.arrayContaining(shown));
  // Each restored card is played in turn.
  for (let i = 0; i < stash.items.length; i++) {
    await goCard(page, i); await page.waitForTimeout(250);
    await tapPlay(page, i);
    await expect.poll(() => page.evaluate(i => window.__plays.filter(p => p.i === i).length, i), { timeout: 8000 }).toBeGreaterThan(0);
  }
  await assertPlaysMatch(page);
});

test('rapid skipping with slow, out-of-order answers ends on the card in front of you', async ({ page }) => {
  // Every tracklist answers late, by a different amount, so answers land out of order.
  let n = 0;
  await fixture(page, { delay: () => [900, 50, 600, 200, 1200, 0][n++ % 6] });
  await start(page);
  await page.evaluate(() => { localStorage.removeItem('crate_fy_stash_v1'); goToView('foryou'); });
  await expect.poll(() => cards(page), { timeout: 20000 }).toBeGreaterThan(6);
  await tapPlay(page, 0);                                      // unlocks autoplay, as a real first tap does
  await expect.poll(() => page.evaluate(() => window.__plays.length), { timeout: 8000 }).toBeGreaterThan(0);
  // Flick through quickly, back up twice, forward again.
  for (const i of [1, 2, 3, 4, 3, 2, 5, 6, 5]) { await goCard(page, i); await page.waitForTimeout(90); }
  await page.waitForTimeout(2500);
  const plays = await assertPlaysMatch(page);
  const here = await visible(page);
  const last = plays[plays.length - 1];
  expect(last.i).toBe(here);
  const c = await page.evaluate(i => ForYou.item(i), here);
  expect(urlRec(last.url)).toBe(cardRec(c.title, c.albumName));
  // Returning to a card played earlier plays that card again, not its neighbour.
  await goCard(page, 2); await page.waitForTimeout(1500);
  const again = await assertPlaysMatch(page);
  expect(again[again.length - 1].i).toBe(2);
});

test('a stale clip is re-fetched for the same recording, and never swapped for a search result', async ({ page }) => {
  const state = await fixture(page);
  await start(page);
  await page.evaluate(() => { localStorage.removeItem('crate_fy_stash_v1'); goToView('foryou'); });
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(3);
  // Every url the feed already holds for card 1's album is now dead; the next fetch is fresh.
  const alb = await page.evaluate(() => ForYou.item(1).albumName);
  await page.evaluate(a => { for (let i = 0; ForYou.item(i); i++) { const c = ForYou.item(i); if (c.albumName === a && c.clip) c.clip.url += '&stale=1'; } }, alb);
  await tapPlay(page, 0);
  await goCard(page, 1); await page.waitForTimeout(400);
  await tapPlay(page, 1);
  await page.waitForTimeout(2000);
  const plays = await assertPlaysMatch(page);
  const mine = plays.filter(p => p.i === 1);
  expect(mine.length).toBeGreaterThan(1);                       // the stale one, then the fresh one
  expect(mine[mine.length - 1].url).not.toMatch(/stale=1/);
  expect(state.byName + await page.evaluate(() => window.__byName || 0)).toBe(0);   // no song search by name
  await expect(page.locator('.fy-card[data-i="1"]')).not.toHaveClass(/no-clip/);
});

test('a recording that cannot be found again says so instead of playing something else', async ({ page }) => {
  const state = await fixture(page);
  await start(page);
  await page.evaluate(() => { localStorage.removeItem('crate_fy_stash_v1'); goToView('foryou'); });
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(3);
  const alb = await page.evaluate(() => ForYou.item(1).albumName);
  state.stale.add(alb);                                          // every future answer for it is dead too
  await page.evaluate(a => { for (let i = 0; ForYou.item(i); i++) { const c = ForYou.item(i); if (c.albumName === a && c.clip) c.clip.url += '&stale=1'; } }, alb);
  await tapPlay(page, 0);
  await goCard(page, 1); await page.waitForTimeout(400);
  await tapPlay(page, 1);
  await expect(page.locator('.fy-card[data-i="1"]')).toHaveClass(/no-clip/, { timeout: 6000 });
  await assertPlaysMatch(page);
  expect(state.byName + await page.evaluate(() => window.__byName || 0)).toBe(0);
});

test('hiding the app mid-load never starts the clip later on another card', async ({ page }) => {
  await fixture(page, { delay: a => (/R5/.test(a || '') ? 1500 : 0) });
  await start(page);
  await page.evaluate(() => { localStorage.removeItem('crate_fy_stash_v1'); goToView('foryou'); });
  await expect.poll(() => cards(page), { timeout: 20000 }).toBeGreaterThan(3);
  await tapPlay(page, 0);
  await page.waitForTimeout(300);
  // Interruption: the page is hidden and comes back.
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await goCard(page, 1); await page.waitForTimeout(2500);
  const plays = await assertPlaysMatch(page);
  if (plays.length) expect(plays[plays.length - 1].i).toBe(await visible(page));
});

test('restored cards from before recording ids: a shared "Intro", a song with a (Live) twin and a non-Latin title each play their own', async ({ page }) => {
  await fixture(page);
  await start(page);
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(5);
  await goCard(page, 0); await page.waitForTimeout(400);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  // Rewrite the saved stash as an older build wrote it (no tid) onto the trap titles of one album.
  // Planted by an init script: the reload's own pagehide saves the stash again.
  const planted = await page.evaluate(() => {
    const k = Object.keys(localStorage).find(x => /fy_stash/.test(x)), s = JSON.parse(localStorage.getItem(k));
    const base = s.items[0], alb = base.albumName;
    const titles = ['Intro', alb + ' One', alb + ' One (Live)', '夜に駆ける ' + alb.slice(-2)];
    s.items = titles.map((title, j) => { const o = Object.assign({}, base, { title, key: base.albumId + ':' + j, skey: 'trap' + j }); delete o.tid; return o; });
    s.at = Date.now();
    return { k, s, titles };
  });
  const traps = planted.titles;
  await page.addInitScript(({ k, s }) => { if (!sessionStorage.getItem('trap')) { sessionStorage.setItem('trap', '1'); localStorage.setItem(k, JSON.stringify(s)); } }, planted);
  await page.reload();
  await page.waitForFunction(() => typeof window.goToView === 'function');
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(3);
  expect(await page.evaluate(() => [0, 1, 2, 3].map(i => ForYou.item(i).title))).toEqual(traps);
  for (let i = 0; i < 4; i++) {
    await goCard(page, i); await page.waitForTimeout(250);
    await tapPlay(page, i);
    await expect.poll(() => page.evaluate(i => window.__plays.filter(p => p.i === i).length, i), { timeout: 8000 }).toBeGreaterThan(0);
  }
  await assertPlaysMatch(page);
  expect(await page.evaluate(() => window.__byName || 0)).toBe(0);
});

/* The Apple catalogue (the iPhone's path): /api/preview is answered on the
   device by assets/apple.js from batched iTunes lookups. */
test('Apple: an out-of-order batch never files one album\'s songs under another (unavailable instead), and songs carry recording ids', async ({ page }) => {
  const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/x.jpg/100x100bb.jpg';
  const W = (id, name) => ({ wrapperType: 'collection', collectionType: 'Album', collectionId: id, collectionName: name, artistId: 7, artistName: 'Frank Ocean', artworkUrl100: ART, trackCount: 2, collectionViewUrl: 'https://music.apple.com/gb/album/x/' + id });
  const T = (coll, n, name, artist = 'Frank Ocean', aid = 7) => ({ wrapperType: 'track', kind: 'song', artistId: aid, artistName: artist, collectionId: coll, collectionName: 'c' + coll,
    trackId: coll * 10 + n, trackName: name, trackNumber: n, discNumber: 1, trackTimeMillis: 200000, previewUrl: 'https://audio-ssl.itunes.apple.com/p/' + coll + '-' + n + '.m4a',
    trackViewUrl: 'https://music.apple.com/gb/album/x/' + coll + '?i=' + (coll * 10 + n), artworkUrl100: ART });
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ status: 200, body: '' }));
  await page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/lookup') {
      const ids = (u.searchParams.get('id') || '').split(',');
      const rows = { 111: [W(111, 'Blonde'), T(111, 1, 'Nikes'), T(111, 2, 'Ivy')], 222: [W(222, 'Endless'), T(222, 1, 'Ivy'), T(222, 2, 'Rushes')] };
      // Out of order: every wrapper first, then every song.
      const want = ids.filter(i => rows[i]);
      return r.fulfill({ json: { resultCount: 9, results: want.map(i => rows[i][0]).concat(...want.map(i => rows[i].slice(1))) } });
    }
    // A song search for a non-Latin title: another non-Latin song by another non-Latin artist comes first.
    return r.fulfill({ json: { resultCount: 2, results: [T(333, 1, '春雷', 'ヨルシカ', 8), T(444, 1, '夜に駆ける', 'YOASOBI', 9)] } });
  });
  await page.goto('/?rights=apple');
  await page.waitForFunction(() => window.Rights && Rights.ON);
  const r = await page.evaluate(async () => {
    const [a, b] = await Promise.all(['am111', 'am222'].map(id => fetch('/api/preview?artist=Frank%20Ocean&album=x&id=' + id).then(x => x.json())));
    const jp = await fetch('/api/preview?artist=' + encodeURIComponent('米津玄師') + '&track=' + encodeURIComponent('夜に駆ける')).then(x => x.json());
    return { a: a.tracks, b: b.tracks, jp: jp.tracks };
  });
  for (const [list, coll] of [[r.a, 111], [r.b, 222]]) {
    for (const t of list) {
      expect(t.preview).toContain('/p/' + coll + '-');
      expect(t.id).toMatch(new RegExp('^am' + coll + '\\d$'));
    }
  }
  expect(r.b.map(t => t.title)).toEqual(['Ivy', 'Rushes']);
  // Blonde's songs came after Endless's wrapper in this answer: they are not filed under Endless (above), and
  // Blonde itself is unavailable from this batch rather than misfiled.
  expect(r.a).toEqual([]);
  // Neither result is by the artist asked for: no clip, rather than ヨルシカ's 春雷.
  expect(r.jp).toEqual([]);
});

// The Push button says "Push" (never "Push · 3", which the bar cut to "Pu…"),
// is drawn whole inside the bar's gutter, and carries the day's count in its
// accessible name instead.
for (const w of [390, 375, 320]) test('Push reads "Push", whole, inside the bar at ' + w + 'pt', async ({ page }) => {
  await page.setViewportSize({ width: w, height: 844 });
  await start(page);
  await page.evaluate(() => goToView('foryou'));
  await expect(page.locator('#fy-push')).toBeVisible();
  const m = await page.evaluate(() => {
    const b = document.getElementById('fy-push'), lab = document.getElementById('fy-push-label');
    const bar = b.parentElement, br = b.getBoundingClientRect(), cs = getComputedStyle(bar);
    return { text: b.textContent.trim(), clipped: lab.scrollWidth > lab.clientWidth + 1 || b.scrollWidth > b.clientWidth + 1,
      right: br.right, limit: bar.getBoundingClientRect().right - parseFloat(cs.paddingRight), filled: getComputedStyle(b).backgroundImage !== 'none' };
  });
  expect(m.text).toBe('Push');
  expect(m.clipped).toBe(false);
  expect(m.right).toBeLessThanOrEqual(m.limit + 0.5);
  if (process.env.UI2 === '1') expect(m.filled).toBe(true);
});

test('the clip\'s loop replays the same recording, and a dead one is fetched again for it, never searched', async ({ page }) => {
  await fixture(page);
  await start(page);
  await page.evaluate(() => { localStorage.removeItem('crate_fy_stash_v1'); goToView('foryou'); });
  await expect.poll(() => cards(page), { timeout: 15000 }).toBeGreaterThan(3);
  // The first card may already have started itself; a tap on a playing card would stop it.
  await page.waitForTimeout(800);
  if (!(await page.evaluate(() => document.querySelector('.fy-card[data-i="0"]').classList.contains('is-playing')))) await tapPlay(page, 0);
  await expect(page.locator('.fy-card[data-i="0"]')).toHaveClass(/is-playing/, { timeout: 8000 });
  await page.evaluate(() => { window.__fast = true; });
  // 30 s at 40x: the clip ends and loops in under a second.
  await expect.poll(() => page.evaluate(() => window.__plays.filter(p => p.i === 0).length), { timeout: 8000 }).toBeGreaterThan(1);
  // Its url dies: the loop must refetch the same recording, not search.
  await page.evaluate(() => { const c = ForYou.item(0); c.clip.url += '&stale=1'; });
  const n0 = await page.evaluate(() => window.__plays.length);
  await page.waitForTimeout(2500);
  await page.evaluate(() => { window.__fast = false; });
  const plays = await page.evaluate(() => window.__plays);
  expect(plays.length).toBeGreaterThan(n0);
  const c = await page.evaluate(() => ForYou.item(0));
  for (const p of plays) expect(urlRec(p.url)).toBe(cardRec(c.title, c.albumName));   // every replay: card 0's own song
  expect(await page.evaluate(() => window.__byName || 0)).toBe(0);
});
