/* ============================================================================
 * Engine foundations: randomness, the XP curve, player state, inventory and
 * the event sink. Nothing here names a piece of content: every id comes from
 * the Registry.
 *
 * Determinism: all randomness is a mulberry32 stream stored in the save, so
 * the same state and the same number of ticks always give the same result,
 * online or offline, and reloading a save never re-rolls anything.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { Id } from '../content/schema';

// ---------------------------------------------------------------- randomness
/** One mulberry32 step on a 32-bit seed. Returns [value in [0,1), next seed]. */
export function mulberry(seed: number): [number, number] {
  const next = (seed + 0x6D2B79F5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}
/** Roll the player's main stream. */
export function rand(s: PlayerState): number { const [v, n] = mulberry(s.rng); s.rng = n; return v; }

// ---------------------------------------------------------------- XP curve (RuneScape's)
const tables = new Map<number, number[]>();
/** XP_TABLE[L] = total XP needed for level L (index 1 = 0 XP). */
export function xpTable(maxVirtual: number): number[] {
  let t = tables.get(maxVirtual);
  if (t) return t;
  t = [0, 0];
  let pts = 0;
  for (let l = 1; l < maxVirtual; l++) { pts += Math.floor(l + 300 * Math.pow(2, l / 7)); t[l + 1] = Math.floor(pts / 4); }
  tables.set(maxVirtual, t);
  return t;
}
/** Level for an XP total, up to the virtual cap. */
export function levelForXp(c: Registry, xp: number, virtual = false): number {
  const t = xpTable(c.rules.xp.maxVirtualLevel), cap = virtual ? c.rules.xp.maxVirtualLevel : c.rules.xp.maxLevel;
  let L = 1;
  while (L < cap && xp >= t[L + 1]) L++;
  return L;
}
export const level = (c: Registry, s: PlayerState, skill: Id) => levelForXp(c, s.skills[skill] ?? 0);
export const totalLevel = (c: Registry, s: PlayerState) => c.skillList.reduce((t, k) => t + level(c, s, k.id), 0);

// ---------------------------------------------------------------- player state
export type Activity =
  | { kind: 'gather'; id: Id; /** progress into the current unit */ progress: number; /** ticks into the current action */ timer: number; done: number }
  | { kind: 'craft'; id: Id; timer: number; done: number };

export interface PlayerState {
  format: 'runestone-v2';
  /** Save format version; see engine/save.ts MIGRATIONS. */
  version: number;
  name: string;
  /** Wall-clock ms, read only when a save is loaded (offline time) and written when it is saved. */
  createdAt: number;
  lastSeen: number;
  rng: number;
  tick: number;
  gc: number;
  /** XP per skill. */
  skills: Record<Id, number>;
  /** Vault: item id → count (always a positive whole number; zero entries are removed). */
  inventory: Record<Id, number>;
  /** Equipped tool per tool type. Equipped tools are not in the inventory. */
  toolbelt: Record<string, Id | null>;
  activity: Activity | null;
  buffs: { id: Id; ticks: number }[];
  runic: { tokens: number; earned: number; ticks: number; rng: number };
  /** Skill-shop upgrade ranks. */
  shop: Record<Id, number>;
  stats: { ticks: number; actions: number; units: number; crafts: number };
  settings: { sound: boolean; art: boolean; tierBorders: boolean };
  /** One-time messages waiting to be shown (a V1 save was found, a save was repaired…). */
  notices: string[];
}

export const SAVE_FORMAT = 'runestone-v2' as const;
export const SAVE_VERSION = 1;

/** A brand-new character. Key order here is the canonical order of a save. */
export function newPlayer(c: Registry, seed: number, now: number): PlayerState {
  const s: PlayerState = {
    format: SAVE_FORMAT, version: SAVE_VERSION, name: 'Wanderer', createdAt: now, lastSeen: now,
    rng: seed | 0, tick: 0, gc: c.rules.economy.startingGc,
    skills: Object.fromEntries(c.skillList.map(k => [k.id, xpTable(c.rules.xp.maxVirtualLevel)[k.startLevel ?? 1] ?? 0])),
    inventory: {},
    toolbelt: Object.fromEntries(c.toolTypes.map(t => [t, null])),
    activity: null, buffs: [],
    runic: { tokens: 0, earned: 0, ticks: 0, rng: (seed ^ 0x5EED) | 0 },
    shop: {},
    stats: { ticks: 0, actions: 0, units: 0, crafts: 0 },
    settings: { sound: true, art: true, tierBorders: true },
    notices: [],
  };
  for (const q of c.rules.starterKit.items) addItem(c, s, q.item, q.qty);
  for (const id of c.rules.starterKit.toolbelt) s.toolbelt[c.tools[id].type] = id;
  return s;
}

// ---------------------------------------------------------------- inventory
export const count = (s: PlayerState, id: Id) => s.inventory[id] ?? 0;
/** Add whole, positive quantities only. Unknown or disabled ids are refused. */
export function addItem(c: Registry, s: PlayerState, id: Id, qty: number): boolean {
  if (!c.items[id] || c.items[id].disabled || !Number.isInteger(qty) || qty <= 0) return false;
  s.inventory[id] = (s.inventory[id] ?? 0) + qty;
  return true;
}
/** Remove exactly `qty` or nothing at all: the vault can never go negative. */
export function removeItem(s: PlayerState, id: Id, qty: number): boolean {
  if (!Number.isInteger(qty) || qty <= 0 || count(s, id) < qty) return false;
  s.inventory[id] -= qty;
  if (s.inventory[id] === 0) delete s.inventory[id];
  return true;
}
/** Owned anywhere: vault plus toolbelt. */
export const owned = (s: PlayerState, id: Id) => count(s, id) + Object.values(s.toolbelt).filter(t => t === id).length;

// ---------------------------------------------------------------- events
export type GameEvent =
  | { type: 'xp'; skill: Id; amount: number }
  | { type: 'levelup'; skill: Id; level: number }
  | { type: 'loot'; item: Id; qty: number }
  | { type: 'stopped'; reason: string }
  | { type: 'token'; total: number }
  | { type: 'crit' };
/** Where the engine reports what happened. The UI decides what to show; during offline catch-up `offline` is true. */
export interface Sink { offline: boolean; events: GameEvent[] }
export const sink = (offline = false): Sink => ({ offline, events: [] });

/** A skill's XP never goes past this (RuneScape's 200M): a safety limit, not a progression target. */
export const XP_CAP = 200_000_000;
/** Add XP (already multiplied) and report a level-up. */
export function addXp(c: Registry, s: PlayerState, ev: Sink, skill: Id, amount: number) {
  if (!(amount > 0)) return;
  const before = levelForXp(c, s.skills[skill] ?? 0, true);
  s.skills[skill] = Math.min(XP_CAP, (s.skills[skill] ?? 0) + amount);
  ev.events.push({ type: 'xp', skill, amount });
  const after = levelForXp(c, s.skills[skill], true);
  if (after > before) ev.events.push({ type: 'levelup', skill, level: after });
}
