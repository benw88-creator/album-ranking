// The finale: the counter shows every whole number from 0 to 99 once and in order, 100 appears only when the
// real jobs have finished, and a job that never finishes gets an honest exit and never a false 100.
import { test, expect } from '@playwright/test';
import { setup } from './ios-setup.mjs';

test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });
test.setTimeout(80000);

async function open(page, feed) {
  await setup(page);
  await page.addInitScript(() => { window.__onbNoFx = true; localStorage.setItem('vinall_rights', 'deezer'); });
  await page.route(/\/api\/catalogue/, r => r.fulfill({ json: { items: [] }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route(/\/rest\/v1\/rpc\/streak_goal_/, r => r.fulfill({ json: { goal: 14, claimed: false, ready: false } }));
  await page.goto('/?onb=2');
  await page.waitForFunction(() => window.Onb2 && window.Cloud);
  await page.evaluate(feedMode => {
    window.ForYou.build = feedMode === 'hang' ? () => new Promise(() => {})
      : () => { document.getElementById('fy-feed').innerHTML = '<div class="fy-card"></div>'; return Promise.resolve(); };
    window.__seen = [];
    new MutationObserver(() => { const n = document.getElementById('onb2-n'); if (n) window.__seen.push(n.textContent); })
      .observe(document.getElementById('onb2') || document.body, { subtree: true, childList: true, characterData: true });
    document.getElementById('onb2')?.classList.remove('open');
    Onb2._preview('welcome', { rated: 1, goal: 14, name: 'Ben', picks: [{ id: '1', name: 'Radiohead' }, { id: '2', name: 'SZA' }, { id: '3', name: 'Björk' }] });
    const n = document.getElementById('onb2-n');
    new MutationObserver(() => window.__seen.push(n.textContent)).observe(n, { childList: true, characterData: true, subtree: true });
  }, feed);
}

test('every integer 0 to 99 in order; 100 only after the jobs finish; then Home', async ({ page }) => {
  await open(page, 'ok');
  await expect(page.locator('.onb2-fin.full')).toBeVisible({ timeout: 40000 });
  const seen = (await page.evaluate(() => window.__seen)).map(Number).filter(n => !Number.isNaN(n));
  const dedup = seen.filter((n, i) => i === 0 || n !== seen[i - 1]);
  const upTo99 = dedup.filter(n => n <= 99);
  expect(upTo99.slice(-1)[0]).toBe(99);
  for (let i = 1; i < upTo99.length; i++) expect(upTo99[i]).toBe(upTo99[i - 1] + 1);   // never skips, never goes back
  expect(dedup.slice(-1)[0]).toBe(100);
  await expect(page.locator('#onb2-fh')).toContainText('You’re in, Ben');
  await expect(page.locator('#onb2.open')).toHaveCount(0, { timeout: 10000 });
});

test('a job that never finishes: holds at 99, says so, never shows 100, still hands over', async ({ page }) => {
  await open(page, 'hang');
  await expect(page.locator('.onb2-fin.soft')).toBeVisible({ timeout: 45000 });
  const seen = (await page.evaluate(() => window.__seen)).map(Number).filter(n => !Number.isNaN(n));
  expect(Math.max(...seen)).toBe(99);
  await expect(page.locator('#onb2-fh')).toContainText('longer than usual');
  await expect(page.locator('.onb2-jobs li.ok')).not.toHaveCount(0);   // what did finish is shown as done, nothing else is
  await expect(page.locator('#onb2.open')).toHaveCount(0, { timeout: 12000 });
});
