import type { ItemStack, PlayerState, SkillId } from '../types';
import { ACTION_LIST, ITEMS } from '../data/content';
import { BUILD_XP, buildGc, BUILDING, BUILDINGS, fx, tierOf, TIERS, WORKERS } from '../data/sanctum';
import type { Building, Gate } from '../data/sanctum';
import { SKILLS } from '../data/skills';
import { ranchPeriod, sizeRanch } from './ranch';
import { sizeFleet, skyRun } from './skyport';
import { addItem, addXp, combatLevel, count, lvl, removeItem, toast, totalLevel } from './core';

/* Runic Sanctum: upgrades, hourly production and the garrison. Bonuses are read where they apply through fx() and sanctumMods(). */
export const PERIOD = 600;                 // production is settled every six minutes (a tenth of an hour)
export const RESTED_CAP = 12000;           // two hours of Rested XP
export const gateLabel = (g: Gate) => (g === 'total' ? 'Total level' : g === 'combat' ? 'Combat level' : SKILLS[g].name);
export const gateHave = (s: PlayerState, g: Gate) => (g === 'total' ? totalLevel(s) : g === 'combat' ? combatLevel(s) : lvl(s, g));

export interface Plan { tier: number; maxed: boolean; capped: boolean; gates: { gate: Gate; have: number; need: number }[]; mats: (ItemStack & { have: number })[]; gc: number; ok: boolean }
/** What the next tier of a workshop asks for, and whether it can be built right now. */
export function plan(s: PlayerState, b: Building): Plan {
  const tier = tierOf(s, b.id), maxed = tier >= TIERS, t = Math.min(tier, TIERS - 1);
  const capped = !maxed && b.id !== 'hall' && tier >= tierOf(s, 'hall');
  const gates = b.gates.filter(g => g[1][t] > 0).map(g => ({ gate: g[0], have: gateHave(s, g[0]), need: g[1][t] }));
  const mats = b.mats(t).map(m => ({ ...m, have: count(s, m.item) })), gc = buildGc(t);
  return { tier, maxed, capped, gates, mats, gc, ok: !maxed && !capped && s.gc >= gc && gates.every(g => g.have >= g.need) && mats.every(m => m.have >= m.qty) };
}
export const anyAffordable = (s: PlayerState) => BUILDINGS.some(b => plan(s, b).ok);
export function upgrade(s: PlayerState, id: string): string | null {
  const b = BUILDING[id];
  if (!b) return 'Unknown workshop';
  const p = plan(s, b);
  if (p.maxed) return `${b.name} is fully built`;
  if (p.capped) return 'Raise the Command Hall first';
  const short = p.gates.find(g => g.have < g.need);
  if (short) return `Needs ${gateLabel(short.gate)} ${short.need}`;
  const missing = p.mats.find(m => m.have < m.qty);
  if (missing) return `Needs ${missing.qty} ${ITEMS[missing.item].name}`;
  if (s.gc < p.gc) return `Needs ${p.gc.toLocaleString()} Gold Crowns`;
  for (const m of p.mats) removeItem(s, m.item, m.qty);
  s.gc -= p.gc;
  s.sanctum.tiers[id] = p.tier + 1;
  sizeRanch(s);
  sizeFleet(s);
  for (const g of p.gates) if (g.gate !== 'total' && g.gate !== 'combat') addXp(s, g.gate as SkillId, BUILD_XP[p.tier], 1);   // the build's own XP, unbuffed
  toast('gold', `${b.name} raised to tier ${p.tier + 1}`, b.icon);
  if (!s.sanctum.architect && BUILDINGS.every(x => tierOf(s, x.id) >= TIERS)) { s.sanctum.architect = true; toast('gold', 'Every workshop stands at tier 5. You are the Grand Architect.', 'landmark'); }
  return null;
}

const SMELTS = ACTION_LIST.filter(a => a.skill === 'forging' && a.group === 'Smelt').sort((a, b) => b.level - a.level);
const COOKS = ACTION_LIST.filter(a => a.mode === 'cook').sort((a, b) => b.level - a.level);
/** Turn inputs into outputs for up to `n` runs of the best recipe the vault can feed. No XP: nobody is at the bench. */
function batch(s: PlayerState, recipes: typeof SMELTS, n: number) {
  for (const a of recipes) {
    if (n <= 0) return;
    const can = Math.min(n, ...a.inputs!.map(i => Math.floor(count(s, i.item) / i.qty)));
    if (can <= 0) continue;
    for (const i of a.inputs!) removeItem(s, i.item, i.qty * can);
    for (const o of a.outputs!) addItem(s, o.item, o.qty * can);
    n -= can;
  }
}
export const workerOn = (s: PlayerState, id: string) => s.sanctum.workers[id] === true;
/** Advance the Sanctum's clock: Rested time, hourly deliveries, auto-smelting and paid workers. Runs live, offline and while idle. */
export function sanctumRun(s: PlayerState, ticks: number) {
  skyRun(s, ticks);
  const z = s.sanctum;
  z.clock += ticks;
  const periods = Math.floor(z.clock / PERIOD);
  if (periods <= 0) return;
  z.clock -= periods * PERIOD;
  for (let i = 0; i < periods; i++) ranchPeriod(s);
  const share = periods / 10;                                   // of an hour
  for (const b of BUILDINGS) { const t = tierOf(s, b.id); if (t > 0 && b.produce) for (const o of b.produce(t)) addItem(s, o.item, Math.round(o.qty * share)); }
  const smelt = fx(s, 'autosmelt');
  if (smelt > 0) batch(s, SMELTS, Math.round(smelt * share));
  for (const w of WORKERS) {
    if (!workerOn(s, w.id) || tierOf(s, w.needs) <= 0) continue;
    const fee = Math.round(w.upkeep * share);
    if (s.gc < fee) continue;                                    // unpaid: the specialist waits, the posting stays
    s.gc -= fee;
    for (const o of w.out) addItem(s, o.item, Math.round(o.qty * share));
    if (w.marks) s.bountyMarks += Math.round(w.marks * share * 10) / 10;
    if (w.cooks) batch(s, COOKS, Math.round(w.cooks * share));
  }
}
