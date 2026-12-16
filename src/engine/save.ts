/* ============================================================================
 * Saves (docs/SAVES.md).
 *
 * V2 saves live under their own key and never read or write V1's. Loading is
 * defensive: the text is parsed, migrated version by version, then rebuilt
 * field by field on top of a fresh character, so unknown ids are dropped,
 * numbers are clamped and a damaged save is repaired or refused — never a
 * crash, never negative counts.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import { newPlayer, SAVE_FORMAT, SAVE_VERSION, XP_CAP, type Activity, type PlayerState } from './core';

export const STORAGE_KEY = 'runestone_save_v2';
/** V1's key. Read only to tell the player it exists; never written or removed by V2. */
export const V1_STORAGE_KEY = 'runestone_save_v1';

/** MIGRATIONS[n] turns a version-n save object into version n + 1. Empty until the format first changes. */
export const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

export class SaveError extends Error {}

export const serialize = (s: PlayerState) => JSON.stringify(s);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const int = (v: unknown, lo: number, hi: number, d: number) => Math.floor(n(v, lo, hi, d));

/** Parse and repair a save. Returns the state and notes about anything dropped or fixed. Throws SaveError if it is not a V2 save at all. */
export function deserialize(c: Registry, text: string): { state: PlayerState; notes: string[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SaveError('This is not a RuneStone save (it is not valid JSON).'); }
  if (!isObj(raw)) throw new SaveError('This is not a RuneStone save.');
  if (raw.format !== SAVE_FORMAT) throw new SaveError(raw.version === 1 && 'skills' in raw && !('format' in raw) ? 'This is a RuneStone V1 save. V2 is a fresh start; your V1 save is kept separately.' : 'This is not a RuneStone V2 save.');
  let v = int(raw.version, 0, 1e6, 0);
  if (v > SAVE_VERSION) throw new SaveError(`This save is from a newer version of the game (format ${v}).`);
  while (v < SAVE_VERSION) { const m = MIGRATIONS[v]; if (!m) throw new SaveError(`No migration from save format ${v}.`); raw = m(raw as Record<string, unknown>); v++; }
  const r = raw as Record<string, unknown>;
  const notes: string[] = [];
  const s = newPlayer(c, int(r.rng, -2147483648, 2147483647, 1), n(r.createdAt, 0, 8.64e15, Date.now()));
  s.inventory = {};                                       // the starter kit is not re-granted on load
  for (const t of Object.keys(s.toolbelt)) s.toolbelt[t] = null;
  s.name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 24) : s.name;
  s.lastSeen = n(r.lastSeen, 0, 8.64e15, s.createdAt);
  s.tick = int(r.tick, 0, Number.MAX_SAFE_INTEGER, 0);
  s.gc = int(r.gc, 0, Number.MAX_SAFE_INTEGER, 0);
  if (isObj(r.skills)) for (const k of Object.keys(s.skills)) s.skills[k] = n(r.skills[k], 0, XP_CAP, s.skills[k]);
  let dropped = 0;
  if (isObj(r.inventory)) for (const [id, q] of Object.entries(r.inventory)) {
    const qty = int(q, 0, Number.MAX_SAFE_INTEGER, 0);
    if (c.items[id] && qty > 0) s.inventory[id] = qty; else dropped++;
  }
  if (dropped) notes.push(`${dropped} unknown or empty vault entr${dropped === 1 ? 'y was' : 'ies were'} removed.`);
  if (isObj(r.toolbelt)) for (const [type, id] of Object.entries(r.toolbelt)) {
    if (typeof id !== 'string' || !(type in s.toolbelt)) continue;
    if (c.tools[id]?.type === type) s.toolbelt[type] = id;
    else notes.push(`An unknown tool was taken off the toolbelt.`);
  }
  s.activity = activity(c, r.activity);
  if (Array.isArray(r.buffs)) s.buffs = r.buffs.filter(isObj).filter(b => typeof b.id === 'string' && c.buffs[b.id as string]).map(b => ({ id: b.id as string, ticks: int(b.ticks, 1, 1e9, 1) }));
  if (isObj(r.runic)) s.runic = { tokens: int(r.runic.tokens, 0, 1e9, 0), earned: int(r.runic.earned, 0, 1e9, 0), ticks: int(r.runic.ticks, 0, 1e9, 0), rng: int(r.runic.rng, -2147483648, 2147483647, s.runic.rng) };
  if (isObj(r.shop)) for (const [id, rank] of Object.entries(r.shop)) { const u = c.upgrades[id]; if (u) s.shop[id] = int(rank, 0, u.maxRank, 0); }
  if (isObj(r.stats)) s.stats = { ticks: int(r.stats.ticks, 0, Number.MAX_SAFE_INTEGER, 0), actions: int(r.stats.actions, 0, Number.MAX_SAFE_INTEGER, 0), units: int(r.stats.units, 0, Number.MAX_SAFE_INTEGER, 0), crafts: int(r.stats.crafts, 0, Number.MAX_SAFE_INTEGER, 0) };
  if (isObj(r.settings)) s.settings = { sound: r.settings.sound !== false, art: r.settings.art !== false, tierBorders: r.settings.tierBorders !== false };
  if (Array.isArray(r.notices)) s.notices = r.notices.filter((x): x is string => typeof x === 'string').slice(0, 10);
  return { state: s, notes };
}

function activity(c: Registry, a: unknown): Activity | null {
  if (!isObj(a) || typeof a.id !== 'string') return null;
  if (a.kind === 'gather' && c.resources[a.id]) { const d = c.resources[a.id].durability; return { kind: 'gather', id: a.id, progress: n(a.progress, 0, d * (1 - 1e-9), 0), timer: n(a.timer, 0, 1e6, 0), done: int(a.done, 0, 1e12, 0) }; }
  if (a.kind === 'craft' && c.recipes[a.id]) return { kind: 'craft', id: a.id, timer: int(a.timer, 0, c.recipes[a.id].ticks, 0), done: int(a.done, 0, 1e12, 0) };
  return null;
}

/** The Quick Save Code: the save as base64 (UTF-8 safe). */
export const toCode = (s: PlayerState) => btoa(String.fromCharCode(...new TextEncoder().encode(serialize(s))));
export function fromCode(code: string): string {
  const t = code.trim();
  if (t.startsWith('{')) return t;
  try { return new TextDecoder().decode(Uint8Array.from(atob(t), ch => ch.charCodeAt(0))); } catch { throw new SaveError('That save code is damaged or incomplete.'); }
}
