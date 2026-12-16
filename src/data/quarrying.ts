import type { ActionDefinition, ItemDefinition } from '../types';
import { targetRate } from './pace';
import { FORESTRY } from './forestry';

/* ============================================================================
 * Quarrying: a damage race (docs/QUARRYING.md; the calculator tools/balance/quarrying.ts is the source of truth).
 * Every QUARRY.swingTicks a swing deals damage to the rock; each time the damage reaches the rock's durability one ore breaks.
 *   force F = L + roll,  roll ~ U[0.6, 1.4] × pickaxe average
 *   resilience F' = R·(F/R)^0.6, R = the rock's reference force (its level + its own-tier pickaxe's average)
 *   penetration f = 1 − 0.75·min(1, max(0, H − P)/H)
 *   swing D = F'·f·(crit ? 1 + 0.5 + crit points : 1)·(1 + (speed + damage)/100)·(Winded ? 0.5 : 1)
 * Pure data and pure helpers only: the engine (engine/skilling.ts mineTick, ratesFor) and the pacing pass (content.ts) both call these.
 * ========================================================================== */
export const QUARRY = {
  swingTicks: 4,
  resilience: 0.6,
  roll: [0.6, 1.4] as const,
  penSlope: 0.75,
  crit: { base: 0.10, perLevel: 0.001, cap: 0.35, bonus: 0.5 },
  /** Existing speed bonuses (gathering, Quarrying and skilling speed, Sanctum speed, Honed) count at this fraction as mining damage.
   *  1.0 since the min/max decision (16 Dec 2026): optimisation is rewarded in full; the old 168-hour floor is a reference, not a limit. */
  speedConv: 1.0,
  /** Applied to every mining method's pace share (final balance pass). */
  shareScale: 1.025,
  stamina: { max: 100, cost: 6, regen: 1.0, windRegen: 1.5, winded: 0.5, catchCooldown: 300 },
  surge: { chance: 1 / 30, ticks: 20, mult: 4, maxOres: 3 },
  /** Pickaxe tempering: +dmgPct mining damage. Same Heartwood ladder, bars and Forging offset as hatchet tempering. */
  temper: { dmgPct: 3, bars: FORESTRY.temper.bars, forgingOffset: FORESTRY.temper.forgingOffset, costs: FORESTRY.temper.costs as Record<string, number> },
  /** Swings per ore at a rock's own level with its own-tier pickaxe, fresh and unbuffed: durability is set from it. */
  swingsAt: (level: number) => 2 + 0.07 * level,
};

/** Pickaxe average damage and penetration by metal (Quarrying level = the metal's level). */
export const PICKAXE_STATS: Record<string, { dmg: number; pen: number }> = {
  bronze: { dmg: 6, pen: 0 }, iron: { dmg: 16, pen: 10 }, steel: { dmg: 25, pen: 22 }, mithryl: { dmg: 36, pen: 40 }, adamantite: { dmg: 45, pen: 58 },
  cobalt: { dmg: 54, pen: 78 }, runesteel: { dmg: 63, pen: 100 }, drakeforged: { dmg: 70, pen: 116 }, aetherium: { dmg: 75, pen: 128 },
  sunforged: { dmg: 84, pen: 152 }, aetherite: { dmg: 90, pen: 172 },
};
/** Mining method rows: hardness, share of the gathering curve before `shareScale`, and the swings-per-ore target where it is not `swingsAt`. */
export const MINE_SPECS: Record<string, { hard: number; share: number; kind: NonNullable<ActionDefinition['mine']>['kind']; swings?: number }> = {
  mine_copper_ore: { hard: 0, share: 1.08, kind: 'seam' }, mine_tin_ore: { hard: 0, share: 1.08, kind: 'seam' }, mine_iron_ore: { hard: 10, share: 1.08, kind: 'seam' },
  mine_coal: { hard: 22, share: 1.08, kind: 'seam' }, mine_mithryl_ore: { hard: 40, share: 1.08, kind: 'seam' }, mine_adamantite_ore: { hard: 58, share: 1.08, kind: 'seam' },
  mine_cobalt_ore: { hard: 78, share: 1.08, kind: 'seam' }, mine_runic_ore: { hard: 100, share: 1.08, kind: 'seam' }, mine_aether_ore: { hard: 128, share: 1.12, kind: 'seam' },
  mine_sunforged_ore: { hard: 152, share: 1.18, kind: 'seam' }, mine_aetherite_ore: { hard: 189, share: 1.36, kind: 'seam' },
  mine_blank_runestone: { hard: 0, share: 0.75, kind: 'runestone' }, mine_deep_runestone: { hard: 50, share: 0.8, kind: 'runestone', swings: 6 },
  mine_geode_bed: { hard: 22, share: 0.8, kind: 'geode', swings: 8 }, mine_crystal_geode_bed: { hard: 100, share: 0.8, kind: 'geode', swings: 8 },
  mine_coal_shaft: { hard: 130, share: 0.8, kind: 'shaft', swings: 9 }, mine_abyssal_shaft: { hard: 210, share: 0.88, kind: 'shaft', swings: 10 },
};
/** Geode contents (weights sum to 1; about 479 and 768 GC expected). Gem Seeker raises every entry but the first and takes the difference from it. */
export const GEODES: Record<string, [string, number][]> = {
  geode: [['topaz', 0.615], ['moonstone', 0.25], ['ruby', 0.105], ['starlight_opal', 0.03]],
  crystal_geode: [['topaz', 0.41], ['moonstone', 0.33], ['ruby', 0.2], ['starlight_opal', 0.06]],
};

const PICKS = () => Object.entries(PICKAXE_STATS);
/** The untempered pickaxe stats a player holds at Quarrying `level` (the best metal whose level is at most it). Needs the metal levels. */
export function ownPick(level: number, metalLevels: Record<string, number>) {
  let best = PICKS()[0][1], at = -1;
  for (const [m, st] of PICKS()) if (metalLevels[m] <= level && metalLevels[m] > at) { best = st; at = metalLevels[m]; }
  return best;
}
export const penFactor = (pen: number, hard: number) => (hard <= 0 ? 1 : 1 - QUARRY.penSlope * Math.min(1, Math.max(0, hard - pen) / hard));
export const critChance = (level: number, points = 0) => Math.min(QUARRY.crit.cap, QUARRY.crit.base + QUARRY.crit.perLevel * level + points / 100);
/** Resilience: the rock's response to one swing's force. */
export const resist = (F: number, R: number) => R * Math.pow(Math.max(0, F) / R, QUARRY.resilience);
/** Expected resilience over the uniform roll [lo, hi]. */
export function expectedResist(lo: number, hi: number, R: number) {
  const g = QUARRY.resilience;
  if (hi - lo < 1e-9) return resist(lo, R);
  return R * (Math.pow(hi / R, g + 1) - Math.pow(lo / R, g + 1)) / ((g + 1) * (hi - lo) / R);
}
/** Stamina efficiency: the time-average damage multiplier over the fresh/Winded cycle (1 when stamina never runs out). */
export function staminaEff(costPct = 0, regenPct = 0, winded: number = QUARRY.stamina.winded) {
  const st = QUARRY.stamina, d = st.cost * (1 - costPct / 100) / QUARRY.swingTicks, r = st.regen * (1 + regenPct / 100), rw = st.windRegen * (1 + regenPct / 100);
  if (d <= r) return 1;
  const T1 = st.max / (d - r), T2 = st.max / rw;
  return (T1 + winded * T2) / (T1 + T2);
}
/** Fresh expected swing at a rock's own level with its own-tier pickaxe, no bonuses. `curved`: through resilience (pricing) or not (durability). */
export function ownLevelHit(def: ActionDefinition, metalLevels: Record<string, number>, curved: boolean) {
  const m = def.mine!, p = ownPick(def.level, metalLevels), L = def.level, R = L + p.dmg;
  const lo = L + QUARRY.roll[0] * p.dmg, hi = L + QUARRY.roll[1] * p.dmg;
  const F = curved ? expectedResist(lo, hi, R) : (lo + hi) / 2;
  const c = m.kind === 'shaft' ? 0 : critChance(L);
  return F * penFactor(p.pen, m.hard) * (1 + c * QUARRY.crit.bonus);
}
/** Durability: the own-level fresh hit (no resilience) × the swings target, rounded to 5. */
export const durabilityOf = (def: ActionDefinition, metalLevels: Record<string, number>) =>
  Math.max(5, Math.round((def.mine!.swings ?? QUARRY.swingsAt(def.level)) * ownLevelHit(def, metalLevels, false) / 5) * 5);
/** Ore breaks an hour at the rock's own level, own pickaxe, unattended and unbuffed: what the pacing pass prices XP on. */
export function paceOresPerHour(def: ActionDefinition, metalLevels: Record<string, number>) {
  const e = def.mine!.kind === 'shaft' ? 1 : staminaEff();
  return 6000 / QUARRY.swingTicks * Math.min(1, e * ownLevelHit(def, metalLevels, true) / def.mine!.dur);
}
/** XP per ore from the gathering curve at the rock's own level. */
export const mineXp = (def: ActionDefinition, metalLevels: Record<string, number>) => targetRate('gathering', def.level) * def.mine!.share / paceOresPerHour(def, metalLevels);
/** A geode's pick given Gem Seeker (percent): every entry but the first scaled up, the first takes the difference. */
export function geodeWeights(table: [string, number][], gemFindPct = 0): [string, number][] {
  const k = 1 + gemFindPct / 100, rest = table.slice(1).map(([id, w]) => [id, w * k] as [string, number]), used = rest.reduce((a, [, w]) => a + w, 0);
  return [[table[0][0], Math.max(0, 1 - used)], ...rest];
}
export const isMine = (def: ActionDefinition | undefined): def is ActionDefinition & { mine: NonNullable<ActionDefinition['mine']> } => !!def?.mine;
export const pickStats = (it: ItemDefinition | null | undefined) => ({ dmg: it?.tool?.mineDmg ?? 0, pen: it?.tool?.minePen ?? 0, temper: it?.tool?.temperDmgPct ?? 0 });
