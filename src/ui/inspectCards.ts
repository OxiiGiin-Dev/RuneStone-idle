/**
 * What an inspection card says. Two builders, one for items and gear and one for creatures and bosses; each returns
 * the card's inner HTML, or null when the id is unknown. They only read state. `ui/inspect.ts` decides where the card
 * appears (hover popover, pinned popover or bottom sheet) and `ui/app.ts` supplies the art helpers.
 */
import type { CombatEntity, CombatStyle, EquipSlot, ItemDefinition, PlayerState, SkillId } from '../types';
import { ABILITY_LIST } from '../data/abilities';
import { actionsFor, BUFFS, canBuy, FAMILIARS, ITEM_LEVEL_XP, ITEMS, PERKS } from '../data/content';
import { BESTIARY, INTEL, intelRank, LOG_TABS, MASTERY } from '../data/codex';
import { MONSTERS } from '../data/monsters';
import { FAMILIES, REALM } from '../data/realms';
import { frameOf, rarityLabel, rarityOf } from '../data/rarity';
import { SKILL_LIST, SKILLS } from '../data/skills';
import { entityArt, headerArt } from '../data/artManifest';
import { augmentable, ITEM_MAX_LEVEL, itemLevel } from '../engine/aether';
import { logged } from '../engine/codex';
import { modifier, proficiency } from '../engine/combat';
import { count, diceText, lvl } from '../engine/core';
import { buyPrice, sellPrice } from '../engine/game';
import { icon } from './icons';

/** Art helpers owned by app.ts (they know the Art Style setting and which pictures failed to load). */
export interface CardKit {
  tile: (id: string) => string;
  pic: (src: string | null, eager?: boolean, kind?: 'thumb' | 'header') => string;
}

const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
const sign = (n: number) => (n >= 0 ? '+' + n : '' + n);
const mins = (ticks: number) => { const m = ticks * 0.6 / 60; return m >= 60 ? `${+(m / 60).toFixed(1)} h` : `${+m.toFixed(1)} min`; };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const STYLE_NAME: Record<CombatStyle, string> = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' };
const WEAK_TO: Record<CombatStyle, CombatStyle> = { melee: 'magic', ranged: 'melee', magic: 'ranged' };
const SLOT_NAME: Record<EquipSlot, string> = { head: 'Head', amulet: 'Amulet', weapon: 'Weapon', body: 'Body', offhand: 'Off-hand', legs: 'Legs', ring: 'Ring', ammo: 'Ammo' };
const CATEGORY: Record<ItemDefinition['category'], string> = {
  log: 'Timber', ore: 'Ore', bar: 'Metal bar', gem: 'Gem', herb: 'Herb', reagent: 'Reagent', hide: 'Hide', cloth: 'Cloth', fish: 'Raw fish', pantry: 'Pantry',
  bait: 'Bait', rune: 'Rune', charm: 'Charm', pouch: 'Familiar pouch', scroll: 'Ward scroll', component: 'Aetheric component', device: 'Device', food: 'Food',
  potion: 'Draught', weapon: 'Weapon', armor: 'Armour', ammo: 'Ammunition', tool: 'Tool', jewelry: 'Jewellery', soil: 'Farming', relic: 'Relic', trophy: 'Keepsake', misc: 'Sundry',
};
const MOD_NAME: Record<string, string> = { toHit: 'to hit', toHitRanged: 'ranged to hit', toHitMagic: 'magic to hit', toHitMelee: 'melee to hit', damage: 'damage', damageRanged: 'ranged damage', damageMagic: 'magic damage', damageMelee: 'melee damage', ac: 'Armour Class', critRange: 'crit range', focusPerTurn: 'Focus per turn', saveBonus: 'to saving throws' };

const row = (k: string, v: string, cls = '') => `<div class="ic-r${cls ? ' ' + cls : ''}"><dt>${k}</dt><dd>${v}</dd></div>`;
const styleChip = (st: CombatStyle) => `<span class="style ${st}">${STYLE_NAME[st]}</span>`;
const ALL_ACTIONS = SKILL_LIST.flatMap(sk => actionsFor(sk.id)).filter(a => a.mode !== 'disassemble');
const LOG_ENTRIES = LOG_TABS.flatMap(t => t.entries);

/** Where an item comes from, most useful note first. At most two notes. */
export function sourceOf(id: string): string {
  const out: string[] = [];
  const a = ALL_ACTIONS.find(x => x.outputs?.some(o => o.item === id));
  if (a) out.push(`${SKILLS[a.skill].name} ${a.level}: ${a.mode === 'gather' || a.mode === 'excavate' || a.mode === 'forage' ? a.name : 'made as ' + a.name}`);
  const droppers = BESTIARY.filter(m => m.drops.some(d => d.item === id));
  if (droppers.length) out.push(`Dropped by ${droppers[0].name}${droppers.length > 1 ? ` and ${droppers.length - 1} other${droppers.length > 2 ? 's' : ''}` : ''}`);
  const log = LOG_ENTRIES.find(e => e.key === id);
  if (log && !droppers.length) out.push(log.source);
  if (canBuy(ITEMS[id])) out.push(`Sold at the Astral Exchange for ${fmt(buyPrice(id))} GC`);
  return out.slice(0, 2).join(' · ') || 'Found while skilling';
}

/** Lines that say what using the item does: heal, Feast, draught, rune, charge, bait, tool, ward, pouch, container. */
function effects(it: ItemDefinition): string[] {
  const fx: string[] = [];
  if (it.food) {
    fx.push(`<b>Heals ${it.food.healPct ? it.food.healPct + '% of maximum HP' : fmt(it.food.heal) + ' HP'}</b> when ${it.category === 'potion' ? 'drunk' : 'eaten'}`);
    if (it.food.buff) { const b = BUFFS[it.food.buff.id]; fx.push(`<b>Feast · ${b.name}</b> for ${mins(it.food.buff.ticks)}: ${b.desc} Never eaten by auto-eat.`); }
  }
  if (it.potion) { const b = BUFFS[it.potion.buff]; fx.push(`<b>Draught · ${b.name}</b> for ${mins(it.potion.ticks)}: ${b.desc}`); const r = it.potion.restore; if (r) fx.push(`<b>At once:</b> ${[r.hpPct ? r.hpPct + '% of maximum HP' : '', r.chargePct ? r.chargePct + '% of the charge pack' : ''].filter(Boolean).join(' and ')}`); }
  if (it.doses) fx.push(`<b>${it.doses} doses</b> from one mix`);
  if (it.category === 'rune') {
    const users = ABILITY_LIST.filter(ab => ab.runes?.some(r => r.item === it.id));
    fx.push(users.length ? `<b>Rune</b> spent by ${users.slice(0, 3).map(u => u.name).join(', ')}${users.length > 3 ? ` and ${users.length - 3} more` : ''}` : '<b>Rune</b> used in runic crafting');
  }
  if (it.charge) fx.push(`<b>Charge Cell</b>: +${fmt(it.charge)} Aetheric Charge when loaded into the pack`);
  if (it.bait) fx.push('<b>Bait</b>: ' + [it.bait.speedPct ? `+${it.bait.speedPct}% catch speed` : '', it.bait.doublePct ? `+${it.bait.doublePct}% double catch` : '', it.bait.rarePct ? `+${it.bait.rarePct}% rare finds` : ''].filter(Boolean).join(', ') + '. One is used per catch.');
  if (it.tool) fx.push(`<b>Tier ${it.tier} ${it.tool.slot}</b> for ${SKILLS[it.tool.skill].name} ${it.tool.level}${it.tool.power ? ` · power ${fmt(it.tool.power)}` : ''}${it.tool.chancePct ? ` · +${it.tool.chancePct}% chop chance` : ''}${it.tool.doublePct ? ` · +${it.tool.doublePct}% double catch` : ''}${it.tool.batch ? ` · +${it.tool.batch} runestones per action` : ''}`);
  if (it.ward) fx.push('<b>Ward Scroll</b>: arm it for combat from the vault');
  if (it.summons) { const f = FAMILIARS[it.summons]; fx.push(`<b>Summons ${f.name}</b> (Soulbinding ${f.level}): ${f.desc}`); }
  if (it.open) fx.push(`<b>Container</b>: ${it.open.length} possible finds${it.openGc ? ` and ${fmt(it.openGc[0])}–${fmt(it.openGc[1])} GC` : ''}`);
  return fx;
}

export function itemCard(S: PlayerState, id: string, kit: CardKit): string | null {
  const it = ITEMS[id];
  if (!it) return null;
  const e = it.equip, aug = S.augments[id], dye = S.trails.dye[id], rarity = rarityOf(it);
  const worn = (Object.values(S.equipment) as (string | null)[]).includes(id) || (Object.values(S.toolbelt) as (string | null)[]).includes(id) || S.bait === id;
  const price = sellPrice(S, id), have = count(S, id);

  const rows = [
    row('Trade value', it.noSell ? '<span class="dim">Not bought by the Exchange</span>' : `${fmt(price)} GC${have > 1 ? ` <small>· stack ${fmt(price * have)}</small>` : ''}`),
    row('In vault', `${fmt(have)}${worn ? ' <small>· in use</small>' : ''}`),
  ];
  const gear: string[] = [];
  if (e?.weapon) {
    const w = e.weapon, acc: SkillId = w.style === 'melee' ? 'vanguard' : w.style === 'ranged' ? 'marksmanship' : 'arcana', pow: SkillId = w.style === 'melee' ? 'might' : acc;
    const mod = modifier(lvl(S, pow)), half = w.style === 'melee' && w.twoHanded ? Math.floor(mod / 2) : 0;
    gear.push(row('Combat style', styleChip(w.style)),
      row('Damage Dice', `<b>${w.dice.n}d${w.dice.d}</b> + ${SKILLS[pow].name} Mod${w.style === 'melee' && w.twoHanded ? ' ×1½' : ''}${w.damageType !== 'physical' ? ` <small>${w.damageType}</small>` : ''}`),
      row('Enhancement', `${sign(w.bonus)} to hit and damage`),
      row('Hands', `${w.twoHanded ? 'Two-handed' : 'One-handed'} · ${SLOT_NAME[e.slot]} slot${w.usesAmmo ? ' · uses arrows' : ''}`),
      row('At your levels', `d20${sign(proficiency(lvl(S, acc)) + mod + w.bonus)} · ${diceText(w.dice, mod + half + w.bonus)} <small>before other gear and buffs</small>`));
  } else if (e) {
    if (e.ac) gear.push(row('Armour Class', `<b>+${e.ac}</b>${e.armorStyle ? ` · ${STYLE_NAME[e.armorStyle].toLowerCase()} armour` : ''}`));
    if (e.ammoDamage !== undefined) gear.push(row('Ammunition', `<b>+${e.ammoDamage}</b> damage per shot`));
    gear.push(row('Slot', SLOT_NAME[e.slot]));
  }
  const mods = Object.entries(e?.mods ?? {}).filter(([, v]) => v).map(([k, v]) => (MOD_NAME[k] ? `${sign(v as number)} ${MOD_NAME[k]}` : k.startsWith('resist') ? `${Math.round((v as number) * 100)}% ${k.slice(6).toLowerCase()} resistance` : ''))
    .filter(Boolean);
  if (mods.length) gear.push(row('Bonuses', mods.join(' · ')));
  const reqs = Object.entries(e?.reqs ?? {}).map(([k, v]) => `<span class="${lvl(S, k as SkillId) >= v! ? 'ok' : 'neg'}">${SKILLS[k as SkillId].name} ${v}</span>`);
  if (reqs.length) gear.push(row('Requires', reqs.join(' · ')));

  let aether = '';
  if (aug) {
    const L = itemLevel(aug.xp), max = L >= ITEM_MAX_LEVEL, lo = ITEM_LEVEL_XP[L - 1], hi = max ? lo : ITEM_LEVEL_XP[L];
    const p = max ? 100 : Math.max(0, Math.min(100, (aug.xp - lo) / (hi - lo) * 100));
    aether = `<div class="ic-s"><h5>${icon('cog', '#A855F7')}Aethertech · Item Level ${L}<small>of ${ITEM_MAX_LEVEL}</small></h5>
      <div class="bar ixp"><i style="width:${p.toFixed(1)}%"></i></div><small class="dim">${max ? 'Item XP full: ready to siphon' : `${fmt(aug.xp - lo)} / ${fmt(hi - lo)} Item XP to level ${L + 1}`}</small>
      ${aug.gizmos.map(g => (g ? `<p class="ic-p"><b>${PERKS[g.perk].name} ${ROMAN[g.rank]}</b> ${PERKS[g.perk].ranks[g.rank - 1]}</p>` : '<p class="ic-p dim">Empty gizmo slot</p>')).join('')}</div>`;
  } else if (augmentable(it)) aether = `<div class="ic-s"><p class="ic-p dim">${icon('cog')}Can be augmented at the Aethertech Workbench.</p></div>`;

  const fx = effects(it);
  return `<div class="ic-h"><div class="ic-t">${kit.tile(id)}</div><div class="ic-n"><b>${it.name}</b><small>Tier ${it.tier} · ${CATEGORY[it.category]}${e && !e.weapon ? ` · ${SLOT_NAME[e.slot]}` : ''}</small>
      <div class="ic-c"><span class="rar ${frameOf(it)}" data-rarity="${rarity}">${rarityLabel(it)}</span>${aug ? '<span class="rar mythic">Augmented</span>' : ''}${dye ? `<span class="rar dyed" style="--dye:${ITEMS[dye].tint}">Dyed</span>` : ''}</div></div></div>
    ${fx.length ? `<div class="ic-fx">${fx.map(f => `<p>${f}</p>`).join('')}</div>` : ''}
    <dl class="ic-g">${rows.join('')}${gear.join('')}</dl>
    ${dye ? `<p class="ic-p"><b style="color:${ITEMS[dye].tint}">${ITEMS[dye].name}</b> +1 to its d20 attack rolls, for good.</p>` : ''}${aether}
    ${it.desc ? `<p class="ic-d">${it.desc}</p>` : ''}<p class="ic-src">${icon('scroll')}${sourceOf(id)}</p>`;
}

/**
 * Creature and boss card. Combat numbers follow the Bestiary's intel ranks: nothing but level, realm, style and Bounty
 * gate until the first kill. `open` is for places that already print the numbers beside the trigger (the Arena fight list).
 */
export function monsterCard(S: PlayerState, id: string, kit: CardKit, open = false): string | null {
  const mon: CombatEntity | undefined = MONSTERS[id];
  if (!mon) return null;
  const kills = S.stats.kills[mon.id] ?? 0, rank = intelRank(kills), known = open || rank >= 1, next = INTEL[rank + 1];
  const gate = mon.bountyLevel > 1, bounty = lvl(S, 'bounty'), hidden = '<span class="dim">?</span>';
  const head = mon.boss ? kit.pic(headerArt(mon.id), true, 'header') : '';
  const rows = [
    row('Combat Level', `<b>${mon.level}</b>`),
    row('Armour Class', known ? `<b>${mon.ac}</b>` : hidden),
    row('Hit Points', known || mon.boss ? `<b>${fmt(mon.maxHp)}</b>` : hidden),
    row('Attack Bonus', known ? `d20${sign(mon.toHit)}${mon.attacks > 1 ? ` <small>×${mon.attacks} a turn</small>` : ''}` : hidden),
    row('Damage Dice', known ? `<b>${diceText(mon.damage, mon.damage.bonus)}</b>${mon.damageType !== 'physical' ? ` <small>${mon.damageType}</small>` : ''}` : hidden),
    row('Saving Throws', known ? `Fort ${sign(mon.saves.fortitude)} · Ref ${sign(mon.saves.reflex)} · Will ${sign(mon.saves.will)}` : hidden),
    row('Bounty gate', gate ? `<span class="${bounty >= mon.bountyLevel ? 'ok' : 'neg'}">Bounty Hunting ${mon.bountyLevel}</span> <small>yours ${bounty}</small>` : '<span class="dim">None</span>'),
    row('Slain', `<b>${fmt(kills)}</b> <small>· ${INTEL[rank].name}${next ? ` · ${fmt(kills)} / ${next.kills} to ${next.name}` : ''}</small>`),
  ];
  const entries = LOG_ENTRIES.filter(e => mon.drops.some(d => d.item === e.key)), got = entries.filter(e => logged(S, e.key)).length;
  rows.push(row('Collection Log', entries.length ? `<span class="${got === entries.length ? 'ok' : ''}">${got} / ${entries.length} logged</span>` : '<span class="dim">No entries</span>'));
  const phases = mon.boss && known ? `<div class="ic-s"><h5>${icon('warn', '#D4AF37')}Phases</h5>${mon.boss.phases.map((p, i) => `<p class="ic-p"><b>${i + 1} · ${p.name}</b> AC ${p.ac} · d20${sign(p.toHit)} · ${diceText(p.damage, p.damage.bonus)} ${p.damageType}${p.specials.length ? ` · ${p.specials.map(sp => sp.name).join(', ')}` : ''}</p>`).join('')}${mon.boss.legendary ? `<p class="ic-p">Legendary Resistance ×${mon.boss.legendary}</p>` : ''}</div>` : '';
  // Which drops they are is drop-table knowledge: Studied rank (or a place that already lists the drops).
  const logList = (open || rank >= 2) && entries.length && entries.length <= 6 ? `<p class="ic-p ic-log">${entries.map(e => `<span class="${logged(S, e.key) ? 'ok' : 'dim'}">${logged(S, e.key) ? '✓' : '○'} ${e.name}</span>`).join('')}</p>` : '';
  return `${head ? `<div class="ic-b">${icon(mon.icon, mon.tint)}${head}</div>` : ''}
    <div class="ic-h"><div class="ic-t"><div class="mon-ic${mon.boss ? ' fr-pinnacle' : ''}">${icon(mon.icon, mon.tint)}${kit.pic(entityArt(mon), true)}</div></div>
      <div class="ic-n"><b>${mon.name}</b><small>${mon.boss ? mon.boss.title + ' · ' : ''}${REALM[mon.realm].short} · ${FAMILIES[mon.family].name}</small>
        <div class="ic-c">${styleChip(mon.style)}${mon.boss ? '<span class="rar pinnacle">Boss</span>' : ''}<span class="tag intel r${rank}">${INTEL[rank].name}</span></div></div></div>
    <dl class="ic-g">${rows.join('')}</dl>
    ${known ? '' : `<p class="ic-p dim">Defeat one to record its Armour Class, attacks and saves.</p>`}${phases}${logList}
    <p class="ic-src">${icon('target')}Weak to ${STYLE_NAME[WEAK_TO[mon.style]].toLowerCase()}${rank >= 3 ? ` · Mastered: +${MASTERY.toHit} to hit and +${MASTERY.damagePct}% damage against it` : ''}${mon.boss && !known ? ` · Recommended: ${mon.boss.recommended}` : ''}</p>`;
}
