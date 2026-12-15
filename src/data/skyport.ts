import type { PlayerState, SkillId, StatMods } from '../types';

/* ============================================================================
 * The Astral Skyport: sectors, trade goods, crew, ship parts, voyages,
 * scrimshaws and Superior fleet gear. Voyage clocks run on game ticks, so a
 * ship comes home at the same moment online, idle or offline; its outcome is
 * rolled with the seeded RNG when you collect it.
 * ========================================================================== */
export const SKY_SKILLS: SkillId[] = ['forestry', 'forging', 'artificing', 'angling', 'arcana', 'bounty'];
export const SKY_GATE = 70;
export interface Sector { id: number; name: string; hours: number; distance: number; base: number; goods: [string, string][]; tint: string }
/** `distance` is the voyage-hours of successful sailing needed to reach the sector; `base` scales the Might / Navigation / Arcana a voyage asks for. */
export const SECTORS: Sector[] = [
  { id: 0, name: 'The Cloudbreak Shoals', hours: 2, distance: 0, base: 20, goods: [['sky_timber', 'Skyward Timber'], ['cloud_spice', 'Cloud Spice']], tint: '#BFE3FF' },
  { id: 1, name: 'The Stormspire Archipelago', hours: 4, distance: 16, base: 36, goods: [['aether_silk', 'Aether-Silk'], ['tideglass', 'Tideglass']], tint: '#5FA8D3' },
  { id: 2, name: 'The Emberdrift Strait', hours: 6, distance: 56, base: 56, goods: [['magma_pearl', 'Magma Pearl'], ['dragonbone', 'Dragonbone']], tint: '#F2683C' },
  { id: 3, name: 'The Shattered Veil', hours: 8, distance: 140, base: 78, goods: [['void_crystal', 'Void Crystal Shard'], ['astral_lacquer', 'Astral Lacquer']], tint: '#B48EF7' },
  { id: 4, name: 'The Abyssal Maelstrom', hours: 10, distance: 280, base: 102, goods: [['starforged_plate', 'Starforged Plate'], ['abyssal_essence', 'Abyssal Essence']], tint: '#7A6FF0' },
  { id: 5, name: 'The Celestial Horizon', hours: 14, distance: 480, base: 125, goods: [['ancient_bones', 'Ancient Bone Meal'], ['chime_trove', 'Chime Trove']], tint: '#F5B942' },
];
export const GOODS = SECTORS.flatMap(s => s.goods.map(g => ({ id: g[0], name: g[1], sector: s.id })));
export const SKY_TROPHY = 'celestial_astrolabe';
export type Stat3 = [number, number, number];                 // Might, Navigation, Arcana
export const STAT_NAMES = ['Might', 'Navigation', 'Arcana'];
export interface Role { id: string; name: string; stats: Stat3; cost: number; goods?: number }
export const ROLES: Role[] = [
  { id: 'marine', name: 'Ironclad Marine', stats: [14, 3, 2], cost: 20 },
  { id: 'navigator', name: 'Windweaver Navigator', stats: [2, 14, 3], cost: 20 },
  { id: 'scholar', name: 'Void Scholar', stats: [2, 3, 14], cost: 20 },
  { id: 'quartermaster', name: 'Merchant Quartermaster', stats: [5, 5, 5], cost: 30, goods: 0.15 },
  { id: 'captain', name: 'Captain', stats: [9, 9, 9], cost: 150 },
];
export const ROLE: Record<string, Role> = Object.fromEntries(ROLES.map(r => [r.id, r]));
/** Captain traits. Each opens one Story Voyage. */
export const TRAITS3: Record<string, { name: string; desc: string; story: string }> = {
  tactician: { name: 'Tactician', desc: '+10% Might for the whole crew', story: 'The Siege of Stormspire' },
  stormborn: { name: 'Stormborn', desc: 'Voyages take 10% less time', story: 'Riding the Maelstrom' },
  fortune: { name: 'Fortune-Seeker', desc: '+1 trade good from goods voyages', story: 'The Last Chime Trove' },
};
export const NAMES = ['Aldric', 'Brenna', 'Corvin', 'Dessa', 'Eamon', 'Fenna', 'Garrick', 'Hesper', 'Ivo', 'Jessa', 'Kael', 'Lyra', 'Maren', 'Nico', 'Orla', 'Pell', 'Quill', 'Rhea', 'Soren', 'Tamsin'];
export const CREW_CAP = 25, SHIP_CREW = 5, RANK_MAX = 10, TAVERN_OFFERS = 3, TAVERN_REFRESH = 25, BOARD_SIZE = 4, BOARD_TICKS = 4 * 6000, INJURY_TICKS = 2 * 6000;
/** Voyage XP needed for each rank; a crew member earns 10 per hour sailed. Each rank adds 15% to their stats. */
export const rankXp = (rank: number) => 30 * rank * rank;
export const crewStat = (role: string, rank: number, i: number) => Math.round(ROLE[role].stats[i] * (1 + 0.15 * (rank - 1)));
export interface Part { id: string; name: string; stat: Stat3; mat: string; note: string }
/** Four parts, levels 0–3. `stat` is added per level. Sails also cut voyage time (8 / 16 / 25%), the Hull injury risk, the Deck adds goods. */
export const PARTS: Part[] = [
  { id: 'hull', name: 'Hull', stat: [12, 0, 0], mat: 'sunforged_bar', note: 'Might, and halves the risk of injury at level 3' },
  { id: 'sails', name: 'Sails & Rigging', stat: [0, 12, 0], mat: 'starwood_log', note: 'Navigation, and voyages 8% / 16% / 25% shorter' },
  { id: 'cannons', name: 'Rift Cannons', stat: [7, 0, 7], mat: 'void_rune', note: 'Might and Arcana' },
  { id: 'deck', name: 'Deck & Totem', stat: [0, 0, 10], mat: 'clockwork_gears', note: 'Arcana, and +1 trade good at level 3' },
];
export const PART_COST = [{ chimes: 100, mats: 40 }, { chimes: 300, mats: 120 }, { chimes: 800, mats: 300 }];
export const SAIL_CUT = [0, 0.08, 0.16, 0.25];
export const LIFEBOAT = { id: 'lifeboat', name: 'Lifeboat & Ward Crystal', chimes: 400, desc: 'No crew member is ever injured on a failed voyage. Permanent.' };
export type VoyageKind = 'chime' | 'goods' | 'scroll' | 'story';
export const KIND_NAME: Record<VoyageKind, string> = { chime: 'Chime Voyage', goods: 'Trade Good Voyage', scroll: 'Scroll Voyage', story: 'Story Voyage' };

export interface Scrim { id: string; name: string; kind: 'combat' | 'skilling'; desc: string; mods?: StatMods; goods: [string, number][]; level: [SkillId, number] }
export const SCRIM_TICKS = 3 * 6000;                          // three hours of charge
export const SCRIMS: Scrim[] = [
  { id: 'vampyrism', name: 'Scrimshaw of Vampyrism', kind: 'combat', desc: 'Heals 4% of the melee damage you deal', goods: [['dragonbone', 6], ['magma_pearl', 4]], level: ['artificing', 80] },
  { id: 'cruelty', name: 'Scrimshaw of Cruelty', kind: 'combat', desc: '+6% ranged and magic damage, +1 to their attack rolls', mods: { toHitRanged: 1, toHitMagic: 1 }, goods: [['void_crystal', 6], ['tideglass', 6]], level: ['runecrafting', 80] },
  { id: 'fortitude', name: 'Scrimshaw of Fortitude', kind: 'combat', desc: '+2 Armour Class and +15% maximum HP', mods: { ac: 2, maxHpPct: 15 }, goods: [['starforged_plate', 4], ['dragonbone', 6]], level: ['forging', 85] },
  { id: 'whispers', name: 'Scrimshaw of Whispers', kind: 'skilling', desc: '+10% Relic Lore and Runecrafting XP', mods: { runecraftingXpPct: 10 }, goods: [['astral_lacquer', 5], ['aether_silk', 6]], level: ['runecrafting', 80] },
  { id: 'deep', name: 'Scrimshaw of the Deep', kind: 'skilling', desc: '+12% Angling speed and double-catch chance', mods: { anglingSpeedPct: 12, doubleCatchPct: 12 }, goods: [['tideglass', 8], ['cloud_spice', 10]], level: ['artificing', 75] },
  { id: 'forgemaster', name: 'Scrimshaw of the Forgemaster', kind: 'skilling', desc: '+10% Forging and Artificing speed and double-action chance', goods: [['magma_pearl', 6], ['sky_timber', 12]], level: ['forging', 80] },
];
export const SCRIM: Record<string, Scrim> = Object.fromEntries(SCRIMS.map(s => [s.id, s]));
/** Superior sets: each piece is remade from the best craftable piece of its style plus trade goods. It is `plus` better in Armour Class (or weapon bonus), asks for `req` in its combat skill, and is still augmentable and dyeable. */
export interface SuperiorSet { id: string; name: string; style: 'melee' | 'ranged' | 'magic'; skill: SkillId; req: number; plus: number; base: Record<string, string>; goods: [string, number][]; level: [SkillId, number] }
export const SUPERIOR_SETS: SuperiorSet[] = [
  { id: 'vanguard', name: 'Sunforged Vanguard', style: 'melee', skill: 'bulwark', req: 92, plus: 1, base: { weapon: 'sunforged_greatsword', head: 'sunforged_helm', body: 'sunforged_cuirass', legs: 'sunforged_greaves' }, goods: [['starforged_plate', 5], ['dragonbone', 5]], level: ['forging', 90] },
  { id: 'veilstalker', name: 'Veilstalker', style: 'ranged', skill: 'marksmanship', req: 88, plus: 2, base: { weapon: 'starwood_shortbow', head: 'prowler_hide_coif', body: 'prowler_hide_jerkin', legs: 'prowler_hide_chaps' }, goods: [['abyssal_essence', 5], ['aether_silk', 8]], level: ['artificing', 90] },
  { id: 'weaver', name: 'Astral Weaver', style: 'magic', skill: 'arcana', req: 88, plus: 2, base: { weapon: 'starwood_staff', head: 'rimesilk_hood', body: 'rimesilk_robe', legs: 'rimesilk_skirt' }, goods: [['abyssal_essence', 5], ['astral_lacquer', 6]], level: ['artificing', 90] },
];
export const SET_SLOTS = ['weapon', 'head', 'body', 'legs'];
/** Blueprints are pieced together from four scroll fragments each. */
export const BLUEPRINTS = [...SCRIMS.map(s => s.id), ...SUPERIOR_SETS.map(s => 'set_' + s.id)];
export const FRAGMENTS = 4;

/** The pocket scrimshaw, if it is switched on, charged, and of the kind the current activity uses. */
export function scrimOn(s: PlayerState): string | null {
  const p = s.sky.pocket, a = s.activity;
  if (!p.id || !p.on || !a || (s.sky.charge[p.id] ?? 0) <= 0) return null;
  return (SCRIM[p.id].kind === 'combat') === (a.kind === 'combat') ? p.id : null;
}
export const skyMods = (s: PlayerState): StatMods => { const id = scrimOn(s); return (id && SCRIM[id].mods) || {}; };
