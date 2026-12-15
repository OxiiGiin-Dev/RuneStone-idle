// Rewrites the ART block of src/data/artManifest.ts from the files under public/assets/art/.
// Run: bun run art:sync      A file is placed by its folder and name:
//   skills/<skillId>            items/<itemId>   items/family/<family>   items/tier/<family>_t<tier>
//   entities/<creatureOrBossId> entities/family/<family>   headers/<bossId>   sanctum/<buildingId>   wings/<wingId>
// Files whose name matches nothing in the game are reported and left out, so the manifest never points at an unknown id.
import fs from 'node:fs';
import path from 'node:path';
import { ITEMS } from '../../src/data/content';
import { MONSTERS } from '../../src/data/monsters';
import { FAMILIES } from '../../src/data/realms';
import { BUILDING } from '../../src/data/sanctum';
import { SKILLS } from '../../src/data/skills';
import { WINGS } from '../../src/data/artManifest';
import type { ArtManifest } from '../../src/data/artManifest';
import { listArt } from './files';

const art: ArtManifest = { skills: {}, items: {}, itemFamilies: {}, itemTiers: {}, entities: {}, entityFamilies: {}, headers: {}, sanctum: {}, wings: {} };
const families = new Set(Object.values(ITEMS).map(i => i.icon)), unknown: string[] = [];
for (const rel of listArt()) {
  const parts = rel.replace(/\.\w+$/, '').split('/'), name = parts[parts.length - 1], where = parts.slice(0, -1).join('/');
  const tier = /^(.+)_t(\d)$/.exec(name);
  if (where === 'skills' && (SKILLS as Record<string, unknown>)[name]) (art.skills as Record<string, string>)[name] = rel;
  else if (where === 'items' && ITEMS[name]) art.items[name] = rel;
  else if (where === 'items/family' && families.has(name)) art.itemFamilies[name] = rel;
  else if (where === 'items/tier' && tier && families.has(tier[1])) (art.itemTiers[tier[1]] ??= {})[Number(tier[2])] = rel;
  else if (where === 'entities' && MONSTERS[name]) art.entities[name] = rel;
  else if (where === 'entities/family' && FAMILIES[name]) art.entityFamilies[name] = rel;
  else if (where === 'headers' && MONSTERS[name]?.boss) art.headers[name] = rel;
  else if (where === 'sanctum' && BUILDING[name]) art.sanctum[name] = rel;
  else if (where === 'wings' && WINGS.some(w => w.id === name)) art.wings[name] = rel;
  else unknown.push(rel);
}
const obj = (o: Record<string, unknown>, depth = 1): string => { const pad = '  '.repeat(depth), keys = Object.keys(o).sort((a, b) => (isNaN(+a) || isNaN(+b) ? a.localeCompare(b) : +a - +b));
  return keys.length ? `{\n${keys.map(k => `${pad}${/^[A-Za-z_]\w*$|^\d+$/.test(k) ? k : `'${k}'`}: ${typeof o[k] === 'string' ? `'${o[k]}'` : obj(o[k] as Record<string, unknown>, depth + 1)},`).join('\n')}\n${'  '.repeat(depth - 1)}}` : '{}'; };
const block = `// <art:generated> written by \`bun run art:sync\`; do not edit by hand\nexport const ART: ArtManifest = ${obj(art as unknown as Record<string, unknown>)};\n// </art:generated>`;
const file = path.resolve(import.meta.dir, '../../src/data/artManifest.ts'), src = fs.readFileSync(file, 'utf8');
const next = src.replace(/\/\/ <art:generated>[\s\S]*?\/\/ <\/art:generated>/, () => block);
if (next !== src) fs.writeFileSync(file, next);
const n = (o: object) => Object.keys(o).length;
console.log(`artManifest.ts ${next === src ? 'is up to date' : 'updated'}: ${n(art.skills)} skills, ${n(art.items)} single items, ${n(art.itemFamilies)} item families, ${Object.values(art.itemTiers).reduce((t, x) => t + n(x), 0)} item tiers, ${n(art.entities)} creatures and bosses, ${n(art.entityFamilies)} creature families, ${n(art.headers)} boss headers, ${n(art.sanctum)} workshops, ${n(art.wings)} wings`);
if (unknown.length) { console.log(`Left out (the name matches nothing in the game):\n  ${unknown.join('\n  ')}`); process.exit(1); }
