// One-off: point every runtime file in the LAB tree at lab instead of production.
// node scripts/lab-retarget.mjs <lab anon key>   (from the lab worktree)
// Idempotent. Then run scripts/lab-leakcheck.mjs.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

if (!existsSync('LAB-ONLY.md')) { console.error('Not the lab worktree.'); process.exit(2); }
const LAB_ANON = process.argv[2];
if (!/^eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+$/.test(LAB_ANON || '')) { console.error('Pass the lab anon key.'); process.exit(2); }
const role = JSON.parse(Buffer.from(LAB_ANON.split('.')[1], 'base64url').toString());
if (role.ref !== 'obqwjntjlyuawmybkddm' || role.role !== 'anon') { console.error('Not the lab anon key.'); process.exit(2); }

const PROD_REF = 'cqfxyebejpkyhswolrwi', LAB_REF = 'obqwjntjlyuawmybkddm';
const LAB_SITE = 'vinall-lab.vercel.app';
const RULES = [
  [/eyJ[\w-]+\.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNxZnh5ZWJlanBreWhzd29scndpIiwicm9sZSI6ImFub24i[\w-]*\.[\w-]+/g, LAB_ANON],
  [new RegExp(PROD_REF, 'g'), LAB_REF],
  [/(?:www\.)?vinall\.xyz/g, LAB_SITE],
  [/xyz\.wildcrate\.vinall(?!\.lab)\b/g, 'xyz.wildcrate.vinall.lab'],
];
const RUNTIME = /\.(html|js|mjs|cjs|json|webmanifest|plist|entitlements|pbxproj|swift)$|apple-app-site-association$/;
const SKIP = /(^|\/)(node_modules|scripts|supabase|compliance|app\/www)\/|\.md$|package-lock\.json$/;
const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n')
  .filter(f => f && RUNTIME.test(f) && !SKIP.test(f));
let changed = 0;
for (const f of files) {
  const before = readFileSync(f, 'utf8');
  let after = before;
  for (const [re, to] of RULES) after = after.replace(re, to);
  if (after !== before) { writeFileSync(f, after); changed++; console.log('retargeted', f); }
}
console.log(changed + ' file(s) changed.');
