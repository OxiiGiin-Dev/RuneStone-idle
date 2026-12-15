import type { ItemId, PlayerState, TrailStep } from '../types';
import { ACTION_LIST, ACTIONS, ITEM_LIST, ITEMS } from '../data/content';
import { BOSSES, CREATURES, MONSTERS } from '../data/monsters';
import { BOSS_PARTS } from '../data/pace';
import { tierOf } from '../data/sanctum';
import { casketId, clueId, FORTUNATE, FORTUNATE_CHANCE, MEGA_IDS, OUTFIT, RUNE_KEYS, SIGNET_DOUBLE, SKIP_CHANCE, TIER_INDEX, TRAIL_SHOP, TRAIL_TIERS } from '../data/trails';
import { addItem, count, ctx, lvl, rand, randInt, removeItem, skillUnlocked, toast } from './core';

/* Treasure Trails engine. Steps are rolled with the seeded RNG from the live registries; kills and finished actions feed trailProgress(). */
const pick = <T>(s: PlayerState, list: T[]): T => list[Math.floor(rand(s) * list.length)];
const owned = (s: PlayerState, id: ItemId) => count(s, id) + (Object.values(s.equipment).includes(id) ? 1 : 0) + (Object.values(s.toolbelt).includes(id) ? 1 : 0);
const GEAR = ITEM_LIST.filter(i => i.equip && ACTION_LIST.some(a => a.mode === 'craft' && a.outputs?.[0].item === i.id && !a.inputs?.some(x => BOSS_PARTS.includes(x.item))));
const WORK = ACTION_LIST.filter(a => !['disassemble', 'restore'].includes(a.mode) && a.skill !== 'aethertech' && !a.inputs?.some(x => BOSS_PARTS.includes(x.item)));

/** Roll one step for a tier. Targets are always real, and a step the character can already attempt is preferred. */
export function rollStep(s: PlayerState, tierId: string): TrailStep {
  const t = TRAIL_TIERS[TIER_INDEX[tierId]], ti = TIER_INDEX[tierId], inBand = (L: number) => L >= t.band[0] && L <= t.band[1];
  const r = rand(s);
  if (ti >= 3 && r < 0.15) return { kind: 'puzzle', id: 'lock', need: ti + 1, have: 0, seq: Array.from({ length: ti + 1 }, () => Math.floor(rand(s) * RUNE_KEYS.length)) };
  if (r < 0.5) {
    if (ti >= 3 && rand(s) < 0.25) return { kind: 'kill', id: pick(s, BOSSES).id, need: 1, have: 0 };
    const pool = CREATURES.filter(m => inBand(m.level) && m.bountyLevel <= lvl(s, 'bounty'));
    return { kind: 'kill', id: pick(s, pool.length ? pool : CREATURES.filter(m => inBand(m.level) && m.bountyLevel <= 1)).id, need: t.kills, have: 0 };
  }
  if (r < 0.85) {
    const band = WORK.filter(a => inBand(a.level) && skillUnlocked(s, a.skill)), can = band.filter(a => lvl(s, a.skill) >= a.level);
    return { kind: 'skill', id: pick(s, can.length ? can : band).id, need: t.actions, have: 0 };
  }
  return { kind: 'gear', id: pick(s, GEAR.filter(i => i.tier >= t.gear[0] && i.tier <= t.gear[1])).id, need: 1, have: 0 };
}
export function stepText(st: TrailStep): string {
  if (st.kind === 'kill') return MONSTERS[st.id].boss ? `Defeat ${MONSTERS[st.id].name}, ${MONSTERS[st.id].boss!.title}` : `Slay ${st.need} × ${MONSTERS[st.id].name} (${MONSTERS[st.id].zone})`;
  if (st.kind === 'skill') { const a = ACTIONS[st.id]; return `${a.mode === 'gather' || a.mode === 'excavate' || a.mode === 'forage' ? 'Work' : a.mode === 'imbue' ? 'Imbue stones at' : 'Make'} ${a.name} ${st.need} times`; }
  if (st.kind === 'gear') return `Present a ${ITEMS[st.id].name} (owned or worn; you keep it)`;
  return `Open the Rune Sequence Lock: ${st.seq!.map(i => RUNE_KEYS[i]).join(' → ')}`;
}
const stepDone = (st: TrailStep) => st.have >= st.need;
export const activeStep = (s: PlayerState) => (s.trails.active ? s.trails.active.steps[s.trails.active.i] : null);
export const stepReady = (s: PlayerState) => { const st = activeStep(s); return !!st && stepDone(st); };

export function openClue(s: PlayerState, tierId: string): string | null {
  if (s.trails.active) return 'Finish your current trail first';
  const t = TRAIL_TIERS[TIER_INDEX[tierId]];
  if (!t || !removeItem(s, clueId(tierId), 1)) return 'No sealed clue of that tier';
  const n = randInt(s, t.steps[0], t.steps[1]);
  s.trails.active = { tier: tierId, i: 0, rerolled: false, steps: Array.from({ length: n }, () => rollStep(s, tierId)) };
  enterStep(s);
  return null;
}
/** A new step begins: a Globetrotter may skip it outright (5% a piece). */
function enterStep(s: PlayerState) {
  const a = s.trails.active;
  if (a && a.i < a.steps.length && s.trails.outfit > 0 && rand(s) < 0.05 * s.trails.outfit) { a.steps[a.i].have = a.steps[a.i].need; if (s.trails.perks.satchel) claimStep(s); }
}
/** Move past a finished step. The last one turns into a Reward Casket. */
export function claimStep(s: PlayerState): boolean {
  const a = s.trails.active, st = activeStep(s);
  if (!a || !st || !stepDone(st)) return false;
  a.i++;
  if (ctx.offline) s.trails.steppedAway = (s.trails.steppedAway ?? 0) + 1;
  if (a.i >= a.steps.length) {
    s.trails.active = null; s.trails.done[a.tier] = (s.trails.done[a.tier] ?? 0) + 1;
    addItem(s, casketId(a.tier), 1);
    toast('gold', `Treasure Trail complete: a ${TRAIL_TIERS[TIER_INDEX[a.tier]].name} Reward Casket is yours`, 'casket');
  } else { toast('cyan', 'Trail step complete. The next one is in the Trails tab.', 'scroll'); enterStep(s); }
  return true;
}
/** Called for every kill and every finished action. With the Clue Carrier Satchel a finished step is claimed at once. */
export function trailProgress(s: PlayerState, kind: 'kill' | 'skill', id: string, n: number) {
  const st = activeStep(s);
  if (!st || st.kind !== kind || st.id !== id || stepDone(st)) return;
  st.have = Math.min(st.need, st.have + n);
  if (stepDone(st)) { if (s.trails.perks.satchel) claimStep(s); else toast('cyan', 'Trail step ready to claim', 'scroll'); }
}
export function verifyGear(s: PlayerState): string | null {
  const st = activeStep(s);
  if (!st || st.kind !== 'gear') return 'This step is not a gear check';
  if (owned(s, st.id) <= 0) return `You do not have a ${ITEMS[st.id].name}`;
  st.have = 1; claimStep(s);
  return null;
}
/** Press a rune on the lock. A wrong rune resets it. */
export function pressRune(s: PlayerState, rune: number): boolean {
  const st = activeStep(s);
  if (!st || st.kind !== 'puzzle' || stepDone(st)) return false;
  if (st.seq![st.have] !== rune) { st.have = 0; return false; }
  if (++st.have >= st.need) claimStep(s);
  return true;
}
export function skipPuzzle(s: PlayerState): string | null {
  const st = activeStep(s);
  if (!st || st.kind !== 'puzzle') return 'Nothing to skip';
  if (!removeItem(s, 'puzzle_skip_ticket', 1)) return 'No Puzzle Skip Ticket';
  st.have = st.need; claimStep(s);
  return null;
}
export function rerollStep(s: PlayerState): string | null {
  const a = s.trails.active;
  if (!a) return 'No active trail';
  if (s.trails.outfit <= 0) return 'Needs a Globetrotter piece';
  if (a.rerolled) return 'One re-roll per clue';
  a.steps[a.i] = rollStep(s, a.tier); a.rerolled = true;
  return null;
}
export interface Loot { item?: ItemId; qty: number; gc?: number; rare?: 'fortunate' | 'mega' }
/** Open a Reward Casket: 3 to 6 slots by tier, Trail Points on top, and a 10% second roll with the Archon's Signet. */
export function openCasket(s: PlayerState, tierId: string): Loot[] | null {
  const ti = TIER_INDEX[tierId], t = TRAIL_TIERS[ti];
  if (!t || !removeItem(s, casketId(tierId), 1)) return null;
  const out: Loot[] = [], rolls = count(s, 'archon_signet') > 0 && rand(s) < SIGNET_DOUBLE ? 2 : 1;
  const fish = ['cooked_trout', 'cooked_lobster', 'cooked_monkfish', 'cooked_shark', 'cooked_starlight_leviathan'][ti], charm = ['verdant_charm', 'crimson_charm', 'azure_charm', 'abyssal_charm', 'abyssal_charm'][ti];
  for (let k = 0; k < rolls; k++) for (let i = randInt(s, t.slots[0], t.slots[1]); i > 0; i--) {
    const r = rand(s);
    if (r < t.mega) out.push({ item: pick(s, MEGA_IDS), qty: 1, rare: 'mega' });
    else if (r < t.mega + FORTUNATE_CHANCE) out.push({ item: pick(s, FORTUNATE.filter(f => ti === 4 || f.tier === ti)).id, qty: 1, rare: 'fortunate' });
    else if (r < t.mega + FORTUNATE_CHANCE + SKIP_CHANCE) out.push({ item: 'puzzle_skip_ticket', qty: 1 });
    else { const c = rand(s);
      out.push(c < 0.4 ? { gc: Math.round(t.gc * (0.5 + rand(s))), qty: 1 } : c < 0.6 ? { item: fish, qty: randInt(s, 10, 30) } : c < 0.8 ? { item: 'blank_runestone', qty: randInt(s, 50, 200) * (ti + 1) } : { item: charm, qty: randInt(s, 3, 10) }); }
  }
  for (const l of out) { if (l.gc) s.gc += l.gc; else addItem(s, l.item!, l.qty); }
  s.trails.points += t.points * rolls;
  return out;
}
export function combineMaster(s: PlayerState): string | null {
  if (tierOf(s, 'observatory') < 1) return 'Needs the Arcane Observatory (Sanctum)';
  const need = ['easy', 'medium', 'hard', 'elite'].map(clueId), short = need.find(id => count(s, id) < 1);
  if (short) return `Needs a ${ITEMS[short].name}`;
  for (const id of need) removeItem(s, id, 1);
  addItem(s, clueId('master'), 1);
  return null;
}
export function downgrade(s: PlayerState, tierId: string): string | null {
  const ti = TIER_INDEX[tierId];
  if (!s.trails.perks.converter) return 'Needs the Tier Converter';
  if (!(ti > 0) || ti > 3) return 'That tier cannot be converted';
  if (!removeItem(s, clueId(tierId), 1)) return 'No sealed clue of that tier';
  addItem(s, clueId(TRAIL_TIERS[ti - 1].id), 1);
  return null;
}
export function buyTrail(s: PlayerState, id: string): string | null {
  const w = TRAIL_SHOP.find(x => x.id === id);
  if (!w) return 'Unknown ware';
  if (id === 'outfit' ? s.trails.outfit >= OUTFIT.length : !w.repeat && s.trails.perks[id]) return 'Already owned';
  if (s.trails.points < w.points) return `Needs ${w.points} Trail Points`;
  s.trails.points -= w.points;
  if (id === 'outfit') s.trails.outfit++; else if (id === 'ticket') addItem(s, 'puzzle_skip_ticket', 1); else s.trails.perks[id] = true;
  return null;
}
export function applyDye(s: PlayerState, dyeId: string): string | null {
  const w = s.equipment.weapon;
  if (!w || ITEMS[w].tier < 8) return 'Wear a tier 8 weapon to dye it';
  if (s.trails.dye[w]) return 'That weapon is already dyed';
  if (!MEGA_IDS.includes(dyeId) || !dyeId.endsWith('_dye') || !removeItem(s, dyeId, 1)) return 'No such dye in the vault';
  s.trails.dye[w] = dyeId;
  return null;
}
export const trailsDone = (s: PlayerState) => Object.values(s.trails.done).reduce((a, b) => a + b, 0);
