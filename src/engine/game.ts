/* ============================================================================
 * The tick and every player command.
 *
 * tick() advances the world by one 600 ms tick. Live play and offline catch-up
 * call the same function, so the same state and the same number of ticks always
 * give the same result. Commands (start, stop, equip, sell, buy, upgrade) are
 * atomic: they either do everything or change nothing.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { Id, RecipeDef, ResourceDef } from '../content/schema';
import { addItem, addXp, count, level, mulberry, rand, removeItem, type PlayerState, type Sink } from './core';
import { bareHands, equippedTool, gatherAction, gatherBlocker, actionInterval } from './gathering';
import { plain, toolStats, xpMultiplier } from './modifiers';

// ---------------------------------------------------------------- the tick
export function tick(c: Registry, s: PlayerState, ev: Sink) {
  s.tick++; s.stats.ticks++;
  // timed buffs
  if (s.buffs.length) { for (const b of s.buffs) b.ticks--; s.buffs = s.buffs.filter(b => b.ticks > 0); }
  const a = s.activity;
  if (!a) return;
  if (a.kind === 'gather') gatherTick(c, s, ev, a);
  else craftTick(c, s, ev, a);
  if (s.activity) tokenTick(c, s, ev);
}

/** The stats a gathering action uses right now. */
export function gatherStats(c: Registry, s: PlayerState, res: ResourceDef) {
  const tool = res.toolType ? equippedTool(c, s, res.toolType) : null;
  return tool ? plain(toolStats(c, s, tool, res.skill)) : bareHands(c.gatheringRules(res.skill));
}

function gatherTick(c: Registry, s: PlayerState, ev: Sink, a: Extract<PlayerState['activity'], { kind: 'gather' }>) {
  const res = c.resources[a.id];
  const why = res ? gatherBlocker(c, s, res) : 'That resource no longer exists.';
  if (why) return stop(s, ev, why);
  const g = c.gatheringRules(res.skill), stats = gatherStats(c, s, res);
  const interval = actionInterval(stats, res, g);
  a.timer += 1;
  while (a.timer >= interval) {
    a.timer -= interval;
    const r = gatherAction(stats, res, g, a.progress, () => rand(s));
    a.progress = r.progress;
    s.stats.actions++;
    if (r.crit && !ev.offline) ev.events.push({ type: 'crit' });
    const units = r.units + r.extra;
    if (!units) continue;
    for (let u = 0; u < units; u++) for (const d of res.drops) if (d.chance === undefined || d.chance >= 1 || rand(s) < d.chance) { addItem(c, s, d.item, d.qty); ev.events.push({ type: 'loot', item: d.item, qty: d.qty }); }
    const paid = r.units + (g.efficiencyPaysXp ? r.extra : 0);
    addXp(c, s, ev, res.skill, paid * res.xp * xpMultiplier(c, s, res.skill));
    a.done += units; s.stats.units += units;
  }
}

/** Why a recipe cannot be made now, or null. */
export function craftBlocker(c: Registry, s: PlayerState, r: RecipeDef): string | null {
  if (r.disabled) return 'This recipe is disabled.';
  if (!c.playable(r.skill)) return `${c.skills[r.skill].name} is not available yet.`;
  if (level(c, s, r.skill) < r.level) return `Needs ${c.skills[r.skill].name} ${r.level}.`;
  const short = r.inputs.find(i => count(s, i.item) < i.qty);
  return short ? `Out of ${c.items[short.item].name}.` : null;
}

function craftTick(c: Registry, s: PlayerState, ev: Sink, a: Extract<PlayerState['activity'], { kind: 'craft' }>) {
  const r = c.recipes[a.id];
  const why = r ? craftBlocker(c, s, r) : 'That recipe no longer exists.';
  if (why) return stop(s, ev, why);
  a.timer += 1;
  if (a.timer < r.ticks) return;
  a.timer = 0;
  // inputs are taken all together or not at all
  if (!r.inputs.every(i => count(s, i.item) >= i.qty)) return stop(s, ev, 'Out of materials.');
  for (const i of r.inputs) removeItem(s, i.item, i.qty);
  for (const o of r.outputs) { addItem(c, s, o.item, o.qty); ev.events.push({ type: 'loot', item: o.item, qty: o.qty }); }
  addXp(c, s, ev, r.skill, r.xp * xpMultiplier(c, s, r.skill));
  a.done++; s.stats.crafts++;
}

/** Runic Tokens: earned only while training, on their own random stream (so they never shift other rolls). */
function tokenTick(c: Registry, s: PlayerState, ev: Sink) {
  const t = c.rules.runicTokens;
  s.runic.ticks++;
  if (s.runic.ticks < t.rollEveryTicks) return;
  s.runic.ticks = 0;
  const [v, n] = mulberry(s.runic.rng); s.runic.rng = n;
  if (v < t.chancePerRoll) { s.runic.tokens++; s.runic.earned++; ev.events.push({ type: 'token', total: s.runic.tokens }); }
}

// ---------------------------------------------------------------- commands
export type Result = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });
const OK: Result = { ok: true };

export function startGather(c: Registry, s: PlayerState, id: Id): Result {
  const res = c.resources[id];
  if (!res) return fail('Unknown resource.');
  const why = gatherBlocker(c, s, res);
  if (why) return fail(why);
  s.activity = { kind: 'gather', id, progress: 0, timer: 0, done: 0 };
  return OK;
}
export function startCraft(c: Registry, s: PlayerState, id: Id): Result {
  const r = c.recipes[id];
  if (!r) return fail('Unknown recipe.');
  const why = craftBlocker(c, s, r);
  if (why) return fail(why);
  s.activity = { kind: 'craft', id, timer: 0, done: 0 };
  return OK;
}
export function stop(s: PlayerState, ev?: Sink, reason = 'Stopped.') {
  if (!s.activity) return;
  s.activity = null;
  ev?.events.push({ type: 'stopped', reason });
}

/** Put a tool from the vault on the toolbelt (the one it replaces goes back to the vault). */
export function equipTool(c: Registry, s: PlayerState, id: Id): Result {
  const t = c.tools[id];
  if (!t) return fail('That is not a tool.');
  if (count(s, id) < 1) return fail('It is not in your vault.');
  if (level(c, s, t.skill) < t.requiredLevel) return fail(`Needs ${c.skills[t.skill].name} ${t.requiredLevel}.`);
  removeItem(s, id, 1);
  const old = s.toolbelt[t.type];
  if (old) addItem(c, s, old, 1);
  s.toolbelt[t.type] = id;
  return OK;
}
export function unequipTool(c: Registry, s: PlayerState, type: string): Result {
  const id = s.toolbelt[type];
  if (!id) return fail('Nothing to take off.');
  s.toolbelt[type] = null;
  addItem(c, s, id, 1);
  return OK;
}

// ---------------------------------------------------------------- economy
export const sellPrice = (c: Registry, id: Id) => Math.floor(c.items[id].value * c.rules.economy.sellRate);
export const buyPrice = (c: Registry, id: Id) => Math.ceil(c.items[id].value * c.rules.economy.buyMarkup);
/** The Exchange's stock: listed, buyable, enabled and never a gathering tool. */
export const exchangeStock = (c: Registry) => c.pack.shops.exchange.stock.filter(id => c.items[id] && c.items[id].buyable && !c.items[id].disabled && !c.tools[id]);

/** Sell from the vault only: equipped tools are on the toolbelt, so they cannot be sold. */
export function sell(c: Registry, s: PlayerState, id: Id, qty: number): Result {
  const it = c.items[id];
  if (!it) return fail('Unknown item.');
  if (!it.sellable) return fail(`${it.name} cannot be sold.`);
  if (!Number.isInteger(qty) || qty <= 0) return fail('Choose how many to sell.');
  if (!removeItem(s, id, qty)) return fail(`You have only ${count(s, id)}.`);
  s.gc += sellPrice(c, id) * qty;
  return OK;
}
export function buy(c: Registry, s: PlayerState, id: Id, qty: number): Result {
  if (!exchangeStock(c).includes(id)) return fail('The Exchange does not sell that.');
  if (!Number.isInteger(qty) || qty <= 0) return fail('Choose how many to buy.');
  const cost = buyPrice(c, id) * qty;
  if (s.gc < cost) return fail('Not enough Gold Crowns.');
  s.gc -= cost;
  addItem(c, s, id, qty);
  return OK;
}

// ---------------------------------------------------------------- skill shops
export const rankOf = (s: PlayerState, id: Id) => s.shop[id] ?? 0;
export function buyUpgrade(c: Registry, s: PlayerState, id: Id): Result {
  const u = c.upgrades[id];
  if (!u) return fail('Unknown upgrade.');
  const r = rankOf(s, id);
  if (r >= u.maxRank) return fail('Already at the highest rank.');
  const cost = u.costs[r];
  if (s.runic.tokens < cost) return fail(`Needs ${cost} Runic Tokens.`);
  s.runic.tokens -= cost;
  s.shop[id] = r + 1;
  return OK;
}
