import type { EquipSlot, GameEvent, ItemId, OfflineSummary, PlayerState, SkillId } from '../types';
import { ABILITIES, BAR_SLOTS } from '../data/abilities';
import { ACTIONS, BUFFS, SPOT, BUY_MARKUP, canBuy, CATALYST_REFUND, CHARGE_CAP, FAMILIARS, ITEMS, MILESTONES, PERKS, RELIC_POWERS, REWARDS } from '../data/content';
import { MONSTERS } from '../data/monsters';
import { LIVE_SKILLS, SKILL_IDS, SKILLS } from '../data/skills';
import {
  addItem, collectMods, count, ctx, grantAetherCache, grantPhase3Starter, lvl, maxHp, newPlayer, OFFLINE_CAP_TICKS, rand, randInt, relicSlots, removeItem,
  STAMINA_MAX, TICK_MS, toast, vlvl,
} from './core';
import { combatTick, drinkPotion, eatFood, endCombat } from './combat';
import { forestryTick, miningNow, skillTick } from './skilling';
import { fishingNow } from './angling';
import { CAST_TICKS } from '../data/angling';
import { geodeWeights, QUARRY } from '../data/quarrying';
import { FORESTRY, groveWindow } from '../data/forestry';
import { migrateIds } from './migrate';
import { backfillLog, checkCapes } from './codex';
import { RESTED_CAP, sanctumRun } from './sanctum';
import { grantRanchStarter, sizeRanch } from './ranch';
import { scrimTick, sizeFleet } from './skyport';
import { BLUEPRINTS, ROLE, SCRIM, TRAITS3 } from '../data/skyport';
import { SEED, SPEC } from '../data/ranch';
import { clueId, MEGA_IDS, TIER_INDEX } from '../data/trails';
import { BUILDING, fx, TIERS, WORKERS } from '../data/sanctum';
import { OFFLINE_SIPHON_WINDOW } from '../data/pace';
import { BESTIARY, LOG_KEYS } from '../data/codex';
import { tokenRollTicks } from '../data/tokens';
import { RETIRED_UPGRADES, UPGRADES } from '../data/shops';
import { tokenTick, trainingTick } from './tokens';
import { aetherTick, augmentable, ITEM_MAX_XP, loadCell, machineAccepts, machineRun, pruneAugments } from './aether';

// ============================================================ the tick
/** Advance the whole simulation by one 600 ms tick. Pure game logic: no DOM,
 *  no clocks — the same function drives live play and offline catch-up. */
export function tick(s: PlayerState) {
  tickWorld(s);
  if (trainingTick(s)) tokenTick(s);   // eligible training time earns Runic Tokens (engine/tokens.ts), live and away alike
}
function tickWorld(s: PlayerState) {
  s.tick++;
  if (s.buffs.length) s.buffs = s.buffs.filter(b => --b.ticks > 0);
  if (s.warmth.ticks > 0 && --s.warmth.ticks <= 0) s.warmth.pct = 0;
  if (s.breathCd > 0) s.breathCd--;
  if (s.surge && !(s.surge.kind === 'vein' && s.surge.empowered && miningNow(s)) && !(s.surge.kind === 'frenzy' && s.surge.empowered && fishingNow(s)) && --s.surge.ticks <= 0) s.surge = null;   // a seized Vein Surge waits for the next swing, a seized Feeding Frenzy for its casts
  forestryTick(s, 1);   // felled ancient grove trees regrow whatever the player is doing
  if (s.familiar && --s.familiar.ticks <= 0) renewFamiliar(s);
  if (s.machine.mode !== 'off') machineRun(s, 1);
  if (ctx.offline && s.offSiphon.ticks++ >= OFFLINE_SIPHON_WINDOW) s.offSiphon = { ticks: 1, n: 0 }; // only time away moves the taper window; a new one opens after 12 hours of it

  if (s.tick % 50 === 0) checkCapes(s);
  sanctumRun(s, 1);
  if (s.sanctum.rested > 0 && !ctx.offline && s.activity) s.sanctum.rested--;
  const a = s.activity;
  if (a) scrimTick(s);   // the pocket scrimshaw drains only while it is on and its kind of work is under way
  if (a) aetherTick(s); // charge drain and Item XP for augmented gear in use
  const cap = maxHp(s);
  if (s.hp > cap) s.hp = cap; // a Feast's bonus HP has worn off
  if (a?.kind === 'combat') { combatTick(s, a); return; }

  // Out of combat: recover 1% HP per tick and catch your breath.
  if (s.hp < cap) s.hp = Math.min(cap, s.hp + Math.max(1, Math.floor(cap / 100)));
  if (a?.kind === 'skill') skillTick(s, a);
  if (s.stamina < STAMINA_MAX && !(a?.kind === 'skill' && ACTIONS[a.actionId]?.mine)) s.stamina = Math.min(STAMINA_MAX, s.stamina + 2);
}

// ============================================================ familiars
export const familiarTicks = (s: PlayerState, id: string) => Math.round(FAMILIARS[id].minutes * 100 * (1 + collectMods(s).familiarDurationPct / 100));

/** Summon from a pouch. Only one familiar is out at a time; a new one replaces the old. */
export function summon(s: PlayerState, pouchId: ItemId): string | null {
  const fam = FAMILIARS[ITEMS[pouchId]?.summons ?? ''];
  if (!fam) return 'That is not a Familiar Pouch';
  if (lvl(s, 'soulbinding') < fam.level) return `Needs Soulbinding ${fam.level}`;
  if (!removeItem(s, pouchId, 1)) return `No ${fam.name} Pouch in the vault`;
  s.familiar = { id: fam.id, ticks: 0 };
  s.familiar.ticks = familiarTicks(s, fam.id);
  return null;
}
export function dismiss(s: PlayerState) { s.familiar = null; s.hp = Math.min(s.hp, maxHp(s)); }

/** Time is up: open another pouch if auto-renew is on and something is running, otherwise the familiar fades. */
function renewFamiliar(s: PlayerState) {
  const fam = FAMILIARS[s.familiar!.id];
  if (fam && s.familiarAuto && s.activity && removeItem(s, fam.pouch, 1)) { s.familiar!.ticks = familiarTicks(s, fam.id); return; }
  s.familiar = null;
  if (fam) toast('warnc', `Your ${fam.name} fades away.`, fam.icon);
}

export function activityLabel(s: PlayerState): string {
  const a = s.activity;
  if (!a) return 'Idle';
  if (a.kind === 'combat') return `Fighting ${MONSTERS[a.monsterId]?.name ?? '?'}`;
  const def = ACTIONS[a.actionId];
  if (!def) return 'Idle';
  if (def.mode === 'disassemble') return `Disassembling ${def.name}`;
  const verb: Record<string, string> = { farming: 'Tending', forestry: 'Felling', quarrying: 'Quarrying', pyromancy: 'Burning', forging: 'Forging', artificing: 'Crafting', angling: 'Angling for', provisioning: 'Cooking', runecrafting: 'Imbuing at the', soulbinding: 'Binding', aethertech: 'Assembling', apothecary: def.mode === 'forage' ? 'Foraging' : 'Brewing', relicLore: def.mode === 'restore' ? 'Restoring' : 'Excavating' };
  return `${verb[def.skill] ?? 'Working'} ${def.name.replace(/^(Burn|Cooked) /, '')}`;
}

export function stopActivity(s: PlayerState) {
  if (s.activity?.kind === 'combat') endCombat(s); else s.activity = null;
}

// ============================================================ offline progress
/** Batch-simulate time away with the real tick function (capped at 12 hours).
 *  Combat runs with auto-eat, potions, Teleport Stones and death exactly as live. */
/** Offline progress cap: 12 hours, up to 24 with the Command Hall. */
export const offlineCapTicks = (s: PlayerState) => Math.round(OFFLINE_CAP_TICKS * Math.max(12, fx(s, 'offlineHours')) / 12);
export function simulateOffline(s: PlayerState, awayMs: number): OfflineSummary {
  const wanted = Math.floor(awayMs / TICK_MS);
  const ticks = Math.min(wanted, offlineCapTicks(s));
  const before = { xp: {} as Record<string, number>, lv: {} as Record<string, number>, vault: { ...s.vault }, gc: s.gc,
    kills: Object.values(s.stats.kills).reduce((a, b) => a + b, 0) };
  for (const id of LIVE_SKILLS) { before.xp[id] = s.skills[id].xp; before.lv[id] = vlvl(s, id); }
  const sum: OfflineSummary = { awayMs, simulatedTicks: ticks, capped: wanted > ticks, activityLabel: activityLabel(s), xp: {}, levels: {}, items: {}, gc: 0,
    kills: 0, died: false, teleported: false, stoppedReason: null };

  const prev = { silent: ctx.silent, listener: ctx.listener, offline: ctx.offline };
  ctx.silent = true;
  ctx.offline = true;
  const siphons = s.offSiphon.n, tokens0 = s.runic.earned;
  ctx.listener = (e: GameEvent) => {
    if (e.type === 'death') sum.died = true;
    else if (e.type === 'teleport') sum.teleported = true;
    else if (e.type === 'stopped') sum.stoppedReason = e.reason;
  };
  let i = 0;
  try {
    for (; i < ticks && s.activity; i++) tick(s);
  } finally { ctx.silent = prev.silent; ctx.listener = prev.listener; ctx.offline = prev.offline; }

  // Nothing left running: fast-forward the timers for the remainder.
  const rest = ticks - i;
  if (rest > 0) {
    s.tick += rest;
    s.offSiphon.ticks += rest;
    if (s.offSiphon.ticks > OFFLINE_SIPHON_WINDOW) s.offSiphon = { ticks: 0, n: 0 };
    s.buffs = s.buffs.filter(b => (b.ticks -= rest) > 0);
    s.warmth.ticks = Math.max(0, s.warmth.ticks - rest);
    if (s.warmth.ticks <= 0) s.warmth.pct = 0;
    s.surge = null;
    forestryTick(s, rest);
    machineRun(s, rest);
    sanctumRun(s, rest);
    if (s.familiar && (s.familiar.ticks -= rest) <= 0) s.familiar = null;
    s.hp = maxHp(s);
    s.stamina = STAMINA_MAX;
    s.breathCd = Math.max(0, s.breathCd - rest);
  }

  for (const id of LIVE_SKILLS) {
    const gained = s.skills[id].xp - before.xp[id];
    if (gained > 0.5) sum.xp[id] = gained;
    const now = vlvl(s, id);
    if (now > before.lv[id]) sum.levels[id] = [before.lv[id], now];
  }
  for (const id of new Set([...Object.keys(before.vault), ...Object.keys(s.vault)])) {
    const diff = (s.vault[id] ?? 0) - (before.vault[id] ?? 0);
    if (diff !== 0) sum.items[id] = diff;
  }
  sum.gc = s.gc - before.gc;
  sum.kills = Object.values(s.stats.kills).reduce((a, b) => a + b, 0) - before.kills;
  // Time away fills the Rested pool: a fifth of it, up to two hours (Command Hall).
  if (fx(s, 'rested') > 0) s.sanctum.rested = Math.min(RESTED_CAP, s.sanctum.rested + Math.floor(ticks / 5));
  sum.trailSteps = s.trails.steppedAway ?? 0; delete s.trails.steppedAway;
  sum.siphons = Math.max(0, s.offSiphon.n - siphons);
  sum.tokens = s.runic.earned - tokens0;
  return sum;
}

// ============================================================ player commands
export const sellPrice = (s: PlayerState, id: ItemId) => ITEMS[id].noSell ? 0 : Math.max(1, Math.floor(ITEMS[id].value * (1 + collectMods(s).sellPct / 100)));
export const buyPrice = (id: ItemId) => Math.ceil(ITEMS[id].value * BUY_MARKUP);

export function sell(s: PlayerState, id: ItemId, qty: number): number {
  qty = Math.min(qty, count(s, id));
  if (qty <= 0 || !ITEMS[id] || ITEMS[id].noSell) return 0;
  const total = sellPrice(s, id) * qty;
  removeItem(s, id, qty);
  s.gc += total;
  pruneAugments(s);
  return total;
}
export function buy(s: PlayerState, id: ItemId, qty: number): string | null {
  const it = ITEMS[id];
  if (!it?.buyable) return 'The Exchange does not stock that';
  if (!canBuy(it)) return 'Gathering tools are crafted, not bought: make it at Forging or Artificing';
  const cost = buyPrice(id) * qty;
  if (s.gc < cost) return `Needs ${cost.toLocaleString()} GC`;
  s.gc -= cost;
  addItem(s, id, qty);
  return null;
}

export function equip(s: PlayerState, id: ItemId): string | null {
  const it = ITEMS[id];
  if (!it || count(s, id) <= 0) return 'You do not have that';
  if (it.tool) {
    if (lvl(s, it.tool.skill) < it.tool.level) return `Needs ${SKILLS[it.tool.skill].name} ${it.tool.level}`;
    const old = s.toolbelt[it.tool.slot];
    removeItem(s, id, 1);
    if (old) addItem(s, old, 1);
    s.toolbelt[it.tool.slot] = id;
    return null;
  }
  if (it.bait) { s.bait = id; return null; } // bait is drawn straight from the vault
  const e = it.equip;
  if (!e) return 'That cannot be equipped';
  for (const k in e.reqs) if (lvl(s, k as SkillId) < e.reqs[k as SkillId]!) return `Needs ${SKILLS[k as SkillId].name} ${e.reqs[k as SkillId]}`;
  if (e.slot === 'ammo') { s.equipment.ammo = id; return null; } // arrows are drawn straight from the vault
  removeItem(s, id, 1);
  unequip(s, e.slot);
  if (e.slot === 'weapon' && e.weapon?.twoHanded) unequip(s, 'offhand');
  if (e.slot === 'offhand' && s.equipment.weapon && ITEMS[s.equipment.weapon].equip?.weapon?.twoHanded) unequip(s, 'weapon');
  s.equipment[e.slot] = id;
  return null;
}
export function unequip(s: PlayerState, slot: EquipSlot) {
  const id = s.equipment[slot];
  if (!id) return;
  if (slot !== 'ammo') addItem(s, id, 1);
  s.equipment[slot] = null;
}

/** Take the Tackle Rig off the belt and back into the vault (it is needed there to craft the next tier). Other tools are only ever replaced. */
export function unequipRig(s: PlayerState) {
  const id = s.toolbelt.rig;
  if (!id) return;
  addItem(s, id, 1);
  s.toolbelt.rig = null;
}

export function consume(s: PlayerState, id: ItemId): string | null {
  const it = ITEMS[id];
  if (it?.food) return eatFood(s, id) !== null ? null : count(s, id) > 0 ? 'You are at full health' : 'None left';
  if (it?.potion) return drinkPotion(s, id) ? null : 'None left';
  if (it?.charge) return loadCell(s) ? null : count(s, id) > 0 ? `The charge pack holds ${CHARGE_CAP.toLocaleString()} at most` : 'None left';
  return 'Nothing happens';
}

export function openItem(s: PlayerState, id: ItemId): string[] {
  const it = ITEMS[id];
  if (!it?.open || !removeItem(s, id, 1)) return [];
  const got: string[] = [];
  if (it.openGc) { const gc = randInt(s, it.openGc[0], it.openGc[1]); s.gc += gc; got.push(gc.toLocaleString() + ' GC'); }
  if (it.openOne) {
    // One find, picked by weight (a geode). Gem Seeker raises every entry but the first (data/quarrying.ts geodeWeights).
    const table = geodeWeights(it.open.map(d => [d.item, d.chance] as [string, number]), collectMods(s).gemFindPct);
    let r = rand(s), pick = table[table.length - 1][0];
    for (const [item, w] of table) { if (r < w) { pick = item; break; } r -= w; }
    addItem(s, pick, 1);
    return [ITEMS[pick].name];
  }
  for (const d of it.open) {
    if (rand(s) >= d.chance) continue;
    const qty = randInt(s, d.min, d.max);
    addItem(s, d.item, qty);
    got.push((qty > 1 ? qty + '× ' : '') + ITEMS[d.item].name);
  }
  if (!got.length) { addItem(s, 'bitterleaf', 1); got.push('Bitterleaf'); }
  return got;
}

export function slotRelic(s: PlayerState, id: string): string | null {
  if (!s.relics.unlocked.includes(id)) return 'That power is still dormant';
  if (s.relics.slotted.includes(id)) return null;
  const free = s.relics.slotted.findIndex((r, i) => r === null && i < relicSlots(s));
  if (free < 0) return 'No free Relic Power slot';
  s.relics.slotted[free] = id;
  return null;
}
export function unslotRelic(s: PlayerState, id: string) {
  const i = s.relics.slotted.indexOf(id);
  if (i >= 0) s.relics.slotted[i] = null;
  s.hp = Math.min(s.hp, maxHp(s));
}

export function buyReward(s: PlayerState, id: string): string | null {
  const r = REWARDS.find(x => x.id === id);
  if (!r) return 'Unknown reward';
  if (s.bountyMarks < r.marks) return `Needs ${r.marks} Bounty Marks`;
  s.bountyMarks -= r.marks;
  addItem(s, r.item, r.qty);
  return null;
}

export function toggleBar(s: PlayerState, id: string): string | null {
  const bar = s.combat.bar;
  const i = bar.indexOf(id);
  if (i >= 0) { bar.splice(i, 1); return null; }
  if (!ABILITIES[id]) return 'Unknown ability';
  if (bar.length >= BAR_SLOTS) return `The bar holds ${BAR_SLOTS} abilities`;
  bar.push(id);
  return null;
}
export function moveBar(s: PlayerState, id: string, dir: -1 | 1) {
  const bar = s.combat.bar;
  const i = bar.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= bar.length) return;
  [bar[i], bar[j]] = [bar[j], bar[i]];
}

// ============================================================ save / load
export const serialize = (s: PlayerState) => JSON.stringify(s);
/** A trimmed character name of 2–24 characters, or null if the text will not do. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim();
  return t.length >= 2 ? t : null;
}
/** Base64 quick-save: the same JSON, safe to paste into a chat or a note. */
export const toBase64 = (s: PlayerState) => btoa(unescape(encodeURIComponent(serialize(s))));
export function fromSaveText(text: string): PlayerState {
  const t = text.trim();
  return deserialize(t.startsWith('{') ? t : decodeURIComponent(escape(atob(t.replace(/\s+/g, '')))));
}
/** Messages from the most recent deserialize() about what an older save was given. */
export const migrationNotes: string[] = [];

/** Parse and repair a save. Unknown ids are dropped and missing fields take
 *  their defaults, so older or hand-edited saves still load. */
export function deserialize(json: string): PlayerState {
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || typeof parsed.skills !== 'object') throw new Error('This is not a RuneStone v1 save.');
  const { raw, changed: remapped } = migrateIds(parsed);   // renamed herbs and reagents, converted potions (see migrate.ts)
  const s = newPlayer();
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  s.createdAt = num(raw.createdAt, s.createdAt);
  s.lastSeen = num(raw.lastSeen, s.lastSeen);
  s.tick = num(raw.tick, 0);
  s.rng = num(raw.rng, s.rng) | 0;
  for (const id of SKILL_IDS) s.skills[id].xp = Math.max(s.skills[id].xp, num(raw.skills[id]?.xp, 0));
  // A save from before Farming was a skill: herb beds and seeds used to be gated by Apothecary, so Farming starts at that level and nothing already open closes.
  const preFarming = raw.skills.farming === undefined;
  if (preFarming) s.skills.farming.xp = s.skills.apothecary.xp;
  s.gc = Math.max(0, Math.floor(num(raw.gc, 0)));
  s.bountyMarks = Math.max(0, Math.floor(num(raw.bountyMarks, 0)));
  s.vault = {};
  for (const id in raw.vault ?? {}) { const q = Math.floor(num(raw.vault[id], 0)); if (ITEMS[id] && q > 0) s.vault[id] = q; }
  // Runic Catalysts no longer exist (they fuelled the removed Overdrive mode): a stock of them is paid out in Gold Crowns.
  const catalysts = Math.max(0, Math.floor(num(raw.vault?.runic_catalyst, 0))); s.gc += catalysts * CATALYST_REFUND;
  if (preFarming) addItem(s, 'vial_of_water', 100);   // brewing now starts with water: enough to carry on with the herbs already in the vault
  for (const slot in s.equipment) { const id = raw.equipment?.[slot]; s.equipment[slot as EquipSlot] = id && ITEMS[id]?.equip?.slot === slot ? id : null; }
  // Saves from before Angling keep the starter rod that newPlayer() provides.
  for (const slot in s.toolbelt) { const id = raw.toolbelt?.[slot]; if (id && ITEMS[id]?.tool?.slot === slot) s.toolbelt[slot as 'hatchet'] = id; }
  s.bait = raw.bait && ITEMS[raw.bait]?.bait ? raw.bait : null;
  s.familiar = raw.familiar && FAMILIARS[raw.familiar.id] && raw.familiar.ticks > 0 ? { id: raw.familiar.id, ticks: Math.floor(raw.familiar.ticks) } : null;
  s.familiarAuto = raw.familiarAuto !== false;
  s.capes = { completionist: raw.capes?.completionist === true, trimmed: raw.capes?.trimmed === true };
  // Runic Sanctum: every workshop is a ruined foundation (tier 0) on a save that has never seen it.
  const z = raw.sanctum ?? {};
  s.sanctum = { tiers: {}, workers: {}, clock: Math.max(0, num(z.clock, 0)) % 600, rested: Math.max(0, Math.min(RESTED_CAP, Math.floor(num(z.rested, 0)))), architect: z.architect === true };
  for (const id in z.tiers ?? {}) if (BUILDING[id]) s.sanctum.tiers[id] = Math.max(0, Math.min(TIERS, Math.floor(num(z.tiers[id], 0))));
  for (const w of WORKERS) if (z.workers?.[w.id] === true) s.sanctum.workers[w.id] = true;
  // Ranch: plots and pens are rebuilt to the size the workshops allow; a save that has never seen the Ranch gets the starter pack.
  const rr = raw.ranch ?? {};
  s.ranch = { plots: (Array.isArray(rr.plots) ? rr.plots : []).slice(0, 6).map((p: any) => (p && SEED[p.seed] ? { seed: p.seed, t: Math.max(0, num(p.t, 0)), compost: Math.max(0, Math.min(3, Math.floor(num(p.compost, 0)))) } : null)),
    pens: (Array.isArray(rr.pens) ? rr.pens : []).slice(0, 3).map((p: any) => ({ animals: (Array.isArray(p?.animals) ? p.animals : []).filter((a: any) => a && SPEC[a.sp]).slice(0, 4).map((a: any) => ({ sp: a.sp, stage: Math.max(0, Math.min(3, Math.floor(num(a.stage, 0)))), t: Math.max(0, num(a.t, 0)), traits: Array.isArray(a.traits) ? a.traits.filter((t: any) => typeof t === 'string') : [] })),
      trough: Math.max(0, num(p?.trough, 0)), out: Math.max(0, num(p?.out, 0)), born: Math.max(0, Math.floor(num(p?.born, 0))) })),
    totems: [0, 1].map(i => (SPEC[rr.totems?.[i]] ? rr.totems[i] : null)), beans: Math.max(0, Math.floor(num(rr.beans, 0))), perks: {}, starter: rr.starter === true };
  for (const k in rr.perks ?? {}) if (rr.perks[k] === true) s.ranch.perks[k] = true;
  sizeRanch(s);
  if (!s.ranch.starter && typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push('A Ranch wing has opened at the Runic Sanctum. Four herb seeds and two Young Moss Beetles are in your vault.');
  grantRanchStarter(s);
  // Astral Skyport: everything is kept as saved; a save that has never seen it starts locked (or opens at once if the gate and Dockyard are already met).
  const ky = raw.sky ?? {}, crewOf = (list: any) => (Array.isArray(list) ? list : []).filter((c: any) => c && ROLE[c.role]).slice(0, 25).map((c: any) => ({ id: Math.floor(num(c.id, 0)), role: c.role, name: String(c.name ?? 'Sailor').slice(0, 20), rank: Math.max(1, Math.min(10, Math.floor(num(c.rank, 1)))), xp: Math.max(0, num(c.xp, 0)), hurt: Math.max(0, Math.floor(num(c.hurt, 0))), ...(TRAITS3[c.trait] ? { trait: c.trait } : {}) }));
  const voy = (v: any) => (v && ['chime', 'goods', 'scroll', 'story'].includes(v.kind) && Array.isArray(v.need) ? { kind: v.kind, sector: Math.max(0, Math.min(5, Math.floor(num(v.sector, 0)))), need: [0, 1, 2].map(i => Math.max(1, num(v.need[i], 1))), hours: Math.max(1, num(v.hours, 2)), ...(ITEMS[v.good] ? { good: v.good } : {}), ...(TRAITS3[v.trait] ? { trait: v.trait } : {}) } : null);
  const flags = (o: any, ok: (k: string) => boolean) => { const out: Record<string, boolean> = {}; for (const k in o ?? {}) if (o[k] === true && ok(k)) out[k] = true; return out; };
  s.sky = { crew: crewOf(ky.crew), tavern: crewOf(ky.tavern).slice(0, 3),
    ships: (Array.isArray(ky.ships) ? ky.ships : []).slice(0, 4).map((sh: any) => { const v = voy(sh?.voyage); return { parts: [0, 1, 2, 3].map(i => Math.max(0, Math.min(3, Math.floor(num(sh?.parts?.[i], 0))))), voyage: v ? { ...v, left: Math.max(0, Math.floor(num(sh.voyage.left, 0))), crew: (Array.isArray(sh.voyage.crew) ? sh.voyage.crew : []).map((x: any) => Math.floor(num(x, 0))) } : null }; }),
    board: (Array.isArray(ky.board) ? ky.board : []).map(voy).filter(Boolean).slice(0, 4) as any, boardAt: Math.max(0, Math.floor(num(ky.boardAt, 0))), nextId: Math.max(1, Math.floor(num(ky.nextId, 1))), chimes: Math.max(0, Math.floor(num(ky.chimes, 0))), distance: Math.max(0, num(ky.distance, 0)),
    fragments: {}, blueprints: flags(ky.blueprints, k => BLUEPRINTS.includes(k)), stories: flags(ky.stories, k => !!TRAITS3[k]), lifeboat: ky.lifeboat === true, started: ky.started === true,
    pocket: { id: SCRIM[ky.pocket?.id] ? ky.pocket.id : null, on: ky.pocket?.on !== false }, charge: {} };
  for (const k in ky.fragments ?? {}) if (BLUEPRINTS.includes(k)) s.sky.fragments[k] = Math.max(0, Math.min(4, Math.floor(num(ky.fragments[k], 0))));
  for (const k in ky.charge ?? {}) if (SCRIM[k]) s.sky.charge[k] = Math.max(0, Math.min(18000, Math.floor(num(ky.charge[k], 0))));
  sizeFleet(s);
  // Treasure Trails: an unfinished trail is kept if every step still names something real; saves from before the Trails get two Easy clues.
  const tr = raw.trails ?? {}, act = tr.active;
  const okStep = (st: any) => st && typeof st.need === 'number' && (st.kind === 'kill' ? !!MONSTERS[st.id] : st.kind === 'skill' ? !!ACTIONS[st.id] : st.kind === 'gear' ? !!ITEMS[st.id] : st.kind === 'puzzle' && Array.isArray(st.seq));
  s.trails = { active: act && TIER_INDEX[act.tier] !== undefined && Array.isArray(act.steps) && act.steps.length && act.steps.every(okStep)
      ? { tier: act.tier, i: Math.max(0, Math.min(act.steps.length - 1, Math.floor(num(act.i, 0)))), rerolled: act.rerolled === true, steps: act.steps.map((st: any) => ({ kind: st.kind, id: String(st.id), need: Math.max(1, Math.floor(st.need)), have: Math.max(0, Math.floor(num(st.have, 0))), ...(st.seq ? { seq: st.seq.map((x: any) => Math.floor(num(x, 0)) % 5) } : {}) })) } : null,
    done: {}, points: Math.max(0, Math.floor(num(tr.points, 0))), perks: {}, outfit: Math.max(0, Math.min(5, Math.floor(num(tr.outfit, 0)))), dye: {}, starter: true };
  for (const k in tr.done ?? {}) if (TIER_INDEX[k] !== undefined) s.trails.done[k] = Math.max(0, Math.floor(num(tr.done[k], 0)));
  for (const k in tr.perks ?? {}) if (tr.perks[k] === true) s.trails.perks[k] = true;
  for (const k in tr.dye ?? {}) if (ITEMS[k] && MEGA_IDS.includes(tr.dye[k])) s.trails.dye[k] = tr.dye[k];
  if (tr.starter !== true) { addItem(s, clueId('easy'), 2); if (typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push('Treasure Trails have begun. Two sealed Easy clues are in your vault: open them from the Trails tab of the Codex.'); }
  // Profile and settings.
  s.playerName = cleanName(raw.playerName) ?? s.playerName;
  s.selectedTitleId = typeof raw.selectedTitleId === 'string' ? raw.selectedTitleId : null;
  const g = raw.settings ?? {}, d = s.settings;
  s.settings = { mute: g.mute === true, sfx: Math.max(0, Math.min(100, num(g.sfx, d.sfx))), tickChime: g.tickChime === true, milestoneChime: g.milestoneChime !== false, tierBorders: g.tierBorders !== false,
    density: g.density === 'compact' ? 'compact' : 'comfortable', rolls: g.rolls === 'brief' ? 'brief' : 'full', welcome: g.welcome !== false, named: g.named === true, catSkilling: g.catSkilling !== false, catCombat: g.catCombat !== false, catFanfare: g.catFanfare !== false, juice: g.juice !== false, art: g.art !== false, hotkeys: g.hotkeys !== false };
  // Saves from before Phase 3 receive the starter pouch once: Blank Runestones, Verdant Charms, Spirit Shards.
  s.contentPhase = num(raw.contentPhase, 2);
  migrationNotes.length = 0;
  if (catalysts > 0) migrationNotes.push(`Training Modes have been removed: every task now runs one way, at the same rate whether you watch or not. Your ${catalysts.toLocaleString()} Runic Catalysts had no further use and were exchanged for ${(catalysts * CATALYST_REFUND).toLocaleString()} Gold Crowns.`);
  if (remapped && typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push('Some of what you own carries new names. Trees: Oak, Willow, Yew, Ironwood and Elder Starwood. Metals: Obsidian is now Adamantite and Astral is Runesteel; Cobalt, Aetherium and Sunforged are unchanged, but the ladder has eleven metals now and their level requirements have moved. Gems, fish, herbs and potions took their new names too, and older potions were converted to the nearest new one. Nothing was lost, and gear you were wearing stays on.');
  if (preFarming && typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push('Farming is now a skill of its own, starting at your Apothecary level. Crop plots have moved to the Farming tab, and potions are made in three steps: wash, infuse in water, mix. 100 Vials of Water are in your vault.');
  if (s.contentPhase < 3) { grantPhase3Starter(s); migrationNotes.push('Runecrafting and Soulbinding are open. A starter pouch of Blank Runestones, Verdant Charms and Spirit Shards is in your vault.'); }
  // Aethertech state (Phase 4).
  s.augments = {};
  for (const id in raw.augments ?? {}) {
    const g = raw.augments[id];
    if (!augmentable(ITEMS[id]) || !g) continue;
    s.augments[id] = { xp: Math.max(0, Math.min(ITEM_MAX_XP, num(g.xp, 0))), gizmos: [0, 1].map(i => { const z = g.gizmos?.[i]; return z && PERKS[z.perk] ? { perk: z.perk, rank: Math.max(1, Math.min(PERKS[z.perk].ranks.length, Math.floor(num(z.rank, 1)))) } : null; }) };
  }
  s.charge = Math.max(0, Math.min(CHARGE_CAP, num(raw.charge, 0)));
  s.autoSiphon = raw.autoSiphon !== false;
  { const r = raw.runic ?? {}; s.runic = { tokens: Math.max(0, Math.floor(num(r.tokens, 0))), earned: Math.max(0, Math.floor(num(r.earned, 0))), ticks: Math.max(0, Math.min(tokenRollTicks() - 1, Math.floor(num(r.ticks, 0)))), rng: num(r.rng, s.rng ^ 0x5EED7041) | 0 };   // an old save has no token stream yet: derive one from its own seed, so loading it twice gives the same game
    s.shop = {}; for (const id in raw.shop ?? {}) { const u = UPGRADES[id], n = Math.max(0, Math.min(u?.max ?? 0, Math.floor(num(raw.shop[id], 0)))); if (u && n > 0) s.shop[id] = n; }
    // A retired upgrade is refunded in full, once: its id is dropped from the shop above, so the next load finds nothing to refund.
    let back = 0; for (const id in raw.shop ?? {}) { const c = RETIRED_UPGRADES[id]; if (c) back += c.slice(0, Math.max(0, Math.min(c.length, Math.floor(num(raw.shop[id], 0))))).reduce((a, b) => a + b, 0); }
    if (back > 0) { s.runic.tokens += back; migrationNotes.push(`The Forester's Lodge changed: Ancient Endurance and Grove Renewal were replaced by Ancient Bounty and Grove Wisdom. ${back} Runic Token${back > 1 ? 's were' : ' was'} refunded.`); } }
  s.offSiphon = { ticks: Math.max(0, Math.min(OFFLINE_SIPHON_WINDOW, Math.floor(num(raw.offSiphon?.ticks, 0)))), n: Math.max(0, Math.floor(num(raw.offSiphon?.n, 0))) };
  const m = raw.machine ?? {};
  s.machine = { mode: m.mode === 'alchemy' || m.mode === 'condense' ? m.mode : 'off', item: m.item && machineAccepts(ITEMS[m.item]) ? m.item : null, progress: Math.max(0, num(m.progress, 0)) };
  s.aetherCache = !!raw.aetherCache;
  s.completionist = !!raw.completionist;
  if (s.contentPhase < 4) {
    s.contentPhase = 4;
    migrationNotes.push(grantAetherCache(s)
      ? 'Aethertech is open to you. A starter cache of components, an Aetheric Augmentor and Charge Cells is in your vault.'
      : 'A new elite skill, Aethertech, opens at Forging, Artificing and Runecrafting 60.');
  } else grantAetherCache(s);
  s.focus = Math.max(0, Math.min(100, num(raw.focus, 0)));
  s.stamina = Math.max(0, Math.min(STAMINA_MAX, num(raw.stamina, STAMINA_MAX)));
  s.breathCd = Math.max(0, Math.min(QUARRY.stamina.catchCooldown, Math.floor(num(raw.breathCd, 0))));
  s.buffs = Array.isArray(raw.buffs) ? raw.buffs.filter((b: any) => b && BUFFS[b.id] && b.ticks > 0) : [];
  s.warmth = { ticks: Math.max(0, num(raw.warmth?.ticks, 0)), pct: Math.max(0, Math.min(6, num(raw.warmth?.pct, 0))) };
  s.surge = null;
  // Forestry: ancient grove circuits. Unknown groves are dropped; every counter is clamped to its range.
  const groves = raw.gather?.forestry?.groves ?? {};
  for (const id in groves) {
    if (!ACTIONS[id]?.chop?.grove) continue;
    const g = groves[id];
    s.gather.forestry.groves[id] = { at: Math.max(0, Math.min(2, Math.floor(num(g?.at, 0)))),
      trees: [0, 1, 2].map(i => ({ cut: Math.max(0, Math.min(groveWindow(100) - 1, Math.floor(num(g?.trees?.[i]?.cut, 0)))), regrow: Math.max(0, Math.min(FORESTRY.grove.regrow, Math.floor(num(g?.trees?.[i]?.regrow, 0)))) })) };
  }
  if (!raw.gather && typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push(`Forestry has been rebuilt: every 2.4 seconds you swing and roll a chop chance, and your hatchet's power now matters. Vines and three Ancient Groves have opened, hatchets can be tempered with Heartwood at Forging, and harpoons and rods are now made, not bought. Your logs, hatchets and XP are untouched.`);
  const c = raw.combat ?? {};
  s.combat = {
    bar: Array.isArray(c.bar) ? c.bar.filter((id: string) => ABILITIES[id]).slice(0, BAR_SLOTS) : s.combat.bar,
    autoEatPct: Math.max(0, Math.min(95, num(c.autoEatPct, 45))),
    useTeleport: c.useTeleport !== false,
    teleportPct: Math.max(0, Math.min(90, num(c.teleportPct, 20))),
    autoPotions: Array.isArray(c.autoPotions) ? c.autoPotions.filter((id: string) => ITEMS[id]?.potion || ITEMS[id]?.food?.buff || ITEMS[id]?.category === 'scroll') : [],
    trainMelee: ['vanguard', 'might', 'bulwark', 'balanced', 'vitality'].includes(c.trainMelee) ? c.trainMelee : 'balanced',
    trainRanged: ['marksmanship', 'bulwark', 'split', 'vitality'].includes(c.trainRanged) ? c.trainRanged : 'marksmanship',
    trainMagic: ['arcana', 'bulwark', 'split', 'vitality'].includes(c.trainMagic) ? c.trainMagic : 'arcana',
    bountyAuto: c.bountyAuto === true,
  };
  const t = raw.bountyTask;
  s.bountyTask = t && MONSTERS[t.monsterId] && t.remaining > 0 ? { monsterId: t.monsterId, remaining: Math.floor(t.remaining), total: Math.floor(num(t.total, t.remaining)) } : null;   // (a Marked Quarry from an older save carries on as an ordinary contract)
  const unlocked: string[] = Array.isArray(raw.relics?.unlocked) ? raw.relics.unlocked.filter((id: string) => RELIC_POWERS[id]) : [];
  s.relics = { unlocked, slotted: [0, 1, 2, 3, 4].map(i => { const id = raw.relics?.slotted?.[i]; return id && unlocked.includes(id) ? id : null; }) };
  s.stats = { kills: {}, deaths: num(raw.stats?.deaths, 0), teleports: num(raw.stats?.teleports, 0), tasksDone: num(raw.stats?.tasksDone, 0), actions: num(raw.stats?.actions, 0), burnt: num(raw.stats?.burnt, 0) };
  for (const id in raw.stats?.kills ?? {}) if (MONSTERS[id]) s.stats.kills[id] = num(raw.stats.kills[id], 0);
  s.hp = Math.max(1, Math.min(maxHp(s), num(raw.hp, maxHp(s))));
  s.view = typeof raw.view === 'string' ? raw.view : s.view;

  // Codex: keep what was logged, then backfill from everything the save already holds (kill counts carry over as they are).
  s.log = {};
  for (const key in raw.log ?? {}) if (LOG_KEYS.has(key)) s.log[key] = 1;
  const hadLog = !!raw.log, added = backfillLog(s);
  if (!hadLog && s.contentPhase >= 2 && typeof raw.tick === 'number' && raw.tick > 0) migrationNotes.push(`The Codex is open: ${BESTIARY.length} Bestiary entries across eight realms, and a Collection Log. ${added} entries were filled in from what you already own, and your kill counts carry over.`);
  // The Forestry cape came with the Forestry rebuild: a save from before it (no `gather`) that is already at Forestry 99 gets it once.
  // The Collection Log entry is a second guard, so a cape that was sold is never handed out again.
  if (!raw.gather) for (const m of MILESTONES) if (m.cape === 'forestry_cape' && lvl(s, m.skill) >= m.level && !s.log[m.cape]) addItem(s, m.cape, 1);
  // The Quarrying cape came with the Quarrying rebuild: a save from before it (no `breathCd`) that is already at Quarrying 99 gets it once, guarded by the Collection Log as well.
  if (raw.breathCd === undefined) for (const m of MILESTONES) if (m.cape === 'quarrying_cape' && lvl(s, m.skill) >= m.level && !s.log[m.cape]) addItem(s, m.cape, 1);
  checkCapes(s);
  const a = raw.activity;
  const mine = ACTIONS[a?.actionId]?.mine;
  if (a?.kind === 'skill' && mine) {
    // A pre-rebuild save's progress was ticks of the old timer: it becomes the same share of the rock's durability. Swing progress is 0–3 ticks.
    const dmg = typeof a.dmg === 'number' ? num(a.dmg, 0) : Math.max(0, Math.min(1, num(a.progress, 0) / mine.legacyTicks)) * mine.dur;
    s.activity = { kind: 'skill', actionId: a.actionId, progress: typeof a.dmg === 'number' ? Math.max(0, Math.min(QUARRY.swingTicks - 1, Math.floor(num(a.progress, 0)))) : 0,
      resting: !!a.resting, done: num(a.done, 0), dmg: Math.max(0, Math.min(mine.dur - 1, dmg)) };
  } else if (a?.kind === 'skill' && ACTIONS[a.actionId]) s.activity = { kind: 'skill', actionId: a.actionId, progress: ACTIONS[a.actionId].chop ? Math.max(0, Math.min(FORESTRY.attemptTicks - 1, Math.floor(num(a.progress, 0)))) : SPOT[a.actionId] ? Math.max(0, Math.min(CAST_TICKS - 0.001, num(a.progress, 0))) : num(a.progress, 0), resting: !!a.resting, done: num(a.done, 0) };
  else if (a?.kind === 'combat' && MONSTERS[a.monsterId]) {
    const mon = MONSTERS[a.monsterId];
    s.activity = { kind: 'combat', monsterId: a.monsterId, enemyHp: Math.max(1, Math.min(mon.maxHp, num(a.enemyHp, mon.maxHp))), turnTimer: Math.max(1, num(a.turnTimer, 4)),
      turn: num(a.turn, 0), respawn: num(a.respawn, 0), phase: Math.max(0, Math.min((mon.boss?.phases.length ?? 1) - 1, num(a.phase, 0))),
      cooldowns: typeof a.cooldowns === 'object' && a.cooldowns ? a.cooldowns : {}, specialClock: typeof a.specialClock === 'object' && a.specialClock ? a.specialClock : {},
      telegraph: null, enemyBuffs: [], revivesUsed: num(a.revivesUsed, a.secondLifeUsed ? 1 : 0), kills: num(a.kills, 0), superior: a.superior === true && !mon.boss, legendaryUsed: num(a.legendaryUsed, 0) };
    if ((s.activity as any).superior) (s.activity as any).enemyHp = Math.max(1, Math.min(mon.maxHp * 3, num(a.enemyHp, mon.maxHp)));
  } else s.activity = null;
  return s;
}
