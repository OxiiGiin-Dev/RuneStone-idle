// Runic Tokens and skill upgrade shops: earning, spending, validation. No DOM, no clock; the only randomness is the token stream in the save.
import type { PlayerState } from '../types';
import { TOKENS, tokenChance, tokenRollTicks } from '../data/tokens';
import { costsOf, UPGRADES } from '../data/shops';
import { toast } from './core';

/** mulberry32 on the token stream: kept apart from `s.rng` so that earning tokens never shifts any other roll. */
function tokenRand(r: PlayerState['runic']): number {
  let t = (r.rng = (r.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Is this tick eligible training time? Only a task that actually ran: a running skill task or a fight. A task that stopped this tick, a Quarrying rest,
 *  a task blocked for want of materials and idle time earn nothing; neither do passive clocks (crop plots, pens, workshops, voyages, the machine, a familiar). */
export const trainingTick = (s: PlayerState) => !!s.activity && !(s.activity.kind === 'skill' && s.activity.resting);
/** Count one eligible tick. Every `tokenRollTicks` of them make one block, rolled once with `tokenChance`. The partial block is saved, so refreshing,
 *  switching skills or going offline neither loses nor repeats time. Live play and offline catch-up both call this from `tick`. */
export function tokenTick(s: PlayerState) {
  const r = s.runic;
  if (++r.ticks < tokenRollTicks()) return;
  r.ticks -= tokenRollTicks();
  if (tokenRand(r) < tokenChance(TOKENS.rollSeconds)) { r.tokens++; r.earned++; toast('gold', 'You earned a Runic Token.', 'gem'); }
}

export const rankOf = (s: PlayerState, id: string) => Math.max(0, Math.min(UPGRADES[id]?.max ?? 0, Math.floor(s.shop[id] ?? 0)));
/** Cost of the next rank, or null at the maximum. */
export const nextCost = (s: PlayerState, id: string): number | null => { const u = UPGRADES[id]; if (!u) return null; const r = rankOf(s, id); return r >= u.max ? null : costsOf(u)[r]; };
/** Buy the next rank of an upgrade. Checked first, changed only if everything holds: either the token is spent and the rank rises, or nothing happens. Returns an error text or null. */
export function buyUpgrade(s: PlayerState, id: string): string | null {
  const u = UPGRADES[id];
  if (!u) return 'No such upgrade';
  const cost = nextCost(s, id);
  if (cost === null) return `${u.name} is already at its maximum rank`;
  if (!Number.isFinite(s.runic.tokens) || s.runic.tokens < cost) return `Needs ${cost} Runic Token${cost > 1 ? 's' : ''} (you have ${Math.max(0, Math.floor(s.runic.tokens))})`;
  s.runic.tokens -= cost;
  s.shop[id] = rankOf(s, id) + 1;
  return null;
}
/** Total ranks bought in one skill's shop. */
export const ranksIn = (s: PlayerState, skill: string) => Object.values(UPGRADES).filter(u => u.skill === skill).reduce((t, u) => t + rankOf(s, u.id), 0);
