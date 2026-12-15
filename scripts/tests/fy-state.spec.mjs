import { test, expect, start } from './fixtures.mjs';

/* FOR YOU 1.0.2: WHAT THE CARD SAYS IS WHAT THE SPEAKER DOES.

   - A tap that pauses a card holds: settle, the observer and a 1px drift
     used to start it again from 0, so one song stopped and started by itself.
   - A pause the app did not make (a call, Siri, another app) un-lights the
     card, and one tap resumes it.
   - The sleeve's light sits on the sleeve whatever the scroll-driven depth
     scale was when it was measured (it sat up-left when woken mid-swipe).
   - Suggestions' loading card has the populated card's geometry: no jump.

   Chrome plays the fixture's real <audio> element (Windows WebKit cannot
   decode it: fixtures.mjs gives WebKit a transport without one), so the
   element tests run in Chrome; the layout tests run in both. */

const S = page => page.evaluate(() => {
  const f = document.getElementById('fy-feed'), m = VinalAudio.element();
  return { at: Math.round(f.scrollTop / f.clientHeight), playing: [...f.querySelectorAll('.fy-card.is-playing')].map(c => +c.dataset.i),
    paused: m ? m.paused : null, t: m ? m.currentTime : null };
});
async function open(page) {
  await start(page, { seeded: true });
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#fy-feed .fy-card:not(.fy-skel)').length), { timeout: 15000 }).toBeGreaterThan(3);
  await page.evaluate(() => { window.__from = []; const p = VinalAudio.play; VinalAudio.play = function (t, s, o) { window.__from.push(o && o.from || 0); return p.apply(this, arguments); }; });
}
const play = async (page, i) => { if (!(await S(page)).playing.includes(i)) await tap(page, i); await expect.poll(() => S(page)).toMatchObject({ playing: [i], paused: false }); };
const tap = (page, i) => page.evaluate(i => document.querySelector('#fy-feed [data-play="' + i + '"]').click(), i);
const nudge = page => page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop += 1; f.dispatchEvent(new Event('scroll')); f.dispatchEvent(new Event('scrollend')); });

test('a paused card stays paused through settle, and one tap resumes it where it stopped', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs the real media element');
  await open(page);
  await play(page, 0);
  await page.waitForTimeout(600);
  await tap(page, 0);                                         // pause
  await expect.poll(() => S(page)).toMatchObject({ playing: [], paused: true });
  const at = (await S(page)).t;
  for (let k = 0; k < 3; k++) { await nudge(page); await page.waitForTimeout(300); }
  expect(await S(page)).toMatchObject({ playing: [], paused: true });   // the old code restarted it here, from 0
  await tap(page, 0);                                         // resume
  await expect.poll(() => S(page)).toMatchObject({ playing: [0], paused: false });
  const from = await page.evaluate(() => window.__from[window.__from.length - 1]);
  expect(from).toBeGreaterThan(at - 0.1);                     // asked for where it stopped, not 0
  // Rapid taps end in a state the speaker agrees with.
  for (let k = 0; k < 5; k++) await tap(page, 0);
  await page.waitForTimeout(500);
  const s = await S(page);
  expect(s.playing.length === 1).toBe(s.paused === false);
});

test('a pause the app did not make un-lights the card, and one tap plays it again', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs the real media element');
  await open(page);
  await play(page, 0);
  await page.evaluate(() => VinalAudio.element().pause());   // the system's pause
  await expect.poll(() => S(page)).toMatchObject({ playing: [], paused: true });
  await nudge(page); await page.waitForTimeout(400);
  expect((await S(page)).playing).toEqual([]);
  await tap(page, 0);
  await expect.poll(() => S(page)).toMatchObject({ playing: [0], paused: false });
});

test('another card clears the hold; coming back plays as usual; leaving silences', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs the real media element');
  await open(page);
  await play(page, 0);
  await tap(page, 0);
  await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.clientHeight; });
  await expect.poll(() => S(page), { timeout: 5000 }).toMatchObject({ at: 1, playing: [1], paused: false });
  await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = 0; });
  await expect.poll(() => S(page), { timeout: 5000 }).toMatchObject({ at: 0, playing: [0], paused: false });
  await page.evaluate(() => goToView('home'));
  await expect.poll(() => page.evaluate(() => VinalAudio.element().paused)).toBe(true);
  await page.evaluate(() => goToView('foryou'));
  await expect.poll(() => S(page), { timeout: 5000 }).toMatchObject({ playing: [0], paused: false });
  // A rating never stops the song.
  await page.evaluate(() => { const c = document.querySelector('#fy-feed .fy-card[data-i="0"]'), r = c.querySelector('[data-rate]'); r.value = 8; r.dispatchEvent(new Event('input', { bubbles: true })); c.classList.remove('fy-unset'); c.querySelector('[data-save]').click(); });
  await page.waitForTimeout(400);
  expect(await S(page)).toMatchObject({ playing: [0], paused: false });
});

test('the light sits on the sleeve whatever the depth scale was when it was measured', async ({ page }) => {
  await open(page);
  const off = () => page.evaluate(() => FyFx._engines.map(e => { const c = e.cv.getBoundingClientRect(), a = e.art.getBoundingClientRect();
    return [+((c.left + c.right) / 2 - (a.left + a.right) / 2).toFixed(1) || 0, +((c.top + c.bottom) / 2 - (a.top + a.bottom) / 2).toFixed(1) || 0]; }));   // || 0: -0.0 is on centre
  await page.evaluate(() => { const c = document.querySelector('#fy-feed .fy-card[data-i="0"]'); c.classList.add('is-loading'); FyFx.wake(c); });
  await expect.poll(() => page.evaluate(() => FyFx._engines.length && FyFx._engines[0].geo), { timeout: 6000 }).toBe(true);
  expect(await off()).toEqual([[0, 0]]);
  // measured while the wrap is mid-swipe small, then back to full size
  await page.evaluate(() => { const e = FyFx._engines[0]; e.wrap.style.scale = '.84'; e.geo = false; });
  await page.waitForTimeout(200);
  expect(await off()).toEqual([[0, 0]]);
  await page.evaluate(() => { FyFx._engines[0].wrap.style.scale = ''; });
  await page.waitForTimeout(100);
  expect(await off()).toEqual([[0, 0]]);
});

test('the Suggestions loading card is the populated card\'s shape, and does not scroll', async ({ page }) => {
  await open(page);
  const rows = () => page.evaluate(() => { const h = document.getElementById('fy-feed'), c = h.children[Math.round(h.scrollTop / h.clientHeight)];
    const R = s => { const n = c.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    return { skel: c.classList.contains('fy-skel'), art: R('.fy-art'), mrow: R('.fy-mrow'), rate: R('.fy-rate'), why: R('.fy-why') && R('.fy-why').slice(0, 2), scroll: h.scrollHeight - h.clientHeight }; });
  await page.evaluate(() => ForYou.refit()); await page.waitForTimeout(200);    // the card as fitFeed sizes it now
  const card = await rows();
  // the suggestions read never answers while this looks (a slow network)
  await page.route(/supabase\.co/, () => new Promise(() => {}));
  await page.evaluate(() => ForYou.setFeed('pushed'));
  await expect.poll(() => rows()).toMatchObject({ skel: true });
  const sk = await rows();
  expect(sk.scroll).toBe(0);
  expect([sk.art, sk.mrow, sk.rate, sk.why]).toEqual([card.art, card.mrow, card.rate, card.why]);
});

/* THE CARD MOVES AS ONE (1.0.2 perf). The words used to slide and fade on their
   own scroll timeline and the sleeve to scale on another, and the equaliser
   appearing with the sound pushed the title sideways mid-swipe. */
test('mid-swipe nothing on a card moves against the scroll, and the title keeps its place when the song starts', async ({ page }) => {
  await open(page);
  const geo = () => page.evaluate(() => { const c = document.querySelector('#fy-feed .fy-card[data-i="1"]'), a = c.querySelector('.fy-art').getBoundingClientRect(), t = c.querySelector('.fy-title').getBoundingClientRect(), r = c.querySelector('.fy-rate').getBoundingClientRect();
    return { title: [Math.round(t.left), Math.round(t.top - a.top)], rate: Math.round(r.top - a.top), art: Math.round(a.width) }; });
  const rest = await geo();
  await page.evaluate(() => { const f = document.getElementById('fy-feed'); f.scrollTop = f.clientHeight * .5; });   // card 1 half in
  await page.waitForTimeout(150);
  const mid = await page.evaluate(() => { const c = document.querySelector('#fy-feed .fy-card[data-i="1"]'), s = n => getComputedStyle(c.querySelector(n));
    return [s('.fy-art-wrap').scale, s('.fy-art-wrap').opacity, s('.fy-meta').translate, s('.fy-meta').opacity]; });
  expect(mid).toEqual(['none', '1', 'none', '1']);
  expect(await geo()).toEqual(rest);                          // the art, the words and the tray in the same places
  await page.evaluate(() => document.getElementById('fy-feed').scrollTop = 0);
  await page.evaluate(() => document.querySelector('#fy-feed .fy-card[data-i="1"]').classList.add('is-playing'));
  expect((await geo()).title).toEqual(rest.title);            // the bars appear without moving the title
});

test('the light draws on the GPU, keeps two canvases at most, and a lost GPU context carries on in 2D', async ({ page }) => {
  await open(page);
  const st = () => page.evaluate(() => ({ gl: FyFx._engines.map(e => !!e.gl), cv: document.querySelectorAll('.fyx-cv').length }));
  for (const i of [0, 1, 2, 3]) await page.evaluate(i => { const c = document.querySelector('#fy-feed .fy-card[data-i="' + i + '"]'); c.classList.add('is-loading'); FyFx.wake(c); }, i);
  await expect.poll(() => page.evaluate(() => FyFx._engines.every(e => e.geo)), { timeout: 6000 }).toBe(true);
  const a = await st();
  expect(a.cv).toBe(2);
  expect(a.gl).toEqual([true, true]);
  await page.evaluate(() => FyFx._engines[1].gl.getExtension('WEBGL_lose_context').loseContext());
  await expect.poll(() => page.evaluate(() => FyFx._engines.some(e => e.ctx && e.card && e.card.dataset.i === '3')), { timeout: 6000 }).toBe(true);
  expect((await st()).cv).toBeLessThanOrEqual(2);
  await page.evaluate(() => goToView('home'));
  await expect.poll(() => st()).toEqual({ gl: [], cv: 0 });
});
