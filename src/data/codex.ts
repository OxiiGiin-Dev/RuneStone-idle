import type { CombatEntity, StatMods } from '../types';
import { ACTION_LIST, FAMILIAR_LIST, FISH, ITEM_LIST, ITEMS, PERK_LIST, RELIC_POWERS } from './content';
import { BOSSES, CREATURES, MONSTER_LIST } from './monsters';
import { BOSS_PARTS } from './pace';
import { KEEPSAKE_CHANCE, REALMS, SUPERIOR } from './realms';
import { SPECIES, unchecked } from './ranch';
import { casketId, FORTUNATE, MEGA, MEGA_IDS, SIGILS, TRAIL_TIERS } from './trails';
import { GOODS, SCRIMS, SECTORS, SET_SLOTS, SKY_TROPHY, SUPERIOR_SETS, TRAITS3 } from './skyport';

/* ============================================================================
 * Codex: the Bestiary's intel ranks and the Collection Log's entries.
 * Everything is derived from the item, monster, familiar and perk registries,
 * so a new creature or drop appears here without being listed twice.
 * ========================================================================== */
export const BESTIARY: CombatEntity[] = MONSTER_LIST;
export const INTEL = [
  { name: 'Scouted', kills: 0, shows: 'Level, realm, style and Bounty gate' },
  { name: 'Engaged', kills: 1, shows: 'HP, Armour Class, attack bonus, damage dice, saves and boss phases' },
  { name: 'Studied', kills: 25, shows: 'The full drop table with exact odds' },
  { name: 'Mastered', kills: 100, shows: '+1 to attack rolls and +2% damage against it, for good' },
];
export const intelRank = (kills: number) => (kills >= INTEL[3].kills ? 3 : kills >= INTEL[2].kills ? 2 : kills >= INTEL[1].kills ? 1 : 0);
export const MASTERY = { toHit: 1, damagePct: 2 };
/** Permanent reward of the Completionist Cape. */
export const BLESSING: StatMods = { toHit: 2, saveBonus: 2, ac: 2, skillingXpPct: 4 };
/** Drop odds exactly as the kill roll uses them: a percentage from 10% up, otherwise one-in-N. */
export const oddsText = (chance: number) => (chance >= 1 ? 'Always' : chance >= 0.1 ? `${+(chance * 100).toFixed(1)}%` : `1/${Math.round(1 / chance)}`);

export interface LogEntry { key: string; name: string; icon: string; tint: string; source: string }
export interface LogTab { id: string; name: string; entries: LogEntry[] }
const it = (id: string, source: string): LogEntry => ({ key: id, name: ITEMS[id].name, icon: ITEMS[id].icon, tint: ITEMS[id].tint ?? '#9AA3AD', source });

const bossEntries: LogEntry[] = [];
for (const b of BOSSES) for (const d of b.drops) if (d.item === b.boss!.trophy || BOSS_PARTS.includes(d.item)) bossEntries.push(it(d.item, `${oddsText(d.chance)} from ${b.name}`));

const realmEntries: LogEntry[] = [];
for (const r of REALMS) {
  realmEntries.push(it(r.keepsake[0], `${oddsText(KEEPSAKE_CHANCE)} from any creature of the ${r.short}`));
  realmEntries.push(it(r.superior[0], `${oddsText(SUPERIOR.dropChance)} from a Superior Elite of the ${r.short} (Bounty contracts)`));
}
const seen = new Set<string>(GOODS.map(g => g.id));   // a Skyport trade good that creatures also carry is logged once, under the Skyport
for (const m of CREATURES) for (const d of m.drops) {
  const def = ITEMS[d.item];
  if (seen.has(d.item) || def.buyable || !['reagent', 'hide', 'cloth', 'charm'].includes(def.category)) continue;
  seen.add(d.item);
  realmEntries.push(it(d.item, `${oddsText(d.chance)} from ${m.name} and others`));
}

const made = (id: string) => `Made with ${ACTION_LIST.find(a => a.outputs?.some(o => o.item === id) && a.mode !== 'disassemble')?.skill ?? 'a skill'}`;
const skillingEntries: LogEntry[] = [
  it('runic_nest', '1/150 while felling'), it('sunken_casket', 'A rare catch while Angling'), it('pearl_fragment', 'A rare catch in salt water'),
  ...FISH.map(f => it('prize_' + f.id, `About 1 in 2,000 fish landed at ${f.spot}`)),
  ...ITEM_LIST.filter(i => i.category === 'gem' && i.id !== 'pearl_fragment').map(i => it(i.id, 'Mined with ore, or found in nests and caskets')),
  ...ITEM_LIST.filter(i => i.category === 'trophy' && /_cape$/.test(i.id) && !/completionist/.test(i.id)).map(i => it(i.id, 'Awarded at level 99')),
  it('completionist_banner', 'Every skill at level 99'),
];
const artisanEntries: LogEntry[] = [
  ...FAMILIAR_LIST.map(f => it(f.pouch, `Bound with Soulbinding ${f.level}`)),
  ...ACTION_LIST.filter(a => a.outputs?.length && a.inputs?.some(i => BOSS_PARTS.includes(i.item))).map(a => it(a.outputs![0].item, 'Made from a boss drop')),
  ...['aetheric_augmentor', 'aetheric_siphon', 'charge_cell'].map(id => it(id, made(id))),
  ...PERK_LIST.map(p => ({ key: 'perk:' + p.id, name: `${p.name} gizmo`, icon: p.icon, tint: '#D4AF37', source: `Fit it to augmented gear at Aethertech ${p.level}` })),
];
export const LOG_TABS: LogTab[] = [
  { id: 'bosses', name: 'Bosses', entries: bossEntries },
  { id: 'realms', name: 'Realm Creatures & NPCs', entries: realmEntries },
  { id: 'relics', name: 'Relic Lore', entries: Object.values(RELIC_POWERS).map(r => it(r.relic, `Restore it to awaken ${r.name}`)) },
  { id: 'skilling', name: 'Skilling & Caskets', entries: skillingEntries },
  { id: 'artisan', name: 'Artisan & Aethertech', entries: artisanEntries },
  { id: 'ranch', name: 'Ranch', entries: [it('botanical_essence', 'Pressed from ripe ranch crops'), ...SPECIES.flatMap(sp => [it(unchecked(sp.id), `1/250 from ${sp.from.length} kinds of creature`), it(sp.produce[0], `Produce of a grown ${sp.name}`),
    { key: 'chroma:' + sp.id, name: `Chromatic ${sp.name}`, icon: sp.icon, tint: sp.tint, source: 'Bred on the Ranch: a rare shiny variant' }])] },
];
LOG_TABS.push({ id: 'trails', name: 'Treasure Trails', entries: [...TRAIL_TIERS.flatMap((t, i) => [it(casketId(t.id), `Finish a ${t.name} trail`), ...FORTUNATE.filter(f => f.tier === i).map(f => it(f.id, `${t.name} Reward Caskets${i < 4 ? ' (and Master)' : ''}`))]),
  ...SIGILS.map(g => it(g.id, 'Made from Fortunate Components with Aethertech')), ...MEGA.map(m => it(m.id, 'Mega-rare: 1/1,000 to 1/5,000 per casket slot'))] });
LOG_TABS.push({ id: 'skyport', name: 'Astral Skyport', entries: [
  ...SECTORS.slice(1).map(x => ({ key: 'sector:' + x.id, name: x.name, icon: 'landmark', tint: x.tint, source: `Sail ${x.distance} voyage-hours` })),
  ...GOODS.map(g => it(g.id, `Trade Good Voyages in Sector ${g.sector + 1}`)),
  ...SCRIMS.map(sc => ({ key: 'scrim:' + sc.id, name: sc.name, icon: 'rune', tint: '#BFE3FF', source: 'Carved in the Skyport Workshop from a four-fragment blueprint' })),
  ...SUPERIOR_SETS.flatMap(set => SET_SLOTS.filter(sl => ITEMS[`superior_${set.id}_${sl}`]).map(sl => it(`superior_${set.id}_${sl}`, 'Superior fleet gear from the Skyport Workshop'))),
  ...Object.entries(TRAITS3).map(([k, t]) => ({ key: 'story:' + k, name: t.story, icon: 'scroll', tint: '#D4AF37', source: `Story Voyage of a ${t.name} Captain` })),
  it(SKY_TROPHY, '5% from a successful voyage in the Celestial Horizon')] });
/** The crown jewels are logged but never required. */
export const LOG_REQUIRED = LOG_TABS.flatMap(t => t.entries.map(e => e.key)).filter(k => !MEGA_IDS.includes(k));
export const LOG_KEYS = new Set(LOG_TABS.flatMap(t => t.entries.map(e => e.key)));
export const LOG_TOTAL = LOG_KEYS.size;
