// Long-horizon pacing harness: hours to 99 for every skill, in every Training Mode. Run: bun tools/pacing.ts
import { ABILITY_LIST } from '../src/data/abilities';
import { ACTION_LIST, ACTIONS, FAMILIAR_LIST, ITEM_LIST, ITEMS, RUNES, SIPHON_XP } from '../src/data/content';
import { CREATURES, MONSTERS } from '../src/data/monsters';
import { ARTISAN_SKILLS, FAMILY, familyKey, GATHERING_SKILLS, PACED_SKILLS } from '../src/data/pace';
import { SKILLS } from '../src/data/skills';
import { BUILDINGS } from '../src/data/sanctum';
import { abilityUnlocked, assignBounty, startCombat } from '../src/engine/combat';
import { ITEM_MAX_XP } from '../src/engine/aether';
import { addItem, collectMods, ctx, lvl, maxHp, newPlayer, xpFactor, XP_TABLE } from '../src/engine/core';
import { equip, tick } from '../src/engine/game';
import { chainRates, ratesFor, sinkCost } from '../src/engine/skilling';
import { SET_SLOTS, SUPERIOR_SETS } from '../src/data/skyport';
import { plotsAt, SEEDS } from '../src/data/ranch';
import type { ActionDefinition, CombatStyle, PlayerState, SkillId } from '../src/types';

ctx.silent = true;
const k = (n: number) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
const pad = (v: unknown, n: number) => String(v).padEnd(n);
const days = (h: number) => `${h.toFixed(0)}h (${(h / 24).toFixed(1)}d)`;
let failures = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failures++; console.log('  FAIL ' + msg); } };
const setLevels = (s: PlayerState, levels: Partial<Record<SkillId, number>>) => { for (const id in levels) s.skills[id as SkillId].xp = XP_TABLE[levels[id as SkillId]!]; };

// ---------------------------------------------------------------- profiles
type Profile = 'bare' | 'geared' | 'full';
let SANCTUM = 0;   // tier every workshop is built to in the runs below
let DRAUGHT: string | null = null;   // a skilling draught kept up for the runs below (null: none)
const build = (s: PlayerState) => { if (SANCTUM) for (const b of BUILDINGS) s.sanctum.tiers[b.id] = SANCTUM; return s; };
const BOSS = new Set(['mossjaw_tusk', 'molten_heart', 'veilsilk']);
const FEAST = 'feast_leviathan_sunfeast';
/** A character at `level` in one skill. bare: milestones only. geared: relics, the skill's familiar and a Honed + Furnace tool.
 *  full: geared plus a kept-up hearth and Feast. */
function bench(skill: SkillId, level: number, profile: Profile): PlayerState {
  const s = build(newPlayer(1));
  if (profile !== 'bare') for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[99];
  s.skills[skill].xp = XP_TABLE[level];
  if (DRAUGHT) s.buffs.push({ id: DRAUGHT, ticks: 1e9 });
  for (const slot of ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon', 'pouch'] as const)
    s.toolbelt[slot] = ITEM_LIST.filter(i => i.tool?.slot === slot && i.tool.level <= level && !i.tool.chancePct && !i.tool.temperDmgPct).sort((a, b) => b.tier - a.tier || b.tool!.level - a.tool!.level)[0]?.id ?? null;   // best untempered tool: on a tier tie the later metal (it has more power)
  if (profile !== 'bare' && level >= 40) {
    s.relics.unlocked = ['lectors_tome', 'prospector_lodestone', 'tally_stones'];
    s.relics.slotted = [...s.relics.unlocked];
    const fam = FAMILIAR_LIST.filter(f => f.kind === 'skilling' && Object.keys(f.mods ?? {}).some(m => m.toLowerCase().startsWith(skill.toLowerCase().slice(0, 5)))).pop();
    if (fam) s.familiar = { id: fam.id, ticks: 1e9 };
    s.charge = 50000;
    for (const slot in s.toolbelt) { const id = s.toolbelt[slot as 'hatchet']; if (id && ITEMS[id].tier >= 5) s.augments[id] = { xp: 0, gizmos: [{ perk: 'honed', rank: 4 }, { perk: 'furnace', rank: 4 }] }; }
  }
  if (profile === 'full' && level >= 40) { s.warmth = { ticks: 1e9, pct: 6 }; s.buffs.push({ id: FEAST, ticks: 1e9 }); }
  return s;
}
const furnaceXp = (s: PlayerState, a: ActionDefinition) => { // Furnace doubles XP on 1.5% of actions per rank; ratesFor leaves procs out
  const id = a.toolSlot ? s.toolbelt[a.toolSlot] : a.mode === 'imbue' ? s.toolbelt.pouch : null;
  const g = id ? s.augments[id]?.gizmos.find(z => z?.perk === 'furnace') : null;
  return g && ['gather', 'excavate', 'imbue'].includes(a.mode) ? 1 + 0.015 * g.rank : 1;
};
/** Best XP/hr at this level, and the method that gives it. Relic Lore is its dig-and-restore loop. */
function best(skill: SkillId, level: number, profile: Profile) {
  const s = bench(skill, level, profile);
  let top = { xpHr: 0, a: null as ActionDefinition | null, r: null as ReturnType<typeof ratesFor> | null };
  for (const a of ACTION_LIST) {
    if (a.skill !== skill || a.level > level || a.mode === 'restore' || a.mode === 'disassemble' || a.inputs?.some(i => BOSS.has(i.item))) continue;
    let r = ratesFor(s, a);
    let xpHr = r.xpHr * furnaceXp(s, a);
    if (a.chain) { const ch = chainRates(s, a); xpHr = ch.xpHr; r = { ...r, perHour: ch.perHour, itemsHr: ch.perHour }; }   // a workflow recipe is rated over the whole workflow
    if (a.mode === 'excavate') {
      const restore = ACTION_LIST.filter(x => x.mode === 'restore' && x.inputs![0].item === a.drops!.find(d => d.item.startsWith('damaged_'))!.item)[0];
      const rr = ratesFor(s, restore);
      const relics = a.drops!.filter(d => d.item.startsWith('damaged_')).reduce((t, d) => t + d.chance, 0) * (1 + collectMods(s).relicFindPct / 100);
      const digHours = 1, restoreHours = r.perHour * relics / rr.perHour;       // per hour of digging
      xpHr = (xpHr * digHours + r.perHour * relics * (rr.xpHr / rr.perHour)) / (digHours + restoreHours);
    }
    if (xpHr > top.xpHr) top = { xpHr, a, r };
  }
  return top;
}
function hoursTo(skill: SkillId, profile: Profile, from = 1, to = 99) {
  let h = 0;
  for (let L = from; L < to; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / best(skill, L, profile).xpHr;
  return h;
}

// ---------------------------------------------------------------- 1. skilling: every skill, every mode
console.log('== Gathering and Artisan: hours 1→99 (bare = milestones only … geared = relics, familiar, gizmos … full = geared plus hearth and Feast) ==');
console.log(pad('skill', 14) + pad('1→20/40', 10) + pad('bare', 16) + pad('geared', 15) + pad('full', 15) + 'XP/hr @40 · @75 · @99 bare → full');
for (const skill of PACED_SKILLS) {
  const early = hoursTo(skill, 'bare', 1, 40), first = hoursTo(skill, 'bare', 1, 20);
  const bare = hoursTo(skill, 'bare'), geared = hoursTo(skill, 'geared'), full = hoursTo(skill, 'full');
  const r = (L: number, p: Profile) => k(best(skill, L, p).xpHr);
  console.log(pad(SKILLS[skill].name, 14) + pad(`${first.toFixed(1)}/${early.toFixed(1)}h`, 10) + pad(days(bare), 16) + pad(days(geared), 15) + pad(days(full), 15) + `${r(40, 'bare')} · ${r(75, 'bare')} · ${r(99, 'bare')} → ${r(99, 'full')}`);
  // One way to train: the same curve whether you watch or not. Level 20 inside the first sitting, level 40 inside the first day's play.
  check(first >= 0.5 && first <= 1.5 && early >= 3 && early <= 5.5, `${skill}: levels 1–20 take ${first.toFixed(1)}h and 1–40 ${early.toFixed(1)}h (want 0.5–1.5 and 3–5.5)`);
  check(geared >= 240 && bare <= 504 && full >= 240, `${skill}: 1→99 is ${bare.toFixed(0)}/${geared.toFixed(0)}/${full.toFixed(0)}h bare/geared/full (want 240–504, 10 to 21 days)`);
}
// ---------------------------------------------------------------- 1b. skilling draughts on top of every other buff
console.log('\n== Skilling draughts kept up from level 1, on top of everything else: hours 1→99 ==');
console.log(pad('skill', 14) + pad('draught', 28) + pad('geared', 18) + pad('full', 14) + 'tier-5 Sanctum, bare');
for (const skill of PACED_SKILLS) {
  for (const id of ['artisans_haste', ARTISAN_SKILLS.includes(skill) ? 'grandmaster_crafter' : skill === 'angling' ? 'leviathans_bounty' : 'prospectors_focus', 'apex_runestone']) {
    DRAUGHT = id;
    const std = hoursTo(skill, 'geared'), full = hoursTo(skill, 'full');
    SANCTUM = 5; const built = hoursTo(skill, 'bare'); SANCTUM = 0; DRAUGHT = null;
    console.log(pad(SKILLS[skill].name, 14) + pad(ITEMS[id].name, 28) + pad(days(std), 18) + pad(days(full), 14) + days(built));
    check(std >= 240 && full >= 240, `${skill} with ${id}: 1→99 is ${std.toFixed(0)}h geared, ${full.toFixed(0)}h with every buff (want at least 240: ten days)`);
    check(built >= 168, `${skill} with ${id}: tier-5 Sanctum 1→99 is ${built.toFixed(0)}h (want at least 168)`);
  }
}
for (const a of ACTION_LIST) check(a.skill === 'aethertech' || !!FAMILY[familyKey(a)] || a.mode === 'restore', `${a.id} has no pace family`);
{ // Farming with every open plot kept planted with the best seed the level allows (crops are a real-time loop on top of the herb beds).
  const crops = (L: number, growth: number) => { const sd = SEEDS.filter(x => x.level <= L).sort((a, b) => b.xp / b.minutes - a.xp / a.minutes)[0]; return plotsAt(L) * sd.xp / (sd.minutes / 60) * (1 + growth / 100); };
  const withCrops = (profile: Profile, growth: number) => { let h = 0; for (let L = 1; L < 99; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / (best('farming', L, profile).xpHr + crops(L, growth + (L >= 90 ? 10 : 0)) * xpFactor(bench('farming', L, profile), 'farming')); return h; };
  const beds = hoursTo('farming', 'bare'), both = withCrops('bare', 0);
  SANCTUM = 5; const built = withCrops('geared', 40); SANCTUM = 0;
  console.log(`Farming 1→99: herb beds alone ${days(beds)}; with every plot kept planted ${days(both)} (crops add ${((beds / both - 1) * 100).toFixed(0)}%); tier-5 Sanctum, geared, plots planted ${days(built)}`);
  check(both >= 240 && both <= 504 && built >= 168, `Farming with crops: ${both.toFixed(0)}h unbuilt, ${built.toFixed(0)}h fully built (want 240–504 and at least 168)`);
}

// ---------------------------------------------------------------- 2. what a 99 eats
console.log('\n== The top method (bare, level 99): GC/hr beside XP/hr, and materials a 1→99 consumes ==');
for (const skill of PACED_SKILLS) {
  const t = best(skill, 99, 'bare');
  const eaten: Record<string, number> = {};
  for (let L = 1; L < 99; L++) { const b = best(skill, L, 'bare'); const n = (XP_TABLE[L + 1] - XP_TABLE[L]) / b.xpHr * b.r!.perHour * (b.a!.mode === 'imbue' ? 6 : 1); for (const i of b.a!.inputs ?? []) eaten[i.item] = (eaten[i.item] ?? 0) + i.qty * n; }
  if (skill === 'soulbinding') { let charms = 0; for (let L = 85; L < 99; L++) { const b = best(skill, L, 'bare'); charms += (XP_TABLE[L + 1] - XP_TABLE[L]) / b.xpHr * b.r!.perHour * (1 - collectMods(bench(skill, L, 'bare')).charmSavePct / 100); }
    console.log(`  Soulbinding 85→99 on Phoenix pouches: ${k(charms)} Abyssal Soul Charms after Charmwise, ${k((eaten.spirit_shard ?? 0))} Spirit Shards over 1→99`); check(charms >= 44000 && charms <= 51000, `abyssal charms for 99: ${charms.toFixed(0)} (want 45–50k)`); }
  const top3 = Object.entries(eaten).sort((a, b) => b[1] * ITEMS[b[0]].value - a[1] * ITEMS[a[0]].value).slice(0, 3).map(([id, n]) => `${k(n)} ${ITEMS[id].name}`).join(', ');
  console.log(pad(SKILLS[skill].name, 14) + pad(t.a!.name, 28) + pad(k(t.xpHr) + ' xp/h', 14) + pad(k(t.r!.gcHr) + ' gc/h', 16) + (top3 || 'no inputs'));
}

// ---------------------------------------------------------------- 3. combat: real tick-by-tick runs from level 1 to 99
console.log('\n== Combat: one skill trained 1→99 on on-level creatures, simulated tick by tick ==');
function gear(s: PlayerState, style: CombatStyle) {
  const can = (id: string) => Object.entries(ITEMS[id].equip!.reqs).every(([sk, l]) => lvl(s, sk as SkillId) >= l!);
  const boss = new Set(['emberbrand', 'warden_bulwark', 'veilpiercer', 'loomstaff', 'tyrant_fang', 'hunters_sigil', ...SUPERIOR_SETS.flatMap(x => SET_SLOTS.map(sl => `superior_${x.id}_${sl}`))]);
  const pickBest = (f: (id: string) => boolean, score: (id: string) => number) => {
    const c = ITEM_LIST.filter(i => i.equip && !boss.has(i.id) && f(i.id) && can(i.id)).sort((a, b) => score(b.id) - score(a.id))[0];
    if (c && s.equipment[c.equip!.slot] !== c.id) { addItem(s, c.id, 1); const err = equip(s, c.id); if (err) throw new Error(err); }
  };
  const wScore = (id: string) => { const w = ITEMS[id].equip!.weapon!; return w.dice.n * (w.dice.d + 1) / 2 + w.bonus * 2; };
  pickBest(id => ITEMS[id].equip!.weapon?.style === style && (style !== 'melee' || !!ITEMS[id].equip!.weapon!.twoHanded), wScore);
  for (const slot of ['head', 'body', 'legs'] as const) pickBest(id => ITEMS[id].equip!.slot === slot && ITEMS[id].equip!.armorStyle === style, id => ITEMS[id].tier * 10 + (ITEMS[id].equip!.ac ?? 0));
  if (style === 'ranged') { const arrows = ITEM_LIST.filter(i => i.equip?.slot === 'ammo' && can(i.id)).sort((a, b) => b.tier - a.tier)[0]; if (s.equipment.ammo !== arrows.id) { addItem(s, arrows.id, 1e8); equip(s, arrows.id); } }
  s.combat.bar = ABILITY_LIST.filter(a => (a.style === style || a.style === 'any') && abilityUnlocked(s, a) && a.requires !== 'shield').sort((a, b) => b.level - a.level).slice(0, 6).map(a => a.id);
}
const FOOD = (L: number) => (L < 15 ? 'hearth_bread' : L < 35 ? 'smoked_trout' : L < 55 ? 'venison_pie' : L < 75 ? 'spiced_stew' : 'wyrmfeast_platter');
const PREY: Record<CombatStyle, CombatStyle> = { melee: 'ranged', ranged: 'magic', magic: 'melee' };
function combatRun(style: CombatStyle, focus: SkillId, buffed: boolean, potions: string[] = ['elder_sovereign']) {
  const s = build(newPlayer(1)); s.rng = 11; s.equipment.weapon = null;
  s.combat.useTeleport = false; s.combat.autoEatPct = 50;
  if (style === 'melee') s.combat.trainMelee = focus as any; else if (style === 'ranged') s.combat.trainRanged = focus as any; else s.combat.trainMagic = focus as any;
  if (style === 'magic') for (const r of RUNES) addItem(s, r.id + '_rune', 1e9);
  for (const f of ['hearth_bread', 'smoked_trout', 'venison_pie', 'spiced_stew', 'wyrmfeast_platter']) addItem(s, f, 1e8);
  if (buffed) {
    s.relics.unlocked = ['lectors_tome']; s.relics.slotted = ['lectors_tome', null, null];
    for (const id of [...potions, 'leviathan_sunfeast']) { addItem(s, id, 1e7); s.combat.autoPotions.push(id); }
  }
  const marks: Record<number, number> = {}; let deaths = 0, t = 0, mon = '', late = { xp: 0, t: 0 };
  const others: SkillId[] = ['vanguard', 'might', 'bulwark', 'marksmanship', 'arcana'];
  while (lvl(s, focus) < 99 && t < 6e6) {
    const L = lvl(s, focus);
    // The rest of the build keeps pace with the trained skill; Vitality only ever gets its natural third.
    for (const o of others) if (o !== focus && lvl(s, o) < L) s.skills[o].xp = XP_TABLE[L];
    if (focus === 'vitality') { /* trained directly */ } else if (lvl(s, 'vitality') < L - 6) s.skills.vitality.xp = XP_TABLE[Math.max(10, L - 6)];
    gear(s, style);
    // Target choice a player would make: the strongest creature within ten levels that this weapon has advantage on, else the strongest one.
    const near = CREATURES.filter(m => m.level <= Math.max(1, L) && m.level >= L - 10 && m.bountyLevel <= 1), weak = near.filter(m => m.style === PREY[style]);
    const target = (weak.pop() ?? near.pop() ?? CREATURES.filter(m => m.level <= Math.max(1, L)).pop()!).id;
    if (target !== mon || !s.activity) { mon = target; startCombat(s, mon); }
    const xp0 = s.skills[focus].xp;
    for (let i = 0; i < 1500 && lvl(s, focus) < 99; i++, t++) { tick(s); if (!s.activity) { deaths++; s.hp = maxHp(s); startCombat(s, mon); } }
    if (L >= 85) { late.xp += s.skills[focus].xp - xp0; late.t += 1500; }
    for (const m of [40, 75]) if (!marks[m] && lvl(s, focus) >= m) marks[m] = t;
  }
  const h = (x: number) => x / 6000;
  console.log(`${pad(SKILLS[focus].name + ' (' + style + (buffed ? `, ${potions.map(p => ITEMS[p].name.split(' ')[0]).join('+')} + Feast + relic` : ', no buffs') + ')', 46)} 1→40 ${h(marks[40]).toFixed(1)}h · 40→75 ${h(marks[75] - marks[40]).toFixed(0)}h · 1→99 ${days(h(t))} · ${k(late.xp / h(late.t))} XP/hr at 85–99 · Vitality ends ${lvl(s, 'vitality')} · deaths ${deaths}`);
  if (SANCTUM) check(h(t) >= 150 && h(t) <= 300, `${focus} ${style} with a tier-5 Sanctum: ${h(t).toFixed(0)}h (want 168–288)`);
  else { check(h(t) >= 240 && h(t) <= 504, `${focus} ${style}: 1→99 in ${h(t).toFixed(0)}h (want 240–504)`);
  check(h(marks[40]) >= 2.4 && h(marks[40]) <= 6.5, `${focus} ${style}: 1→40 in ${h(marks[40]).toFixed(1)}h (want 2.4–6.5: fully buffed to bare, with no Fresh Start)`); }
  return s;
}
combatRun('melee', 'vanguard', false);
combatRun('melee', 'vanguard', true);
combatRun('ranged', 'marksmanship', false);
combatRun('magic', 'arcana', false);
combatRun('ranged', 'vitality', true);
// The strongest draughts of the matrix are the ceiling: Elder Sovereign above, and the Apex Runestone Elixir with Executioner's Fury irrelevant beside it.
combatRun('ranged', 'marksmanship', true);
combatRun('ranged', 'marksmanship', true, ['apex_runestone']);
combatRun('magic', 'arcana', true, ['apex_runestone']);

// Bounty Hunting on standing contracts, by a maxed fighter.
for (const draught of [false, true]) {
  const s = newPlayer(1); s.rng = 5; s.gc = 1e9; s.equipment.weapon = null;
  setLevels(s, { vanguard: 99, might: 99, bulwark: 99, marksmanship: 99, arcana: 99, vitality: 99 });
  gear(s, 'ranged'); s.hp = maxHp(s); s.combat.useTeleport = false; s.combat.bountyAuto = true;
  addItem(s, 'wyrmfeast_platter', 1e8);
  assignBounty(s); startCombat(s, s.bountyTask!.monsterId);
  let t = 0, m40 = 0, deaths = 0;
  for (; lvl(s, 'bounty') < 99 && t < 6e6; t++) { tick(s);
    if (draught && !s.buffs.some(b => b.id === 'bounty_hunters_draught')) s.buffs.push({ id: 'bounty_hunters_draught', ticks: 1e9 });
    if (!m40 && lvl(s, 'bounty') >= 40) m40 = t; if (!s.activity) { deaths++; s.hp = maxHp(s); if (!s.bountyTask) assignBounty(s); startCombat(s, s.bountyTask!.monsterId); } }
  console.log(`${pad(`Bounty Hunting (standing contracts${draught ? " + Bounty Hunter's Draught" : ''}, maxed ranger)`, 46)} 1→40 ${(m40 / 6000).toFixed(1)}h · 1→99 ${days(t / 6000)} · ${s.stats.tasksDone} contracts · ${k(s.bountyMarks)} Marks · deaths ${deaths}`);
  check(t / 6000 >= 240 && t / 6000 <= 504, `bounty: 1→99 in ${(t / 6000).toFixed(0)}h`);
}

// ---------------------------------------------------------------- 4. Aethertech
console.log('\n== Aethertech: siphoning three augmented pieces in active play ==');
for (const tier of [5, 6, 7, 8]) {
  const rate = (L: number, full: boolean) => { const s = newPlayer(1); s.skills.aethertech.xp = XP_TABLE[L]; if (full) { s.relics.unlocked = ['lectors_tome']; s.relics.slotted = ['lectors_tome', null, null]; s.buffs.push({ id: FEAST, ticks: 1e9 }); }
    return 3 * SIPHON_XP[tier] / (ITEM_MAX_XP / (1 + collectMods(s).itemXpPct / 100) / 6000) * xpFactor(s, 'aethertech'); };
  let h = 0; for (let L = 1; L < 99; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / rate(L, false);
  console.log(`tier ${tier} gear: ${k(rate(60, false))} XP/hr at 60 · ${k(rate(99, false))} at 99 · ${k(rate(99, true))} with relic + Feast · 1→99 on siphons alone ${days(h)}`);
  if (tier === 8) { check(rate(99, false) >= 35000 && rate(99, true) <= 48500, `tier 8 siphon rate ${rate(99, false).toFixed(0)}–${rate(99, true).toFixed(0)} (want 35–48k)`); check(h >= 240 && h <= 504, `aethertech 1→99 ${h.toFixed(0)}h`); }
}
// ---------------------------------------------------------------- 5. the same climbs with every workshop at tier 5
SANCTUM = 5;
console.log('\n== Tier-5 Runic Sanctum: 1→99 against the unbuilt figure (milestones only, no other buffs) ==');
{
  const row: string[] = [];
  for (const skill of PACED_SKILLS) {
    const built = hoursTo(skill, 'bare'), geared = hoursTo(skill, 'geared'); SANCTUM = 0; const plain = hoursTo(skill, 'bare'); SANCTUM = 5;
    row.push(`${SKILLS[skill].name} ${(plain / 24).toFixed(1)}d → ${(built / 24).toFixed(1)}d (geared ${(geared / 24).toFixed(1)}d)`);
    check(built >= 168 && built <= 288, `${skill}: tier-5 Sanctum 1→99 is ${built.toFixed(0)}h (want 168–288)`);
    check(plain >= 360 && plain <= 504, `${skill}: unbuilt 1→99 is ${plain.toFixed(0)}h (want 360–504)`);
  }
  console.log(row.join(' · '));
  combatRun('melee', 'vanguard', false); combatRun('ranged', 'marksmanship', false); combatRun('magic', 'arcana', false);
  const s = build(newPlayer(1)); s.skills.aethertech.xp = XP_TABLE[60]; let h = 0;
  for (let L = 1; L < 99; L++) { s.skills.aethertech.xp = XP_TABLE[L]; h += (XP_TABLE[L + 1] - XP_TABLE[L]) / (3 * SIPHON_XP[8] / (ITEM_MAX_XP / (1 + collectMods(s).itemXpPct / 100) / 6000) * xpFactor(s, 'aethertech')); }
  console.log(`Aethertech on tier-8 siphons with the Reliquary: 1→99 ${days(h)} (unbuilt 315h)`);
  check(h >= 168 && h <= 288, `aethertech with Sanctum ${h.toFixed(0)}h`);
}
console.log(failures ? `\n${failures} pacing check(s) failed` : '\nall pacing checks passed');
if (failures) process.exit(1);
