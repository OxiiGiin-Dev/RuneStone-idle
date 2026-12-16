/* ============================================================================
 * The shared durability action (docs/GATHERING.md).
 *
 *   progress per action = Power × 100 / (100 + max(0, Hardness − Penetration))
 *                         × critMultiplier on a crit (Crit Chance %)
 *   a unit completes when progress reaches the resource's durability
 *   excess progress: lost ("none"); kept × Handling % after each unit ("handling"); kept whole ("full");
 *     or ("remainder") every whole unit the action's progress covers completes, and what is left over is kept × Handling %
 *   at most maxUnitsPerAction units per action; Efficiency % rolls once per unit for one extra
 *   an action happens every baseTicks ÷ (1 + Speed/100) ticks (Speed capped by speedCapPct)
 *
 * Every number comes from content: the tool's stats, the resource row and the
 * skill's gathering rules. The engine, the rate previews and the balance
 * calculators all call `gatherAction`, so they cannot disagree.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { GatheringRules, ResourceDef, ToolDef, ToolStats } from '../content/schema';
import { level, type PlayerState } from './core';

/** Progress one action adds, before crits. */
export const actionProgress = (stats: ToolStats, res: ResourceDef) => stats.power * 100 / (100 + Math.max(0, res.hardness - stats.penetration));
/** Ticks between actions. */
export const actionInterval = (stats: ToolStats, res: ResourceDef, g: GatheringRules) => res.baseTicks / (1 + Math.min(Math.max(0, stats.speed), g.speedCapPct) / 100);
const chance = (pct: number, g: GatheringRules) => Math.min(Math.max(0, pct), g.chanceCapPct) / 100;

export interface ActionResult { units: number; extra: number; crit: boolean; progress: number }
/** One action against a resource. `progress` is the progress already into the current unit; `roll` returns [0,1). */
export function gatherAction(stats: ToolStats, res: ResourceDef, g: GatheringRules, progress: number, roll: () => number): ActionResult {
  let gain = actionProgress(stats, res);
  const crit = roll() < chance(stats.critChance, g);
  if (crit) gain *= g.critMultiplier;
  let p = progress + gain, units = 0;
  if (g.carryover === 'remainder') {
    units = Math.min(Math.floor(p / res.durability), g.maxUnitsPerAction);
    p -= units * res.durability;
    if (units) p *= Math.min(100, Math.max(0, stats.handling)) / 100;
  }
  else while (p >= res.durability && units < g.maxUnitsPerAction) {
    units++;
    p -= res.durability;
    if (g.carryover === 'none') p = 0;
    else if (g.carryover === 'handling') p *= Math.min(100, Math.max(0, stats.handling)) / 100;
  }
  // At the per-action cap, keep less than one unit of progress so the next action cannot complete a backlog.
  if (p >= res.durability) p = res.durability * (1 - 1e-9);
  let extra = 0;
  for (let u = 0; u < units; u++) if (roll() < chance(stats.efficiency, g)) extra++;
  return { units, extra, crit, progress: p };
}

/** Why a resource cannot be gathered right now, or null. */
export function gatherBlocker(c: Registry, s: PlayerState, res: ResourceDef): string | null {
  if (res.disabled) return 'This resource is disabled.';
  if (!c.playable(res.skill)) return `${c.skills[res.skill].name} is not available yet.`;
  if (level(c, s, res.skill) < res.level) return `Needs ${c.skills[res.skill].name} ${res.level}.`;
  if (res.toolType) {
    const t = equippedTool(c, s, res.toolType);
    if (!t) return `Needs a ${toolTypeName(res.toolType)} on your toolbelt.`;
    if (level(c, s, t.skill) < t.requiredLevel) return `Your ${c.items[t.id].name} needs ${c.skills[t.skill].name} ${t.requiredLevel}.`;
  }
  return null;
}
export function equippedTool(c: Registry, s: PlayerState, type: string): ToolDef | null {
  const id = s.toolbelt[type];
  return id && c.tools[id]?.type === type ? c.tools[id] : null;
}
/** Bare-handed gathering: the rules' bareHandsPower and nothing else. */
export const bareHands = (g: GatheringRules): ToolStats => ({ power: g.bareHandsPower, speed: 0, critChance: 0, penetration: 0, efficiency: 0, handling: 0 });
export const toolTypeName = (type: string) => type.replace(/([A-Z])/g, ' $1').toLowerCase();
