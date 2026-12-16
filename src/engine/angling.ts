// Angling: the cast → bite → land model, Tackle Rigging and Feeding Frenzy. Formulas live in data/angling.ts (shared with the balance calculator).
// No DOM, no clock: every roll goes through rand(s), live and offline alike.
import type { ActionDefinition, PlayerState, SkillActivity } from '../types';
import { ACTIONS, ITEMS, SPOT } from '../data/content';
import { fx } from '../data/sanctum';
import { ranchProc } from '../data/ranch';
import { bite, bycatchShare, castSpeed, catches, CAST_TICKS, FINDS, FRENZY, land, NONE, RIGS, rigTierFor, tideChance, toolStats, type AnglingMods, type RigTier, type Tool } from '../data/angling';
import { addItem, collectMods, count, lvl, rand, toast, xpFactor, type Mods } from './core';
import { toolPerk } from './aether';
import { complete } from './skilling';

/** A fishing spot's action (not a bait-only or crafting one). */
export const isCast = (def: ActionDefinition) => def.skill === 'angling' && def.mode === 'gather' && !!SPOT[def.id];
/** The selected bait, if any is left in the vault. */
export const baitOf = (s: PlayerState) => (s.bait && count(s, s.bait) > 0 ? ITEMS[s.bait].bait ?? null : null);
/** Rod or harpoon in use at this spot, as landing numbers. */
export function toolFor(s: PlayerState, def: ActionDefinition): Tool | null {
  const id = def.toolSlot ? s.toolbelt[def.toolSlot] : null;
  return id && (def.toolSlot === 'rod' || def.toolSlot === 'harpoon') ? toolStats(def.toolSlot, ITEMS[id].tool!.level) : null;
}
/** The equipped rig as it works on the tool in use: its tier is limited by the tool (an older tool uses the best tier it allows), or null when none helps. */
export function activeRig(s: PlayerState, def: ActionDefinition): { id: keyof typeof RIGS; tier: number; want: number; data: RigTier } | null {
  const it = s.toolbelt.rig ? ITEMS[s.toolbelt.rig] : null, r = it?.tool?.rig, tool = toolFor(s, def);
  if (!r || !tool) return null;
  const tier = rigTierFor(tool.level, r.tier);
  return tier < 0 ? null : { id: r.id, tier, want: r.tier, data: RIGS[r.id].tiers[tier] };
}
/** Everything the catch formulas need, from the player's state. `def` is the spot being fished. */
export function anglingMods(s: PlayerState, def: ActionDefinition, mods: Mods = collectMods(s)): AnglingMods {
  const rig = activeRig(s, def), bait = baitOf(s), rm = rig?.data.mods ?? {};
  const speedPct = mods.gatherSpeedPct + mods.anglingSpeedPct + mods.skillSpeedPct + fx(s, 'speed', 'angling') + 1.5 * toolPerk(s, def, 'honed');
  return { ...NONE, speedPct, bitePct: mods.anglingBitePct + (rm.bitePct ?? 0), baitBitePct: bait?.bitePct ?? 0, powerPct: mods.anglingPowerPct, strength: mods.lineStrength,
    steadyPct: rm.steadyPct ?? 0, trollPct: rm.trollPct ?? 0, baitPotencyPct: rm.baitPotencyPct ?? 0, extraPct: mods.doubleGatherPct + mods.doubleCatchPct, frenzyCasts: mods.frenzyCasts,
    xpMult: 1 + (fx(s, 'proc', 'angling') + ranchProc(s, 'angling')) / 100, frenzyFreqPct: 100 * (mods.surgeMult + mods.frenzyMult) };
}
/** Multiplier on a find's chance from the player's Angling perks, bait and rig. `via`: the spot being fished (its tool and rig decide). */
export function findMult(s: PlayerState, via: ActionDefinition, item: string, mods: Mods): number {
  const fm = activeRig(s, via)?.data.findMult ?? 1, bait = baitOf(s)?.rareMult ?? 1;
  if (item === 'sunken_casket') return FINDS.rareScale * bait * fm * (1 + mods.treasurePct / 100);
  if (item === 'pearl_fragment') return FINDS.pearlScale * bait * fm * (1 + mods.pearlPct / 100);
  if (item === 'deep_sea_fish_oil') return FINDS.rareScale * fm * (1 + mods.oilPct / 100);
  if (item === 'message_bottle' || item.startsWith('prize_')) return bait * fm;
  return 1;
}
/** Chance that a landed fish does not use up bait: Bait Saver, then the rig's cut (they multiply). */
export const baitUseChance = (s: PlayerState, via: ActionDefinition, mods: Mods) =>
  (1 - Math.min(100, mods.baitSavePct) / 100) * (1 - (activeRig(s, via)?.data.baitUsePct ?? 0) / 100);

/** One tick of angling: progress toward the next cast, then bite → which fish → land. A seized Feeding Frenzy makes the next casts bite at once.
 *  A Frenzy is rolled only on a free cast (none running, none waiting to be seized), so one can never begin inside another. */
export function castTick(s: PlayerState, a: SkillActivity, def: ActionDefinition) {
  const mods = collectMods(s), am = anglingMods(s, def, mods), tool = toolFor(s, def) ?? SPOT[def.id].tool, spot = SPOT[def.id];
  a.progress += castSpeed(am);
  if (a.progress < CAST_TICKS) return;
  a.progress -= CAST_TICKS;
  const free = !s.surge, L = lvl(s, 'angling');
  let bit: boolean;
  if (s.surge?.kind === 'frenzy' && s.surge.empowered) { bit = true; if (--s.surge.casts! <= 0) s.surge = null; }
  else bit = rand(s) < bite(spot, tool, am);
  if (bit) {
    const fish = spot.by && rand(s) < bycatchShare(spot, am) ? spot.by : spot, l = land(L, fish, tool, { ...am, steadyPct: 0 });
    // A Steady Rig: a fish that got away gets a second landing roll, steadyPct% of the time.
    if (rand(s) < l || (am.steadyPct > 0 && rand(s) * 100 < am.steadyPct && rand(s) < l)) {
      complete(s, a, ACTIONS[fish.id], mods, true, def);
      if (rand(s) < tideChance(fish.xp, spot.level)) { addItem(s, 'tide_pearl', 1); toast('cyan', 'A Tide Pearl in the catch.', 'gem'); }
    }
  }
  if (free) rollFrenzy(s, def, mods);
}
function rollFrenzy(s: PlayerState, def: ActionDefinition, mods: Mods) {
  if (s.surge) return;
  if (rand(s) < FRENZY.chance * (1 + mods.surgeMult + mods.frenzyMult)) s.surge = { kind: 'frenzy', ticks: FRENZY.ticks, empowered: false };
}
/** Seize a Feeding Frenzy: the next 5 casts (more with Frenzy Mastery) all get a bite. */
export function seizeFrenzy(s: PlayerState): boolean {
  const sg = s.surge;
  if (!sg || sg.kind !== 'frenzy' || sg.empowered || !fishingNow(s)) return false;
  sg.empowered = true; sg.casts = FRENZY.casts + collectMods(s).frenzyCasts;
  return true;
}
/** The running task is a fishing spot. */
export const fishingNow = (s: PlayerState) => s.activity?.kind === 'skill' && isCast(ACTIONS[s.activity.actionId]);

/** Hourly preview of a spot, unattended (Frenzies not seized): the same expected-value formulas the balance calculator uses. */
/** `active`: every Feeding Frenzy seized the moment it appears (the balance tools' active play); the in-game preview is always unattended. */
export function anglingRates(s: PlayerState, def: ActionDefinition, mods: Mods, active = false) {
  const spot = SPOT[def.id], tool = toolFor(s, def) ?? spot.tool, am = anglingMods(s, def, mods), c = catches(lvl(s, 'angling'), spot, tool, am, active), bait = baitOf(s);
  const share = xpFactor(s, 'angling', mods);
  const extra = (def.toolSlot ? 0 : 0) + (am.extraPct + (bait?.extraPct ?? 0) * (1 + am.baitPotencyPct / 100)) / 100;
  const hauls = (c.own + c.by) * (1 + extra) * am.xpMult, landed = c.own + c.by;
  let gc = 0;
  for (const [fish, n] of [[spot, c.own], [spot.by, c.by]] as const) { if (!fish || n <= 0) continue;
    const fd = ACTIONS[fish.id]; gc += n * (1 + extra) * fish.value;
    for (const d of fd.drops ?? []) gc += n * ITEMS[d.item].value * d.chance * findMult(s, def, d.item, mods) * (d.min + d.max) / 2; }
  if (bait) gc -= landed * ITEMS[s.bait!].value * baitUseChance(s, def, mods);
  return { perHour: landed, itemsHr: hauls, xpHr: (c.own * spot.xp + c.by * (spot.by?.xp ?? 0)) * am.xpMult * share, gcHr: gc, secondsPerFish: landed > 0 ? 3600 / landed : Infinity, bite: c.b, landChance: c.own_l };
}
