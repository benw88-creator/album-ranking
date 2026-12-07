/* Loudness and quality measures for rendered sounds (see calibrate.mjs). */
function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
function kweight(x, fs) {
  let K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = 0.7071752369554196, Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan(Math.PI * 38.13547087602444 / fs); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
  return biquad(biquad(x, ...s1), 1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
}
function highpass(x, fs, f, Q) {
  const w = 2 * Math.PI * f / fs, a = Math.sin(w) / (2 * Q), c = Math.cos(w), a0 = 1 + a;
  return biquad(x, (1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, -2 * c / a0, (1 - a) / a0);
}
const db = v => (v > 0 ? 20 * Math.log10(v) : -Infinity), r1 = v => Math.round(v * 10) / 10;

export function measure({ sampleRate: sr, channels }) {
  const ch = channels.map(c => Float64Array.from(c)), n = ch[0].length;
  let peak = 0, tp = 0;
  for (const c of ch) for (let i = 1; i < n - 2; i++) {
    const a = Math.abs(c[i]); if (a > peak) peak = a; if (a > tp) tp = a;
    for (let k = 1; k < 4; k++) { const t = k / 4, p0 = c[i - 1], p1 = c[i], p2 = c[i + 1], p3 = c[i + 2];
      const v = Math.abs(p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))); if (v > tp) tp = v; }
  }
  const E = Math.round(sr * 0.01);
  function loud(chs) {
    const env = [];
    for (let s = 0; s < n; s += E) { let z = 0; for (const c of chs) for (let i = s; i < Math.min(n, s + E); i++) z += c[i] * c[i]; env.push(z / E); }
    const m = Math.max(...env), act = env.filter(v => v > m / 100);
    const W = Math.round(0.4 * sr); let mm = 0;
    for (let s = -W; s < n; s += E) { let z = 0; for (const c of chs) for (let i = Math.max(0, s); i < Math.min(n, s + W); i++) z += c[i] * c[i]; mm = Math.max(mm, z / W); }
    return { ev: -0.691 + 10 * Math.log10(act.reduce((a, b) => a + b, 0) / act.length), mMax: -0.691 + 10 * Math.log10(mm), env };
  }
  const ear = loud(ch.map(c => kweight(c, sr)));
  const spk = loud(ch.map(c => kweight(highpass(highpass(c, sr, 300, 0.5412), sr, 300, 1.3066), sr)));
  const thr = Math.pow(10, -40 / 20); let on = -1;
  for (let i = 0; i < n && on < 0; i++) for (const c of ch) if (Math.abs(c[i]) > thr) { on = i; break; }
  const attack = ear.env.indexOf(Math.max(...ear.env)) * 10;
  let last = 0; for (let i = n - 1; i >= 0 && !last; i--) for (const c of ch) if (Math.abs(c[i]) > Math.pow(10, -70 / 20)) { last = i; break; }
  let er = 0; const L = Math.round(sr * 0.02); for (const c of ch) for (let i = Math.max(0, last - L); i < last; i++) er += c[i] * c[i];
  let step = 0; for (const c of ch) for (let i = Math.floor(n * 0.7); i < n; i++) step = Math.max(step, Math.abs(c[i] - c[i - 1]));
  return { peak: r1(db(peak)), truePeak: r1(db(tp)), ear: r1(ear.ev), speaker: r1(spk.ev), mMax: r1(ear.mMax),
    onset: on < 0 ? null : r1(on / sr * 1000), attack, endRms: r1(db(Math.sqrt(er / (L * ch.length)))), maxStep: r1(db(step)), soundsFor: Math.round(last / sr * 1000) };
}

