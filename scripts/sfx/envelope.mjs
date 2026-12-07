/* Prints one rendered sound's level every `step` ms (default 100):
 *   PORT=4393 node scripts/sfx/envelope.mjs fire [step]
 * Used to check the fire's settle is smooth and monotonic. */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(here, '..', '.browsers');
const PORT = +process.env.PORT || 4393, name = process.argv[2] || 'fire', step = +process.argv[3] || 100;
const server = spawn(process.execPath, [path.join(here, '..', 'serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));
try {
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto('http://127.0.0.1:' + PORT + '/offline.html');
  await p.addScriptTag({ url: '/assets/sound.js' });
  const r = await p.evaluate(n => Sfx._render(n), name);
  await b.close();
  const W = Math.round(r.sampleRate * step / 1000), c = r.channels, rows = [];
  for (let s = 0; s < c[0].length; s += W) {
    let z = 0, n = 0; for (const ch of c) for (let i = s; i < Math.min(ch.length, s + W); i++) { z += ch[i] * ch[i]; n++; }
    rows.push((s / r.sampleRate * 1000).toFixed(0) + 'ms ' + (z > 0 ? (10 * Math.log10(z / n)).toFixed(1) : '-inf'));
  }
  console.log(rows.join('\n'));
} finally { server.kill(); }
