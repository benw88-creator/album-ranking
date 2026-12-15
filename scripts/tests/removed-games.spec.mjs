import { test, expect } from './fixtures.mjs';

// Owner decision 2026-12-04: Guess the Cover, Cover EXTREME, Recall and RocketRun
// are removed for good, in every build. Nothing of them may be reachable, and an
// old link or stored state naming one must land on a working page.

const GONE_IDS = ['recall-card', 'rocketrun-card', 'cover-card', 'coverx-card', 'recall-modal', 'recall-input'];
const GONE_WORDS = /recall|rocket ?run|guess the cover|cover extreme/i;

function watch(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource|net::ERR|favicon/i.test(t)) return;   // the fixture answers every remote call with stubs
    errors.push('console: ' + t);
  });
  return errors;
}

async function boot(page, url, { seed, ui2 } = {}) {
  await page.addInitScript(([s, ui2]) => {
    window.__vinallTest = true;
    // UI2 is what Lab users get (default-on for the Lab host only, so tests opt in)
    try { localStorage.setItem('vinall_ui2', ui2 ? '1' : '0'); } catch (e) {}   // about:blank between hops has no storage
    if (s) {
      for (const [k, v] of Object.entries(s.local || {})) try { localStorage.setItem(k, v); } catch (e) {}
      for (const [k, v] of Object.entries(s.session || {})) try { sessionStorage.setItem(k, v); } catch (e) {}
    }
  }, [seed || null, !!ui2]);
  await page.goto(url);
  await page.waitForFunction(() => typeof window.goToView === 'function');
  expect(await page.evaluate(() => document.documentElement.classList.contains('u2'))).toBe(!!ui2);
  // UI2's Home tiles paint just after boot; judge them painted, not empty
  if (ui2) await page.waitForFunction(() => document.querySelector('#u2-home .u2-tiles') && document.querySelector('#u2-home .u2-tiles').children.length > 0);
}

for (const ui2 of [false, true]) for (const rights of ['', '&rights=apple']) {
  const tag = (rights ? ' (Apple build)' : '') + (ui2 ? ' (UI2)' : '');

  test('no removed game on Home, Arcade, Discover or the games list' + tag, async ({ page }) => {
    const errors = watch(page);
    await boot(page, '/?x=1' + rights, { ui2 });
    for (const view of ['home', 'games', 'foryou', 'crate', 'choice', 'profile', 'rewards']) {
      await page.evaluate(v => goToView(v), view);
      await page.waitForTimeout(150);
      const text = await page.evaluate(() => {
        const v = [...document.querySelectorAll('.view')].find(x => getComputedStyle(x).display !== 'none');
        return v ? v.innerText : '';
      });
      expect(text, view).not.toMatch(GONE_WORDS);
    }
    for (const id of GONE_IDS) expect(await page.evaluate(i => !!document.getElementById(i), id), id).toBe(false);
    await page.evaluate(() => goToView('games'));
    const cards = await page.locator('#games-grid .game-card').evaluateAll(n => n.map(c => c.id));
    expect(cards).toEqual(expect.arrayContaining(['war-card', 'ew-card', 'blitz-card', 'tracklist-card', 'year-card', 'hl-card', 'imx-card', 'timemachine-card', 'cw-card', 'sr-card']));
    expect(cards.length).toBe(10);   // 1.0.2: + Imposter, Time Machine, Crossword, Song Rush (Chain Reaction retired 2026-12-10, Daily Drop removed, Music Millionaire removed 2026-12-13)
    // Music Millionaire is removed (MM_RETIRED): no card, module, sheet, label, board or text. Its mm_* tables, RPCs and crate_mm_v1 stay, unread.
    expect(cards).not.toContain('mm-card');
    expect(await page.evaluate(() => [typeof window.openMillionaire, typeof window.MMDaily, !!document.getElementById('mm-modal'), 'millionaire' in GAME_LABELS, Boards.GAMES.some(g => g.g === 'millionaire')].join())).toBe('undefined,undefined,false,false,false');
    expect(await page.locator('#view-games').innerText()).not.toMatch(/millionaire/i);
    // Chain Reaction is retired (CHAIN_RETIRED): no card, no module, no text; its label stays for past plays.
    expect(cards).not.toContain('chain-card');
    expect(await page.evaluate(() => [typeof window.ChainReaction, !!document.getElementById('chainreaction'), GAME_LABELS.chain].join())).toBe('undefined,false,Chain Reaction');
    expect(await page.locator('#view-games').innerText()).not.toMatch(/chain reaction/i);
    // Artist Charades is temporarily retired (CHARADES_RETIRED): no card, no Party heading, no module, no text.
    expect(cards).not.toContain('charades-card');
    expect(await page.evaluate(() => [typeof window.Charades, typeof window.openCharades, !!document.getElementById('charades')].join())).toBe('undefined,undefined,false');
    expect(await page.locator('#view-games').innerText()).not.toMatch(/charades|pass the phone|\bparty\b/i);
    expect(await page.locator('[data-game="cover"], [data-game="coverx"]').count()).toBe(0);
    // The profile's Arcade block, the unlock gates and the labels carry none of them.
    expect(await page.evaluate(() => Object.keys(UnlockGates).join())).not.toMatch(/recall|cover/);
    expect(await page.evaluate(() => Object.values(GAME_LABELS).join())).not.toMatch(GONE_WORDS);
    expect(await page.evaluate(() => [typeof window.Recall, typeof window.openRecall, typeof window.RocketRunHost, typeof window.paintRecallCard, typeof Rights.gameOff].join())).toBe('undefined,undefined,undefined,undefined,undefined');
    expect(errors).toEqual([]);
  });

  test('Boards.GAMES and the five-round sheet exclude them' + tag, async ({ page }) => {
    const errors = watch(page);
    await boot(page, '/?x=1' + rights, { ui2 });
    const keys = await page.evaluate(() => Boards.GAMES.map(g => g.g));
    expect(keys).toEqual(['tracklist', 'year', 'blitz', 'earworm', 'higherlower', 'imposter']);
    // A stale card or code path asking for a removed type opens nothing and throws nothing.
    await page.evaluate(() => {
      const g = document.createElement('div'); g.className = 'game-card'; g.dataset.game = 'cover'; g.id = 'ghost';
      document.getElementById('games-grid').appendChild(g); g.click();
    });
    await expect(page.locator('#game')).not.toHaveClass(/\bopen\b/);
    // The surviving five-round types still open.
    await page.evaluate(() => {
      const records = loadAlbums();
      for (let i = 200; i < 260; i++) records[i] = { id: String(i), name: `Record ${i}`, artist: 'Test Artist', score: 80, art: '/assets/icons/icon-512.png', ratedAt: Date.now() };
      localStorage.setItem('crate_albums_v1', JSON.stringify(records));
      paintUnlocks(false);
      goToView('games');
    });
    for (const t of ['tracklist', 'year']) {
      await page.locator('.game-card[data-game="' + t + '"]').click();
      await expect(page.locator('#game')).toHaveClass(/\bopen\b/);
      await page.locator('#game .modal-close, #g-close').first().click();
      await expect(page.locator('#game')).not.toHaveClass(/\bopen\b/);
    }
    expect(errors).toEqual([]);
  });

  test('legacy links and stored state land on a working page' + tag, async ({ page }) => {
    const errors = watch(page);
    const urls = ['/?game=recall', '/?game=cover', '/?game=coverx', '/?game=rocketrun', '/#recall', '/#rocketrun',
      '/#view-recall', '/?rocketrun=1', '/?recall=1#view-recall'];
    for (const u0 of urls) {
      // the Apple-build override goes in the query, before any hash
      const [pathq, hash] = u0.split('#');
      const u = pathq + (rights ? (pathq.includes('?') ? rights : '?x=1' + rights) : '') + (hash ? '#' + hash : '');
      await page.goto('about:blank');   // a hash-only change from the cleaned URL would not reload
      await boot(page, u, { ui2 });
      const where = await page.evaluate(() => ({ mode: window.currentMode, home: getComputedStyle(document.getElementById('view-home')).display, h: location.hash, s: location.search }));
      expect(where.mode, u0).toBe('home');
      expect(where.home, u0).not.toBe('none');
      expect(where.h, u0).not.toMatch(/recall|rocket/i);
      expect(where.s, u0).not.toMatch(/game=(recall|cover|coverx|rocketrun)|recall=|rocketrun=/);
      expect(await page.evaluate(() => document.body.innerText.length), u0).toBeGreaterThan(50);   // not a blank page
    }
    expect(errors).toEqual([]);
  });

  test('a saved view, history entry or run naming a removed game falls back to Home' + tag, async ({ page }) => {
    const errors = watch(page);
    await boot(page, '/?x=1' + rights, {
      ui2,
      seed: {
        local: {
          crate_recall_live: JSON.stringify({ v: 1, mode: 'endless', day: 1, at: Date.now(), song: 3 }),
          crate_rocketrun_v1: JSON.stringify({ day: 1, total: 10, done: false }),
          crate_recall_daily: JSON.stringify({ day: 1, score: 500 }),
          crate_recall_best: JSON.stringify({ endless: 900 }),
          crate_best_cover: '4', crate_best_coverx: '3',
          crate_gamelog_v1: JSON.stringify({ plays: { recall: 40, cover: 9, rocketrun: 5, drop: 2 }, last: { recall: Date.now() } })
        },
        session: { vinall_return: JSON.stringify({ view: 'recall', at: Date.now() }) }
      }
    });
    await page.evaluate(() => { history.replaceState({ view: 'recall', idx: 9 }, '', location.href); });
    await page.reload();
    await page.waitForFunction(() => typeof window.goToView === 'function');
    expect(await page.evaluate(() => window.currentMode)).toBe('home');
    // setMode ignores a view that no longer exists, rather than hiding every view.
    for (const v of ['recall', 'rocketrun', 'cover', 'coverx', 'view-recall']) {
      await page.evaluate(x => goToView(x), v);
      expect(await page.evaluate(() => window.currentMode), v).toBe('home');
    }
    await page.evaluate(() => { dispatchEvent(new PopStateEvent('popstate', { state: { view: 'recall', idx: 1 } })); });
    expect(await page.evaluate(() => window.currentMode)).toBe('home');
    // The transient run states are dropped; the stored bests are left alone (history is the player's).
    expect(await page.evaluate(() => [localStorage.getItem('crate_recall_live'), localStorage.getItem('crate_rocketrun_v1')])).toEqual([null, null]);
    expect(await page.evaluate(() => [localStorage.getItem('crate_recall_best'), localStorage.getItem('crate_best_cover')])).toEqual(['{"endless":900}', '4']);
    // The profile's game list must not show a removed game as the favourite, nor print its label.
    const log = await page.evaluate(() => { const l = gameLog(); return { fav: l.favourite && l.favourite.key, html: gamesStatsHtml() }; });
    expect(log.fav).toBe('drop');
    expect(log.html).not.toMatch(GONE_WORDS);
    await page.evaluate(() => goToView('games'));
    expect(await page.evaluate(() => window.currentMode)).toBe('games');
    expect(errors).toEqual([]);
  });
}

// 1.0.2: Daily Drop, Grooves, Memory Mosaic and Bid Wars Score mode are removed from the app.
// Their data stays; nothing may lead to them, and an old route lands somewhere real.
test.describe('1.0.2 removals', () => {
  const WORDS = /daily drop|grooves?\b|memory mosaic|\bscore mode/i;

  test('no entry point, label or count names them; data and shared pools are kept', async ({ page }) => {
    const errors = watch(page);
    await boot(page, '/?x=1', { ui2: true });
    for (const view of ['home', 'games', 'wars', 'people', 'profile', 'foryou', 'rewards']) {
      await page.evaluate(v => goToView(v), view);
      await page.waitForTimeout(150);
      const text = await page.evaluate(() => { const v = [...document.querySelectorAll('.view')].find(x => getComputedStyle(x).display !== 'none'); return v ? v.innerText : ''; });
      expect(text, view).not.toMatch(WORDS);
    }
    const st = await page.evaluate(() => ({
      card: !!document.getElementById('drop-card'), modal: !!document.getElementById('drop-modal'),
      open: typeof window.openDailyDrop, daily: typeof window.DropDaily, boards: Boards.GAMES.some(g => g.g === 'drop'),
      gate: Object.keys(UnlockGates).includes('drop-card'), pool: !!(window.VinalPool && VinalPool.albums.length && VinalPool.songs.length),
      label: GAME_LABELS.drop, scoreMode: !!document.querySelector('[data-war-mode="market"]')
    }));
    expect(st).toEqual({ card: false, modal: false, open: 'undefined', daily: 'undefined', boards: false, gate: false, pool: true, label: 'Daily Drop', scoreMode: false });
    // the More menu and the account menu say People, not People & Grooves
    expect(await page.evaluate(() => document.body.innerHTML.includes('People &amp; Grooves'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('old routes: grooves lands on People, ?groove= joins nothing, #drop and ?game=drop go Home, ?cal=mosaic opens the calendar', async ({ page }) => {
    const errors = watch(page);
    await boot(page, '/?x=1', { ui2: true });
    await page.evaluate(() => goToView('grooves'));
    expect(await page.evaluate(() => [window.currentMode, getComputedStyle(document.getElementById('view-grooves')).display])).toEqual(['people', 'none']);
    for (const u of ['/?game=drop', '/#drop', '/#daily-drop', '/?groove=00000000-0000-0000-0000-000000000001']) {
      await page.goto('about:blank');
      await boot(page, u, { ui2: true });
      await page.waitForTimeout(1800);   // the groove link is handled 1.5 s after boot
      const w = await page.evaluate(() => ({ mode: window.currentMode, s: location.search, h: location.hash }));
      expect(w.mode, u).toBe('home');
      expect(w.s + w.h, u).not.toMatch(/drop|groove/);
    }
    await page.goto('about:blank');
    await boot(page, '/?cal=mosaic', { ui2: true });
    await expect(page.locator('#cal')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.cal-pg-year')).toHaveCount(0);
    expect(errors.filter(e => !/navigator\.vibrate/.test(e))).toEqual([]); // Chromium-only haptics notice
  });
});
