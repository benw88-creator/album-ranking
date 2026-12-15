// Capture frames of each world at 390x844 with frozen time.
// cd scripts && PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node rx-worlds/shots.mjs <port> <outDir> [worlds] [times] [extra query]
import { chromium, webkit } from '@playwright/test';
const [port, out, ws = 'city,wild,summit,lounge,outlands', ts = '0,8,16,24', extra = ''] = process.argv.slice(2);
const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.25 });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.text().slice(0, 400)); });
page.on('pageerror', (e) => console.log('pageerror', e.message));
for (const w of ws.split(',')) for (const t of ts.split(',')) {
  await page.goto(`http://127.0.0.1:${port}/worlds.html?w=${w}&t=${t}&clean=1${extra}`);
  await page.waitForSelector(`html[data-ready="${w}"]`, { timeout: 20000 }).catch(() => console.log('not ready', w));
  await page.waitForTimeout(400);
  const mode = await page.evaluate(() => window.__rxw && window.__rxw.mode);
  const name = `${out}/${process.env.BROWSER === 'webkit' ? 'wk-' : ''}${w}-t${t}${extra.replace(/[^a-z0-9]+/gi, '_')}.png`;
  await page.screenshot({ path: name });
  console.log(name, mode);
}
await browser.close();
