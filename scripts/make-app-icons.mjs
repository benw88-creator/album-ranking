/* VINALL Unlimited alternate app icons, from the owner's supplied artwork (2026-12-11).
 *   cd scripts && node make-app-icons.mjs
 * Sources: app/icons/alternates/<name>.webp, byte-for-byte as supplied (1254px, each draws its own
 * rounded tile on a black frame). Owner decision 2026-12-11: trim the black frame only. Same method as
 * app/scripts/make-festive-icon.mjs: pure crop + one uniform Lanczos scale, no pixel edits. The crop is the
 * largest square, centred on the tile, whose iOS-masked area stays MARGIN px inside the tile's own rounded
 * edge, so no black corner or second border shows on the Home Screen.
 * Writes:
 *   app/ios/App/App/Assets.xcassets/AppIcon-<Name>.appiconset (1024 opaque RGB PNG + Contents.json)
 *   assets/appicon/<name>.webp   384px lossless web preview (and default.webp from the bundled primary AppIcon)
 * The names here must match ICONS in assets/appicon/appicon.js, ALT_ICONS in AppDelegate.swift and
 * ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES in project.pbxproj (scripts/tests/appicon.spec.mjs checks all four). */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'app/icons/alternates');
const XC = path.join(root, 'app/ios/App/App/Assets.xcassets');
const WEB = path.join(root, 'assets/appicon');
const NAMES = [''amethyst', 'bauhaus', 'sleeve', 'blueprint', 'acid', 'prism', 'slate', 'glitch', 'denim', 'optic', 'porcelain'];
const MARGIN = 24, PREVIEW = 384;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

async function crop(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  if (W !== 1254 || H !== 1254) throw new Error(`${file}: expected the 1254px supplied source, got ${W}x${H}`);
  // The frame outside the tile is pure black (0..1); anything brighter is the tile.
  const lit = (x, y) => { const i = (y * W + x) * 3; return data[i] + data[i + 1] + data[i + 2] > 18; };
  const edge = (f) => { for (let k = 0; k < 300; k++) { const [x, y] = f(k); if (lit(x, y)) return k; } throw new Error(`${file}: tile edge not found`); };
  const runs = [420, 627, 830];
  const X0 = Math.max(...runs.map(y => edge(k => [k, y]))), X1 = Math.min(...runs.map(y => W - 1 - edge(k => [W - 1 - k, y])));
  const Y0 = Math.max(...runs.map(x => edge(k => [x, k]))), Y1 = Math.min(...runs.map(x => H - 1 - edge(k => [x, H - 1 - k])));
  // Corner radius of the drawn tile, from how far in along each diagonal the tile starts (worst corner).
  const diag = Math.max(edge(k => [X0 + k, Y0 + k]), edge(k => [X1 - k, Y0 + k]), edge(k => [X0 + k, Y1 - k]), edge(k => [X1 - k, Y1 - k]));
  const R = Math.ceil(diag / (1 - Math.SQRT1_2));
  const cx = (X0 + X1) / 2, cy = (Y0 + Y1) / 2, hx = (X1 - X0) / 2, hy = (Y1 - Y0) / 2;
  const inside = (x, y) => { const qx = Math.abs(x - cx) - (hx - R), qy = Math.abs(y - cy) - (hy - R);
    return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R); };
  const inMask = (u, v) => Math.abs(2 * u - 1) ** 5 + Math.abs(2 * v - 1) ** 5 <= 1; // iOS icon mask ~ superellipse n=5
  let S = Math.floor(Math.min(X1 - X0, Y1 - Y0));
  search: for (; S > 800; S -= 1) {
    const L = cx - S / 2, T = cy - S / 2;
    for (let i = 0; i <= 200; i++) for (let j = 0; j <= 200; j++)
      if (inMask(i / 200, j / 200) && inside(L + i / 200 * S, T + j / 200 * S) < MARGIN) continue search;
    break;
  }
  if (S <= 800) throw new Error(`${file}: no clean crop found`);
  const L = Math.round(cx - S / 2), T = Math.round(cy - S / 2);
  return { buf: await sharp(file).removeAlpha().extract({ left: L, top: T, width: S, height: S })
    .resize(1024, 1024, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer(), note: `tile ${X0}..${X1} x ${Y0}..${Y1} r${R}; crop ${L},${T} ${S}px` };
}

{
  fs.mkdirSync(WEB, { recursive: true });
  for (const n of NAMES) {
    const { buf, note } = await crop(path.join(SRC, n + '.webp'));
    const set = 'AppIcon-' + cap(n), dir = path.join(XC, set + '.appiconset');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, set + '-1024.png'), buf);
    fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({ images: [{ filename: set + '-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2) + '\n');
    await sharp(buf).resize(PREVIEW, PREVIEW, { kernel: 'lanczos3' }).webp({ lossless: true }).toFile(path.join(WEB, n + '.webp'));
    console.log(set, note);
  }
  // Default = the bundled primary icon, i.e. exactly what "restore" (setAlternateIconName(nil)) gives back
  // (festive for Christmas 2026, see app/icons/README.md; re-run this after swapping the primary).
  await sharp(path.join(XC, 'AppIcon.appiconset/AppIcon-512@2x.png')).removeAlpha().resize(PREVIEW, PREVIEW, { kernel: 'lanczos3' }).webp({ lossless: true }).toFile(path.join(WEB, 'default.webp'));
  console.log('previews ->', path.relative(root, WEB));
}
