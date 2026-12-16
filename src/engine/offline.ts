/* ============================================================================
 * Offline progress: the same tick(), run once per 600 ms the player was away,
 * up to the configurable cap. A clock that moved backwards gives no time;
 * reloading gives only the real time since the last save.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import type { Id } from '../content/schema';
import { sink, type PlayerState } from './core';
import { tick } from './game';

export interface OfflineSummary { awayMs: number; ticks: number; capped: boolean; xp: Record<Id, number>; items: Record<Id, number>; tokens: number; stopped: string | null }

export const offlineCapTicks = (c: Registry) => Math.floor(c.rules.offline.capHours * 3600000 / c.rules.tickMs);

/** Ticks owed for the time between `lastSeen` and `now`. */
export function owedTicks(c: Registry, s: PlayerState, now: number): { ticks: number; awayMs: number; capped: boolean } {
  const awayMs = Math.max(0, now - s.lastSeen);
  const raw = Math.floor(awayMs / c.rules.tickMs), cap = offlineCapTicks(c);
  return { ticks: Math.min(raw, cap), awayMs, capped: raw > cap };
}

/** Run `ticks` ticks silently and report what changed. */
export function simulateOffline(c: Registry, s: PlayerState, ticks: number, awayMs = ticks * c.rules.tickMs, capped = false): OfflineSummary {
  const xp0 = { ...s.skills }, inv0 = { ...s.inventory }, tok0 = s.runic.tokens;
  const ev = sink(true);
  let stopped: string | null = null;
  for (let i = 0; i < ticks; i++) {
    tick(c, s, ev);
    for (const e of ev.events) if (e.type === 'stopped') stopped = e.reason;
    ev.events.length = 0;
  }
  const xp: Record<Id, number> = {}, items: Record<Id, number> = {};
  for (const k of Object.keys(s.skills)) if (s.skills[k] > (xp0[k] ?? 0)) xp[k] = s.skills[k] - (xp0[k] ?? 0);
  for (const k of new Set([...Object.keys(inv0), ...Object.keys(s.inventory)])) { const d = (s.inventory[k] ?? 0) - (inv0[k] ?? 0); if (d) items[k] = d; }
  return { awayMs, ticks, capped, xp, items, tokens: s.runic.tokens - tok0, stopped };
}
