/* Renders each of VINALL's five sounds through the REAL engine graph
 * (assets/sound.js: Sfx._render builds the same nodes play() does, gain, EQ,
 * offset, fades) in an OfflineAudioContext, in Chromium and WebKit, and
 * measures what comes out:
 *
 *   peak / truePeak   sample peak and a 4x-interpolated true peak (dBFS)
 *   ear               BS.1770 K-weighted loudness of the active part of the
 *                     sound (blocks within 20 dB of its loudest 10 ms): what
 *                     headphones hear
 *   speaker           the same after a 4th-order 300 Hz high-pass: a proxy for
 *                     an iPhone speaker, which barely reproduces below that
 *   mMax              BS.1770 momentary (400 ms) maximum, LUFS
 *   onset             ms from the trigger to the first sample above -40 dBFS
 *   attack            ms from the trigger to the loudest 10 ms
 *   endRms            RMS of the last 20 ms of sound (the fire's fade must end in silence)
 *   maxStep           largest sample-to-sample jump in the final 30% (clicks)
 *
 *   PORT=4391 node scripts/sfx/calibrate.mjs [--json out.json]
 */
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure } from './measure.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(here, '..', '.browsers');
const PORT = +process.env.PORT || 4391, base = 'http://127.0.0.1:' + PORT;
const r1 = v => Math.round(v * 10) / 10;

const server = spawn(process.execPath, [path.join(here, '..', 'serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));
const out = {};
try {
  for (const [label, type] of [['chromium', chromium], ['webkit', webkit]]) {
    const opts = label === 'chromium' && process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
    const b = await type.launch(opts), page = await b.newPage();
    await page.goto(base + '/offline.html');
    await page.addScriptTag({ url: '/assets/sound.js' });
    const names = await page.evaluate(() => Sfx.names());
    out[label] = {};
    for (const name of names) {
      for (const over of [false, true]) {
        if (over && !(await page.evaluate(n => !!Sfx._spec[n].over, name))) continue;
        const r = await page.evaluate(([n, o]) => Sfx._render(n, { over: o }), [name, over]);
        const m = measure(r); m.offsetMs = r1(r.offset * 1000);
        out[label][name + (over ? '+music' : '')] = m;
      }
    }
    await b.close();
  }
} finally { server.kill(); }

for (const [br, rows] of Object.entries(out)) {
  console.log('\n' + br);
  console.log('sound'.padEnd(14) + ['peak', 'truePk', 'ear', 'speaker', 'mMax', 'onset', 'attack', 'offset', 'endRms', 'maxStep', 'lasts'].map(s => s.padStart(8)).join(''));
  for (const [k, m] of Object.entries(rows)) console.log(k.padEnd(14) + [m.peak, m.truePeak, m.ear, m.speaker, m.mMax, m.onset, m.attack, m.offsetMs, m.endRms, m.maxStep, m.soundsFor].map(v => String(v).padStart(8)).join(''));
}
const j = process.argv.indexOf('--json');
if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(out, null, 1));
