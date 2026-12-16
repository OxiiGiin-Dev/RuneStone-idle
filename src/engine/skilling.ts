import type { ActionDefinition, ItemDefinition, PlayerState, SkillActivity, ToolSlot } from '../types';
import { fx } from '../data/sanctum';
import { ranchProc, ranchRare } from '../data/ranch';
import { trailRare } from '../data/trails';
import { scrimOn } from '../data/skyport';
import { trailProgress } from './trails';
import { ARTISAN_SKILLS, HAUL_MODES, PACED_SKILLS, SPEED, STAMINA } from '../data/pace';
import { ACTIONS, BUFFS, ITEMS, RELIC_POWERS, SALVAGE_ODDS } from '../data/content';
import { SKILLS } from '../data/skills';
import {
  addItem, addXp, collectMods, count, emit, lvl, Mods, rand, randInt, relicSlots, removeItem, skillUnlocked, STAMINA_MAX, toast,
  WARMTH_CAP_TICKS, xpFactor, xpGlobal, ctx,
} from './core';
import { ITEM_MAX_LEVEL, itemLevel, junkChance, owned, salvageRolls, toolPerk } from './aether';
import { averageChance, bonusTotal, effectiveChance, focusChance, FORESTRY, groveRegrow, groveWindow, groveTrees, groveUptime, rawChance } from '../data/forestry';
import { opportunityFor } from '../data/opportunities';

export const STAMINA_COST = STAMINA.cost;
export const STAMINA_REGEN = STAMINA.regen;
const VEIN_BURST = 5;
/** Pyromancy synergy: cooking beside a lit hearth. */
export const WARM_COOK_XP = 1.1, WARM_BURN_REDUCE = 0.05;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const forgemaster = (s: PlayerState, def: ActionDefinition) => (def.skill === 'forging' || def.skill === 'artificing') && scrimOn(s) === 'forgemaster';
export const toolTier = (s: PlayerState, slot?: ToolSlot) => (slot && s.toolbelt[slot] ? ITEMS[s.toolbelt[slot]!].tier : 0);
/** The selected bait, if any is left in the vault. */
export const activeBait = (s: PlayerState): ItemDefinition['bait'] | null => (s.bait && count(s, s.bait) > 0 ? ITEMS[s.bait].bait ?? null : null);

/** Progress added per tick. Gathering speeds up with levels over the requirement
 *  and with tool tier — the idle-friendly stand-in for RS success-chance rolls. */
export function actionSpeed(s: PlayerState, def: ActionDefinition, mods: Mods): number {
  const over = lvl(s, def.skill) - def.level;
  const tier = toolTier(s, def.toolSlot);
  const g = SPEED[def.mode];
  let sp = g ? clamp(g.base + over * g.perLevel + tier * g.perTier, g.base, g.max) : 1;
  if (def.mode === 'gather' || def.mode === 'excavate' || def.mode === 'forage') sp *= 1 + mods.gatherSpeedPct / 100;
  if (mods.skillSpeedPct && PACED_SKILLS.includes(def.skill)) sp *= 1 + mods.skillSpeedPct / 100;   // Artisan's Haste Tonic
  if (def.skill === 'angling') sp *= 1 + (mods.anglingSpeedPct + (activeBait(s)?.speedPct ?? 0)) / 100;
  else if (def.skill === 'forestry') sp *= 1 + mods.forestrySpeedPct / 100;
  else if (def.skill === 'quarrying') sp *= 1 + mods.quarryingSpeedPct / 100;
  else if (def.skill === 'forging') sp *= 1 + mods.forgingSpeedPct / 100;
  const hall = fx(s, 'speed', def.skill) + (forgemaster(s, def) ? 10 : 0);   // Runic Sanctum workshop serving this skill, and the Scrimshaw of the Forgemaster
  if (hall) sp *= 1 + hall / 100;
  const honed = toolPerk(s, def, 'honed'); // gizmo perk on the tool in use
  if (honed) sp *= 1 + 0.015 * honed;
  return sp;
}

/** Chance (0–1) that this recipe burns: highest at the requirement level, zero once
 *  you are `safeOver` levels past it. Steady Hands, a warm hearth and the skillcape cut it further. */
export function burnChance(s: PlayerState, def: ActionDefinition, mods: Mods = collectMods(s)): number {
  if (!def.burn || mods.noBurn > 0) return 0;
  const over = lvl(s, def.skill) - def.level;
  const base = def.burn.atReq * (1 - over / def.burn.safeOver);
  return clamp(base - mods.burnReducePct / 100 - (s.warmth.ticks > 0 ? WARM_BURN_REDUCE : 0), 0, 1);
}

/** Chance (0–1) of a second log, ore or fish. Angling adds tackle, bait and milestones. */
export function doubleChance(s: PlayerState, def: ActionDefinition, mods: Mods = collectMods(s)): number {
  if (def.mode === 'craft') return ARTISAN_SKILLS.includes(def.skill) ? clamp(mods.doubleCraftPct / 100, 0, 1) : 0;   // Grandmaster Crafter Flask
  if (def.mode !== 'gather') return 0;
  let p = mods.doubleGatherPct;
  if (def.skill === 'forestry') return clamp(Math.min(FORESTRY.extraLogCap, p + mods.extraLogPct + (def.chop?.grove ? mods.groveExtraLogPct : 0)) / 100, 0, 1);   // Ancient Bounty: grove trees only, the same single roll and cap
  if (def.skill === 'angling') p += (def.toolSlot && s.toolbelt[def.toolSlot] ? ITEMS[s.toolbelt[def.toolSlot]!].tool?.doublePct ?? 0 : 0) + mods.doubleCatchPct + (activeBait(s)?.doublePct ?? 0);
  return clamp(p / 100, 0, 1);
}
/** Grove Wisdom: extra XP (as a fraction) from ancient grove trees, added to the skill's XP sum like any other XP percentage. */
export const groveXp = (def: ActionDefinition, mods: Mods) => (def.chop?.grove ? mods.groveXpPct / 100 : 0);
/** Multiplier on bonus-drop chances: rare catches when Angling, relic finds when excavating. */
export const rareMult = (s: PlayerState, def: ActionDefinition, mods: Mods) =>
  def.skill === 'angling' ? 1 + (mods.rareCatchPct + (activeBait(s)?.rarePct ?? 0)) / 100 : def.mode === 'excavate' ? 1 + mods.relicFindPct / 100 : 1;

/** A drop's chance multiplier from the skill's own perks (Keen Eye: Runic Nests while felling). */
const ownDropMult = (def: ActionDefinition, item: string, mods: Mods) => def.skill !== 'forestry' ? 1
  : item === 'runic_nest' ? 1 + (mods.nestPct + (def.chop?.vine ? mods.vineNestPct : 0)) / 100   // Nest Seeker on every method, Canopy Forager on vines as well (added, relative to the base chance)
  : item === 'heartwood' ? 1 + mods.heartwoodPct / 100 : 1;                                       // Heartwood Instinct

// ------------------------------------------------------------ Forestry chop model (formulas in data/forestry.ts)
/** The chop-chance bonus in percent, before its cap, in two parts: `pool` (every speed-type bonus the game already has, Honed and the milestone) and
 *  `tool` (the equipped hatchet's tempering points, read from the toolbelt only, so unequipping removes it). The split cap is applied in `bonusTotal`. */
export function chopParts(s: PlayerState, def: ActionDefinition, mods: Mods) {
  const hatchet = s.toolbelt.hatchet ? ITEMS[s.toolbelt.hatchet] : null;
  return { pool: mods.gatherSpeedPct + mods.forestrySpeedPct + mods.skillSpeedPct + fx(s, 'speed', 'forestry') + 1.5 * toolPerk(s, def, 'honed'),
    tool: hatchet?.tool?.chancePct ?? 0, perm: mods.forestryChancePct };
}
/** The raw sum of the two parts (before any cap). */
export function chopBonus(s: PlayerState, def: ActionDefinition, mods: Mods): number { const { pool, tool, perm } = chopParts(s, def, mods); return pool + tool + perm; }
/** The bonus that actually applies, after the split cap (at most FORESTRY.chanceBonusCap). */
export function chopBonusApplied(s: PlayerState, def: ActionDefinition, mods: Mods): number { const { pool, tool, perm } = chopParts(s, def, mods); return bonusTotal(pool, tool, perm); }
/** Chance this attempt fells a log. `focus`: include a running Felling Focus (false for previews, which average it in). */
export function chopChance(s: PlayerState, def: ActionDefinition, mods: Mods, focus = true): number {
  const hatchet = s.toolbelt.hatchet ? ITEMS[s.toolbelt.hatchet] : null;
  if (!def.chop || !hatchet?.tool?.power) return 0;
  const { pool, tool, perm } = chopParts(s, def, mods), p = effectiveChance(rawChance(def.chop.c, def.chop.pi, hatchet.tool.power, lvl(s, 'forestry')), pool, tool, perm);
  return focus && s.surge?.kind === 'felling' ? focusChance(p) : p;
}
/** An ancient grove's saved circuit (created on first use). */
export function groveState(s: PlayerState, def: ActionDefinition) {
  return (s.gather.forestry.groves[def.id] ??= { at: 0, trees: [0, 1, 2].map(() => ({ cut: 0, regrow: 0 })) });
}
/** Index of the next standing grove tree in the circuit, starting from the one being worked, or -1 while every one regrows. */
export function groveStanding(s: PlayerState, def: ActionDefinition): number {
  const st = s.gather.forestry.groves[def.id], n = groveTrees(lvl(s, 'forestry'));
  if (!st) return 0;
  for (let k = 0; k < n; k++) { const i = (st.at + k) % n; if (st.trees[i].regrow <= 0) return i; }
  return -1;
}
/** Felled grove trees regrow every tick, whatever the player is doing (also used in bulk for offline time). */
export function forestryTick(s: PlayerState, ticks: number) {
  for (const id in s.gather.forestry.groves) for (const t of s.gather.forestry.groves[id].trees) if (t.regrow > 0) t.regrow = Math.max(0, t.regrow - ticks);
}
/** One tick of felling: the grove window, then an attempt every FORESTRY.attemptTicks ticks. */
function chopTick(s: PlayerState, a: SkillActivity, def: ActionDefinition) {
  let target = def;
  if (def.chop!.grove) {
    const st = groveState(s, def), i = groveStanding(s, def);
    if (i < 0) target = ACTIONS[def.chop!.grove.understory];
    else {
      st.at = i;
      const tree = st.trees[i];
      if (++tree.cut >= groveWindow(collectMods(s).groveWindowPct)) {   // the tree is felled: it regrows, and the woodcutter moves on round the circuit
        tree.cut = 0;
        tree.regrow = groveRegrow(collectMods(s).groveRegrowPct);
        st.at = (i + 1) % groveTrees(lvl(s, 'forestry'));
      }
    }
  }
  if (++a.progress < FORESTRY.attemptTicks) return;
  a.progress -= FORESTRY.attemptTicks;
  const mods = collectMods(s);
  if (rand(s) < chopChance(s, target, mods)) complete(s, a, target, mods, target !== def);
  rollOpportunity(s, target, collectMods(s), true);   // Felling Focus is rolled on every swing, so it comes as often on a 95% tree as on a 45% one
}
/** Start an optional opportunity (Felling Focus, Vein Surge) if none is running. `swing`: this roll is a swing's, not a finished action's. */
function rollOpportunity(s: PlayerState, def: ActionDefinition, mods: Mods, swing: boolean) {
  if (s.surge) return;
  const o = opportunityFor(def);
  if (o && !!o.perSwing === swing && rand(s) < o.chance * (1 + mods.surgeMult + (o.multKey ? mods[o.multKey] : 0))) s.surge = { kind: o.id, ticks: o.ticks, empowered: false };
}

/** Blank Runestones imbued per action: two by hand, more with a Runic Pouch. */
export const runeBatch = (s: PlayerState, mods: Mods) => 2 + (s.toolbelt.pouch ? ITEMS[s.toolbelt.pouch].tool?.batch ?? 0 : 0) + mods.runeBatch;
/** Runes drawn from each stone at this altar (RS3-style multi-rune thresholds). */
export const runeMult = (s: PlayerState, def: ActionDefinition) =>
  def.multi ? clamp(1 + Math.floor((lvl(s, def.skill) - def.level) / def.multi.every), 1, def.multi.max) : 1;
/** How many batches' worth of inputs this action will actually use. */
const batchSize = (s: PlayerState, def: ActionDefinition, mods: Mods) =>
  def.mode !== 'imbue' ? 1 : Math.max(1, Math.min(runeBatch(s, mods), ...(def.inputs ?? []).map(i => Math.floor(count(s, i.item) / i.qty))));



/** null when the action can run, otherwise the reason it cannot. */
export function blocker(s: PlayerState, def: ActionDefinition): string | null {
  if (!skillUnlocked(s, def.skill)) return `${SKILLS[def.skill].name} is locked: needs ${Object.entries(SKILLS[def.skill].unlock!).map(([k, v]) => `${SKILLS[k as keyof typeof SKILLS].name} ${v}`).join(', ')}`;
  if (lvl(s, def.skill) < def.level) return `Needs ${SKILLS[def.skill].name} ${def.level}`;
  if (def.toolSlot && !s.toolbelt[def.toolSlot]) return `Needs a ${def.toolSlot} on your toolbelt`;
  for (const i of def.inputs ?? []) if (count(s, i.item) < i.qty) return `Out of ${ITEMS[i.item].name}`;
  return null;
}

/** Workflow recipes (Apothecary: wash → infuse → mix). A batch of the last step works through the earlier ones itself:
 *  the step returned is the one to do now. */
export function stepFor(s: PlayerState, def: ActionDefinition, depth = 0): ActionDefinition {
  if (!def.chain || depth > 3) return def;
  const lacks = (mult: number) => (def.inputs ?? []).filter(i => count(s, i.item) < i.qty * mult);
  const short = lacks(1);
  if (!short.length || short.some(i => !def.chain![i.item])) return def;      // ready, or missing something no earlier step can make
  const pre = def.chain[short[0].item].map(id => ACTIONS[id]).filter(p => p && lvl(s, p.skill) >= p.level);
  const direct = pre.find(p => !blocker(s, p));
  if (direct) return direct;
  for (const p of pre) { const step = stepFor(s, p, depth + 1); if (step !== p && !blocker(s, step)) return step; }
  return def;
}
/** Why a workflow batch cannot run, naming what its earliest step is short of. */
export function chainBlocker(s: PlayerState, def: ActionDefinition, depth = 0): string | null {
  const step = stepFor(s, def), why = blocker(s, step);
  // Every input the batch is short of must be makeable, not only the first: a flask that needs a dose of another potion
  // does not wash and infuse its herb and then stall for want of that dose.
  if (def.chain && depth < 5 && lvl(s, def.skill) >= def.level) for (const i of def.inputs ?? []) {
    if (count(s, i.item) >= i.qty || !def.chain[i.item]) continue;
    const pre = def.chain[i.item].map(id => ACTIONS[id]).filter(p => p && lvl(s, p.skill) >= p.level).pop();
    const w = pre ? chainBlocker(s, pre, depth + 1) : `Out of ${ITEMS[i.item].name}`;
    if (w) return w;
  }
  if (!why || step !== def || !def.chain) return why;
  const hard = (def.inputs ?? []).find(i => count(s, i.item) < i.qty && !def.chain![i.item]);
  if (hard || lvl(s, def.skill) < def.level) return hard ? `Out of ${ITEMS[hard.item].name}` : why;
  const first = (def.inputs ?? []).find(i => count(s, i.item) < i.qty);
  const pre = first && def.chain[first.item].map(id => ACTIONS[id]).filter(p => p && lvl(s, p.skill) >= p.level).pop();
  return (pre && chainBlocker(s, pre, depth + 1)) || why;
}
/** The steps behind one output of a workflow recipe, from grimy herb to potion, as [action, times]. `bulk` takes the flask route where there is one. */
export function workflow(def: ActionDefinition, bulk = false): [ActionDefinition, number][] {
  const out: [ActionDefinition, number][] = [[def, 1]];
  for (const i of def.inputs ?? []) {
    const ids = def.chain?.[i.item];
    if (!ids) continue;
    const pre = ACTIONS[bulk ? ids[0] : ids[ids.length - 1]];
    for (const [d, n] of workflow(pre, bulk)) out.push([d, n * i.qty / pre.outputs![0].qty]);
  }
  return out;
}
/** XP per hour and finished items per hour of the whole workflow behind a recipe. */
export function chainRates(s: PlayerState, def: ActionDefinition, bulk = false) {
  const top = ratesFor(s, def);
  let hours = 1 / top.perHour, xp = top.xpHr / top.perHour;
  for (const [d, n] of workflow(def, bulk).slice(1)) { const r = ratesFor(s, d); hours += n / r.perHour; xp += n * r.xpHr / r.perHour; }
  // `perHour` counts finished items (doses, for a potion), not batches.
  return { xpHr: xp / hours, perHour: top.itemsHr / top.perHour / hours, steps: workflow(def, bulk).length };
}

export function startAction(s: PlayerState, id: string): string | null {
  const def = ACTIONS[id];
  if (!def) return 'Unknown action';
  const why = chainBlocker(s, def);
  if (why) return why;
  s.activity = { kind: 'skill', actionId: id, progress: 0, resting: false, done: 0 };
  return null;
}

function complete(s: PlayerState, a: SkillActivity, def: ActionDefinition, mods: Mods, sub = false) {
  const n = batchSize(s, def, mods);
  const charmSave = mods.charmSavePct;
  for (const i of def.inputs ?? []) {
    // Charmwise / Soulbinding cape / the Zone: sometimes the Soul Charm survives the binding.
    if (charmSave > 0 && ITEMS[i.item].category === 'charm' && rand(s) * 100 < Math.min(75, charmSave)) continue;
    // Runic Sanctum: the Observatory sometimes keeps the Blank Runestones, the Obelisk the Spirit Shards.
    const keep = i.item === 'blank_runestone' && def.mode === 'imbue' ? fx(s, 'stoneSave') : i.item === 'spirit_shard' ? fx(s, 'shardSave') : 0;
    if (keep > 0 && rand(s) * 100 < keep) continue;
    removeItem(s, i.item, i.qty * n);
  }
  s.stats.actions++;
  if (!ctx.silent) emit({ type: 'fx', kind: 'action', skill: def.skill });

  if (def.mode === 'cook' && rand(s) < burnChance(s, def, mods)) { s.stats.burnt++; return; } // burnt: ingredients lost, no XP

  if (def.mode === 'disassemble' && def.salvage) {
    const src = def.inputs![0].item;
    let rolls = def.salvage.rolls;
    const aug = s.augments[src];
    if (aug && owned(s, src) <= 0) {           // the augmented copy itself went into the Disassembler
      if (itemLevel(aug.xp) >= ITEM_MAX_LEVEL) rolls *= 3;
      delete s.augments[src];
    }
    salvageRolls(s, ITEMS[src].tier, def.salvage.profile, rolls, mods);
    addXp(s, def.skill, def.xp, xpGlobal(s, def.skill, mods));
    a.done++;
    return;
  }

  let yieldMult = 1, xpMult = 1;
  if (def.mode === 'gather') {
    if (rand(s) < doubleChance(s, def, mods)) yieldMult = 2;
    if (s.surge?.kind === 'felling' && s.surge.empowered && def.skill === 'forestry') { yieldMult *= 2; xpMult = 2 * (1 + mods.focusXpPct / 100); }
  }
  if (def.mode === 'cook' && mods.doubleCookPct > 0 && rand(s) < mods.doubleCookPct / 100) yieldMult = 2;
  if (def.mode === 'craft' && mods.doubleCraftPct > 0 && rand(s) < doubleChance(s, def, mods)) yieldMult = 2;
  if (mods.artisanXpPct && ARTISAN_SKILLS.includes(def.skill)) xpMult *= 1 + mods.artisanXpPct / 100;
  if (def.skill === 'provisioning' && s.warmth.ticks > 0) xpMult *= WARM_COOK_XP;
  if (def.mode === 'imbue') { yieldMult = n * (runeMult(s, def) + fx(s, 'runeExtra')); xpMult = n; }
  // Runic Sanctum double action: double XP, and a double haul when gathering.
  const proc = fx(s, 'proc', def.skill) + ranchProc(s, def.skill) + (forgemaster(s, def) ? 10 : 0);
  if (proc > 0 && rand(s) * 100 < proc) { xpMult *= 2; if (HAUL_MODES.includes(def.mode)) yieldMult *= 2; }
  if (def.skill === 'runecrafting') xpMult *= 1 + mods.runecraftingXpPct / 100;
  if (def.chop?.vine) xpMult *= 1 + mods.vineXpPct / 100;   // Vine Specialist
  if (def.skill === 'relicLore' && scrimOn(s) === 'whispers') xpMult *= 1.1;

  {
    // Furnace gizmo: the haul is burned up for double XP.
    const furnace = toolPerk(s, def, 'furnace');
    const burned = furnace > 0 && (def.mode === 'gather' || def.mode === 'excavate' || def.mode === 'imbue') && rand(s) < 0.015 * furnace;
    if (burned) xpMult *= 2;
    else for (const o of def.outputs ?? []) { const q = o.qty * yieldMult, whole = Math.floor(q); addItem(s, o.item, whole + (q > whole && rand(s) < q - whole ? 1 : 0)); }
    const prosper = toolPerk(s, def, 'prosper');
    if (prosper > 0 && rand(s) < 0.0008 * prosper) {
      const find = rand(s) < 0.5 ? 'sunken_casket' : 'runic_nest';
      addItem(s, find, 1);
      toast('cyan', `Prosper: you turn up a ${ITEMS[find].name}`, ITEMS[find].icon);
    }
    const rare = rareMult(s, def, mods) * ranchRare(s) * trailRare(s);
    for (const d of def.drops ?? []) {
      if (rand(s) < d.chance * rare * ownDropMult(def, d.item, mods)) {
        addItem(s, d.item, randInt(s, d.min, d.max));
        if (d.chance <= 0.05) { toast('cyan', `Found: ${ITEMS[d.item].name}`, ITEMS[d.item].icon); if (!ctx.silent) emit({ type: 'fx', kind: 'rare' }); }
      }
    }
  }
  addXp(s, def.skill, def.xp * xpMult, xpGlobal(s, def.skill, mods) + groveXp(def, mods));

  if (def.skill === 'angling' && s.bait && count(s, s.bait) > 0 && (mods.baitSavePct <= 0 || rand(s) * 100 >= mods.baitSavePct)) removeItem(s, s.bait, 1);

  if (def.warmth) {
    const added = def.warmth.ticks * (1 + mods.warmthMult);
    const had = Math.max(0, s.warmth.ticks);
    // Mixed fuel averages out, so one fine log cannot upgrade an hour of ash warmth.
    s.warmth.pct = (s.warmth.pct * had + def.warmth.pct * added) / (had + added);
    s.warmth.ticks = Math.min(WARMTH_CAP_TICKS, had + added);
  }
  if (def.unlocksRelic && !s.relics.unlocked.includes(def.unlocksRelic)) {
    s.relics.unlocked.push(def.unlocksRelic);
    const free = s.relics.slotted.findIndex((r, i) => r === null && i < relicSlots(s));
    if (free >= 0) s.relics.slotted[free] = def.unlocksRelic;
    toast('gold', `Relic Power awakened: ${RELIC_POWERS[def.unlocksRelic].name}`, 'landmark');
  }

  rollOpportunity(s, def, mods, false);
  if (def.skill === 'quarrying') s.stamina = Math.max(0, s.stamina - STAMINA_COST);
  trailProgress(s, 'skill', def.id, def.mode === 'imbue' ? n : 1);
  a.done++;
}

export function skillTick(s: PlayerState, a: SkillActivity) {
  const top = ACTIONS[a.actionId];
  const def = top ? stepFor(s, top) : top;      // a workflow batch may be on an earlier step
  const why = def ? blocker(s, def) : 'Unknown action';
  if (why) { s.activity = null; emit({ type: 'stopped', reason: (top && chainBlocker(s, top)) || why }); return; }

  if (def.skill === 'quarrying') {
    if (a.resting) {
      s.stamina = Math.min(STAMINA_MAX, s.stamina + STAMINA_REGEN);
      if (s.stamina >= STAMINA_MAX) a.resting = false;
      return;
    }
    if (s.stamina < STAMINA_COST) { a.resting = true; return; }
  }

  if (def.chop) { chopTick(s, a, def); return; }
  const mods = collectMods(s);
  a.progress += actionSpeed(s, def, mods);
  if (a.progress >= def.ticks) {
    a.progress -= def.ticks;
    complete(s, a, def, mods, def !== top);
    const next = chainBlocker(s, top);
    if (next) { s.activity = null; emit({ type: 'stopped', reason: next }); }
  }
}

// ------------------------------------------------------------ active play
/** Felling Focus → empowered (double logs and XP). Vein Surge → instant ore burst. */
export function seizeSurge(s: PlayerState): boolean {
  const sg = s.surge;
  if (!sg) return false;
  if (sg.kind === 'felling') { if (sg.empowered) return false; sg.empowered = true; return true; }
  const a = s.activity;
  if (a?.kind !== 'skill' || ACTIONS[a.actionId]?.skill !== 'quarrying') return false;
  const def = ACTIONS[a.actionId];
  for (const o of def.outputs ?? []) addItem(s, o.item, o.qty * VEIN_BURST);
  addXp(s, def.skill, def.xp * VEIN_BURST, xpGlobal(s, def.skill, collectMods(s)));
  s.stamina = STAMINA_MAX;
  a.resting = false;
  s.surge = null;
  return true;
}
export function catchBreath(s: PlayerState) {
  s.stamina = STAMINA_MAX;
  if (s.activity?.kind === 'skill') s.activity.resting = false;
}

/** Disassembler preview for the UI: junk chance and the uncommon / rare shares of what is not junk. */
export function salvagePreview(s: PlayerState, def: ActionDefinition) {
  const tier = ITEMS[def.inputs![0].item].tier, mods = collectMods(s);
  return { junk: junkChance(s, tier, mods), uncommon: SALVAGE_ODDS.uncommon[tier], rare: SALVAGE_ODDS.rare[tier] * (1 + mods.rareComponentPct / 100) };
}

// ------------------------------------------------------------ rate preview
export interface Rates {
  perHour: number; xpHr: number; gcHr: number; seconds: number; burn: number; double: number;
  /** Banked outputs per hour. */
  itemsHr: number;
}
/** Hourly preview of an action as it would run right now. */
export function ratesFor(s: PlayerState, def: ActionDefinition): Rates {
  const mods = collectMods(s);
  if (def.chop?.grove) {
    // An ancient grove: grove trees stand for a steady share of the time (data/forestry.ts groveUptime); the understory fills the rest.
    const u = groveUptime(groveTrees(lvl(s, 'forestry')), groveRegrow(mods.groveRegrowPct), groveWindow(mods.groveWindowPct));
    const g = rateOf(s, def, mods), b = rateOf(s, ACTIONS[def.chop.grove.understory], mods);
    const mix = (k: keyof Rates) => u * g[k] + (1 - u) * b[k];
    return { perHour: mix('perHour'), xpHr: mix('xpHr'), gcHr: mix('gcHr'), itemsHr: mix('itemsHr'), seconds: g.seconds, burn: 0, double: g.double };
  }
  return rateOf(s, def, mods);
}
/** Preview of one action as it would run right now (a grove is blended with its understory by ratesFor). */
function rateOf(s: PlayerState, def: ActionDefinition, mods: Mods): Rates {
  let ticksEach: number;
  if (def.chop) {
    // Felling Focus comes and goes by itself: the preview carries its average (data/forestry.ts averageChance), not its current state.
    const pAvg = averageChance(chopChance(s, def, mods, false), mods.surgeMult + mods.fellingMult);
    ticksEach = pAvg > 0 ? FORESTRY.attemptTicks / pAvg : Infinity;
  } else ticksEach = def.ticks / actionSpeed(s, def, mods);
  let perHour = 6000 / ticksEach;
  if (def.skill === 'quarrying') {
    const work = Math.floor(STAMINA_MAX / STAMINA_COST) * ticksEach;
    perHour *= work / (work + STAMINA_MAX / STAMINA_REGEN);
  }
  // Altars: assume a full batch (the preview should not shrink because the vault is low).
  const n = def.mode === 'imbue' ? runeBatch(s, mods) : 1;
  const burn = burnChance(s, def, mods);
  const double = def.mode === 'cook' ? mods.doubleCookPct / 100 : doubleChance(s, def, mods);
  const rare = rareMult(s, def, mods);
  const warmCook = def.skill === 'provisioning' && s.warmth.ticks > 0 ? WARM_COOK_XP : 1;
  const proc = (fx(s, 'proc', def.skill) + ranchProc(s, def.skill) + (forgemaster(s, def) ? 10 : 0)) / 100;
  const xpEach = def.xp * n * (def.skill === 'runecrafting' ? 1 + mods.runecraftingXpPct / 100 : 1) * (ARTISAN_SKILLS.includes(def.skill) ? 1 + mods.artisanXpPct / 100 : 1) * (def.chop?.vine ? 1 + mods.vineXpPct / 100 : 1) * (1 + proc);
  let gcEach = 0, itemsEach = 0;
  {
    for (const o of def.outputs ?? []) {
      const q = o.qty * (def.mode === 'imbue' ? n * (runeMult(s, def) + fx(s, 'runeExtra')) : (1 + double) * (1 - burn) * (HAUL_MODES.includes(def.mode) ? 1 + proc : 1));
      itemsEach += q;
      gcEach += ITEMS[o.item].value * q;
    }
    for (const d of def.drops ?? []) gcEach += ITEMS[d.item].value * d.chance * rare * ownDropMult(def, d.item, mods) * (d.min + d.max) / 2;
    if (def.salvage) { gcEach += def.salvage.rolls; itemsEach += def.salvage.rolls; } // every component and every piece of junk is worth 1 GC
  }
  for (const i of def.inputs ?? []) gcEach -= ITEMS[i.item].value * i.qty * n;
  if (def.skill === 'angling' && s.bait && activeBait(s)) gcEach -= ITEMS[s.bait].value * (1 - Math.min(100, mods.baitSavePct) / 100);
  return { perHour, xpHr: perHour * xpEach * (1 - burn) * warmCook * (xpFactor(s, def.skill, mods) + groveXp(def, mods)), gcHr: perHour * gcEach, seconds: ticksEach * 0.6, burn, double,
    itemsHr: perHour * itemsEach };
}
