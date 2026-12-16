// Headless balance + integrity harness. Run: bun tools/sim.ts
import { ABILITY_LIST } from '../src/data/abilities';
import { ACTION_LIST, ACTIONS, BUFFS, CATALYST_REFUND, POTIONS, VESSELS, vesselOf, METALS, TIMBERS, AETHER_CACHE, BUY_MARKUP, CHARGE_DRAIN, FAMILIAR_LIST, FISH, ITEM_LIST, ITEMS, MILESTONES, PERK_LIST, RUNES, SIPHON_XP } from '../src/data/content';
import { ALCHEMY_RATE, augment, installGizmo, ITEM_MAX_XP, itemLevel, rankOdds, setMachine, siphon } from '../src/engine/aether';
import { BOSSES, CREATURES, MONSTER_LIST, MONSTERS } from '../src/data/monsters';
import { abilityUnlocked, playerStats, startCombat } from '../src/engine/combat';
import { addItem, addXp, removeItem, collectMods, combatLevel, count, ctx, hasBuff, lvl, maxHp, newPlayer, skillUnlocked, XP_TABLE, xpFactor } from '../src/engine/core';
import { deserialize, migrationNotes, equip, openItem, sell, serialize, simulateOffline, summon, tick } from '../src/engine/game';
import { mapId } from '../src/engine/migrate';
import { actionSpeed, burnChance, chopBonus, chopChance, groveStanding, groveState, ratesFor, runeMult, startAction } from '../src/engine/skilling';
import { BOSS_PARTS, BOSS_GATED } from '../src/data/pace';
import type { ActionDefinition } from '../src/types';
import { offlineSiphonShare } from '../src/data/pace';
import { BESTIARY, BLESSING, INTEL, intelRank, LOG_TABS, LOG_TOTAL, oddsText } from '../src/data/codex';
import { BOSS_ROWS, REALMS, ROSTER, SUPERIOR } from '../src/data/realms';
import { backfillLog, capeProgress, checkCapes, logCount } from '../src/engine/codex';
import { assignBounty, enemyMaxHp, enemyNow } from '../src/engine/combat';
import fs from 'fs';
import { casketId, clueId, FORTUNATE, MEGA_IDS, TRAIL_SHOP, TRAIL_TIERS } from '../src/data/trails';
import { activeStep, buyTrail, claimStep, combineMaster, downgrade, openCasket, openClue, pressRune, rollStep, stepText, verifyGear } from '../src/engine/trails';
import { LOG_REQUIRED } from '../src/data/codex';
import { GREENFINGER, grimy, HERB_IDS, PLOT_LEVELS, plotsAt, RANCH_SHOP, SEEDS, SPECIES, unchecked, unf } from '../src/data/ranch';
import { chainBlocker, chainRates, stepFor, workflow } from '../src/engine/skilling';
import { targetRate, PACED_SKILLS } from '../src/data/pace';
import { FORESTRY, groveRegrow, groveTrees, groveUptime, hatchetPower, levelFactor, rawChance, softCeiling, toolFactor } from '../src/data/forestry';
import { canBuy, isGatheringTool, REWARDS, SPOT } from '../src/data/content';
import { OPPORTUNITIES } from '../src/data/opportunities';
import { focusShare, focusSwings } from '../src/data/forestry';
import { TOKENS, tokenChance, tokenRollTicks, tokensPerHour } from '../src/data/tokens';
import { RANK_COSTS, SHOPS, UPGRADES, shopMods, shopTotal, FORESTERS_LODGE } from '../src/data/shops';
import { buyUpgrade, nextCost, rankOf, tokenTick, trainingTick } from '../src/engine/tokens';
import { milestoneXpPct } from '../src/engine/core';
import { seizeSurge, chopParts, chopBonusApplied, doubleChance, groveXp } from '../src/engine/skilling';
import { xpGlobal } from '../src/engine/core';
import { bonusTotal, effectiveChance, poolCap, groveUptime, groveRegrow, groveWindow } from '../src/data/forestry';
import { bench as topBench } from './balance/bench';
import { buy } from '../src/engine/game';
import { harvest, ripe } from '../src/engine/ranch';
import { LIVE_SKILLS, SKILLS } from '../src/data/skills';
import { buyRanch, collect, fill, harvestAll, house, plant, ranchReady, sellAnimal, setTotem, sizeRanch, sundrop } from '../src/engine/ranch';
import { BUILDINGS, fx, sanctumLevel, tierOf, WORKERS, TIERS } from '../src/data/sanctum';
import { plan, sanctumRun, upgrade } from '../src/engine/sanctum';
import { cleanName, fromSaveText, offlineCapTicks, stopActivity, toBase64 } from '../src/engine/game';
import { displayName, TITLES } from '../src/engine/titles';
import { relicSlots } from '../src/engine/core';
import { SKILL_IDS } from '../src/data/skills';
import { BLUEPRINTS, GOODS, SCRIM_TICKS, scrimOn, SCRIMS, SECTORS, SET_SLOTS, SUPERIOR_SETS } from '../src/data/skyport';
import { autoCrew, buyLifeboat, carve, collect as collectVoyage, hire, launch, makeSuperior, refreshTavern, sectorOf, setPocket, shipStats, sizeFleet, skyGate, skyOpen, successPct, upgradePart, voyageTicks } from '../src/engine/skyport';
import { catchBreath, mineEff, mineHit, mineParts, miningNow } from '../src/engine/skilling';
import { critChance as qCrit, GEODES, geodeWeights, PICKAXE_STATS, QUARRY, staminaEff } from '../src/data/quarrying';
import { STONEWRIGHTS_HALL } from '../src/data/shops';
import * as QC from './balance/quarrying';
import type { CombatStyle, PlayerState, SkillId } from '../src/types';

ctx.silent = true;
const k = (n: number) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
const pad = (v: unknown, n: number) => String(v).padEnd(n);
let failures = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failures++; console.log('  FAIL ' + msg); } };

// ---------------------------------------------------------------- 1. XP curve
console.log('== XP curve (RS3) ==');
console.log(`L2=${XP_TABLE[2]} L50=${XP_TABLE[50]} L99=${XP_TABLE[99]} L120=${XP_TABLE[120]}`);
check(XP_TABLE[2] === 83 && XP_TABLE[99] === 13034431 && XP_TABLE[120] === 104273167, 'XP table does not match RS3');

// ---------------------------------------------------------------- 2. arbitrage
console.log('== Exchange arbitrage ==');
/** Best-case yield per unit of input: Provisioning cape double portions, altar multi-runes at level 99. */
// …and a tier-5 Sanctum: +3 runes a stone with 35% of stones kept.
const bestYield = (a: (typeof ACTION_LIST)[number]) => (a.mode === 'cook' ? 1.1 : a.multi ? (Math.min(a.multi.max, 1 + Math.floor((99 - a.level) / a.multi.every)) + 3) / 0.65 : 1);
const memo: Record<string, number> = {};
function cost(id: string, depth = 0): number {
  if (memo[id] !== undefined) return memo[id];
  let c = ITEMS[id].buyable ? Math.ceil(ITEMS[id].value * BUY_MARKUP) : Infinity;
  if (depth < 6) for (const a of ACTION_LIST) {
    const out = a.outputs?.find(o => o.item === id);
    if (!out || !a.inputs || a.mode === 'gather') continue;
    c = Math.min(c, a.inputs.reduce((t, i) => t + cost(i.item, depth + 1) * i.qty, 0) / (out.qty * bestYield(a)));
  }
  return (memo[id] = c);
}
let worst = 0;
for (const a of ACTION_LIST) {
  if (!a.inputs || !a.outputs || a.mode === 'disassemble') continue;
  const inCost = a.inputs.reduce((t, i) => t + cost(i.item) * i.qty, 0);
  const outSell = a.outputs.reduce((t, o) => t + (ITEMS[o.item].noSell ? 0 : Math.floor(ITEMS[o.item].value * 1.1)) * o.qty, 0) * bestYield(a); // Merchant's Seal, cape double portions, multi-runes
  if (isFinite(inCost)) { worst = Math.max(worst, outSell / inCost); check(outSell <= inCost, `${a.id}: buy ${inCost} sell ${outSell}`); }
}
console.log(`worst sell/buy ratio with Merchant's Seal: ${worst.toFixed(3)} (must be <= 1)`);
console.log(`items: ${ITEM_LIST.length}, actions: ${ACTION_LIST.length}, creatures: ${CREATURES.length}, bosses: ${BOSSES.length}, abilities: ${ABILITY_LIST.length}`);
for (const a of ACTION_LIST) for (const i of [...(a.inputs ?? []), ...(a.outputs ?? []), ...(a.drops ?? [])]) check(!!ITEMS[i.item], `${a.id} references missing item ${i.item}`);
for (const m of Object.values(MONSTERS)) for (const d of m.drops) check(!!ITEMS[d.item], `${m.id} drops missing item ${d.item}`);

// ---------------------------------------------------------------- helpers
function setLevels(s: PlayerState, levels: Partial<Record<SkillId, number>>) { for (const id in levels) s.skills[id as SkillId].xp = XP_TABLE[levels[id as SkillId]!]; }
/** Superior fleet gear is left out of the baseline fighter so the pace lock still measures craftable gear; the Skyport line reports what it adds. */
let allowFleet = false;
function bestGear(s: PlayerState, style: CombatStyle, shield = false) {
  const can = (id: string) => { const e = ITEMS[id].equip!; return Object.entries(e.reqs).every(([sk, l]) => lvl(s, sk as SkillId) >= l!); };
  const boss = new Set(['emberbrand', 'warden_bulwark', 'veilpiercer', 'loomstaff', 'tyrant_fang', 'hunters_sigil', ...(allowFleet ? [] : SUPERIOR_SETS.flatMap(x => SET_SLOTS.map(sl => `superior_${x.id}_${sl}`)))]);
  const pickBest = (f: (id: string) => boolean, score: (id: string) => number) => {
    const c = ITEM_LIST.filter(i => i.equip && !boss.has(i.id) && f(i.id) && can(i.id)).sort((a, b) => score(b.id) - score(a.id))[0];
    if (c) { addItem(s, c.id, 1); const err = equip(s, c.id); if (err) throw new Error(err); }
  };
  const wScore = (id: string) => { const w = ITEMS[id].equip!.weapon!; return w.dice.n * (w.dice.d + 1) / 2 + w.bonus * 2; };
  pickBest(id => ITEMS[id].equip!.weapon?.style === style && (style !== 'melee' || ITEMS[id].equip!.weapon!.twoHanded !== shield), wScore);
  for (const slot of ['head', 'body', 'legs'] as const) pickBest(id => ITEMS[id].equip!.slot === slot && ITEMS[id].equip!.armorStyle === style, id => ITEMS[id].tier * 10 + (ITEMS[id].equip!.ac ?? 0));
  if (shield) pickBest(id => ITEMS[id].equip!.slot === 'offhand', id => ITEMS[id].tier);
  if (style === 'magic') for (const r of RUNES) addItem(s, r.id + '_rune', 1e7);
  if (style === 'ranged') { const arrows = ITEM_LIST.filter(i => i.equip?.slot === 'ammo' && can(i.id)).sort((a, b) => b.tier - a.tier)[0]; addItem(s, arrows.id, 1e7); equip(s, arrows.id); }
  s.combat.bar = ABILITY_LIST.filter(a => (a.style === style || a.style === 'any') && abilityUnlocked(s, a) && (a.requires !== 'shield' || shield)).sort((a, b) => b.level - a.level).slice(0, 6).map(a => a.id);
}
function fighter(level: number, style: CombatStyle, shield = false, seed = 7): PlayerState {
  const s = newPlayer(1);
  s.rng = seed;
  const L = Math.min(99, level);
  setLevels(s, { vanguard: L, might: L, bulwark: L, marksmanship: L, arcana: L, vitality: Math.max(10, L), bounty: 99 });
  s.equipment.weapon = null;
  bestGear(s, style, shield);
  s.hp = maxHp(s);
  return s;
}
const FOOD = (L: number) => (L < 15 ? 'hearth_bread' : L < 35 ? 'smoked_trout' : L < 55 ? 'venison_pie' : L < 75 ? 'spiced_stew' : 'wyrmfeast_platter');

// ---------------------------------------------------------------- 3. skilling
console.log('\n== Gathering / artisan rates (at requirement, on-tier tool  |  at 99, Sunforged tool) ==');
for (const skill of ['forestry', 'quarrying', 'angling', 'pyromancy', 'provisioning', 'runecrafting', 'soulbinding', 'relicLore', 'apothecary'] as SkillId[]) {
  for (const a of ACTION_LIST.filter(x => x.skill === skill && (x.mode !== 'restore')).sort((x, y) => x.level - y.level)) {
    if (a.group === 'Brew' || a.group === 'Feasts' || a.group === 'Ward Scrolls' || a.group === 'Scrolls') continue;
    const mk = (L: number) => {
      const s = newPlayer(1); setLevels(s, { [skill]: L } as any);
      const tools = ITEM_LIST.filter(i => i.tool && i.tool.slot === a.toolSlot && i.tool.level <= L).sort((x, y) => y.tier - x.tier)[0];
      if (tools) s.toolbelt[a.toolSlot!] = tools.id;
      if (a.mode === 'imbue') s.toolbelt.pouch = ITEM_LIST.filter(i => i.tool?.slot === 'pouch' && i.tool.level <= L).sort((x, y) => y.tier - x.tier)[0]?.id ?? null;
      return ratesFor(s, a);
    };
    const lo = mk(a.level), hi = mk(99);
    console.log(`${pad(skill, 10)} ${pad(a.name, 22)} L${pad(a.level, 3)} ${pad(k(lo.xpHr) + ' xp/h', 13)} ${pad(k(lo.gcHr) + ' gc/h', 13)} | ${pad(k(hi.xpHr) + ' xp/h', 13)} ${k(hi.gcHr)} gc/h`);
  }
}
console.log('-- artisan (materials on hand) --');
for (const id of ['make_bronze_bar', 'make_bronze_cuirass', 'make_steel_cuirass', 'make_runesteel_cuirass', 'make_sunforged_cuirass', 'make_sunforged_arrows', 'make_starwood_shortbow', 'make_supreme_warlord', 'make_warden_idol', 'make_monolith_keystone']) {
  const a = ACTIONS[id]; const s = newPlayer(1); const r = ratesFor(s, a);
  console.log(`${pad(a.skill, 10)} ${pad(a.name, 26)} L${pad(a.level, 3)} ${pad(k(r.xpHr) + ' xp/h', 13)} ${k(r.gcHr)} gc/h`);
}
// Relic Lore full loop: excavate until a relic, restore it.
for (const site of ['barrow', 'scriptorium', 'foundry', 'observatory', 'crater']) {
  const dig = ACTIONS['dig_' + site]; const s = newPlayer(1); setLevels(s, { relicLore: dig.level });
  const r = ratesFor(s, dig); const relicsHr = r.perHour * 0.06;
  const restore = ACTION_LIST.find(a => a.mode === 'restore' && a.level === dig.level + 2)!;
  console.log(`relicLore  loop ${pad(dig.name, 22)} L${pad(dig.level, 3)} ${k(r.xpHr + relicsHr * restore.xp)} xp/h incl. ${relicsHr.toFixed(1)} restorations/h`);
}

// ---------------------------------------------------------------- 4. combat
console.log('\n== Combat: on-level fighter, best craftable gear, 6h sim ==');
console.log(pad('monster', 20) + pad('L', 4) + pad('style', 8) + pad('vs', 8) + pad('kills/h', 9) + pad('xp/h', 9) + pad('gc/h', 9) + pad('food/h', 8) + 'food cost/h');
function runCombat(monId: string, style: CombatStyle, level: number, ticks = 36000, shield = false) {
  const mon = MONSTERS[monId];
  const s = fighter(level, style, shield);
  const food = FOOD(level);
  addItem(s, food, 1e7); addItem(s, 'teleport_stone', 0);
  s.combat.useTeleport = false; s.combat.autoEatPct = 50;
  const xp0 = Object.values(s.skills).reduce((t, x) => t + x.xp, 0), f0 = count(s, food);
  const vault0 = { ...s.vault };
  startCombat(s, monId);
  let deaths = 0;
  for (let i = 0; i < ticks; i++) { tick(s); if (!s.activity) { deaths++; startCombat(s, monId); } }
  const hours = ticks * 0.6 / 3600;
  const xp = Object.values(s.skills).reduce((t, x) => t + x.xp, 0) - xp0;
  let loot = s.gc - 25;
  for (const id in s.vault) if (id !== food && !ITEMS[id].equip?.slot?.includes('ammo')) loot += ((s.vault[id] ?? 0) - (vault0[id] ?? 0)) * ITEMS[id].value;
  const eaten = f0 - count(s, food);
  return { kills: (s.stats.kills[monId] ?? 0) / hours, xp: xp / hours, gc: loot / hours, food: eaten / hours, foodCost: eaten * ITEMS[food].value * BUY_MARKUP / hours, deaths };
}
const counter: Record<CombatStyle, CombatStyle> = { ranged: 'melee', magic: 'ranged', melee: 'magic' };
for (const m of CREATURES) {
  for (const style of [counter[m.style], m.style] as CombatStyle[]) {
    const r = runCombat(m.id, style, m.level);
    console.log(pad(m.name, 20) + pad(m.level, 4) + pad(m.style, 8) + pad(style, 8) + pad(r.kills.toFixed(0), 9) + pad(k(r.xp), 9) + pad(k(r.gc), 9) + pad(r.food.toFixed(0), 8) + k(r.foodCost) + (r.deaths ? `  deaths:${r.deaths}` : ''));
  }
}

// ---------------------------------------------------------------- 5. bosses
console.log('\n== Bosses: 40 attempts each, 300 food ==');
function bossRun(bossId: string, level: number, style: CombatStyle, potions: string[], shield: boolean, extra: string[] = [], setup?: (s: PlayerState) => void): number {
  let wins = 0, turns = 0, foodUsed = 0;
  for (let n = 0; n < 40; n++) {
    const s = fighter(level, style, shield, 1000 + n * 77);
    for (const id of extra) { addItem(s, id, 1); equip(s, id); }
    const food = FOOD(level);
    addItem(s, food, 300);
    for (const p of potions) addItem(s, p, 50);
    s.combat.autoPotions = [...potions]; s.combat.useTeleport = false; s.combat.autoEatPct = 60;
    if (setup) setup(s);
    s.hp = maxHp(s);
    startCombat(s, bossId);
    for (let i = 0; i < 9000 && s.activity && !s.stats.kills[bossId]; i++) tick(s);
    if (s.stats.kills[bossId]) { wins++; turns += (s.tick / 4); foodUsed += 300 - count(s, food); }
  }
  const st = playerStats(fighter(level, style, shield));
  console.log(`${pad(MONSTERS[bossId].name, 20)} L${pad(level, 3)} ${pad(style + (shield ? '+shield' : ''), 14)} ${pad(potions.join(',') || 'no potions', 44)} wins ${pad(wins + '/40', 6)} ${wins ? `avg ${(turns / wins * 2.4 / 60).toFixed(1)} min, ${(foodUsed / wins).toFixed(0)} food` : ''}  [AC ${st.ac}, +${st.toHit}, HP ${st.maxHp}]`);
  return wins;
}
bossRun('old_mossjaw', 45, 'magic', [], false);
bossRun('old_mossjaw', 45, 'magic', ['antivenom_ward'], false);
bossRun('old_mossjaw', 50, 'melee', ['antivenom_ward'], true);
bossRun('old_mossjaw', 35, 'magic', ['antivenom_ward'], false);
bossRun('korvax', 80, 'melee', [], true);
bossRun('korvax', 80, 'melee', ['dragonfire_shield'], true);
bossRun('korvax', 85, 'magic', ['dragonfire_shield', 'supreme_warlord'], false);
bossRun('korvax', 70, 'melee', ['dragonfire_shield'], true);
bossRun('vespera', 99, 'ranged', [], false);
bossRun('vespera', 99, 'ranged', ['dragonfire_shield', 'elder_sovereign'], false);
bossRun('vespera', 99, 'melee', ['dragonfire_shield', 'elder_sovereign'], true);
bossRun('vespera', 90, 'ranged', ['dragonfire_shield', 'supreme_warlord'], false);

// ---------------------------------------------------------------- 6. offline + save
console.log('\n== Offline batch + determinism + save round-trip ==');
{
  const s = fighter(60, 'melee'); addItem(s, 'spiced_stew', 400); addItem(s, 'teleport_stone', 1); s.combat.useTeleport = true;
  startCombat(s, 'ironclad_gargoyle');
  const copy = deserialize(serialize(s));
  const t0 = performance.now();
  const sum = simulateOffline(s, 14 * 3600 * 1000);
  const ms = performance.now() - t0;
  console.log(`12h combat offline: ${ms.toFixed(0)} ms, capped=${sum.capped}, kills=${sum.kills}, gc=${k(sum.gc)}, teleported=${sum.teleported}, died=${sum.died}, stew used=${-(sum.items.spiced_stew ?? 0)}`);
  const sum2 = simulateOffline(copy, 14 * 3600 * 1000);
  check(serialize({ ...s, lastSeen: 0 }) === serialize({ ...copy, lastSeen: 0 }), 'same seed + same inputs must give identical state');
  console.log(`deterministic replay identical: ${sum.kills === sum2.kills && s.gc === copy.gc && s.rng === copy.rng}`);
  check(sum.capped && sum.simulatedTicks === 72000, 'offline cap');

  const w = newPlayer(1); startAction(w, 'chop_ash');
  const t1 = performance.now(); const ws = simulateOffline(w, 12 * 3600 * 1000);
  console.log(`12h Ash felling from level 1: ${(performance.now() - t1).toFixed(0)} ms → Forestry ${lvl(w, 'forestry')}, ${ws.items.ash_log} logs, ${ws.items.runic_nest ?? 0} nests`);
  const p = newPlayer(1); addItem(p, 'ash_log', 50); startAction(p, 'burn_ash');
  const ps = simulateOffline(p, 3600 * 1000);
  console.log(`burn 50 Ash then idle: stopped="${ps.stoppedReason}", Pyromancy ${lvl(p, 'pyromancy')}, ash=${p.vault.fine_ash}, warmth left ${p.warmth.ticks}`);
  check(ps.stoppedReason === 'Out of Ash Log', 'craft should stop when inputs run out');
  console.log(`starter combat level: ${combatLevel(newPlayer(1))}, maxed: ${combatLevel(fighter(99, 'melee'))}`);
}
// ---------------------------------------------------------------- 7. Phase 2: Angling + Provisioning
console.log('\n== Cooked-food economy (best case: Provisioning 99, no burns, 10% double portions, Merchant\'s Seal) ==');
console.log(pad('fish', 20) + pad('raw sell', 10) + pad('raw buy', 9) + pad('cooked sell', 13) + pad('heal', 6) + pad('GC/HP', 7) + pad('cook margin/h', 15) + 'fishing gc/h @99');
for (const f of FISH) {
  const raw = ITEMS[f.id], cooked = ITEMS['cooked_' + f.id];
  const rawBuy = Math.ceil(raw.value * BUY_MARKUP);
  const cookedSell = Math.floor(cooked.value * 1.1) * 1.1; // seal, then expected double portions
  check(cookedSell <= rawBuy, `${cooked.name}: sells ${cookedSell} but raw costs only ${rawBuy}`);
  const p = newPlayer(1); setLevels(p, { angling: 99, provisioning: 99 });
  const best = ITEM_LIST.filter(i => i.tool?.slot === f.tool).sort((a, b) => b.tier - a.tier)[0]; p.toolbelt[f.tool] = best.id;
  const fishGc = ratesFor(p, ACTIONS['fish_' + f.id]).gcHr;
  const cookMargin = ratesFor(p, ACTIONS['make_cooked_' + f.id]).gcHr; // value added per hour spent cooking instead of fishing
  check(cookMargin <= fishGc, `${cooked.name}: cooking to sell (${k(cookMargin)}/h) beats fishing (${k(fishGc)}/h)`);
  check(cooked.value <= Math.floor(raw.value * 1.06), `${cooked.name} is worth more than raw + 6%`);
  console.log(pad(f.name, 20) + pad(raw.value, 10) + pad(rawBuy, 9) + pad(cookedSell.toFixed(1), 13) + pad(f.heal, 6) + pad((cooked.value / f.heal).toFixed(2), 7) + pad(k(cookMargin), 15) + k(fishGc));
}
for (const a of ACTION_LIST.filter(x => x.group === 'Feasts')) {
  const feast = ITEMS[a.outputs![0].item];
  const inVal = a.inputs!.reduce((t, i) => t + ITEMS[i.item].value * i.qty, 0);
  check(feast.value <= inVal, `${feast.name} worth ${feast.value} > ingredients ${inVal}`);
  check(!!feast.food?.buff && !!feast.food.heal, `${feast.name} must be food with a buff`);
}
console.log('feasts are valued at exactly their ingredients: ' + ACTION_LIST.filter(x => x.group === 'Feasts').map(a => `${ITEMS[a.outputs![0].item].name} ${ITEMS[a.outputs![0].item].value}`).join(', '));

console.log('\n== Burn chance for Cooked Swordfish (requirement 40) ==');
{
  const row = (label: string, prep: (s: PlayerState) => void) => {
    const out = [40, 45, 50, 55, 60, 65, 70, 99].map(L => { const s = newPlayer(1); setLevels(s, { provisioning: L }); prep(s); return `L${L}: ${(burnChance(s, ACTIONS.make_cooked_swordfish) * 100).toFixed(0)}%`; });
    console.log(pad(label, 16) + out.join('  '));
  };
  row('cold hearth', () => {});
  row('warm hearth', s => { s.warmth = { ticks: 500, pct: 2 }; });
  const s70 = newPlayer(1); setLevels(s70, { provisioning: 76 }); check(burnChance(s70, ACTIONS.make_cooked_swordfish) === 0, 'burn must reach 0% at requirement + 30');
  const s99 = newPlayer(1); setLevels(s99, { provisioning: 99 }); check(burnChance(s99, ACTIONS.make_cooked_starlight_leviathan) === 0, 'cape: zero burn on every recipe');
  const warm = newPlayer(1); warm.warmth = { ticks: 500, pct: 2 }; const cold = newPlayer(1);
  const rw = ratesFor(warm, ACTIONS.make_cooked_minnow), rc = ratesFor(cold, ACTIONS.make_cooked_minnow);
  console.log(`Pyromancy synergy at level 1: burn ${(rc.burn * 100).toFixed(0)}% → ${(rw.burn * 100).toFixed(0)}%, XP/hr ${k(rc.xpHr)} → ${k(rw.xpHr)} (includes +2% warmth)`);
  check(Math.abs(rc.burn - rw.burn - 0.05) < 1e-9, 'warmth must cut burn chance by 5 points');
}

console.log('\n== Phase 2 pipeline: catch → cook → fight, all through the offline simulator ==');
{
  // 1. Six hours of Stormfin fishing at Angling 55 with an Astral harpoon and grubs.
  const s = fighter(60, 'melee');
  setLevels(s, { angling: 60, provisioning: 60 });
  s.toolbelt.harpoon = 'runesteel_harpoon'; addItem(s, 'marsh_grubs', 5000); s.bait = 'marsh_grubs';
  check(startAction(s, 'fish_monkfish') === null, 'should be able to fish stormfin');
  const fishSum = simulateOffline(s, 6 * 3600 * 1000);
  const caught = fishSum.items.monkfish ?? 0;
  console.log(`6h Stormfin: ${caught} raw (${k(fishSum.xp.angling ?? 0)} Angling XP, ${fishSum.items.sunken_casket ?? 0} caskets, ${fishSum.items.pearl_fragment ?? 0} pearls, grubs used ${-(fishSum.items.marsh_grubs ?? 0)}) → Angling ${lvl(s, 'angling')}`);
  s.activity = null;
  // 2. Cook the lot (some burn at 5 levels over the requirement).
  startAction(s, 'make_cooked_monkfish');
  const cookSum = simulateOffline(s, 5 * 3600 * 1000);
  const cooked = count(s, 'cooked_monkfish');
  console.log(`cooked ${cooked} of ${caught} (${s.stats.burnt} burnt = ${(s.stats.burnt / caught * 100).toFixed(0)}%), stopped="${cookSum.stoppedReason}", Provisioning ${lvl(s, 'provisioning')}`);
  check(cooked + s.stats.burnt >= caught && cooked > 0, 'every raw fish should be cooked or burnt');
  // 3. Make feasts from bought bass, then fight for 12 hours on home-cooked food only.
  addItem(s, 'cooked_lobster', 120); addItem(s, 'sunpetal', 60); addItem(s, 'hearth_salt', 120); addItem(s, 'pressed_oil', 60);
  startAction(s, 'make_saltcrust_bass'); simulateOffline(s, 1200 * 1000);
  const feasts = count(s, 'saltcrust_bass');
  for (const id of Object.keys(s.vault)) if (ITEMS[id].food && !id.startsWith('cooked_monkfish') && id !== 'saltcrust_bass') delete s.vault[id];
  s.combat.autoPotions = ['saltcrust_bass']; s.combat.useTeleport = true; addItem(s, 'teleport_stone', 1); s.combat.autoEatPct = 50; s.hp = maxHp(s);
  const acBefore = playerStats(s).ac;
  startCombat(s, 'ironclad_gargoyle');
  const sum = simulateOffline(s, 12 * 3600 * 1000);
  console.log(`12h vs Ironclad Gargoyle on cooked Stormfin: kills=${sum.kills}, rations eaten=${-(sum.items.cooked_monkfish ?? 0)} of ${cooked}, feasts eaten=${feasts - count(s, 'saltcrust_bass')} of ${feasts}, died=${sum.died}, teleported=${sum.teleported}, still fighting=${s.activity?.kind === 'combat'}`);
  check(!sum.died, 'should not die with home-cooked rations and a teleport stone');
  check(sum.kills > 500 && (sum.items.cooked_monkfish ?? 0) < 0, 'auto-eat must consume cooked fish offline');
  // Provisioning passed 75 while cooking, so Banquet Master stretches each Feast to 22.5 minutes: 12 h / 22.5 min = 32.
  check(feasts - count(s, 'saltcrust_bass') === (lvl(s, 'provisioning') >= 75 ? 32 : 48), 'feasts should be re-eaten each time the buff lapses offline');
  const fed = fighter(60, 'melee'); addItem(fed, 'saltcrust_bass', 1); fed.combat.autoPotions = ['saltcrust_bass']; startCombat(fed, 'ironclad_gargoyle'); for (let i = 0; i < 8; i++) tick(fed);
  check(hasBuff(fed, 'feast_saltcrust_bass') && playerStats(fed).ac === acBefore + 2, 'Saltcrust Bass must grant +2 AC');
  console.log(`feast buff in combat: AC ${acBefore} → ${playerStats(fed).ac} with Ironhide`);
}
{
  // Feasts are never spent by auto-eat as plain healing.
  const s = fighter(60, 'melee'); addItem(s, 'leviathan_sunfeast', 5); s.combat.useTeleport = false; s.hp = 50;
  startCombat(s, 'barrow_rat'); for (let i = 0; i < 200; i++) tick(s);
  check(count(s, 'leviathan_sunfeast') === 5, 'auto-eat must not eat Feasts that are not on the auto-consume list');
  // Sunfeast: +120 max HP, +2 AC, +1d6; Banquet Master extends it by 50%.
  const b = fighter(60, 'melee'); const hp0 = maxHp(b); setLevels(b, { provisioning: 75 }); addItem(b, 'leviathan_sunfeast', 1); b.hp = 10;
  check(maxHp(b) === hp0, 'provisioning level must not change HP');
  // (eating is a player command in the UI; here via the auto list)
  b.combat.autoPotions = ['leviathan_sunfeast']; startCombat(b, 'barrow_rat'); for (let i = 0; i < 4; i++) tick(b);
  const buff = b.buffs.find(x => x.id === 'feast_leviathan_sunfeast');
  console.log(`Sunfeast: max HP ${hp0} → ${maxHp(b)}, buff ${buff?.ticks} ticks left (Banquet Master: 2250), extra dice ${JSON.stringify(playerStats(b).extraDice)}`);
  check(maxHp(b) === hp0 + 120 && !!buff && buff.ticks > 2200, 'Sunfeast buff values');
  // Second Helpings: +10% healing.
  const h = newPlayer(1); setLevels(h, { provisioning: 50, vitality: 50 }); h.hp = 10; addItem(h, 'cooked_swordfish', 1);
  check(collectMods(h).foodHealPct === 10, 'Second Helpings milestone');
  // Skillcapes: granted once at 99.
  const c = newPlayer(1); c.skills.angling.xp = XP_TABLE[99] - 10; addXp(c, 'angling', 100, 1); addXp(c, 'angling', 100, 1);
  check(count(c, 'angling_cape') === 1 && collectMods(c).frenzyMult === 0.5 && collectMods(c).doubleCatchPct === 5 && collectMods(c).baitSavePct === 0, 'Angling cape: +50% Frenzy frequency and 5% extra fish, bait is no longer free');
  const pc = newPlayer(1); setLevels(pc, { provisioning: 99 }); addItem(pc, 'starlight_leviathan', 2000); startAction(pc, 'make_cooked_starlight_leviathan'); simulateOffline(pc, 3600 * 1000);
  console.log(`Provisioning 99 cape: 2000 raw Leviathan → ${count(pc, 'cooked_starlight_leviathan')} cooked, ${pc.stats.burnt} burnt (expect ≈2200, 0)`);
  check(pc.stats.burnt === 0 && count(pc, 'cooked_starlight_leviathan') > 2100, 'cape: no burns, ~10% double portions');
  // Caskets and old saves.
  const o = newPlayer(1); addItem(o, 'sunken_casket', 200); let gc0 = o.gc; for (let i = 0; i < 200; i++) openItem(o, 'sunken_casket');
  const loot = Object.keys(o.vault).reduce((t, id) => t + ITEMS[id].value * o.vault[id], 0) - ITEMS.hearth_bread.value * 12 - ITEMS.teleport_stone.value;
  console.log(`200 Sunken Caskets: avg ${(o.gc - gc0) / 200} GC + ${(loot / 200).toFixed(0)} GC of loot each (sells unopened for ${ITEMS.sunken_casket.value})`);
  const old = JSON.parse(serialize(newPlayer(1))); delete old.bait; delete old.toolbelt.rod; delete old.toolbelt.harpoon; delete old.stats.burnt; old.skills.angling = undefined; old.vault.spiced_stew = 9;
  const migrated = deserialize(JSON.stringify(old));
  check(migrated.toolbelt.rod === 'ash_rod' && migrated.bait === null && migrated.stats.burnt === 0 && lvl(migrated, 'angling') === 1 && migrated.vault.spiced_stew === 9, 'Phase 1 saves must load with a starter rod');
  console.log(`Phase 1 save migration: rod=${migrated.toolbelt.rod}, harpoon=${migrated.toolbelt.harpoon}, Angling ${lvl(migrated, 'angling')}, vault kept`);
  console.log(`milestones: ${MILESTONES.length}, total level cap ${16 * 99}`);
}
// ---------------------------------------------------------------- 8. Phase 3: Runecrafting + Soulbinding
console.log('\n== Rune economy: one Blank Runestone bought on the Exchange vs the runes it yields at Runecrafting 99 (Merchant\'s Seal) ==');
{
  const stoneBuy = Math.ceil(ITEMS.blank_runestone.value * BUY_MARKUP);
  console.log(pad('altar', 16) + pad('lvl', 5) + pad('runes/stone @req', 18) + pad('@99', 5) + pad('rune value', 12) + pad('sell @99', 10) + 'stone costs');
  for (const r of RUNES) {
    const a = ACTIONS['imbue_' + r.id]; const s = newPlayer(1); setLevels(s, { runecrafting: 99 }); const lo = newPlayer(1); setLevels(lo, { runecrafting: r.level });
    const m = runeMult(s, a), sell = m * Math.floor(ITEMS[r.id + '_rune'].value * 1.1);
    check(sell <= stoneBuy, `${r.name}: ${m} runes sell for ${sell} but a stone costs ${stoneBuy}`);
    check(!ITEMS[r.id + '_rune'].buyable, 'runes must not be sold by the Exchange');
    console.log(pad(r.name, 16) + pad(r.level, 5) + pad(runeMult(lo, a), 18) + pad(m, 5) + pad(ITEMS[r.id + '_rune'].value, 12) + pad(sell, 10) + stoneBuy);
  }
  for (const f of FAMILIAR_LIST) {
    const bind = ACTIONS['make_' + f.pouch]; const inVal = bind.inputs!.reduce((t, i) => t + ITEMS[i.item].value * i.qty, 0);
    check(ITEMS[f.pouch].value * 2 <= inVal && !ITEMS[f.pouch].buyable, `${f.name} Pouch must resell for at most half its ingredients`);
    if (f.scroll) check(ITEMS[f.scroll.item].value * 25 <= ITEMS[f.pouch].value * 1.06 + 1, `${f.scroll.name} Scrolls worth more than their pouch`);
  }
  for (const it of ITEM_LIST) if (['rune', 'charm', 'pouch', 'scroll'].includes(it.category) && it.id !== 'blank_runestone' && it.id !== 'runic_catalyst') check(!it.buyable, `${it.name} must not be buyable`);
  console.log('familiar pouches resell at half their ingredients: ' + FAMILIAR_LIST.map(f => `${f.name} ${ITEMS[f.pouch].value}`).join(', '));
}

console.log('\n== Runecrafting and Soulbinding mechanics ==');
{
  const s = newPlayer(1); s.vault.blank_runestone = 1000; startAction(s, 'imbue_ember'); simulateOffline(s, 3600 * 1000);
  console.log(`level 1, no pouch: 1000 stones → ${count(s, 'ember_rune')} Ember Runes, Runecrafting ${lvl(s, 'runecrafting')} (multi-rune thresholds reached while levelling)`);
  const m = newPlayer(1); setLevels(m, { runecrafting: 99 }); m.vault.blank_runestone = 6000; m.toolbelt.pouch = 'giant_runic_pouch'; startAction(m, 'imbue_ember');
  for (let i = 0; i < 4; i++) tick(m);
  check(count(m, 'ember_rune') === 36 && count(m, 'blank_runestone') === 5994, `giant pouch at 99 should turn 6 stones into 36 runes in one action, got ${count(m, 'ember_rune')}`);
  console.log(`level 99 + Giant Runic Pouch: one action uses ${6000 - count(m, 'blank_runestone')} stones → ${count(m, 'ember_rune')} Ember Runes`);

  const sb = newPlayer(1); setLevels(sb, { soulbinding: 99 }); addItem(sb, 'abyssal_charm', 1000); addItem(sb, 'spirit_shard', 200000); addItem(sb, 'starwood_log', 4000);
  startAction(sb, 'make_aether_phoenix_pouch'); simulateOffline(sb, 2 * 3600 * 1000);
  const made = count(sb, 'aether_phoenix_pouch'), used = 1000 - count(sb, 'abyssal_charm');
  console.log(`Soulbinding cape: ${made} Phoenix pouches used ${used} charms (${((1 - used / made) * 100).toFixed(0)}% kept; perk total is 25%)`);
  check(made > 500 && used / made > 0.34 && used / made < 0.46, 'charm refund should be about 60% at 99');

  // Familiar timer: fades when idle, renews while something is running.
  const f = newPlayer(1); addItem(f, 'glade_wisp_pouch', 3); check(summon(f, 'glade_wisp_pouch') === null, 'summon');
  const t0 = f.familiar!.ticks; const spd = (z: PlayerState) => actionSpeed(z, ACTIONS.chop_ash, collectMods(z)) * 1500, base = spd(newPlayer(1)), boosted = spd(f);   // actions an hour from speed alone (the rate preview also averages Felling Focus in)
  startAction(f, 'chop_ash'); simulateOffline(f, 130 * 60 * 1000);
  console.log(`Glade Wisp: ${t0} ticks a pouch, Forestry actions/hr ${base.toFixed(0)} → ${boosted.toFixed(0)}; after 130 min of felling ${count(f, 'glade_wisp_pouch')} of 2 spare pouches left, familiar ${f.familiar ? 'still out' : 'gone'}`);
  check(t0 === 6000 && Math.abs(boosted / base - 1.06) < 0.001 && count(f, 'glade_wisp_pouch') === 0 && !!f.familiar, 'skilling familiar should renew twice in 130 minutes');
  f.activity = null; simulateOffline(f, 3 * 3600 * 1000); check(f.familiar === null, 'familiar should fade while idle');
  const imp = newPlayer(1); const q0 = ratesFor(imp, ACTIONS.mine_copper_ore).perHour; imp.familiar = { id: 'forge_imp', ticks: 100 };
  check(ratesFor(imp, ACTIONS.mine_copper_ore).perHour > q0 * 1.03, 'Forge Imp should speed up Quarrying');
  const hound = newPlayer(1); hound.familiar = { id: 'relic_hound', ticks: 100 }; check(ratesFor(hound, ACTIONS.dig_barrow).gcHr > ratesFor(newPlayer(1), ACTIONS.dig_barrow).gcHr, 'Relic Hound should raise relic finds');
}
{
  // Combat familiars and Ward Scrolls.
  const run = (prep: (s: PlayerState) => void, mon = 'ironclad_gargoyle', level = 60, ticks = 12000) => {
    const s = fighter(level, 'melee'); addItem(s, 'spiced_stew', 5000); s.combat.useTeleport = false; setLevels(s, { soulbinding: 90 }); prep(s); s.hp = maxHp(s);
    startCombat(s, mon); for (let i = 0; i < ticks && s.activity; i++) tick(s); return s;
  };
  const plain = run(() => {}), wolf = run(s => { s.familiar = { id: 'dreadfang_wolf', ticks: 1e6 }; });
  console.log(`Dreadfang Wolf (Soulbinding 90, 2d8 bite): gargoyle kills in 2h ${plain.stats.kills.ironclad_gargoyle} → ${wolf.stats.kills.ironclad_gargoyle}`);
  check(wolf.stats.kills.ironclad_gargoyle > plain.stats.kills.ironclad_gargoyle * 1.05, 'the wolf bite should add damage');
  const bull = run(s => { s.familiar = { id: 'ironclad_bull', ticks: 1e6 }; });
  console.log(`Ironclad Bull: stews eaten in 2h ${5000 - count(plain, 'spiced_stew')} → ${5000 - count(bull, 'spiced_stew')}`);
  check(5000 - count(bull, 'spiced_stew') < (5000 - count(plain, 'spiced_stew')) * 0.85, 'the bull should stretch rations');
  const phoenix = run(s => { s.familiar = { id: 'aether_phoenix', ticks: 1e6 }; s.vault.spiced_stew = 0; }, 'sunscar_colossus', 60, 4000);
  const noPhoenix = run(s => { s.vault.spiced_stew = 0; }, 'sunscar_colossus', 60, 4000);
  console.log(`Aether Phoenix, no food vs Sunscar Colossus: survived ${phoenix.tick} ticks (revive used) vs ${noPhoenix.tick} without; deaths ${phoenix.stats.deaths}/${noPhoenix.stats.deaths}`);
  check(phoenix.tick > noPhoenix.tick * 1.3 && phoenix.stats.deaths === 1, 'phoenix regen and revive should extend survival');

  const shield = run(s => { addItem(s, 'scroll_shielding', 500); s.combat.autoPotions = ['scroll_shielding']; });
  console.log(`Scroll of Shielding armed: ${500 - count(shield, 'scroll_shielding')} hits turned aside in 2h, stews ${5000 - count(plain, 'spiced_stew')} → ${5000 - count(shield, 'spiced_stew')}`);
  check(count(shield, 'scroll_shielding') < 500 && count(shield, 'spiced_stew') > count(plain, 'spiced_stew'), 'shield scrolls should be spent and save food');
  const unarmed = run(s => { addItem(s, 'scroll_shielding', 500); }); check(count(unarmed, 'scroll_shielding') === 500, 'unarmed scrolls must not be spent');
  const absorb = run(s => { addItem(s, 'scroll_absorb_elements', 50); s.combat.autoPotions = ['scroll_absorb_elements']; }, 'korvax', 85, 3000);
  console.log(`Absorb Elements vs Korvax (85): ${50 - count(absorb, 'scroll_absorb_elements')} specials halved in ${absorb.stats.kills.korvax ?? 0} kill(s)`);
  check(count(absorb, 'scroll_absorb_elements') < 50, 'absorb elements should trigger on boss specials');
  const feather = run(s => { s.vault.spiced_stew = 0; addItem(s, 'scroll_feather_step', 1); s.combat.autoPotions = ['scroll_feather_step']; }, 'sunscar_colossus', 40, 4000);
  console.log(`Feather Step: level 40 vs Sunscar Colossus, no food → hp ${feather.hp <= 40 ? 'low' : 'regenerated'}, deaths ${feather.stats.deaths}, escapes ${feather.stats.teleports}, scroll left ${count(feather, 'scroll_feather_step')}`);
  check(feather.stats.deaths === 0 && feather.stats.teleports === 1 && count(feather, 'scroll_feather_step') === 0, 'feather step should replace death');
}

console.log('\n== 12-hour offline run: Arcana with rune spells + Soulbinding familiar ==');
{
  const s = fighter(88, 'magic');
  setLevels(s, { soulbinding: 60, runecrafting: 60 });
  for (const r of RUNES) delete s.vault[r.id + '_rune'];
  const stock: Record<string, number> = { ember_rune: 12000, tide_rune: 4000, astral_rune: 6000, void_rune: 6000, sunfire_rune: 3000 };
  for (const id in stock) addItem(s, id, stock[id]);
  s.combat.bar = ['sunfire_lance', 'void_chains', 'veil_lance', 'emberburst', 'tidal_mending', 'runic_surge'];
  addItem(s, 'dreadfang_wolf_pouch', 20); addItem(s, 'dreadfang_wolf_scroll', 1200); addItem(s, 'cooked_shark', 3000); addItem(s, 'teleport_stone', 1);
  s.combat.autoPotions = ['dreadfang_wolf_scroll']; s.combat.useTeleport = true; s.combat.autoEatPct = 55; s.hp = maxHp(s);
  check(summon(s, 'dreadfang_wolf_pouch') === null, 'summon wolf');
  const perPouch = s.familiar!.ticks;
  startCombat(s, 'sunscar_colossus');
  const copy = deserialize(serialize(s));
  const t0 = performance.now();
  const sum = simulateOffline(s, 12 * 3600 * 1000);
  const ms = performance.now() - t0;
  simulateOffline(copy, 12 * 3600 * 1000);
  const usedRunes = Object.keys(stock).map(id => `${ITEMS[id].name} ${stock[id] - count(s, id)}`).join(', ');
  const pouches = 19 - count(s, 'dreadfang_wolf_pouch');
  console.log(`${ms.toFixed(0)} ms · kills ${sum.kills} · XP ${k(Object.values(sum.xp).reduce((a, b) => a + b!, 0))} · GC ${k(sum.gc)} · died=${sum.died} teleported=${sum.teleported} still fighting=${s.activity?.kind === 'combat'}`);
  console.log(`runes spent: ${usedRunes}`);
  console.log(`familiar: ${perPouch} ticks a pouch (45 min, +10% from Kindred Spirit at Soulbinding 60), ${pouches} renewals in 72000 ticks (expected ${Math.floor(71999 / perPouch)}), wolf ${s.familiar ? 'still out with ' + s.familiar.ticks + ' ticks' : 'gone'}; Howl scrolls used ${1200 - count(s, 'dreadfang_wolf_scroll')}; rations eaten ${-(sum.items.cooked_shark ?? 0)}`);
  check(!sum.died && sum.kills > 300, 'the mage should survive and keep killing');
  for (const id in stock) check(count(s, id) < stock[id], `${ITEMS[id].name} should be consumed by its spell`);
  check(pouches === Math.floor(71999 / perPouch) && !!s.familiar, 'familiar must auto-renew offline from stocked pouches');
  check(count(s, 'dreadfang_wolf_scroll') < 1200 && count(s, 'dreadfang_wolf_scroll') > 0, 'armed familiar scrolls should be used about every 20 turns');
  check(serialize({ ...s, lastSeen: 0 }) === serialize({ ...copy, lastSeen: 0 }), 'Phase 3 run must replay identically from the same seed');
  console.log('deterministic replay identical: true');

  // No runes at all: rune spells wait, cantrips carry the fight (no soft-lock).
  const dry = fighter(88, 'magic'); for (const r of RUNES) delete dry.vault[r.id + '_rune'];
  dry.combat.bar = ['sunfire_lance', 'void_chains', 'veil_lance', 'emberburst', 'arcane_bolt', 'runic_surge'];
  addItem(dry, 'cooked_shark', 3000); dry.combat.useTeleport = false; startCombat(dry, 'sunscar_colossus');
  const withRunes = fighter(88, 'magic'); withRunes.combat.bar = dry.combat.bar.slice(); addItem(withRunes, 'cooked_shark', 3000); withRunes.combat.useTeleport = false; startCombat(withRunes, 'sunscar_colossus');
  for (let i = 0; i < 12000; i++) { tick(dry); tick(withRunes); }
  console.log(`2h vs Sunscar Colossus: with runes ${withRunes.stats.kills.sunscar_colossus} kills, with none ${dry.stats.kills.sunscar_colossus} kills (cantrips only, still fighting=${!!dry.activity})`);
  check((dry.stats.kills.sunscar_colossus ?? 0) > 50 && (withRunes.stats.kills.sunscar_colossus ?? 0) > (dry.stats.kills.sunscar_colossus ?? 0), 'runes should help but never be required');
}
{
  // Phase 2 → Phase 3 migration: starter pouch granted exactly once.
  const old = JSON.parse(serialize(newPlayer(1)));
  delete old.contentPhase; delete old.familiar; delete old.familiarAuto; delete old.toolbelt.pouch; old.vault = { hearth_bread: 3, cooked_swordfish: 40 }; old.skills.runecrafting = undefined;
  old.activity = { kind: 'combat', monsterId: 'barrow_rat', enemyHp: 5, turnTimer: 2, turn: 3, respawn: 0, phase: 0, cooldowns: {}, specialClock: {}, telegraph: null, enemyBuffs: [], secondLifeUsed: true, kills: 2 };
  const once = deserialize(JSON.stringify(old)); const twice = deserialize(serialize(once));
  console.log(`Phase 2 save → blank runestones ${once.vault.blank_runestone}, verdant charms ${once.vault.verdant_charm}, spirit shards ${once.vault.spirit_shard}; reloaded: ${twice.vault.blank_runestone} (not granted twice); old food kept: ${once.vault.cooked_swordfish}`);
  check(once.vault.blank_runestone === 150 && once.vault.verdant_charm === 10 && twice.vault.blank_runestone === 150 && once.contentPhase === 4 && once.vault.cooked_swordfish === 40, 'starter pouch must be granted once');
  check(once.toolbelt.pouch === null && once.familiar === null && once.familiarAuto === true && once.activity?.kind === 'combat' && once.activity.revivesUsed === 1, 'Phase 2 fields must migrate');
  console.log(`skills live: ${Object.keys(once.skills).length - 1}, milestones ${MILESTONES.length}, familiars ${FAMILIAR_LIST.length}`);
}
// ---------------------------------------------------------------- 9. Phase 4: Aethertech
const unlocked = (seed = 7) => { const s = newPlayer(1); s.rng = seed; setLevels(s, { forging: 60, artificing: 60, runecrafting: 60 }); s.aetherCache = true; return s; };
console.log('\n== Aethertech economy ==');
{
  // (a) Disassembly never returns more Gold Crowns than the goods were worth, even tripled.
  const dis = ACTION_LIST.filter(a => a.mode === 'disassemble');
  let worstRatio = 0, worstName = '';
  for (const a of dis) {
    const inSell = a.inputs!.reduce((t, i) => t + ITEMS[i.item].value * i.qty, 0);
    const out = a.salvage!.rolls * (ITEMS[a.inputs![0].item].tier >= 5 && !!(ITEMS[a.inputs![0].item].equip || ITEMS[a.inputs![0].item].tool) ? 3 : 1); // every component and junk sells for 1
    if (out / inSell > worstRatio) { worstRatio = out / inSell; worstName = a.name; }
    check(out <= inSell, `${a.name}: ${out} GC of components from ${inSell} GC of goods`);
  }
  for (const it of ITEM_LIST) if (it.category === 'component' || it.category === 'device') check(!it.buyable && (it.category !== 'component' || it.value === 1), `${it.name} must be unbuyable (components worth 1)`);
  console.log(`${dis.length} goods can be disassembled; components and junk sell for 1 GC each. Best case returns ${(worstRatio * 100).toFixed(0)}% of trade value (${worstName}); never more.`);
  // (b) The Auto-Alchemist pays 110%: always under the Exchange's 130% buy price.
  for (const it of ITEM_LIST) if (it.buyable) check(Math.floor(it.value * ALCHEMY_RATE) <= Math.ceil(it.value * BUY_MARKUP), `${it.name} can be bought and alchemised at a profit`);
  console.log(`Auto-Alchemist pays ${Math.round(ALCHEMY_RATE * 100)}% of trade value vs the Exchange buy price of ${Math.round(BUY_MARKUP * 100)}%; crafted chains are covered by the arbitrage check above (same 110% as the Merchant's Seal).`);
  // (c) Size of the sinks.
  const s = unlocked(); setLevels(s, { aethertech: 60 });
  const sample = (id: string, n: number) => { const p = unlocked(11); setLevels(p, { aethertech: 60 }); addItem(p, id, n); const before = p.gc; startAction(p, 'disasm_' + id); simulateOffline(p, 3600 * 1000);
    const got = ['plated_parts', 'flexible_parts', 'organic_parts', 'arcane_parts', 'clockwork_gears', 'runic_filaments', 'dragonforged_shard', 'void_core', 'aetheric_junk'].map(c => [c, count(p, c) - (AETHER_CACHE.find(x => x.item === c) ? 0 : 0)] as [string, number]).filter(x => x[1] > 0);
    const used = n - count(p, id); void before;
    return `${pad(ITEMS[id].name, 22)} t${ITEMS[id].tier}  ${pad(used + ' used/h', 13)} ${pad(k(used * ITEMS[id].value) + ' GC destroyed', 20)} ${pad(k(p.skills.aethertech.xp - XP_TABLE[60]) + ' xp/h', 12)} → ${got.map(([c, q]) => `${q} ${ITEMS[c].name}`).join(', ')}`; };
  console.log('one hour at the Disassembler (Aethertech 60):');
  for (const [id, n] of [['ash_log', 9000], ['adamantite_bar', 4000], ['runesteel_cuirass', 2000], ['sunforged_greatsword', 2000], ['cooked_starlight_leviathan', 2000], ['ember_rune', 9000], ['sunfire_rune', 9000]] as [string, number][]) console.log('  ' + sample(id, n));
  const drain = 3 * CHARGE_DRAIN[8];
  console.log(`charge upkeep, three tier-8 augmented items in combat: ${drain} charge a tick = ${drain * 6000 / 2000} Charge Cells an hour = ${drain * 6000 / 2000 * 25} Astral Runes + ${drain * 6000 / 2000 * 5} Coal an hour`);
}

console.log('\n== Aethertech mechanics ==');
{
  const fresh = newPlayer(1); addItem(fresh, 'ash_log', 50);
  check(!skillUnlocked(fresh, 'aethertech') && startAction(fresh, 'disasm_ash_log') !== null && augment(fresh, 'bronze_shortsword') !== null, 'Aethertech must be locked for a new character');
  setLevels(fresh, { forging: 60, artificing: 60, runecrafting: 59 }); fresh.skills.runecrafting.xp = XP_TABLE[60] - 5; addXp(fresh, 'runecrafting', 10, 1);
  console.log(`unlock at Forging/Artificing/Runecrafting 60: cache granted on the level-up → ${AETHER_CACHE.map(c => `${count(fresh, c.item)} ${ITEMS[c.item].name}`).join(', ')}`);
  check(skillUnlocked(fresh, 'aethertech') && fresh.aetherCache && count(fresh, 'aetheric_augmentor') === 1 && startAction(fresh, 'disasm_ash_log') === null, 'unlock should grant the cache and open the skill');
  addXp(fresh, 'runecrafting', 5000, 1); check(count(fresh, 'aetheric_augmentor') === 1, 'cache granted once');

  // Gizmo rank odds by level.
  const dist = (L: number) => { const s = unlocked(3); setLevels(s, { aethertech: L }); addItem(s, 'sunforged_hatchet', 1); s.augments.sunforged_hatchet = { xp: 0, gizmos: [null, null] }; addItem(s, 'flexible_parts', 1e6); addItem(s, 'clockwork_gears', 1e6);
    const c = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 4000; i++) { s.skills.aethertech.xp = XP_TABLE[L]; c[installGizmo(s, 'sunforged_hatchet', 0, 'honed').rank!]++; } return c.slice(1).map(x => (x / 40).toFixed(0) + '%').join(' / '); };
  console.log(`Honed rank I–V odds: Aethertech 1 → ${dist(1)} (model ${rankOdds(1, 5).map(o => Math.round(o * 100) + '%').join(' / ')}); Aethertech 99 → ${dist(99)}`);

  // Combat perks.
  const mk = (gz: ([string, number] | null)[][], charge = 1e9) => { const s = fighter(92, 'melee', false, 21); s.aetherCache = true; setLevels(s, { aethertech: 80, forging: 99, artificing: 99, runecrafting: 99 });
    const ids = [s.equipment.weapon!, s.equipment.body!, s.equipment.legs!];
    ids.forEach((id, i) => { s.augments[id] = { xp: 0, gizmos: [0, 1].map(j => (gz[i]?.[j] ? { perk: gz[i][j]![0], rank: gz[i][j]![1] } : null)) }; });
    s.charge = Math.min(50000, charge); addItem(s, 'wyrmfeast_platter', 1e6); s.combat.useTeleport = false; s.autoSiphon = false; s.hp = maxHp(s); return s; };
  const plain = mk([]), precise = mk([[['precise', 2]]]), flat = mk([[['precise', 2]]], 0);
  check(playerStats(precise).toHit === playerStats(plain).toHit + 2 && playerStats(flat).toHit === playerStats(plain).toHit, 'Precise II should add +2 to hit, and nothing with an empty pack');
  const kills = (s: PlayerState, mon = 'sunscar_colossus', ticks = 24000) => { addItem(s, 'charge_cell', 1e5); startCombat(s, mon); for (let i = 0; i < ticks; i++) { tick(s); if (!s.activity) startCombat(s, mon); } return s.stats.kills[mon] ?? 0; };
  const base = kills(mk([])), withPerks = kills(mk([[['precise', 2], ['ruthless', 2]]]));
  console.log(`Precise II + Ruthless II on a Sunforged Greatsword: Colossus kills in 4h ${base} → ${withPerks} (+${((withPerks / base - 1) * 100).toFixed(0)}%)`);
  check(withPerks > base * 1.05, 'weapon perks should add damage');
  const vamp = mk([[['vampiric_edge', 5]]]), noVamp = mk([]); kills(vamp); kills(noVamp);
  console.log(`Vampiric Edge V: platters eaten in 4h ${1e6 - count(noVamp, 'wyrmfeast_platter')} → ${1e6 - count(vamp, 'wyrmfeast_platter')}`);
  check(count(vamp, 'wyrmfeast_platter') > count(noVamp, 'wyrmfeast_platter'), 'Vampiric Edge should save food');
  const ward = mk([[], [['crystalline_ward', 5]], [['crystalline_ward', 1]]]), noWard = mk([]); kills(ward, 'korvax', 12000); kills(noWard, 'korvax', 12000);
  console.log(`Crystalline Ward V + I vs Korvax: platters eaten in 2h ${1e6 - count(noWard, 'wyrmfeast_platter')} → ${1e6 - count(ward, 'wyrmfeast_platter')}, deaths ${noWard.stats.deaths} → ${ward.stats.deaths}`);
  check(1e6 - count(ward, 'wyrmfeast_platter') < 1e6 - count(noWard, 'wyrmfeast_platter'), 'Crystalline Ward should blunt boss specials');

  // Skilling perks on a tool.
  const tool = (gz: [string, number][]) => { const s = unlocked(5); setLevels(s, { forestry: 99, aethertech: 80 }); s.toolbelt.hatchet = 'sunforged_hatchet'; s.augments.sunforged_hatchet = { xp: 0, gizmos: [0, 1].map(j => (gz[j] ? { perk: gz[j][0], rank: gz[j][1] } : null)) }; s.charge = 50000; addItem(s, 'charge_cell', 1e5); s.autoSiphon = false; return s; };
  // Forestry rolls a chop chance (data/forestry.ts): Honed adds 1.5 points a rank to the summed chance bonus.
  const spOf = (z: PlayerState) => chopChance(z, ACTIONS.chop_starwood, collectMods(z), false) * 1500, r0 = spOf(tool([])), r5 = spOf(tool([['honed', 5]]));
  const b0 = chopBonus(tool([]), ACTIONS.chop_starwood, collectMods(tool([]))), b5 = chopBonus(tool([['honed', 5]]), ACTIONS.chop_starwood, collectMods(tool([['honed', 5]])));
  check(Math.abs(b5 - b0 - 7.5) < 1e-9 && Math.abs(r5 / r0 - (1 + (b0 + 7.5) / 100) / (1 + b0 / 100)) < 1e-9, `Honed V should add 7.5 points of chop chance (bonus ${b0} → ${b5})`);
  const fp = tool([['furnace', 5], ['prosper', 5]]); startAction(fp, 'chop_starwood'); simulateOffline(fp, 12 * 3600 * 1000);
  const np = tool([]); startAction(np, 'chop_starwood'); simulateOffline(np, 12 * 3600 * 1000);
  console.log(`Honed V: ${r0.toFixed(0)} → ${r5.toFixed(0)} logs/hr. Furnace V + Prosper V, 12h Starlight: logs ${count(np, 'starwood_log')} → ${count(fp, 'starwood_log')}, Forestry XP ${k(np.skills.forestry.xp)} → ${k(fp.skills.forestry.xp)}, caskets ${count(fp, 'sunken_casket')}, nests ${count(np, 'runic_nest')} → ${count(fp, 'runic_nest')}; hatchet Item Level ${itemLevel(fp.augments.sunforged_hatchet.xp)}, charge cells used ${1e5 - count(fp, 'charge_cell')}`);
  check(count(fp, 'starwood_log') < count(np, 'starwood_log') * 0.97 && fp.skills.forestry.xp - XP_TABLE[99] > (np.skills.forestry.xp - XP_TABLE[99]) * 1.04 && count(fp, 'sunken_casket') > 0 && itemLevel(fp.augments.sunforged_hatchet.xp) === 12, 'Furnace, Prosper and tool Item XP');

  // Siphon, triple disassembly, losing the last copy.
  const sp = tool([]); sp.augments.sunforged_hatchet.xp = ITEM_MAX_XP; check(siphon(sp, 'sunforged_hatchet') !== null, 'siphon needs a Siphon item'); addItem(sp, 'aetheric_siphon', 1);
  const x0 = sp.skills.aethertech.xp; check(siphon(sp, 'sunforged_hatchet') === null && sp.skills.aethertech.xp - x0 >= SIPHON_XP[8] && sp.augments.sunforged_hatchet.xp === 0 && sp.toolbelt.hatchet === 'sunforged_hatchet', 'siphon should pay XP, reset Item XP and keep the item');
  const tr = unlocked(9); setLevels(tr, { aethertech: 99 }); addItem(tr, 'sunforged_cuirass', 1); tr.augments.sunforged_cuirass = { xp: ITEM_MAX_XP, gizmos: [null, null] };
  for (const c of AETHER_CACHE) delete tr.vault[c.item];
  startAction(tr, 'disasm_sunforged_cuirass'); for (let i = 0; i < 5; i++) tick(tr);
  const parts = ['plated_parts', 'clockwork_gears', 'dragonforged_shard', 'aetheric_junk'].reduce((t, c) => t + count(tr, c), 0);
  console.log(`disassembling an Item Level 12 Sunforged Cuirass: ${parts} component rolls (8 × 3), augment removed: ${!tr.augments.sunforged_cuirass}`);
  check(parts === 24 && !tr.augments.sunforged_cuirass, 'level-12 disassembly should give triple components and consume the augment');
  const sl = unlocked(9); addItem(sl, 'adamantite_greaves', 2); sl.augments.adamantite_greaves = { xp: 50, gizmos: [null, null] }; sell(sl, 'adamantite_greaves', 1); const kept = !!sl.augments.adamantite_greaves; sell(sl, 'adamantite_greaves', 1);
  check(kept && !sl.augments.adamantite_greaves, 'an augment survives until the last copy is sold');

  // Workshop machine.
  const mc = unlocked(4); setLevels(mc, { aethertech: 50 }); addItem(mc, 'starwood_log', 5000); addItem(mc, 'aetheric_junk', 4000);
  check(setMachine(mc, 'alchemy', 'starwood_log') === null, 'alchemist on'); const g0 = mc.gc; simulateOffline(mc, 3600 * 1000);
  console.log(`Auto-Alchemist (Overclocked, idle hour): ${5000 - count(mc, 'starwood_log')} Starlight Logs → ${k(mc.gc - g0)} GC (${Math.floor(620 * ALCHEMY_RATE)} each; Exchange sells them at ${Math.ceil(620 * BUY_MARKUP)})`);
  check(5000 - count(mc, 'starwood_log') === 900 && mc.gc - g0 === 900 * 682, 'alchemist rate and payout');
  setMachine(mc, 'condense'); startAction(mc, 'chop_ash'); const p0 = ['plated_parts', 'flexible_parts', 'organic_parts', 'arcane_parts'].reduce((t, c) => t + count(mc, c), 0); simulateOffline(mc, 3600 * 1000);
  const p1 = ['plated_parts', 'flexible_parts', 'organic_parts', 'arcane_parts'].reduce((t, c) => t + count(mc, c), 0);
  console.log(`Condenser (while felling for an hour): ${4000 - count(mc, 'aetheric_junk')} junk → ${p1 - p0} common parts`);
  check(p1 - p0 === 500 && count(mc, 'aetheric_junk') === 0, 'condenser should press 8 junk into 1 part');
  const lowM = unlocked(4); check(setMachine(lowM, 'alchemy', 'ash_log') !== null, 'machine needs Aethertech 15');
  console.log(`perks: ${PERK_LIST.map(p => `${p.name} (${p.fits}, Lv ${p.level}, ${p.ranks.length} ranks)`).join('; ')}`);
}

console.log('\n== 12-hour offline run: augmented gear draining Aetheric Charge and gaining Item XP ==');
{
  const build = (cells: number) => { const s = fighter(92, 'melee', false, 33); s.aetherCache = true; setLevels(s, { aethertech: 60, forging: 99, artificing: 99, runecrafting: 99 });
    const gear = [s.equipment.weapon!, s.equipment.body!, s.equipment.legs!];
    s.augments[gear[0]] = { xp: 0, gizmos: [{ perk: 'precise', rank: 2 }, { perk: 'ruthless', rank: 1 }] };
    s.augments[gear[1]] = { xp: 0, gizmos: [{ perk: 'crystalline_ward', rank: 3 }, null] };
    s.augments[gear[2]] = { xp: 0, gizmos: [null, null] };
    s.charge = 10000; addItem(s, 'charge_cell', cells); addItem(s, 'aetheric_siphon', 20); addItem(s, 'cooked_starlight_leviathan', 4000); addItem(s, 'teleport_stone', 1);
    s.combat.useTeleport = true; s.combat.autoEatPct = 55; s.autoSiphon = true; s.hp = maxHp(s); startCombat(s, 'sunscar_colossus'); return { s, gear }; };
  const { s, gear } = build(400);
  backfillLog(s);
  const copy = deserialize(serialize(s));
  const t0 = performance.now(); const sum = simulateOffline(s, 12 * 3600 * 1000); const ms = performance.now() - t0;
  simulateOffline(copy, 12 * 3600 * 1000);
  const cells = 400 - count(s, 'charge_cell'), siphons = 20 - count(s, 'aetheric_siphon');
  const paid = Array.from({ length: siphons }, (_, i) => offlineSiphonShare(i + 1)).reduce((a, b) => a + b, 0);
  console.log(`${ms.toFixed(0)} ms · gear: ${gear.map(g => ITEMS[g].name).join(', ')} · kills ${sum.kills} · died=${sum.died} still fighting=${s.activity?.kind === 'combat'}`);
  console.log(`charge: drain ${3 * CHARGE_DRAIN[8]} a tick × 72000 ticks = ${3 * CHARGE_DRAIN[8] * 72000}; started with 10000, loaded ${cells} cells (${cells * 2000}), ${Math.round(s.charge)} left`);
  console.log(`Item XP: each piece earned ${ITEM_MAX_XP} per cycle; ${siphons} automatic siphons at Item Level 12; now at levels ${gear.map(g => itemLevel(s.augments[g].xp)).join(', ')}`);
  console.log(`Aethertech: +${k(sum.xp.aethertech ?? 0)} XP (${k((sum.xp.aethertech ?? 0) / 12)}/hr), level 60 → ${lvl(s, 'aethertech')}; offline taper: ${siphons} siphons paid as ${paid.toFixed(1)} (100% ×2, 60% ×2, then 25%)`);
  check(!sum.died && s.activity?.kind === 'combat' && sum.kills > 500, 'the fighter should survive 12 hours');
  check(Math.abs(10000 + cells * 2000 - s.charge - 3 * CHARGE_DRAIN[8] * 72000) < 3 * CHARGE_DRAIN[8] * 72000 * 0.21, 'charge spent should match the drain (less the cape saving late on)');
  check(siphons >= 9 && siphons <= 15 && s.offSiphon.n === siphons && sum.siphons === siphons, 'auto-siphon should fire about every 3 hours per item');
  check(Math.abs((sum.xp.aethertech ?? 0) / (SIPHON_XP[8] * paid * 1.08) - 1) < 0.05, `tapered siphon XP: got ${sum.xp.aethertech}, expected about ${SIPHON_XP[8] * paid * 1.08}`);
  { const live = build(400).s; live.augments[gear[0]].xp = ITEM_MAX_XP - 1; const x = live.skills.aethertech.xp; for (let i = 0; i < 3; i++) tick(live); check(Math.abs((live.skills.aethertech.xp - x) / (SIPHON_XP[8] * 1.08) - 1) < 0.02 && live.offSiphon.n === 0, 'a siphon made while playing is never tapered'); }
  check(serialize({ ...s, lastSeen: 0 }) === serialize({ ...copy, lastSeen: 0 }), 'Phase 4 run must replay identically from the same seed');
  console.log('deterministic replay identical: true');
  const dry = build(0).s; const dsum = simulateOffline(dry, 12 * 3600 * 1000);
  console.log(`same run with no Charge Cells: pack empty after ${Math.round(10000 / 9)} ticks, Item XP stops at ${Math.round(dry.augments[gear[0]].xp)}, perks switch off, the fight carries on: kills ${dsum.kills}, died=${dsum.died}`);
  check(dry.charge === 0 && dry.augments[gear[0]].xp < 1200 && dsum.kills > 500 && playerStats(dry).toHit === playerStats(s).toHit - 2, 'an empty pack should stop Item XP and perks but not the fight');
}
{
  // Phase 3 → Phase 4 migration, and the completionist banner.
  const mkOld = (lv: number) => { const o = JSON.parse(serialize(newPlayer(1))); for (const f of ['augments', 'charge', 'autoSiphon', 'machine', 'aetherCache', 'completionist']) delete o[f]; o.contentPhase = 3;
    for (const sk of ['forging', 'artificing', 'runecrafting']) o.skills[sk].xp = XP_TABLE[lv]; return o; };
  const hi = deserialize(JSON.stringify(mkOld(72))), lo = deserialize(JSON.stringify(mkOld(40))), again = deserialize(serialize(hi));
  console.log(`Phase 3 save at 72/72/72 → cache granted: ${count(hi, 'aetheric_augmentor')} Augmentor, ${count(hi, 'plated_parts')} Plated Parts; reloaded: ${count(again, 'plated_parts')} (not twice). At 40/40/40 → none (${count(lo, 'plated_parts')}), granted later on reaching 60.`);
  check(count(hi, 'aetheric_augmentor') === 1 && count(again, 'aetheric_augmentor') === 1 && hi.contentPhase === 4 && count(lo, 'plated_parts') === 0 && !lo.aetherCache && lo.vault.blank_runestone === 150, 'Phase 3 saves must migrate with the cache only when unlocked');
  const all = newPlayer(1); for (const id in all.skills) all.skills[id as SkillId].xp = XP_TABLE[99]; all.skills.aethertech.xp = XP_TABLE[99] - 1;
  let fired = 0; const prev = ctx.listener; ctx.listener = e => { if (e.type === 'completionist') fired++; }; addXp(all, 'aethertech', 5, 1); addXp(all, 'aethertech', 5, 1); ctx.listener = prev;
  console.log(`all ${Object.keys(all.skills).length} skills at 99 → completionist=${all.completionist}, banner ×${count(all, 'completionist_banner')}, event fired ${fired}×, Aethertech cape ×${count(all, 'aethertech_cape')}`);
  check(all.completionist && count(all, 'completionist_banner') === 1 && fired === 1 && count(all, 'aethertech_cape') === 1 && Object.keys(all.skills).length === 20, 'completionist banner');
}

// ---------------------------------------------------------------- Training Modes
console.log('\n== One way to train: no Training Modes ==');
{
  // The Standard / High-Focus / Overdrive system is gone. Nothing in the registry or a fresh save refers to it, and a save that used it loads cleanly.
  const fresh = JSON.parse(serialize(newPlayer(1)));
  check(!('trainingMode' in fresh) && !('flow' in fresh) && !('sunkGc' in fresh.stats) && !('sunkActions' in fresh.stats), 'a new save carries no mode, Zone or Overdrive fields');
  const words = /overdrive|high-focus|in the zone|training mode|standard mode/i;
  const hits = [...ITEM_LIST.filter(i => words.test(i.name + ' ' + (i.desc ?? ''))).map(i => i.id), ...ACTION_LIST.filter(a => words.test(a.name + ' ' + (a.desc ?? ''))).map(a => a.id), ...MILESTONES.filter(m => words.test(m.name + ' ' + m.desc)).map(m => m.id)];
  check(hits.length === 0, `registry text still mentions a Training Mode: ${hits.join(', ')}`);
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); old.tick = 3;
  old.trainingMode = { forestry: 'sink', angling: 'focus', forging: 'sink' }; old.flow = { zone: 150, surge: 12, next: 40, streak: 9 }; old.inTheZone = true; old.stats.sunkGc = 12345; old.stats.sunkActions = 77; old.vault.runic_catalyst = 500;
  old.activity = { kind: 'skill', actionId: 'chop_ash', progress: 0, resting: false, done: 3 };
  const gcBefore = old.gc, m = deserialize(JSON.stringify(old)), toldModes = [...migrationNotes], out = JSON.parse(serialize(m));
  check(!('trainingMode' in out) && !('flow' in out) && !('inTheZone' in out) && !('sunkGc' in out.stats) && !('sunkActions' in out.stats) && serialize(deserialize(serialize(m))) === serialize(m) && serialize(fromSaveText(toBase64(m))) === serialize(m), 'a save in Overdrive and In the Zone loads with those fields stripped, through JSON and Base64');
  // what was in Overdrive now simply runs: logs are banked, no catalysts are burned, and the stock of catalysts can be sold
  check(!ITEMS.runic_catalyst && !ACTIONS.make_runic_catalyst && !('runic_catalyst' in m.vault) && m.gc === gcBefore + 500 * CATALYST_REFUND && toldModes.some(n => /Training Modes have been removed/.test(n)), `the Runic Catalyst is gone and a stock of 500 was paid out (${m.gc - gcBefore} GC), with a note`);
  // what was in Overdrive now simply runs, and banks its logs
  const logs0 = count(m, 'ash_log'), x0 = m.skills.forestry.xp; for (let i = 0; i < 600; i++) tick(m);
  check(m.activity?.kind === 'skill' && count(m, 'ash_log') > logs0 && m.skills.forestry.xp > x0, 'the task that was in Overdrive carries on plainly and banks its logs');
  // one rate per recipe, and it is the old Standard rate: the pace curve was tuned on Standard and has not moved
  const p = newPlayer(1); p.skills.forestry.xp = XP_TABLE[60]; p.toolbelt.hatchet = 'cobalt_hatchet'; const r = ratesFor(p, ACTIONS.chop_ironwood);   // the hatchet a level-60 woodcutter holds: under the chop model a Bronze Hatchet on Ironwood is meant to be slow
  check(!('mode' in r) && !('feeHr' in r) && !('catalystHr' in r) && Math.abs(r.xpHr / targetRate('gathering', 54) - 1) < 0.25, `a recipe has one preview (${k(r.xpHr)} XP/hr for Ironwood at 60 against a curve of ${k(targetRate('gathering', 54))} at its requirement)`);
}

console.log('\n== Bestiary roster ==');
{
  const rows = Object.values(ROSTER).flat();
  const names = new Set(BESTIARY.map(m => m.name)), ids = new Set(BESTIARY.map(m => m.id));
  console.log(`${BESTIARY.length} entries: ${CREATURES.length} creatures and NPCs + ${BOSSES.length} bosses; ${REALMS.map(r => `${r.short} ${BESTIARY.filter(m => m.realm === r.id).length}`).join(' · ')}`);
  check(BESTIARY.length >= 100 && CREATURES.length >= 90 && BOSSES.length >= 10, 'need 100+ entries, 90+ standard and 10+ bosses');
  check(ids.size === BESTIARY.length && names.size === BESTIARY.length && CREATURES.length === 13 + rows.length && BOSSES.length === 3 + BOSS_ROWS.length, 'duplicate Bestiary ids or names');
  for (let lo = 1; lo <= 105; lo += 10) { const n = BESTIARY.filter(m => m.level >= lo && m.level < lo + 10).length; check(n >= 8 || lo > 100, `only ${n} targets at levels ${lo}–${lo + 9}`); }
  for (const m of BESTIARY) {
    check(m.drops.length >= 3 && m.maxHp > 0 && m.ac > 0 && !!REALMS.find(r => r.id === m.realm), `${m.id}: malformed entry`);
    for (const d of m.drops) {
      check(!!ITEMS[d.item] && d.chance > 0 && d.chance <= 1 && d.min >= 1 && d.max >= d.min, `${m.id}: bad drop ${d.item}`);
      const shown = oddsText(d.chance), val = shown === 'Always' ? 1 : shown.endsWith('%') ? parseFloat(shown) / 100 : 1 / Number(shown.slice(2));
      check(Math.abs(val / d.chance - 1) < 0.02, `${m.id}: Bestiary shows ${shown} for a ${d.chance} drop`);
    }
    if (m.boss) check(m.boss.phases.length >= 2 && m.boss.phases.every(p => p.specials.length > 0 && p.specials.every(sp => sp.dc > 10 && sp.telegraphTurns >= 1)) && !!ITEMS[m.boss.trophy], `${m.id}: boss needs phases, telegraphed specials and a trophy`);
  }
  for (const it of ITEM_LIST) if (/^(keepsake_|superior_|trophy_)|completionist/.test(it.id)) check(!it.buyable && !ACTION_LIST.some(a => a.mode !== 'disassemble' && a.inputs?.some(x => x.item === it.id)), `${it.id} must not be buyable or a recipe input`);

  // Drop odds shown in the Bestiary against the kill roll itself: three creatures, about 9,000 kills each.
  for (const id of ['field_rat', 'cultist_zealot', 'storm_giant']) {
    const mon = MONSTERS[id]; const s = fighter(99, mon.style === 'magic' ? 'ranged' : mon.style === 'ranged' ? 'melee' : 'magic', false, 5); addItem(s, 'wyrmfeast_platter', 1e6); s.combat.useTeleport = false;
    const v0 = { ...s.vault }; startCombat(s, id);
    for (let i = 0; i < 400000 && (s.stats.kills[id] ?? 0) < 9000; i++) { tick(s); if (!s.activity) startCombat(s, id); }
    const n = s.stats.kills[id]; let worstZ = 0; const parts: string[] = [];
    for (const d of mon.drops) { if (ITEMS[d.item].equip?.slot === 'ammo' || d.item === 'wyrmfeast_platter' || d.item.startsWith('clue_')) continue;   // sealed clues stop at their cap of 25
      const got = ((s.vault[d.item] ?? 0) - (v0[d.item] ?? 0)) / ((d.min + d.max) / 2) / n, z = Math.abs(got - d.chance) / Math.sqrt(d.chance * (1 - d.chance) / n + 1e-9) / (d.max > d.min ? 1.6 : 1);
      worstZ = Math.max(worstZ, z); if (parts.length < 4) parts.push(`${ITEMS[d.item].name} ${oddsText(d.chance)} → ${(got * 100).toFixed(2)}%`); }
    console.log(`${pad(mon.name, 16)} ${n} kills: ${parts.join(' · ')} (worst deviation ${worstZ.toFixed(1)}σ)`);
    check(worstZ < 4.5, `${id}: observed drop rates do not match the Bestiary`);
  }

  // Pace lock: no creature may out-earn the original thirteen's curve at its level.
  const rate = (m: (typeof CREATURES)[number]) => { let best = 0; for (const st of [counter[m.style], m.style] as CombatStyle[]) { const s = fighter(Math.min(99, m.level), st); s.skills.vitality.xp = XP_TABLE[Math.min(99, Math.max(10, m.level))]; addItem(s, FOOD(m.level), 1e7); s.combat.useTeleport = false; s.combat.autoEatPct = 50; s.hp = maxHp(s);
    const focus: SkillId = st === 'melee' ? 'vanguard' : st === 'ranged' ? 'marksmanship' : 'arcana'; s.combat.trainMelee = 'vanguard'; const x0 = s.skills[focus].xp; startCombat(s, m.id);
    for (let i = 0; i < 9000; i++) { tick(s); if (!s.activity) { s.hp = maxHp(s); startCombat(s, m.id); } } best = Math.max(best, (s.skills[focus].xp - x0) / 1.5); } return best; };
  const legacy = CREATURES.filter(m => !rows.some(r => r[0] === m.name)).map(m => [m.level, rate(m)]);
  const ref = (L: number) => { let v = legacy[0][1]; for (let i = 1; i < legacy.length; i++) if (L >= legacy[i - 1][0]) { const t = Math.min(1, (L - legacy[i - 1][0]) / (legacy[i][0] - legacy[i - 1][0])); v = Math.max(v, legacy[i - 1][1] + (legacy[i][1] - legacy[i - 1][1]) * t); } return v; };   // the envelope of the original curve
  let worst = { r: 0, name: '' }, top = { xp: 0, name: '' }; const byRealm: Record<string, number[]> = {};
  for (const m of CREATURES) { if (!rows.some(r => r[0] === m.name)) continue; const x = rate(m), r = x / ref(m.level); (byRealm[m.realm] ??= []).push(x); if (r > worst.r) worst = { r, name: m.name }; if (x > top.xp) top = { xp: x, name: m.name }; }
  console.log(`XP/hr for an on-level fighter (best style, no buffs) by realm: ${REALMS.map(r => `${r.short} ${k(Math.min(...byRealm[r.id]))}–${k(Math.max(...byRealm[r.id]))}`).join(' · ')}`);
  console.log(`highest: ${top.name} ${k(top.xp)}/hr; furthest above the original curve: ${worst.name} at ${(worst.r * 100).toFixed(0)}% of it (legacy curve tops out at ${k(Math.max(...legacy.map(l => l[1])))})`);
  allowFleet = true; const fleetTop = rate(CREATURES.find(m => m.name === top.name)!); allowFleet = false;
  console.log(`with Superior fleet gear the same fighter earns ${k(fleetTop)}/hr on ${top.name} (+${((fleetTop / top.xp - 1) * 100).toFixed(0)}%)`);
  check(fleetTop <= top.xp * 1.2, 'Superior fleet gear adds more than 20% to top combat XP');
  // (The envelope leaned on Fresh Start at low levels; without it the lowest new creatures sit a little further above it. 1→99 hours are held by tools/pacing.ts.)
  // The top of the envelope is the original ladder's: 38.2k from the thirteen, with 10% headroom. (Measured against today's thirteen it would move with the gear ladder.)
  check(worst.r <= 1.3 && top.xp <= 42000, `roster breaks the pace: ${worst.name} ${(worst.r * 100).toFixed(0)}%, top ${top.name} ${k(top.xp)}`);
}

console.log('\n== New bosses: 40 attempts each with the recommended loadout, then under-prepared ==');
{
  const sup = ['elder_sovereign'];
  const feast = (s: PlayerState) => { addItem(s, 'leviathan_sunfeast', 20); s.combat.autoPotions.push('leviathan_sunfeast'); };
  const phoenix = (s: PlayerState) => { feast(s); s.skills.soulbinding.xp = XP_TABLE[99]; addItem(s, 'aether_phoenix_pouch', 5); summon(s, 'aether_phoenix_pouch'); addItem(s, 'aether_phoenix_scroll', 200); s.combat.autoPotions.push('aether_phoenix_scroll');
    s.charge = 50000; s.augments[s.equipment.body!] = { xp: 0, gizmos: [{ perk: 'crystalline_ward', rank: 4 }, null] }; s.augments[s.equipment.weapon!] = { xp: 0, gizmos: [{ perk: 'precise', rank: 2 }, { perk: 'vampiric_edge', rank: 4 }] }; };
  const bench: [string, number, CombatStyle, string[], boolean, ((s: PlayerState) => void)?][] = [
    ['arachne', 28, 'melee', ['antivenom_ward'], true], ['kaelen', 48, 'melee', ['grand_combat_bastion'], true], ['sylvara', 68, 'ranged', ['antivenom_ward', 'grand_combat_bastion'], false],
    ['xylaroth', 88, 'ranged', ['dragonfire_shield', 'supreme_warlord'], false], ['malakor', 99, 'magic', ['dragonfire_shield', ...sup], false, feast], ['morgath', 99, 'ranged', ['dragonfire_shield', ...sup], false, phoenix], ['aurelion', 99, 'ranged', ['dragonfire_shield', ...sup], false, phoenix],
  ];
  for (const [id, L, st, pots, sh, setup] of bench) { const w = bossRun(id, L, st, pots, sh, [], setup); check(w >= (id === 'aurelion' ? 24 : 32), `${id}: only ${w}/40 with the recommended loadout`); }
  for (const [id, L, st, sh] of [['arachne', 25, 'ranged', false], ['sylvara', 62, 'melee', false], ['morgath', 99, 'ranged', false], ['aurelion', 99, 'melee', true]] as [string, number, CombatStyle, boolean][]) { const w = bossRun(id, L, st, [], sh); check(w <= 20, `${id}: ${w}/40 with no preparation is too easy`); }
  // Legendary Resistance: Aurelion turns the first three failed saves of a fight into successes.
  const mage = fighter(99, 'magic', false, 3); addItem(mage, 'wyrmfeast_platter', 300); mage.combat.useTeleport = false; startCombat(mage, 'aurelion'); let used = 0;
  for (let i = 0; i < 4000 && mage.activity?.kind === 'combat'; i++) { tick(mage); used = Math.max(used, (mage.activity as any)?.legendaryUsed ?? 0); }
  console.log(`Legendary Resistance: Aurelion spent ${used} of ${MONSTERS.aurelion.boss!.legendary} against a spellcaster`);
  check(used === 3, 'Aurelion should spend exactly three Legendary Resistances');
}

console.log('\n== Bounties, Superior Elites and Mastery ==');
{
  const seenRealm: Record<string, Set<string>> = {};
  for (const L of [3, 15, 30, 45, 60, 75, 90, 99]) { const s = fighter(L, 'melee', false, L); s.skills.bounty.xp = XP_TABLE[L]; const got = new Set<string>(); for (let i = 0; i < 60; i++) { s.bountyTask = null; assignBounty(s); got.add(MONSTERS[s.bountyTask!.monsterId].realm); check(MONSTERS[s.bountyTask!.monsterId].bountyLevel <= L, 'contract beyond the Bounty gate'); } seenRealm[L] = got; }
  const all = new Set(Object.values(seenRealm).flatMap(x => [...x]));
  console.log(`contracts by combat level: ${Object.entries(seenRealm).map(([L, r]) => `${L}: ${[...r].join('/')}`).join(' · ')}`);
  check(all.size === REALMS.length && seenRealm[99].size === 3, 'contracts should reach all eight realms');
  const s = fighter(99, 'ranged', false, 9); addItem(s, 'wyrmfeast_platter', 1e6); s.combat.useTeleport = false; s.bountyTask = { monsterId: 'thorn_wolf', remaining: 1e9, total: 1e9 }; startCombat(s, 'thorn_wolf');
  let sup = 0, was = false, maxHpSeen = 0, acSeen = 0; const gc0 = s.gc;
  for (let i = 0; i < 300000; i++) { tick(s); const a = s.activity; if (a?.kind !== 'combat') { startCombat(s, 'thorn_wolf'); continue; } if (a.superior && !was) { sup++; maxHpSeen = enemyMaxHp(MONSTERS.thorn_wolf, a); acSeen = enemyNow(MONSTERS.thorn_wolf, a).ac; } was = !!a.superior; }
  const kills = s.stats.kills.thorn_wolf;
  console.log(`${kills} Thorn Wolves on contract: ${sup} Superior Elites (1 in ${(kills / sup).toFixed(0)}), ${maxHpSeen} HP vs ${MONSTERS.thorn_wolf.maxHp}, AC ${acSeen} vs ${MONSTERS.thorn_wolf.ac}, ${count(s, 'superior_wilds')} Packleader's Fangs (${SUPERIOR.dropChance * 100}% each), keepsakes ${count(s, 'keepsake_wilds')}`);
  check(Math.abs(kills / sup - 50) < 12 && maxHpSeen === MONSTERS.thorn_wolf.maxHp * 3 && acSeen === MONSTERS.thorn_wolf.ac + 2 && count(s, 'superior_wilds') > sup * 0.12 && count(s, 'superior_wilds') < sup * 0.4 && s.log.superior_wilds === 1, 'Superior Elite odds, stats or drop');
  const off = fighter(99, 'ranged', false, 9); addItem(off, 'wyrmfeast_platter', 1e6); startCombat(off, 'thorn_wolf'); for (let i = 0; i < 60000; i++) tick(off);
  check(count(off, 'superior_wilds') === 0, 'Superior Elites must only appear on a contract');
  console.log(`intel ranks: ${INTEL.map(r => `${r.name} at ${r.kills}`).join(', ')}; this hunter is ${INTEL[intelRank(kills)].name} on Thorn Wolves (+1 to hit, +2% damage)`);
}

console.log('\n== Codex: Collection Log and Completionist capes ==');
{
  console.log(`Collection Log: ${LOG_TOTAL} entries · ${LOG_TABS.map(t => `${t.name} ${t.entries.length}`).join(' · ')}`);
  for (const t of LOG_TABS) for (const e of t.entries) check(/^(perk|chroma|sector|scrim|story):/.test(e.key) || !!ITEMS[e.key], `log entry ${e.key} is not an item`);
  check(new Set(LOG_TABS.flatMap(t => t.entries.map(e => e.key))).size === LOG_TABS.reduce((n, t) => n + t.entries.length, 0), 'an item is logged under two tabs');
  // An old save (written before the Codex existed) is backfilled on load.
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.log; delete old.capes;
  const back = deserialize(JSON.stringify(old));
  console.log(`Phase 4 save loaded: ${logCount(back)} of ${LOG_TOTAL} entries backfilled from vault, gear, relics and gizmos; ${Object.keys(back.stats.kills).length} kill counts kept; capes ${JSON.stringify(back.capes)}`);
  check(logCount(back) > 5 && Object.keys(back.stats.kills).length === Object.keys(old.stats.kills).length && !back.capes.completionist && deserialize(serialize(back)).log.runic_nest === back.log.runic_nest && backfillLog(back) === 0, 'backfill');
  // Completionist Cape, then Trimmed.
  const c = newPlayer(1); for (const id in c.skills) c.skills[id as SkillId].xp = XP_TABLE[99];
  for (const b of BOSSES) c.stats.kills[b.id] = 1;
  for (const e of LOG_TABS[2].entries) { addItem(c, e.key, 1); c.relics.unlocked.push(e.key); }
  for (const b of BUILDINGS) c.sanctum.tiers[b.id] = 3;
  c.trails.done.easy = 100; c.trails.outfit = 5; c.sky.distance = 480; for (const x of SCRIMS) c.sky.blueprints[x.id] = true;
  checkCapes(c); const before = capeProgress(c).completionist.map(r => `${r.have}/${r.need}`).join(', ');
  check(!c.capes.completionist, 'cape awarded before half the log');
  for (const t of LOG_TABS) for (const e of t.entries.slice(0, Math.ceil(t.entries.length * 0.6))) c.log[e.key] = 1;
  const ac0 = playerStats(c).ac; checkCapes(c); const st = playerStats(c);
  console.log(`Completionist: ${before} → awarded=${c.capes.completionist}, cape in vault ${count(c, 'completionist_cape')}; Blessing ${JSON.stringify(BLESSING)}: AC ${ac0} → ${st.ac}, skilling XP mod ${collectMods(c).skillingXpPct}%`);
  check(c.capes.completionist && !c.capes.trimmed && count(c, 'completionist_cape') === 1 && st.ac === ac0 + 2 && collectMods(c).skillingXpPct === 4 && collectMods(c).toHit >= 2, 'Completionist Cape and Blessing');
  for (const id in c.skills) c.skills[id as SkillId].xp = XP_TABLE[120]; for (const m of BESTIARY) c.stats.kills[m.id] = 100; for (const t of LOG_TABS) for (const e of t.entries) c.log[e.key] = 1;
  for (const b of BUILDINGS) c.sanctum.tiers[b.id] = 5; c.sky.stories = { tactician: true, stormborn: true, fortune: true };
  checkCapes(c); checkCapes(c);
  check(c.capes.trimmed && count(c, 'trimmed_completionist_cape') === 1 && deserialize(serialize(c)).capes.trimmed, 'Trimmed Completionist Cape');
  console.log(`Trimmed: ${capeProgress(c).trimmed.map(r => `${r.have}/${r.need}`).join(', ')} → awarded=${c.capes.trimmed}`);
}


// ---------------------------------------------------------------- Runic Sanctum, profile, saves
console.log('\n== Runic Sanctum ==');
{
  const gated = new Set<string>(), mats = new Set<string>();
  for (const b of BUILDINGS) for (let t = 0; t < TIERS; t++) {
    const gs = b.gates.filter(g => g[1][t] > 0); gs.forEach(g => gated.add(g[0]));
    check(gs.length >= 3 && gs.length <= 5 && b.mats(t).length >= 3 && b.lines(t + 1).length >= 2, `${b.id} tier ${t + 1}: ${gs.length} gates, ${b.mats(t).length} materials`);
    for (const m of b.mats(t)) { mats.add(m.item); check(!!ITEMS[m.item] && m.qty > 0, `${b.id} tier ${t + 1}: unknown material ${m.item}`); }
  }
  for (const b of BUILDINGS) for (let t = 1; t <= TIERS; t++) for (const o of b.produce?.(t) ?? []) check(!!ITEMS[o.item], `${b.id} produces unknown ${o.item}`);
  const missing = SKILL_IDS.filter(id => !gated.has(id));
  console.log(`${BUILDINGS.length} workshops × ${TIERS} tiers; gates name ${[...gated].filter(g => g !== 'total' && g !== 'combat').length} of 19 skills plus Total and Combat level; ${mats.size} different materials, all in the item registry`);
  check(missing.length === 0, `skills never required: ${missing.join(', ')}`);
  for (const w of WORKERS) { const worth = w.out.reduce((t, o) => t + Math.floor(ITEMS[o.item].value * 1.1) * o.qty, 0); check(worth <= w.upkeep, `${w.id}: output sells for ${worth} against ${w.upkeep} upkeep`); }
  // Build everything, hall first.
  const s = newPlayer(1); s.rng = 4; for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[99]; s.aetherCache = true;
  check(upgrade(s, 'hall') !== null && sanctumLevel(s) === 0, 'an upgrade without materials must be refused');
  const stock = () => { for (const b of BUILDINGS) for (const m of plan(s, b).mats) addItem(s, m.item, m.qty); s.gc += 3e6; };
  stock(); check(upgrade(s, 'smithy') === 'Raise the Command Hall first', 'the Command Hall caps the other workshops');
  let spent = 0;
  for (let t = 1; t <= TIERS; t++) for (const b of BUILDINGS) { stock(); const g0 = s.gc; const err = upgrade(s, b.id); spent += g0 - s.gc; check(err === null && tierOf(s, b.id) === t, `${b.id} → tier ${t}: ${err}`); }
  const m = collectMods(s);
  console.log(`fully built: Sanctum ${sanctumLevel(s)}/40, Grand Architect=${s.sanctum.architect}, ${k(spent)} GC in fees; global XP +${m.xpPct}%, Forging speed +${fx(s, 'speed', 'forging')}% with ${fx(s, 'proc', 'forging')}% double action, +${fx(s, 'runeExtra')} runes a stone, ${fx(s, 'stoneSave')}% stones kept, attack +${m.toHit}, AC +${m.ac}, combat XP +${m.combatXpPct}%, Relic slots ${relicSlots(s)}, offline cap ${offlineCapTicks(s) / 6000}h`);
  check(sanctumLevel(s) === BUILDINGS.length * TIERS && s.sanctum.architect && m.xpPct === 15 && relicSlots(s) === 5 && offlineCapTicks(s) === 144000 && m.combatXpPct === 25 && TITLES.find(t => t.id === 'architect')!.has(s), 'tier-5 Sanctum effects');
  // 24 hours away: double actions, stone keeping, extra runes, deliveries, auto-smelt, a paid crew, five relics, Item XP and tapered siphons.
  const away = deserialize(serialize(s)); away.rng = 77; setLevels(away, { aethertech: 60 });
  away.relics.unlocked = ['lectors_tome', 'tally_stones', 'prospector_lodestone', 'brass_astrolabe', 'forge_censer']; away.relics.slotted = [...away.relics.unlocked];
  away.toolbelt.hatchet = 'sunforged_hatchet'; away.augments.sunforged_hatchet = { xp: 0, gizmos: [{ perk: 'honed', rank: 3 }, null] }; away.charge = 50000; addItem(away, 'charge_cell', 200); addItem(away, 'aetheric_siphon', 10);
  addItem(away, 'sunforged_ore', 4000); addItem(away, 'starlight_leviathan', 500); away.gc = 1e6; away.sanctum.workers = { quartermaster: true, quarry: true };
  const v0 = { ...away.vault }, gc0 = away.gc; startAction(away, 'chop_starwood');
  const plainS = newPlayer(1); plainS.rng = 77; setLevels(plainS, { forestry: 99 }); plainS.toolbelt.hatchet = 'sunforged_hatchet'; startAction(plainS, 'chop_starwood'); simulateOffline(plainS, 12 * 3600 * 1000);
  backfillLog(away);
  const copy = deserialize(serialize(away)); const sum = simulateOffline(away, 30 * 3600 * 1000); simulateOffline(copy, 30 * 3600 * 1000);
  const d = (id: string) => (away.vault[id] ?? 0) - (v0[id] ?? 0);
  console.log(`30h away → ${sum.simulatedTicks / 6000}h simulated (capped=${sum.capped}); Starlight logs ${d('starwood_log')} (unbuilt, 12h: ${count(plainS, 'starwood_log')}), Forestry XP/hr ${k((sum.xp.forestry ?? 0) / 24)} vs ${k((plainS.skills.forestry.xp - XP_TABLE[99]) / 12)}; auto-smelt ${d('sunforged_bar')} ingots; crew ${d('blank_runestone')} stones; ${d('cooked_starlight_leviathan')} fish cooked; upkeep ${k(gc0 - away.gc)} GC; siphons ${10 - count(away, 'aetheric_siphon')} across two 12-hour taper windows; relics active ${away.relics.slotted.filter(Boolean).length}; Rested ${away.sanctum.rested} ticks`);
  check(sum.simulatedTicks === 144000 && sum.capped && d('sunforged_bar') > 500 && d('blank_runestone') === 3600 && d('cooked_starlight_leviathan') === 500 && gc0 - away.gc > 80000 && count(away, 'aetheric_siphon') === 0 && away.sanctum.rested === 12000 && !!away.activity, '24-hour offline Sanctum run');
  check((sum.xp.forestry ?? 0) / 24 > (plainS.skills.forestry.xp - XP_TABLE[99]) / 12 * 1.6 && serialize({ ...away, lastSeen: 0 }) === serialize({ ...copy, lastSeen: 0 }), 'Sanctum run should be far faster and replay identically');
  // Runes: extra per stone and stones kept, yet nothing here can be sold.
  const rc = deserialize(serialize(s)); rc.rng = 3; rc.vault.blank_runestone = 6000; const r0 = count(rc, 'sunfire_rune'); startAction(rc, 'imbue_sunfire'); for (let i = 0; i < 4000 && rc.activity; i++) tick(rc);
  const usedStones = 6000 - count(rc, 'blank_runestone'), runes = count(rc, 'sunfire_rune') - r0;
  console.log(`Sunfire Altar at tier 5: ${usedStones} stones → ${runes} runes (${(runes / usedStones).toFixed(2)} a stone used; unbuilt 1.00); runes, Ward Scrolls, Catalysts and Charge Cells now sell for ${sell(rc, 'sunfire_rune', 10)} GC`);
  check(runes / usedStones > 5.5 && sell(rc, 'sunfire_rune', 10) === 0 && sell(rc, 'scroll_shielding', 1) === 0 && ITEMS.charge_cell.noSell === true, 'Observatory runes');
  // Old saves start at tier 0 with no bonuses; names, titles and settings survive JSON and Base64.
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.sanctum; delete old.playerName; delete old.settings;
  const mig = deserialize(JSON.stringify(old));
  check(sanctumLevel(mig) === 0 && fx(mig, 'speed', 'forging') === 0 && mig.playerName === 'Wanderer' && mig.settings.named === false && mig.relics.slotted.length === 5, 'old saves must load at tier 0');
  s.playerName = cleanName('  Aria   Stormveil ')!; s.selectedTitleId = 'architect'; s.settings.density = 'compact'; s.settings.mute = true;
  const viaJson = deserialize(serialize(s)), via64 = fromSaveText(toBase64(s));
  console.log(`old save → Sanctum ${sanctumLevel(mig)}/40, name "${mig.playerName}"; profile "${displayName(s)}" → JSON "${displayName(viaJson)}" → Base64 (${toBase64(s).length} chars) "${displayName(via64)}"; cleanName('a')=${cleanName('a')}, 40 chars → ${cleanName('x'.repeat(40))!.length}`);
  check(displayName(viaJson) === 'Aria Stormveil, the Grand Architect' && displayName(via64) === displayName(viaJson) && via64.settings.density === 'compact' && via64.settings.mute && sanctumLevel(via64) === BUILDINGS.length * TIERS && cleanName('a') === null && cleanName('<b>') === null, 'profile and settings round-trip');
  void sanctumRun;
}


// ---------------------------------------------------------------- Ranch
console.log('\n== Beast & Herb Ranch ==');
{
  for (const sd of SEEDS) check(!!ITEMS[sd.id] && !!ITEMS[sd.crop] && !ITEMS[sd.id].buyable, `seed ${sd.id}`);
  for (const sp of SPECIES) { check(!!ITEMS[unchecked(sp.id)] && ITEMS[unchecked(sp.id)].noSell === true && !!ITEMS[sp.produce[0]] && !ITEMS[sp.produce[0]].buyable && sp.from.every(m => MONSTERS[m]?.drops.some(d => d.item === unchecked(sp.id))), `species ${sp.id}`); }
  check(RANCH_SHOP.every(w => !w.item || ITEMS[w.item].noSell === true), 'bean-shop goods must not be sellable');
  const mk = () => { const s = newPlayer(1); s.rng = 12; s.aetherCache = true; for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[99]; for (const b of BUILDINGS) s.sanctum.tiers[b.id] = 5; sizeRanch(s); sizeFleet(s);
    for (const sd of SEEDS) addItem(s, sd.id, 3); addItem(s, 'supercompost', 6); addItem(s, unchecked('beetle'), 2); addItem(s, unchecked('drake'), 2); addItem(s, 'bitterleaf', 2000); addItem(s, 'minnow', 4000); return s; };
  const s = mk();
  check(s.ranch.plots.length === 6 && s.ranch.pens.length === 3 && house(s, 0, 'drake') !== null, 'six plots, three pens, and a drake does not fit a Small Pen');
  SEEDS.slice(4).forEach((sd, i) => check(plant(s, i, sd.id) === null, `plant ${sd.id}`));
  for (let i = 0; i < 2; i++) { check(house(s, 0, 'beetle') === null && house(s, 2, 'drake') === null, 'house'); }
  fill(s, 0); fill(s, 2);
  const copy = deserialize(serialize(s)); const xp0 = s.skills.farming.xp;
  const sum = simulateOffline(s, 24 * 3600 * 1000); simulateOffline(copy, 24 * 3600 * 1000);
  const pen0 = s.ranch.pens[0], pen2 = s.ranch.pens[2];
  console.log(`24h away (idle): plots ripe ${s.ranch.plots.filter(p => p && p.t >= SEEDS.find(x => x.id === p.seed)!.minutes * 100).length}/6; beetles ${pen0.animals.map(a => ['Baby', 'Adolescent', 'Adult', 'Elder'][a.stage] + (a.traits.length ? '[' + a.traits + ']' : '')).join(', ')} · trough ${Math.floor(pen0.trough)} · produce ${pen0.out.toFixed(1)} · newborn ${pen0.born}; drakes ${pen2.animals.map(a => ['Baby', 'Adolescent', 'Adult', 'Elder'][a.stage]).join(', ')} · trough ${Math.floor(pen2.trough)}; ready=${ranchReady(s)}`);
  check(sum.simulatedTicks === 144000 && s.ranch.plots.every(p => p && p.t > 0) && pen0.animals.slice(0, 2).every(a => a.stage === 3) && pen0.trough < 240 && pen0.out > 3 && pen2.animals.slice(0, 2).every(a => a.stage === 3) && serialize({ ...s, lastSeen: 0 }) === serialize({ ...copy, lastSeen: 0 }), 'crops, feeding, ageing and breeding must run deterministically over 24 hours away');
  const starved = mk(); house(starved, 0, 'beetle'); simulateOffline(starved, 12 * 3600 * 1000); check(starved.ranch.pens[0].animals[0].stage === 0 && starved.ranch.pens[0].animals[0].t === 0, 'an empty trough must pause growth');
  const herbs0 = count(s, 'grimy_wyrmgrass'), n = harvestAll(s), got = collect(s, 0), beans = sellAnimal(s, 0, s.ranch.pens[0].animals.length - 1);
  check(setTotem(s, 0, 2, 0) === null && setTotem(s, 1, 2, 0) !== null && setTotem(s, 1, 0, 0) === null, 'totems: one of each kind, Elders only');
  const m = collectMods(s);
  console.log(`harvested ${n} plots (+${k(s.skills.farming.xp - xp0)} Farming XP for the day, Grimy Wyrmgrass +${count(s, 'grimy_wyrmgrass') - herbs0}, Essence ${count(s, 'botanical_essence')}), collected ${got} Silk Thread, traded a beetle for ${beans} beans; totems ${s.ranch.totems.join(' + ')} → save bonus +${m.saveBonus}`);
  check(n === 6 && got >= 3 && beans >= 1 && m.saveBonus >= 1 && s.skills.farming.xp - xp0 > 0 && s.skills.farming.xp - xp0 < 40000 && count(s, 'grimy_wyrmgrass') > herbs0 && count(s, 'grimy_abyssal_nightshade') >= 6 && count(s, 'botanical_essence') >= 1, 'harvest, produce, beans and totem perks');
  s.ranch.beans = 200; for (const w of RANCH_SHOP) check(buyRanch(s, w.id) === null, `buy ${w.id}`); check(buyRanch(s, 'seed_saver') !== null && count(s, 'sundrop_potion') === 1 && plant(s, 0, 'bitterleaf_seed') === null && sundrop(s) === null && harvestAll(s) === 1, 'bean shop and Sundrop Potion');
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.ranch; const mig = deserialize(JSON.stringify(old)), again = deserialize(serialize(mig));
  console.log(`old save → starter pack: ${count(mig, 'bitterleaf_seed')} + ${count(mig, 'silvermint_seed')} seeds, ${count(mig, unchecked('beetle'))} Young Moss Beetles; reloaded ${count(again, unchecked('beetle'))} (not twice); plots ${mig.ranch.plots.length}, pens ${mig.ranch.pens.length}`);
  check(count(mig, 'bitterleaf_seed') === 2 && count(mig, 'silvermint_seed') === 2 && count(mig, unchecked('beetle')) === 2 && count(again, unchecked('beetle')) === 2 && mig.ranch.plots.length === plotsAt(lvl(mig, 'farming')) && mig.ranch.pens.length === 0, 'Ranch migration');
}


// ---------------------------------------------------------------- Treasure Trails
console.log('\n== Treasure Trails ==');
{
  const max = newPlayer(1); max.rng = 31; for (const id in max.skills) max.skills[id as SkillId].xp = XP_TABLE[99]; max.aetherCache = true; for (const b of BUILDINGS) max.sanctum.tiers[b.id] = 5;
  const fresh = newPlayer(1); fresh.rng = 32;
  const kinds: Record<string, Set<string>> = {};
  for (const who of [max, fresh]) for (const t of TRAIL_TIERS) for (let i = 0; i < 300; i++) { const st = rollStep(who, t.id); (kinds[t.id] ??= new Set()).add(st.kind);
    const ok = st.kind === 'kill' ? !!MONSTERS[st.id] && MONSTERS[st.id].bountyLevel <= lvl(who, 'bounty') : st.kind === 'skill' ? !!ACTIONS[st.id] && skillUnlocked(who, ACTIONS[st.id].skill) : st.kind === 'gear' ? !!ITEMS[st.id] && ACTION_LIST.some(a => a.outputs?.[0].item === st.id) : st.seq!.length === st.need;
    check(ok && st.need > 0 && stepText(st).length > 8, `${t.id}: unreachable step ${st.kind} ${st.id}`); }
  console.log(`steps by tier: ${TRAIL_TIERS.map(t => `${t.name} ${t.steps[0]}–${t.steps[1]} [${[...kinds[t.id]].sort().join(', ')}]`).join(' · ')}`);
  for (const t of TRAIL_TIERS) check(!!ITEMS[clueId(t.id)] && ITEMS[clueId(t.id)].noSell === true && ITEMS[casketId(t.id)].noSell === true, `${t.id} clue and casket`);
  check(TRAIL_TIERS.slice(0, 4).every(t => CREATURES.some(m => m.drops.some(d => d.item === clueId(t.id))) && ACTION_LIST.some(a => a.drops?.some(d => d.item === clueId(t.id)))) && BOSSES.every(b => b.drops.some(d => d.item === clueId('elite'))) && MONSTERS.aurelion.drops.some(d => d.item === clueId('master')), 'every tier needs a creature, a gathering and a boss source');
  check(FORTUNATE.length >= 30 && FORTUNATE.every(f => ITEMS[f.id].noSell && !!ACTIONS['disasm_' + f.id] && ACTIONS['disasm_' + f.id].salvage!.profile === 'fortunate') && MEGA_IDS.every(id => ITEMS[id].noSell) && [...FORTUNATE.map(f => f.id), ...MEGA_IDS].every(id => LOG_TABS.find(t => t.id === 'trails')!.entries.some(e => e.key === id)) && MEGA_IDS.every(id => !LOG_REQUIRED.includes(id)), 'Fortunate items and mega-rares: unsellable, disassemble to Fortunate Components, all in the Collection Log');
  // A live Easy trail from a starter clue, start to casket.
  const s = fighter(60, 'melee', false, 41); addItem(s, 'venison_pie', 1e5); s.combat.useTeleport = false;
  check(count(s, clueId('easy')) === 2 && openClue(s, 'easy') === null && openClue(s, 'easy') !== null && !!s.trails.active, 'open a starter clue');
  let guard = 0; const seen: string[] = [];
  while (s.trails.active && guard++ < 40) { const st = activeStep(s)!; seen.push(st.kind);
    if (st.kind === 'kill') { startCombat(s, st.id); for (let i = 0; i < 20000 && st.have < st.need; i++) { tick(s); if (!s.activity) startCombat(s, st.id); } stopActivity(s); }
    else if (st.kind === 'skill') { const a = ACTIONS[st.id]; s.skills[a.skill].xp = Math.max(s.skills[a.skill].xp, XP_TABLE[Math.max(a.level, 30)]); for (const inp of a.inputs ?? []) addItem(s, inp.item, inp.qty * 400); if (a.toolSlot && !s.toolbelt[a.toolSlot]) s.toolbelt[a.toolSlot] = ITEM_LIST.find(x => x.tool?.slot === a.toolSlot)!.id; startAction(s, st.id); for (let i = 0; i < 20000 && st.have < st.need && s.activity; i++) tick(s); stopActivity(s); }
    else if (st.kind === 'gear') { check(verifyGear(s) !== null, 'gear check must fail without the item'); addItem(s, st.id, 1); check(verifyGear(s) === null && count(s, st.id) === 1, 'gear check keeps the item'); continue; }
    check(st.have >= st.need, `step ${st.kind} ${st.id} stuck at ${st.have}/${st.need}`); claimStep(s); }
  const loot = openCasket(s, 'easy')!;
  console.log(`Easy trail walked live: steps ${seen.join(' → ')} → casket with ${loot.length} slots (${loot.map(l => l.gc ? l.gc + ' GC' : l.qty + '× ' + ITEMS[l.item!].name).join(', ')}), +${s.trails.points} Trail Points`);
  check(!s.trails.active && s.trails.done.easy === 1 && loot.length === 3 && s.trails.points === 2, 'a finished trail pays a casket and points');
  // Offline: a Hard kill step and then a skill step finish while away with the satchel; without it the trail waits at the finished step.
  const off = (satchel: boolean) => { const o = fighter(80, 'ranged', false, 43); o.aetherCache = true; addItem(o, 'spiced_stew', 1e5); o.combat.useTeleport = false; if (satchel) o.trails.perks.satchel = true;
    o.trails.active = { tier: 'hard', i: 0, rerolled: false, steps: [{ kind: 'kill', id: 'cinder_knight', need: 15, have: 0 }, { kind: 'kill', id: 'cinder_knight', need: 15, have: 0 }] }; startCombat(o, 'cinder_knight'); backfillLog(o);
    const c = deserialize(serialize(o)); const sum = simulateOffline(o, 24 * 3600 * 1000); simulateOffline(c, 24 * 3600 * 1000); return { o, sum, same: serialize({ ...o, lastSeen: 0 }) === serialize({ ...c, lastSeen: 0 }) }; };
  const withS = off(true), without = off(false);
  console.log(`12h away on a Hard trail: with the satchel ${withS.sum.trailSteps} steps and ${count(withS.o, casketId('hard'))} casket; without it step 1 waits at ${without.o.trails.active!.steps[0].have}/15 to be claimed; clues picked up ${count(withS.o, clueId('hard'))} Hard`);
  check(withS.same && without.same && withS.sum.trailSteps === 2 && count(withS.o, casketId('hard')) === 1 && !withS.o.trails.active && without.o.trails.active!.i === 0 && without.o.trails.active!.steps[0].have === 15 && count(withS.o, clueId('hard')) > 0 && count(withS.o, clueId('hard')) <= 50, 'offline trail progress');
  // Casket tables against their declared weights, and the cap.
  const o = newPlayer(1); o.rng = 5; let slots = 0, fort = 0, mega = 0, gc0 = o.gc; o.vault[casketId('master')] = 4000;
  for (let i = 0; i < 4000; i++) for (const l of openCasket(o, 'master')!) { slots++; if (l.rare === 'fortunate') fort++; if (l.rare === 'mega') mega++; }
  console.log(`4,000 Master caskets: ${slots} slots, Fortunate ${(fort / slots * 100).toFixed(1)}% (declared 12%), mega-rares ${mega} (declared 1 in 1,000: expect ~${(slots / 1000).toFixed(0)}), ${k((o.gc - gc0) / 4000)} GC a casket, ${new Set(FORTUNATE.filter(f => count(o, f.id) > 0).map(f => f.id)).size}/30 Fortunate items seen`);
  check(slots >= 24000 && Math.abs(fort / slots - 0.12) < 0.01 && mega >= 10 && mega <= 42 && FORTUNATE.every(f => count(o, f.id) > 0), 'casket weights');
  addItem(o, clueId('easy'), 999); check(count(o, clueId('easy')) === 25, 'clue cap of 25'); o.trails.points = 500; for (const w of TRAIL_SHOP) check(buyTrail(o, w.id) === null, 'buy ' + w.id); for (let i = 0; i < 4; i++) buyTrail(o, 'outfit');
  addItem(o, clueId('easy'), 999); for (const t of ['medium', 'hard', 'elite']) addItem(o, clueId(t), 2); o.sanctum.tiers.observatory = 1;
  check(count(o, clueId('easy')) === 50 && o.trails.outfit === 5 && buyTrail(o, 'outfit') !== null && combineMaster(o) === null && count(o, clueId('master')) === 1 && downgrade(o, 'elite') === null && count(o, clueId('hard')) === 2 && downgrade(o, 'easy') !== null, 'satchel cap, outfit, Master combine and converter');
  o.trails.active = { tier: 'master', i: 0, rerolled: false, steps: [{ kind: 'puzzle', id: 'lock', need: 3, have: 0, seq: [2, 0, 4] }] };
  check(pressRune(o, 2) && !pressRune(o, 1) && activeStep(o)!.have === 0 && pressRune(o, 2) && pressRune(o, 0) && pressRune(o, 4) && !o.trails.active && count(o, casketId('master')) === 1, 'Rune Sequence Lock');
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.trails; const mig = deserialize(JSON.stringify(old)), again = deserialize(serialize(mig));
  console.log(`old save → ${count(mig, clueId('easy'))} sealed Easy clues, reloaded ${count(again, clueId('easy'))} (not twice)`);
  check(count(mig, clueId('easy')) === 2 && count(again, clueId('easy')) === 2 && !mig.trails.active, 'Trails migration');
}

console.log('\n== Astral Skyport ==');
{
  check(SECTORS.length === 6 && GOODS.length === 12 && GOODS.every(g => !!ITEMS[g.id] && !ITEMS[g.id].buyable), 'six sectors, twelve trade goods the Exchange never stocks');
  check(SCRIMS.length === 6 && BLUEPRINTS.length === 9 && SUPERIOR_SETS.every(set => SET_SLOTS.every(sl => ITEMS[`superior_${set.id}_${sl}`]?.noSell === true)), 'six scrimshaws, three Superior sets of four unsellable pieces');
  for (const set of SUPERIOR_SETS) for (const sl of SET_SLOTS) { const it = ITEMS[`superior_${set.id}_${sl}`], e = it.equip!, base = ITEMS[set.base[sl]];
    check(!!base && (sl === 'weapon' ? e.weapon!.bonus === base.equip!.weapon!.bonus + set.plus : e.ac === (base.equip!.ac ?? 0) + set.plus) && e.reqs![set.skill] === set.req && set.req >= 88 && set.req <= 92, `${it.name} improves on ${base?.name}`); }
  const fresh = newPlayer(1); check(!skyGate(fresh) && !skyOpen(fresh) && !fresh.sky.started && fresh.sky.ships.length === 0, 'a new game starts with the Skyport locked');
  fresh.skills.forging.xp = fresh.skills.angling.xp = XP_TABLE[70]; check(skyGate(fresh) && !skyOpen(fresh), 'two skills at 70 meet the gate, but the Dockyard must still be built');
  const mk = (seed = 77) => { const s = newPlayer(1); s.rng = seed; s.aetherCache = true; for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[99]; for (const b of BUILDINGS) s.sanctum.tiers[b.id] = 5; sizeRanch(s); sizeFleet(s); backfillLog(s); return s; };
  const s = mk();
  check(s.sky.started && s.sky.ships.length === 4 && s.sky.crew.length === 3 && s.sky.chimes === 60 && s.sky.board.length === 4 && s.sky.tavern.length === 3, 'opening the port: four ships, three sailors, 60 chimes, a board and a tavern');
  const v = { ...s.sky.board[0] }, crew = autoCrew(s, 0, v), pct = successPct(shipStats(s, 0, crew), v.need), dur = voyageTicks(s, 0, v, crew);
  check(launch(s, 0, 0, crew) === null && launch(s, 0, 0, crew) !== null && launch(s, 1, 0, crew) !== null && collectVoyage(s, 0) === null, 'launch once; a ship at sea, crew at sea and an unreturned ship are all refused');
  const copy = deserialize(serialize(s));
  simulateOffline(s, (dur - 10) * 600); check(s.sky.ships[0].voyage!.left === 10, 'the voyage clock counts game ticks');
  simulateOffline(s, 10 * 600); for (let i = 0; i < dur; i++) tick(copy);
  const xpBefore = s.sky.crew.map(c => c.xp + [...Array(c.rank - 1)].reduce((t, _x, i) => t + 30 * (i + 1) * (i + 1), 0));
  const r1 = collectVoyage(s, 0)!, r2 = collectVoyage(copy, 0)!;
  const gained = s.sky.crew.map((c, i) => c.xp + [...Array(c.rank - 1)].reduce((t, _x, j) => t + 30 * (j + 1) * (j + 1), 0) - xpBefore[i]);
  console.log(`2h voyage at ${pct}%: ${r1.ok ? 'success' : 'failure'}, ${r1.chimes} chimes, goods ${JSON.stringify(r1.goods)}; crew XP +${gained.join('/')}; offline and tick-by-tick agree: ${JSON.stringify(r1) === JSON.stringify(r2)}`);
  check(JSON.stringify(r1) === JSON.stringify(r2) && JSON.stringify(s.sky) === JSON.stringify(copy.sky) && s.rng === copy.rng, 'a voyage resolves identically offline and tick by tick');
  check(r1.pct === pct && gained.every(g => g === v.hours * 10 * (r1.ok ? 1 : 0.5)) && s.sky.chimes === 60 + r1.chimes && r1.goods.every(g => count(s, g[0]) === g[1]), 'crew XP, chimes and goods match the result');
  // A long campaign: success frequency tracks the quoted chance, the fleet walks through all six sectors, and nothing it brings home can be bought back.
  const c = mk(5); c.sky.chimes = 1e6; let quoted = 0, won = 0, n = 0, hurt = 0; const seen = new Set<string>();
  for (let round = 0; round < 900 && n < 1500; round++) {
    for (let i = c.sky.tavern.length - 1; i >= 0; i--) { const t = c.sky.tavern[i]; if (t.trait ? !c.sky.crew.some(x => x.trait === t.trait) : c.sky.crew.length < 21) hire(c, i); } refreshTavern(c);
    for (let sh = 0; sh < 4; sh++) for (let p = 0; p < 4; p++) upgradePart(c, sh, p);
    for (let sh = 0; sh < 4; sh++) { if (c.sky.ships[sh].voyage || !c.sky.board.length) continue; const vi = Math.max(0, ['story', 'scroll', 'goods'].map(kd => c.sky.board.findIndex(b => b.kind === kd)).find(x => x >= 0) ?? 0), cr = autoCrew(c, sh, c.sky.board[vi]); if (!cr.length) continue; const q = successPct(shipStats(c, sh, cr), c.sky.board[vi].need); if (launch(c, sh, vi, cr) === null) { quoted += q; n++; } }
    addItem(c, 'sunforged_bar', 50); addItem(c, 'starwood_log', 50); addItem(c, 'void_rune', 50); addItem(c, 'clockwork_gears', 50);
    simulateOffline(c, 4 * 3600 * 1000);
    for (let sh = 0; sh < 4; sh++) { const r = collectVoyage(c, sh); if (r) { if (r.ok) won++; if (r.injured) hurt++; r.goods.forEach(g => seen.add(g[0])); } }
  }
  const done = c.sky.ships.reduce((t, sh) => t - (sh.voyage ? 1 : 0), n);
  console.log(`campaign: ${done} voyages, ${(100 * won / done).toFixed(1)}% won against ${(quoted / n).toFixed(1)}% quoted, ${hurt} injuries, sector ${sectorOf(c) + 1}, ${seen.size}/12 goods, blueprints ${Object.keys(c.sky.blueprints).length}/9, stories ${Object.keys(c.sky.stories).length}/3, top rank ${Math.max(...c.sky.crew.map(x => x.rank))}`);
  check(Math.abs(100 * won / done - quoted / n) < 4 && sectorOf(c) === 5 && seen.size === 12 && Object.keys(c.sky.blueprints).length === 9 && Object.keys(c.sky.stories).length === 3 && c.sky.crew.some(x => x.rank === 10) && hurt > 0 && won / done > 0.6, 'campaign: quoted odds hold, all sectors, goods and blueprints are reachable');
  check(c.sky.crew.length <= 25 && c.sky.ships.every(sh => sh.parts.every(p => p === 3)), 'roster cap of 25 and fully fitted ships');
  const life = mk(9); life.sky.chimes = 400; check(buyLifeboat(life) === null && buyLifeboat(life) !== null, 'Lifeboat & Ward Crystal'); let lifeHurt = 0;
  for (let i = 0; i < 60; i++) { if (!life.sky.board.length) simulateOffline(life, 4 * 3600 * 1000); launch(life, 0, 0, [life.sky.crew[0].id]); life.sky.ships[0].voyage!.need = [9999, 9999, 9999]; simulateOffline(life, 16 * 3600 * 1000); if (collectVoyage(life, 0)!.injured) lifeHurt++; }
  check(lifeHurt === 0 && life.sky.crew[0].xp + life.sky.crew[0].rank > 1, 'with the Lifeboat nobody is injured, and failed voyages still teach');
  // Scrimshaws: the mods apply only while switched on, charged and doing their kind of work, live and offline; only then does the charge drain.
  const z = mk(3); z.sky.blueprints.fortitude = z.sky.blueprints.deep = true; for (const g of GOODS) addItem(z, g.id, 60);
  check(carve(z, 'vampyrism') !== null && carve(z, 'fortitude') === null && carve(z, 'deep') === null && z.sky.pocket.id === 'fortitude' && z.sky.charge.fortitude === SCRIM_TICKS, 'carving needs the blueprint; the first scrimshaw goes into the pocket');
  const ac0 = collectMods(z).ac ?? 0; check(scrimOn(z) === null, 'no activity: the scrimshaw rests');
  startCombat(z, 'moss_beetle'); const hp0 = maxHp(z);
  check(scrimOn(z) === 'fortitude' && (collectMods(z).ac ?? 0) === ac0 + 2 && (collectMods(z).maxHpPct ?? 0) >= 15, 'Fortitude: +2 AC and +15% max HP in combat');
  for (let i = 0; i < 100; i++) tick(z); check(z.sky.charge.fortitude === SCRIM_TICKS - 100, 'live: 100 ticks of combat drain 100 ticks of charge');
  const off = simulateOffline(z, 1000 * 600); check(z.sky.charge.fortitude === SCRIM_TICKS - 100 - off.simulatedTicks && off.simulatedTicks === 1000, 'offline: the charge drains tick for tick');
  z.sky.pocket.on = false; const held = z.sky.charge.fortitude; simulateOffline(z, 500 * 600); check(z.sky.charge.fortitude === held && scrimOn(z) === null && (collectMods(z).ac ?? 0) === ac0 && maxHp(z) < hp0, 'switched off: no drain, no bonus');
  z.sky.pocket.on = true; stopActivity(z); z.toolbelt.harpoon = 'runesteel_harpoon'; addItem(z, 'marsh_grubs', 50000); z.bait = 'marsh_grubs'; check(startAction(z, 'fish_monkfish') === null, 'start fishing'); simulateOffline(z, 300 * 600);
  check(z.sky.charge.fortitude === held && scrimOn(z) === null, 'a combat scrimshaw does nothing (and loses nothing) while skilling');
  setPocket(z, 'deep'); const zc = deserialize(serialize(z)); zc.sky.pocket.on = false; const f0 = count(z, 'starlight_leviathan');
  check(scrimOn(z) === 'deep' && collectMods(z).anglingSpeedPct! >= 12, 'the Deep: +12% Angling speed while fishing');
  simulateOffline(z, 6000 * 600); simulateOffline(zc, 6000 * 600);
  const fishOn = Object.entries(z.vault).filter(([id]) => ITEMS[id].category === 'fish').reduce((t, x) => t + x[1], 0), fishOff = Object.entries(zc.vault).filter(([id]) => ITEMS[id].category === 'fish').reduce((t, x) => t + x[1], 0);
  console.log(`an hour's fishing offline: ${fishOn} fish with the Scrimshaw of the Deep, ${fishOff} without; charge left ${(z.sky.charge.deep / 6000).toFixed(2)}h vs ${(zc.sky.charge.deep / 6000).toFixed(2)}h`);
  check(z.sky.charge.deep === SCRIM_TICKS - 6000 && zc.sky.charge.deep === SCRIM_TICKS && fishOn > fishOff * 1.1 && f0 >= 0, 'offline skilling: the Deep catches more and drains; switched off it does neither');
  const spd = collectMods(z).anglingSpeedPct!; z.sky.charge.deep = 1; tick(z); check(z.sky.charge.deep === 0 && scrimOn(z) === null && collectMods(z).anglingSpeedPct === spd - 12, 'an empty scrimshaw stops working');
  const tide = count(z, 'tideglass'); check(carve(z, 'deep') === null && count(z, 'tideglass') === tide - 4 && z.sky.charge.deep === SCRIM_TICKS && carve(z, 'deep') !== null, 'recharging costs half the goods and refuses when full');
  // Superior gear
  z.sky.blueprints.set_vanguard = true; const baseBody = ITEMS[SUPERIOR_SETS[0].base.body];
  check(makeSuperior(z, 'vanguard', 'body') !== null, 'Superior gear needs its base piece'); addItem(z, baseBody.id, 1);
  check(makeSuperior(z, 'vanguard', 'body') === null && count(z, 'superior_vanguard_body') === 1 && count(z, baseBody.id) === 0 && makeSuperior(z, 'weaver', 'body') !== null && sell(z, 'superior_vanguard_body', 1) === 0, 'Superior gear: made from the base piece and trade goods, blueprint required, never sold');
  check(equip(z, 'superior_vanguard_body') === null || z.equipment.body === 'superior_vanguard_body', 'Superior gear can be worn');
  // Codex and capes
  const tab = LOG_TABS.find(t => t.id === 'skyport')!; check(!!tab && tab.entries.length === 5 + 12 + 6 + 12 + 3 + 1, `Astral Skyport log has ${tab?.entries.length} entries`);
  const cp = capeProgress(c); console.log('  ' + [...cp.completionist, ...cp.trimmed].filter(q => q.label.startsWith('Skyport')).map(q => `${q.label} ${q.have}/${q.need}`).join(' · ')); check(cp.completionist.some(q => q.label.includes('Celestial Horizon') && q.have >= q.need) && cp.completionist.some(q => q.label.includes('Scrimshaw blueprints')) && cp.trimmed.some(q => q.label.includes('Story Voyage')), 'cape requirements: Sector 6, blueprints, Story Voyages');
  // Old saves
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.sky; const mig = deserialize(JSON.stringify(old)), again = deserialize(serialize(mig));
  console.log(`old save → Skyport ${skyOpen(mig) ? 'open' : skyGate(mig) ? 'gate met, Dockyard not built' : 'locked'}; ${mig.sky.ships.length} ships, ${mig.sky.crew.length} crew`);
  check(!skyOpen(mig) && mig.sky.ships.length === 0 && !mig.sky.started && serialize(again) === serialize(mig), 'an old save loads with the Skyport locked and reloads unchanged');
  old.sanctum = { ...(old.sanctum ?? {}), tiers: { ...(old.sanctum?.tiers ?? {}), dockyard: 2 } }; for (const k of ['forging', 'forestry']) old.skills[k].xp = XP_TABLE[75];
  const ready = deserialize(JSON.stringify(old)); check(skyOpen(ready) && ready.sky.ships.length === 2 && ready.sky.crew.length === 3 && serialize(deserialize(serialize(ready))) === serialize(ready), 'a save that already meets the requirements opens the port at once, and reloads unchanged');
  const junk = deserialize(JSON.stringify({ ...old, sky: { crew: [{ role: 'nope' }, { id: 1, role: 'marine', rank: 99, xp: -5 }], ships: [{ parts: [9, -1], voyage: { kind: 'x' } }], pocket: { id: 'bogus' }, charge: { bogus: 5, deep: 1e9 }, blueprints: { nope: true, deep: true } } }));
  check(junk.sky.crew.length >= 1 && junk.sky.crew[0].rank === 10 && junk.sky.ships[0].parts[0] === 3 && junk.sky.ships[0].voyage === null && junk.sky.pocket.id === null && junk.sky.charge.bogus === undefined && junk.sky.blueprints.nope === undefined && junk.sky.blueprints.deep === true, 'a damaged Skyport block is cleaned on load');
}

console.log('\n== Farming: plots by level, crops, and migration ==');
{
  check(LIVE_SKILLS.length === 20 && LIVE_SKILLS.includes('farming') && PACED_SKILLS.includes('farming'), 'Farming is the 20th skill and sits on the gathering curve');
  console.log(`plots by Farming level: ${[1, 17, 18, 39, 40, 64, 65, 87, 88, 99].map(L => `L${L}=${plotsAt(L)}`).join(' ')}; blight-proof and +10% growth at ${GREENFINGER}`);
  check(plotsAt(1) === 2 && plotsAt(17) === 2 && plotsAt(18) === 3 && plotsAt(39) === 3 && plotsAt(40) === 4 && plotsAt(64) === 4 && plotsAt(65) === 5 && plotsAt(87) === 5 && plotsAt(88) === 6 && plotsAt(99) === 6 && PLOT_LEVELS.join() === '1,1,18,40,65,88', 'plot unlock levels 1/1/18/40/65/88');
  { // each plot's own bonus, and the three composts
    const { PLOTS, COMPOST: C } = await import('../src/data/ranch'); const { blightChance } = await import('../src/engine/ranch');
    check(PLOTS.map(p => p.yield).join() === '1,1,1.1,1.15,1.2,1.3' && blightChance(0) === 0.15 && Math.abs(blightChance(3) - 0.05) < 1e-9 && blightChance(5) === 0 && PLOTS[4].seedReturn === 0.1 && PLOTS[5].immune === true, 'plot bonuses: yield 1/1/1.1/1.15/1.2/1.3, plot 4 blights 10 points less, plot 5 returns seeds, plot 6 is immune');
    check(C.map(c => c.id).join() === ',ash_compost,supercompost,ultracompost' && C.map(c => c.yield).join() === '0,0.25,0.5,0.75' && C[3].xp === 0.1 && !!ITEMS.ultracompost && ACTION_LIST.some(a => a.outputs?.[0]?.item === 'ultracompost' && a.skill === 'pyromancy'), 'three composts, the third made at the hearth');
    const grow = (plot: number, dung: number, n = 3000) => { const g = newPlayer(7); g.skills.farming.xp = XP_TABLE[89]; sizeRanch(g); addItem(g, 'bitterleaf_seed', n); let herbs = 0, seeds0 = n, xp0 = g.skills.farming.xp, halved = 0;
      for (let i = 0; i < n; i++) { plant(g, plot, 'bitterleaf_seed'); g.ranch.plots[plot]!.t = 1e9; g.ranch.plots[plot]!.compost = dung; const b = count(g, grimy('bitterleaf')); harvest(g, plot); const got = count(g, grimy('bitterleaf')) - b; herbs += got; if (got <= 5 * PLOTS[plot].yield) halved++; }
      return { herbs: herbs / n, back: (count(g, 'bitterleaf_seed')) / seeds0, xp: (g.skills.farming.xp - xp0) / n, halved: halved / n }; };
    const p1 = grow(0, 0), p3 = grow(2, 0), p4 = grow(3, 0), p5 = grow(4, 0), p6 = grow(5, 0), u = grow(0, 3), sc = grow(0, 2);
    console.log(`harvest per bitterleaf crop: plot 1 ${p1.herbs.toFixed(2)} · plot 3 ${p3.herbs.toFixed(2)} · plot 4 ${p4.herbs.toFixed(2)} · plot 5 ${p5.herbs.toFixed(2)} (seed back ${(p5.back * 100).toFixed(1)}%) · plot 6 ${p6.herbs.toFixed(2)}; ultracompost on plot 1 ${u.herbs.toFixed(2)} and ${u.xp.toFixed(0)} XP against ${p1.xp.toFixed(0)}`);
    check(p3.herbs > p1.herbs * 1.07 && p4.herbs > p3.herbs * 1.05 && p5.herbs > p4.herbs * 0.97 && p5.herbs > p3.herbs * 1.05 && p6.herbs > p5.herbs * 1.09 && p5.back - p1.back > 0.07 && p5.back - p1.back < 0.13 && p6.herbs / 8 > 1.28, 'later plots harvest more, plot 5 returns about one seed in ten, plot 6 never blights');
    check(Math.abs(u.herbs / 8 - 1.75) < 0.05 && Math.abs(u.xp / p1.xp - 1.1) < 1e-6 && Math.abs(sc.xp / p1.xp - 1.05) < 1e-6 && Math.abs(sc.herbs / 8 - 1.5) < 0.05, 'Ultracompost: +75% harvest and +10% XP; Supercompost +50% and +5%');
  }
  const f = newPlayer(1); sizeRanch(f); check(f.ranch.plots.length === 2 && plant(f, 2, 'bitterleaf_seed') !== null, 'a new game has two plots');
  addItem(f, 'silvermint_seed', 2); addItem(f, 'bitterleaf_seed', 4);
  check(plant(f, 0, 'silvermint_seed') === `Needs Farming 9` && plant(f, 0, 'bitterleaf_seed') === null && plant(f, 1, 'bitterleaf_seed') === null, 'seeds are gated by Farming level');
  // growth: live ticks and time away must agree, with or without something else running
  const live = deserialize(serialize(f)), away = deserialize(serialize(f)), busy = deserialize(serialize(f));
  startAction(busy, 'forage_bitterleaf'); const busyLive = deserialize(serialize(busy));
  for (let i = 0; i < 4800; i++) tick(live); simulateOffline(away, 4800 * 600);
  for (let i = 0; i < 4800; i++) tick(busyLive); simulateOffline(busy, 4800 * 600);
  check(live.ranch.plots.every(ripe) && away.ranch.plots.every(ripe) && live.ranch.plots[0]!.t === away.ranch.plots[0]!.t && serialize({ ...busy, lastSeen: 0, offSiphon: busyLive.offSiphon }) === serialize({ ...busyLive, lastSeen: 0 }) && busy.ranch.plots.filter(Boolean).every(ripe) && busy.ranch.plots.length === plotsAt(lvl(busy, 'farming')), '48 minutes live and 48 minutes away ripen the same 45-minute crop (growth is counted in six-minute steps)');
  const half = deserialize(serialize(f)); simulateOffline(half, 2000 * 600); check(!half.ranch.plots.some(ripe) && half.ranch.plots[0]!.t === 1800 && !harvest(half, 0), 'an unripe crop cannot be harvested');
  const fx0 = away.skills.farming.xp, ax0 = away.skills.apothecary.xp; check(harvestAll(away) === 2 && count(away, grimy('bitterleaf')) >= 6 && count(away, 'bitterleaf') === 0 && away.skills.farming.xp > fx0 && away.skills.apothecary.xp === ax0, 'a harvest gives grimy herbs and Farming XP (no Apothecary XP)');
  // the level opens plots as it rises, in play and on load
  busy.skills.farming.xp = XP_TABLE[40]; for (let i = 0; i < 700; i++) tick(busy); check(busy.ranch.plots.length === 4, 'reaching level 40 opens the fourth plot without a reload');
  const g = newPlayer(1); g.skills.farming.xp = XP_TABLE[90]; sizeRanch(g); addItem(g, 'bitterleaf_seed', 400); let blighted = 0;
  for (let i = 0; i < 300; i++) { plant(g, 0, 'bitterleaf_seed'); g.ranch.plots[0]!.t = 1e9; const b = count(g, grimy('bitterleaf')); harvest(g, 0); if (count(g, grimy('bitterleaf')) - b < 6) blighted++; }
  check(g.ranch.plots.length === 6 && blighted === 0, 'a level-90 gardener never loses a crop to blight');
  const t5 = newPlayer(1); t5.skills.farming.xp = XP_TABLE[99]; t5.sanctum.tiers.terraces = 5; sizeRanch(t5); addItem(t5, 'wyrmgrass_seed', 1); plant(t5, 0, 'wyrmgrass_seed'); simulateOffline(t5, 216 * 60 * 1000); check(!ripe(t5.ranch.plots[0]), 'not ripe a step early'); simulateOffline(t5, 6 * 60 * 1000);
  check(ripe(t5.ranch.plots[0]) && fx(t5, 'growth') === 40 && fx(t5, 'cropYield') === 25, 'Terraces tier 5 and level 90: a 5½-hour crop ripens in 3 h 42 m');
  // an old save: Farming takes the Apothecary level that used to gate herb beds and seeds, plots follow, and nothing in the vault is lost
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); check(old.skills.farming === undefined, 'the fixture predates Farming');
  old.ranch = { plots: [{ seed: 'frostcap_spore', t: 500, compost: 1 }, null, null, null, null, { seed: 'meadowmint_seed', t: 4500, compost: 0 }], pens: [], totems: [null, null], beans: 3, perks: {}, starter: true };
  old.activity = { kind: 'skill', actionId: 'forage_duskpetal', progress: 0, resting: false, done: 4 }; old.vault.minor_healing = 7; old.vault.flask_of_water = 4; old.vault.rat_tail = 5; old.vault.bog_slime = 3; old.vault.stalker_gland = 2; old.combat.autoPotions = ['supreme_keen_tonic', 'supreme_might_elixir', 'emberward']; old.tick = 5;
  const mig = deserialize(JSON.stringify(old)), told = [...migrationNotes], again = deserialize(serialize(mig));
  // the fixture holds the old six herbs, the old reagents and the old potions: every one maps onto the new matrix, and counts are kept
  const expect: Record<string, number> = {}, part: Record<string, number> = {}; let oldIds = 0;
  for (const id in old.vault) { const [nid, each] = mapId(id); if (nid !== id) oldIds++; if (each === 1) expect[nid] = (expect[nid] ?? 0) + old.vault[id]; else part[nid] = (part[nid] ?? 0) + old.vault[id] * each; }
  for (const id in part) expect[id] = (expect[id] ?? 0) + Math.max(1, Math.round(part[id]));
  const herbs = ['meadowmint', 'thistlewort', 'emberleaf', 'duskpetal', 'frostcap', 'starbloom'].filter(h => old.vault[h]), pots = Object.keys(old.vault).filter(id => /healing|tonic|elixir|brew|ward$|antivenom|draught/.test(id) && !ITEMS[id]);
  const lost = Object.keys(expect).filter(id => ITEMS[id] && count(mig, id) < expect[id]);
  console.log(`old save → Farming ${lvl(mig, 'farming')} (Apothecary ${lvl(mig, 'apothecary')}), ${mig.ranch.plots.length} plots (${mig.ranch.plots.filter(Boolean).length} still planted); ${oldIds} old ids mapped: ${herbs.length} kinds of herb, ${pots.length} kinds of old potion → ${Object.keys(mig.vault).filter(id => ITEMS[id].category === 'potion').map(id => `${count(mig, id)}× ${ITEMS[id].name}`).join(', ')}; activity ${mig.activity?.kind === 'skill' ? mig.activity.actionId : 'none'}; auto-consume ${mig.combat.autoPotions.join(', ')}`);
  check(mig.skills.farming.xp === mig.skills.apothecary.xp && mig.ranch.plots.length === 6 && mig.ranch.plots[0]?.seed === 'bloodthorn_seed' && mig.ranch.plots[5]?.seed === 'bitterleaf_seed' && mig.ranch.beans === 3, 'Farming level, all six plots and what is planted survive (seeds under their new names)');
  check(oldIds >= 15 && herbs.length > 0 && pots.length > 5 && lost.length === 0 && Object.keys(mig.vault).every(id => !!ITEMS[id]), `every old herb, reagent and potion maps to a real item and no count is lost (${lost.join(', ')})`);
  check(herbs.every(h => count(mig, mapId(h)[0]) === old.vault[h]) && count(mig, 'bitterleaf') === old.vault.meadowmint && count(mig, 'beetle_shell') >= 5 && count(mig, 'venom_sac') >= 5 && count(mig, 'minor_vigor') >= 7 && !mig.vault.flask_of_water && count(mig, 'vial_of_water') === (old.vault.vial_of_water ?? 0) + 12 + 100, 'herbs 1:1, merged reagents add up, each old Flask of Water is three Glass Vials, and the 100 starter vials are granted once');
  check(mig.combat.autoPotions.join() === 'supreme_warlord,dragonfire_shield' && again.combat.autoPotions.join() === mig.combat.autoPotions.join() && count(again, 'vial_of_water') === count(mig, 'vial_of_water') && again.skills.farming.xp === mig.skills.farming.xp && serialize(again) === serialize(mig), 'the auto-consume list follows the conversion, and the save reloads unchanged (the migration runs once)');
  check(told.some(n => /carries new names/.test(n)) && !migrationNotes.some(n => /carries new names/.test(n)), 'the player is told what changed, once');
  check(mig.activity?.kind === 'skill' && mig.activity.actionId === 'forage_sunpetal' && startAction(mig, 'forage_bloodthorn') === null && plant(mig, 1, 'bloodthorn_seed') !== 'Needs Farming 58', 'the running herb bed carries on under its new name, and Farming 61 can still forage and plant what it could');
  check(serialize(fromSaveText(toBase64(mig))) === serialize(mig), 'Base64 round trip');
}

console.log('\n== Apothecary: ten herbs, three vessels, twenty recipes ==');
{
  const apo = ACTION_LIST.filter(a => a.skill === 'apothecary'), mixes = apo.filter(a => a.group === 'Mix');
  console.log(`${apo.filter(a => a.group === 'Wash').length} washes · ${apo.filter(a => a.group === 'Infuse').length} infusions · ${mixes.length} potions; secondaries: ${[...new Set(POTIONS.flatMap(p => p.with.map(w => ITEMS[w.item].name)))].length} kinds`);
  check(!ACTION_LIST.some(a => a.skill === 'apothecary' && (a.mode === 'forage' || a.mode === 'gather')) && ACTION_LIST.filter(a => a.mode === 'forage').every(a => a.skill === 'farming' && HERB_IDS.some(h => a.outputs![0].item === grimy(h))), 'no herb is grown or picked in Apothecary; herb beds are Farming and give grimy herbs');
  // the ladder: ten herbs at the specified levels, each with a seed, a bed, a wash and one infusion in its own vessel
  const LADDER: [string, number][] = [['bitterleaf', 1], ['silvermint', 9], ['amberroot', 18], ['gloomcap', 28], ['sunpetal', 38], ['tidekelp', 48], ['bloodthorn', 58], ['wyrmgrass', 70], ['starlight_lotus', 81], ['abyssal_nightshade', 92]];
  check(HERB_IDS.join() === LADDER.map(l => l[0]).join() && LADDER.every(([h, L]) => ACTIONS['wash_' + h].level === L && ACTIONS['forage_' + h].level === L && ACTIONS['make_' + unf(h)].level === L && SEEDS.some(sd => sd.crop === h && sd.level === L)), 'ten herbs at 1/9/18/28/38/48/58/70/81/92, each with a seed, a herb bed, a wash and an infusion');
  check(SEEDS.length === 10 && SEEDS[0].minutes === 45 && SEEDS[9].minutes === 480 && SEEDS.every((sd, i) => i === 0 || (sd.minutes > SEEDS[i - 1].minutes && sd.xp > SEEDS[i - 1].xp)), 'ten seed tiers from 45 minutes to 8 hours');
  for (const h of HERB_IDS) {
    check(!!ITEMS[grimy(h)] && ITEMS[grimy(h)].buyable === true && !ITEMS[h].buyable && !!ITEMS[unf(h)], `${h}: grimy, washed and infusion items`);
    check(ACTION_LIST.filter(a => a.inputs?.some(i => i.item === grimy(h))).every(a => a.id === 'wash_' + h || a.mode === 'disassemble'), `Grimy ${h} can only be washed`);
    check(Math.ceil(ITEMS[grimy(h)].value * BUY_MARKUP) > ITEMS[h].value, `washing ${h} bought from the Exchange is not a flip`);
    check(MONSTER_LIST.some(m => m.drops.some(d => d.item === grimy(h) || d.item === SEEDS.find(sd => sd.crop === h)!.id)), `${h}: some creature carries the herb or its seed`);
  }
  check(VESSELS.map(v => v.doses).join() === '3,4,6' && VESSELS.map(v => v.artificing).join() === '1,45,75' && VESSELS.every(v => ITEMS[v.id].buyable && ACTIONS['blow_' + v.id]?.skill === 'artificing' && ACTIONS['blow_' + v.id].level === v.artificing), 'three water vessels: 3, 4 and 6 doses, blown in Artificing at 1, 45 and 75 and stocked by the Exchange');
  check(HERB_IDS.map(h => vesselOf(h).doses).join() === '3,3,3,3,4,4,4,6,6,6' && HERB_IDS.every(h => ACTIONS['make_' + unf(h)].inputs!.map(i => i.item).join() === `${h},${vesselOf(h).id}`), 'herbs 1–4 steep in glass, 5–7 in runic crystal, 8–10 in an aether-sealed flask');
  // the matrix: exactly the twenty recipes, at their levels, with their vessel's doses
  const MATRIX: [string, number, string, number][] = [['minor_vigor', 1, 'bitterleaf', 3], ['warriors_edge', 5, 'bitterleaf', 3], ['ironbark_ward', 12, 'silvermint', 3], ['artisans_haste', 16, 'silvermint', 3], ['deadeye_precision', 22, 'amberroot', 3], ['prospectors_focus', 27, 'amberroot', 3], ['arcane_conduit', 33, 'gloomcap', 3], ['spirit_channeling', 38, 'gloomcap', 3],
    ['grand_combat_bastion', 44, 'sunpetal', 4], ['antivenom_ward', 49, 'sunpetal', 4], ['leviathans_bounty', 54, 'tidekelp', 4], ['dragonfire_shield', 60, 'tidekelp', 4], ['executioners_fury', 65, 'bloodthorn', 4], ['bounty_hunters_draught', 71, 'bloodthorn', 4],
    ['supreme_warlord', 76, 'wyrmgrass', 6], ['grandmaster_crafter', 82, 'wyrmgrass', 6], ['astral_surge', 87, 'starlight_lotus', 6], ['aether_surge', 93, 'starlight_lotus', 6], ['elder_sovereign', 96, 'abyssal_nightshade', 6], ['apex_runestone', 99, 'abyssal_nightshade', 6]];
  check(mixes.length === 20 && ITEM_LIST.filter(i => i.category === 'potion').length === 20 && MATRIX.every(([id, L, herb, doses]) => { const a = ACTIONS['make_' + id]; return a && a.level === L && a.inputs![0].item === unf(herb) && a.outputs![0].qty === doses && ITEMS[id].doses === doses; }), 'exactly the twenty recipes, each at its level, on its herb, giving its vessel’s doses');
  check(['Grand Combat Bastion', 'Supreme Warlord Flask', 'Astral Surge Flask'].every(n => ITEM_LIST.some(i => i.name === n)) && ACTIONS.make_apex_runestone.inputs!.some(i => i.item === 'astral_surge') && ACTIONS.make_supreme_warlord.inputs!.some(i => i.item === 'grand_combat_bastion'), 'the three renamed potions, and the recipes that take a dose of them');
  check(mixes.every(a => a.inputs!.length >= 2 && HERB_IDS.some(h => a.inputs![0].item === unf(h)) && !a.inputs!.some(i => HERB_IDS.includes(i.item) || i.item.startsWith('grimy_')) && !!a.chain), 'every potion is an infusion plus a secondary: no herb, washed or grimy, goes straight into one');
  check(MONSTER_LIST.every(m => m.drops.every(d => !HERB_IDS.includes(d.item))) && MONSTER_LIST.some(m => m.drops.some(d => d.item === grimy('wyrmgrass'))), 'creatures drop herbs grimy');
  // every secondary really comes from its listed source
  const dropped = (id: string) => MONSTER_LIST.filter(m => m.drops.some(d => d.item === id));
  const byProduct = (skill: SkillId, id: string, level: number, group?: string) => ACTION_LIST.some(a => a.skill === skill && a.level <= level && (!group || a.group === group) && a.drops?.some(d => d.item === id));
  const SOURCE: Record<string, () => boolean> = {
    beetle_shell: () => dropped('beetle_shell').some(m => m.level <= 5) && ITEMS.beetle_shell.buyable === true,
    copper_sliver: () => ACTIONS.mine_copper_ore.drops!.some(d => d.item === 'copper_sliver'),
    boar_tusk: () => dropped('boar_tusk').some(m => m.level <= 15),
    pine_resin: () => byProduct('forestry', 'pine_resin', 1),
    hawk_feather: () => dropped('hawk_feather').some(m => m.level <= 23) && dropped('hawk_feather').length >= 4,
    quartz_dust: () => byProduct('quarrying', 'quartz_dust', 1),
    cave_moss: () => dropped('cave_moss').some(m => m.realm === 'ironcrag'),
    ground_bone: () => dropped('ground_bone').some(m => m.level <= 38),
    ember_ash: () => dropped('ember_ash').some(m => m.level <= 44),
    venom_sac: () => dropped('venom_sac').some(m => m.level <= 49),
    deep_sea_fish_oil: () => byProduct('angling', 'deep_sea_fish_oil', 54) && !byProduct('angling', 'deep_sea_fish_oil', 39),
    wyvern_scale: () => dropped('wyvern_scale').some(m => m.level <= 70),
    crimson_golem_core: () => dropped('crimson_golem_core').some(m => m.level <= 65),
    soul_charm_dust: () => byProduct('soulbinding', 'soul_charm_dust', 99, 'Pouches'),   // and every finished contract, checked below
    grand_combat_bastion: () => !!ACTIONS.make_grand_combat_bastion,
    drake_scale: () => SPECIES.some(sp => sp.produce[0] === 'drake_scale'),
    starlight_sawdust: () => byProduct('forestry', 'starlight_sawdust', 82) && !byProduct('forestry', 'starlight_sawdust', 53),
    void_crystal: () => GOODS.some(g => g.id === 'void_crystal') && dropped('void_crystal').some(m => m.realm === 'astral'),
    phoenix_plume: () => SPECIES.some(sp => sp.produce[0] === 'phoenix_plume'),
    ancient_bones: () => GOODS.some(g => g.id === 'ancient_bones' && g.sector === Math.max(...GOODS.map(x => x.sector))),
    astral_surge: () => !!ACTIONS.make_astral_surge,
    prismatic_essence: () => BOSSES.every(b => b.drops.some(d => d.item === 'prismatic_essence')) && CREATURES.every(m => !m.drops.some(d => d.item === 'prismatic_essence')),
  };
  const used = [...new Set(POTIONS.flatMap(p => p.with.map(w => w.item)))];
  check(used.length === 22 && used.every(id => SOURCE[id]?.()), `a secondary has no working source: ${used.filter(id => !SOURCE[id]?.()).join(', ')}`);
  { const b = fighter(60, 'ranged'); b.skills.bounty.xp = XP_TABLE[60]; assignBounty(b); const t = b.bountyTask!; t.remaining = 1; const m = MONSTERS[t.monsterId]; startCombat(b, m.id); b.hp = 1e6; for (let i = 0; i < 4000 && b.bountyTask; i++) tick(b);
    check(!b.bountyTask && count(b, 'soul_charm_dust') >= 1, 'a finished Bounty contract pays Soul Charm Dust'); }
  // no Exchange flips: nothing here can be bought, worked and sold for more, even with a double craft on every action
  const cost = (id: string, depth = 0): number => { if (ITEMS[id].buyable) return Math.ceil(ITEMS[id].value * BUY_MARKUP); const a = depth < 6 ? ACTION_LIST.find(x => (x.skill === 'apothecary' || x.group === 'Glassblowing') && x.outputs?.[0]?.item === id) : undefined; return a ? a.inputs!.reduce((t, i) => t + cost(i.item, depth + 1) * i.qty, 0) / a.outputs![0].qty : Infinity; };
  const made = ACTION_LIST.filter(a => (a.skill === 'apothecary' || a.group === 'Glassblowing') && a.outputs?.length), flips = made.filter(a => ITEMS[a.outputs![0].item].value * 1.1 > cost(a.outputs![0].item)).map(a => a.id), buyable = made.filter(a => isFinite(cost(a.outputs![0].item))).map(a => a.outputs![0].item);
  console.log(`bought entirely from the Exchange: ${[...new Set(buyable)].map(id => `${ITEMS[id].name} costs ${cost(id).toFixed(1)}, sells ${ITEMS[id].value}`).join(' · ')}`);
  check(flips.length === 0 && ['beetle_shell', ...VESSELS.map(v => v.id)].every(id => ITEMS[id].buyable) && used.filter(id => id !== 'beetle_shell').every(id => !ITEMS[id].buyable) && ACTION_LIST.filter(a => (a.mode === 'craft' || a.mode === 'cook') && a.outputs?.length && a.inputs?.length).every(a => a.outputs!.reduce((t, o) => t + ITEMS[o.item].value * o.qty, 0) * 1.1 <= a.inputs!.reduce((t, i) => t + Math.ceil(ITEMS[i.item].value * BUY_MARKUP) * i.qty, 0) + 1),
    `Exchange flips (even with a double craft on one action in ten): ${flips.join(', ')}`);
  // one batch, started on the finished potion, works through all three steps; live and offline agree
  const P = 'deadeye_precision', MAKE = ACTIONS['make_' + P];
  const mk = () => { const s = newPlayer(1); s.rng = 41; s.skills.apothecary.xp = XP_TABLE[40]; addItem(s, grimy('amberroot'), 300); addItem(s, 'hawk_feather', 300); addItem(s, 'vial_of_water', 400); return s; };
  const s = mk(); check(chainBlocker(s, MAKE) === null && stepFor(s, MAKE).id === 'wash_amberroot', 'with only grimy herbs the batch starts by washing');
  check(startAction(s, MAKE.id) === null, 'start the batch'); const order: string[] = []; const copy = deserialize(serialize(s));
  for (let i = 0; i < 6; i++) { order.push(stepFor(s, MAKE).group); const done = (s.activity as any).done; while (s.activity && (s.activity as any).done === done) tick(s); }
  check(order.join('>') === 'Wash>Infuse>Mix>Wash>Infuse>Mix' && count(s, P) === 6, `step order ${order.join('>')}, ${count(s, P)} doses from two mixes`);
  const sum = simulateOffline(copy, 3600 * 1000); const lv = deserialize(serialize(mk())); startAction(lv, MAKE.id); for (let i = 0; i < 6000 && lv.activity; i++) tick(lv);
  console.log(`one hour from 300 grimy herbs: ${count(copy, P)} doses of ${ITEMS[P].name}, ${k(sum.xp.apothecary ?? 0)} Apothecary XP, stopped: ${sum.stoppedReason}; left over: grimy ${count(copy, grimy('amberroot'))}, washed ${count(copy, 'amberroot')}, infusions ${count(copy, unf('amberroot'))}, vials ${count(copy, 'vial_of_water')}`);
  check(count(copy, P) === 900 && count(copy, grimy('amberroot')) === 0 && count(copy, 'amberroot') === 0 && count(copy, unf('amberroot')) === 0 && count(copy, 'vial_of_water') === 200 && /Hawk Feather|Grimy Amberroot/.test(sum.stoppedReason ?? ''), 'offline: 300 grimy herbs and 300 of the 500 glass vials become 900 doses with nothing left half-made, and the batch stops when the ingredients run out');
  check(count(lv, P) === count(copy, P) && lv.skills.apothecary.xp === copy.skills.apothecary.xp && lv.rng === copy.rng, 'live ticks and offline catch-up give the same result');
  // enforcement: the right vessel, the secondary, and a potion that needs another potion
  const e = mk(); delete e.vault.vial_of_water; check(/Glass Vial of Water/.test(startAction(e, MAKE.id) ?? '') && !e.activity, 'without water the batch names what is missing and does not wash the herbs away');
  const e2 = mk(); delete e2.vault.hawk_feather; check(/Hawk Feather/.test(startAction(e2, MAKE.id) ?? ''), 'without the secondary nothing is washed or infused');
  const e3 = newPlayer(1); e3.skills.apothecary.xp = XP_TABLE[60]; addItem(e3, 'sunpetal', 10); addItem(e3, 'vial_of_water', 10); check(/Runic Crystal Vial of Water/.test(startAction(e3, 'make_unf_sunpetal') ?? ''), 'a herb cannot be steeped in the wrong vessel: Sunpetal needs a Runic Crystal Vial');
  addItem(e3, 'crystal_vial_of_water', 10); addItem(e3, 'ember_ash', 10); startAction(e3, 'make_grand_combat_bastion'); for (let i = 0; i < 400 && e3.activity; i++) tick(e3);
  check(count(e3, 'grand_combat_bastion') === 40 && count(e3, 'crystal_vial_of_water') === 0 && count(e3, 'vial_of_water') === 110, 'ten Sunpetal in ten crystal vials make 40 doses of Grand Combat Bastion; the glass vials are untouched');
  const w = newPlayer(1); w.skills.apothecary.xp = XP_TABLE[80]; addItem(w, grimy('wyrmgrass'), 2); addItem(w, 'aether_flask_of_water', 2); addItem(w, 'drake_scale', 2);
  check(/Grand Combat Bastion|Sunpetal|Ember Ash/.test(startAction(w, 'make_supreme_warlord') ?? ''), 'an Supreme Warlord Flask cannot be started without a Bastion dose or the means to brew one');
  addItem(w, 'grand_combat_bastion', 2); check(startAction(w, 'make_supreme_warlord') === null, 'with the doses in the vault it starts'); for (let i = 0; i < 200 && w.activity; i++) tick(w);
  check(count(w, 'supreme_warlord') === 12 && count(w, 'grand_combat_bastion') === 0 && count(w, 'drake_scale') === 0, 'two flasks: 12 doses, using one Bastion dose and one Drake Scale each');
  // pace: the whole workflow sits on the artisan curve at every band
  for (const [id, L] of [['make_minor_vigor', 1], ['make_arcane_conduit', 33], ['make_dragonfire_shield', 60], ['make_astral_surge', 87]] as [string, number][]) {
    const p = newPlayer(1); p.skills.apothecary.xp = XP_TABLE[L]; const c = chainRates(p, ACTIONS[id]), want = targetRate('artisan', L);
    check(Math.abs(c.xpHr / want - 1) < 0.12 && c.perHour === 1000 * ACTIONS[id].outputs![0].qty, `${id}: workflow ${k(c.xpHr)} XP/hr against the curve's ${k(want)}, ${c.perHour} doses an hour`);
  }
  const dis = ACTION_LIST.filter(a => a.mode === 'disassemble').map(a => a.inputs![0].item); check(HERB_IDS.every(h => dis.includes(grimy(h)) && dis.includes(unf(h))), 'grimy herbs and infusions can be disassembled like other goods');
}

console.log('\n== Previews against play: every skill ==');
{
  // No Training Method Types, Combat Drills or Marked Quarry: the section was removed. Saves that carried a choice load cleanly without it.
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); old.method = { quarrying: 'drilling', forestry: 'heartwood' }; old.combat.drill = 'reckless_vanguard'; old.bountyTask = { monsterId: 'thorn_wolf', remaining: 4, total: 9, marked: true }; old.freshStart = 2; (old.skills.forestry as any).fresh = true;
  const mig = deserialize(JSON.stringify(old)), out = JSON.parse(serialize(mig));
  check(!('method' in out) && !('drill' in out.combat) && out.bountyTask?.remaining === 4 && !('marked' in out.bountyTask) && !('freshStart' in out) && !('fresh' in out.skills.forestry) && serialize(deserialize(serialize(mig))) === serialize(mig), 'a save with a method type, a drill, a Marked Quarry and Fresh Start fields loads without them; the contract carries on as an ordinary one');
  // raw materials only: a workflow recipe washes and infuses for itself, as it does in play
  const stock = (s: PlayerState, a: ActionDefinition) => { for (const [d, n] of workflow(a)) for (const i of d.inputs ?? []) if (!d.chain?.[i.item]) addItem(s, i.item, Math.ceil(n) * i.qty * 400000); s.gc = 5e9; };
  let rows = 0, worst = { off: 0, what: '' }, worstI = { off: 0, what: '' }, worstG = { off: 0, what: '' }, worstO = { off: 0, what: '' };
  const lines: string[] = [], off = (a: number, b: number) => (b === 0 ? (a === 0 ? 0 : 1) : Math.abs(a / b - 1)), HOURS = 8;
  for (const skill of PACED_SKILLS) {
    const L = 90, probe = newPlayer(1); probe.skills[skill].xp = XP_TABLE[L]; probe.gc = 1e9; if (skill === 'pyromancy') probe.warmth = { ticks: 1e9, pct: 6 };   // a tended hearth is already warm
    for (const slot of ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon', 'pouch'] as const) probe.toolbelt[slot] = ITEM_LIST.filter(i => i.tool?.slot === slot && i.tool.level <= L).sort((x, y) => y.tier - x.tier)[0]?.id ?? null;
    const ref = ACTION_LIST.filter(x => x.skill === skill && x.level <= L && x.mode !== 'restore' && x.mode !== 'disassemble' && !x.drops?.length && !x.inputs?.some(i => BOSS_GATED.includes(i.item) || ITEMS[i.item].category === 'potion')).sort((x, y) => ratesFor(probe, y).xpHr - ratesFor(probe, x).xpHr)[0]
      ?? ACTION_LIST.filter(x => x.skill === skill && x.level <= L && x.mode !== 'restore').sort((x, y) => ratesFor(probe, y).xpHr - ratesFor(probe, x).xpHr)[0];
    const s = deserialize(serialize(probe)); s.rng = 4242; stock(s, ref);
    const pre = ratesFor(s, ref), ch = ref.chain ? chainRates(s, ref) : null, want = { xp: ch ? ch.xpHr : pre.xpHr, items: skill === 'angling' ? pre.itemsHr : ch ? ch.perHour : pre.perHour * (ref.outputs ?? []).reduce((t, o) => t + o.qty, 0) * (1 + pre.double) * (1 - pre.burn), gc: pre.gcHr };
    const outs = new Set<string>((ref.outputs ?? []).map(o => o.item)); if (skill === 'angling' && SPOT[ref.id]?.by) outs.add(ACTIONS[SPOT[ref.id].by!.id].outputs![0].item);   // the bycatch is part of the haul
    const  have = (p: PlayerState) => [...outs].reduce((t, i) => t + count(p, i), 0), x0 = s.skills[skill].xp, i0 = have(s);
    check(startAction(s, ref.id) === null, `${skill}: ${ref.id} will not start`);
    for (let i = 0; i < HOURS * 6000; i++) tick(s);
    const got = { xp: (s.skills[skill].xp - x0) / HOURS, items: (have(s) - i0) / HOURS };
    const dx = off(got.xp, want.xp), di = ref.mode === 'imbue' ? 0 : off(got.items, want.items);
    rows++; if (dx > worst.off) worst = { off: dx, what: skill }; if (di > worstI.off) worstI = { off: di, what: skill };
    const tol = skill === 'forestry' ? 0.03 : 0.01;   // Forestry's grove outcome is lumpy: Felling Focus windows and grove timers give an 8 h run a standard deviation near 0.8%
    check(dx < tol && di < tol, `${skill} on ${ref.id}: previewed ${k(want.xp)} XP and ${want.items.toFixed(0)} items an hour; ${HOURS} h of ticks gave ${k(got.xp)} and ${got.items.toFixed(0)}`);
    // GC/hr: the preview is the Exchange value of what was made less what was used
    if (!ref.chain && !ref.drops?.length) { const worth = (p: PlayerState) => Object.entries(p.vault).reduce((t, [id, q]) => t + ITEMS[id].value * q, 0); const b = deserialize(serialize(probe)); b.rng = 7; stock(b, ref); const w0 = worth(b); startAction(b, ref.id); for (let i = 0; i < HOURS * 6000; i++) tick(b);
      const dg = Math.abs((worth(b) - w0) / HOURS - want.gc) / Math.max(1, Math.abs(want.gc), want.xp * 0.05); if (dg > worstG.off) worstG = { off: dg, what: skill }; check(dg < 0.01, `${skill} on ${ref.id}: previewed ${k(want.gc)} GC an hour, the vault's value moved by ${k((worth(b) - w0) / HOURS)}`); }
    // away from the keyboard the same task earns the same
    const b = deserialize(serialize(probe)); b.rng = 4242; stock(b, ref); const bx = b.skills[skill].xp, bi = have(b);
    startAction(b, ref.id); simulateOffline(b, HOURS * 3600 * 1000); const ox = (b.skills[skill].xp - bx) / HOURS, oi = (have(b) - bi) / HOURS, o = Math.max(off(ox, want.xp), ref.mode === 'imbue' ? 0 : off(oi, want.items));
    check(Math.abs(ox - got.xp) <= 1e-9 * Math.max(1, got.xp) && Math.abs(oi - got.items) <= 1e-9 * Math.max(1, got.items), `${skill}: the same seed gives the same XP and items offline as in ${HOURS} h of ticks (${k(ox)} vs ${k(got.xp)})`);
    if (o > worstO.off) worstO = { off: o, what: skill }; check(o < tol, `${skill}: offline catch-up gave ${k(ox)} XP and ${oi.toFixed(0)} items an hour against a preview of ${k(want.xp)} and ${want.items.toFixed(0)}`);
    lines.push(`  ${pad(SKILLS[skill].name, 13)}${pad(ref.name, 30)}${pad(`${k(want.xp)} xp/h`, 14)}${pad(`${want.items.toFixed(0)} items/h`, 18)}${pad(`${k(want.gc)} gc/h`, 16)}→ ticks ${k(got.xp)} xp/h, ${got.items.toFixed(0)} items/h · away ${k(ox)} xp/h, ${oi.toFixed(0)} items/h`);
  }
  console.log(`  ${pad('skill', 13)}${pad('rated on (level 90)', 30)}preview                                        measured over ${HOURS} h of ticks, and over ${HOURS} h away`); for (const l of lines) console.log(l);
  console.log(`${rows} skills: largest difference from the preview: XP ${(worst.off * 100).toFixed(2)}% (${worst.what}), items ${(worstI.off * 100).toFixed(2)}% (${worstI.what}), GC ${(worstG.off * 100).toFixed(2)}% (${worstG.what}); offline catch-up ${(worstO.off * 100).toFixed(2)}% (${worstO.what})`);
  // skilling draughts: what they add is what the preview shows, one at a time
  { const mk = (potion?: string) => { const s = newPlayer(1); s.rng = 7; s.skills.forging.xp = XP_TABLE[60]; if (potion) s.buffs.push({ id: potion, ticks: 1e9 }); return s; };
    const bar = ACTION_LIST.filter(x => x.skill === 'forging' && x.level <= 60 && x.mode === 'craft').pop()!, r = (potion?: string) => ratesFor(mk(potion), bar);
    check(Math.abs(r('artisans_haste').xpHr / r().xpHr - 1.06) < 0.002 && Math.abs(r('grandmaster_crafter').xpHr / r().xpHr - 1.12) < 0.002 && Math.abs(r('apex_runestone').xpHr / r().xpHr - 1.05) < 0.01 && Math.abs(r('grandmaster_crafter').double - 0.1) < 1e-9,
      'Haste +6% speed, Grandmaster Crafter +12% XP and 10% double crafts, Apex +5% XP');
    const s = mk('grandmaster_crafter'); for (const i of bar.inputs!) addItem(s, i.item, i.qty * 5000); const x0 = s.skills.forging.xp, want = ratesFor(s, bar); startAction(s, bar.id); for (let i = 0; i < 6000; i++) tick(s);
    check(Math.abs((s.skills.forging.xp - x0) / want.xpHr - 1) < 0.03 && Math.abs(count(s, bar.outputs![0].item) / want.itemsHr - 1) < 0.05, `an hour of ${bar.name} under Grandmaster Crafter: ${k(s.skills.forging.xp - x0)} XP and ${count(s, bar.outputs![0].item)} made against a preview of ${k(want.xpHr)} and ${want.itemsHr.toFixed(0)}`);
    const one = mk(); for (const id of ['artisans_haste', 'grandmaster_crafter', 'leviathans_bounty']) { addItem(one, id, 1); (await import('../src/engine/combat')).drinkPotion(one, id); }
    check(one.buffs.filter(b => ['artisans_haste', 'grandmaster_crafter', 'leviathans_bounty'].includes(b.id)).map(b => b.id).join() === 'leviathans_bounty', 'one skilling draught at a time: the next replaces the last');
    const f = fighter(99, 'ranged'), fa = fighter(99, 'ranged'); fa.buffs.push({ id: 'apex_runestone', ticks: 1e9 }); f.buffs.push({ id: 'elder_sovereign', ticks: 1e9 }, { id: 'astral_surge', ticks: 1e9 });
    check(collectMods(fa).xpPct === 5 && BUFFS.apex_runestone.skillXpOnly === true, 'the Apex elixir carries +5% XP, flagged as skilling-only so combat XP ignores it');
  }
  // level 1: with no Fresh Start, the estimate for the next levels is what the ticks take
  for (const [skill, id] of [['forestry', 'chop_ash'], ['angling', ACTION_LIST.find(x => x.skill === 'angling' && x.level === 1)!.id], ['farming', ACTION_LIST.find(x => x.skill === 'farming' && x.level === 1)!.id]] as [SkillId, string][]) {
    const s = newPlayer(3); s.toolbelt.hatchet = ITEM_LIST.find(i => i.tool?.slot === 'hatchet' && i.tool.level === 1)?.id ?? null; s.toolbelt.rod = ITEM_LIST.find(i => i.tool?.slot === 'rod' && i.tool.level === 1)?.id ?? null;
    let est = 0; for (let L = 1; L < 12; L++) { const p = deserialize(serialize(s)); p.skills[skill].xp = XP_TABLE[L]; est += (XP_TABLE[L + 1] - XP_TABLE[L]) / ratesFor(p, ACTIONS[id], 'standard').xpHr; }
    check(startAction(s, id) === null, `${id} will not start at level 1`); let t = 0; while (lvl(s, skill) < 12 && t < 200000) { tick(s); t++; }
    check(Math.abs(t / 6000 / est - 1) < 0.06, `${skill}: levels 1–12 estimated at ${(est * 60).toFixed(1)} min, the ticks took ${(t / 100).toFixed(1)} min`);
    console.log(`  ${SKILLS[skill].name} 1→12 with no Fresh Start: estimated ${(est * 60).toFixed(1)} min, played ${(t / 100).toFixed(1)} min`);
  }
}

console.log('\n== The ten trees, the metal ladder and the ten fish ==');
{
  const lv = (ids: string[]) => ids.map(id => ACTIONS[id]?.level).join('/');
  check(lv(['chop_ash', 'chop_oak', 'chop_willow', 'chop_maple', 'chop_yew', 'chop_ironwood', 'chop_spiritwood', 'chop_wyrmwood', 'chop_starwood', 'chop_worldroot']) === '1/10/20/30/42/54/66/76/86/95', 'ten trees at 1/10/20/30/42/54/66/76/86/95');
  check(lv(['mine_copper_ore', 'mine_tin_ore', 'mine_iron_ore', 'mine_coal', 'mine_mithryl_ore', 'mine_adamantite_ore', 'mine_cobalt_ore', 'mine_runic_ore', 'mine_aether_ore', 'mine_sunforged_ore', 'mine_aetherite_ore']) === '1/1/12/22/34/44/54/64/78/88/95', 'ores at 1/1/12/22/34/44/54/64/78/88/95');
  check(METALS.map(m => m.name).join() === 'Bronze,Iron,Steel,Mithryl,Adamantite,Cobalt,Runesteel,Drakeforged,Aetherium,Sunforged,Abyssal Aetherite' && lv(METALS.map(m => `make_${m.id}_bar`)) === '1/12/22/34/44/54/64/72/78/88/95', 'eleven metals smelted at 1/12/22/34/44/54/64/72/78/88/95');
  check(ACTIONS.make_drakeforged_bar.inputs!.map(i => i.item).join() === 'runesteel_bar,wyvern_scale' && ACTIONS.make_steel_bar.inputs!.map(i => i.item).join() === 'iron_ore,coal', 'Steel is Iron and Coal; Drakeforged is Runesteel and a wyvern scale');
  check(lv(['fish_minnow', 'fish_crayfish', 'fish_trout', 'fish_salmon', 'fish_lobster', 'fish_swordfish', 'fish_monkfish', 'fish_shark', 'fish_manta_ray', 'fish_starlight_leviathan', 'fish_abyssal_kraken']) === '1/1/12/24/35/46/56/68/78/88/95', 'fish at 1/1/12/24/35/46/56/68/78/88/95');
  // every tier is used: each log burns and makes a bow, a rod and a staff; each ore is smelted; each bar makes the full kit; each fish cooks
  const usedBy = (id: string) => ACTION_LIST.filter(a => a.mode !== 'disassemble' && a.inputs?.some(i => i.item === id));
  check(TIMBERS.every(t => ACTIONS['burn_' + t.id] && ['shortbow', 'rod', 'staff'].every(x => ITEMS[`${t.id}_${x}`])) && FISH.every(f => ACTIONS['make_cooked_' + f.id]?.skill === 'provisioning'), 'every log burns and makes a bow, rod and staff; every fish cooks');
  check(ACTION_LIST.filter(a => a.skill === 'quarrying' && a.outputs?.length && !ITEMS[a.outputs[0].item].open).every(a => usedBy(a.outputs![0].item).length > 0) && METALS.every(m => ['shortsword', 'greatsword', 'helm', 'shield', 'greaves', 'cuirass', 'hatchet', 'pickaxe', 'mattock', 'harpoon', 'arrows'].every(x => ITEMS[`${m.id}_${x}`]) && ACTION_LIST.filter(a => a.level > 99).length === 0), 'every ore is smelted, every bar makes the full kit, and nothing needs a level above 99');
  // each step of each ladder is at least as good as the one before, and offence tops out where the original ladder did
  const avg = (id: string) => { const w = ITEMS[id].equip!.weapon!; return w.dice.n * (w.dice.d + 1) / 2 + w.bonus; }, acOf = (m: string) => ['helm', 'shield', 'greaves', 'cuirass'].reduce((t, x) => t + ITEMS[`${m}_${x}`].equip!.ac!, 0);
  const rising = (xs: number[]) => xs.every((x, i) => i === 0 || x >= xs[i - 1]);
  check(rising(METALS.map(m => avg(m.id + '_greatsword'))) && rising(METALS.map(m => avg(m.id + '_shortsword'))) && rising(METALS.map(m => acOf(m.id))) && rising(TIMBERS.map(t => avg(t.id + '_shortbow'))) && rising(TIMBERS.map(t => avg(t.id + '_staff'))), 'no ladder ever steps down');
  check(avg('aetherite_greatsword') === 20 && avg('sunforged_greatsword') === 20 && avg('aetherium_greatsword') === 17 && avg('worldroot_shortbow') === 16 && acOf('aetherite') === acOf('sunforged') + 1, 'Aetherium and Sunforged keep their old figures; the last tier adds defence, not damage');
  // an old save: Cobalt and Aetherium stay exactly what they were called; everything else takes its new name with its count
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); old.tick = 9;
  Object.assign(old.vault, { cobalt_bar: 5, cobalt_cuirass: 1, cobalt_ore: 11, aetherium_greatsword: 1, aetherium_bar: 4, aether_ore: 6, obsidian_bar: 3, obsidian_shield: 1, astral_shield: 2, astral_arrows: 40, birch_log: 7, elderwood_log: 2, duskwillow_shortbow: 1, ironbark_log: 3, starlight_log: 4, charstone: 9,
    obsidian_shard: 5, astralite: 2, solarite: 1, amberglass: 3, bloodgarnet: 2, voidopal: 1, amberglass_ring: 1, mudskipper: 6, silverfin_trout: 2, cooked_stormfin_marlin: 5, suncrest_leviathan: 1, super_combat_bastion: 3, extreme_warlord: 2, astral_overload: 1, ironbark_ward: 2 });
  old.equipment.offhand = 'astral_shield'; old.toolbelt.hatchet = 'obsidian_hatchet'; old.activity = { kind: 'skill', actionId: 'chop_birch', progress: 0, resting: false, done: 2 };
  const before = { ...old.vault }, m = deserialize(JSON.stringify(old)), told = [...migrationNotes];
  const expect: Record<string, number> = {}; for (const id in before) { const [nid, each] = mapId(id); if (each === 1) expect[nid] = (expect[nid] ?? 0) + before[id]; }
  const lost = Object.keys(expect).filter(id => ITEMS[id] && count(m, id) < expect[id] - (m.equipment.offhand === id || Object.values(m.toolbelt).includes(id) ? 1 : 0));
  console.log(`old save: Cobalt Bar ${count(m, 'cobalt_bar')}, Cobalt Cuirass ${count(m, 'cobalt_cuirass')}, Aetherium Greatsword ${count(m, 'aetherium_greatsword')}; Obsidian → Adamantite Bar ${count(m, 'adamantite_bar')}; Astral → Runesteel (worn: ${m.equipment.offhand}); logs oak ${count(m, 'oak_log')} willow ${count(m, 'willow_log')} ironwood ${count(m, 'ironwood_log')} starwood ${count(m, 'starwood_log')}; hatchet ${m.toolbelt.hatchet}; activity ${m.activity?.kind === 'skill' ? m.activity.actionId : 'none'}`);
  check(count(m, 'cobalt_bar') === 5 && count(m, 'cobalt_cuirass') === 1 && count(m, 'cobalt_ore') === 11 && count(m, 'aetherium_greatsword') === 1 && count(m, 'aetherium_bar') === before.aetherium_bar && count(m, 'aether_ore') === 6 && ITEMS.cobalt_bar.name === 'Cobalt Bar' && ITEMS.aetherium_bar.name === 'Aetherium Bar', 'Cobalt and Aetherium come through a migration untouched');
  check(lost.length === 0 && Object.keys(m.vault).every(id => !!ITEMS[id]) && count(m, 'adamantite_bar') >= 3 && count(m, 'oak_log') >= 7 && count(m, 'coal') >= 9 && count(m, 'topaz') >= 3 && count(m, 'topaz_ring') >= 1 && count(m, 'minnow') >= 6 && count(m, 'cooked_monkfish') >= 5 && count(m, 'grand_combat_bastion') >= 3 && count(m, 'supreme_warlord') >= 2 && count(m, 'astral_surge') === 1 && count(m, 'ironbark_ward') === 2,
    `every renamed log, ore, bar, gem, fish and potion keeps its count under its new name (${lost.join(', ')})`);
  check(m.equipment.offhand === 'runesteel_shield' && m.toolbelt.hatchet === 'adamantite_hatchet' && m.activity?.kind === 'skill' && m.activity.actionId === 'chop_oak', 'worn gear, the tool on the belt and the running task follow the renames (worn gear stays worn even where its requirement rose)');
  check(told.some(n => /new names/.test(n)) && serialize(deserialize(serialize(m))) === serialize(m) && serialize(fromSaveText(toBase64(m))) === serialize(m), 'the player is told, and the migrated save reloads unchanged through JSON and Base64');
}

// ---------- Art Style setting: display only, on by default, survives saves, never touches the simulation ----------
{
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8'));
  check(!('art' in (old.settings ?? {})) && deserialize(JSON.stringify(old)).settings.art === true && newPlayer(1).settings.art === true, 'custom art is on by default, for new players and old saves');
  const a = deserialize(JSON.stringify(old)), b = deserialize(JSON.stringify(old)); b.settings.art = false;
  check(deserialize(serialize(b)).settings.art === false && deserialize(decodeURIComponent(escape(atob(btoa(unescape(encodeURIComponent(serialize(b)))))))).settings.art === false, 'Built-In Icons Only survives JSON and Base64 saves');
  a.lastSeen = b.lastSeen = 0; for (let i = 0; i < 3000; i++) { tick(a); tick(b); }
  b.settings.art = true; check(serialize(a) === serialize(b), 'the Art Style setting does not change the simulation');
  console.log('Art Style: on by default, saved with the profile, 3,000 ticks identical with art on and off');
}

// ---------- Tier and rarity frames (data/rarity.ts) and where an inspection card goes (ui/inspect.ts place) ----------
{
  const { FRAMES, frameOf, isSpecial, rarityLabel, rarityOf } = await import('../src/data/rarity');
  const { place } = await import('../src/ui/inspect');
  const plain = ITEM_LIST.filter(i => !isSpecial(i)), want = ['slate', 'slate', 'slate', 'verdigris', 'bronze', 'cyan', 'cyan', 'gold', 'pinnacle'];
  check(ITEM_LIST.every(i => FRAMES.includes(frameOf(i))) && plain.every(i => frameOf(i) === want[i.tier]), 'ordinary items are framed by tier: slate 1–2, verdigris 3, bronze 4, cyan 5–6, gold 7, pinnacle 8');
  check(plain.every(i => rarityOf(i) === (i.tier >= 8 ? 'pinnacle' : i.tier >= 5 ? 'rare' : i.tier >= 3 ? 'uncommon' : 'common')), 'tier bands map to common, uncommon, rare and pinnacle');
  check(BOSSES.every(b => rarityOf(ITEMS[b.boss!.trophy]) === 'trophy' && frameOf(ITEMS[b.boss!.trophy]) === 'pinnacle' && rarityLabel(ITEMS[b.boss!.trophy]) === 'Boss Trophy'), 'boss trophies take the pinnacle frame');
  check(['first_age_helm', 'aurora_dye'].every(id => frameOf(ITEMS[id]) === 'mythic') && rarityLabel(ITEMS.first_age_helm) === 'First-Age' && rarityLabel(ITEMS.aurora_dye) === 'Mythic', 'First-Age relics and Prismatic Dyes are mythic');
  check(frameOf(ITEMS.keepsake_wilds) === 'cyan' && ITEMS.keepsake_wilds.tier === 1 && rarityLabel(ITEMS.keepsake_wilds) === 'Rare' && rarityLabel(ITEMS.ash_log) === 'Low tier', 'a rare drop is framed above its tier; ordinary goods are named by tier band');
  check(ITEM_LIST.every(i => frameOf(i, true) === 'mythic') && ITEM_LIST.every(i => FRAMES.indexOf(frameOf(i)) <= FRAMES.indexOf(frameOf(i, true))), 'augmented gear always takes the top frame');
  const counts: Record<string, number> = {}; for (const i of ITEM_LIST) counts[frameOf(i)] = (counts[frameOf(i)] ?? 0) + 1;
  // Placement: wherever the trigger is, a card that fits the viewport stays inside its margin, and it stays off the trigger whenever one side has room.
  let placed = 0, outside = 0, covering = 0;
  for (const [vw, vh] of [[1920, 1080], [1280, 720], [820, 1180], [390, 844], [320, 480]]) for (const [w, h] of [[320, 180], [320, 420], [320, 640]]) {
    if (w > vw - 16 || h > vh - 16) continue;
    for (let x = 0; x <= vw - 40; x += Math.max(20, Math.floor(vw / 23))) for (let y = 0; y <= vh - 40; y += Math.max(20, Math.floor(vh / 19))) {
      const a = { left: x, top: y, width: 40, height: 40 }, p = place(a, w, h, vw, vh); placed++;
      if (p.left < 8 || p.top < 8 || p.left + w > vw - 8 || p.top + h > vh - 8) outside++;
      const room = vw - 8 - (x + 50) >= w || x - 10 - 8 >= w || vh - 8 - (y + 50) >= h || y - 10 - 8 >= h;
      if (room && !(p.left >= x + 40 || p.left + w <= x || p.top >= y + 40 || p.top + h <= y)) covering++;
    }
  }
  check(placed > 4000 && outside === 0 && covering === 0, `inspection cards stay inside the viewport and off their trigger (${outside} outside, ${covering} covering, of ${placed})`);
  console.log(`Frames: ${FRAMES.map(f => `${f} ${counts[f] ?? 0}`).join(' · ')} of ${ITEM_LIST.length} items; ${placed.toLocaleString('en-US')} card placements checked at five viewport sizes`);
}

// ---------- Keyboard shortcuts: the setting, and the rule for when a key press counts (ui/hotkeys.ts) ----------
{
  const { ignored, typing, keycap } = await import('../src/ui/hotkeys');
  const { contrast, parseColor, blend } = await import('../src/ui/a11y');
  const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8'));
  const a = deserialize(JSON.stringify(old)), b = deserialize(JSON.stringify(old)); b.settings.hotkeys = false;
  check(!('hotkeys' in (old.settings ?? {})) && a.settings.hotkeys === true && newPlayer(1).settings.hotkeys === true && deserialize(serialize(b)).settings.hotkeys === false, 'shortcuts are on by default, for new players and old saves, and the switch is saved');
  a.lastSeen = b.lastSeen = 0; for (let i = 0; i < 2000; i++) { tick(a); tick(b); } b.settings.hotkeys = true;
  check(serialize(a) === serialize(b), 'the shortcuts setting does not change the simulation');
  const k = (over: object = {}) => ({ key: '2', ctrlKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false, ...over });
  const el = (tagName: string, more: object = {}) => ({ tagName, isContentEditable: false, closest: () => null, ...more });
  check(!ignored(k(), el('BODY')) && !ignored(k(), el('BUTTON')) && !ignored(k(), null), 'a plain key on the page or a button counts');
  check(['INPUT', 'TEXTAREA', 'SELECT'].every(t => ignored(k(), el(t)) && typing(el(t))) && ignored(k(), el('DIV', { isContentEditable: true })) && ignored(k(), el('SPAN', { closest: () => ({}) })), 'keys typed into a field, a select or anything editable never count');
  check(ignored(k({ ctrlKey: true }), el('BODY')) && ignored(k({ altKey: true }), el('BODY')) && ignored(k({ metaKey: true }), el('BODY')) && ignored(k({ repeat: true }), el('BODY')) && ignored(k({ isComposing: true }), el('BODY')), 'Ctrl, Alt, Meta, key repeat and text composition never count');
  check(keycap('m') === 'M' && keycap('escape') === 'Esc' && keycap('/') === '/' && keycap('Tab') === 'Tab', 'keycaps read as printed on a keyboard');
  const rgb = (h: string) => parseColor(h)!.slice(0, 3) as [number, number, number];
  check(Math.abs(contrast([255, 255, 255], [0, 0, 0]) - 21) < 1e-9 && Math.abs(contrast(rgb('#D4AF37'), rgb('#181B22')) - 8.19) < 0.01 && Math.abs(contrast(rgb('#38BDF8'), rgb('#0F1115')) - 8.82) < 0.01 && parseColor('rgba(56, 189, 248, 0.42)')![3] === 0.42 && blend([255, 255, 255], [0, 0, 0], 0.5)[0] === 127.5, 'the contrast formula matches WCAG (white on black 21:1; gold on #181B22 8.19:1; cyan on #0F1115 8.82:1)');
  console.log('Shortcuts: on by default and saved; typing, modifiers, repeat and composition are ignored; contrast formula verified');
}

// =====================================================================================================
console.log('\n== Forestry: chop model, groves, Heartwood, tempering, crafted-only tools, cape ==');
{
  const F = FORESTRY;
  // 1. The formula module (data/forestry.ts) and the frozen calibration.
  check(softCeiling(0.5) === 0.5 && softCeiling(1) === 1 && Math.abs(softCeiling(1.3) - (1 + 0.3 * (1 - Math.exp(-1)))) < 1e-12 && softCeiling(5) < 1.3 && softCeiling(2) > softCeiling(1.3), 'the smooth ceiling: unchanged up to 1, rising more slowly after, never reaching 1.3');
  check(hatchetPower(1) === 100 && hatchetPower(95) === 1040 && toolFactor(1040) === 5.7 && levelFactor(1) === 1 && Math.abs(levelFactor(99) - 3.125) < 1e-12 && levelFactor(120) === levelFactor(99), 'power, tool factor and level factor');
  const oldXp: Record<string, number> = { ash: 3.1, oak: 5.6, willow: 9.7, maple: 12.1, yew: 14.7, ironwood: 19.2, spiritwood: 21.7, wyrmwood: 28.7, starwood: 34.9, worldroot: 35.7 };
  for (const t of TIMBERS) { const a = ACTIONS['chop_' + t.id]; check(a.xp === oldXp[t.id] && a.ticks === F.attemptTicks && !!a.chop && Math.abs(rawChance(a.chop.c, a.chop.pi, Math.max(...ITEM_LIST.filter(i => i.tool?.slot === 'hatchet' && !i.tool.chancePct && i.tool.level <= a.level).map(i => i.tool!.power!)), a.level) - a.chop.pi) < 1e-12, `${a.name}: XP per log unchanged (${a.xp}) and chance at its requirement with that level's best hatchet is π = ${a.chop.pi}`); }
  check(ITEM_LIST.filter(i => i.tool?.slot === 'hatchet' && !i.tool.chancePct).every(i => i.tool!.power === hatchetPower(i.tool!.level)), 'every hatchet carries its power');
  // runtime chance = the formula, composed independently, for a worked case
  const w = newPlayer(1); w.rng = 9; w.skills.forestry.xp = XP_TABLE[95]; w.toolbelt.hatchet = 'aetherite_hatchet';
  const sw = ACTIONS.chop_starwood.chop!, expect = Math.min(F.maxChance, sw.pi * softCeiling(sw.c * toolFactor(1040) * levelFactor(95) / sw.pi));
  check(Math.abs(chopChance(w, ACTIONS.chop_starwood, collectMods(w)) - expect) < 1e-12, `Elder Starwood at 95 with the Abyssal Aetherite Hatchet: chance ${expect.toFixed(4)} (π ${sw.pi} × g(r), no milestone bonus)`);

  // 2. Runtime against the preview: every tree with Bronze, the reference hatchet and the top hatchet; vines; groves; tempered; geared.
  const bench = (L: number, hatchet: string, geared = false) => { const s = newPlayer(1); s.rng = 7 + L; s.aetherCache = true; s.skills.forestry.xp = XP_TABLE[L]; s.toolbelt.hatchet = hatchet; s.gc = 0;
    if (geared) { s.relics.unlocked = ['prospector_lodestone']; s.relics.slotted = ['prospector_lodestone', null, null, null, null]; s.familiar = { id: 'glade_wisp', ticks: 1e9 }; } return s; };
  const ref = (L: number) => ITEM_LIST.filter(i => i.tool?.slot === 'hatchet' && !i.tool.chancePct && i.tool.level <= L).sort((a, b) => b.tool!.level - a.tool!.level)[0].id;
  const parity: string[] = []; let worst = 0;
  const run = (label: string, s: PlayerState, id: string, ticks = 100000) => {
    const def = ACTIONS[id], r = ratesFor(s, def), out = def.outputs?.[0]?.item, logs0 = out ? count(s, out) : 0, xp0 = s.skills.forestry.xp;
    check(startAction(s, id) === null, `${label}: starts`);
    let got = 0; for (let i = 0; i < ticks; i++) { tick(s); got += s.skills.forestry.xp - xp0; s.skills.forestry.xp = xp0; }   // the level is held so the rate being measured is the one previewed
    const hrs = ticks / 6000, xpHr = got / hrs, logsHr = out ? (count(s, out) - logs0) / hrs : 0;
    const n = r.perHour * hrs, pbar = Math.min(0.95, r.perHour / 1500), tol = 3 * Math.sqrt((1 - pbar) / Math.max(1, n)) + 0.01;   // three standard deviations of the success count, plus 1% for Felling Focus timing
    const dx = Math.abs(xpHr / r.xpHr - 1), dl = out ? Math.abs(logsHr / r.itemsHr - 1) : 0;
    worst = Math.max(worst, dx / tol, dl / tol);
    parity.push(`${label.padEnd(44)} preview ${k(r.xpHr).padStart(6)} XP/h ${String(Math.round(r.itemsHr)).padStart(5)} logs/h · ticks ${k(xpHr).padStart(6)} ${String(Math.round(logsHr)).padStart(5)} · Δ ${(dx * 100).toFixed(2)}% / ${(dl * 100).toFixed(2)}% (tolerance ${(tol * 100).toFixed(1)}%)`);
    check(dx <= tol && dl <= tol && (out || logsHr === 0), `${label}: runtime matches the preview (XP Δ ${(dx * 100).toFixed(2)}%, logs Δ ${(dl * 100).toFixed(2)}%, tolerance ${(tol * 100).toFixed(1)}%)`);
    return { xpHr, logsHr, s };
  };
  for (const t of TIMBERS) {
    const a = ACTIONS['chop_' + t.id];
    run(`${a.name} at ${a.level}, Bronze`, bench(a.level, 'bronze_hatchet'), a.id, 60000);
    run(`${a.name} at ${a.level}, ${ITEMS[ref(a.level)].name}`, bench(a.level, ref(a.level)), a.id);
    run(`${a.name} at 99, Abyssal Aetherite`, bench(99, 'aetherite_hatchet'), a.id);
  }
  for (const id of ['vine_thorn', 'vine_strangle', 'grove_yew', 'grove_spiritwood', 'grove_starwood']) { const a = ACTIONS[id]; run(`${a.name} at ${a.level}, ${ITEMS[ref(a.level)].name}`, bench(a.level, ref(a.level)), id, 120000); }
  run('Elder Starwood at 99, tempered top hatchet', bench(99, 'aetherite_hatchet_tempered'), 'chop_starwood');
  run('Elder Starwood at 99, geared (relic, Glade Wisp)', bench(99, 'aetherite_hatchet', true), 'chop_starwood');
  run('Ancient Starwood Grove at 99, geared', bench(99, 'aetherite_hatchet', true), 'grove_starwood', 120000);
  for (const line of parity) console.log('  ' + line);
  console.log(`  worst deviation: ${worst.toFixed(2)} of the tolerance`);

  // 3. Groves: uptime against the formula, timers through a reload and a change of task, Heartwood only from grove trees.
  const up = (L: number) => { const s = bench(L, ref(L)); startAction(s, 'grove_spiritwood'); groveState(s, ACTIONS.grove_spiritwood); let stand = 0; const T = 120000;
    const x0 = s.skills.forestry.xp; for (let i = 0; i < T; i++) { if (groveStanding(s, ACTIONS.grove_spiritwood) >= 0) stand++; tick(s); s.skills.forestry.xp = x0; } return { got: stand / T, want: groveUptime(groveTrees(L), groveRegrow(collectMods(s).groveRegrowPct)) }; };
  for (const L of [70, 75, 80]) { const u = up(L); check(Math.abs(u.got - u.want) < 0.01, `Ancient Spiritwood Grove at ${L}: grove trees stand ${(u.got * 100).toFixed(1)}% of the time (formula ${(u.want * 100).toFixed(1)}%)`); }
  { const s = bench(70, ref(70)); startAction(s, 'grove_spiritwood'); for (let i = 0; i < 700; i++) tick(s);
    const before = JSON.stringify(s.gather), copy = deserialize(serialize(s));
    check(JSON.stringify(copy.gather) === before && s.gather.forestry.groves.grove_spiritwood.trees[0].regrow > 0, 'grove timers survive a save and reload unchanged');
    const r0 = s.gather.forestry.groves.grove_spiritwood.trees[0].regrow; startAction(s, 'chop_ash'); for (let i = 0; i < 100; i++) tick(s);
    check(s.gather.forestry.groves.grove_spiritwood.trees[0].regrow === r0 - 100, 'felled grove trees keep regrowing while the player does something else');
    const off = deserialize(serialize(s)); off.activity = null; simulateOffline(off, 3600 * 1000);
    check(off.gather.forestry.groves.grove_spiritwood.trees.every(t => t.regrow === 0), 'regrowth also runs during time away, with nothing running'); }
  { const s = bench(99, 'aetherite_hatchet'); const h0 = count(s, 'heartwood'); startAction(s, 'chop_starwood'); for (let i = 0; i < 60000; i++) tick(s); check(count(s, 'heartwood') === h0, 'ordinary trees never give Heartwood');
    const g = bench(99, 'aetherite_hatchet'); startAction(g, 'grove_starwood'); const l0 = count(g, 'starwood_log'); for (let i = 0; i < 240000; i++) tick(g);
    const grovelogs = count(g, 'starwood_log') - l0, hw = count(g, 'heartwood'), exp = grovelogs * F.grove.heartwoodChance;
    check(Math.abs(hw - exp) <= 3 * Math.sqrt(exp) + 1, `Heartwood: ${hw} from ${grovelogs} grove logs (expected ${exp.toFixed(1)} at 1 in ${1 / F.grove.heartwoodChance})`); }
  { const s = bench(70, ref(70)); startAction(s, 'vine_strangle'); for (let i = 0; i < 30000; i++) tick(s); check(Object.keys(s.vault).filter(id => id.endsWith('_log')).every(id => count(s, id) === 0), 'vines bank no logs'); }

  // 4. Tempering: six recipes on the ladder, at Forging, consuming the base hatchet; never re-tempered; never sold by the Exchange.
  const costs = Object.entries(F.temper.costs);
  check(costs.length === 6 && costs.reduce((t, [, c]) => t + c, 0) === 210, 'the tempering ladder is six hatchets and 210 Heartwood');
  for (const [m, c] of costs) {
    const t = ITEMS[m + '_hatchet_tempered'], r = ACTIONS['make_' + m + '_hatchet_tempered'], base = ITEMS[m + '_hatchet'];
    check(!!t && !!r && r.skill === 'forging' && t.tool!.chancePct === F.temper.chancePct && t.tool!.power === base.tool!.power && t.tool!.level === base.tool!.level && r.inputs!.some(i => i.item === m + '_hatchet' && i.qty === 1) && r.inputs!.some(i => i.item === 'heartwood' && i.qty === c) && r.inputs!.some(i => i.item === m + '_bar' && i.qty === F.temper.bars)
      && t.value === Math.floor(r.inputs!.reduce((v, i) => v + ITEMS[i.item].value * i.qty, 0) * 1.06), `${t.name}: Forging ${r.level}, ${c} Heartwood, +${F.temper.chancePct}% chop chance, worth its inputs × 1.06 (${t.value} GC)`);
  }
  check(!ACTION_LIST.some(a => a.mode !== 'disassemble' && a.inputs?.some(i => ITEMS[i.item]?.tool?.chancePct)), 'no recipe takes a tempered hatchet (only Aethertech disassembly): tempering happens once');
  { const s = newPlayer(1); s.skills.forging.xp = XP_TABLE[60]; addItem(s, 'cobalt_hatchet', 1); addItem(s, 'cobalt_bar', 2); addItem(s, 'heartwood', 10);
    check(startAction(s, 'make_cobalt_hatchet_tempered') === null, 'temper a Cobalt Hatchet at Forging 60'); for (let i = 0; i < 20 && !count(s, 'cobalt_hatchet_tempered'); i++) tick(s);
    check(count(s, 'cobalt_hatchet_tempered') === 1 && count(s, 'cobalt_hatchet') === 0 && count(s, 'cobalt_bar') === 0 && count(s, 'heartwood') === 0, 'tempering consumes the hatchet, two bars and the Heartwood and makes one tempered hatchet');
    const low = newPlayer(1); low.skills.forging.xp = XP_TABLE[50]; addItem(low, 'cobalt_hatchet', 1); addItem(low, 'cobalt_bar', 2); addItem(low, 'heartwood', 10);
    check(startAction(low, 'make_cobalt_hatchet_tempered') !== null, 'tempering checks the Forging level');
    check(equip(s, 'cobalt_hatchet_tempered') !== null, 'using a tempered hatchet still needs its Forestry level'); s.skills.forestry.xp = XP_TABLE[54]; check(equip(s, 'cobalt_hatchet_tempered') === null && s.toolbelt.hatchet === 'cobalt_hatchet_tempered', 'and it goes on the toolbelt at Forestry 54'); }

  // 5. Gathering tools are crafted, never bought; old ones can be sold.
  const tools = ITEM_LIST.filter(i => isGatheringTool(i));
  check(tools.length >= 55 && tools.every(i => !canBuy(i)), `no gathering tool can be bought (${tools.length} hatchets, pickaxes, mattocks, rods and harpoons)`);
  { const s = newPlayer(1); s.gc = 1e9; check(tools.every(i => buy(s, i.id, 1) !== null) && s.gc === 1e9 && tools.every(i => count(s, i.id) === 0), 'buy() refuses every gathering tool, whatever the stock flag'); }
  check(ITEM_LIST.filter(i => i.buyable && !isGatheringTool(i)).every(canBuy), 'everything else the Exchange stocks is still on sale');
  check(tools.every(i => ACTION_LIST.some(a => a.outputs?.[0]?.item === i.id && (a.skill === 'forging' || a.skill === 'artificing'))), 'every gathering tool has a Forging or Artificing recipe');
  { const s = newPlayer(1); addItem(s, 'iron_hatchet', 1); const gc0 = s.gc; check(sell(s, 'iron_hatchet', 1) === ITEMS.iron_hatchet.value && s.gc === gc0 + ITEMS.iron_hatchet.value && count(s, 'iron_hatchet') === 0, 'an old hatchet sells for its value');
    check(sell(s, 'bronze_hatchet', 1) === 0 && s.toolbelt.hatchet === 'bronze_hatchet', 'the hatchet on the toolbelt cannot be sold out from under it'); }
  { const s = newPlayer(1); check(['hatchet', 'pickaxe', 'mattock', 'rod'].every(k => !!s.toolbelt[k as 'hatchet']), 'a new character starts with a hatchet, pickaxe, mattock and rod (the introductory tools)'); }

  // 6. Milestones, the cape and old saves.
  const fm = MILESTONES.filter(m => m.skill === 'forestry'), ms = (lv: number) => fm.find(m => m.level === lv)!;
  check(fm.length === 1 && ms(99).mods.fellingMult === 0.5 && ms(99).mods.extraLogPct === 5 && ms(99).cape === 'forestry_cape' && !fm.some(m => /Sure Grip|Keen Eye|Grove Keeper/.test(m.name)), 'Forestry has only the cape milestone: Sure Grip, Keen Eye, Grove Keeper and the automatic +4% XP rows are gone');
  { const old = JSON.parse(serialize(newPlayer(1))); delete old.gather; old.tick = 500; old.skills.forestry.xp = XP_TABLE[99]; old.activity = { kind: 'skill', actionId: 'chop_ash', progress: 6.5, resting: false, done: 3 };
    const a = deserialize(JSON.stringify(old));
    check(count(a, 'forestry_cape') === 1 && migrationNotes.some(n => /Forestry has been rebuilt/.test(n)) && a.activity?.kind === 'skill' && a.activity.progress === 3, 'a save from before the rebuild at Forestry 99 gets the cape once and a note; a chop in progress carries on');
    const b = deserialize(serialize(a)); check(count(b, 'forestry_cape') === 1, 'reloading does not hand out a second cape');
    sell(b, 'forestry_cape', 1); const c = deserialize(serialize(b)); check(count(c, 'forestry_cape') === 0, 'a sold cape is not given back');
    const old2 = { ...old, log: { forestry_cape: 1 } }; check(count(deserialize(JSON.stringify(old2)), 'forestry_cape') === 0, 'nor is one recorded in the Collection Log');
    check(serialize(deserialize(serialize(a))) === serialize(a), 'the migrated save round-trips byte for byte');
    const lv = newPlayer(1); lv.skills.forestry.xp = XP_TABLE[99] - 1; addXp(lv, 'forestry', 10); check(count(lv, 'forestry_cape') === 1, 'reaching 99 awards the cape through the milestone'); }

  // 7. Felling Focus: optional, never seized for you, never stored up.
  { const s = bench(60, ref(60)); startAction(s, 'chop_yew'); let seen = 0; for (let i = 0; i < 30000; i++) { tick(s); if (s.surge?.kind === 'felling') seen++; }
    check(seen > 0 && s.surge?.empowered !== true, 'Felling Focus comes and goes by itself and is never seized for an idle player');
    const f = bench(60, ref(60)); f.surge = { kind: 'felling', ticks: 30, empowered: true }; check(deserialize(serialize(f)).surge === null, 'a reload clears a running Focus: it cannot be kept or duplicated');
    const o = bench(60, ref(60)); startAction(o, 'chop_yew'); simulateOffline(o, 12 * 3600 * 1000); check(o.surge?.empowered !== true, 'time away never seizes a Focus');
    const q = newPlayer(1); q.skills.quarrying.xp = XP_TABLE[60]; startAction(q, 'mine_iron_ore'); let vein = 0, fell = 0; for (let i = 0; i < 30000; i++) { tick(q); if (q.surge?.kind === 'vein') vein++; if (q.surge?.kind === 'felling') fell++; }
    check(vein > 0 && fell === 0, 'Vein Surges still come from Quarrying alone'); }

  // 8. Felling Focus is rolled on every swing, hit or miss (the approved 20% seized gain on every method).
  check(OPPORTUNITIES.felling.perSwing === true && OPPORTUNITIES.vein.perSwing === true && OPPORTUNITIES.felling.chance === F.focus.chance, 'Felling Focus and Vein Surges both roll per swing');
  const swingStats = (label: string, s: PlayerState, id: string, ticks = 400000) => {
    startAction(s, id); const a = s.activity as { progress: number };
    let swings = 0, boosted = 0, rolls = 0, starts = 0, last = -1e9, minGap = 1e9, overlap = 0;
    for (let t = 0; t < ticks; t++) {
      const before = s.surge?.kind === 'felling', p0 = a.progress; tick(s);
      if (a.progress < p0 || (p0 === F.attemptTicks - 1)) {                          // a swing resolved this tick
        swings++; if (before) boosted++; else { rolls++; if (s.surge?.kind === 'felling') { starts++; minGap = Math.min(minGap, t - last); last = t; } }
      }
      if (before && s.surge && s.surge.kind !== 'felling') overlap++;
    }
    const cycles = starts, rel = 0.85 / Math.sqrt(Math.max(1, cycles)), x = collectMods(s), want = focusShare(1, x.surgeMult + x.fellingMult);
    const share = boosted / swings, perRoll = starts / rolls, s1 = F.focus.chance * (1 + x.surgeMult + x.fellingMult);
    check(Math.abs(share / want - 1) < 3 * rel + 0.01, `${label}: ${(share * 100).toFixed(2)}% of swings run under a Focus (formula ${(want * 100).toFixed(2)}%, ${starts} windows)`);
    check(Math.abs(perRoll / s1 - 1) < 4 / Math.sqrt(rolls * s1) + 0.01, `${label}: a Focus starts on ${(perRoll * 100).toFixed(3)}% of free swings (configured ${(s1 * 100).toFixed(3)}%), however often those swings land`);
    check(minGap >= F.focus.ticks + 2 && overlap === 0, `${label}: windows never overlap or stack (shortest gap between starts ${minGap} ticks, window ${F.focus.ticks})`);
    return { share, perRoll };
  };
  const lowP = swingStats('Ash at 1, Bronze (54% to hit)', bench(1, 'bronze_hatchet'), 'chop_ash'), highP = swingStats('Yew at 60 (72% to hit)', bench(60, ref(60)), 'chop_yew'), cape = swingStats('Elder Starwood at 99 with the cape', bench(99, 'aetherite_hatchet'), 'chop_starwood');
  check(Math.abs(lowP.share - highP.share) < 0.012 && Math.abs(lowP.perRoll - highP.perRoll) < 0.0015, 'the Focus rate is the same on a 54% tree and a 72% tree');
  check(cape.share > highP.share * 1.2 && cape.share < highP.share * 1.5 && Math.abs(cape.perRoll / highP.perRoll - 1.5) < 0.15, `the level-99 cape makes Focus 50% more frequent (${(cape.perRoll / highP.perRoll).toFixed(2)}× the starts per free swing)`);
  { // the seized gain in real play: seize every Focus the moment it starts, against ignoring them (same seed, same hatchet)
    const play = (seize: boolean, id: string, L: number) => { const s = bench(L, ref(L)); startAction(s, id); const x0 = s.skills.forestry.xp; let got = 0;
      for (let t = 0; t < 300000; t++) { tick(s); if (seize && s.surge && !s.surge.empowered) seizeSurge(s); got += s.skills.forestry.xp - x0; s.skills.forestry.xp = x0; } return got; };
    for (const [id, L] of [['chop_yew', 60], ['vine_thorn', 40], ['grove_spiritwood', 80]] as const) { const g = play(true, id, L) / play(false, id, L) - 1; check(g > 0.17 && g < 0.23, `${ACTIONS[id].name}: seizing every Focus adds ${(g * 100).toFixed(1)}% XP in real ticks (target 19–21%, noise ±2)`); }
  }
  { // switching activity: a Focus is Forestry's. It never doubles other work, never waits for you to come back, never duplicates.
    const mk = () => { const s = bench(60, ref(60)); s.skills.quarrying.xp = XP_TABLE[60]; s.toolbelt.pickaxe = 'bronze_pickaxe'; s.surge = { kind: 'felling', ticks: 30, empowered: true }; return s; };
    const a = mk(), b = mk(); b.surge!.empowered = false; startAction(a, 'mine_iron_ore'); startAction(b, 'mine_iron_ore');
    for (let t = 0; t < 29; t++) { tick(a); tick(b); }
    check(a.skills.quarrying.xp === b.skills.quarrying.xp && count(a, 'iron_ore') === count(b, 'iron_ore'), 'a seized Focus does not double ore or Quarrying XP when you switch to mining');
    for (let t = 0; t < 40; t++) tick(a); startAction(a, 'chop_yew'); check(a.surge === null || a.surge.empowered !== true, 'a Focus does not wait for you: it runs out while you do something else and cannot be seized later'); }
  { // the same state with the same ticks gives the same result, with or without a save in the middle (when no Focus is running: it is not saved)
    const A = bench(80, ref(80)); startAction(A, 'grove_spiritwood'); for (let t = 0; t < 4000 || A.surge; t++) tick(A);
    const B = deserialize(serialize(A)); B.aetherCache = true; for (const z of [A, B]) backfillLog(z);
    for (let t = 0; t < 6000; t++) { tick(A); tick(B); }
    check(serialize(A) === serialize(B) && B.skills.forestry.xp > 0, 'saving and reloading in the middle of a grove changes nothing: 6,000 ticks later the two saves are identical'); }
  { // Heartwood and the grove through time away: offline = the same ticks, and the stack carries over saves
    const A = bench(99, 'aetherite_hatchet'); startAction(A, 'grove_starwood'); const B = deserialize(serialize(A)); B.aetherCache = A.aetherCache;
    for (let t = 0; t < 72000; t++) tick(A); simulateOffline(B, 72000 * 600);
    check(count(A, 'heartwood') === count(B, 'heartwood') && count(A, 'starwood_log') === count(B, 'starwood_log') && JSON.stringify(A.gather) === JSON.stringify(B.gather) && A.skills.forestry.xp === B.skills.forestry.xp,
      `12 hours away gives exactly what 72,000 live ticks give (${count(B, 'heartwood')} Heartwood, ${count(B, 'starwood_log')} logs)`);
    const hw = deserialize(serialize(A)); check(count(hw, 'heartwood') === count(A, 'heartwood') && serialize(deserialize(serialize(hw))) === serialize(hw), 'a vault holding Heartwood loads and reloads unchanged');
    const old = bench(54, 'cobalt_hatchet_tempered'); addItem(old, 'heartwood', 37); old.gather.forestry.groves.grove_yew = { at: 0, trees: [{ cut: 120, regrow: 0 }, { cut: 0, regrow: 400 }, { cut: 0, regrow: 0 }] };
    const re = deserialize(serialize(old)); check(count(re, 'heartwood') === 37 && re.toolbelt.hatchet === 'cobalt_hatchet_tempered' && re.gather.forestry.groves.grove_yew.trees[0].cut === 120 && re.gather.forestry.groves.grove_yew.trees[1].regrow === 400, 'Heartwood already owned, a tempered hatchet and grove timers all survive the update unchanged'); }
  { // the two frozen early saves still load, run Forestry and reload identically
    for (const f of ['save_boss.json', 'save_away.json']) { const raw = fs.readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'), z = deserialize(raw); z.aetherCache = true; backfillLog(z);
      check(startAction(z, 'chop_ash') === null, `${f}: starts felling`); for (let t = 0; t < 3000; t++) tick(z); check(serialize(deserialize(serialize(z))) === serialize(z) || (() => { const y = deserialize(serialize(z)); y.aetherCache = true; backfillLog(y); return serialize(deserialize(serialize(y))) === serialize(y); })(), `${f}: reloads identically after 3,000 ticks of felling`); } }
  { // changing equipment and methods while gathering
    const s = bench(60, 'cobalt_hatchet'); s.skills.forestry.xp = XP_TABLE[60]; addItem(s, 'cobalt_hatchet_tempered', 1); startAction(s, 'chop_yew'); for (let t = 0; t < 500; t++) tick(s);
    const m = collectMods(s), c0 = chopChance(s, ACTIONS.chop_yew, m, false), b0 = chopBonus(s, ACTIONS.chop_yew, m);
    check(equip(s, 'cobalt_hatchet_tempered') === null && s.activity?.kind === 'skill', 'equipping a tempered hatchet mid-felling does not stop the task');
    const m1 = collectMods(s), c1 = chopChance(s, ACTIONS.chop_yew, m1, false), want = Math.min(F.maxChance, c0 / (1 + b0 / 100) * (1 + (b0 + F.temper.chancePct) / 100));
    check(Math.abs(c1 - want) < 1e-9 && count(s, 'cobalt_hatchet') === 1, `and the next swing uses it (chance ${(c0 * 100).toFixed(1)}% → ${(c1 * 100).toFixed(1)}%), the old hatchet back in the vault`);
    for (let t = 0; t < 500; t++) tick(s); startAction(s, 'vine_thorn'); for (let t = 0; t < 500; t++) tick(s); startAction(s, 'grove_yew'); for (let t = 0; t < 500; t++) tick(s);
    check(s.activity?.kind === 'skill' && s.skills.forestry.xp > XP_TABLE[60], 'switching between tree, vine and grove keeps working'); }
  { // the level-99 cape in the numbers
    const s99 = bench(99, 'aetherite_hatchet'), s98 = bench(98, 'aetherite_hatchet'), a = ACTIONS.chop_starwood, m99 = collectMods(s99), m98 = collectMods(s98);
    check(m99.fellingMult - m98.fellingMult === 0.5 && m99.extraLogPct - m98.extraLogPct === 5, 'at 99 the cape adds 50% Focus frequency and a 5% extra-log chance'); }

  // 9. Gathering tools have no way in except crafting.
  { const ids = new Set(tools.map(i => i.id)), shops = JSON.stringify([TRAIL_SHOP, RANCH_SHOP, REWARDS]);
    check([...ids].every(id => !shops.includes('"' + id + '"')), 'no Trail, Ranch or Bounty shop sells a gathering tool');
    const s = newPlayer(1); s.gc = 1e9; for (const i of ITEM_LIST) if (i.tool && !i.chancePct) { /* all tools below */ }
    check(ITEM_LIST.filter(i => i.tool?.slot && ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon'].includes(i.tool.slot)).every(i => buy(s, i.id, 1) !== null && count(s, i.id) === 0), 'buy() refuses every hatchet, tempered hatchet, pickaxe, mattock, rod and harpoon');
    check(tools.filter(i => i.tool!.chancePct).length === 6 && tools.filter(i => i.tool!.chancePct).every(i => !i.buyable || !canBuy(i)), 'all six tempered hatchets are unbuyable');
    const o = newPlayer(1); addItem(o, 'bronze_hatchet', 3); check(sell(o, 'bronze_hatchet', 9) === 3 * ITEMS.bronze_hatchet.value && o.toolbelt.hatchet === 'bronze_hatchet' && count(o, 'bronze_hatchet') === 0, 'selling spare hatchets never touches the one on the toolbelt'); }
  // 10. The split cap: the pool of ordinary bonuses stops at 56, a tempered hatchet adds its own 4, the total never passes 60.
  { const pc = poolCap(), tp = F.temper.chancePct, cap = F.chanceBonusCap;
    check(pc === 56 && tp === 4 && cap === 60, `the split is 56 + 4 = 60 (pool cap ${pc}, tempering ${tp}, total ${cap})`);
    // the formula itself
    check(bonusTotal(56, 0) === 56 && bonusTotal(56, 4) === 60, '56 pool points + 0 tempering = 56, + 4 tempering = 60');
    check(bonusTotal(70, 0) === 56 && bonusTotal(70, 4) === 60 && bonusTotal(1000, 1000) === 60 && bonusTotal(-5, 0) === 0, 'more than 56 pool points: 56 untempered, 60 tempered; nothing ever passes 60');
    check(bonusTotal(30, 4) === 34 && bonusTotal(55.5, 4) === 59.5 && bonusTotal(30, 0) === 30, 'below the cap a tempered hatchet simply adds its 4 (the old behaviour: weaker setups are untouched)');
    check(Math.abs(effectiveChance(0.4, 62, 4) / 0.4 - 1.6) < 1e-12 && Math.abs(effectiveChance(0.4, 62, 0) / 0.4 - 1.56) < 1e-12 && effectiveChance(0.9, 62, 4) === F.maxChance, 'effectiveChance applies the split cap and the 95% ceiling');
    check(bonusTotal(70, 4, 4.5) === 64.5 && bonusTotal(70, 0, 4.5) === 60.5 && bonusTotal(30, 4, 4.5) === 38.5 && bonusTotal(30, 0, -3) === 30 && Math.abs(effectiveChance(0.4, 62, 4, 4.5) / 0.4 - 1.645) < 1e-12, 'Keen Edge points are added after both caps: 56 + 4 + 4.5 = 64.5 at most, and always count in full');
    // the same through real states: Sanctum tier 5 + full gives a pool of exactly 56; adding Haste pushes it to 62
    const a = ACTIONS.chop_starwood, FULL = { keen_edge: 3, swift_felling: 3 }, top = (o: { tempered?: boolean; draught?: string }, shop: Record<string, number> = {}) => { const s = topBench('forestry', 99, 'full', { sanctum: 5, ...o }); s.aetherCache = true; s.shop = shop; return s; };
    // Sanctum tier 5 + everything gives a pool of 51, under the cap; Artisan's Haste takes it to 57, over it. Keen Edge and Swift Felling are never in the pool.
    const under = top({}, FULL), underT = top({ tempered: true }, FULL), over = top({ draught: 'artisans_haste' }, FULL), overT = top({ draught: 'artisans_haste', tempered: true }, FULL), noKeen = top({ draught: 'artisans_haste', tempered: true }, { swift_felling: 3 }), noSwift = top({ draught: 'artisans_haste', tempered: true }, { keen_edge: 3 });
    const P = (s: PlayerState) => chopParts(s, a, collectMods(s)), applied = (s: PlayerState) => chopBonusApplied(s, a, collectMods(s)), chance = (s: PlayerState) => chopChance(s, a, collectMods(s), false);
    check(Math.abs(P(under).pool - 51) < 1e-9 && P(under).perm === 7.5 && P(under).tool === 0 && Math.abs(applied(under) - 58.5) < 1e-9, `pool 51 + Keen Edge 4.5 + Swift Felling 3, untempered: bonus ${applied(under)}`);
    check(P(underT).tool === 4 && Math.abs(applied(underT) - 62.5) < 1e-9, `pool 51 + tempering 4 + 7.5 Lodge points: bonus ${applied(underT)}`);
    check(P(over).pool > 56 && Math.abs(applied(over) - 63.5) < 1e-9, `over 56 untempered: pool ${P(over).pool.toFixed(1)} counts as 56, + 7.5 Lodge points = 63.5`);
    check(P(overT).pool > 56 && Math.abs(applied(overT) - 67.5) < 1e-9, `over 56 tempered: 56 + 4 + 7.5 = ${applied(overT)}`);
    const gain = chance(overT) / chance(over) - 1, keen = chance(overT) / chance(noKeen) - 1, swift = chance(overT) / chance(noSwift) - 1;
    check(Math.abs(chance(overT) / chance(over) - 1.675 / 1.635) < 1e-12 && gain > 0.02, `tempering is worth ${(gain * 100).toFixed(2)}% chop chance at the strongest stack`);
    check(Math.abs(chance(overT) / chance(noKeen) - 1.675 / 1.63) < 1e-12 && keen > 0.025, `Keen Edge III is worth ${(keen * 100).toFixed(2)}% chop chance at the strongest stack (it was 0.00% inside the pool)`);
    check(Math.abs(chance(overT) / chance(noSwift) - 1.675 / 1.645) < 1e-12 && swift > 0.015, `Swift Felling III is worth ${(swift * 100).toFixed(2)}% chop chance at the strongest stack (it was 0.00% inside the pool)`);
    check([under, underT, over, overT].every(s => applied(s) <= 67.5), 'the applied bonus never passes 67.5 on any of the four');
    // the runtime's preview is the same number: hourly rates move by the same ratio
    const xr = (s: PlayerState) => ratesFor(s, a).xpHr; check(xr(overT) > xr(over) * 1.015 && xr(overT) < xr(over) * 1.03, `XP/h ${k(xr(over))} → ${k(xr(overT))} with tempering at the strongest stack`);
    // weaker stack: identical to the old single cap
    { const w = bench(60, 'cobalt_hatchet', true), wt = bench(60, 'cobalt_hatchet_tempered', true), A = ACTIONS.chop_yew, m = collectMods(w), pw = chopParts(w, A, m), q = rawChance(A.chop!.c, A.chop!.pi, ITEMS.cobalt_hatchet.tool!.power!, 60);
      check(Math.abs(chopChance(w, A, m, false) - Math.min(F.maxChance, q * (1 + Math.min(cap, pw.pool) / 100))) < 1e-12 && Math.abs(chopChance(wt, A, collectMods(wt), false) - Math.min(F.maxChance, q * (1 + Math.min(cap, pw.pool + tp) / 100))) < 1e-12, `a geared level-60 setup (pool ${pw.pool.toFixed(1)}) behaves exactly as before`); }
    // removing and switching hatchets
    { const s = top({ tempered: true, draught: 'artisans_haste' }, FULL); startAction(s, 'chop_starwood'); for (let i = 0; i < 300; i++) tick(s);
      const cT = chance(s), baseId = (s.toolbelt.hatchet as string).replace('_tempered', ''); addItem(s, baseId, 1); s.augments[baseId] = JSON.parse(JSON.stringify(s.augments[s.toolbelt.hatchet as string]));   // the same gizmos on both, so only the tempering differs
      check(equip(s, baseId) === null && s.activity?.kind === 'skill' && P(s).tool === 0 && count(s, baseId + '_tempered') === 1, 'switching to the untempered hatchet mid-gather removes the 4 points and keeps the task going');
      const cU = chance(s); check(Math.abs(cT / cU - 1.675 / 1.635) < 1e-12, `the next swing uses the new chance (${(cT * 100).toFixed(2)}% → ${(cU * 100).toFixed(2)}%)`);
      check(equip(s, baseId + '_tempered') === null && Math.abs(chance(s) - cT) < 1e-12 && count(s, baseId) === 1, 'switching back restores it exactly, and no hatchet is lost or counted twice');
      const none = serialize(s); s.toolbelt.hatchet = null; check(P(s).tool === 0 && chopChance(s, a, collectMods(s), false) === 0 && serialize(s) !== none, 'with no hatchet in the toolbelt there is no bonus and no chance');
      check(P(top({ tempered: true }, FULL)).tool === 4 && P(top({}, FULL)).tool === 0, 'the 4 points come from the equipped hatchet alone: a tempered one in the vault adds nothing'); }
    { const s = top({}); addItem(s, ITEM_LIST.find(i => i.id === (s.toolbelt.hatchet as string) + '_tempered')!.id, 3); check(P(s).tool === 0, 'tempered hatchets in the vault do not count (no double counting)'); }
    // maximum-buff offline progression: the same ticks, the same seed, the same result, and the tempered one earns more
    { const mk = (tempered: boolean) => { const s = top({ draught: 'artisans_haste', tempered }, FULL); s.rng = 31415; return s; };
      const t = mk(true), o = mk(true), u = mk(false); startAction(t, 'chop_starwood'); startAction(o, 'chop_starwood'); startAction(u, 'chop_starwood');
      const x0 = t.skills.forestry.xp; for (let i = 0; i < 72000; i++) tick(t); simulateOffline(o, 12 * 3600 * 1000); simulateOffline(u, 12 * 3600 * 1000);
      const dt = t.skills.forestry.xp - x0, doff = o.skills.forestry.xp - x0, du = u.skills.forestry.xp - x0;
      check(Math.abs(dt - doff) <= 1e-9 * dt && count(t, 'starwood_log') === count(o, 'starwood_log'), `12 h at the strongest stack: offline equals ticking (${k(dt)} XP, ${count(o, 'starwood_log')} logs)`);
      check(doff > du && doff / du < 1.04, `and the tempered hatchet earns ${((doff / du - 1) * 100).toFixed(1)}% more than the untempered one`);
      const pre = ratesFor(mk(true), a).xpHr * 12; check(Math.abs(doff / pre - 1) < 0.03, `offline XP is within 3% of the preview (${k(doff)} against ${k(pre)})`); }
  }

}


// ============================================================ Runic Tokens and the Forester's Lodge
console.log('\n== Runic Tokens and the Forester\'s Lodge ==');
{
  // the drop law
  const rollMax = 7200 * -Math.log(1 - TOKENS.maxChance);
  check(TOKENS.rollSeconds <= rollMax && tokenChance(TOKENS.rollSeconds) < 0.01, `one block (${TOKENS.rollSeconds} s) has a ${(tokenChance(TOKENS.rollSeconds) * 100).toFixed(3)}% chance, under 1% (the longest block allowed is ${rollMax.toFixed(1)} s)`);
  check(Math.abs(tokenChance(7200) - (1 - Math.exp(-1))) < 1e-12 && Math.abs(tokenChance(3600) - (1 - Math.exp(-0.5))) < 1e-12, 'P = 1 - e^(-t/7200)');
  check(Math.abs(1 / tokensPerHour() - 2) < 0.02, `about one token per two hours (${(1 / tokensPerHour()).toFixed(3)} h)`);
  // subdividing a long activity does not change the law: n blocks of t/n give the same "none" probability as one block of t
  check([1, 2, 7, 120].every(n => Math.abs(Math.pow(1 - tokenChance(7200 / n), n) - (1 - tokenChance(7200))) < 1e-12), 'subdivision preserves the rate: the chance of no token over two hours is the same for 1, 2, 7 or 120 blocks');
  const working = () => { const s = newPlayer(1); s.rng = 5; s.aetherCache = true; s.runic.rng = 123456789; s.activity = { kind: 'skill', actionId: 'chop_ash', progress: 0, resting: false, done: 0 } as any; return s; };
  // the rate over a large sample (token ticks only: 5,000 hours)
  { const s = working(), H = 5000; for (let i = 0; i < H * 6000; i++) tokenTick(s);
    const per = H / s.runic.earned, exp = 1 / tokensPerHour(), sd = Math.sqrt(H * tokensPerHour()) / (H * tokensPerHour());
    check(Math.abs(s.runic.earned / (H * tokensPerHour()) - 1) < 4 * sd && s.runic.earned === s.runic.tokens, `${H} h of eligible time gave ${s.runic.earned} tokens: one per ${per.toFixed(2)} h (theory ${exp.toFixed(2)} h, 4σ = ${(400 * sd).toFixed(1)}%)`); }
  // through the real tick, live and away, with the same seed
  { const a = working(), b = working(); startAction(a, 'chop_ash'); startAction(b, 'chop_ash'); a.runic.rng = b.runic.rng = 424242;
    for (let i = 0; i < 72000; i++) tick(a); const sum = simulateOffline(b, 12 * 3600 * 1000);
    check(a.runic.earned === b.runic.earned && a.runic.ticks === b.runic.ticks && a.runic.rng === b.runic.rng, `12 h ticking and 12 h away give the same tokens (${a.runic.earned} and ${b.runic.earned}), the same partial block and the same stream`);
    check(sum.tokens === b.runic.earned, 'the Welcome Back summary counts them'); }
  { const a = working(); startAction(a, 'chop_ash'); a.runic.rng = 99; for (let i = 0; i < 6000 * 300; i++) tick(a);   // 300 h of felling
    const n = 300 * tokensPerHour(); check(Math.abs(a.runic.earned - n) < 4 * Math.sqrt(n), `300 h of real felling gave ${a.runic.earned} tokens (expect ${n.toFixed(0)} ± ${(4 * Math.sqrt(n)).toFixed(0)})`); }
  // eligibility: only a task that ran
  { const s = newPlayer(1); s.aetherCache = true; for (let i = 0; i < 12000; i++) tick(s); check(s.runic.ticks === 0 && s.runic.earned === 0, 'idle time earns nothing');
    check(!trainingTick(s), 'no activity is not training');
    s.activity = { kind: 'skill', actionId: 'mine_iron_ore', progress: 0, resting: true, done: 0, dmg: 0 } as any; check(trainingTick(s), 'Winded mining is still training (approved: it earns tokens)');
    const q = newPlayer(1); q.skills.forestry.xp = 0; startAction(q, 'chop_ash'); tick(q); check(q.runic.ticks === 1, 'a working tick counts once');
    const z = newPlayer(1); z.skills.forestry.xp = 0; startAction(z, 'chop_yew'); tick(z); check(z.activity === null && z.runic.ticks === 0, 'a task that cannot start earns nothing'); }
  // no refresh or switching duplicates: reload every 37 ticks, change task now and then
  { const a = working(), b = working(); startAction(a, 'chop_ash'); startAction(b, 'chop_ash'); a.runic.rng = b.runic.rng = 777; let c = b;
    for (let i = 0; i < 60000; i++) { tick(a); tick(c); if (i % 37 === 0) { c = deserialize(serialize(c)); c.aetherCache = true; } if (i % 5000 === 4999) { startAction(c, i % 10000 === 4999 ? 'chop_oak' : 'chop_ash'); startAction(a, i % 10000 === 4999 ? 'chop_oak' : 'chop_ash'); } }
    check(a.runic.earned === c.runic.earned && a.runic.ticks === c.runic.ticks && a.runic.rng === c.runic.rng, `reloading every 37 ticks and switching tasks gives exactly the tokens of an uninterrupted run (${a.runic.earned} = ${c.runic.earned})`); }
  // persistence
  { const s = working(); s.runic.tokens = 2; s.shop.keen_edge = 1; const raw = JSON.parse(serialize(s)); raw.shop.ancient_endurance = 3; raw.shop.grove_renewal = 2; migrationNotes.length = 0;
    const r = deserialize(JSON.stringify(raw)), noted = migrationNotes.some(n => /refunded/.test(n)), again = deserialize(serialize(r));
    check(r.runic.tokens === 2 + 10 + 4 && !('ancient_endurance' in r.shop) && !('grove_renewal' in r.shop) && r.shop.keen_edge === 1 && again.runic.tokens === r.runic.tokens && noted,
      `ranks in the retired Ancient Endurance (3) and Grove Renewal (2) are refunded once, 14 tokens (${r.runic.tokens - 2}); a second load refunds nothing`);
    check(serialize(deserialize(serialize(r))) === serialize(r), 'the refunded save reloads byte for byte'); }
  { const s = working(); s.runic.tokens = 7; s.runic.earned = 9; s.runic.ticks = 41; s.shop.keen_edge = 2; const r = deserialize(serialize(s));
    check(r.runic.tokens === 7 && r.runic.earned === 9 && r.runic.ticks === 41 && r.runic.rng === s.runic.rng && r.shop.keen_edge === 2, 'tokens, lifetime total, the partial block, the stream and ranks survive save and load');
    r.aetherCache = true; backfillLog(r); check(serialize(deserialize(serialize(r))) === serialize(r), 'and the save round-trips byte for byte');
    const bad = JSON.parse(serialize(s)); bad.runic = { tokens: -4, earned: 'x', ticks: 1e9, rng: 'y' }; bad.shop = { keen_edge: 99, nonsense: 3, timber_wisdom: -2, nest_seeker: 2.7 }; const d = deserialize(JSON.stringify(bad));
    check(d.runic.tokens === 0 && d.runic.earned === 0 && d.runic.ticks < tokenRollTicks() && d.shop.keen_edge === 3 && !('nonsense' in d.shop) && !('timber_wisdom' in d.shop) && d.shop.nest_seeker === 2, 'a damaged save is repaired: no negative tokens, ranks clamped, unknown upgrades dropped');
    for (const f of ['save_boss.json', 'save_away.json']) { const o = JSON.parse(fs.readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8')); const x = deserialize(JSON.stringify(o)), y = deserialize(JSON.stringify(o));
      check(x.runic.tokens === 0 && Object.keys(x.shop).length === 0 && serialize(x) === serialize(y) && x.skills.forestry.xp === o.skills.forestry.xp, `${f}: an old save gets no tokens, keeps its levels, and loads identically twice`); } }
  // the currency cannot be bought, sold or crafted
  { check(!ITEMS['runic_token'] && !Object.values(ITEMS).some(i => /token/i.test(i.id) && /runic/i.test(i.id)), 'Runic Tokens are a balance, not an item: nothing to sell, buy, trade or craft');
    check(!ACTION_LIST.some(a => a.outputs?.some(o => /token/i.test(o.item))) && !JSON.stringify([REWARDS, TRAIL_SHOP, RANCH_SHOP]).toLowerCase().includes('runic_token'), 'no recipe, shop or reward makes one'); }
  // the shop: structure and costs
  { const sh = FORESTERS_LODGE, three = sh.upgrades.filter(u => u.max === 3), five = sh.upgrades.filter(u => u.max === 5);
    check(sh.upgrades.length === 12 && three.length === 7 && five.length === 5 && sh.upgrades.every(u => u.max >= 3 && u.max <= 5), 'twelve upgrades: seven of three ranks, five of five');
    check(RANK_COSTS[3].join() === '1,3,6' && RANK_COSTS[5].join() === '1,3,6,10,15' && shopTotal(sh) === 245, `costs 1/3/6 and 1/3/6/10/15, 245 tokens in all (${shopTotal(sh)})`);
    check(sh.name === "Forester's Lodge" && SHOPS.length === 3 && SHOPS[1].skill === 'quarrying' && SHOPS[2].skill === 'angling', "the shops are the Forester's Lodge, the Stonewright's Hall and the Tidekeeper's Guild; no other skill has an upgrade list yet");
    const want: Record<string, [number, string, number, number]> = { keen_edge: [3, 'forestryChancePct', 1.5, 1], swift_felling: [3, 'forestryChancePct', 1, 1], bountiful_harvest: [3, 'extraLogPct', 1, 1], timber_wisdom: [5, 'forestryXpPct', 0.4, 1], nest_seeker: [5, 'nestPct', 4, 1], felling_awareness: [3, 'fellingMult', 4, 100], focused_precision: [3, 'focusXpPct', 3, 1], vine_specialist: [5, 'vineXpPct', 1.5, 1], canopy_forager: [5, 'vineNestPct', 4, 1], ancient_bounty: [3, 'groveExtraLogPct', 1, 1], grove_wisdom: [3, 'groveXpPct', 1, 1], heartwood_instinct: [5, 'heartwoodPct', 4, 1] };
    check(Object.entries(want).every(([id, [mx, key, per, scale]]) => { const u = UPGRADES[id]; return u && u.max === mx && u.effect.key === key && Math.abs(u.effect.per * u.effect.scale - per) < 1e-12 && u.effect.scale === scale; }), 'every upgrade has the approved maximum rank and effect per rank');
    check(Object.keys(want).length === 12 && Object.keys(want).every(id => UPGRADES[id]), 'all twelve are present'); }
  // purchasing: validation, atomicity, escalation, universal spending
  { const s = newPlayer(1); s.runic.tokens = 0; const before = serialize(s);
    check(buyUpgrade(s, 'keen_edge') !== null && serialize(s) === before, 'with no tokens a purchase is refused and nothing changes');
    check(buyUpgrade(s, 'no_such_upgrade') !== null && serialize(s) === before, 'an unknown upgrade is refused');
    s.runic.tokens = 1000; let paid = 0; const spent = (id: string) => { const t0 = s.runic.tokens, c = nextCost(s, id); const e = buyUpgrade(s, id); if (e === null) paid += t0 - s.runic.tokens; return [e, c, t0 - s.runic.tokens] as const; };
    const costs = [1, 3, 6].map(() => spent('keen_edge')[2]); check(costs.join() === '1,3,6' && rankOf(s, 'keen_edge') === 3 && nextCost(s, 'keen_edge') === null, 'costs escalate 1, 3, 6 and stop at the maximum rank');
    const t1 = s.runic.tokens; check(buyUpgrade(s, 'keen_edge') !== null && s.runic.tokens === t1 && rankOf(s, 'keen_edge') === 3, 'there is no fourth rank');
    const c5 = [1, 2, 3, 4, 5].map(() => spent('timber_wisdom')[2]); check(c5.join() === '1,3,6,10,15' && buyUpgrade(s, 'timber_wisdom') !== null, 'five-rank costs 1, 3, 6, 10, 15');
    s.runic.tokens = 2; check(buyUpgrade(s, 'nest_seeker') === null && s.runic.tokens === 1 && buyUpgrade(s, 'nest_seeker') !== null && s.runic.tokens === 1 && rankOf(s, 'nest_seeker') === 1, 'a purchase either happens whole or not at all: 2 tokens buy rank 1 (1 token), then rank 2 (3) is refused with 1 left');
    s.runic.tokens = Number.NaN; check(buyUpgrade(s, 'vine_specialist') !== null && rankOf(s, 'vine_specialist') === 0, 'a corrupt balance buys nothing');
    const u = newPlayer(1); u.runic.tokens = 245; for (const { id } of FORESTERS_LODGE.upgrades) for (let i = 0; i < UPGRADES[id].max; i++) check(buyUpgrade(u, id) === null, `buy ${id} ${i + 1}`);
    check(u.runic.tokens === 0 && FORESTERS_LODGE.upgrades.every(({ id }) => rankOf(u, id) === UPGRADES[id].max), "exactly 245 tokens buy every rank of the Lodge, and none are left"); }
  // modifiers from ranks
  { const s = newPlayer(1); s.runic.tokens = 500; for (const { id } of FORESTERS_LODGE.upgrades) while (nextCost(s, id) !== null) buyUpgrade(s, id);
    const m = collectMods(s), z = collectMods(newPlayer(1));
    const d = (k: keyof typeof m) => m[k] - z[k];
    check(Math.abs(d('forestryChancePct') - 7.5) < 1e-9 && d('forestrySpeedPct') === 0 && Math.abs(d('extraLogPct') - 3) < 1e-9 && Math.abs(d('forestryXpPct') - 2) < 1e-9 && Math.abs(d('nestPct') - 20) < 1e-9 && Math.abs(d('fellingMult') - 0.12) < 1e-9
      && Math.abs(d('focusXpPct') - 9) < 1e-9 && Math.abs(d('vineXpPct') - 7.5) < 1e-9 && Math.abs(d('vineNestPct') - 20) < 1e-9 && Math.abs(d('groveExtraLogPct') - 3) < 1e-9 && Math.abs(d('groveXpPct') - 3) < 1e-9 && d('groveWindowPct') === 0 && d('groveRegrowPct') === 0 && Math.abs(d('heartwoodPct') - 20) < 1e-9, 'fully upgraded: every modifier is rank × the approved per-rank value');
    const half = newPlayer(1); half.runic.tokens = 4; buyUpgrade(half, 'keen_edge'); buyUpgrade(half, 'keen_edge'); check(Math.abs(collectMods(half).forestryChancePct - 3) < 1e-9 && shopMods({ keen_edge: 2 }).forestryChancePct === 3, 'ranks activate automatically as bought (2 ranks = +3 points)');
    // the effects in play
    const xpOf = (mk: (s: PlayerState) => void, id: string, lv = 98) => { const p = newPlayer(1); p.skills.forestry.xp = XP_TABLE[lv]; p.toolbelt.hatchet = 'aetherite_hatchet'; mk(p); return ratesFor(p, ACTIONS[id]); };
    const ranks = (r: Record<string, number>) => (p: PlayerState) => { p.shop = r; };
    const r0 = xpOf(() => {}, 'chop_starwood'), r1 = xpOf(ranks({ timber_wisdom: 5 }), 'chop_starwood');
    check(Math.abs(r1.xpHr / r0.xpHr - 1.02) < 1e-9, `Timber Wisdom V: +2% Forestry XP (${(r1.xpHr / r0.xpHr).toFixed(4)}×)`);
    const v0 = xpOf(() => {}, 'vine_strangle'), v1 = xpOf(ranks({ vine_specialist: 5 }), 'vine_strangle'); check(Math.abs(v1.xpHr / v0.xpHr - 1.075) < 1e-9, 'Vine Specialist V: +7.5% vine XP');
    check(Math.abs(xpOf(ranks({ vine_specialist: 5 }), 'chop_starwood').xpHr / r0.xpHr - 1) < 1e-12, 'and nothing for ordinary trees');
    const k0 = xpOf(() => {}, 'chop_starwood'), k1 = xpOf(ranks({ keen_edge: 3 }), 'chop_starwood'); check(k1.xpHr > k0.xpHr, 'Keen Edge raises the chop chance');
    { const g0 = xpOf(() => {}, 'grove_starwood'), g1 = xpOf(ranks({ grove_wisdom: 3 }), 'grove_starwood'), b1 = xpOf(ranks({ ancient_bounty: 3 }), 'grove_starwood');
      check(g1.xpHr > g0.xpHr && Math.abs(g1.itemsHr / g0.itemsHr - 1) < 1e-12 && b1.itemsHr > g0.itemsHr && Math.abs(b1.xpHr / g0.xpHr - 1) < 1e-12, 'Grove Wisdom raises grove XP only; Ancient Bounty raises grove logs only');
      for (const id of ['vine_strangle', 'chop_starwood', ACTIONS.grove_starwood.chop!.grove!.understory]) { const z = xpOf(() => {}, id), w = xpOf(ranks({ grove_wisdom: 3, ancient_bounty: 3 }), id); check(z.xpHr === w.xpHr && z.itemsHr === w.itemsHr, `neither touches ${ACTIONS[id].name}`); }
      const p = newPlayer(1); p.skills.forestry.xp = XP_TABLE[98]; p.shop = { ancient_bounty: 3 }; const gt = ACTIONS.grove_starwood;
      const base = newPlayer(1); base.skills.forestry.xp = XP_TABLE[98]; check(Math.abs(doubleChance(p, gt) - doubleChance(base, gt) - 0.03) < 1e-12, 'Ancient Bounty III: +3 points on the single extra-log roll of a grove tree');
      const q = newPlayer(1); q.skills.forestry.xp = XP_TABLE[98]; q.shop = { grove_wisdom: 3 }; check(Math.abs(xpGlobal(q, 'forestry', collectMods(q)) + groveXp(gt, collectMods(q)) - xpGlobal(base, 'forestry') - 0.03) < 1e-12, 'Grove Wisdom III adds 3 points to the XP sum (additive, not a multiplier)'); }
    // the drops of a grove tree do not ride on the extra log: run the same seeded grove twice, with and without Ancient Bounty, and compare Heartwood per grove log
    { const run = (shop: Record<string, number>) => { const p = newPlayer(7); p.skills.forestry.xp = XP_TABLE[99]; p.toolbelt.hatchet = 'aetherite_hatchet'; p.shop = shop; startAction(p, 'grove_starwood'); for (let i = 0; i < 300000; i++) tick(p); return { logs: count(p, 'starwood_log'), heart: count(p, 'heartwood') }; };
      const r0 = run({}), r1 = run({ ancient_bounty: 3 });
      check(r1.logs > r0.logs && Math.abs(r1.heart / r0.heart - 1) < 0.15, `300,000 ticks of the Starwood grove: logs ${r0.logs} → ${r1.logs}; Heartwood ${r0.heart} → ${r1.heart} (rolled per tree, never per bonus log)`); } }
  // the old milestones are gone, the cape is not
  { const s = newPlayer(1); s.skills.forestry.xp = XP_TABLE[99]; const m = collectMods(s);
    check(m.forestryChancePct === 0 && m.nestPct === 0 && m.groveRegrowPct === 0 && milestoneXpPct(s, 'forestry') === 0, 'at Forestry 99 the old Sure Grip, Keen Eye, Grove Keeper and +4% XP milestones give nothing');
    check(m.fellingMult === 0.5 && m.extraLogPct === 5, 'the Skillcape of Forestry still gives +50% Focus frequency and 5% extra logs, with no tokens needed');
    const w = newPlayer(1); w.skills.apothecary.xp = XP_TABLE[75]; check(milestoneXpPct(w, 'apothecary') > 0.11, 'other skills keep their milestones for now');
    check(Math.abs(xpFactor(s, 'forestry') - 1) < 1e-12, 'Forestry XP at 99 is the base 1.00× with no upgrades'); }
}


console.log('\n== Quarrying: damage model, stamina, surges, deposits, Hall, cape, saves (calculator: tools/balance/quarrying.ts) ==');
{
  const pickFor = (L: number, tempered = false) => { const b = ITEM_LIST.filter(i => i.tool?.slot === 'pickaxe' && i.tool.level <= L && !i.tool.temperDmgPct).sort((x, y) => y.tool!.level - x.tool!.level)[0].id; return tempered && ITEMS[b + '_tempered'] ? b + '_tempered' : b; };
  const miner = (L: number, o: { tempered?: boolean; hall?: boolean; relics?: string[] } = {}) => { const s = newPlayer(1); s.rng = 11; s.aetherCache = true; s.skills.quarrying.xp = XP_TABLE[L]; s.toolbelt.pickaxe = pickFor(L, o.tempered);
    if (o.hall) for (const u of STONEWRIGHTS_HALL.upgrades) s.shop[u.id] = u.max; if (o.relics) { s.relics.unlocked = [...o.relics]; s.relics.slotted = [...o.relics, null, null, null, null].slice(0, 5); } return s; };
  const calcRock = (id: string) => [...QC.ROCKS, ...QC.ALT].find(r => r.id === id || 'mine_' + r.id === id)!;
  const mines = ACTION_LIST.filter(a => a.mine).sort((x, y) => x.level - y.level);
  // 1. the data is the calculator's: durability, hardness and XP per ore for all seventeen methods
  check(mines.length === 17 && mines.every(a => { const r = calcRock(a.id); return r && r.dur === a.mine!.dur && r.hard === a.mine!.hard && Math.abs(QC.xpPerOre(r) - a.xp) <= 0.051 && a.ticks === QUARRY.swingTicks; }),
    'all 17 mining methods carry the calculator\'s durability, hardness and XP per ore (to the 0.1 the pacing pass rounds to), a swing every 4 ticks');
  const want: Record<string, [number, number, number]> = { mine_copper_ore: [15, 0, 4.3], mine_iron_ore: [85, 10, 12.2], mine_coal: [175, 22, 21.8], mine_mithryl_ore: [325, 40, 37.2], mine_adamantite_ore: [485, 58, 53.5], mine_cobalt_ore: [670, 78, 72.1],
    mine_runic_ore: [890, 100, 94.1], mine_aether_ore: [1245, 128, 134.4], mine_sunforged_ore: [1535, 152, 173.2], mine_aetherite_ore: [1640, 189, 211.9], mine_blank_runestone: [15, 0, 3], mine_deep_runestone: [415, 50, 43.2],
    mine_geode_bed: [470, 22, 46.1], mine_crystal_geode_bed: [1155, 100, 93.2], mine_coal_shaft: [955, 130, 86.1], mine_abyssal_shaft: [1380, 210, 138.6] };
  check(Object.entries(want).every(([id, [d, h, x]]) => ACTIONS[id].mine!.dur === d && ACTIONS[id].mine!.hard === h && ACTIONS[id].xp === x), 'the approved rock table (design specification, final numerical reference)');
  check(METALS.every(m => { const p = ITEMS[m.id + '_pickaxe']; return p.tool!.mineDmg === PICKAXE_STATS[m.id].dmg && p.tool!.minePen === PICKAXE_STATS[m.id].pen && p.tool!.level === m.level; }) && QC.PICKS.every(p => ITEMS[p.id].tool!.mineDmg === p.avg && ITEMS[p.id].tool!.minePen === p.pen),
    'every pickaxe carries the approved damage and penetration, the same as the calculator\'s');
  // 2. previews against the calculator: every method at its own level and at 99, bare and unattended
  let worst = 0, worstAt = '';
  for (const a of mines) for (const L of [a.level, Math.min(99, a.level + 10), 99]) {
    const s = miner(L), r = ratesFor(s, a), c = QC.rate(L, calcRock(a.id), QC.pickAt(L), QC.NONE).xp, near = mineHit(s, a, collectMods(s)) * 1.4 * 1.5 >= a.mine!.dur;
    if (!near) { const e = Math.abs(r.xpHr / c - 1); if (e > worst) { worst = e; worstAt = `${a.name} @${L}`; } }
  }
  check(worst < 0.006, `previews match the calculator on every method away from the one-ore-a-swing ceiling (worst ${(worst * 100).toFixed(2)}%, ${worstAt}; XP per ore is rounded to 0.1)`);
  // hours 1→99 by preview (best method each level) against the calculator's 490 h, bare and unattended
  const prevHours = (mk: (L: number) => PlayerState) => { let h = 0; for (let L = 1; L < 99; L++) { const s = mk(L); h += (XP_TABLE[L + 1] - XP_TABLE[L]) / Math.max(...ACTION_LIST.filter(a => a.mine && a.level <= L).map(a => ratesFor(s, a).xpHr)); } return h; };
  const hGame = prevHours(L => miner(L)), hCalc = QC.hours(QC.NONE);
  console.log(`  1→99 bare, unattended: game previews ${hGame.toFixed(1)} h, calculator ${hCalc.toFixed(1)} h`);
  check(Math.abs(hGame / hCalc - 1) < 0.02, `1→99 hours agree within 2% (${hGame.toFixed(1)} h against ${hCalc.toFixed(1)} h)`);
  const hHall = prevHours(L => miner(L, { hall: true, tempered: true })), cHall = QC.hours({ ...(QC as any).NONE, ...Object.fromEntries(Object.entries(QC.hallMods()).map(([k, v]) => [k, (v as number) + ((QC.NONE as any)[k] ?? 0)])), temperDmgPct: 0 } as any);
  console.log(`  1→99 full Hall (tempered pickaxes from Cobalt): game ${hHall.toFixed(1)} h; calculator full Hall untempered ${cHall.toFixed(1)} h`);
  check(hHall < hGame * 0.95, 'a full Hall and tempered pickaxes make 1→99 faster');

  // speed bonuses count in full (100%) as mining damage: buffed profiles against the calculator, by preview and in real ticks
  check(QUARRY.speedConv === 1 && QC.TUNE.SPEED_CONV === 1, 'speed bonuses convert to mining damage at 100% (approved min/max decision), in the game and in the calculator');
  { const S5 = { sanctum: 5, draught: 'artisans_haste' };
    const gameHours = (p: 'geared' | 'full', o: any, hall: boolean) => { let h = 0; for (let L = 1; L < 99; L++) { const s = topBench('quarrying', L, p, o); if (hall) for (const u of STONEWRIGHTS_HALL.upgrades) s.shop[u.id] = u.max;
      h += (XP_TABLE[L + 1] - XP_TABLE[L]) / (Math.max(...ACTION_LIST.filter(a => a.mine && a.level <= L).map(a => ratesFor(s, a).xpHr)) * (furnaceOf(s))); } return h; };
    const furnaceOf = (s: PlayerState) => { const id = s.toolbelt.pickaxe, g = id ? s.augments[id]?.gizmos.find(z => z?.perk === 'furnace') : null; return g ? 1 + 0.015 * g.rank : 1; };
    const add = (a: any, b: any) => { const o: any = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = (o[k] ?? 0) + (v as number); return o; };
    const geared = gameHours('geared', {}, false), full = gameHours('full', {}, false), opt = gameHours('full', { ...S5, tempered: true }, true);
    const cGeared = QC.hours(QC.profile('geared')), cFull = QC.hours(QC.profile('full')), cOpt = QC.hours(add(add(QC.profile('full', S5), QC.hallMods()), { temperDmgPct: 3 }));
    console.log(`  1→99 by preview against the calculator: geared ${geared.toFixed(1)} / ${cGeared.toFixed(1)} h, fully buffed ${full.toFixed(1)} / ${cFull.toFixed(1)} h, strongest idle (tier-5 Sanctum, Haste, full Hall, tempered) ${opt.toFixed(1)} / ${cOpt.toFixed(1)} h`);
    check(Math.abs(geared / cGeared - 1) < 0.02 && Math.abs(full / cFull - 1) < 0.02 && Math.abs(opt / cOpt - 1) < 0.02, 'geared, fully buffed and strongest idle 1→99 agree with the calculator within 2% (the calculator tempers from level 1, the game from the Cobalt pickaxe)');
    check(opt < cGeared && opt < 200 && opt > 150, `the strongest idle build is rewarded in full: ${opt.toFixed(0)} h (going under the old 168-hour reference is allowed)`);
    // real ticks with every speed source on: previews still match play
    const s = topBench('quarrying', 99, 'full', { ...S5, tempered: true }); s.aetherCache = true; for (const u of STONEWRIGHTS_HALL.upgrades) s.shop[u.id] = u.max;
    const a = ACTIONS.mine_aetherite_ore, r = ratesFor(s, a); startAction(s, a.id); const x0 = s.skills.quarrying.xp; let got = 0; const T = 60000;
    for (let t = 0; t < T; t++) { tick(s); got += s.skills.quarrying.xp - x0; s.skills.quarrying.xp = x0; }
    const perH = (s.activity as any).done / (T / 6000);
    check(Math.abs(perH / r.perHour - 1) < 0.02 && mineParts(s, a, collectMods(s)).dmgPct === mineParts(s, a, collectMods(s)).speed + collectMods(s).mineDmgPct + 3,
      `strongest idle build at 99, 10 h of ticks: ${perH.toFixed(1)} ore/h against the preview's ${r.perHour.toFixed(1)}; mining damage bonus = speed ${mineParts(s, a, collectMods(s)).speed.toFixed(1)} + Stonebreaker + tempering`); }

  // 3. real ticks against previews (stamina, Winded, crits, the carry), including the one-ore ceiling
  for (const [id, L] of [['mine_copper_ore', 1], ['mine_iron_ore', 99], ['mine_runic_ore', 70], ['mine_aetherite_ore', 99], ['mine_coal_shaft', 80], ['mine_crystal_geode_bed', 85], ['mine_deep_runestone', 60]] as const) {
    const s = miner(L, { hall: true }), r = ratesFor(s, ACTIONS[id]); startAction(s, id); const x0 = s.skills.quarrying.xp, T = 120000;
    let got = 0;
    for (let t = 0; t < T; t++) { tick(s); got += s.skills.quarrying.xp - x0; s.skills.quarrying.xp = x0; }   // an idle miner held at the level (surges come and go unseized)
    const perH = (s.activity as any).done / (T / 6000), xpH = got / (T / 6000);
    check(Math.abs(perH / r.perHour - 1) < 0.02 && Math.abs(xpH / r.xpHr - 1) < 0.03, `${ACTIONS[id].name} at ${L}, full Hall, 20 h of ticks: ${perH.toFixed(1)} ore/h, ${xpH.toFixed(0)} XP/h against the preview's ${r.perHour.toFixed(1)} and ${r.xpHr.toFixed(0)}`);
  }
  // 4. stamina: the Winded cycle and its efficiency, never stopping
  { const s = miner(60); startAction(s, 'mine_cobalt_ore'); let w = 0, stopped = false, minSt = 100; const T = 60000;
    for (let t = 0; t < T; t++) { tick(s); if ((s.activity as any)?.resting) w++; if (!s.activity) stopped = true; minSt = Math.min(minSt, s.stamina); }
    const share = w / T, T1 = 100 / (6 / 4 - 1), T2 = 100 / 1.5;
    check(!stopped && minSt === 0 && Math.abs(share - T2 / (T1 + T2)) < 0.015, `stamina runs out and Winded mining carries on: ${(share * 100).toFixed(1)}% of ticks Winded (model ${(T2 / (T1 + T2) * 100).toFixed(1)}%: whole-swing costs against a continuous drain), never stopped`);
    check(Math.abs(staminaEff() - 0.875) < 0.001 && Math.abs(QC.stamina(QC.NONE).eff - staminaEff()) < 1e-9, `unattended stamina efficiency ${(staminaEff() * 100).toFixed(1)}%, as the calculator`);
    const h = miner(60, { hall: true }); check(Math.abs(staminaEff(collectMods(h).staminaCostPct, collectMods(h).staminaRegenPct) - QC.stamina({ ...QC.NONE, costPct: 4.5, regenPct: 4.5 }).eff) < 1e-9, 'Iron Endurance and Second Wind enter stamina exactly as the calculator models them'); }
  // 5. Catch Breath: only Winded, a 300-tick cooldown that survives a reload and a restart
  { const s = miner(60); startAction(s, 'mine_cobalt_ore'); check(!catchBreath(s), 'Catch Breath does nothing while fresh');
    let t = 0; while (!(s.activity as any).resting && t++ < 10000) tick(s);
    check(catchBreath(s) && s.stamina === 100 && !(s.activity as any).resting && s.breathCd === 300, 'Winded: Catch Breath refills stamina and starts its 5-minute cooldown');
    while (!(s.activity as any).resting) tick(s);
    check(!catchBreath(s), 'it cannot be used again inside the cooldown');
    const r = deserialize(serialize(s)); startAction(r, 'mine_cobalt_ore'); r.activity!.kind === 'skill' && ((r.activity as any).resting = true); check(r.breathCd > 0 && !catchBreath(r), 'a reload and a restart keep the cooldown');
    for (let i = 0; i < 400; i++) tick(s); while (!(s.activity as any).resting) tick(s); check(catchBreath(s), 'after the cooldown it works again'); }
  // 6. crits, penetration, resilience
  { const s = miner(99), a = ACTIONS.mine_coal_shaft, b = ACTIONS.mine_runic_ore, m = collectMods(s);
    check(mineParts(s, a, m).crit === 0 && Math.abs(mineParts(s, b, m).crit - 0.199) < 1e-9 && qCrit(99, 50) === 0.35, 'crits: 10% + 0.1% a level (19.9% at 99), capped at 35%, none in shafts');
    const p = miner(70); p.toolbelt.pickaxe = 'bronze_pickaxe'; check(Math.abs(mineParts(p, b, collectMods(p)).pen - 0.25) < 1e-9, 'a pickaxe with no penetration does a quarter of its damage to Runic Ore');
    const lo = miner(99); lo.toolbelt.pickaxe = 'iron_pickaxe'; const hi = miner(99);
    const g = mineHit(hi, ACTIONS.mine_copper_ore, collectMods(hi)) / mineHit(lo, ACTIONS.mine_copper_ore, collectMods(lo));
    check(g > 1.05 && g < 1.6, `resilience: on Copper at 99 the Abyssal Aetherite pickaxe still beats Iron, by ${((g - 1) * 100).toFixed(0)}%, not by its raw damage`); }
  // 7. surges: per swing, 1 in 30 × (1 + Astrolabe + cape + Vein Awareness); seized, the next swing is a Surge Strike; never in shafts; never seized away
  const surgeRate = (s: PlayerState, id: string, T = 300000) => { startAction(s, id); let free = 0, starts = 0; for (let t = 0; t < T; t++) { const a = s.activity as any, p0 = a.progress; const pre = s.surge ? { ...s.surge } : null; tick(s); if (a.progress < p0) { const blocked = !!pre && pre.ticks > 1; if (!blocked) { free++; if (s.surge && (!pre || s.surge.ticks === QUARRY.surge.ticks)) starts++; } } } return starts / free; };   // a free swing: no surge window still open when it lands
  { const base = surgeRate(miner(60), 'mine_cobalt_ore'), astro = surgeRate(miner(60, { relics: ['brass_astrolabe'] }), 'mine_cobalt_ore'), full = surgeRate(miner(99, { relics: ['brass_astrolabe'], hall: true }), 'mine_aetherite_ore'), shaft = surgeRate(miner(80), 'mine_coal_shaft', 60000);
    const fullP = QUARRY.surge.chance * (1 + 1 + 0.5 + 0.18);
    check(Math.abs(base * 30 - 1) < 0.08 && Math.abs(astro / base - 2) < 0.2, `Vein Surges start on ${(base * 100).toFixed(2)}% of free swings (1 in 30); the Brass Astrolabe doubles that (${(astro / base).toFixed(2)}×)`);
    check(Math.abs(full / fullP - 1) < 0.07 && fullP < 0.1, `with the Astrolabe, the cape and Vein Awareness 3: ${(full * 100).toFixed(2)}% per free swing (configured ${(fullP * 100).toFixed(2)}%), one window at a time`);
    check(shaft === 0, 'shafts never start a Vein Surge');
    check(STONEWRIGHTS_HALL.upgrades.find(u => u.id === 'surge_mastery')!.effect.key === 'surgeStrikeMult' && STONEWRIGHTS_HALL.upgrades.find(u => u.id === 'vein_awareness')!.effect.key === 'veinMult' && new Set(STONEWRIGHTS_HALL.upgrades.map(u => u.effect.key)).size === 12,
      'Surge Mastery has its own key (surgeStrikeMult), separate from the surge-frequency keys; all twelve Hall keys differ'); }
  { const s = miner(70); startAction(s, 'mine_runic_ore'); let t = 0; while (!s.surge && t++ < 100000) tick(s);
    check(seizeSurge(s) && s.surge!.empowered, 'a Vein Surge can be seized');
    for (let i = 0; i < 60; i++) { const a = s.activity as any, p0 = a.progress; tick(s); if (a.progress < p0) break; }
    check(s.surge === null || !s.surge.empowered, 'the seized surge is spent on the very next swing, not kept');
    const r = miner(70); startAction(r, 'mine_runic_ore'); t = 0; while (!r.surge && t++ < 100000) tick(r); seizeSurge(r); check(deserialize(serialize(r)).surge === null, 'a reload clears a seized surge (no duplication)');
    const o = miner(70); startAction(o, 'mine_runic_ore'); let emp = 0; ctx.offline = true; for (let i = 0; i < 60000; i++) { tick(o); if (o.surge?.empowered) emp++; } ctx.offline = false; check(emp === 0, 'nothing seizes a surge while away');
    // a Surge Strike: ×4 damage, up to three ores, Winded or not
    const k = miner(99); startAction(k, 'mine_copper_ore'); k.surge = { kind: 'vein', ticks: 20, empowered: true }; (k.activity as any).resting = true; k.stamina = 0; const d0 = (k.activity as any).done;
    for (let i = 0; i < 4; i++) tick(k); check((k.activity as any).done - d0 === 3, 'a Surge Strike on Copper at 99 breaks three ores in one swing, even Winded'); }
  { // the active gain in real ticks against the calculator: seize every surge and Catch Breath whenever allowed, vs leaving both
    const play = (active: boolean, L: number, id: string, hall = false, astro = false) => { const s = miner(L, { hall, relics: astro ? ['brass_astrolabe'] : undefined }); startAction(s, id); const x0 = s.skills.quarrying.xp; let got = 0;
      for (let t = 0; t < 300000; t++) { tick(s); if (active) { if (s.surge && !s.surge.empowered) seizeSurge(s); if ((s.activity as any).resting && s.breathCd <= 0) catchBreath(s); } got += s.skills.quarrying.xp - x0; s.skills.quarrying.xp = x0; } return got; };
    for (const [L, id, hall, astro] of [[60, 'mine_cobalt_ore', false, false], [99, 'mine_aetherite_ore', false, false], [99, 'mine_aetherite_ore', true, false], [99, 'mine_aetherite_ore', true, true]] as const) {
      const r = calcRock(id), g = play(true, L, id, hall, astro) / play(false, L, id, hall, astro), o = { ...QC.NONE, ...(hall ? QC.hallMods() : {}) } as any;
      if (L >= 99) o.surgeFreqPct += 50;   // the cape is worn at 99
      if (astro) o.surgeFreqPct += 100;    // the Brass Astrolabe: surges twice as often
      const c = QC.rate(L, r, QC.pickAt(L), o, true).xp / QC.rate(L, r, QC.pickAt(L), o).xp;
      check(Math.abs(g / c - 1) < 0.02, `${r.name} at ${L}${hall ? ', full Hall' : ''}${astro ? ', Brass Astrolabe' : ''}${L >= 99 ? ', cape' : ''}: active play gives ×${g.toFixed(3)} in real ticks, the calculator ×${c.toFixed(3)} (${((g / c - 1) * 100).toFixed(1)}%)`);
    } }
  // 8. deposits: geodes, runestones, shafts
  { const n = 200000, s = newPlayer(1); s.rng = 3; addItem(s, 'geode', n); addItem(s, 'crystal_geode', n); const before = { ...s.vault };
    for (let i = 0; i < n; i++) { openItem(s, 'geode'); openItem(s, 'crystal_geode'); }
    for (const [id, table] of Object.entries(GEODES)) check(Math.abs(table.reduce((t, [, w]) => t + w, 0) - 1) < 1e-12, `${ITEMS[id].name}: the weights sum to 1`);
    const got = (g: string) => (s.vault[g] ?? 0) - (before[g] ?? 0), total = ['topaz', 'moonstone', 'ruby', 'starlight_opal'].reduce((t, g) => t + got(g), 0);
    check(total === 2 * n && count(s, 'geode') === 0, 'every geode opens to exactly one gem');
    const ev = (id: string) => GEODES[id].reduce((t, [g, w]) => t + w * ITEMS[g].value, 0), gv = ['topaz', 'moonstone', 'ruby', 'starlight_opal'].reduce((t, g) => t + got(g) * ITEMS[g].value, 0) / n;
    check(Math.abs(gv / (ev('geode') + ev('crystal_geode')) - 1) < 0.01 && Math.abs(ev('geode') - 478.8) < 0.01 && Math.abs(ev('crystal_geode') - 767.7) < 0.01, `geode values: ${ev('geode').toFixed(1)} and ${ev('crystal_geode').toFixed(1)} GC expected; opened ${gv.toFixed(0)} GC a pair`);
    check(ITEMS.geode.noSell && ITEMS.crystal_geode.noSell && ITEMS.geode.category === 'misc' && ITEMS.geode.tab === 'materials' && ITEMS.geode.openOne === true, 'geodes are containers in Materials, never sold (they are multiplied by bonuses)');
    const gs = geodeWeights(GEODES.geode, 20); check(Math.abs(gs.reduce((t, [, w]) => t + w, 0) - 1) < 1e-12 && gs[3][1] > GEODES.geode[3][1] * 1.19 && gs[0][1] < GEODES.geode[0][1], 'Gem Seeker 5 raises the rarer gems by 20% and takes it from Topaz');
    const sh = miner(80); startAction(sh, 'mine_coal_shaft'); const c0 = count(sh, 'coal'), r0 = count(sh, 'runic_ore'); sh.stamina = 37;
    for (let i = 0; i < 60000; i++) tick(sh); const ores = (sh.activity as any).done;
    check(count(sh, 'coal') - c0 >= 3 * ores && Math.abs((count(sh, 'runic_ore') - r0) / ores - 0.25) < 0.03 && sh.stamina === 100 && !(sh.activity as any).resting, `Coal Shaft: 3 Coal a break (+ extra ore), Runic Ore on ${((count(sh, 'runic_ore') - r0) / ores * 100).toFixed(1)}% of breaks, no stamina used`);
    const rs = miner(60), rh = miner(60, { hall: true }); check(Math.abs(ratesFor(rh, ACTIONS.mine_deep_runestone).itemsHr / ratesFor(rs, ACTIONS.mine_deep_runestone).itemsHr / (mineHit(rh, ACTIONS.mine_deep_runestone, collectMods(rh)) * mineEff(ACTIONS.mine_deep_runestone, collectMods(rh)) / (mineHit(rs, ACTIONS.mine_deep_runestone, collectMods(rs)) * mineEff(ACTIONS.mine_deep_runestone, collectMods(rs)))) - 1.25 * 1.03) < 0.002,
      'Runestone Affinity 5: +25% Blank Runestones per break (on top of Ore Fortune 3)'); }
  // 9. the Hall: 12 upgrades, 245 tokens, every rank measurable
  { check(STONEWRIGHTS_HALL.upgrades.length === 12 && shopTotal(STONEWRIGHTS_HALL) === 245 && STONEWRIGHTS_HALL.upgrades.reduce((t, u) => t + u.max, 0) === 46 && STONEWRIGHTS_HALL.upgrades.every(u => u.max >= 3 && u.max <= 5),
      "the Stonewright's Hall: 12 upgrades, 46 ranks, 245 tokens");
    const per: Record<string, [string, number]> = { stonebreaker: ['mineDmgPct', 0.5], deep_penetration: ['minePen', 1], iron_endurance: ['staminaCostPct', 1.5], second_wind: ['staminaRegenPct', 1.5], critical_insight: ['mineCritPts', 0.5], shattering_force: ['mineCritDmgPct', 1],
      ore_fortune: ['extraOrePct', 1], mineral_wisdom: ['quarryingXpPct', 0.2], vein_awareness: ['veinMult', 0.06], surge_mastery: ['surgeStrikeMult', 0.5], runestone_affinity: ['runestoneYieldPct', 5], gem_seeker: ['gemFindPct', 4] };
    check(STONEWRIGHTS_HALL.upgrades.every(u => per[u.id] && per[u.id][0] === u.effect.key && Math.abs(per[u.id][1] - u.effect.per) < 1e-12), 'every upgrade has the approved key and value per rank (as the calculator\'s HALL)');
    check(QC.HALL.every(h => { const u = STONEWRIGHTS_HALL.upgrades.find(x => x.id === h.id)!; return u && u.max === h.max && Math.abs(u.effect.per * (u.effect.key === 'veinMult' ? 100 : 1) - h.per) < 1e-12; }), 'the game\'s Hall and the calculator\'s are the same twelve rows');
    // every rank changes a number the player can see
    const measure = (id: string, rank: number) => { const s = miner(90); s.shop[id] = rank; const m = collectMods(s), a = ACTIONS.mine_sunforged_ore, r = ratesFor(s, a);
      return [mineHit(s, a, m), mineHit(s, ACTIONS.mine_aetherite_ore, m), mineEff(a, m), r.xpHr, r.itemsHr, r.gcHr, ratesFor(s, ACTIONS.mine_deep_runestone).itemsHr, m.veinMult, m.surgeStrikeMult, geodeWeights(GEODES.crystal_geode, m.gemFindPct)[3][1]].join(); };
    const dead = STONEWRIGHTS_HALL.upgrades.flatMap(u => Array.from({ length: u.max }, (_, i) => measure(u.id, i + 1) === measure(u.id, i) ? `${u.id} ${i + 1}` : '')).filter(Boolean);
    check(dead.length === 0, `every one of the 46 ranks changes a preview number or the surge numbers${dead.length ? ' — not: ' + dead.join(', ') : ''}`); }
  // 10. pickaxes and tempering: crafted only, sold freely, tempered from Cobalt
  { const picks = ITEM_LIST.filter(i => i.tool?.slot === 'pickaxe');
    check(picks.every(i => !canBuy(i)) && picks.length === 17, `no pickaxe can be bought (${picks.length}: 11 metals, 6 tempered)`);
    const p = newPlayer(1); addItem(p, 'iron_pickaxe', 1); check(sell(p, 'iron_pickaxe', 1) > 0, 'an old pickaxe can still be sold');
    check(METALS.every(m => { const r = ACTION_LIST.find(a => a.outputs?.[0]?.item === m.id + '_pickaxe')!; return r.skill === 'forging' && r.inputs!.some(i => i.item === m.id + '_bar' && i.qty === 2); }), 'every pickaxe is forged from two bars of its metal');
    const tm = ['cobalt', 'runesteel', 'drakeforged', 'aetherium', 'sunforged', 'aetherite'], lv = [59, 69, 77, 83, 93, 99], hw = [10, 20, 30, 40, 50, 60];
    check(tm.every((m, i) => { const t = ITEMS[m + '_pickaxe_tempered'], r = ACTION_LIST.find(a => a.outputs?.[0]?.item === t?.id); return t && r && r.level === lv[i] && t.tool!.temperDmgPct === 3 && t.tool!.mineDmg === ITEMS[m + '_pickaxe'].tool!.mineDmg && r.inputs!.some(x => x.item === 'heartwood' && x.qty === hw[i]) && r.inputs!.some(x => x.item === m + '_bar' && x.qty === 2) && r.inputs!.some(x => x.item === m + '_pickaxe'); }),
      'six tempered pickaxes: Forging 59/69/77/83/93/99, 10–60 Heartwood, two bars and the pickaxe, +3% mining damage');
    const a = miner(90), b = miner(90, { tempered: true }); check(Math.abs(mineParts(b, ACTIONS.mine_sunforged_ore, collectMods(b)).dmgPct - mineParts(a, ACTIONS.mine_sunforged_ore, collectMods(a)).dmgPct - 3) < 1e-9 && mineHit(b, ACTIONS.mine_sunforged_ore, collectMods(b)) > mineHit(a, ACTIONS.mine_sunforged_ore, collectMods(a)), 'tempering adds 3 points of mining damage (after resilience)');
    check(['copper_ore', 'iron_ore', 'coal', 'mithryl_ore', 'adamantite_ore', 'cobalt_ore', 'runic_ore', 'aether_ore', 'sunforged_ore', 'aetherite_ore'].every(id => canBuy(ITEMS[id])) && METALS.every(m => canBuy(ITEMS[m.id + '_bar'])),
      'the Exchange still sells every ore and every bar (the future restriction is not active)'); }
  // 11. the skillcape: once on reaching 99, once for an old save already at 99, never twice
  { const s = newPlayer(1); s.skills.quarrying.xp = XP_TABLE[98]; addXp(s, 'quarrying', XP_TABLE[99] - XP_TABLE[98] + 10, 1); addXp(s, 'quarrying', 1e6, 1);
    check(count(s, 'quarrying_cape') === 1 && collectMods(s).veinMult === 0.5 && collectMods(s).extraOrePct === 5, 'reaching 99 gives the Skillcape of Quarrying once: +50% Vein Surge frequency, +5% extra ore');
    const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); old.skills.quarrying.xp = XP_TABLE[99];
    const a = deserialize(JSON.stringify(old)); check(count(a, 'quarrying_cape') === 1, 'an old save already at Quarrying 99 receives the cape on load');
    const b = deserialize(serialize(a)); check(count(b, 'quarrying_cape') === 1, 'and never again on later loads');
    removeItem(a, 'quarrying_cape', 1); const c = deserialize(serialize(a)); check(count(c, 'quarrying_cape') === 0, 'a sold cape is not handed back');
    const young = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); check(count(deserialize(JSON.stringify(young)), 'quarrying_cape') === 0, 'below 99 there is no cape'); }
  // 12. saves: an old mining save converts; mid-rock state reloads byte for byte; offline equals live
  { const old = JSON.parse(fs.readFileSync(new URL('./fixtures/save_boss.json', import.meta.url), 'utf8')); old.skills.quarrying.xp = XP_TABLE[70]; old.toolbelt.pickaxe = 'runesteel_pickaxe'; old.activity = { kind: 'skill', actionId: 'mine_runic_ore', progress: 3.5, resting: false, done: 12 };
    const s = deserialize(JSON.stringify(old)), a = s.activity as any;
    check(a.actionId === 'mine_runic_ore' && a.progress === 0 && Math.abs(a.dmg - 0.5 * ACTIONS.mine_runic_ore.mine!.dur) < 1e-9 && a.done === 12 && s.breathCd === 0, 'an old save mid-ore keeps its share of the ore (3.5 of 7 old ticks → half the durability)');
    s.aetherCache = true; backfillLog(s); const j = serialize(s); check(serialize(deserialize(j)) === j, 'it reloads byte for byte');
    for (let i = 0; i < 777; i++) tick(s); const k = serialize(s); check(serialize(deserialize(k)) === k && typeof (deserialize(k).activity as any).dmg === 'number', 'mid-rock, Winded or fresh, with a cooldown running: reload is byte for byte');
    const live = miner(80), away = miner(80); for (const x of [live, away]) { x.runic.rng = 5150; startAction(x, 'mine_aether_ore'); }
    for (let i = 0; i < 72000; i++) tick(live); simulateOffline(away, 12 * 3600 * 1000); live.surge = away.surge = null;
    const pick = (x: PlayerState) => JSON.stringify([x.skills.quarrying, x.vault, x.activity, x.stamina, x.breathCd, x.runic, x.rng, x.log]);
    check(pick(live) === pick(away), `12 h of live mining and 12 h away end in the same state (${(live.activity as any).done} ores, ${live.runic.earned} tokens)`);
    const w = miner(60); startAction(w, 'mine_cobalt_ore'); w.runic.ticks = 0; for (let i = 0; i < 6000; i++) tick(w); check(w.runic.ticks === 6000 % tokenRollTicks(), 'every mining tick, Winded included, counts toward Runic Tokens');
    const b = miner(60); startAction(b, 'mine_cobalt_ore'); for (let i = 0; i < 7; i++) tick(b); const before = (b.activity as any).dmg; const r = deserialize(serialize(b)); check((r.activity as any).dmg === before && (r.activity as any).progress === (b.activity as any).progress, 'partial damage on the rock and the swing timer persist through a save'); }
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall checks passed');
if (failures) process.exit(1);
