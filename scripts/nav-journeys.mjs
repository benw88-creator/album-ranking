// Navigation journeys (nav 1.01): real taps through the UI2 app, asserting history depth,
// the view on screen and the window offset after every step.
//   node nav-journeys.mjs [--webkit]     exits 1 on any failed check
import { boot } from './nav-harness.mjs';
const engine = process.argv.includes('--webkit') ? 'webkit' : 'chromium';
const { page, state, errors, close } = await boot({ engine });
let fails = 0;
const wait = ms => page.waitForTimeout(ms);
async function check(label, want) {
  await wait(450);
  const s = await state();
  const bad = Object.entries(want).filter(([k, v]) => typeof v === 'function' ? !v(s[k]) : s[k] !== v);
  console.log((bad.length ? 'FAIL ' : 'ok   ') + label.padEnd(52), JSON.stringify(s), bad.length ? 'want ' + JSON.stringify(Object.fromEntries(bad.map(([k, v]) => [k, typeof v === 'function' ? v.toString() : v]))) : '');
  if (bad.length) fails++;
  return s;
}
const tab = m => page.locator(`#modes button[data-mode="${m}"]`).click();
const tile = m => page.locator(`#view-home [data-u2="${m}"]`).click();
const backBtn = v => page.locator(`#view-${v} [aria-label="Back"]:visible, #view-${v} .back-btn:visible`).first().click();
const scrollTo = y => page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), y);
const pf = r => page.locator(`[data-pf="${r}"]:visible, .yd-t[data-yd-go="${r}"]:visible`).first().click();

await check('boot on Home', { mode: 'home', idx: 0 });
// J1 Arcade from Home, then the system Back
await tile('games'); await check('J1 Arcade from a Home tile', { mode: 'games', idx: 1, y: 0 });
{ const ab = page.locator('#view-games [data-u2-back]:visible, #view-games .ax-back:visible').first();
  if (await ab.count()) { await ab.click(); await check('J1 Arcade back control -> Home', { mode: 'home', idx: 0 }); await tile('games'); await check('J1 Arcade again', { mode: 'games', idx: 1, y: 0 }); }
  else console.log('note J1 no Arcade back control in this build'); }
await page.goBack(); await check('J1 Back -> Home', { mode: 'home', idx: 0 });
// J2 Ratings tabs never add history
await tab('profile'); await check('J2 You', { mode: 'profile', idx: 1 });
await pf('albums'); await check('J2 Ratings', { mode: 'albums', idx: 2, y: 0 });
await page.locator('#view-albums [data-seg-go="songs"]').click(); await check('J2 Songs (tab)', { mode: 'songs', idx: 2 });
await page.locator('#view-songs [data-seg-go="liked"]').click(); await check('J2 Liked (tab)', { mode: 'liked', idx: 2 });
await backBtn('liked'); await check('J2 back button -> You', { mode: 'profile', idx: 1 });
await page.goBack(); await check('J2 Back -> Home', { mode: 'home', idx: 0 });
// J3 Scroll memory belongs to the entry; forward pages start at the top
await tab('profile'); await pf('albums'); await wait(300);
// As deep as the seeded crate allows (layouts change height), at least 600.
const J3Y = await page.evaluate(() => Math.min(1500, document.documentElement.scrollHeight - innerHeight - 20));
if (J3Y < 600) { console.log('FAIL J3 Ratings too short to test', J3Y); fails++; }
await scrollTo(J3Y); await check('J3 Ratings scrolled', { mode: 'albums', y: v => Math.abs(v - J3Y) < 3 });
const opened = await page.evaluate(() => { const c = document.querySelector('#albums-grid .card .art-wrap'); if (!c) return false; c.click(); return true; });
if (opened) {
  await check('J3 album opens at the top', { mode: 'album-detail', y: 0, idx: 3 });
  await page.goBack(); await check('J3 Back restores Ratings scroll', { mode: 'albums', y: v => Math.abs(v - J3Y) < 3, idx: 2 });
} else { console.log('FAIL J3 no album card to tap'); fails++; }
await backBtn('albums'); await check('J3 back -> You at top', { mode: 'profile', idx: 1, y: 0 });
await pf('albums'); await check('J4 Ratings reopened forwards starts at top', { mode: 'albums', idx: 2, y: 0 });
// J5 tab bar never builds a loop
await tab('home'); await check('J5 Home tab', { mode: 'home', idx: 0 });
await tab('profile'); await tab('home'); await tab('profile'); await tab('home');
await check('J5 Home/You/Home/You/Home keeps history flat', { mode: 'home', idx: 0 });
// J6 Moments and For You go back, not forwards
await tile('choice'); await check('J6 Moments', { mode: 'choice', idx: 1 });
await backBtn('choice'); await check('J6 Moments back -> Home', { mode: 'home', idx: 0 });
await tile('foryou'); await check('J7 For You', { mode: 'foryou', idx: 1 });
await backBtn('foryou'); await check('J7 For You back -> Home', { mode: 'home', idx: 0 });
// J8 a pushed page keeps the parent's offset
await tab('profile'); await check('J8 You resumes Ratings (last page in the place)', { mode: 'albums', idx: 2 });
await tab('profile'); await check('J8 You again -> its root', { mode: 'profile', idx: 1 });
await scrollTo(400); const pfy = (await state()).y;
await pf('achievements'); await check('J8 Achievements opens at top', { mode: 'achievements', y: 0 });
await backBtn('achievements'); await check('J8 back restores You offset', { mode: 'profile', y: v => Math.abs(v - pfy) < 3 });
// J10 a place resumes its page and offset; Back walks up through its root
await pf('albums'); await scrollTo(800); await wait(200);
await tab('home'); await check('J10 Home', { mode: 'home', idx: 0 });
await tab('profile'); await check('J10 You resumes Ratings at 800', { mode: 'albums', y: v => Math.abs(v - 800) <= 4, idx: 2 });
await page.goBack(); await check('J10 Back -> You (root put behind)', { mode: 'profile', idx: 1 });
await page.goBack(); await check('J10 Back -> Home', { mode: 'home', idx: 0 });
// J11 tapping the place you are in pops to its root
await tab('profile'); await pf('albums'); await page.locator('#view-albums [data-seg-go="songs"]').click(); await wait(200);
await tab('profile'); await check('J11 You tab inside Ratings -> You root', { mode: 'profile', idx: 1, y: 0 });
// J12 rapid taps settle somewhere consistent
await tab('home'); await wait(200);
await tile('games'); await page.goBack(); await tab('profile'); await pf('albums'); await page.goBack(); await tab('home');
await check('J12 rapid sequence ends on Home, flat', { mode: 'home', idx: 0 });
console.log(errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors');
if (errors.length) fails++;
await close();
console.log(fails ? fails + ' FAILED' : 'all journeys pass');
process.exit(fails ? 1 : 0);
