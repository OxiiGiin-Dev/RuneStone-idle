import type { ActionDefinition, ItemDefinition, ItemId, PerkDefinition, PlayerState, SalvageProfile } from '../types';
import { ACTIONS, AUGMENT_XP, CHARGE_CAP, CHARGE_DRAIN, GIZMO_XP, ITEM_LEVEL_XP, ITEMS, PERKS, SALVAGE, SALVAGE_ODDS, SIPHON_XP } from '../data/content';
import { offlineSiphonShare } from '../data/pace';
import { addItem, addXp, collectMods, count, ctx, lvl, Mods, rand, removeItem, skillUnlocked, toast } from './core';

/* ============================================================================
 * Aethertech: augments, Item XP, gizmo perks, Aetheric Charge and the workshop machine.
 * An augment belongs to an item *type* and follows it between vault and worn slots;
 * it is lost only when the last copy of that item is sold, disassembled or forfeited.
 * ========================================================================== */

export const ITEM_MAX_LEVEL = 12;
export const ITEM_MAX_XP = ITEM_LEVEL_XP[ITEM_MAX_LEVEL - 1];
const SIPHON = 'aetheric_siphon', AUGMENTOR = 'aetheric_augmentor', CELL = 'charge_cell', JUNK = 'aetheric_junk';
export const MACHINE_PERIOD = 10;           // ticks per item processed
export const CONDENSE_JUNK = 8;             // junk pressed into one common part
export const ALCHEMY_RATE = 1.1;            // Auto-Alchemist pays 110% of trade value
export const MACHINE_LEVEL = { alchemy: 15, condense: 30 };

export function itemLevel(xp: number): number {
  let L = 1;
  while (L < ITEM_MAX_LEVEL && xp >= ITEM_LEVEL_XP[L]) L++;
  return L;
}
export const augmentable = (it: ItemDefinition | undefined) => !!it && it.tier >= 5 && (!!it.tool || ['weapon', 'body', 'legs'].includes(it.equip?.slot ?? ''));
export const perkKind = (it: ItemDefinition): PerkDefinition['fits'] => (it.tool ? 'tool' : it.equip?.slot === 'weapon' ? 'weapon' : 'armor');
/** Copies of an item the player holds anywhere: vault, worn, or on the toolbelt. */
export function owned(s: PlayerState, id: ItemId): number {
  let n = count(s, id);
  for (const k in s.equipment) if (k !== 'ammo' && s.equipment[k as 'weapon'] === id) n++;
  for (const k in s.toolbelt) if (s.toolbelt[k as 'hatchet'] === id) n++;
  return n;
}
/** Drop augments whose last copy is gone. Call after anything that removes items. */
export function pruneAugments(s: PlayerState) {
  for (const id in s.augments) if (owned(s, id) <= 0) delete s.augments[id];
}

// ------------------------------------------------------------ augmenting
export function augment(s: PlayerState, id: ItemId): string | null {
  if (!skillUnlocked(s, 'aethertech')) return 'Aethertech is still locked';
  if (!augmentable(ITEMS[id])) return 'Only tier 5+ weapons, cuirasses, leg armour and tools can be augmented';
  if (s.augments[id]) return 'That item is already augmented';
  if (owned(s, id) <= 0) return 'You do not have that item';
  if (!removeItem(s, AUGMENTOR, 1)) return 'Needs an Aetheric Augmentor (Workbench)';
  s.augments[id] = { xp: 0, gizmos: [null, null] };
  addXp(s, 'aethertech', AUGMENT_XP);
  return null;
}

/** Chance of each rank: every step up succeeds more often as Aethertech rises (15% at level 1, 85% at 99). */
export function rankOdds(level: number, maxRank: number): number[] {
  const p = Math.max(0.15, Math.min(0.85, 0.15 + level / 140));
  const odds: number[] = [];
  let reach = 1;
  for (let r = 1; r <= maxRank; r++) { odds.push(r === maxRank ? reach : reach * (1 - p)); reach *= p; }
  return odds;
}

/** Build a gizmo for the perk and fit it to the item's slot (0 or 1), replacing what was there. */
export function installGizmo(s: PlayerState, id: ItemId, slot: number, perkId: string): { error?: string; rank?: number } {
  const aug = s.augments[id], p = PERKS[perkId], it = ITEMS[id];
  if (!aug || !it) return { error: 'Augment the item first' };
  if (!p || p.fits !== perkKind(it)) return { error: 'That perk does not fit this item' };
  if (slot !== 0 && slot !== 1) return { error: 'An augmented item has two gizmo slots' };
  if (lvl(s, 'aethertech') < p.level) return { error: `Needs Aethertech ${p.level}` };
  if (aug.gizmos[1 - slot]?.perk === perkId) return { error: `${p.name} is already in the other slot` };
  for (const c of p.cost) if (count(s, c.item) < c.qty) return { error: `Needs ${c.qty} ${ITEMS[c.item].name}` };
  for (const c of p.cost) removeItem(s, c.item, c.qty);
  const up = Math.max(0.15, Math.min(0.85, 0.15 + lvl(s, 'aethertech') / 140));
  let rank = 1;
  while (rank < p.ranks.length && rand(s) < up) rank++;
  aug.gizmos[slot] = { perk: perkId, rank };
  s.log['perk:' + perkId] = 1;   // Collection Log
  addXp(s, 'aethertech', GIZMO_XP);
  return { rank };
}

export function siphon(s: PlayerState, id: ItemId): string | null {
  const aug = s.augments[id];
  if (!aug) return 'That item is not augmented';
  if (itemLevel(aug.xp) < ITEM_MAX_LEVEL) return 'Only an Item Level 12 item can be siphoned';
  if (!removeItem(s, SIPHON, 1)) return 'Needs an Aetheric Siphon (Workbench)';
  aug.xp = 0;
  // Away from the game, repeated siphons taper inside one 12-hour window: 100% for two, 60% for two, then 25%.
  const share = ctx.offline ? offlineSiphonShare(++s.offSiphon.n) : 1;
  addXp(s, 'aethertech', (SIPHON_XP[ITEMS[id].tier] ?? SIPHON_XP[5]) * share);
  return null;
}

// ------------------------------------------------------------ perks in play
/** The tool an action works with: its toolbelt slot, or the Runic Pouch at an altar. */
export const toolFor = (s: PlayerState, def: ActionDefinition): ItemId | null => (def.toolSlot ? s.toolbelt[def.toolSlot] : def.mode === 'imbue' ? s.toolbelt.pouch : null);

function rankOn(s: PlayerState, id: ItemId | null, perkId: string): number {
  const aug = id ? s.augments[id] : null;
  if (!aug || s.charge <= 0) return 0; // no charge, no perks
  let r = 0;
  for (const g of aug.gizmos) if (g?.perk === perkId) r += g.rank;
  return r;
}
/** Total rank of a combat perk across the worn weapon, cuirass and leg armour. */
export const combatPerk = (s: PlayerState, perkId: string) => rankOn(s, s.equipment.weapon, perkId) + rankOn(s, s.equipment.body, perkId) + rankOn(s, s.equipment.legs, perkId);
/** Rank of a skilling perk on the tool this action uses. */
export const toolPerk = (s: PlayerState, def: ActionDefinition, perkId: string) => rankOn(s, toolFor(s, def), perkId);

// ------------------------------------------------------------ charge + item XP
/** Augmented items the current activity is actually using. */
export function activeAugments(s: PlayerState): ItemId[] {
  const a = s.activity, out: ItemId[] = [];
  if (!a) return out;
  if (a.kind === 'combat') { for (const slot of ['weapon', 'body', 'legs'] as const) { const id = s.equipment[slot]; if (id && s.augments[id]) out.push(id); } }
  else { const id = ACTIONS[a.actionId] ? toolFor(s, ACTIONS[a.actionId]) : null; if (id && s.augments[id]) out.push(id); }
  return out;
}
export const drainPerTick = (ids: ItemId[], mods: Mods) => ids.reduce((t, id) => t + (CHARGE_DRAIN[ITEMS[id].tier] ?? 1), 0) * (1 - Math.min(90, mods.chargeSavePct) / 100);

export function loadCell(s: PlayerState): boolean {
  const add = ITEMS[CELL].charge!;
  if (s.charge + add > CHARGE_CAP || !removeItem(s, CELL, 1)) return false;
  s.charge += add;
  return true;
}

/** Once per tick: drain charge for augmented gear in use, grow its Item XP, and siphon at level 12 if set to. */
export function aetherTick(s: PlayerState) {
  const ids = activeAugments(s);
  if (!ids.length) return;
  const mods = collectMods(s);
  const drain = drainPerTick(ids, mods);
  if (s.charge < drain) loadCell(s);
  if (s.charge < drain) { s.charge = 0; return; } // flat pack: the gear still works as ordinary gear
  s.charge -= drain;
  if (s.charge <= 0) loadCell(s);
  const gain = 1 + mods.itemXpPct / 100;
  for (const id of ids) {
    const aug = s.augments[id];
    if (aug.xp >= ITEM_MAX_XP) { if (s.autoSiphon && count(s, SIPHON) > 0) siphon(s, id); continue; }
    aug.xp = Math.min(ITEM_MAX_XP, aug.xp + gain);
    if (aug.xp >= ITEM_MAX_XP) {
      if (s.autoSiphon && count(s, SIPHON) > 0) siphon(s, id);
      else toast('gold', `${ITEMS[id].name} reached Item Level 12. Siphon it for Aethertech XP.`, 'siphon');
    }
  }
}

// ------------------------------------------------------------ disassembly
/** Make the component rolls for one disassembly. Returns what came out, for the rate preview's sake. */
export function salvageRolls(s: PlayerState, tier: number, profile: SalvageProfile, rolls: number, mods: Mods) {
  const table = SALVAGE[profile];
  const junk = junkChance(s, tier, mods), rare = SALVAGE_ODDS.rare[tier] * (1 + mods.rareComponentPct / 100), unc = SALVAGE_ODDS.uncommon[tier];
  for (let i = 0; i < rolls; i++) {
    if (rand(s) < junk) { addItem(s, JUNK, 1); continue; }
    const r = rand(s);
    addItem(s, r < rare ? table.rare : r < rare + unc ? table.uncommon : table.common, 1);
  }
}
/** Junk chance: set by item tier, eased by Aethertech level (40% lower at 99) and Clean Cuts. */
export const junkChance = (s: PlayerState, tier: number, mods: Mods) => SALVAGE_ODDS.junk[tier] * (1 - lvl(s, 'aethertech') / 250) * (1 - mods.junkReducePct / 100);

// ------------------------------------------------------------ workshop machine
export const machineAccepts = (it: ItemDefinition | undefined) => !!it && !it.noSell && !['weapon', 'armor', 'tool', 'jewelry', 'trophy', 'device'].includes(it.category);
export function setMachine(s: PlayerState, mode: PlayerState['machine']['mode'], item: ItemId | null = s.machine.item): string | null {
  if (mode !== 'off' && lvl(s, 'aethertech') < MACHINE_LEVEL[mode]) return `Needs Aethertech ${MACHINE_LEVEL[mode]}`;
  if (mode !== 'off' && !skillUnlocked(s, 'aethertech')) return 'Aethertech is still locked';
  if (item && !machineAccepts(ITEMS[item])) return 'The Auto-Alchemist only takes stackable goods';
  s.machine = { mode, item, progress: mode === s.machine.mode ? s.machine.progress : 0 };
  return null;
}
/** Run the machine for a number of ticks. It works in the background whatever else you are doing. */
export function machineRun(s: PlayerState, ticks: number) {
  const m = s.machine;
  if (m.mode === 'off') return;
  if (m.mode === 'alchemy') {
    const have = m.item ? count(s, m.item) : 0;
    if (!have) { m.progress = 0; return; }
    m.progress += ticks * (1 + collectMods(s).machineSpeedPct / 100);
    const n = Math.min(have, Math.floor(m.progress / MACHINE_PERIOD));
    if (n <= 0) return;
    m.progress = have === n ? 0 : m.progress - n * MACHINE_PERIOD;
    removeItem(s, m.item!, n);
    s.gc += n * Math.max(1, Math.floor(ITEMS[m.item!].value * ALCHEMY_RATE));
    return;
  }
  const batches = Math.floor(count(s, JUNK) / CONDENSE_JUNK);
  if (!batches) { m.progress = 0; return; }
  m.progress += ticks * (1 + collectMods(s).machineSpeedPct / 100);
  const n = Math.min(batches, Math.floor(m.progress / MACHINE_PERIOD));
  if (n <= 0) return;
  m.progress = batches === n ? 0 : m.progress - n * MACHINE_PERIOD;
  removeItem(s, JUNK, n * CONDENSE_JUNK);
  const commons = [SALVAGE.metal.common, SALVAGE.supple.common, SALVAGE.organic.common, SALVAGE.arcane.common];
  for (let i = 0; i < n; i++) addItem(s, commons[Math.floor(rand(s) * commons.length)], 1);
}
