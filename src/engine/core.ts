import type { ActiveBuff, Dice, GameEvent, ItemId, PlayerState, SkillId, StatMods } from '../types';
import { SKILL_IDS, SKILLS, LIVE_SKILLS } from '../data/skills';
import { COMBAT_SKILL_IDS, MILESTONE_XP_PCT } from '../data/pace';
import { BLESSING, LOG_KEYS } from '../data/codex';
import { fx, sanctumMods } from '../data/sanctum';
import { RANCH_STARTER, ranchMods } from '../data/ranch';
import { CLUE_CAP, CLUE_CAP_SATCHEL, clueId, trailMods } from '../data/trails';
import { skyMods } from '../data/skyport';
import { SHOPS, shopMods } from '../data/shops';
import { AETHER_CACHE, BUFFS, FAMILIARS, ITEMS, MILESTONES, PERKS, PHASE3_STARTER, potionRivals, RELIC_POWERS } from '../data/content';

// ============================================================ constants
export const TICK_MS = 600;
export const TURN_TICKS = 4;                 // one combat turn = 2.4 s
export const OFFLINE_CAP_TICKS = 12 * 3600 * 1000 / TICK_MS; // 12 hours = 72,000 ticks
export const MAX_LEVEL = 99;
export const MAX_VIRTUAL = 120;
export const STAMINA_MAX = 100;
export const WARMTH_CAP_TICKS = 6000;        // one hour of banked warmth
export const SAVE_KEY = 'runestone_save_v1';

// ============================================================ XP curve
/** XP_TABLE[L] = total XP needed for level L, using the RS3 curve:
 *  XP(L) = floor( 1/4 * Σ_{l=1}^{L-1} floor( l + 300 * 2^(l/7) ) ) */
export const XP_TABLE: number[] = (() => {
  const t = [0, 0];
  let points = 0;
  for (let l = 1; l < MAX_VIRTUAL; l++) {
    points += Math.floor(l + 300 * Math.pow(2, l / 7));
    t[l + 1] = Math.floor(points / 4);
  }
  return t;
})();

export function levelForXp(xp: number, cap = MAX_LEVEL): number {
  let lo = 1, hi = cap;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (XP_TABLE[mid] <= xp) lo = mid; else hi = mid - 1;
  }
  return lo;
}
/** Effective level, capped at 99. Everything mechanical reads this. */
export const lvl = (s: PlayerState, skill: SkillId) => levelForXp(s.skills[skill].xp, MAX_LEVEL);
/** Display level including virtual levels up to 120. */
export const vlvl = (s: PlayerState, skill: SkillId) => levelForXp(s.skills[skill].xp, MAX_VIRTUAL);
export const totalLevel = (s: PlayerState) => LIVE_SKILLS.reduce((sum, id) => sum + lvl(s, id), 0);

// ============================================================ deterministic RNG
/** mulberry32. The state lives in the save, so the simulation is reproducible. */
export function rand(s: PlayerState): number {
  let t = (s.rng = (s.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (s: PlayerState, min: number, max: number) => min + Math.floor(rand(s) * (max - min + 1));
export const rollDie = (s: PlayerState, sides: number) => 1 + Math.floor(rand(s) * sides);
export function rollDice(s: PlayerState, dice: Dice): number {
  let total = 0;
  for (let i = 0; i < dice.n; i++) total += rollDie(s, dice.d);
  return total;
}
export const diceAvg = (dice: Dice) => dice.n * (dice.d + 1) / 2;
export const diceText = (dice: Dice, bonus = 0) => `${dice.n}d${dice.d}${bonus > 0 ? '+' + bonus : bonus < 0 ? bonus : ''}`;

// ============================================================ event sink
/** The engine never touches the DOM. It reports through this sink; during
 *  offline batch simulation `silent` suppresses log construction entirely. */
export const ctx: { silent: boolean; offline: boolean; listener: (e: GameEvent) => void } = { silent: false, offline: false, listener: () => {} };
export const emit = (e: GameEvent) => ctx.listener(e);
export function log(cls: string, html: () => string) { if (!ctx.silent) ctx.listener({ type: 'log', cls, html: html() }); }
export function toast(cls: string, text: string, icon?: string) { if (!ctx.silent) ctx.listener({ type: 'toast', cls, text, icon }); }

// ============================================================ inventory
export const count = (s: PlayerState, id: ItemId) => s.vault[id] ?? 0;
export function addItem(s: PlayerState, id: ItemId, qty = 1) {
  if (id.startsWith('clue_')) qty = Math.min(qty, (s.trails.perks.satchel ? CLUE_CAP_SATCHEL : CLUE_CAP) - (s.vault[id] ?? 0));   // sealed clues stack to a cap
  if (qty <= 0) return;
  s.vault[id] = (s.vault[id] ?? 0) + qty;
  if (LOG_KEYS.has(id)) s.log[id] = 1;   // Collection Log
}
export function removeItem(s: PlayerState, id: ItemId, qty = 1): boolean {
  const have = s.vault[id] ?? 0;
  if (have < qty) return false;
  if (have === qty) delete s.vault[id]; else s.vault[id] = have - qty;
  return true;
}


// ============================================================ modifiers
const SHOP_SKILLS = new Set<string>(SHOPS.map(x => x.skill));
const MOD_KEYS: (keyof StatMods)[] = ['toHit', 'toHitMelee', 'toHitRanged', 'toHitMagic', 'damage', 'damageMelee', 'damageRanged', 'damageMagic', 'ac',
  'maxHpPct', 'saveBonus', 'resistFire', 'resistPoison', 'resistFrost', 'resistVeil', 'resistArcane', 'critRange', 'advantage', 'enemyAdvantage',
  'focusPerTurn', 'xpPct', 'gatherSpeedPct', 'doubleGatherPct', 'surgeMult', 'warmthMult', 'sellPct', 'secondLife', 'maxHp',
  'anglingSpeedPct', 'doubleCatchPct', 'rareCatchPct', 'baitSavePct', 'burnReducePct', 'noBurn', 'doubleCookPct', 'foodHealPct', 'feastDurationPct',
  'runeBatch', 'runecraftingXpPct', 'runeSavePct', 'scrollSavePct', 'charmSavePct', 'familiarDurationPct', 'familiarToHit',
  'forestrySpeedPct', 'forestryChancePct', 'nestPct', 'groveRegrowPct', 'fellingMult', 'extraLogPct', 'forestryXpPct', 'vineXpPct', 'groveExtraLogPct', 'groveXpPct', 'mineDmgPct', 'minePen', 'mineCritPts', 'mineCritDmgPct', 'staminaCostPct', 'staminaRegenPct', 'veinMult', 'surgeStrikeMult', 'extraOrePct', 'quarryingXpPct', 'runestoneYieldPct', 'gemFindPct', 'focusXpPct', 'vineNestPct', 'groveWindowPct', 'heartwoodPct', 'quarryingSpeedPct', 'forgingSpeedPct', 'relicFindPct', 'foodSavePct', 'regenPct',
  'junkReducePct', 'rareComponentPct', 'machineSpeedPct', 'itemXpPct', 'chargeSavePct', 'skillingXpPct', 'combatXpPct', 'draughtDurationPct',
  'damagePct', 'damagePctMelee', 'damagePctRanged', 'damagePctMagic', 'saveFortitude', 'saveReflex', 'saveWill', 'spellDc', 'specialResist',
  'skillSpeedPct', 'artisanXpPct', 'doubleCraftPct', 'bountyXpPct', 'clueDropPct', 'surgeRatePct',
  'anglingBitePct', 'anglingPowerPct', 'anglingXpPct', 'frenzyMult', 'frenzyCasts', 'lineStrength', 'treasurePct', 'pearlPct', 'oilPct'];
export type Mods = Required<StatMods>;

/** Sum every modifier source: worn gear, active buffs, slotted Relic Powers, earned skill
 *  milestones and the summoned familiar. */
export function collectMods(s: PlayerState): Mods {
  const out = {} as Mods;
  for (const k of MOD_KEYS) out[k] = 0;
  const add = (m?: StatMods) => { if (m) for (const k in m) out[k as keyof StatMods] += m[k as keyof StatMods]!; };
  for (const slot in s.equipment) {
    const id = s.equipment[slot as keyof PlayerState['equipment']];
    if (id && slot !== 'ammo') add(ITEMS[id]?.equip?.mods);
  }
  for (const b of s.buffs) add(BUFFS[b.id]?.mods);
  for (const r of s.relics.slotted) if (r) add(RELIC_POWERS[r]?.mods);
  for (const m of MILESTONES) if (s.skills[m.skill].xp >= XP_TABLE[m.level]) add(m.mods);
  // A summoned familiar; the Binding Obelisk strengthens its passive bonuses.
  if (s.familiar) { const m = FAMILIARS[s.familiar.id]?.mods, boost = 1 + fx(s, 'familiarPower') / 100; if (m) for (const k in m) out[k as keyof StatMods] += m[k as keyof StatMods]! * boost; }
  add(shopMods(s.shop));
  add(sanctumMods(s));
  add(ranchMods(s));
  add(trailMods(s));
  add(skyMods(s));
  if (s.capes.completionist) add(BLESSING);
  // Gizmo perks on worn, augmented gear, once per rank, while the charge pack has power.
  if (s.charge > 0) for (const slot of ['weapon', 'body', 'legs'] as const) {
    const aug = s.equipment[slot] ? s.augments[s.equipment[slot]!] : null;
    if (aug) for (const g of aug.gizmos) { const m = g ? PERKS[g.perk]?.mods : null; if (m) for (let r = 0; r < g!.rank; r++) add(m); }
  }
  return out;
}

/** Elite skills (Aethertech) open once every listed level is reached. */
export function skillUnlocked(s: PlayerState, skill: SkillId): boolean {
  const req = SKILLS[skill].unlock;
  if (req) for (const k in req) if (lvl(s, k as SkillId) < req[k as SkillId]!) return false;
  return true;
}
/** Hand out the Aethertech starter cache the first time its requirements are met. */
export function grantAetherCache(s: PlayerState): boolean {
  if (s.aetherCache || !skillUnlocked(s, 'aethertech')) return false;
  s.aetherCache = true;
  for (const st of AETHER_CACHE) addItem(s, st.item, st.qty);
  return true;
}

export const relicSlots = (s: PlayerState) => 1 + (lvl(s, 'relicLore') >= 30 ? 1 : 0) + (lvl(s, 'relicLore') >= 60 ? 1 : 0) + fx(s, 'relicSlots');

export function addBuff(s: PlayerState, id: string, ticks: number, dice?: Dice) {
  const rivals = potionRivals(id);   // draughts on the same line replace one another
  s.buffs = s.buffs.filter(b => !rivals.includes(b.id));
  const b: ActiveBuff = { id, ticks };
  if (dice) b.dice = dice;
  s.buffs.push(b);
}
export const hasBuff = (s: PlayerState, id: string) => s.buffs.some(b => b.id === id);

// ============================================================ XP
/** Global XP multiplier: Warmth, Relic Powers, Feasts and anything else that adds `xpPct`. */
export function xpMultiplier(s: PlayerState, mods = collectMods(s)): number {
  return 1 + (s.warmth.ticks > 0 ? s.warmth.pct : 0) / 100 + mods.xpPct / 100 + (s.sanctum.rested > 0 && !ctx.offline ? fx(s, 'rested') / 100 : 0);
}
/** XP from this skill's own 25 / 50 / 75 milestones, in percent. */
export const milestoneXpPct = (s: PlayerState, skill: SkillId) => {
  if (SHOP_SKILLS.has(skill)) return 0;   // a skill with an upgrade shop has no automatic milestone XP: its shop sells XP instead
  const xp = s.skills[skill].xp;
  return MILESTONE_XP_PCT * ((xp >= XP_TABLE[25] ? 1 : 0) + (xp >= XP_TABLE[50] ? 1 : 0) + (xp >= XP_TABLE[75] ? 1 : 0));
};
/** The Completionist Blessing's +% XP, for skills that are not combat skills. */
const skillingXp = (skill: SkillId, mods: Mods) => (COMBAT_SKILL_IDS.includes(skill) ? mods.combatXpPct : mods.skillingXpPct + (skill === 'forestry' ? mods.forestryXpPct : skill === 'quarrying' ? mods.quarryingXpPct : skill === 'angling' ? mods.anglingXpPct : 0)) / 100;
/** The War Room's combat XP, for callers that pass their own global multiplier. */
export const combatXp = (mods: Mods) => mods.combatXpPct / 100;
/** Everything that scales XP in one skill right now. The rate previews use it, and `addXp` applies exactly the same sum, so a preview and the ticks agree. */
/** The global multiplier `addXp` takes, from a given set of modifiers (skilling passes its own, with stood-down draughts taken out). */
export const xpGlobal = (s: PlayerState, skill: SkillId, mods = collectMods(s)) => xpMultiplier(s, mods) + skillingXp(skill, mods);
export const xpFactor = (s: PlayerState, skill: SkillId, mods = collectMods(s)) =>
  xpMultiplier(s, mods) + skillingXp(skill, mods) + milestoneXpPct(s, skill) / 100;

/** `mult` is the global multiplier (see xpMultiplier); the skill's milestones are added here. There is no other XP modifier. */
export function addXp(s: PlayerState, skill: SkillId, base: number, mult?: number) {
  if (base <= 0) return;
  const sk = s.skills[skill];
  const before = levelForXp(sk.xp, MAX_VIRTUAL);
  let global = mult;
  const xp0 = sk.xp;
  if (global === undefined) { const mods = collectMods(s); global = xpMultiplier(s, mods) + skillingXp(skill, mods); }
  sk.xp += base * (global + milestoneXpPct(s, skill) / 100);
  if (!ctx.silent) emit({ type: 'xp', skill, amount: sk.xp - xp0, boosted: global > 1.0001 });
  sk.xp = Math.min(200_000_000, sk.xp);
  const after = levelForXp(sk.xp, MAX_VIRTUAL);
  if (after > before) {
    emit({ type: 'levelup', skill, level: after });
    toast('gold', `${SKILLS[skill].name} level ${after}${after > MAX_LEVEL ? ' (virtual)' : ''}`, SKILLS[skill].icon);
    for (const m of MILESTONES) {
      if (m.skill !== skill || before >= m.level || after < m.level) continue;
      if (m.cape) addItem(s, m.cape, 1);
      toast('cyan', `${SKILLS[skill].name} milestone: ${m.name}. ${m.desc}`, 'cape');
    }
    if (grantAetherCache(s)) toast('gold', 'Aethertech unlocked. A starter cache of components, an Augmentor and Charge Cells is in your vault.', 'cog');
    if (!s.completionist && after >= MAX_LEVEL && LIVE_SKILLS.every(id => lvl(s, id) >= MAX_LEVEL)) {
      s.completionist = true;
      addItem(s, 'completionist_banner', 1);
      emit({ type: 'completionist' });
    }
  }
}

export function maxHp(s: PlayerState, mods = collectMods(s)): number {
  return Math.floor(lvl(s, 'vitality') * 10 * (1 + mods.maxHpPct / 100)) + mods.maxHp;
}

export function combatLevel(s: PlayerState): number {
  const melee = lvl(s, 'vanguard') + lvl(s, 'might');
  const best = Math.max(melee, 2 * lvl(s, 'marksmanship'), 2 * lvl(s, 'arcana'));
  return Math.floor((1.3 * best + lvl(s, 'bulwark') + lvl(s, 'vitality')) / 4);
}

// ============================================================ new game
/** The Phase 3 starter pouch: Blank Runestones, Verdant Charms and a few Spirit Shards. */
export function grantPhase3Starter(s: PlayerState) {
  for (const st of PHASE3_STARTER) addItem(s, st.item, st.qty);
  s.contentPhase = 3;
}

export function newPlayer(now = Date.now()): PlayerState {
  const skills = {} as PlayerState['skills'];
  for (const id of SKILL_IDS) skills[id] = { xp: XP_TABLE[SKILLS[id].startLevel ?? 1] };
  const s: PlayerState = {
    version: 1, createdAt: now, lastSeen: now, tick: 0, rng: (now ^ 0x9E3779B9) | 0,
    skills, gc: 25, bountyMarks: 0,
    vault: { hearth_bread: 12, teleport_stone: 1, vial_of_water: 100 },
    equipment: { weapon: 'bronze_shortsword', offhand: null, head: null, body: null, legs: null, amulet: null, ring: null, ammo: null },
    toolbelt: { hatchet: 'bronze_hatchet', pickaxe: 'bronze_pickaxe', mattock: 'bronze_mattock', rod: 'ash_rod', harpoon: null, pouch: null, rig: null }, bait: null,
    familiar: null, familiarAuto: true, contentPhase: 2,
    log: {}, capes: { completionist: false, trimmed: false },
    sky: { crew: [], tavern: [], ships: [], board: [], boardAt: 0, nextId: 1, chimes: 0, distance: 0, fragments: {}, blueprints: {}, stories: {}, lifeboat: false, started: false, pocket: { id: null, on: true }, charge: {} },
    trails: { active: null, done: {}, points: 0, perks: {}, outfit: 0, dye: {}, starter: true },
    ranch: { plots: [], pens: [], totems: [null, null], beans: 0, perks: {}, starter: false },
    sanctum: { tiers: {}, workers: {}, clock: 0, rested: 0, architect: false }, playerName: 'Wanderer', selectedTitleId: null,
    settings: { mute: false, sfx: 60, tickChime: false, milestoneChime: true, tierBorders: true, density: 'comfortable', rolls: 'full', welcome: true, named: false, catSkilling: true, catCombat: true, catFanfare: true, juice: true, art: true, hotkeys: true },
    augments: {}, charge: 0, autoSiphon: true, offSiphon: { ticks: 0, n: 0 }, runic: { tokens: 0, earned: 0, ticks: 0, rng: (now ^ 0x5EED7041) | 0 }, shop: {}, machine: { mode: 'off', item: null, progress: 0 }, aetherCache: false, completionist: false,
    hp: 100, focus: 0, stamina: STAMINA_MAX, breathCd: 0,
    activity: null, buffs: [], warmth: { ticks: 0, pct: 0 }, surge: null, gather: { forestry: { groves: {} } },
    combat: { bar: ['second_wind'], autoEatPct: 45, useTeleport: true, teleportPct: 20, autoPotions: [], trainMelee: 'balanced', trainRanged: 'marksmanship', trainMagic: 'arcana', bountyAuto: false },
    bountyTask: null,
    relics: { unlocked: [], slotted: [null, null, null, null, null] },
    stats: { kills: {}, deaths: 0, teleports: 0, tasksDone: 0, actions: 0, burnt: 0 },
    view: 'skill:forestry',
  };
  grantPhase3Starter(s);
  s.contentPhase = 4;
  for (const [id, n] of RANCH_STARTER) addItem(s, id, n);
  addItem(s, clueId('easy'), 2);
  s.ranch.starter = true;
  return s;
}
