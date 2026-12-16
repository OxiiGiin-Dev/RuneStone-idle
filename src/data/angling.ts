/* ============================================================================
 * Angling: every tunable number and the pure catch formulas.
 * The engine (engine/angling.ts), the pacing pass (content.ts) and the balance calculator (tools/balance/angling.ts) all import this file,
 * so the game and the calculator cannot drift apart. Pure: it imports nothing from content.ts.
 *
 * A cast every CAST_TICKS ticks → bite (the spot, bait, bonuses) → which fish (bycatch or the spot's own) → land (power against the fish's fight,
 * line strength against its weight). Feeding Frenzy is the one optional interaction; Tackle Rigging is the equipment enhancement.
 * Approved 16 Dec 2026 (docs: the Angling Design Specification).
 * ========================================================================== */
import { targetRate } from './pace';

export type RodOrHarpoon = 'rod' | 'harpoon';
export const TUNE = { LAND0: 0.6, GAMMA: 2, SLIP: 0.5, SHARE_SCALE: 1.13, SPEED_CONV: 1.0, CAST_CAP: 2.0 };
/** One cast every 4 ticks (2.4 s), like a Forestry or Quarrying swing. */
export const CAST_TICKS = 4;
export const CASTS_H = 6000 / CAST_TICKS;
/** Bite chance per cast at a spot, before bonuses. */
export const BETA = 0.5;
/** Share of bites that take the lower fish (bycatch) rather than the spot's own. */
export const BYCATCH_SHARE = 0.2;
/** power = POW0 + tool level; strength = STR0 + STR1 × tool level. The offsets keep an older tool useful. */
export const TOOL = { POW0: 20, STR0: 30, STR1: 1.0 };
/** Feeding Frenzy: chance per free cast, length of the unseized window in ticks, bites guaranteed once seized. */
export const FRENZY = { chance: 1 / 30, ticks: 20, casts: 5 };
export const BYCATCH: Record<string, string | null> = { minnow: null, crayfish: null, trout: 'minnow', salmon: 'trout', lobster: 'crayfish', swordfish: 'lobster', monkfish: 'swordfish',
  shark: 'monkfish', manta_ray: 'shark', starlight_leviathan: 'manta_ray', abyssal_kraken: 'starlight_leviathan' };
/** Share of the gathering curve (before SHARE_SCALE): the top spots get a premium, as in Quarrying. */
export const SHARE: Record<string, number> = { starlight_leviathan: 1.08, abyssal_kraken: 1.2 };
/** Weight above the best tool's strength: the Kraken out-pulls every harpoon, so Heavy Line keeps its value. */
export const WEIGHT_OVER: Record<string, number> = { abyssal_kraken: 16 };

/** Finds (chance per landed fish): today's casket and oil chances × RARE_SCALE; Pearl Fragments keep today's chance (PEARL_SCALE 1: Bait Saver matters);
 *  a Pearl Lure doubles caskets, pearls, bottles and prizes. Tide Pearls are separate (TIDE) and no bonus changes them. */
export const FINDS = { rareScale: 1.6, pearlScale: 1.0, oil: 0.06, oilMinLevel: 40, bottle: 1 / 600, prize: 1 / 2000, lureRareMult: 2 };
/** Tide Pearls: a landed fish at a spot of level `minSpot` or more yields one with chance (its base XP) ÷ `xp`, so pearls come with XP, not with time. */
export const TIDE = { xp: 130000, minSpot: 35 };
export const tideChance = (baseXp: number, spotLevel: number) => (spotLevel >= TIDE.minSpot ? baseXp / TIDE.xp : 0);

// ---------------------------------------------------------------- the model
export interface AnglingMods { speedPct: number; bitePct: number; baitBitePct: number; powerPct: number; strength: number; steadyPct: number; trollPct: number; baitPotencyPct: number;
  extraPct: number; xpPct: number; xpMult: number; frenzyFreqPct: number; frenzyCasts: number }
export const NONE: AnglingMods = { speedPct: 0, bitePct: 0, baitBitePct: 0, powerPct: 0, strength: 0, steadyPct: 0, trollPct: 0, baitPotencyPct: 0, extraPct: 0, xpPct: 0, xpMult: 1, frenzyFreqPct: 0, frenzyCasts: 0 };
export interface Tool { slot: RodOrHarpoon; level: number; power: number; strength: number; finesse: number }
export const toolStats = (slot: RodOrHarpoon, level: number): Tool => ({ slot, level, power: Math.round(TOOL.POW0 + level), strength: Math.round(TOOL.STR0 + TOOL.STR1 * level), finesse: 0 });
/** A fishing spot: one per fish, keyed by the action id (`fish_<fish>`, a save key). `fight` and `weight` are the fish's own; `tool` is the best tool of the spot's level. */
export interface Spot { id: string; name: string; fish: string; level: number; slot: RodOrHarpoon; beta: number; share: number; bycatch: string | null; by: Spot | null; value: number; byValue: number;
  fight: number; weight: number; tool: Tool; xp: number }
export interface FishRow { id: string; spot: string; level: number; tool: string; value: number }
/** A fish's fight: set so that at its own level with its own-tier tool the landing chance is LAND0. */
const fightOf = (level: number, tool: Tool) => (level + tool.power) * Math.pow((1 - TUNE.LAND0) / TUNE.LAND0, 1 / TUNE.GAMMA);
/** Build every spot from the fish table and the two tool ladders (levels). Prices their XP so each sits on the gathering curve at its own level. */
export function buildSpots(fish: FishRow[], rodLevels: number[], harpoonLevels: number[]): Spot[] {
  const ownTool = (slot: RodOrHarpoon, level: number) => toolStats(slot, (slot === 'rod' ? rodLevels : harpoonLevels).filter(l => l <= level).pop()!);
  const spots: Spot[] = fish.map(f => { const slot: RodOrHarpoon = f.tool === 'harpoon' ? 'harpoon' : 'rod', tool = ownTool(slot, f.level);
    return { id: 'fish_' + f.id, name: f.spot, fish: f.id, level: f.level, slot, beta: BETA, share: SHARE[f.id] ?? 1.0, bycatch: BYCATCH[f.id] ?? null, by: null, value: f.value, byValue: 0,
      fight: fightOf(f.level, tool), weight: tool.strength + (WEIGHT_OVER[f.id] ?? 0), tool, xp: 0 }; });
  for (const s of spots) if (s.bycatch) { s.by = spots.find(x => x.fish === s.bycatch)!; s.byValue = s.by.value; }
  // Price in table order: a spot's bycatch is always an earlier row.
  for (const s of spots) { const c = catches(s.level, s, s.tool, NONE), byXp = s.by ? s.by.xp : 0; s.xp = Math.max(0.1, (targetRate('gathering', s.level) * s.share * TUNE.SHARE_SCALE - c.by * byXp) / c.own); }
  return spots;
}

/** Slip: a fish heavier than the tool's strength is landed less often (at most SLIP less). */
export const slip = (W: number, S: number) => 1 - TUNE.SLIP * Math.min(1, Math.max(0, W - S) / W);
/** Landing chance = slip(W, S) / (1 + (F/P)^γ), P = (level + tool power) × (1 + power%). Never reaches 1. A Steady Rig gives a lost fish a second roll `steadyPct`% of the time. */
export function land(L: number, fish: { fight: number; weight: number }, tool: Tool, o: AnglingMods) {
  const P = (L + tool.power) * (1 + o.powerPct / 100), l = slip(fish.weight, tool.strength + o.strength) / (1 + Math.pow(fish.fight / P, TUNE.GAMMA));
  return l * (1 + (1 - l) * (o.steadyPct ?? 0) / 100);
}
/** Bite: Patient Lure and rigs add bite points; bait adds its own, scaled by a Baitkeeper Rig's potency. */
export const bite = (s: { beta: number }, tool: Tool, o: AnglingMods) => Math.min(0.95, s.beta * (1 + (tool.finesse + o.bitePct + (o.baitBitePct ?? 0) * (1 + (o.baitPotencyPct ?? 0) / 100)) / 100));
/** Progress per tick toward the next cast. */
export const castSpeed = (o: AnglingMods) => Math.min(TUNE.CAST_CAP, 1 + TUNE.SPEED_CONV * o.speedPct / 100);
export const castsH = (o: AnglingMods) => CASTS_H * castSpeed(o);
/** Share of bites that are bycatch (a Trolling Rig moves bites to the spot's own fish). */
export const bycatchShare = (s: Spot, o: AnglingMods) => (s.by ? Math.max(0, BYCATCH_SHARE - (o.trollPct ?? 0) / 100) : 0);
/** Count only the casts on which a Frenzy can start (none while one is open or its casts are running). */
export let RENEWAL = true;
export const setRenewal = (v: boolean) => { RENEWAL = v; };
/** Fish landed per hour at a spot (own fish and bycatch), unattended or with every Feeding Frenzy seized. */
export function catches(L: number, s: Spot, tool: Tool, o: AnglingMods, active = false) {
  const own = land(L, s, tool, o), by = s.by ? land(L, s.by, tool, o) : 0, share = bycatchShare(s, o), b = bite(s, tool, o);
  const n = castsH(o);
  let perCast = b * ((1 - share) * own), perBy = b * share * by;
  if (active) {   // Feeding Frenzy: rolled on free casts only (one at a time); seized at once, the next `casts` casts all get a bite and cannot start another
    const c = Math.min(1, FRENZY.chance * (1 + o.frenzyFreqPct / 100)), m = FRENZY.casts + o.frenzyCasts;
    const startsPerCast = RENEWAL ? c / (1 + c * m) : c, extra = m * (1 - b);
    perCast += startsPerCast * extra * (1 - share) * own; perBy += startsPerCast * extra * share * by;
  }
  return { own: n * perCast, by: n * perBy, b, own_l: own };
}

// ---------------------------------------------------------------- Tackle Rigging
export type RigId = 'steady' | 'trolling' | 'baitkeeper' | 'glimmer';
export const RIG_IDS: RigId[] = ['steady', 'trolling', 'baitkeeper', 'glimmer'];
export interface RigTier { mods: Partial<AnglingMods>; baitUsePct: number; findMult: number }
/** Tiers I, II, III. baitUsePct: bait used less often (multiplies with Bait Saver). findMult: finds (not Tide Pearls) × this. */
export const RIGS: Record<RigId, { name: string; what: string; tiers: RigTier[] }> = {
  steady: { name: 'Steady Rig', what: 'landing reliability: a lost fish gets a second landing roll', tiers: [10, 20, 30].map(v => ({ mods: { steadyPct: v }, baitUsePct: 0, findMult: 1 })) },
  trolling: { name: 'Trolling Rig', what: 'bite behaviour: more bites, and fewer of them bycatch', tiers: [[3, 2], [6, 4], [10, 6]].map(([tr, b]) => ({ mods: { trollPct: tr, bitePct: b }, baitUsePct: 0, findMult: 1 })) },
  baitkeeper: { name: 'Baitkeeper Rig', what: 'bait efficiency: bait works harder and is used less', tiers: [[20, 10], [35, 20], [50, 30]].map(([p, u]) => ({ mods: { baitPotencyPct: p }, baitUsePct: u, findMult: 1 })) },
  glimmer: { name: 'Glimmer Rig', what: 'rare catches: every rare find more often (not Tide Pearls)', tiers: [1.15, 1.3, 1.5].map(m => ({ mods: {}, baitUsePct: 0, findMult: m })) },
};
/** Rig tier usable on a tool: I from tool level 30, II from 54, III from 72 (the Drakeforged Harpoon and Wyrmwood Rod onward). */
export const RIG_TOOL_LEVEL = [30, 54, 72];
/** Highest tier (0–2) of a rig of tier `want` that this tool allows, or -1 if the tool is too old for any. */
export const rigTierFor = (toolLevel: number, want: number) => { let t = -1; for (let i = 0; i <= want; i++) if (toolLevel >= RIG_TOOL_LEVEL[i]) t = i; return t; };
/** Tide Pearls to craft each tier (each tier also consumes the one before): 3, 6 and 12, so 21 a family and 84 for all four. */
export const RIG_COST = [3, 6, 12];
/** Artificing level and the other materials of each tier: [item, qty]. The Tide Pearls and the previous rig are added by content.ts. */
export const RIG_RECIPE: { level: number; mats: [string, number][] }[] = [
  { level: 45, mats: [['gloomweave', 2], ['mithryl_bar', 2]] },
  { level: 68, mats: [['rimesilk', 2], ['runesteel_bar', 2]] },
  { level: 88, mats: [['rimesilk', 4], ['aetherium_bar', 2]] },
];
export const rigItemId = (id: RigId, tier: number) => `rig_${id}_${tier + 1}`;
export const ROMAN = ['I', 'II', 'III'];
/** One Tide Pearl turns into this many Pearl Fragments at Artificing (one way). */
export const PEARL_CONVERT = { level: 60, fragments: 5 };
/** Message in a Bottle: a stored buff of this many ticks (10 minutes) and bite points. */
export const BOTTLE = { ticks: 1000, bitePct: 10 };
