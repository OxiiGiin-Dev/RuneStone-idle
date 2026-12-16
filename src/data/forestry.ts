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
  /** Cap on the total chance bonus (percent; split 56 pool + 4 tempering, see `bonusTotal`) and on the extra-log chance (percent). */
  chanceBonusCap: 60,
  extraLogCap: 50,
  /** Felling Focus: chance per swing (every attempt, hit or miss) to start while none runs, length in ticks, chance multiplier while it runs.
   *  Seizing it doubles logs and XP for the rest of the window. 1/35 is not a guess: it is the value that makes a window cover exactly one
   *  sixth of all swings, which is a 20.0% gain for a player who seizes every one (tools/balance/forestry.ts solves it and checks this number). */
  focus: { chance: 1 / 35, ticks: 30, mult: 1.25 },
  /** Ancient groves: ticks a grove tree can be cut, ticks it takes to regrow, XP share of the curve, Heartwood per grove log,
   *  and the circuit size by Forestry level ([level, trees] — the last row that applies wins). */
  grove: { window: 500, regrow: 1000, share: 1.15, heartwoodChance: 1 / 200, circuit: [[1, 1], [60, 2], [80, 3]] as [number, number][] },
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
/** The split cap on the chop-chance bonus (percent). Everything except a tempered hatchet (gathering, Forestry and skilling speed, the Timber Lodge,
 *  Honed, Sure Grip) is the pool and is capped at `chanceBonusCap − temper.chancePct` (56); a tempered hatchet adds its own points on top, at most
 *  `temper.chancePct` (4), so the two never pass `chanceBonusCap` (60) and tempering is worth its 4 points even with a full pool.
 *  Permanent points (`forestryChancePct`: Keen Edge, at most 4.5, and Swift Felling, at most 3, in the Forester's Lodge) are added after both,
 *  outside every cap, so a bought rank always counts. The largest total is 56 + 4 + 7.5 = 67.5.
 *  The runtime, the UI and tools/balance/forestry.ts all go through this one function. */
export const poolCap = () => FORESTRY.chanceBonusCap - FORESTRY.temper.chancePct;
export const bonusTotal = (poolPct: number, toolPct = 0, permPct = 0) => Math.min(poolCap(), Math.max(0, poolPct)) + Math.min(FORESTRY.temper.chancePct, Math.max(0, toolPct)) + Math.max(0, permPct);
/** Chance per attempt with the pool bonus, the equipped hatchet's tempering points and the permanent Lodge points (percent), through the split cap. */
export const effectiveChance = (q: number, poolPct: number, toolPct = 0, permPct = 0) => Math.min(FORESTRY.maxChance, q * (1 + bonusTotal(poolPct, toolPct, permPct) / 100));
/** Chance while a Felling Focus runs. */
export const focusChance = (p: number) => Math.min(FORESTRY.maxChance, p * FORESTRY.focus.mult);
/** Swings that land inside one Felling Focus window: the first is one attempt after the roll that started it. */
export const focusSwings = () => Math.floor((FORESTRY.focus.ticks - 1) / FORESTRY.attemptTicks);
/** Share of swings made while a Felling Focus runs, for surge multiplier m (relic and cape). The roll happens on every swing while no
 *  Focus runs, so the share does not depend on the chop chance: a cycle is the window's swings plus 1/(s(1+m)) swings waiting for the next roll to hit.
 *  (The first argument is kept for callers; a chance of zero means no swings at all.) */
export function focusShare(p: number, m: number) {
  if (p <= 0) return 0;
  const w = focusSwings();
  return w / (w + 1 / (FORESTRY.focus.chance * (1 + m)));
}
/** Average chance over time with Focus left to run by itself. */
export const averageChance = (p: number, m: number) => { const f = focusShare(p, m); return (1 - f) * p + f * focusChance(p); };
/** Grove trees in the circuit at this Forestry level. */
export const groveTrees = (level: number) => FORESTRY.grove.circuit.filter(([l]) => level >= l).pop()![1];
/** Ticks a felled grove tree takes to regrow, after the Grove Keeper reduction (percent). */
export const groveRegrow = (reducePct: number) => Math.round(FORESTRY.grove.regrow * (1 - Math.max(0, Math.min(90, reducePct)) / 100));
/** Steady-state share of time a grove tree is standing to be cut. */
/** Ticks one grove tree is cut before it falls, with Ancient Endurance (percent, relative). */
export const groveWindow = (extraPct: number) => Math.round(FORESTRY.grove.window * (1 + Math.max(0, Math.min(100, extraPct)) / 100));
export const groveUptime = (trees: number, regrow: number, window: number = FORESTRY.grove.window) => Math.min(1, trees * window / (window + regrow));
