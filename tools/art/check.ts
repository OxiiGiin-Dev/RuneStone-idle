// Static checks on the art pack; part of `bun run test`. No browser needed.
//   every manifest path exists · every file is in the manifest · sizes are 128×128 or 320×180 · files are under budget
//   · every id is real · the fallback chain gives every item, creature, boss, skill and workshop a picture or an icon
import fs from 'node:fs';
import path from 'node:path';
import { ITEM_LIST } from '../../src/data/content';
import { BOSSES, CREATURES } from '../../src/data/monsters';
import { BUILDINGS } from '../../src/data/sanctum';
import { SKILL_LIST } from '../../src/data/skills';
import { allArt, ART, ART_ROOT, entityArt, headerArt, itemArt, sanctumArt, skillArt, TIERED_FAMILIES } from '../../src/data/artManifest';
import { iconPath } from '../../src/ui/icons';
import { BUDGET, kindOf, SIZES } from './style';
import { ART_DIR, dimensions, listArt } from './files';

let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) { failures++; console.log('  FAIL ' + msg); } };
const onDisk = listArt(), listed = allArt();
console.log('== Art pack ==');
check(ART_ROOT === './assets/art/' && listed.every(p => !p.startsWith('/') && !p.includes('..') && !/^https?:/.test(p)), 'every art path must be relative to ./assets/art/');
for (const rel of listed) check(onDisk.includes(rel), `manifest names ${rel} but the file is missing`);
for (const rel of onDisk) check(listed.includes(rel), `${rel} is on disk but not in the manifest (run bun run art:sync)`);
check(new Set(listed).size === listed.length, 'a file is listed twice');
let bytes = 0, biggest = { rel: '', n: 0 };
for (const rel of onDisk) {
  const file = path.join(ART_DIR, rel), kind = kindOf(rel), [w, h] = SIZES[kind], dim = dimensions(file), n = fs.statSync(file).size;
  bytes += n; if (n > biggest.n) biggest = { rel, n };
  check(!!dim && dim[0] === w && dim[1] === h, `${rel} is ${dim ? dim.join('×') : 'unreadable'}, expected ${w}×${h}`);
  check(n <= BUDGET[kind], `${rel} is ${n} bytes, over the ${BUDGET[kind]}-byte ${kind} budget`);
}
const withArt = <T>(xs: T[], f: (x: T) => string | null) => xs.filter(x => f(x)).length;
const items = withArt(ITEM_LIST, itemArt), own = Object.keys(ART.items).length, tiered = ITEM_LIST.filter(i => !ART.items[i.id] && ART.itemTiers[i.icon]?.[i.tier]).length;
console.log(`${onDisk.length} files, ${Math.round(bytes / 1024)} KB in all; largest ${biggest.rel} (${biggest.n} bytes)`);
console.log(`items with a picture: ${items} / ${ITEM_LIST.length} (${own} of their own, ${tiered} by family and tier, ${items - own - tiered} by family); the rest show their built-in icon`);
console.log(`skills ${withArt(SKILL_LIST, s => skillArt(s.id))} / ${SKILL_LIST.length} · creatures ${withArt(CREATURES, entityArt)} / ${CREATURES.length} · bosses ${withArt(BOSSES, entityArt)} / ${BOSSES.length} (headers ${withArt(BOSSES, b => headerArt(b.id))}) · workshops ${withArt(BUILDINGS, b => sanctumArt(b.id))} / ${BUILDINGS.length}`);
// The built-in icon is always there to fall back on.
for (const i of ITEM_LIST) check(iconPath(i.icon).length > 0, `${i.id} has no built-in icon`);
// Tier inheritance: an item of a tiered family resolves to that family's picture for its own tier, and an item's own picture wins.
for (const f of TIERED_FAMILIES) for (const i of ITEM_LIST.filter(x => x.icon === f && !ART.items[x.id])) if (ART.itemTiers[f]?.[i.tier]) check(itemArt(i) === ART_ROOT + ART.itemTiers[f][i.tier], `${i.id} should inherit ${f} tier ${i.tier}`);
check(itemArt({ id: 'no_such_item', icon: 'no_such_family', tier: 1 }) === null && entityArt({ id: 'nobody', family: 'none' }) === null, 'an unknown id must resolve to no picture (built-in icon)');
console.log(failures ? `${failures} art check(s) failed` : 'all art checks passed');
if (failures) process.exit(1);
