// node rx-worlds/fps.mjs <port>: live fps per world (headless, software GL: a floor, not an iPhone number)
import { chromium } from '@playwright/test';
const port = process.argv[2];
const gpu = process.argv[3] === 'gpu';
const browser = await chromium.launch({ headless: true, args: gpu ? ['--enable-gpu','--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
for (const w of ['city', 'wild', 'summit', 'lounge', 'outlands']) {
  await page.goto(`http://127.0.0.1:${port}/worlds.html?w=${w}`);
  await page.waitForSelector(`html[data-ready="${w}"]`, { timeout: 20000 });
  await page.waitForTimeout(5000);
  console.log(w, await page.evaluate(() => [window.__rxw.mode, window.__rxw.fps()]));
}
await page.goto(`http://127.0.0.1:${port}/worlds.html?w=city&still=1`); await page.waitForTimeout(800);
console.log('still', await page.evaluate(() => [window.__rxw.mode, !!document.querySelector('.rxw-gl'), getComputedStyle(document.querySelector('.rxw-still')).opacity, getComputedStyle(document.querySelector('.rxw-still')).backgroundSize]));
if (process.argv[4]) await page.screenshot({ path: process.argv[4] });
await browser.close();
