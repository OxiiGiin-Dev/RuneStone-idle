import type { ItemDefinition,
  AbilityDefinition, BossSpecial, CombatActivity, CombatEntity, CombatStyle, DamageType, Dice, DiceBonus, DnDWeaponStats,
  ItemId, PlayerState, SaveId, SkillId, WardKind,
} from '../types';
import { ABILITIES } from '../data/abilities';
import { BUFFS, CHARGE_CAP, FAMILIARS, ITEMS, potionRivals } from '../data/content';
import { CREATURES, MONSTERS } from '../data/monsters';
import { MASTERY } from '../data/codex';
import { REALM, REALMS, SUPERIOR } from '../data/realms';
import { fx } from '../data/sanctum';
import { ranchRare, totemOn } from '../data/ranch';
import { CLUE_DROP, clueId, trailRare } from '../data/trails';
import { scrimOn } from '../data/skyport';
import { trailProgress } from './trails';
import {
  addBuff, addItem, addXp, collectMods, combatLevel, count, diceText, emit, hasBuff, log, lvl, maxHp, Mods, rand, randInt,
  removeItem, rollDie, toast, TURN_TICKS, xpMultiplier, combatXp, ctx,
} from './core';
import { combatPerk, pruneAugments } from './aether';

/* ============================================================================
 * D&D-style idle combat.
 *   attack roll : 1d20 + proficiency + stat modifier + weapon bonus  vs  AC
 *   natural 20  : critical hit, all damage dice doubled
 *   natural 1   : fumble, automatic miss
 *   triangle    : melee > ranged > magic > melee grants advantage / disadvantage
 *   turn        : every 4 ticks (2.4 s) — one Bonus Action, then one Action
 * ========================================================================== */

const UNARMED: DnDWeaponStats = { style: 'melee', dice: { n: 1, d: 4 }, bonus: 0, twoHanded: false, damageType: 'physical', verb: 'punches' };
const IMPROVISED: Dice = { n: 1, d: 4 };
export const FOCUS_MAX = 100;
const FOCUS_PER_BASIC = 10;

export const proficiency = (level: number) => 2 + Math.floor(level / 12);
export const modifier = (level: number) => Math.floor(level / 10);
/** D&D-style ability score shown on the character sheet (modifier = (score-10)/2). */
export const abilityScore = (level: number) => 10 + 2 * modifier(level);

const beats = (a: CombatStyle, b: CombatStyle) => (a === 'melee' && b === 'ranged') || (a === 'ranged' && b === 'magic') || (a === 'magic' && b === 'melee');
/** +1 advantage, -1 disadvantage, 0 neutral for an attacker's style against a defender's. */
export function triangle(attacker: CombatStyle, defender: CombatStyle | null): number {
  if (!defender) return 0;
  return beats(attacker, defender) ? 1 : beats(defender, attacker) ? -1 : 0;
}

// ------------------------------------------------------------ derived stats
export interface PlayerCombatStats {
  style: CombatStyle; weapon: DnDWeaponStats; weaponName: string;
  accSkill: SkillId; powSkill: SkillId; prof: number; mod: number;
  toHit: number; dmgBonus: number; dmgPct: number; specialResist: number; attacks: number; critOn: number;
  ac: number; maxHp: number; armorStyle: CombatStyle | null; armorTier: number; shieldTier: number;
  saves: Record<SaveId, number>; spellDc: number; resist: Record<DamageType, number>;
  ammoId: ItemId | null; ammoOk: boolean; extraDice: Dice[];
  advantage: number; enemyAdvantage: number; focusPerTurn: number; mods: Mods;
}

export function playerStats(s: PlayerState): PlayerCombatStats {
  const mods = collectMods(s);
  const eq = s.equipment;
  const wItem = eq.weapon ? ITEMS[eq.weapon] : null;
  const weapon = wItem?.equip?.weapon ?? UNARMED;
  const style = weapon.style;
  const accSkill: SkillId = style === 'melee' ? 'vanguard' : style === 'ranged' ? 'marksmanship' : 'arcana';
  const powSkill: SkillId = style === 'melee' ? 'might' : accSkill;
  const prof = proficiency(lvl(s, accSkill));
  const mod = modifier(lvl(s, powSkill));
  const styleKey = style === 'melee' ? 'Melee' : style === 'ranged' ? 'Ranged' : 'Magic';

  const ammoId = weapon.usesAmmo ? eq.ammo : null;
  const ammoOk = !weapon.usesAmmo || (!!ammoId && count(s, ammoId) > 0);
  const ammoDamage = weapon.usesAmmo && ammoOk ? ITEMS[ammoId!].equip?.ammoDamage ?? 0 : 0;

  let ac = 10 + modifier(lvl(s, 'bulwark')) + mods.ac;
  const styles: Record<string, number> = {};
  let armorTier = 99;
  for (const slot of ['head', 'body', 'legs'] as const) {
    const it = eq[slot] ? ITEMS[eq[slot]!] : null;
    if (!it) { armorTier = 0; continue; }
    ac += it.equip?.ac ?? 0;
    armorTier = Math.min(armorTier, it.tier);
    const st = it.equip?.armorStyle;
    if (st) styles[st] = (styles[st] ?? 0) + (slot === 'body' ? 1.5 : 1);
  }
  const shield = eq.offhand ? ITEMS[eq.offhand] : null;
  ac += shield?.equip?.ac ?? 0;
  const armorStyle = (Object.entries(styles).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) as CombatStyle | null;

  const bProf = proficiency(lvl(s, 'bulwark'));
  const cap = (v: number) => Math.min(0.75, v);
  return {
    style, weapon, weaponName: wItem?.name ?? 'Bare fists', accSkill, powSkill, prof, mod,
    toHit: prof + mod + weapon.bonus + mods.toHit + mods[`toHit${styleKey}` as 'toHitMelee'] + (s.familiar ? mods.familiarToHit : 0),
    // Two-handed melee weapons add half the Might modifier again.
    dmgBonus: mod + (style === 'melee' && weapon.twoHanded ? Math.floor(mod / 2) : 0) + weapon.bonus + ammoDamage + mods.damage + mods[`damage${styleKey}` as 'damageMelee'],
    dmgPct: mods.damagePct + mods[`damagePct${styleKey}` as 'damagePctMelee'], specialResist: Math.min(0.75, mods.specialResist),
    attacks: 1 + (lvl(s, powSkill) >= 30 ? 1 : 0) + (lvl(s, powSkill) >= 70 ? 1 : 0),
    critOn: 20 - mods.critRange,
    ac, maxHp: maxHp(s, mods), armorStyle, armorTier: armorTier === 99 ? 0 : armorTier, shieldTier: shield?.tier ?? 0,
    saves: {
      fortitude: bProf + modifier(lvl(s, 'vitality')) + mods.saveBonus + mods.saveFortitude,
      reflex: bProf + modifier(Math.max(lvl(s, 'marksmanship'), lvl(s, 'vanguard'))) + mods.saveBonus + mods.saveReflex,
      will: bProf + modifier(Math.max(lvl(s, 'arcana'), lvl(s, 'bounty'))) + mods.saveBonus + mods.saveWill,
    },
    spellDc: 8 + proficiency(lvl(s, 'arcana')) + modifier(lvl(s, 'arcana')) + (style === 'magic' ? Math.floor(weapon.bonus / 2) : 0) + mods.spellDc,
    resist: { physical: 0, fire: cap(mods.resistFire), poison: cap(mods.resistPoison), frost: cap(mods.resistFrost), veil: cap(mods.resistVeil), arcane: cap(mods.resistArcane), radiant: 0 },
    ammoId, ammoOk,
    extraDice: s.buffs.map(b => b.dice ?? BUFFS[b.id]?.extraDice).filter((x): x is Dice => !!x),
    advantage: mods.advantage, enemyAdvantage: mods.enemyAdvantage, focusPerTurn: mods.focusPerTurn, mods,
  };
}

export interface EnemyNow { style: CombatStyle; ac: number; toHit: number; damage: DiceBonus; damageType: DamageType; attacks: number; specials: BossSpecial[]; phaseName: string; }
/** A Superior Elite has three times the HP of its kind. */
export const enemyMaxHp = (mon: CombatEntity, a: Pick<CombatActivity, 'superior'>) => mon.maxHp * (a.superior ? SUPERIOR.hp : 1);
export function enemyNow(mon: CombatEntity, a: Pick<CombatActivity, 'phase' | 'enemyBuffs' | 'superior'>): EnemyNow {
  const shift = a.enemyBuffs.reduce((t, b) => t + (BUFFS[b.id]?.enemyAc ?? 0), 0) + (a.superior ? SUPERIOR.ac : 0);
  const slow = a.enemyBuffs.reduce((t, b) => t + (BUFFS[b.id]?.enemyAttacks ?? 0), 0);
  const ph = mon.boss?.phases[a.phase];
  return ph
    ? { style: ph.style, ac: ph.ac + shift, toHit: ph.toHit, damage: ph.damage, damageType: ph.damageType, attacks: Math.max(0, ph.attacks + slow), specials: ph.specials, phaseName: ph.name }
    : { style: mon.style, ac: mon.ac + shift, toHit: mon.toHit, damage: mon.damage, damageType: mon.damageType, attacks: Math.max(0, mon.attacks + slow), specials: [], phaseName: '' };
}

// ------------------------------------------------------------ dice + log
interface D20 { nat: number; a: number; b: number; mode: number; }
function d20(s: PlayerState, mode: number): D20 {
  const a = rollDie(s, 20);
  if (mode === 0) return { nat: a, a, b: 0, mode: 0 };
  const b = rollDie(s, 20);
  return { nat: mode > 0 ? Math.max(a, b) : Math.min(a, b), a, b, mode };
}
function rollN(s: PlayerState, n: number, sides: number) { let t = 0; for (let i = 0; i < n; i++) t += rollDie(s, sides); return t; }
/** Ruthless (Great Weapon Fighting): a die showing `upTo` or less is rerolled once. */
function rollReroll(s: PlayerState, n: number, sides: number, upTo: number) {
  let t = 0;
  for (let i = 0; i < n; i++) { let v = rollDie(s, sides); if (v <= upTo) v = rollDie(s, sides); t += v; }
  return t;
}
const sign = (n: number) => (n >= 0 ? '+' + n : '' + n);
const dieHtml = (r: D20) =>
  `<b class="d20${r.nat === 20 ? ' n20' : r.nat === 1 ? ' n1' : ''}">${r.nat}</b>` +
  (r.mode > 0 ? `<i class="adv" title="Advantage: rolled ${r.a} and ${r.b}, kept the higher">adv</i>` : r.mode < 0 ? `<i class="dis" title="Disadvantage: rolled ${r.a} and ${r.b}, kept the lower">dis</i>` : '');

// ------------------------------------------------------------ lifecycle
export function abilityUnlocked(s: PlayerState, ab: AbilityDefinition) { return lvl(s, ab.reqSkill) >= ab.level; }

export function startCombat(s: PlayerState, monsterId: string): string | null {
  const mon = MONSTERS[monsterId];
  if (!mon) return 'Unknown creature';
  if (lvl(s, 'bounty') < mon.bountyLevel) return `Needs Bounty Hunting ${mon.bountyLevel}`;
  if (s.hp <= 0) s.hp = 1;
  s.focus = 0;
  s.activity = { kind: 'combat', monsterId, enemyHp: mon.maxHp, turnTimer: 2, turn: 0, respawn: 0, phase: 0, cooldowns: {}, specialClock: {},
    telegraph: null, enemyBuffs: [], revivesUsed: 0, kills: 0 };
  log('sys', () => `You engage <b>${mon.name}</b>${mon.boss ? ', ' + mon.boss.title : ''}.`);
  if (mon.boss) log('phase', () => `Phase 1 · ${mon.boss!.phases[0].name}: ${mon.boss!.phases[0].text}`);
  return null;
}

export function endCombat(s: PlayerState) {
  s.activity = null;
  s.focus = 0;
  s.buffs = s.buffs.filter(b => BUFFS[b.id]?.kind === 'potion' || BUFFS[b.id]?.kind === 'feast');
}

function equippedValue(s: PlayerState) {
  let v = 0;
  for (const slot in s.equipment) { const id = s.equipment[slot as 'weapon']; if (id && slot !== 'ammo') v += ITEMS[id].value; }
  return v;
}

function die(s: PlayerState, mon: CombatEntity) {
  s.stats.deaths++;
  const fee = Math.floor(equippedValue(s) * 0.1);
  const paid = Math.min(s.gc, fee);
  s.gc -= paid;
  let lost = '';
  if (paid < fee) {
    // Could not cover the Gravewarden's fee: the most valuable worn item is forfeit.
    let worst: string | null = null;
    for (const slot in s.equipment) {
      const id = s.equipment[slot as 'weapon'];
      if (id && slot !== 'ammo' && (!worst || ITEMS[id].value > ITEMS[s.equipment[worst as 'weapon']!].value)) worst = slot;
    }
    if (worst) { lost = ITEMS[s.equipment[worst as 'weapon']!].name; s.equipment[worst as 'weapon'] = null; pruneAugments(s); }
  }
  log('death', () => `You fall to ${mon.name}. The Gravewarden takes ${paid.toLocaleString()} GC${lost ? ` and keeps your <b>${lost}</b>` : ''}.`);
  endCombat(s);
  s.hp = maxHp(s);
  emit({ type: 'death' });
}

function teleportOut(s: PlayerState) {
  removeItem(s, 'teleport_stone', 1);
  s.stats.teleports++;
  log('sys', () => 'Your Teleport Stone shatters and pulls you to safety.');
  endCombat(s);
  emit({ type: 'teleport', by: 'Teleport Stone' });
}

/** Spend an armed Ward Scroll of this kind, if one is held. Armed = on the auto-consume list. */
function useWard(s: PlayerState, kind: WardKind): string | null {
  for (const id of s.combat.autoPotions) {
    if (ITEMS[id]?.ward !== kind || count(s, id) <= 0) continue;
    const save = collectMods(s).scrollSavePct;
    if (!(save > 0 && rand(s) * 100 < save)) removeItem(s, id, 1);
    return ITEMS[id].name;
  }
  return null;
}

/** Returns true if the fight is over for the player (death, or a Feather Step escape). */
function hurtPlayer(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity, dmg: number): boolean {
  s.hp -= dmg;
  if (s.hp > 0) return false;
  if (a.revivesUsed < st.mods.secondLife) {
    a.revivesUsed++;
    s.hp = Math.floor(st.maxHp * 0.3);
    log('heal', () => 'A second dawn flares — you rise at 30% HP.');
    return false;
  }
  if (useWard(s, 'featherStep')) {
    s.hp = 1;
    s.stats.teleports++;
    log('sys', () => 'Your Scroll of Feather Step burns away and carries you out of the fight at 1 HP.');
    endCombat(s);
    emit({ type: 'teleport', by: 'Scroll of Feather Step' });
    return true;
  }
  die(s, mon);
  return true;
}

// ------------------------------------------------------------ consumables
/** Eat one item. Returns the HP restored, or null if nothing was eaten.
 *  A Feast (food with a buff) can be eaten at full health; plain rations cannot. */
/** What a ration or restorative heals: its flat amount plus its share of maximum HP. */
export const foodHeal = (f: NonNullable<ItemDefinition['food']>, max: number) => f.heal + Math.round(max * (f.healPct ?? 0) / 100);
export function eatFood(s: PlayerState, id: ItemId): number | null {
  const f = ITEMS[id]?.food;
  if (!f) return null;
  const mods = collectMods(s);
  if (!f.buff && s.hp >= maxHp(s, mods)) return null;
  if (count(s, id) <= 0) return null;
  // A beast of burden sometimes makes a ration go further (never a Feast).
  if (!(!f.buff && mods.foodSavePct > 0 && rand(s) * 100 < mods.foodSavePct)) removeItem(s, id, 1);
  if (f.buff) addBuff(s, f.buff.id, Math.round(f.buff.ticks * (1 + mods.feastDurationPct / 100)));
  const cap = f.buff ? maxHp(s) : maxHp(s, mods); // a Feast may have just raised the cap
  const before = s.hp;
  s.hp = Math.min(cap, s.hp + Math.round(foodHeal(f, cap) * (1 + mods.foodHealPct / 100)));
  return s.hp - before;
}
export function drinkPotion(s: PlayerState, id: ItemId): boolean {
  const p = ITEMS[id]?.potion;
  if (!p || !removeItem(s, id, 1)) return false;
  const mods = collectMods(s);
  if (p.restore?.hpPct) s.hp = Math.min(maxHp(s, mods), s.hp + Math.round(maxHp(s, mods) * p.restore.hpPct / 100));
  if (p.restore?.chargePct) s.charge = Math.min(CHARGE_CAP, s.charge + Math.round(CHARGE_CAP * p.restore.chargePct / 100));
  addBuff(s, p.buff, Math.round(p.ticks * (1 + mods.draughtDurationPct / 100)));
  return true;
}
/** Best fit: the biggest heal that is not wasted, else the smallest available. */
function pickFood(s: PlayerState, missing: number, max: number): ItemId | null {
  let fit: ItemId | null = null, small: ItemId | null = null;
  for (const id in s.vault) {
    const f = ITEMS[id]?.food;
    if (!f || f.buff) continue; // Feasts are never spent as plain healing
    const h = foodHeal(f, max);
    if (h <= missing && (!fit || h > foodHeal(ITEMS[fit].food!, max))) fit = id;
    if (!small || h < foodHeal(ITEMS[small].food!, max)) small = id;
  }
  return fit ?? small;
}
function autoEat(s: PlayerState, st: PlayerCombatStats) {
  const threshold = st.maxHp * s.combat.autoEatPct / 100;
  for (let i = 0; i < 3 && s.hp < threshold; i++) {
    const id = pickFood(s, st.maxHp - s.hp, st.maxHp);
    if (!id) break;
    const healed = eatFood(s, id);
    if (healed === null) break;
    log('heal', () => `Auto-eat: ${ITEMS[id].name} restores <b>${healed}</b> HP.`);
  }
}
/** Auto-consume list: draughts and Feasts are taken whenever their buff has lapsed. */
function autoPotion(s: PlayerState) {
  for (const id of s.combat.autoPotions) {
    const it = ITEMS[id];
    const buff = it?.potion?.buff ?? it?.food?.buff?.id;
    if (!buff || count(s, id) <= 0) continue;
    if (potionRivals(buff).some(b => hasBuff(s, b))) continue;
    if (it.potion) { drinkPotion(s, id); log('heal', () => `You drink a ${it.name}.`); }
    else { eatFood(s, id); log('heal', () => `You eat a ${it.name}: ${BUFFS[buff].desc}.`); }
    return;
  }
}

// ------------------------------------------------------------ player offence
function grantCombatXp(s: PlayerState, st: PlayerCombatStats, dealt: number, mon: CombatEntity, superior = false) {
  const xp = dealt * mon.xp / mon.maxHp * (superior ? SUPERIOR.reward / SUPERIOR.hp : 1);   // a Superior is worth 4× the XP over 3× the HP
  // The Apex Runestone Elixir's +5% XP is for gathering and artisan skills: it adds nothing to combat XP.
  const mult = xpMultiplier(s, st.mods) + combatXp(st.mods) - s.buffs.reduce((t, b) => t + (BUFFS[b.id]?.skillXpOnly ? BUFFS[b.id].mods.xpPct ?? 0 : 0), 0) / 100;
  const c = s.combat;
  const focus = st.style === 'melee' ? c.trainMelee : st.style === 'ranged' ? c.trainRanged : c.trainMagic;
  const own: SkillId = st.style === 'ranged' ? 'marksmanship' : 'arcana';
  let split: [SkillId, number][];
  if (focus === 'balanced') split = [['vanguard', 1 / 3], ['might', 1 / 3], ['bulwark', 1 / 3]];
  else if (focus === 'split') split = [[own, 0.5], ['bulwark', 0.5]];
  else split = [[focus, 1]];              // one skill takes it all, Vitality included
  for (const [skill, f] of split) addXp(s, skill, xp * f, mult);
  if (focus !== 'vitality') addXp(s, 'vitality', xp / 3, mult);   // the usual bonus third
}

function dealDamage(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity, dmg: number) {
  const dealt = Math.min(dmg, a.enemyHp);
  a.enemyHp -= dealt;
  grantCombatXp(s, st, dealt, mon, a.superior);
  const phases = mon.boss?.phases;
  while (phases && a.enemyHp > 0 && phases[a.phase + 1] && a.enemyHp <= mon.maxHp * phases[a.phase + 1].atHpPct / 100) {
    a.phase++;
    if (!ctx.silent) emit({ type: 'fx', kind: 'phase' });
    a.specialClock = {};
    a.telegraph = null;
    const ph = phases[a.phase];
    log('phase', () => `Phase ${a.phase + 1} · ${ph.name}: ${ph.text}`);
  }
}

interface AttackOpts { label: string; toHit?: number; extraWeaponDice?: number; extraDice?: Dice; advantage?: boolean; critOn?: number; spell?: Dice; damageType?: DamageType;
  /** Familiar attacks: who is attacking, and a flat damage bonus that replaces the player's own. */
  who?: string; flat?: number; }
function playerAttack(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity, o: AttackOpts) {
  if (a.enemyHp <= 0) return;
  const en = enemyNow(mon, a);
  let improvised = false;
  if (st.weapon.usesAmmo && !o.spell && (!st.ammoId || !removeItem(s, st.ammoId, 1))) improvised = true;

  const mode = Math.sign(triangle(st.style, en.style) + st.advantage + (o.advantage ? 1 : 0) - (improvised ? 1 : 0));
  const r = d20(s, mode);
  const mastered = (s.stats.kills[mon.id] ?? 0) >= 100;       // Bestiary rank: Mastered
  const bonus = st.toHit + (o.toHit ?? 0) + (mastered ? MASTERY.toHit : 0);
  const total = r.nat + bonus;
  const crit = r.nat >= Math.min(st.critOn, o.critOn ?? 20);
  const hit = r.nat !== 1 && (crit || total >= en.ac);
  const head = `<span class="you">${o.who ?? 'You'}</span> <span class="ab">${o.label}</span> ${dieHtml(r)}${sign(bonus)} = <b>${total}</b> vs AC ${en.ac}`;
  if (!hit) {
    if (!ctx.silent) emit({ type: 'fx', kind: r.nat === 1 ? 'fumble' : 'miss' });
    log('miss', () => `${head} → ${r.nat === 1 ? '<span class="fumble">FUMBLE</span>' : 'miss'}${improvised ? ' (no arrows)' : ''}`);
    return;
  }
  const base = improvised ? IMPROVISED : o.spell ?? st.weapon.dice;
  const k = crit ? 2 : 1;
  const n = (base.n + (o.extraWeaponDice ?? 0)) * k;
  const weaponHit = !o.spell && o.flat === undefined;
  const ruthless = weaponHit ? combatPerk(s, 'ruthless') : 0;
  let dmg = ruthless ? rollReroll(s, n, base.d, Math.min(2, ruthless)) : rollN(s, n, base.d);
  let formula = `${n}d${base.d}${ruthless ? 'r' : ''}`;
  const extras = o.flat !== undefined ? [] : o.extraDice ? [o.extraDice, ...st.extraDice] : st.extraDice;
  for (const e of extras) { dmg += rollN(s, e.n * k, e.d); formula += `+${e.n * k}d${e.d}`; }
  if (st.dmgPct) dmg = Math.round(dmg * (1 + st.dmgPct / 100));   // combat draughts sharpen the damage dice; the flat bonus from strength, weapon and ammunition is added after
  const flat = o.flat ?? st.dmgBonus;
  dmg = Math.max(1, dmg + flat);
  if (flat) formula += sign(flat);
  if (mastered) dmg = Math.round(dmg * (1 + MASTERY.damagePct / 100));
  const scrim = scrimOn(s);
  if (scrim === 'cruelty' && st.style !== 'melee') dmg = Math.round(dmg * 1.06);                      // Scrimshaw of Cruelty
  if (scrim === 'vampyrism' && st.style === 'melee' && !o.who) s.hp = Math.min(st.maxHp, s.hp + Math.max(1, Math.round(dmg * 0.04)));   // Scrimshaw of Vampyrism
  if ((mon.boss || mon.family === 'dragon') && totemOn(s, 'drake')) dmg = Math.round(dmg * 1.05);   // Drake Totem
  if (!ctx.silent) emit({ type: 'fx', kind: crit ? 'crit' : 'hit', amount: dmg });
  dealDamage(s, a, st, mon, dmg);
  // Vampiric Edge: a natural 20 feeds you.
  const vamp = r.nat === 20 && o.flat === undefined ? combatPerk(s, 'vampiric_edge') : 0;
  const leech = vamp ? Math.min(st.maxHp - s.hp, Math.floor(dmg * 0.05 * vamp)) : 0;
  if (leech > 0) s.hp += leech;
  log(crit ? 'crit' : 'hit', () => `${head} → ${crit ? '<span class="critx">CRITICAL</span>' : 'hit'} · ${formula} = <b class="dmg">${dmg}</b>${improvised ? ' (no arrows)' : ''}${leech > 0 ? ` · Vampiric Edge +${leech} HP` : ''}`);
}

function basicAttack(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity) {
  const label = st.style === 'magic' ? 'Runic Dart' : st.style === 'ranged' ? 'Shot' : 'Strike';
  for (let i = 0; i < st.attacks; i++) playerAttack(s, a, st, mon, { label });
  s.focus = Math.min(FOCUS_MAX, s.focus + FOCUS_PER_BASIC);
}

export function abilityReady(s: PlayerState, a: CombatActivity | null, st: PlayerCombatStats, ab: AbilityDefinition): boolean {
  if (ab.style !== 'any' && ab.style !== st.style) return false;
  if (!abilityUnlocked(s, ab)) return false;
  if (ab.requires === 'shield' && !st.shieldTier) return false;
  if (a && (a.cooldowns[ab.id] ?? 0) > 0) return false;
  if (s.focus < ab.focusCost) return false;
  for (const r of ab.runes ?? []) if (count(s, r.item) < r.qty) return false;
  if (ab.useWhen?.hpBelowPct !== undefined && s.hp >= st.maxHp * ab.useWhen.hpBelowPct / 100) return false;
  if (ab.useWhen?.focusBelow !== undefined && s.focus >= ab.useWhen.focusBelow) return false;
  return true;
}

function useAbility(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity, ab: AbilityDefinition, who = 'You') {
  s.focus -= ab.focusCost;
  a.cooldowns[ab.id] = ab.cooldown;
  if (ab.runes && !(st.mods.runeSavePct > 0 && rand(s) * 100 < st.mods.runeSavePct)) for (const r of ab.runes) removeItem(s, r.item, r.qty);
  const L = lvl(s, ab.reqSkill);
  const you = `<span class="you">${who}</span>`;
  for (const e of ab.effects) {
    switch (e.kind) {
      case 'weaponAttack': {
        const n = e.attacks === 'all' ? st.attacks + (e.extraAttacks ?? 0) : e.attacks;
        const extraDice = e.extraDice ? { n: e.extraDice.n + (e.scalePer ? Math.floor(L / e.scalePer) : 0), d: e.extraDice.d } : undefined;
        for (let i = 0; i < n; i++) playerAttack(s, a, st, mon, { label: ab.name, toHit: e.toHit, extraWeaponDice: e.extraWeaponDice, extraDice, advantage: e.advantage, critOn: e.critOn });
        break;
      }
      case 'spellAttack': {
        const dice = { n: e.dice.n + (e.scalePer ? Math.floor(L / e.scalePer) : 0), d: e.dice.d };
        playerAttack(s, a, st, mon, { label: ab.name, spell: dice, advantage: e.advantage, damageType: e.damageType });
        break;
      }
      case 'autoHit': {
        if (a.enemyHp <= 0) break;
        const darts = e.missiles + (e.missilePer ? Math.floor(L / e.missilePer) : 0);
        const each = (e.dice.bonus ?? 0) + Math.floor(st.mod / 2);
        const dmg = rollN(s, darts * e.dice.n, e.dice.d) + darts * each;
        dealDamage(s, a, st, mon, dmg);
        log('hit', () => `${you} <span class="ab">${ab.name}</span> ${darts} darts, no roll needed · ${darts}×(${diceText(e.dice, each)}) = <b class="dmg">${dmg}</b>`);
        break;
      }
      case 'save': {
        if (a.enemyHp <= 0) break;
        const n = e.dice.n + (e.scalePer ? Math.floor(L / e.scalePer) * (e.scaleDice ?? 1) : 0);
        const r = d20(s, 0);
        const bonus = mon.saves[e.save];
        let saved = r.nat !== 1 && (r.nat === 20 || r.nat + bonus >= st.spellDc);
        if (!saved && (a.legendaryUsed ?? 0) < (mon.boss?.legendary ?? 0)) {     // Legendary Resistance
          saved = true; a.legendaryUsed = (a.legendaryUsed ?? 0) + 1;
          log('phase', () => `${mon.name} shrugs it off: Legendary Resistance (${mon.boss!.legendary! - a.legendaryUsed!} left).`);
        }
        let dmg = rollN(s, n, e.dice.d);
        if (saved) dmg = e.halfOnSave ? Math.floor(dmg / 2) : 0;
        if (dmg > 0) dealDamage(s, a, st, mon, dmg);
        log(saved ? 'miss' : 'hit', () => `${you} <span class="ab">${ab.name}</span> ${mon.name} ${e.save} save ${dieHtml(r)}${sign(bonus)} = <b>${r.nat + bonus}</b> vs DC ${st.spellDc} → ${saved ? 'saved, half' : 'failed'} · ${n}d${e.dice.d} = <b class="dmg">${dmg}</b>`);
        break;
      }
      case 'heal': {
        const before = s.hp;
        s.hp = Math.min(st.maxHp, s.hp + Math.floor(st.maxHp * e.pctMaxHp / 100) + rollN(s, e.dice.n, e.dice.d));
        log('heal', () => `${you} <span class="ab">${ab.name}</span> restores <b>${s.hp - before}</b> HP.`);
        break;
      }
      case 'buff': {
        if (e.target === 'enemy') {
          a.enemyBuffs = a.enemyBuffs.filter(b => b.id !== e.buff);
          a.enemyBuffs.push({ id: e.buff, ticks: e.turns });
        } else {
          const base = BUFFS[e.buff].extraDice;
          const dice = base && e.diceScalePer ? { n: base.n + Math.floor(L / e.diceScalePer), d: base.d } : undefined;
          addBuff(s, e.buff, e.turns * TURN_TICKS, dice);
        }
        if (e.buff !== 'reckless') log('buff', () => `${you} <span class="ab">${ab.name}</span> · ${BUFFS[e.buff].desc} (${e.turns} turns)`);
        break;
      }
      case 'extraAction':
        log('buff', () => `${you} <span class="ab">${ab.name}</span> · a second action!`);
        basicAttack(s, a, st, mon);
        break;
      case 'focus':
        s.focus = Math.min(FOCUS_MAX, s.focus + e.amount);
        log('buff', () => `${you} <span class="ab">${ab.name}</span> · +${e.amount} Focus`);
        break;
    }
  }
}

/** Familiar special move: spends one armed Familiar Scroll about every `every` turns. */
function familiarScroll(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, mon: CombatEntity, fam: (typeof FAMILIARS)[string]) {
  const sc = fam.scroll!;
  if ((a.cooldowns.familiar_scroll ?? 0) > 0 || !s.combat.autoPotions.includes(sc.item) || count(s, sc.item) <= 0) return;
  if (sc.hpBelowPct !== undefined && s.hp >= st.maxHp * sc.hpBelowPct / 100) return;
  removeItem(s, sc.item, 1);
  useAbility(s, a, st, mon, { id: 'familiar_scroll', name: sc.name, style: 'any', slot: 'bonus', reqSkill: 'soulbinding', level: 1, cooldown: sc.every, focusCost: 0, effects: sc.effects, desc: '', icon: 'scroll' }, fam.name);
}

/** Revolution: first ready ability of the given slot type, in bar order. */
function pick(s: PlayerState, a: CombatActivity, st: PlayerCombatStats, slot: 'action' | 'bonus'): AbilityDefinition | null {
  for (const id of s.combat.bar) {
    const ab = ABILITIES[id];
    if (ab && ab.slot === slot && abilityReady(s, a, st, ab)) return ab;
  }
  return null;
}

function playerTurn(s: PlayerState, a: CombatActivity, mon: CombatEntity) {
  for (const id in a.cooldowns) if (a.cooldowns[id] > 0) a.cooldowns[id]--;
  a.enemyBuffs = a.enemyBuffs.filter(b => --b.ticks > 0);
  autoPotion(s);
  let st = playerStats(s);
  s.focus = Math.min(FOCUS_MAX, s.focus + st.focusPerTurn);
  if (st.mods.regenPct > 0 && s.hp < st.maxHp) s.hp = Math.min(st.maxHp, s.hp + Math.ceil(st.maxHp * st.mods.regenPct / 100));

  const fam = s.familiar ? FAMILIARS[s.familiar.id] : null;
  if (fam?.scroll) { familiarScroll(s, a, st, mon, fam); st = playerStats(s); }

  const bonus = pick(s, a, st, 'bonus');
  if (bonus) { useAbility(s, a, st, mon, bonus); st = playerStats(s); }
  else if (fam?.bite) {
    // The familiar takes the unused Bonus Action.
    const dice = { n: fam.bite.n + Math.floor(lvl(s, 'soulbinding') / 50), d: fam.bite.d };
    playerAttack(s, a, st, mon, { label: 'bite', who: fam.name, spell: dice, flat: 0 });
  }
  if (a.enemyHp <= 0) return;
  const act = pick(s, a, st, 'action');
  if (act) useAbility(s, a, st, mon, act); else basicAttack(s, a, st, mon);
}

// ------------------------------------------------------------ enemy offence
function resolveSpecial(s: PlayerState, a: CombatActivity, mon: CombatEntity, sp: BossSpecial, st: PlayerCombatStats): boolean {
  let dmg = rollN(s, sp.damage.n, sp.damage.d) + (sp.damage.bonus ?? 0);
  const raw = dmg;
  const r = d20(s, 0);
  const bonus = st.saves[sp.save];
  const saved = r.nat !== 1 && (r.nat === 20 || r.nat + bonus >= sp.dc);
  const notes: string[] = [];
  if (saved) { dmg = sp.halfOnSave ? Math.floor(dmg / 2) : 0; notes.push('save: half'); }
  const res = st.resist[sp.damageType];
  if (res > 0) { dmg = Math.floor(dmg * (1 - res)); notes.push(`${Math.round(res * 100)}% ${sp.damageType} resistance`); }
  if (st.specialResist > 0 && sp.damageType !== 'physical') { dmg = Math.floor(dmg * (1 - st.specialResist)); notes.push(`Dragonfire & Rift Shield −${Math.round(st.specialResist * 100)}%`); }
  for (const m of sp.mitigations ?? []) {
    if ((m.kind === 'shieldTier' ? st.shieldTier : st.armorTier) >= m.min) { dmg = Math.floor(dmg * m.mult); notes.push(m.label); }
  }
  const crystal = combatPerk(s, 'crystalline_ward');
  if (crystal > 0 && dmg > 0 && rand(s) < Math.min(0.6, 0.1 * crystal)) { dmg = Math.floor(dmg / 2); notes.push('Crystalline Ward'); }
  if (dmg > 0 && sp.damageType !== 'physical') { const ward = useWard(s, 'absorb'); if (ward) { dmg = Math.floor(dmg / 2); notes.push(ward); } }
  if (!saved && sp.inflicts) addBuff(s, sp.inflicts.buff, sp.inflicts.turns * TURN_TICKS);
  log('special', () => `<span class="foe">${mon.name}</span> <span class="ab">${sp.name}</span> ${diceText(sp.damage, sp.damage.bonus)} = ${raw} ${sp.damageType} · your ${sp.save} save ${dieHtml(r)}${sign(bonus)} = <b>${r.nat + bonus}</b> vs DC ${sp.dc}${notes.length ? ' · ' + notes.join(', ') : ''} → <b class="dmg in">${dmg}</b>`);
  return hurtPlayer(s, a, st, mon, dmg);
}

/** Returns true if the player died. */
function enemyTurn(s: PlayerState, a: CombatActivity, mon: CombatEntity): boolean {
  const st = playerStats(s);
  const en = enemyNow(mon, a);
  for (const sp of en.specials) {
    const clock = (a.specialClock[sp.id] ?? 0) + 1;
    a.specialClock[sp.id] = clock;
    if (clock >= sp.every) {
      a.specialClock[sp.id] = 0;
      a.telegraph = null;
      return resolveSpecial(s, a, mon, sp, st);
    }
    if (clock === sp.every - sp.telegraphTurns) {
      a.telegraph = { id: sp.id, turns: sp.telegraphTurns };
      log('warnln', () => `⚠ ${sp.telegraph} <b>${sp.name}</b> lands in ${sp.telegraphTurns} turn${sp.telegraphTurns > 1 ? 's' : ''}.`);
    } else if (a.telegraph?.id === sp.id) a.telegraph.turns = sp.every - clock;
  }
  const mode = Math.sign(triangle(en.style, st.armorStyle) + st.enemyAdvantage);
  for (let i = 0; i < en.attacks; i++) {
    const r = d20(s, mode);
    const total = r.nat + en.toHit;
    const crit = r.nat === 20;
    const head = `<span class="foe">${mon.name}</span> ${dieHtml(r)}${sign(en.toHit)} = <b>${total}</b> vs AC ${st.ac}`;
    if (r.nat === 1 || (!crit && total < st.ac)) { log('emiss', () => `${head} → miss`); continue; }
    if (!crit && total < st.ac + 5 && (a.cooldowns.ward_shield ?? 0) <= 0) { const ward = useWard(s, 'shield'); if (ward) { a.cooldowns.ward_shield = 8; log('emiss', () => `${head} → turned aside by your ${ward} (+5 AC)`); continue; } }
    const n = en.damage.n * (crit ? 2 : 1);
    let dmg = rollN(s, n, en.damage.d) + (en.damage.bonus ?? 0);
    const res = st.resist[en.damageType];
    if (res > 0) dmg = Math.floor(dmg * (1 - res));
    log(crit ? 'ecrit' : 'ehit', () => `${head} → ${crit ? '<span class="critx">CRITICAL</span>' : 'hit'} · ${n}d${en.damage.d}${en.damage.bonus ? sign(en.damage.bonus) : ''} = <b class="dmg in">${dmg}</b>${en.damageType !== 'physical' ? ' ' + en.damageType : ''}`);
    if (hurtPlayer(s, a, st, mon, dmg)) return true;
  }
  return false;
}

// ------------------------------------------------------------ rewards
function onKill(s: PlayerState, a: CombatActivity, mon: CombatEntity) {
  const times = a.superior ? SUPERIOR.reward : 1;       // a Superior Elite pays out four kills' worth
  let gc = 0;
  for (let i = 0; i < times; i++) gc += randInt(s, mon.gc[0], mon.gc[1]);
  s.gc += gc;
  const loot: string[] = [], potionMods = collectMods(s), clueLuck = 1 + potionMods.clueDropPct / 100;
  if (a.superior) {
    const prize = REALM[mon.realm].superior[0];
    toast('gold', `Superior ${mon.name} slain: four times the spoils`, 'skull');
    if (rand(s) < SUPERIOR.dropChance) { addItem(s, prize, 1); loot.push(ITEMS[prize].name); toast('gold', `Superior drop: ${ITEMS[prize].name}`, ITEMS[prize].icon); }
  }
  for (let i = 0; i < times; i++) for (const d of mon.drops) {
    const scouted = clueLuck && (d.item.startsWith('clue_') || d.item.startsWith('unchecked_')) ? clueLuck : 1;   // Bounty Hunter's Draught
    if (rand(s) >= d.chance * scouted * (d.chance <= 0.05 ? ranchRare(s) * trailRare(s) : 1)) continue;   // Rift Stalker Totem
    const qty = randInt(s, d.min, d.max);
    addItem(s, d.item, qty);
    loot.push((qty > 1 ? qty + '× ' : '') + ITEMS[d.item].name);
    if (d.chance <= 0.15 && (ITEMS[d.item].value >= 1000 || ITEMS[d.item].category === 'trophy')) toast('gold', `Rare drop: ${ITEMS[d.item].name}`, ITEMS[d.item].icon);
  }
  s.stats.kills[mon.id] = (s.stats.kills[mon.id] ?? 0) + 1;
  trailProgress(s, 'kill', mon.id, 1);
  a.kills++;
  log('kill', () => `☠ <b>${mon.name}</b> defeated · +${gc.toLocaleString()} GC${loot.length ? ' · ' + loot.join(', ') : ''}`);

  const t = s.bountyTask;
  if (t && t.monsterId === mon.id) {
    addXp(s, 'bounty', mon.bountyXp * (1 + potionMods.bountyXpPct / 100));   // Bounty Hunter's Draught
    if (--t.remaining <= 0) {
      const marks = Math.round((4 + Math.floor(mon.level / 6)) * (1 + fx(s, 'marks') / 100));
      const purse = t.total * mon.level * 4;
      s.bountyMarks += marks;
      s.gc += purse;
      s.stats.tasksDone++;
      addItem(s, 'soul_charm_dust', 1 + Math.floor(mon.level / 30));   // the Board pays in dust as well as Marks
      if (rand(s) < CLUE_DROP.bounty) addItem(s, clueId('hard'), 1);
      s.bountyTask = null;
      log('kill', () => `Bounty complete: ${t.total}× ${mon.name}. +${marks} Bounty Marks, +${purse.toLocaleString()} GC.`);
      toast('gold', `Bounty complete: +${marks} Marks`, 'skull');
      // Standing contract: take the next bounty and carry the fight to it.
      if (s.combat.bountyAuto && !mon.boss) assignBounty(s);
      if (s.combat.bountyAuto && !mon.boss && s.bountyTask) {
        const next = MONSTERS[(s.bountyTask as NonNullable<PlayerState['bountyTask']>).monsterId];
        if (next.id !== mon.id) {
          a.monsterId = next.id;
          a.cooldowns = {};
          log('kill', () => `New bounty: ${(s.bountyTask as NonNullable<PlayerState['bountyTask']>).total}× ${next.name}. You move on.`);
        }
        mon = next;
      }
    }
  }
  // On contract, one creature in fifty is a Superior Elite.
  a.superior = !mon.boss && s.bountyTask?.monsterId === mon.id && rand(s) < SUPERIOR.chance * (1 + fx(s, 'superior') / 100);
  if (a.superior) { log('phase', () => `A <b>Superior ${mon.name}</b> answers the contract: ${SUPERIOR.hp}× HP, +${SUPERIOR.ac} AC, ${SUPERIOR.reward}× XP and loot.`); toast('cyan', `Superior ${mon.name} approaches`, 'skull'); }
  a.legendaryUsed = 0;
  a.enemyHp = enemyMaxHp(mon, a);
  a.respawn = 3;
  a.phase = 0;
  a.specialClock = {};
  a.telegraph = null;
  a.enemyBuffs = [];
}

export function combatTick(s: PlayerState, a: CombatActivity) {
  const mon = MONSTERS[a.monsterId];
  if (!mon) { s.activity = null; return; }
  if (a.respawn > 0) { a.respawn--; return; }
  if (--a.turnTimer > 0) return;
  a.turnTimer = TURN_TICKS;
  a.turn++;

  playerTurn(s, a, mon);
  if (a.enemyHp <= 0) { onKill(s, a, mon); return; }
  if (enemyTurn(s, a, mon)) return;

  // Safety net: eat, then escape if still in danger.
  const st = playerStats(s);
  autoEat(s, st);
  if (s.combat.useTeleport && s.hp < st.maxHp * s.combat.teleportPct / 100 && count(s, 'teleport_stone') > 0) teleportOut(s);
}

// ------------------------------------------------------------ Bounty Board
export function assignBounty(s: PlayerState): string | null {
  if (s.bountyTask) return 'Finish or abandon your current bounty first';
  const b = lvl(s, 'bounty'), cl = combatLevel(s);
  const reach = CREATURES.filter(m => m.bountyLevel <= b && m.level <= cl + 2);
  // The board posts work in any of the three highest realms you can handle, so contracts walk through all eight as you grow.
  const open = REALMS.filter(r => reach.some(m => m.realm === r.id)).slice(-3);
  const realm = open[Math.floor(rand(s) * open.length)];
  const top = reach.filter(m => m.realm === realm.id).slice(-5);
  const mon = top[Math.floor(rand(s) * top.length)];
  const total = randInt(s, 15, 30) + Math.floor(b / 5);
  s.bountyTask = { monsterId: mon.id, remaining: total, total };
  return null;
}
