// Every art slot the game has, derived from the registries: where its file goes, how big it is, what the starter
// emblem looks like, and what to ask an illustrator (or an image model) for. emblems.ts, prompts.ts and check.ts share it.
import { ITEM_LIST } from '../../src/data/content';
import { BOSSES, CREATURES } from '../../src/data/monsters';
import { FAMILIES, REALM } from '../../src/data/realms';
import { BUILDINGS } from '../../src/data/sanctum';
import { SKILL_LIST } from '../../src/data/skills';
import { TIERED_FAMILIES, WINGS } from '../../src/data/artManifest';
import { PALETTE } from './style';

export interface Target { group: string; rel: string; kind: 'thumb' | 'header'; glyph: string; tint: string; tier?: number; ring?: boolean; scene?: 'spires' | 'halls' | 'sky'; subject: string; starter: boolean }

const SKILL_SUBJECT: Record<string, string> = {
  forestry: 'a woodcutter’s hatchet sunk into a mossy log', quarrying: 'a pickaxe striking a vein of glowing ore', angling: 'a silver fish leaping on a taut line', farming: 'a sprouting herb in dark tilled soil',
  pyromancy: 'a hearth flame curling around a log', forging: 'a smith’s hammer over a glowing ingot on an anvil', artificing: 'a strung bow crossed with a fletched arrow', apothecary: 'a round flask of luminous draught with herbs',
  provisioning: 'a steaming iron cooking pot', runecrafting: 'a carved runestone glowing with a cyan sigil', relicLore: 'a half-buried ancient relic and a brush', soulbinding: 'a spirit familiar rising from a pouch',
  aethertech: 'a brass cog around a crystal core crackling with aether', vanguard: 'a longsword point-up', might: 'a clenched gauntlet', bulwark: 'a battered kite shield', vitality: 'a red heart behind ribs of iron',
  marksmanship: 'a round archery target pierced by an arrow', arcana: 'a staff crowned with a spark of arcane light', bounty: 'a hunter’s trophy skull with a mark upon it',
};
const FAMILY_SUBJECT: Record<string, string> = {
  ore: 'a rough chunk of ore', bar: 'a stacked metal ingot', log: 'a cut timber log', fish: 'a whole raw fish', cooked: 'a cooked fish on a plate', rune: 'a small carved rune tablet', flask: 'a stoppered potion flask', leaf: 'a sprig of herb leaves',
  gem: 'a cut gemstone', sword: 'a sword', bow: 'a bow', staff: 'a wizard’s staff', helm: 'a helmet', body: 'a breastplate', legs: 'a pair of leg greaves', shield: 'a shield', arrow: 'a bundle of arrows', axe: 'a hatchet', pickaxe: 'a pickaxe',
  mattock: 'a mattock', harpoon: 'a harpoon', rod: 'a fishing rod', hide: 'a rolled animal hide', cloth: 'a bolt of cloth', feast: 'a laden feast platter', reagent: 'a monster part in a jar', relic: 'a weathered ancient relic', trophy: 'a mounted trophy',
  scroll: 'a rolled parchment scroll', soil: 'a heap of dark soil', shard: 'a jagged crystal shard', casket: 'a small locked casket', ring: 'a signet ring', amulet: 'an amulet on a chain', cape: 'a folded cape', food: 'a loaf and rations',
};

const mode = (xs: string[]) => { const n: Record<string, number> = {}; let best = xs[0]; for (const x of xs) if ((n[x] = (n[x] ?? 0) + 1) > n[best]) best = x; return best; };
export function targets(): Target[] {
  const out: Target[] = [];
  for (const s of SKILL_LIST) out.push({ group: 'Skills', rel: `skills/${s.id}.webp`, kind: 'thumb', glyph: s.icon, tint: s.color, ring: true, subject: `${s.name}: ${SKILL_SUBJECT[s.id] ?? s.blurb}`, starter: true });
  // Items: one picture per family, one per tier for the big tiered sets, and (optionally) one per item.
  const fams = [...new Set(ITEM_LIST.map(i => i.icon))];
  for (const f of fams) {
    const of = ITEM_LIST.filter(i => i.icon === f);
    out.push({ group: 'Item families', rel: `items/family/${f}.webp`, kind: 'thumb', glyph: f, tint: PALETTE.gold, subject: `${FAMILY_SUBJECT[f] ?? of[0].name.toLowerCase()} (used by ${of.length} item${of.length > 1 ? 's' : ''} such as ${of.slice(0, 3).map(i => i.name).join(', ')})`, starter: true });
    if (TIERED_FAMILIES.includes(f)) for (const t of [...new Set(of.map(i => i.tier))].sort((a, b) => a - b)) { const at = of.filter(i => i.tier === t);
      out.push({ group: 'Item tiers', rel: `items/tier/${f}_t${t}.webp`, kind: 'thumb', glyph: f, tint: mode(at.map(i => i.tint ?? PALETTE.gold)), tier: t, subject: `${FAMILY_SUBJECT[f] ?? f}, tier ${t} of 8: ${at.map(i => i.name).slice(0, 4).join(' / ')}`, starter: true }); }
  }
  for (const i of ITEM_LIST) out.push({ group: 'Single items (optional)', rel: `items/${i.id}.webp`, kind: 'thumb', glyph: i.icon, tint: i.tint ?? PALETTE.gold, tier: i.tier, subject: `${i.name}${i.desc ? ' — ' + i.desc : ''}`, starter: false });
  for (const [id, f] of Object.entries(FAMILIES)) out.push({ group: 'Creature families', rel: `entities/family/${id}.webp`, kind: 'thumb', glyph: f.icon, tint: f.tint, subject: `${f.name}: ${f.blurb}`, starter: true });
  for (const m of CREATURES) out.push({ group: 'Single creatures (optional)', rel: `entities/${m.id}.webp`, kind: 'thumb', glyph: m.icon, tint: m.tint, subject: `${m.name}, a level ${m.level} ${FAMILIES[m.family!]?.name.toLowerCase() ?? 'creature'} of ${REALM[m.realm!]?.name ?? 'the realm'}`, starter: false });
  for (const b of BOSSES) {
    out.push({ group: 'Bosses', rel: `entities/${b.id}.webp`, kind: 'thumb', glyph: b.icon, tint: b.tint, ring: true, subject: `${b.name}, ${b.boss!.title}: head-and-shoulders portrait. ${b.desc ?? ''}`, starter: true });
    out.push({ group: 'Bosses', rel: `headers/${b.id}.webp`, kind: 'header', glyph: b.icon, tint: b.tint, scene: 'spires', subject: `${b.name}, ${b.boss!.title}, in its lair, wide establishing shot. ${b.desc ?? ''}`, starter: true });
  }
  for (const b of BUILDINGS) out.push({ group: 'Runic Sanctum', rel: `sanctum/${b.id}.webp`, kind: 'header', glyph: b.icon, tint: b.tint, scene: 'halls', subject: `${b.name}: ${b.blurb} Wide interior or exterior view of the workshop.`, starter: true });
  for (const w of WINGS) out.push({ group: 'Sanctum, Skyport, Trails and Codex', rel: `wings/${w.id}.webp`, kind: 'thumb', glyph: w.icon, tint: w.tint, ring: true, subject: w.subject, starter: true });
  return out;
}
