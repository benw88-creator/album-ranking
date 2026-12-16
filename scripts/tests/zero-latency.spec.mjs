import { test, expect, start } from './fixtures.mjs';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('card focus and opening a comment thread share one read, and reopening survives a pending close', async ({ page }) => {
  let reads = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/rest\/v1\/song_comments\?.*zero-test/, async route => {
    reads++;
    await gate;
    await route.fulfill({ json: [{ id: 'c1', user_id: 'a', body: 'Test comment', likes: 0, created_at: '2026-01-01' }] });
  });
  await start(page);
  await page.evaluate(() => {
    const item = { skey: 'zero-test', title: 'Test' };
    SongComments.focus(document.createElement('div'), item);
    SongComments.open(item);
  });
  await expect.poll(() => reads).toBeGreaterThan(0);
  release();
  await expect(page.locator('.sc-row')).toContainText('Test comment');
  console.log('Concurrent thread reads:', reads);
  expect(reads).toBe(1);
  await page.evaluate(() => {
    SongComments.close();
    SongComments.open({ skey: 'zero-test', title: 'Test' });
  });
  await expect(page.locator('.sc-row')).toContainText('Test comment');
  await page.waitForTimeout(320);
  await expect(page.locator('#sc-modal')).toBeVisible();
});

// Community is gone from every layout (1.0.2 build 10, owner): the page is unreachable; build10-1216.spec checks the redirect.
test.skip('Community paginates by server rows, retains cards on failed refresh, and displays edits', async ({ page }) => {
  // Community is a classic-web Discover segment only: UI2 removed its drawer (1.0.2 final, owner).
  await page.addInitScript(() => localStorage.setItem('vinall_ui2', '0'));
  await start(page);
  await page.evaluate(() => {
    window.offsets = [];
    Cloud.fetchFeed = async ({ offset }) => {
      offsets.push(offset);
      if (window.offlineFeed) return null;
      return Array.from({ length: offset ? 1 : 20 }, (_, i) => ({
        id: String(offset+i), user_id: i===1 ? 'muted' : 'artist', username: 'Alice',
        album_id: String(100+offset+i), album_name: window.edited && !i ? 'Edited record' : 'Record '+(offset+i),
        album_artist: 'Test Artist', score: 80, created_at: '2026-01-01'
      }));
    };
    window.isBlocked = id => id === 'muted';
    Cloud.fetchAlbumScores = async () => ({});
    goToView('crate');
  });
  await expect(page.locator('[data-feed-id]')).toHaveCount(19);
  await page.locator('#crate-load-more').click();
  await expect(page.locator('[data-feed-id]')).toHaveCount(20);
  expect(await page.evaluate(() => offsets)).toEqual([0, 20]);
  await page.evaluate(async () => { window.offlineFeed = true; await renderCrate(true); });
  await expect(page.locator('[data-feed-id]')).toHaveCount(20);
  await page.evaluate(async () => { window.offlineFeed = false; window.edited = true; await renderCrate(true); });
  await expect(page.locator('[data-feed-id="0"]')).toContainText('Edited record');
});

test('a slow People search cannot replace a newer result', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    let finish;
    Cloud.findByUsername = name => name === 'first'
      ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(null);
    const first = doPeopleSearch('first');
    await Promise.resolve();
    await doPeopleSearch('second');
    finish(null);
    await first;
  });
  await expect(page.locator('#people-result')).toContainText('second');
});

test('redesigned Home entrances work after repeated touch navigation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vinall_ui2','1'));
  await start(page, { seeded: true });
  for (const mode of ['foryou','choice','games','albums','foryou']) {
    await page.locator('#u2-home [data-u2="'+mode+'"]').tap();
    await expect(page.locator('#view-'+mode)).toBeVisible();
    await page.locator('#modes button[data-mode="home"]').tap();
    await expect(page.locator('#u2-home')).toBeVisible();
  }
});
