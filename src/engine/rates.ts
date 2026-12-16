/* ============================================================================
 * Rate previews: XP/hour, units/hour, materials/hour, hours 1→99.
 *
 * Gathering rates are measured by running the engine's own `gatherAction`
 * many times on a fixed seed, so a preview can never disagree with play.
 * The game UI, the developer editor's balance panel and tools/balance all use
 * these functions.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { GatheringRules, Id, RecipeDef, ResourceDef, ToolDef, ToolStats } from '../content/schema';
import { mulberry, xpTable } from './core';
import { actionInterval, bareHands, gatherAction } from './gathering';

export interface GatherRates { actionsPerHour: number; actionsPerUnit: number; unitsPerHour: number; xpPerHour: number; secondsPerUnit: number; critShare: number }
const cache = new Map<string, GatherRates>();
export const clearRateCache = () => cache.clear();

/** Measured rates for a tool's working stats on a resource. `xpMult` multiplies XP (bonuses). */
export function gatherRates(c: Registry, stats: ToolStats, res: ResourceDef, xpMult = 1, actions = 20000): GatherRates {
  const g = c.gatheringRules(res.skill);
  const key = JSON.stringify([stats, res, g, xpMult, actions, c.rules.tickMs]);
  const hit = cache.get(key);
  if (hit) return hit;
  let seed = 0x1234567, p = 0, units = 0, paid = 0, crits = 0;
  const roll = () => { const [v, n] = mulberry(seed); seed = n; return v; };
  for (let i = 0; i < actions; i++) {
    const r = gatherAction(stats, res, g, p, roll);
    p = r.progress; units += r.units + r.extra; paid += r.units + (g.efficiencyPaysXp ? r.extra : 0); if (r.crit) crits++;
  }
  const ticksPerAction = actionInterval(stats, res, g);
  const actionsPerHour = 3600000 / (c.rules.tickMs * ticksPerAction);
  const unitsPerAction = units / actions;
  const out: GatherRates = {
    actionsPerHour, actionsPerUnit: unitsPerAction ? 1 / unitsPerAction : Infinity,
    unitsPerHour: actionsPerHour * unitsPerAction, xpPerHour: actionsPerHour * (paid / actions) * res.xp * xpMult,
    secondsPerUnit: unitsPerAction ? (ticksPerAction * c.rules.tickMs / 1000) / unitsPerAction : Infinity, critShare: crits / actions,
  };
  if (cache.size > 5000) cache.clear();
  cache.set(key, out);
  return out;
}

export interface CraftRates { craftsPerHour: number; xpPerHour: number; inputsPerHour: { item: Id; qty: number }[]; outputsPerHour: { item: Id; qty: number }[] }
export function craftRates(c: Registry, r: RecipeDef, xpMult = 1): CraftRates {
  const per = 3600000 / (c.rules.tickMs * r.ticks);
  return { craftsPerHour: per, xpPerHour: per * r.xp * xpMult, inputsPerHour: r.inputs.map(i => ({ item: i.item, qty: i.qty * per })), outputsPerHour: r.outputs.map(o => ({ item: o.item, qty: o.qty * per })) };
}

/** The best tool of a type usable at a level (highest tier, then highest Power), by base stats. */
export function bestToolAt(c: Registry, type: string, lvl: number): ToolDef | null {
  return Object.values(c.tools).filter(t => t.type === type && t.requiredLevel <= lvl && !c.items[t.id]?.disabled)
    .sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0) || (b.stats.power ?? 0) - (a.stats.power ?? 0))[0] ?? null;
}
export const statsOf = (t: ToolDef): ToolStats => ({ power: t.stats.power ?? 0, speed: t.stats.speed ?? 0, critChance: t.stats.critChance ?? 0, penetration: t.stats.penetration ?? 0, efficiency: t.stats.efficiency ?? 0, handling: t.stats.handling ?? 0 });

export interface Climb { hours: number; byLevel: { level: number; resource: Id | null; tool: Id | null; xpPerHour: number }[]; stuckAt: number | null }
export interface ClimbOptions {
  goal?: number;
  /** The tool used at a level (default: the best of the type the level allows, by base stats). */
  toolAt?: (level: number, type: string) => ToolDef | null;
  /** Working stats of a tool (default: its base stats). Pass toolStats(...) to include bonuses. */
  statsFor?: (tool: ToolDef) => ToolStats;
  /** XP multiplier (default 1). */
  xpMult?: number;
  /** Actions simulated per rate (default 4000). */
  actions?: number;
}
/** Hours from level 1 to `goal` in a gathering skill: at every level the resource that gives the most XP/h with the tool used then. */
export function climbHours(c: Registry, skill: Id, opt: ClimbOptions | number = {}, legacyMult = 1): Climb {
  const o: ClimbOptions = typeof opt === 'number' ? { goal: opt, xpMult: legacyMult } : opt;
  const goal = o.goal ?? c.rules.xp.maxLevel, xpMult = o.xpMult ?? 1, n = o.actions ?? 4000;
  const toolAt = o.toolAt ?? ((L: number, type: string) => bestToolAt(c, type, L)), statsFor = o.statsFor ?? statsOf;
  const t = xpTable(c.rules.xp.maxVirtualLevel);
  const res = Object.values(c.resources).filter(r => r.skill === skill && !r.disabled);
  const g: GatheringRules = c.gatheringRules(skill);
  let hours = 0, stuckAt: number | null = null;
  const byLevel: Climb['byLevel'] = [];
  for (let L = 1; L < goal; L++) {
    let best = { xp: 0, res: null as Id | null, tool: null as Id | null };
    for (const r of res) {
      if (r.level > L) continue;
      const tool = r.toolType ? toolAt(L, r.toolType) : null;
      if (r.toolType && !tool) continue;
      const xp = gatherRates(c, tool ? statsFor(tool) : bareHands(g), r, xpMult, n).xpPerHour;
      if (xp > best.xp) best = { xp, res: r.id, tool: tool?.id ?? null };
    }
    byLevel.push({ level: L, resource: best.res, tool: best.tool, xpPerHour: best.xp });
    if (!best.xp) { stuckAt = L; hours = Infinity; break; }
    hours += (t[L + 1] - t[L]) / best.xp;
  }
  return { hours, byLevel, stuckAt };
}
/** Hours between two levels of a finished climb. */
export const climbSpan = (c: Registry, cl: Climb, from: number, to: number) => {
  const t = xpTable(c.rules.xp.maxVirtualLevel);
  return cl.byLevel.filter(b => b.level >= from && b.level < to).reduce((h, b) => h + (t[b.level + 1] - t[b.level]) / b.xpPerHour, 0);
};
