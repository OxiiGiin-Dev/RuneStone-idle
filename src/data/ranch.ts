import type { PlayerState, SkillId, StatMods } from '../types';

/* ============================================================================
 * Farming crops and the Beast Ranch: seeds and plot unlocks (the plots live in
 * the Farming skill), ranch species, traits, totems and the bean shop. Growth is counted in game ticks on the
 * Sanctum clock, so it advances identically online, idle and offline.
 * ========================================================================== */
/** Herbs come out of the ground grimy; the Apothecary washes them, infuses them in water, and mixes the infusion with a secondary ingredient. */
/** The ten herbs, in ladder order (Farming and Apothecary levels 1, 9, 18, 28, 38, 48, 58, 70, 81, 92). */
export const HERB_IDS = ['bitterleaf', 'silvermint', 'amberroot', 'gloomcap', 'sunpetal', 'tidekelp', 'bloodthorn', 'wyrmgrass', 'starlight_lotus', 'abyssal_nightshade'];
export const grimy = (herb: string) => 'grimy_' + herb;
export const unf = (herb: string) => 'unf_' + herb;
/** The six crop plots: the Farming level each opens at and what that plot adds to anything grown in it.
 *  `yield` multiplies the harvest; `blight` is taken off the blight chance; `seedReturn` is the chance the seed comes back; `immune` plots never blight.
 *  At GREENFINGER no crop blights anywhere and everything grows 10% faster. */
export interface PlotDef { level: number; yield: number; blight?: number; seedReturn?: number; immune?: boolean; perk: string }
export const PLOTS: PlotDef[] = [
  { level: 1, yield: 1, perk: '' },
  { level: 1, yield: 1, perk: '' },
  { level: 18, yield: 1.1, perk: '+10% harvest' },
  { level: 40, yield: 1.15, blight: 0.10, perk: '+15% harvest, blight chance down 10 points' },
  { level: 65, yield: 1.2, seedReturn: 0.10, perk: '+20% harvest, 10% chance the seed comes back' },
  { level: 88, yield: 1.3, immune: true, perk: '+30% harvest, never blights' },
];
export const PLOT_LEVELS = PLOTS.map(p => p.level);
export const GREENFINGER = 90;
export const plotsAt = (level: number) => PLOT_LEVELS.filter(l => level >= l).length;
export interface Seed { id: string; name: string; level: number; minutes: number; crop: string; qty: [number, number]; xp: number; essence: number; spice?: number; tint: string }
const seed = (id: string, name: string, level: number, minutes: number, crop: string, qty: [number, number], xp: number, essence: number, tint: string, spice?: number): Seed => ({ id, name, level, minutes, crop, qty, xp, essence, tint, spice });
/** `crop` is the herb grown (harvested grimy) or another item; `essence` is the chance of Botanical Essence per harvest; `spice` the Ember Spice a harvest adds. Farming XP is paid on harvest. */
export const SEEDS: Seed[] = [
  seed('bitterleaf_seed', 'Bitterleaf Seed', 1, 45, 'bitterleaf', [6, 10], 120, 0, '#8FD694'),
  seed('silvermint_seed', 'Silvermint Seed', 9, 75, 'silvermint', [6, 10], 240, 0.04, '#B9E4D0'),
  seed('amberroot_seed', 'Amberroot Seed', 18, 105, 'amberroot', [6, 10], 400, 0.08, '#F28C38'),
  seed('gloomcap_spore', 'Gloomcap Spore', 28, 135, 'gloomcap', [6, 10], 620, 0.1, '#8E7CC3'),
  seed('sunpetal_seed', 'Sunpetal Seed', 38, 180, 'sunpetal', [6, 10], 950, 0.15, '#F5D76E'),
  seed('tidekelp_frond', 'Tidekelp Frond', 48, 225, 'tidekelp', [6, 10], 1350, 0.18, '#4FB0A5'),
  seed('bloodthorn_seed', 'Bloodthorn Seed', 58, 270, 'bloodthorn', [6, 10], 1850, 0.2, '#D7263D'),
  seed('wyrmgrass_seed', 'Wyrmgrass Seed', 70, 330, 'wyrmgrass', [6, 10], 2500, 0.3, '#9BC53D'),
  seed('starlight_lotus_seed', 'Starlight Lotus Seed', 81, 420, 'starlight_lotus', [6, 10], 3600, 0.5, '#BFE3FF', 1),
  seed('abyssal_nightshade_spore', 'Abyssal Nightshade Spore', 92, 480, 'abyssal_nightshade', [6, 10], 4600, 1, '#7A6FF0', 3),
];
export const SEED: Record<string, Seed> = Object.fromEntries(SEEDS.map(s => [s.id, s]));
/** Compost, weakest first: harvest bonus, Farming XP bonus on that harvest, and protection from blight (an unprotected crop has a 15% chance to lose half its harvest). */
export const COMPOST = [{ id: '', name: 'None', yield: 0, xp: 0 }, { id: 'ash_compost', name: 'Standard Compost', yield: 0.25, xp: 0 },
  { id: 'supercompost', name: 'Ash Supercompost', yield: 0.5, xp: 0.05 }, { id: 'ultracompost', name: 'Aetheric Ultracompost', yield: 0.75, xp: 0.1 }];
export const BLIGHT = 0.15;

export type Diet = 'herb' | 'fish' | 'ore';
export interface Species { id: string; name: string; baby: string; from: string[]; size: 0 | 1 | 2; diet: Diet; hours: number; produce: [string, string]; tint: string; icon: string;
  totem: { name: string; desc: string; mods?: StatMods } }
/** `hours` is the length of each growth stage; `from` lists the Bestiary creatures that carry the unchecked young (1 in 250). */
export const SPECIES: Species[] = [
  { id: 'beetle', name: 'Moss Beetle', baby: 'Young Moss Beetle', from: ['moss_beetle', 'crystal_spider'], size: 0, diet: 'herb', hours: 2, produce: ['silk_thread', 'Silk Thread'], tint: '#8FD694', icon: 'rat',
    totem: { name: 'Beetle Totem', desc: '+10% crop harvests' } },
  { id: 'stalker', name: 'Rift Stalker', baby: 'Fledgling Rift Stalker', from: ['rift_stalker', 'fen_stalker', 'depths_stalker'], size: 1, diet: 'fish', hours: 4, produce: ['aether_wool', 'Aether Wool'], tint: '#B48EAD', icon: 'stalker',
    totem: { name: 'Rift Stalker Totem', desc: '+10% rare drops in combat and skilling' } },
  { id: 'golem', name: 'Ore Golem', baby: 'Golem Heartshard', from: ['ore_golem', 'aetherium_golem', 'runebound_sentinel'], size: 1, diet: 'ore', hours: 6, produce: ['golem_grit', 'Runic Grit'], tint: '#8E9AAF', icon: 'gargoyle',
    totem: { name: 'Golem Totem', desc: '+8% Quarrying and Forging double-action chance' } },
  { id: 'drake', name: 'Obsidian Drake', baby: 'Obsidian Drake Hatchling', from: ['obsidian_drake', 'volcanic_wyvern'], size: 2, diet: 'fish', hours: 8, produce: ['drake_scale', 'Drake Scale'], tint: '#56CFE1', icon: 'wyvern',
    totem: { name: 'Drake Totem', desc: '+5% damage against dragonkin and bosses, +1 to saving throws', mods: { saveBonus: 1 } } },
  { id: 'phoenix', name: 'Starlight Phoenix', baby: 'Starlight Phoenix Chick', from: ['starlight_phoenix'], size: 2, diet: 'ore', hours: 12, produce: ['phoenix_plume', 'Phoenix Plume'], tint: '#F5B942', icon: 'wisp',
    totem: { name: 'Phoenix Totem', desc: '+15% HP from everything you eat, Aetheric Charge drains 10% slower', mods: { foodHealPct: 15, chargeSavePct: 10 } } },
];
export const SPEC: Record<string, Species> = Object.fromEntries(SPECIES.map(s => [s.id, s]));
export const unchecked = (sp: string) => 'unchecked_' + sp;
export const UNCHECKED_CHANCE = 1 / 250;
export const STAGES = ['Baby', 'Adolescent', 'Adult', 'Elder'];
export const TRAITS: Record<string, { name: string; desc: string }> = {
  gluttonous: { name: 'Gluttonous', desc: 'Eats half as much again, gives 25% more produce' },
  radiant: { name: 'Radiant', desc: 'Breeds twice as readily' },
  sturdy: { name: 'Sturdy', desc: 'Grows 20% faster' },
  chromatic: { name: 'Chromatic', desc: 'A shiny variant, logged in the Codex. Worth triple the beans' },
};
export const PEN_ROOM = 4, TROUGH_CAP = 240, BREED_CHANCE = 0.015, PRODUCE_HOURS = 2;
export const PEN_NAMES = ['Small Pen', 'Medium Pen', 'Large Pen'];
/** Beans paid by the Ranch Quartermaster for a creature at each stage. */
export const BEANS = [1, 2, 5, 10];
export interface RanchPerk { id: string; name: string; desc: string; beans: number; item?: string }
export const RANCH_SHOP: RanchPerk[] = [
  { id: 'seed_saver', name: 'Seed-Saver Trowel', desc: '35% chance a harvest returns its seed. Permanent.', beans: 30 },
  { id: 'auto_feeder', name: 'Auto-Feeder Trough', desc: 'Creatures eat half as much. Permanent.', beans: 40 },
  { id: 'breeding_charm', name: 'Breeding Charm', desc: 'Pairs breed twice as often. Permanent.', beans: 60 },
  { id: 'sundrop', name: 'Sundrop Potion', desc: 'Ripens every planted plot at once. One use.', beans: 8, item: 'sundrop_potion' },
];
/** Seeds a creature of each realm may carry (3%), by realm order; the two rarest come from the last three realms, nests and caskets. */
/** Seeds the creatures of each realm carry, in realm order, as [seed, chance]. */
export const REALM_SEEDS: [string, number][][] = [
  [['bitterleaf_seed', 0.02], ['silvermint_seed', 0.015]],
  [['amberroot_seed', 0.02], ['gloomcap_spore', 0.015]],
  [['gloomcap_spore', 0.015], ['sunpetal_seed', 0.02]],
  [['tidekelp_frond', 0.02], ['bloodthorn_seed', 0.015]],
  [['bloodthorn_seed', 0.015], ['wyrmgrass_seed', 0.02]],
  [['wyrmgrass_seed', 0.02], ['starlight_lotus_seed', 0.012]],
  [['starlight_lotus_seed', 0.02], ['abyssal_nightshade_spore', 0.01]],
  [['abyssal_nightshade_spore', 0.02]],
];
export const RANCH_STARTER: [string, number][] = [['bitterleaf_seed', 2], ['silvermint_seed', 2], [unchecked('beetle'), 2]];

export const totemOn = (s: PlayerState, sp: string) => s.ranch.totems.includes(sp);
export function ranchMods(s: PlayerState): StatMods {
  const out: StatMods = {};
  for (const t of s.ranch.totems) { const m = t ? SPEC[t]?.totem.mods : null; if (m) for (const k in m) out[k as keyof StatMods] = (out[k as keyof StatMods] ?? 0) + m[k as keyof StatMods]!; }
  return out;
}
/** Golem Totem: extra double-action chance for the two skills it serves. */
export const ranchProc = (s: PlayerState, skill: SkillId) => (totemOn(s, 'golem') && (skill === 'quarrying' || skill === 'forging') ? 8 : 0);
export const ranchRare = (s: PlayerState) => (totemOn(s, 'stalker') ? 1.1 : 1);
