// Fails if lab runtime files still point at anything production.
// node scripts/lab-leakcheck.mjs   (from the lab worktree)
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const LEAKS = [
  [/cqfxyebejpkyhswolrwi/, 'production Supabase project'],
  [/vinall\.xyz/, 'production domain'],
  [/xyz\.wildcrate\.vinall(?!\.lab)\b/, 'production bundle id / scheme'],
];
const RUNTIME = /\.(html|js|mjs|cjs|json|webmanifest|plist|entitlements|pbxproj|swift|xml|gradle|properties|xcconfig)$|apple-app-site-association$/;
const SKIP = /(^|\/)(node_modules|scripts|supabase|compliance|app\/www)\/|\.md$|package-lock\.json$/;

if (!existsSync('LAB-ONLY.md')) { console.error('Not the lab worktree (no LAB-ONLY.md).'); process.exit(2); }
const files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' })
  .split('\n').filter(f => f && RUNTIME.test(f) && !SKIP.test(f));
let hits = 0;
for (const f of files) {
  if (!existsSync(f)) continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    // Android's `namespace` is MainActivity's Java source package, not the
    // app's identity (applicationId is, and that is .lab). Renaming it means
    // moving the Java tree for no isolation gain.
    if (/^\s*namespace = "xyz\.wildcrate\.vinall"\s*$/.test(line)) return;
    for (const [re, what] of LEAKS) if (re.test(line)) {
      hits++; if (hits <= 200) console.log(`${f}:${i + 1}  ${what}`);
    }
  });
}
console.log(hits ? `\n${hits} production reference(s) — NOT safe to deploy lab.` : 'Clean: no production references.');
process.exit(hits ? 1 : 0);
