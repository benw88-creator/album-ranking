// VINALL ∞ app icons (1.0.2, Lab): the App Icon page, its entries, the entitlement gate and the native bridge.
// Native is mocked after boot (window.Capacitor.nativePromise + PluginHeaders), so the app's own boot path is the web one.
import { test, expect, start, infLive } from './fixtures.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.SHOTS || '';
async function shot(page, name) { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } }
const IDS = ['default', 'amethyst', 'bauhaus', 'sleeve', 'blueprint', 'acid', 'prism', 'slate', 'glitch', 'denim', 'optic', 'porcelain'];
const cap = s => s[0].toUpperCase() + s.slice(1);

// A fake iOS: remembers the icon, can fail, can be "declined", can be an old binary without the methods.
async function fakeNative(page, o = {}) {
  await page.evaluate((o) => {
    const ios = window.__ios = { name: o.name ?? null, calls: [], fail: !!o.fail, decline: !!o.decline, delay: o.delay ?? 30, supported: o.supported ?? true };
    const methods = ['haptic', 'audioMode', 'webAuth', 'appleSignIn'].concat(o.old ? [] : ['appIcon', 'setAppIcon']).map(name => ({ name }));
    window.Capacitor = Object.assign(window.Capacitor || {}, {
      PluginHeaders: [{ name: 'VinallNative', methods }],
      nativePromise(plugin, method, opts) {
        ios.calls.push(method + (method === 'setAppIcon' ? ':' + (opts.name || 'default') : ''));
        if (method === 'appIcon') return Promise.resolve({ supported: ios.supported, name: ios.name });
        if (method === 'setAppIcon') return new Promise((res, rej) => setTimeout(() => {
          if (ios.fail) return rej(new Error('The operation was cancelled.'));
          if (!ios.decline) ios.name = opts.name || null;
          res({ name: ios.name });
        }, ios.delay));
        return Promise.resolve(null);
      }
    });
    Native.on = true;
  }, o);
}
async function asMember(page) { await page.evaluate(() => InfinityLab.activate('year')); }
async function openPage(page) {
  await page.evaluate(() => AppIcons.open());
  await expect(page.locator('.aic.is-open.is-in')).toBeVisible();
  await page.waitForTimeout(600); // stagger settles
}
const selected = page => page.locator('.aic-ic[aria-pressed="true"]');

test.describe('App icons', () => {
  test.beforeEach(({ page }) => infLive(page));   // the dormant ∞ tier (MONETISATION false ships it off)
  test('assets: every icon is bundled, registered and named the same everywhere', async () => {
    const swift = fs.readFileSync(path.join(ROOT, 'app/ios/App/App/AppDelegate.swift'), 'utf8');
    const pbx = fs.readFileSync(path.join(ROOT, 'app/ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
    const js = fs.readFileSync(path.join(ROOT, 'assets/appicon/appicon.js'), 'utf8');
    const alts = IDS.slice(1).map(n => 'AppIcon-' + cap(n));
    const set = swift.match(/altIcons: Set<String> = \[([^\]]+)\]/)[1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
    expect(set.sort()).toEqual([...alts].sort());
    const lines = pbx.match(/ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = "([^"]+)";/g);
    expect(lines.length).toBe(2); // Debug and Release
    for (const l of lines) expect(l.match(/"([^"]+)"/)[1].split(' ').sort()).toEqual([...alts].sort());
    expect((pbx.match(/ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = YES;/g) || []).length).toBe(2);
    expect(swift).toMatch(/CAPPluginMethod\(name: "appIcon"/);
    expect(swift).toMatch(/CAPPluginMethod\(name: "setAppIcon"/);
    for (const a of alts) {
      expect(js).toContain(`'${a}'`);
      const dir = path.join(ROOT, 'app/ios/App/App/Assets.xcassets', a + '.appiconset');
      const c = JSON.parse(fs.readFileSync(path.join(dir, 'Contents.json'), 'utf8'));
      expect(c.images[0].size).toBe('1024x1024');
      const png = fs.readFileSync(path.join(dir, c.images[0].filename));
      expect(png.readUInt32BE(16)).toBe(1024); expect(png.readUInt32BE(20)).toBe(1024);
      expect(png[25]).toBe(2); // colour type 2 = RGB, no alpha (App Store rejects alpha)
    }
    for (const id of IDS) expect(fs.existsSync(path.join(ROOT, 'assets/appicon', id + '.webp'))).toBe(true);
    // the supplied masters are kept byte-for-byte
    for (const id of IDS.slice(1)) expect(fs.statSync(path.join(ROOT, 'app/icons/alternates', id + '.webp')).size).toBeGreaterThan(60000); // Porcelain's master is 80 KB as supplied
  });

  for (const [w, h] of [[375, 667], [375, 812], [390, 844], [402, 874], [430, 932]]) {
    test(`page: four rows of three, no scroll, equal gaps, sharp previews, nothing shifts at ${w}x${h}`, async ({ page }) => {
      const errors = []; page.on('pageerror', e => errors.push(String(e)));
      await page.setViewportSize({ width: w, height: h });
      await start(page);
      await asMember(page);
      await openPage(page);
      await shot(page, `appicon-${w}`);
      await expect(page.locator('.aic-h')).toHaveText('App Icon');
      await expect(page.locator('.aic-ic')).toHaveCount(IDS.length);
      const boxes = await page.locator('.aic-ic').evaluateAll(ns => ns.map(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }));
      const xs = [...new Set(boxes.map(b => Math.round(b[0])))], ys = [...new Set(boxes.map(b => Math.round(b[1])))];
      expect(xs.length).toBe(3); expect(ys.length).toBe(Math.ceil(IDS.length / 3));
      expect(boxes[0][2]).toBeGreaterThan(84); // larger than the old four-column tiles
      for (const b of boxes) { expect(Math.abs(b[2] - b[3])).toBeLessThan(.5); expect(b[2]).toBeGreaterThan(60); expect(b[0]).toBeGreaterThanOrEqual(8); expect(b[0] + b[2]).toBeLessThanOrEqual(w - 8); }
      const gaps = xs.sort((a, b) => a - b).slice(1).map((x, i) => x - xs[i]);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
      // equal spacing: every row step matches the column step, and the grid is centred
      const rows = ys.sort((a, b) => a - b).slice(1).map((y, i) => y - ys[i]);
      for (const r of rows) expect(Math.abs(r - gaps[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes[0][0] - (w - boxes[2][0] - boxes[2][2]))).toBeLessThanOrEqual(1);
      // previews decoded, and dense enough for a 3x screen
      const imgs = await page.locator('.aic-ic img').evaluateAll(ns => ns.map(n => ({ ok: n.complete && n.naturalWidth > 0, nw: n.naturalWidth, w: n.getBoundingClientRect().width })));
      for (const i of imgs) { expect(i.ok).toBe(true); expect(i.nw).toBeGreaterThanOrEqual(i.w * 2.5); }
      // no labels under the icons, no horizontal overflow
      expect(await page.locator('.aic-grid').innerText()).toBe('');
      expect(await page.evaluate(() => { const s = document.querySelector('.aic-scroll'); return s.scrollWidth - s.clientWidth; })).toBe(0);
      expect(ys.length).toBe(4); // four rows of three, all on one screen
      expect(await page.evaluate(() => { const s = document.querySelector('.aic-scroll'); return s.scrollHeight - s.clientHeight; })).toBeLessThanOrEqual(0);
      // fixed-size images: the grid does not move once painted
      const before = await page.locator('.aic-ic').first().boundingBox();
      await page.evaluate(() => AppIcons.refresh());
      await page.waitForTimeout(200);
      expect(await page.locator('.aic-ic').first().boundingBox()).toEqual(before);
      expect(errors).toEqual([]);
    });
  }

  test('every theme: the ring is the theme accent, the page is the theme ground', async ({ page }) => {
    await start(page);
    await asMember(page);
    await openPage(page);
    for (const t of ['', 'press', 'bop', 'canopy', 'soul', 'velvet']) {
      await page.evaluate(t => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }, t);
      await page.waitForTimeout(350);
      const r = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement), img = document.querySelector('.aic-ic.is-on img');
        const probe = document.createElement('i'); probe.style.color = cs.getPropertyValue('--accent'); document.body.appendChild(probe);
        const acc = getComputedStyle(probe).color; probe.remove();
        const pb = document.createElement('i'); pb.style.color = cs.getPropertyValue('--bg'); document.body.appendChild(pb);
        const bg = getComputedStyle(pb).color; pb.remove();
        return { shadow: getComputedStyle(img).boxShadow, acc, bg, page: getComputedStyle(document.querySelector('.aic')).backgroundColor };
      });
      expect(r.shadow).toContain(r.acc);
      expect(r.page).toBe(r.bg);
      await shot(page, `appicon-theme-${t || 'classic'}`);
    }
  });

  test('native: selection follows what iOS reports, on open and after a change', async ({ page }) => {
    await start(page);
    await asMember(page);
    await fakeNative(page, { name: 'AppIcon-Bauhaus' });
    await openPage(page);
    await expect(selected(page)).toHaveAttribute('data-aic', 'bauhaus');
    await page.locator('[data-aic="prism"]').click();
    await expect.poll(() => page.evaluate(() => __ios.name)).toBe('AppIcon-Prism');
    await expect(selected(page)).toHaveAttribute('data-aic', 'prism');
    // restart: a fresh page reads the same truth
    await page.evaluate(() => AppIcons.close());
    await page.waitForTimeout(400);
    await page.evaluate(() => { __ios.name = 'AppIcon-Acid'; }); // e.g. changed in another session
    await openPage(page);
    await expect(selected(page)).toHaveAttribute('data-aic', 'acid');
    // the original is always one tap away and is sent as "no alternate"
    await page.locator('[data-aic="default"]').click();
    await expect.poll(() => page.evaluate(() => __ios.name)).toBe(null);
    await expect(selected(page)).toHaveAttribute('data-aic', 'default');
    expect(await page.evaluate(() => __ios.calls.filter(c => c.startsWith('setAppIcon')))).toEqual(['setAppIcon:AppIcon-Prism', 'setAppIcon:default']);
  });

  test('native: every icon applies, shows selected, and the Settings row follows', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await start(page);
    await asMember(page);
    await fakeNative(page, { name: null });
    await openPage(page);
    for (const id of [...IDS.slice(1), 'default']) {
      await page.locator(`[data-aic="${id}"]`).click();
      await expect.poll(() => page.evaluate(() => __ios.name)).toBe(id === 'default' ? null : 'AppIcon-' + cap(id));
      await expect(selected(page)).toHaveAttribute('data-aic', id);
      await expect(page.locator('.aic-ic.is-busy')).toHaveCount(0);
      if (id === 'acid') {
        await page.evaluate(() => { AppIcons.close(); openSettings(); });
        const row = page.locator('#aic-set .aic-row');
        await expect(row.locator('img')).toHaveAttribute('src', /acid\.webp/);
        await expect(row).toContainText('Acid');
        const flow = await row.evaluate(n => getComputedStyle(n).flexDirection);
        expect(flow).toBe('row'); // beats the 520px column rule for .set-row
        await row.scrollIntoViewIfNeeded(); await shot(page, 'appicon-settings-375');
        await row.click();
        await expect(page.locator('.aic.is-open.is-in')).toBeVisible();
        await page.waitForTimeout(400);
      }
    }
    expect(await page.evaluate(() => __ios.calls.filter(c => c.startsWith('setAppIcon')).length)).toBe(IDS.length);
  });

  test('native: a failed or declined change falls back to the real icon; rapid taps send one change', async ({ page }) => {
    await start(page);
    await asMember(page);
    await fakeNative(page, { name: null, fail: true, delay: 1500 });
    await openPage(page);
    await page.locator('[data-aic="sleeve"]').click();
    await expect(page.locator('[data-aic="sleeve"]')).toHaveClass(/is-busy/);
    // taps while a change is in flight are ignored
    await page.locator('[data-aic="acid"]').click();
    await page.locator('[data-aic="amethyst"]').click();
    await expect(page.locator('.aic-ic.is-busy')).toHaveCount(0, { timeout: 4000 });
    await expect(selected(page)).toHaveAttribute('data-aic', 'default');
    expect(await page.evaluate(() => __ios.calls.filter(c => c.startsWith('setAppIcon')))).toEqual(['setAppIcon:AppIcon-Sleeve']);
    // declined (resolves, but iOS kept the old icon): the page shows iOS's answer
    await page.evaluate(() => { __ios.fail = false; __ios.decline = true; });
    await page.locator('[data-aic="sleeve"]').click();
    await expect(page.locator('.aic-ic.is-busy')).toHaveCount(0, { timeout: 4000 });
    await expect(selected(page)).toHaveAttribute('data-aic', 'default');
  });

  test('native: an old binary without the methods never calls them', async ({ page }) => {
    await start(page);
    await asMember(page);
    await fakeNative(page, { old: true });
    await openPage(page);
    await page.locator('[data-aic="prism"]').click();
    await expect(selected(page)).toHaveAttribute('data-aic', 'default');
    await expect(page.locator('.aic-note')).toHaveText('Update VINALL to change your app icon');
    expect(await page.evaluate(() => __ios.calls)).toEqual([]);
  });

  test('web: members browse, nothing pretends to change', async ({ page }) => {
    await start(page);
    await asMember(page);
    await openPage(page);
    await page.locator('[data-aic="prism"]').click();
    await expect(selected(page)).toHaveAttribute('data-aic', 'default');
    await expect(page.locator('.aic-note')).toHaveText('Change your app icon in the VINALL app');
  });

  test('free: the whole collection is visible; an exclusive tap opens the paywall, joining applies it', async ({ page }) => {
    await start(page);
    await fakeNative(page, { name: null });
    await openPage(page);
    await expect(page.locator('.aic-ic.is-locked')).toHaveCount(IDS.length - 1);
    await expect(page.locator('[data-aic="default"]')).not.toHaveClass(/is-locked/);
    await expect(page.locator('.aic-note')).toHaveText('Exclusive with VINALL ∞');
    await shot(page, 'appicon-free');
    await page.locator('[data-aic="blueprint"]').click();
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
    expect(await page.evaluate(() => __ios.calls.filter(c => c.startsWith('setAppIcon')))).toEqual([]);
    // join through the paywall's own (simulated) purchase
    await page.waitForTimeout(1300);
    await page.locator('[data-inf-cta]').click();
    await expect(page.locator('#inf-paywall.is-revealed')).toBeVisible({ timeout: 5000 });
    await page.locator('[data-inf-go]').click();
    await expect.poll(() => page.evaluate(() => __ios.name), { timeout: 4000 }).toBe('AppIcon-Blueprint');
    await expect(selected(page)).toHaveAttribute('data-aic', 'blueprint');
    await expect(page.locator('.aic-ic.is-locked')).toHaveCount(0);
  });

  test('lapse or account switch: the icon is never changed for them; default stays tappable', async ({ page }) => {
    await start(page);
    await asMember(page);
    await fakeNative(page, { name: 'AppIcon-Amethyst' });
    await openPage(page);
    await page.evaluate(() => InfinityLab.reset()); // membership ends while the page is open
    await page.waitForTimeout(200);
    await expect(selected(page)).toHaveAttribute('data-aic', 'amethyst');
    await expect(page.locator('[data-aic="amethyst"]')).not.toHaveClass(/is-locked/);
    await expect(page.locator('.aic-ic.is-locked')).toHaveCount(IDS.length - 2);
    expect(await page.evaluate(() => __ios.calls.filter(c => c.startsWith('setAppIcon')))).toEqual([]);
    await page.locator('[data-aic="default"]').click();
    await expect.poll(() => page.evaluate(() => __ios.name)).toBe(null);
  });

  test('13-17 without membership: no entry, no page', async ({ page }) => {
    await start(page);
    await page.evaluate(() => { const u = { id: 'teen', user_metadata: { age_band: '13-17' } }; window.Cloud = Object.assign(window.Cloud || {}, { getUser: () => u }); });
    await page.evaluate(() => { openSettings(); });
    await page.waitForTimeout(200);
    await expect(page.locator('#aic-set .aic-row')).toHaveCount(0);
    await page.evaluate(() => AppIcons.open());
    await expect(page.locator('.aic.is-open')).toHaveCount(0);
  });

  test('Settings row opens the page over Settings; Back returns to Settings; paywall over the page closes first', async ({ page }) => {
    await start(page);
    // build the paywall once earlier in the session, so its proxy sits early in the DOM
    await page.evaluate(() => { InfinityLab.open({ from: 'test' }); });
    await page.waitForTimeout(500);
    await page.evaluate(() => InfinityLab.close());
    await page.waitForTimeout(600);
    await page.evaluate(() => openSettings());
    const row = page.locator('#aic-set .aic-row');
    await expect(row).toBeVisible();
    await expect(row).toContainText('App Icon');
    await row.scrollIntoViewIfNeeded(); await shot(page, 'appicon-settings');
    await expect(row.locator('img.aic-row-ic')).toHaveAttribute('src', /default\.webp/);
    await row.click();
    await expect(page.locator('.aic.is-open.is-in')).toBeVisible();
    await page.waitForTimeout(400);
    await page.locator('[data-aic="acid"]').click(); // free: paywall over the page
    await expect(page.locator('#inf-paywall.is-open')).toBeVisible();
    await page.waitForTimeout(600);
    await page.goBack();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    await expect(page.locator('.aic.is-open')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.aic.is-open')).toHaveCount(0, { timeout: 3000 });
    await expect(page.locator('#settings-modal.open')).toBeVisible();
    // the header's back button does the same and leaves history balanced
    await row.click();
    await expect(page.locator('.aic.is-open.is-in')).toBeVisible();
    await page.locator('[data-aic-back]').click();
    await expect(page.locator('.aic.is-open')).toHaveCount(0, { timeout: 3000 });
    await expect(page.locator('#settings-modal.open')).toBeVisible();
  });

  test('member paywall lists the icons and links to the page', async ({ page }) => {
    await start(page);
    await asMember(page);
    await page.evaluate(() => InfinityLab.open({ from: 'test' }));
    const link = page.locator('#inf-paywall [data-aic-open]');
    await expect(link).toContainText('Exclusive app icons');
    await page.waitForTimeout(1200);
    await link.click();
    await expect(page.locator('#inf-paywall')).not.toHaveClass(/is-open/, { timeout: 3000 });
    await expect(page.locator('.aic.is-open.is-in')).toBeVisible();
  });
});
