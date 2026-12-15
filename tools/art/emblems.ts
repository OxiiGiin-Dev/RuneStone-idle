// Draws the starter art pack: one procedural emblem per skill, item family, item tier, creature family, boss, workshop
// and wing, in the house style, straight into public/assets/art/. Run: bun run art:emblems [--force]
// Files that already exist are left alone unless --force is given, so pictures you have dropped in are never overwritten.
import fs from 'node:fs';
import path from 'node:path';
import { svgUrl, withCanvas } from './render';
import { BUDGET, headerSvg, SIZES, thumbSvg } from './style';
import { targets } from './targets';

const root = path.resolve(import.meta.dir, '../../public/assets/art'), force = process.argv.includes('--force');
const jobs = targets().filter(t => t.starter && (force || !fs.existsSync(path.join(root, t.rel))));
let bytes = 0;
await withCanvas(async encode => {
  for (const t of jobs) {
    const [w, h] = SIZES[t.kind], id = t.rel.replace(/\.\w+$/, '');
    const svg = t.kind === 'header' ? headerSvg({ id, glyph: t.glyph, tint: t.tint, scene: t.scene ?? 'halls' }) : thumbSvg({ id, glyph: t.glyph, tint: t.tint, tier: t.tier, ring: t.ring });
    const out = await encode(svgUrl(svg), w, h, 0.84);
    if (out.bytes.length > BUDGET[t.kind]) throw new Error(`${t.rel} is ${out.bytes.length} bytes, over the ${BUDGET[t.kind]} budget`);
    fs.mkdirSync(path.dirname(path.join(root, t.rel)), { recursive: true });
    fs.writeFileSync(path.join(root, t.rel), out.bytes); bytes += out.bytes.length;
  }
});
console.log(`${jobs.length} emblem${jobs.length === 1 ? '' : 's'} written (${Math.round(bytes / 1024)} KB)${force ? '' : '; existing files were kept'}. Now run: bun run art:sync`);
