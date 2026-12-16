// Skill upgrade shops: permanent upgrades bought with Runic Tokens. Definitions only; purchase rules live in engine/tokens.ts.
import type { SkillId, StatMods } from '../types';

/** Token cost of each rank, by maximum rank. Tunable. */
export const RANK_COSTS: Record<number, number[]> = { 3: [1, 3, 6], 5: [1, 3, 6, 10, 15] };
export const MAX_RANKS = 5;

/** What an upgrade does per rank. `per` is in StatMods units; `scale` turns it into the number shown (percent or points). `kind` says what the number means. */
export interface UpgradeEffect {
  key: keyof StatMods; per: number; scale: number; unit: '%' | ' points';
  /** 'points': additive percentage points. 'relative': a % more of the base chance or size. 'flat': a % of the stat itself. */
  kind: 'points' | 'relative' | 'flat';
  text: string;
}
export interface UpgradeDefinition { id: string; name: string; max: number; effect: UpgradeEffect; desc: string; costs?: number[] }
export interface ShopDefinition { skill: SkillId; name: string; upgrades: UpgradeDefinition[] }

/** Approved shop names for every skill. Only the skills whose upgrade lists exist have a `ShopDefinition` below. */
export const SHOP_NAMES: Record<string, string> = {
  forestry: "Forester's Lodge", quarrying: "Stonewright's Hall", angling: "Tidekeeper's Guild", farming: "Harvesters' Hall", beastcraft: "Hunter's Enclave",
  leyweaving: "Leykeeper's Sanctuary", relicLore: "Antiquarian's Society", pyromancy: "Emberkeeper's Forge", forging: "Smithmaster's Hall", artificing: "Artisan's Workshop",
};

const up = (id: string, name: string, max: number, effect: UpgradeEffect, desc: string): UpgradeDefinition => ({ id, name, max, effect, desc });
const eff = (key: keyof StatMods, per: number, scale: number, unit: UpgradeEffect['unit'], kind: UpgradeEffect['kind'], text: string): UpgradeEffect => ({ key, per, scale, unit, kind, text });

export const FORESTERS_LODGE: ShopDefinition = { skill: 'forestry', name: SHOP_NAMES.forestry, upgrades: [
  up('keen_edge', 'Keen Edge', 3, eff('forestryChancePct', 1.5, 1, ' points', 'points', 'chop chance'), 'A finer edge on every swing. Counts on top of the chop-chance caps.'),
  up('swift_felling', 'Swift Felling', 3, eff('forestryChancePct', 1, 1, ' points', 'points', 'chop chance'), 'Shorter, surer strokes. Counts on top of the chop-chance caps.'),
  up('bountiful_harvest', 'Bountiful Harvest', 3, eff('extraLogPct', 1, 1, '%', 'points', 'chance of an extra log'), 'Now and then a tree gives more.'),
  up('timber_wisdom', 'Timber Wisdom', 5, eff('forestryXpPct', 0.4, 1, '%', 'points', 'Forestry XP'), 'What the forest teaches stays taught.'),
  up('nest_seeker', 'Nest Seeker', 5, eff('nestPct', 4, 1, '%', 'relative', 'Runic Nest discovery chance'), 'You know where the nests hide.'),
  up('felling_awareness', 'Felling Awareness', 3, eff('fellingMult', 0.04, 100, '%', 'relative', 'Felling Focus frequency'), 'The rhythm of the wood comes to you sooner.'),
  up('focused_precision', 'Focused Precision', 3, eff('focusXpPct', 3, 1, '%', 'relative', 'Felling Focus reward XP'), 'A seized Focus teaches more.'),
  up('vine_specialist', 'Vine Specialist', 5, eff('vineXpPct', 1.5, 1, '%', 'points', 'XP from vines'), 'Vines hold no secrets from you.'),
  up('canopy_forager', 'Canopy Forager', 5, eff('vineNestPct', 4, 1, '%', 'relative', 'vine Runic Nest chance'), 'High in the canopy the nests are plentiful.'),
  up('ancient_bounty', 'Ancient Bounty', 3, eff('groveExtraLogPct', 1, 1, '%', 'points', 'chance of an extra log from ancient grove trees'), 'The old trees give a little more.'),
  up('grove_wisdom', 'Grove Wisdom', 3, eff('groveXpPct', 1, 1, '%', 'points', 'XP from ancient grove trees'), 'Every ancient tree has something to teach.'),
  up('heartwood_instinct', 'Heartwood Instinct', 5, eff('heartwoodPct', 4, 1, '%', 'relative', 'Heartwood discovery chance'), 'You can feel where the heart of the tree lies.'),
] };

export const STONEWRIGHTS_HALL: ShopDefinition = { skill: 'quarrying', name: SHOP_NAMES.quarrying, upgrades: [
  up('stonebreaker', 'Stonebreaker', 3, eff('mineDmgPct', 0.5, 1, '%', 'points', 'mining damage'), 'Every swing lands a little harder. Applied after the rock\'s resilience.'),
  up('deep_penetration', 'Deep Penetration', 5, eff('minePen', 1, 1, ' points', 'points', 'penetration'), 'Your pickaxe bites deeper into hard rock.'),
  up('iron_endurance', 'Iron Endurance', 3, eff('staminaCostPct', 1.5, 1, '%', 'relative', 'less stamina per swing'), 'You waste less effort on each blow.'),
  up('second_wind', 'Second Wind', 3, eff('staminaRegenPct', 1.5, 1, '%', 'relative', 'stamina regeneration, fresh and Winded'), 'You get your breath back sooner.'),
  up('critical_insight', 'Critical Insight', 3, eff('mineCritPts', 0.5, 1, ' points', 'points', 'critical strike chance'), 'You see the fault line before you strike. Counts toward the 35% cap.'),
  up('shattering_force', 'Shattering Force', 5, eff('mineCritDmgPct', 1, 1, '%', 'points', 'critical strike damage'), 'A critical blow splits more of the rock.'),
  up('ore_fortune', 'Ore Fortune', 3, eff('extraOrePct', 1, 1, '%', 'points', 'chance of an extra ore'), 'Now and then a rock gives more.'),
  up('mineral_wisdom', 'Mineral Wisdom', 5, eff('quarryingXpPct', 0.2, 1, '%', 'points', 'Quarrying XP'), 'What the stone teaches stays taught.'),
  up('vein_awareness', 'Vein Awareness', 3, eff('veinMult', 0.06, 100, '%', 'relative', 'Vein Surge frequency'), 'You hear a vein open before you see it.'),
  up('surge_mastery', 'Surge Mastery', 3, eff('surgeStrikeMult', 0.5, 100, '%', 'points', 'of a swing added to a Surge Strike'), 'A seized Vein Surge strikes harder.'),
  up('runestone_affinity', 'Runestone Affinity', 5, eff('runestoneYieldPct', 5, 1, '%', 'relative', 'Blank Runestones from Runestone Deposits'), 'Essence-stone comes away in bigger pieces.'),
  up('gem_seeker', 'Gem Seeker', 5, eff('gemFindPct', 4, 1, '%', 'relative', 'gem chance from ore, and rarer gems in geodes'), 'You know where the gems hide.'),
] };


export const TIDEKEEPERS_GUILD: ShopDefinition = { skill: 'angling', name: SHOP_NAMES.angling, upgrades: [
  up('quick_cast', 'Quick Cast', 3, eff('anglingSpeedPct', 1, 1, '%', 'points', 'cast speed'), 'You cast a little sooner, every time.'),
  up('patient_lure', 'Patient Lure', 3, eff('anglingBitePct', 1, 1, '%', 'points', 'bite chance'), 'You know how long to wait.'),
  up('firm_grip', 'Firm Grip', 3, eff('anglingPowerPct', 1, 1, '%', 'points', 'landing power'), 'A surer hold on a fighting fish.'),
  up('double_haul', 'Double Haul', 3, eff('doubleCatchPct', 1, 1, '%', 'points', 'chance of an extra fish'), 'Now and then the net comes up heavy.'),
  up('shoal_sense', 'Shoal Sense', 3, eff('frenzyMult', 0.06, 100, '%', 'relative', 'Feeding Frenzy frequency'), 'You feel the shoal turn before you see it.'),
  up('frenzy_mastery', 'Frenzy Mastery', 3, eff('frenzyCasts', 1, 1, ' points', 'points', 'more bites in a seized Feeding Frenzy'), 'A seized Frenzy keeps biting a little longer.'),
  up('oil_renderer', 'Oil Renderer', 3, eff('oilPct', 10, 1, '%', 'relative', 'Deep-Sea Fish Oil chance'), 'You waste nothing of a big fish.'),
  up('tidal_wisdom', 'Tidal Wisdom', 5, eff('anglingXpPct', 0.3, 1, '%', 'points', 'Angling XP'), 'What the tide teaches stays taught.'),
  up('heavy_line', 'Heavy Line', 5, eff('lineStrength', 2, 1, ' points', 'points', 'line strength: heavier fish slip less'), 'Braided to hold what the deep sends.'),
  up('bait_saver', 'Bait Saver', 5, eff('baitSavePct', 4, 1, '%', 'points', 'chance a landed fish does not use up bait'), 'Bait that lasts.'),
  up('treasure_diver', 'Treasure Diver', 5, eff('treasurePct', 4, 1, '%', 'relative', 'Sunken Casket chance'), 'You know where the wrecks lie.'),
  up('pearl_diver', 'Pearl Diver', 5, eff('pearlPct', 4, 1, '%', 'relative', 'Pearl Fragment chance'), 'Your eye finds the pearl in the silt.'),
] };

export const SHOPS: ShopDefinition[] = [FORESTERS_LODGE, STONEWRIGHTS_HALL, TIDEKEEPERS_GUILD];
/** Upgrades taken out of a shop: a save that bought ranks in one gets every token back (engine/game.ts deserialize). Id → cost of each rank. */
export const RETIRED_UPGRADES: Record<string, number[]> = { ancient_endurance: [1, 3, 6], grove_renewal: [1, 3, 6] };
export const shopOf = (skill: string) => SHOPS.find(s => s.skill === skill);
export const UPGRADES: Record<string, UpgradeDefinition & { skill: SkillId }> = {};
for (const sh of SHOPS) for (const u of sh.upgrades) { if (u.max < 1 || u.max > MAX_RANKS || !RANK_COSTS[u.max]) throw new Error('upgrade ' + u.id + ' has an unsupported max rank'); UPGRADES[u.id] = { ...u, skill: sh.skill }; }
/** Cost of each rank of an upgrade. */
export const costsOf = (u: UpgradeDefinition) => u.costs ?? RANK_COSTS[u.max];
/** Total tokens to buy every rank of an upgrade / a shop. */
export const upgradeTotal = (u: UpgradeDefinition) => costsOf(u).reduce((a, b) => a + b, 0);
export const shopTotal = (sh: ShopDefinition) => sh.upgrades.reduce((t, u) => t + upgradeTotal(u), 0);

/** The StatMods a set of purchased ranks adds (ranks: upgrade id → rank). Unknown ids and ranks past the maximum count for nothing. */
export function shopMods(ranks: Record<string, number>): StatMods {
  const out: StatMods = {};
  for (const id in ranks) {
    const u = UPGRADES[id]; if (!u) continue;
    const r = Math.max(0, Math.min(u.max, Math.floor(ranks[id])));
    if (r > 0) out[u.effect.key] = (out[u.effect.key] ?? 0) + u.effect.per * r;
  }
  return out;
}
