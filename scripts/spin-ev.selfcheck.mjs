// Spin 1.0.2: the pool in the migration, priced by the Shop's own maps.
// Prints odds + expected value per spin; fails if the value leaves 8k-13k
// (new account) or a pooled cosmetic is not a live Shop item.
// node scripts/spin-ev.selfcheck.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('..', import.meta.url);
const sql = fs.readFileSync(new URL('supabase/migrations/20261212210000_free_spin_six_hours.sql', root), 'utf8');
const html = fs.readFileSync(new URL('index.html', root), 'utf8');

const block = sql.slice(sql.indexOf('insert into public.spin_items'), sql.indexOf('-- ------------------------------------------------------------------ the spin'));
const pool = [...block.matchAll(/\('(\w+)',\s*'(\w+)',\s*'([^']+)',\s*(\d+),\s*(null|'\w+'),\s*(\d+),\s*'(\w+)'\)/g)]
  .map(m => ({ key: m[1], kind: m[2], label: m[3], amount: +m[4], ref: m[5] === 'null' ? null : m[5].slice(1, -1), weight: +m[6], tier: m[7] }));
// 20261215190000: the album prizes became Discs at the same weights.
const cc = fs.readFileSync(new URL('supabase/migrations/20261215190000_cosmetic_choice_rewards.sql', root), 'utf8');
const ccBlock = cc.slice(cc.indexOf('insert into public.spin_items'), cc.indexOf('on conflict (key)'));
const swap = [...ccBlock.matchAll(/\('(\w+)',\s*'(\w+)',\s*'([^']+)',\s*(\d+),\s*(null|'\w+'),\s*(\d+),\s*'(\w+)'\)/g)]
  .map(m => ({ key: m[1], kind: m[2], label: m[3], amount: +m[4], ref: null, weight: +m[6], tier: m[7] }));
assert.equal(swap.length, 2, 'two replacement rows');
for (let i = pool.length - 1; i >= 0; i--) if (pool[i].kind === 'picks') pool.splice(i, 1);
pool.push(...swap);
assert.ok(!pool.some(i => i.kind === 'picks'), 'no album prizes');
assert.ok(pool.length >= 10, 'pool parsed');

function map(name) {
  const s = html.indexOf('const ' + name + ' = {'), e = html.indexOf('\n  };', s);
  const out = {};
  for (const m of html.slice(s, e).matchAll(/^\s*(\w+):\s*\{[^}]*?cost:\s*(\d+)([^}]*)\}/gm)) out[m[1]] = { cost: +m[2], retired: /retired: true/.test(m[3]), exclusive: /exclusive/.test(m[3]) };
  return out;
}
const MAPS = { theme: map('THEMES'), tag: map('TAGS'), flair: map('FLAIRS'), frame: map('FRAMES') };
const tags = Object.values(MAPS.tag).filter(t => !t.exclusive);
const tagAvg = tags.reduce((a, t) => a + t.cost, 0) / tags.length;

const total = pool.reduce((a, i) => a + i.weight, 0);
assert.equal(total, 1000, 'weights sum to 1000');
assert.ok(!pool.some(i => i.kind === 'banner'), 'no banners in the pool');
for (const i of pool.filter(i => ['theme', 'flair', 'frame'].includes(i.kind))) {
  const d = MAPS[i.kind][i.ref];
  assert.ok(d && !d.retired, `${i.key} grants a live ${i.kind} (${i.ref})`);
}
const value = (i, owned) => i.kind === 'discs' ? i.amount
  : i.kind === 'tag' ? (owned ? i.amount : tagAvg)
  : owned ? Math.round(MAPS[i.kind][i.ref].cost * 0.5) : MAPS[i.kind][i.ref].cost;
const ev = owned => pool.reduce((a, i) => a + i.weight * value(i, owned), 0) / total;
const discsOnly = pool.reduce((a, i) => a + i.weight * (i.kind === 'discs' ? i.amount : 0), 0) / total;

const tiers = {};
for (const i of pool) tiers[i.tier] = (tiers[i.tier] || 0) + i.weight;
console.log('tiers', Object.entries(tiers).map(([t, w]) => `${t} ${(w / 10).toFixed(1)}%`).join(', '));
for (const i of pool) console.log(`  ${(i.weight / 10).toFixed(1).padStart(5)}%  ${i.tier.padEnd(9)} ${i.label}`);
console.log(`value per spin: new account ${Math.round(ev(false))}, everything owned ${Math.round(ev(true))}, Discs-only part ${Math.round(discsOnly)} (avg tag ${Math.round(tagAvg)})`);
console.log(`per day at 4 spins: ~${Math.round(ev(false) * 4)} value, ~${Math.round(discsOnly * 4)} in Discs`);
assert.ok(ev(false) >= 8000 && ev(false) <= 13000, 'new-account value in 8k-13k');
assert.ok(ev(true) >= 6000 && ev(true) <= 13000, 'all-owned value in 6k-13k');

// The weighted walk wallet_spin does (order by key, first cumulative >= roll)
// hits every row in proportion to its weight: exhaustive over all 1000 rolls.
const ordered = [...pool].sort((a, b) => a.key < b.key ? -1 : 1), hits = {};
for (let roll = 1; roll <= total; roll++) { let acc = 0; for (const i of ordered) { acc += i.weight; if (acc >= roll) { hits[i.key] = (hits[i.key] || 0) + 1; break; } } }
for (const i of pool) assert.equal(hits[i.key], i.weight, `${i.key} drawn ${i.weight}/1000`);
console.log('spin-ev selfcheck ok');
