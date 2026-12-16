/* ============================================================================
 * Forestry balance: every tunable number and the pure chop formulas.
 * The engine (skilling.ts), the pacing pass (content.ts) and the balance
 * calculator (tools/balance/forestry.ts) all import this file, so the game and
 * the calculator cannot drift apart. See docs/FORESTRY.md for the derivation.
 * ========================================================================== */

export const FORESTRY = {
  /** Ticks between chop attempts (2.4 s), as in RS3. */
  attemptTicks: 4,
  /** No chop chance, with every bonus, ever exceeds this. */
  maxChance: 0.95,
  /** Level factor at 99 ÷ level factor at 1 (RS3's default chop ratio). */
  levelRatio: 3.125,
  /** Smooth ceiling: level and hatchet can lift a tree toward (1 + K)× its requirement-level chance, never past it. */
  ceilingK: 0.3,
  /** Caps on the summed chance bonus (percent) and on the extra-log chance (percent). */
  chanceBonusCap: 60,
  extraLogCap: 50,
  /** Felling Focus: chance per log to start, length in ticks, chance multiplier while it runs. Seizing it doubles logs and XP for the rest of the window. */
  focus: { chance: 0.05, ticks: 30, mult: 1.25 },
  /** Ancient groves: ticks a grove tree can be cut, ticks it takes to regrow, XP share of the curve, Heartwood per grove log,
   *  and the circuit size by Forestry level ([level, trees] — the last row that applies wins). */
  grove: { window: 500, regrow: 1000, share: 1.15, heartwoodChance: 1 / 100, circuit: [[1, 1], [60, 2], [80, 3]] as [number, number][] },
  /** Vines: XP share of the curve, and how much more often they shake loose nests and resin than a tree. */
  vine: { share: 1.15, nestMult: 3, resinMult: 2 },
  /** Hatchet tempering at Forging: chop-chance bonus, Heartwood cost by metal, bars of the hatchet's metal, Forging levels above the hatchet's recipe. */
  temper: { chancePct: 4, bars: 2, forgingOffset: 4, costs: { cobalt: 10, runesteel: 20, drakeforged: 30, aetherium: 40, sunforged: 50, aetherite: 60 } as Record<string, number> },
  /** Base Runic Nest chance per log. */
  nestChance: 1 / 150,
} as const;

/** Hatchet power: ten points a Forestry level, Bronze (level 1) = 100. */
export const hatchetPower = (level: number) => 10 * (level + 9);
/** Tool factor: every 100 power above Bronze adds half the tree's base chance (RS3's rule). */
export const toolFactor = (power: number) => 1 + (power - 100) / 200;
/** Level factor: 1 at level 1, `levelRatio` at 99; levels past 99 add nothing. */
export const levelFactor = (level: number) => 1 + (FORESTRY.levelRatio - 1) * (Math.min(level, 99) - 1) / 98;
/** The smooth ceiling g(r): unchanged up to the requirement-level chance, then each step worth less, approaching 1 + K. */
export function softCeiling(r: number) {
  const K = FORESTRY.ceilingK;
  return r <= 1 ? r : 1 + K * (1 - Math.exp(-(r - 1) / K));
}
/** A tree's base constant, so that at its requirement with the reference hatchet it gives chance `pi`. */
export const treeConstant = (pi: number, refPower: number, reqLevel: number) => pi / (toolFactor(refPower) * levelFactor(reqLevel));
/** Chance per attempt before bonuses: q = π · g(c · T · λ / π). */
export const rawChance = (c: number, pi: number, power: number, level: number) => pi * softCeiling(c * toolFactor(power) * levelFactor(level) / pi);
/** Chance per attempt with the summed bonus B (percent, capped). */
export const effectiveChance = (q: number, bonusPct: number) => Math.min(FORESTRY.maxChance, q * (1 + Math.max(0, Math.min(FORESTRY.chanceBonusCap, bonusPct)) / 100));
/** Chance while a Felling Focus runs. */
export const focusChance = (p: number) => Math.min(FORESTRY.maxChance, p * FORESTRY.focus.mult);
/** Share of time a Felling Focus is running, for chance p and surge multiplier m (relic and cape). */
export function focusShare(p: number, m: number) {
  if (p <= 0) return 0;
  const f = FORESTRY.focus, between = FORESTRY.attemptTicks / (p * f.chance * (1 + m));
  return f.ticks / (f.ticks + between);
}
/** Average chance over time with Focus left to run by itself. */
export const averageChance = (p: number, m: number) => { const f = focusShare(p, m); return (1 - f) * p + f * focusChance(p); };
/** Grove trees in the circuit at this Forestry level. */
export const groveTrees = (level: number) => FORESTRY.grove.circuit.filter(([l]) => level >= l).pop()![1];
/** Ticks a felled grove tree takes to regrow, after the Grove Keeper reduction (percent). */
export const groveRegrow = (reducePct: number) => Math.round(FORESTRY.grove.regrow * (1 - Math.max(0, Math.min(90, reducePct)) / 100));
/** Steady-state share of time a grove tree is standing to be cut. */
export const groveUptime = (trees: number, regrow: number) => Math.min(1, trees * FORESTRY.grove.window / (FORESTRY.grove.window + regrow));
