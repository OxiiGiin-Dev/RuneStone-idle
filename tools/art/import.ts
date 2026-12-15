// Turns pictures you have made (any size; PNG, JPEG or WebP) into game-ready art.
// Run: bun run art:import [folder] [--force]      (default folder: art-inbox/)
// Mirror the target layout inside the folder, e.g. art-inbox/skills/forestry.png or art-inbox/headers/korvax.jpg.
// Each picture is centre-cropped to its slot's shape (never stretched), resized (128×128, or 320×180 for headers/ and
// sanctum/), saved as WebP under its size budget, and checked against the style bible: a dark frame and no large
// bright areas; transparent areas are filled with obsidian. A picture that fails is skipped with the reason, unless
// --force is given; a name that matches nothing in the game is always skipped. Then the manifest is synced.
import fs from 'node:fs';
import path from 'node:path';
import { STYLE_LIMITS, withCanvas } from './render';
import { BUDGET, kindOf, SIZES } from './style';
import { ART_DIR } from './files';
import { targets } from './targets';

const args = process.argv.slice(2), force = args.includes('--force');
const inbox = path.resolve(args.find(a => !a.startsWith('-')) ?? 'art-inbox');
const walk = (dir: string, base = ''): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name), base + e.name + '/') : /\.(png|jpe?g|webp)$/i.test(e.name) ? [base + e.name] : [])) : []);
const files = walk(inbox);
if (!files.length) { console.log(`No pictures found in ${inbox}. Put them there as <category>/<id>.png (see docs/ART_PROMPTS.md).`); process.exit(0); }
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const known = new Set(targets().map(t => t.rel));
let done = 0, skipped = 0;
await withCanvas(async encode => {
  for (const rel of files) {
    const target = rel.replace(/\.\w+$/, '.webp'), kind = kindOf(target), [w, h] = SIZES[kind];
    if (!known.has(target)) { console.log(`skipped ${rel}: the name matches nothing in the game (every slot is listed in docs/ART_PROMPTS.md)`); skipped++; continue; }
    const src = `data:${MIME[rel.split('.').pop()!.toLowerCase()]};base64,` + fs.readFileSync(path.join(inbox, rel)).toString('base64');
    let out = await encode(src, w, h, 0.86);
    for (let q = 0.8; out.bytes.length > BUDGET[kind] && q >= 0.4; q -= 0.1) out = await encode(src, w, h, q);
    const why = out.sw < w || out.sh < h ? `source is ${out.sw}×${out.sh}, smaller than the ${w}×${h} slot`
      : out.edge > STYLE_LIMITS.edge ? `its frame is too bright (${out.edge.toFixed(2)}; the style bible wants an obsidian backdrop under ${STYLE_LIMITS.edge})`
      : out.bright > STYLE_LIMITS.bright ? `${Math.round(out.bright * 100)}% of it is near-white (limit ${STYLE_LIMITS.bright * 100}%)`
      : out.bytes.length > BUDGET[kind] ? `it will not compress under ${BUDGET[kind]} bytes` : '';
    if (why && !force) { console.log(`skipped ${rel}: ${why}`); skipped++; continue; }
    fs.mkdirSync(path.dirname(path.join(ART_DIR, target)), { recursive: true });
    fs.writeFileSync(path.join(ART_DIR, target), out.bytes); done++;
    console.log(`${rel} → public/assets/art/${target} (${w}×${h}, ${out.bytes.length} bytes)${why ? ' [forced: ' + why + ']' : ''}`);
  }
});
console.log(`${done} imported, ${skipped} skipped.`);
if (done) { const sync = Bun.spawnSync(['bun', path.resolve(import.meta.dir, 'sync.ts')], { stdout: 'inherit', stderr: 'inherit' }); process.exit(sync.exitCode ?? 0); }
