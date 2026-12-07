// Smoke test of the live API (spring, ignite, settle, destroy). Software GL: proves it runs, not how fast.
import { chromium } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4800 + Math.floor(Math.random() * 100);
const srv = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(f).pipe(res);
}).listen(port);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: 393, height: 852 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://127.0.0.1:${port}/.vx/onb/flame/harness.html`);
const r = await p.evaluate(async () => {
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; document.body.appendChild(c);
  const s = OnbFlame.create(c, { centerY: .64 }), wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
  out.ok = s.ok; s.set(.3); await wait(300); s.set(.9); await wait(300);
  out.before = s.isIgnited(); s.ignite(); out.after = s.isIgnited(); await wait(600); s.set(0); // ignored once ignited
  await wait(300); s.settle(.55); await wait(300); s.pause(); s.resume(); s.resize(); s.destroy();
  out.stub = OnbFlame.create(document.createElement('canvas'), {}).ok !== undefined;
  return out;
});
console.log(JSON.stringify(r), 'pageerrors:', errs.length, errs.join('|'));
await b.close(); srv.close();
