/* ============================================================================
 * Modifiers: every bonus as data, resolved in one place.
 *
 * Order (docs/BALANCE.md):
 *   1. the tool's base stat
 *   2. enhancements on that tool            (none live yet)
 *   3. additive bonuses: buffs, familiars, perks, relics, events
 *        → capped by the key's pool (rules.modifiers.pools), if it has one
 *   4. skill-shop ranks, added after the pool so permanent investment is never wasted
 *   5. the stat's safety range (rules.toolStats min/max)
 * Every value carries its source so the UI can explain a number.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { Id, ModKey, ModifierDef, ToolDef, ToolStatKey, ToolStats } from '../content/schema';
import { TOOL_STAT_KEYS } from '../content/schema';
import type { PlayerState } from './core';

export interface Part { source: string; value: number }
export interface Resolved { value: number; parts: Part[] }
type Layer = 'additive' | 'shop';
interface Tagged extends ModifierDef { source: string; layer: Layer }

/** Every active modifier on the character, tagged with where it came from. */
export function activeModifiers(c: Registry, s: PlayerState): Tagged[] {
  const out: Tagged[] = [];
  for (const b of s.buffs) { const d = c.buffs[b.id]; if (d) for (const m of d.modifiers) out.push({ ...m, source: d.name, layer: 'additive' }); }
  for (const [id, rank] of Object.entries(s.shop)) {
    const u = c.upgrades[id]; if (!u || rank <= 0) continue;
    for (const m of u.modifiers) out.push({ ...m, value: m.value * rank, source: `${u.name} ${rank}`, layer: 'shop' });
  }
  return out;
}

/** Resolve one key for one skill, starting from `base`. */
export function resolve(c: Registry, s: PlayerState, key: ModKey, skill: Id, base: number, baseSource: string, mods = activeModifiers(c, s)): Resolved {
  const parts: Part[] = base ? [{ source: baseSource, value: base }] : [];
  const mine = mods.filter(m => m.key === key && (m.skill === undefined || m.skill === skill));
  let add = 0;
  for (const m of mine.filter(m => m.layer === 'additive')) { add += m.value; parts.push({ source: m.source, value: m.value }); }
  const pool = c.rules.modifiers.pools[key];
  if (pool !== undefined && add > pool) { parts.push({ source: 'pool limit', value: pool - add }); add = pool; }
  let shop = 0;
  for (const m of mine.filter(m => m.layer === 'shop')) { shop += m.value; parts.push({ source: m.source, value: m.value }); }
  let value = base + add + shop;
  const lim = (c.rules.toolStats as Record<string, { min: number; max: number }>)[key];
  if (lim) { const v = Math.min(lim.max, Math.max(lim.min, value)); if (v !== value) parts.push({ source: 'safety limit', value: v - value }); value = v; }
  return { value, parts };
}

/** A tool's working stats with every bonus applied. Stats the tool does not have start at 0. */
export function toolStats(c: Registry, s: PlayerState, tool: ToolDef, skill: Id = tool.skill): Record<ToolStatKey, Resolved> {
  const mods = activeModifiers(c, s);
  const name = c.items[tool.id]?.name ?? tool.id;
  const out = Object.fromEntries(TOOL_STAT_KEYS.map(k => [k, resolve(c, s, k, skill, tool.stats[k] ?? 0, name, mods)])) as Record<ToolStatKey, Resolved>;
  // Percentage Power bonuses multiply the flat total (base + flat bonuses), then the safety range applies again.
  const pct = resolve(c, s, 'powerPct', skill, 0, '', mods);
  if (pct.value) {
    const lim = c.rules.toolStats.power, before = out.power.value;
    const v = Math.min(lim.max, Math.max(lim.min, before * (1 + pct.value / 100)));
    out.power = { value: v, parts: [...out.power.parts, ...pct.parts.map(p => ({ source: `${p.source} (Power %)`, value: before * p.value / 100 }))] };
  }
  return out;
}
export const plain = (r: Record<ToolStatKey, Resolved>): ToolStats => Object.fromEntries(TOOL_STAT_KEYS.map(k => [k, r[k].value])) as unknown as ToolStats;

/** XP multiplier for a skill: 1 + every xpPct bonus / 100. */
export function xpMultiplier(c: Registry, s: PlayerState, skill: Id): number {
  return Math.max(0, 1 + resolve(c, s, 'xpPct', skill, 0, '').value / 100);
}
