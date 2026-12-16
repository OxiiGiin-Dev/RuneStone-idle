import type { ActionDefinition, CombatEntity, CombatStyle, EquipSlot, ItemDefinition, GameEvent, OfflineSummary, PlayerState, SkillId, ToolSlot } from '../types';
import { BOSS_GATED, COMBAT_SKILL_IDS, RELIC_RESTORE_SHARE, OFFLINE_SIPHON_TAPER } from '../data/pace';
import { ABILITIES, ABILITY_LIST, BAR_SLOTS } from '../data/abilities';
import { ACTIONS, actionsFor, BUFFS, canBuy, CHARGE_CAP, VESSELS, FAMILIAR_LIST, FAMILIARS, ITEM_LIST, ITEMS, MILESTONES, PERK_LIST, PERKS, RELIC_POWERS, REWARDS, SALVAGE, SIPHON_XP } from '../data/content';
import { BOSSES, CREATURES, MONSTERS } from '../data/monsters';
import { BESTIARY, BLESSING, INTEL, intelRank, LOG_TABS, LOG_TOTAL, MASTERY, oddsText } from '../data/codex';
import { FAMILIES, REALM, REALMS, SUPERIOR } from '../data/realms';
import { capeProgress, logCount, logged, tabCount } from '../engine/codex';
import type { Requirement } from '../engine/codex';
import { BUILDINGS, fx, SANCTUM_MAX, sanctumLevel, sanctumMods, tierOf, TIERS, WORKERS } from '../data/sanctum';
import type { Building } from '../data/sanctum';
import { anyAffordable, gateLabel, plan, upgrade, workerOn } from '../engine/sanctum';
import { displayName, titleOf, TITLES } from '../engine/titles';
import { BLUEPRINTS, CREW_CAP, crewStat, FRAGMENTS, KIND_NAME, LIFEBOAT, PART_COST, PARTS, rankXp, ROLE, SCRIM, SCRIM_TICKS, scrimOn, SCRIMS, SECTORS, SET_SLOTS, SHIP_CREW, SKY_GATE, SKY_SKILLS, STAT_NAMES, SUPERIOR_SETS, TAVERN_REFRESH, TRAITS3 } from '../data/skyport';
import { autoCrew, buyLifeboat, carve, collect as skyCollect, dismiss as skyDismiss, hire, idleCrew, launch, makeSuperior, refreshTavern, sectorOf, setPocket, shipReady, shipStats, skyGate, skyOpen, successPct, treat, upgradePart, voyageTicks } from '../engine/skyport';
import { casketId, clueId, MEGA_IDS, OUTFIT, RUNE_KEYS, TRAIL_SHOP, TRAIL_TIERS } from '../data/trails';
import { activeStep, applyDye, buyTrail, claimStep, combineMaster, downgrade, openCasket, openClue, pressRune, rerollStep, skipPuzzle, stepReady, stepText, trailsDone, verifyGear } from '../engine/trails';
import { BEANS, COMPOST, PLOTS, PEN_NAMES, PEN_ROOM, RANCH_SHOP, SEED, SEEDS, SPEC, SPECIES, STAGES, TRAITS, TROUGH_CAP, unchecked } from '../data/ranch';
import { blightChance, buyRanch, collect, compost, fill, growTicks, harvest, harvestAll, house, plant, ranchReady, ripe, sellAnimal, setTotem, stageTicks, sundrop } from '../engine/ranch';
import { allArt, ART_ROOT, entityArt, headerArt, itemArt, sanctumArt, skillArt, wingArt } from '../data/artManifest';
import { GREENFINGER, grimy, HERB_IDS, PLOT_LEVELS, unf } from '../data/ranch';
import { shopOf, UPGRADES } from '../data/shops';
import { buyUpgrade, nextCost, rankOf, ranksIn } from '../engine/tokens';
import { cleanName, fromSaveText, offlineCapTicks, toBase64 } from '../engine/game';
import { CATEGORIES, LIVE_SKILLS, SKILL_LIST, SKILLS } from '../data/skills';
import {
  abilityReady, abilityScore, abilityUnlocked, assignBounty, enemyMaxHp, enemyNow, FOCUS_MAX, foodHeal, modifier, playerStats, proficiency, startCombat, triangle,
} from '../engine/combat';
import {
  combatLevel, count, ctx, diceText, lvl, MAX_LEVEL, MAX_VIRTUAL, newPlayer, relicSlots, SAVE_KEY, TICK_MS, totalLevel,
  TURN_TICKS, vlvl, WARMTH_CAP_TICKS, XP_TABLE, collectMods, skillUnlocked, maxHp } from '../engine/core';
import {
  activeAugments, ALCHEMY_RATE, augment, augmentable, CONDENSE_JUNK, drainPerTick, installGizmo, ITEM_MAX_LEVEL, ITEM_MAX_XP, itemLevel, MACHINE_LEVEL,
  MACHINE_PERIOD, machineAccepts, owned, perkKind, rankOdds, setMachine, siphon,
} from '../engine/aether';
import {
  activityLabel, buy, buyPrice, buyReward, consume, deserialize, dismiss, equip, familiarTicks, migrationNotes, moveBar, openItem, sell, sellPrice, serialize,
  simulateOffline, slotRelic, stopActivity, summon, tick, toggleBar, unequip, unequipRig, unslotRelic,
} from '../engine/game';
import { FORESTRY, groveRegrow, groveTrees, groveUptime, groveWindow, poolCap } from '../data/forestry';
import { critChance, QUARRY } from '../data/quarrying';
import { actionSpeed, blocker, catchBreath, chainBlocker, chainRates, chopBonusApplied, chopChance, groveStanding, mineEff, mineHit, mineParts, stepFor, ratesFor, type Rates, runeBatch, runeMult, salvagePreview, seizeSurge, startAction } from '../engine/skilling';
import { activeRig } from '../engine/angling';
import { ROMAN as RIG_ROMAN, toolStats } from '../data/angling';
import { CREST, icon } from './icons';
import { close as closeInspect, initInspect, inspecting, sync as syncInspect, toggle as toggleInspect } from './inspect';
import { itemCard, monsterCard } from './inspectCards';
import { frameOf } from '../data/rarity';
import { announce, focusables, focusKey, liveStats, rememberFocus, twin } from './a11y';
import { initHotkeys, isDesktop, keycap } from './hotkeys';
import type { Hotkey } from './hotkeys';
import { audioState, mixer, play, stats as audioStats, unlock } from '../audio/synth';
import type { Sound } from '../audio/synth';

// ============================================================ state
let S: PlayerState;
const ui = {
  group: {} as Record<string, string>,
  combatTab: 'arena', exTab: 'buy', rightTab: 'vault', vaultTab: 'all', search: '',
  menuTab: 'menu', skyTab: 'fleet', skyPick: {} as Record<number, number[]>, skyShip: 0, sanctumTab: 'workshops', codexTab: 'bosses', bf: { realm: 'all', style: 'all', intel: 'all', q: '' },
  sel: null as string | null,
  log: [] as { cls: string; html: string }[],
  mob: 'stage', drawer: '', qs: '', qsErr: '', side: 'vanguard', lastSkill: 'skill:forestry',
  savedAt: 0,
  modal: null as string | null,
};
let acc = 0;          // ms accumulated toward the next tick
let lastWall = Date.now();
let pointerDown = false, dirty = false, upTimer: ReturnType<typeof setTimeout> | undefined;
let downloads: any = null;

// ============================================================ helpers
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
const compact = (n: number) => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : fmt(n); };
const sign = (n: number) => (n >= 0 ? '+' + n : '' + n);
const xpf = (n: number) => (Number.isInteger(n) ? fmt(n) : n.toFixed(1));
const pct = (v: number, max: number) => Math.max(0, Math.min(100, max > 0 ? v / max * 100 : 0));
function dur(ms: number) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}
/** Long horizons read as days and hours: `14d 6h`, `3h 20m`, `45m`. */
function eta(hours: number): string {
  if (!isFinite(hours) || hours < 0) return '—';
  if (hours >= 24) { const d = Math.floor(hours / 24); return `${fmt(d)}d ${Math.floor(hours - d * 24)}h`; }
  if (hours >= 1) { const h = Math.floor(hours); return `${h}h ${Math.floor((hours - h) * 60)}m`; }
  return `${Math.max(1, Math.round(hours * 60))}m`;
}
/** Rolling XP samples (one every 30 s, twenty minutes kept) so skills fed by combat or siphons get a measured XP/hr. */
const track: { tick: number; xp: Record<string, number> }[] = [];
function sampleXp(reset = false) {
  if (reset) track.length = 0;
  const lastS = track[track.length - 1];
  if (lastS && S.tick - lastS.tick < 50) return;
  const xp: Record<string, number> = {};
  for (const id of LIVE_SKILLS) xp[id] = S.skills[id].xp;
  track.push({ tick: S.tick, xp });
  if (track.length > 41) track.shift();
}
function measuredRate(skill: SkillId): number | null {
  const a = track[0], recent = track[Math.max(0, track.length - 5)];
  if (!a || S.tick - a.tick < 100 || S.skills[skill].xp <= recent.xp[skill]) return null;
  return (S.skills[skill].xp - a.xp[skill]) / (S.tick - a.tick) * 6000;
}
/** XP per hour of a method. A workflow recipe (wash → infuse → mix) is rated over the whole workflow, since that is how a batch runs. */
const xpRate = (d: ActionDefinition) => (d.chain ? chainRates(S, d).xpHr : ratesFor(S, d).xpHr);
/** The method a skill's previews are based on when nothing is running there: the best one you have the level for. */
function refAction(skill: SkillId): ActionDefinition | null {
  let top: ActionDefinition | null = null, rate = 0;
  for (const d of actionsFor(skill)) {
    if (d.level > lvl(S, skill) || d.mode === 'disassemble' || d.mode === 'restore' || d.inputs?.some(i => BOSS_GATED.includes(i.item))) continue;
    const r = xpRate(d);
    if (r > rate) { rate = r; top = d; }
  }
  return top;
}
function paceOf(skill: SkillId): { xpHr: number; how: string } | null {
  const a = S.activity;
  if (a?.kind === 'skill' && ACTIONS[a.actionId].skill === skill) return { xpHr: xpRate(ACTIONS[a.actionId]), how: 'at the rate you are training now' };
  const m = measuredRate(skill);
  if (m) return { xpHr: m, how: 'at your pace over the last few minutes' };
  const ref = skillUnlocked(S, skill) ? refAction(skill) : null;
  return ref ? { xpHr: xpRate(ref), how: `with ${ref.name}, your best method here` } : null;
}
/** Hours from the start of each level to the goal, taking the best method each level unlocks,
 *  with the tools and buffs worn right now. Recomputed only when one of those changes. */
const projCache: Record<string, { key: string; from: number[] }> = {};
function projection(skill: SkillId, goal: number): number[] | null {
  const acts = actionsFor(skill).filter(d => d.mode !== 'disassemble' && d.mode !== 'restore' && !d.inputs?.some(i => BOSS_GATED.includes(i.item)));
  if (!acts.length || skill === 'aethertech') return null;
  const L0 = vlvl(S, skill);
  const key = [goal, L0, sanctumLevel(S), S.sanctum.rested > 0, Object.values(S.toolbelt), S.relics.slotted, S.familiar?.id, S.warmth.ticks > 0, S.buffs.map(b => b.id), S.charge > 0].join('|');
  const hit = projCache[skill];
  if (hit && hit.key === key) return hit.from;
  const keep = S.skills[skill].xp, from: number[] = [];
  from[goal] = 0;
  try {
    for (let L = goal - 1; L >= L0; L--) {
      S.skills[skill].xp = XP_TABLE[L];
      let rate = 0;
      for (const d of acts) {
        if (d.level > Math.min(L, MAX_LEVEL)) continue;
        // Excavation is half the Relic Lore loop: the relics it turns up are restored for the other half.
        rate = Math.max(rate, xpRate(d) * (d.mode === 'excavate' ? 0.93 / (1 - RELIC_RESTORE_SHARE) : 1));
      }
      from[L] = from[L + 1] + (rate > 0 ? (XP_TABLE[L + 1] - XP_TABLE[L]) / rate : Infinity);
    }
  } finally { S.skills[skill].xp = keep; }
  projCache[skill] = { key, from };
  return from;
}
function etaLine(skill: SkillId) {
  const L = vlvl(S, skill), xp = S.skills[skill].xp, p = paceOf(skill);
  if (L >= MAX_VIRTUAL) return '';
  if (!p || p.xpHr <= 0) return `<div class="eta"><span class="dim">Train this skill to see time to level.</span></div>`;
  const goal = L < MAX_LEVEL ? MAX_LEVEL : MAX_VIRTUAL, proj = projection(skill, goal);
  const next = `<span title="${compact(p.xpHr)} XP/hr ${p.how}.">Next level in <b>${eta((XP_TABLE[L + 1] - xp) / p.xpHr)}</b></span>`;
  if (proj) {
    const left = proj[L + 1] + (proj[L] - proj[L + 1]) * (XP_TABLE[L + 1] - xp) / (XP_TABLE[L + 1] - XP_TABLE[L]);
    return `<div class="eta">${next}<span title="Taking the best method each level unlocks, with the tools and buffs you have now. Better tools and buffs shorten it."><b>${eta(left)}</b> to ${goal}</span></div>`;
  }
  // Skills fed by fighting or siphoning: a measured pace.
  const far = `<span title="At ${compact(p.xpHr)} XP/hr, your pace over the last few minutes. Stronger creatures and gear shorten it."><b>${eta((XP_TABLE[goal] - xp) / p.xpHr)}</b> to ${goal} at this pace</span>`;
  return `<div class="eta">${next}${far}</div>`;
}


const clock = (ticks: number) => { const s = Math.ceil(ticks * 0.6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const STYLE_NAME: Record<CombatStyle, string> = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic' };
const styleChip = (st: CombatStyle) => `<span class="style ${st}">${STYLE_NAME[st]}</span>`;
const bar = (p: number, cls = '', inner = '') => `<div class="bar ${cls}"><i style="width:${p.toFixed(1)}%"></i>${inner ? `<span>${inner}</span>` : ''}</div>`;

// ---- custom art (see data/artManifest.ts)
/** Pictures that failed to load this session. They are not asked for again; their slots show the built-in icon. */
const artBad = new Set<string>();
/** A picture laid over the built-in icon of the box it sits in. The icon is always rendered underneath, so a slot whose
 *  picture is switched off, missing from the manifest, still loading or broken simply shows its icon, at the same size.
 *  Lists load lazily; pass `eager` for the active skill, the fight in progress and view headers. */
function pic(src: string | null, eager = false, kind: 'thumb' | 'header' = 'thumb', cls = '') {
  if (!src || !S.settings.art || artBad.has(src)) return '';
  return `<img class="pic${cls ? ' ' + cls : ''}" src="${src}" alt="" width="${kind === 'header' ? 320 : 128}" height="${kind === 'header' ? 180 : 128}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" draggable="false">`;
}
/** A wide picture strip for boss and workshop cards. Not rendered at all in Built-In Icons Only mode. */
const banner = (src: string | null, fallback: string, eager = false, insp = '') => (src && S.settings.art ? `<div class="banner${insp ? ' fr-pinnacle' : ''}" aria-hidden="true"${insp ? ` data-insp="${insp}"` : ''}>${fallback}${pic(src, eager, 'header')}</div>` : '');
/** Corner badges: Item Level on augmented gear (top left), a dye-coloured gem on a dyed weapon (top right). */
function badges(id: string) {
  const aug = S.augments[id], dye = S.trails.dye[id];
  return (aug ? `<i class="bdg aug" aria-label="Augmented, Item Level ${itemLevel(aug.xp)}">Lv.${itemLevel(aug.xp)}</i>` : '') + (dye ? `<i class="bdg dye" style="--dye:${ITEMS[dye].tint}" aria-label="Dyed with ${ITEMS[dye].name}"></i>` : '');
}
/** Frame class for an item: its tier or rarity border, lifted to the top frame when it is augmented. */
const rim = (it: ItemDefinition) => 'fr-' + frameOf(it, !!S.augments[it.id]);
/** An item's picture slot. Hover, focus or press-and-hold opens its inspection card (see ui/inspect.ts). */
function tile(id: string, qty?: number, extra = '') {
  const it = ITEMS[id], p = pic(itemArt(it));
  return `<span class="tile t${it.tier} ${rim(it)}${p ? ' has-pic' : ''}" style="--tint:${it.tint ?? '#D4AF37'}" data-insp="item:${id}" role="img" aria-label="${it.name}${qty !== undefined ? ', ' + fmt(qty) : ''}" ${extra}>${icon(it.icon, it.tint)}${p}${badges(id)}${qty !== undefined ? `<b>${qty >= 1e5 ? compact(qty) : fmt(qty)}</b>` : ''}</span>`;
}
/** The small ⓘ button that pins an inspection card (or opens the sheet on touch). */
const info = (key: string, name: string) => `<button class="mini insp-b" data-act="insp" data-insp="${key}" aria-label="Inspect ${esc(name)}">${icon('info')}</button>`;
function io(id: string, qty: number, need: boolean) {
  const have = count(S, id);
  return `<span class="io${need && have < qty ? ' short' : ''}" data-insp="item:${id}">${icon(ITEMS[id].icon, ITEMS[id].tint)}${qty > 1 ? qty + '× ' : ''}${ITEMS[id].name}${need ? `<em>${compact(have)}</em>` : ''}</span>`;
}
function toast(cls: string, text: string, ic?: string, ms = 4200) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.innerHTML = (ic ? icon(ic) : '') + '<span></span>';
  el.querySelector('span')!.textContent = text;
  box.appendChild(el);
  while (box.children.length > 5) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), ms);
  // Screen readers hear the notices that matter (milestones, rare loot, saves, failures), spaced out; never the routine ones.
  if (cls === 'gold' || cls === 'bad') announce(text);
}
const fail = (msg: string | null) => { if (msg) toast('bad', msg, 'warn'); return !msg; };

function xpProgress(skill: SkillId) {
  const xp = S.skills[skill].xp, L = vlvl(S, skill);
  if (L >= MAX_VIRTUAL) return { L, p: 100, cur: xp, next: xp };
  return { L, p: pct(xp - XP_TABLE[L], XP_TABLE[L + 1] - XP_TABLE[L]), cur: xp, next: XP_TABLE[L + 1] };
}
function activeSkills(): Set<SkillId> {
  const out = new Set<SkillId>(), a = S.activity;
  if (a?.kind === 'skill') out.add(ACTIONS[a.actionId].skill);
  else if (a?.kind === 'combat') {
    const st = playerStats(S), c = S.combat;
    out.add('vitality');
    if (st.style === 'melee') (c.trainMelee === 'balanced' ? ['vanguard', 'might', 'bulwark'] as SkillId[] : [c.trainMelee]).forEach(x => out.add(x));
    else if (st.style === 'ranged') (c.trainRanged === 'split' ? ['marksmanship', 'bulwark'] as SkillId[] : [c.trainRanged]).forEach(x => out.add(x));
    else (c.trainMagic === 'split' ? ['arcana', 'bulwark'] as SkillId[] : [c.trainMagic]).forEach(x => out.add(x));
    if (S.bountyTask?.monsterId === a.monsterId) out.add('bounty');
  }
  return out;
}

// ============================================================ top bar
function rTop() {
  const w = S.warmth;
  return `<button class="chip nav-t" data-act="drawer" data-id="side" aria-label="Skills and navigation" aria-expanded="${ui.drawer === 'side'}">${icon('book')}<b>Skills</b></button><button class="chip who" data-act="menu" data-id="character" title="Character and titles" aria-label="Character and titles: ${esc(displayName(S))}" aria-haspopup="dialog"><b>${esc(displayName(S))}</b></button><button class="chip" data-act="menu" data-id="menu" id="menu-btn" title="Game Menu${kc('menu')} · Esc also opens it" aria-label="Game Menu" aria-haspopup="dialog"><b aria-hidden="true">☰</b><span>Menu</span></button><div class="chip snd"><button class="sndb" data-act="mute" id="mute-btn" aria-pressed="${!S.settings.mute}" title="${S.settings.mute ? 'Sound is off: click to unmute' : 'Sound is on: click to mute'}" aria-label="Sound"><span aria-hidden="true">${S.settings.mute ? '🔇' : '🔊'}</span></button><input class="vol" type="range" min="0" max="100" step="5" value="${S.settings.sfx}" data-inp="set-sfx" aria-label="Volume" ${S.settings.mute ? 'disabled' : ''}></div>
    ${S.trails.active && activeStep(S) ? `<button class="chip clue" data-act="trail-hub" title="${esc(stepText(activeStep(S)!))}">${icon('scroll', stepReady(S) ? '#6FCF97' : '#D4AF37')}<b>${activeStep(S)!.have}/${activeStep(S)!.need}</b><span>clue</span></button>` : ''}
    <div class="chip lvl" title="Sum of your ${LIVE_SKILLS.length} skill levels (max ${LIVE_SKILLS.length * MAX_LEVEL})"><span>Total level</span><b>${fmt(totalLevel(S))}</b></div>
    <div class="chip lvl" title="RS3-style combat level"><span>Combat</span><b>${combatLevel(S)}</b></div>
    <button class="chip gold gc" data-act="view" data-view="exchange" title="Gold Crowns — open the Astral Exchange${kc('exchange')}" aria-label="${fmt(S.gc)} Gold Crowns. Open the Astral Exchange">${icon('coins')}<b>${fmt(S.gc)}</b><span>GC</span></button>
    ${w.ticks > 0 ? `<div class="chip warm" title="Warmth from your Pyromancy fire: bonus XP in every skill">${icon('flame')}<b>+${w.pct.toFixed(1)}%</b><span>${clock(w.ticks)}</span></div>` : ''}
    ${Object.keys(S.augments).length ? `<button class="chip fam" data-act="view" data-view="skill:aethertech" data-group="Augments" title="Aetheric Charge powers your augmented gear. ${count(S, 'charge_cell')} Charge Cells in the vault.">${icon('cell', S.charge > 0 ? '#38BDF8' : '#E5484D')}<b class="${S.charge > 0 ? '' : 'neg'}">${compact(S.charge)}</b><span>charge</span></button>` : ''}
    ${S.completionist ? `<div class="chip gold" title="Every skill at level 99">${icon('banner')}<b>Max Guild</b></div>` : ''}
    ${S.familiar ? `<button class="chip fam" data-act="view" data-view="skill:soulbinding" data-group="Familiars" title="${FAMILIARS[S.familiar.id].name}: ${FAMILIARS[S.familiar.id].desc}">${icon(FAMILIARS[S.familiar.id].icon, FAMILIARS[S.familiar.id].tint)}<b>${FAMILIARS[S.familiar.id].name}</b><span>${clock(S.familiar.ticks)}</span></button>` : ''}
    <button class="chip nav-t nav-r" data-act="drawer" data-id="right" aria-label="Vault and equipment" aria-expanded="${ui.drawer === 'right'}">${icon('vault')}<b>Vault</b></button>`;
}
function rRelics() {
  const slots = relicSlots(S);
  return `<span class="lbl">Relic Powers</span>` + [0, 1, 2, 3, 4].slice(0, Math.max(3, slots)).map(i => {
    if (i >= slots) return `<button class="relic locked" data-act="view" data-view="skill:relicLore" data-group="Relic Powers" title="Slot unlocks at Relic Lore ${i === 1 ? 30 : 60}">${icon('lock')}</button>`;
    const r = S.relics.slotted[i] ? RELIC_POWERS[S.relics.slotted[i]!] : null;
    return `<button class="relic${r ? ' on' : ''}" data-act="view" data-view="skill:relicLore" data-group="Relic Powers" title="${r ? `${r.name}: ${r.desc}` : 'Empty slot — restore relics to awaken powers'}">${icon(r ? r.icon : 'landmark')}</button>`;
  }).join('');
}
function rBanner() {
  const a = S.activity;
  if (!a) return `<div class="ban idle">${icon('clock')}<div><b>Idle</b><small>Pick a task. It keeps running while you are away, up to ${offlineCapTicks(S) / 6000} hours.</small></div></div>`;
  if (a.kind === 'combat') {
    const mon = MONSTERS[a.monsterId];
    return `<button class="ban" data-act="view" data-view="combat" data-ctab="arena">${icon(mon.icon, mon.tint)}<div><b>${activityLabel(S)}</b><small>${a.respawn > 0 ? 'Seeking the next one…' : `${a.superior ? 'Superior · ' : ''}${fmt(a.enemyHp)} / ${fmt(enemyMaxHp(mon, a))} HP`} · ${a.kills} slain</small><div class="bar thin"><i data-prog="turn"></i></div></div></button>
      <button class="btn stop" data-act="stop" title="Leave the fight">${icon('stop')}Flee</button>`;
  }
  const def = ACTIONS[a.actionId], step = stepFor(S, def), r = ratesFor(S, step);
  return `<button class="ban" data-act="view" data-view="skill:${def.skill}">${icon(def.icon, def.tint)}<div><b>${activityLabel(S)}${step !== def ? ` <span class="cy">· ${step.name}</span>` : ''}</b><small>${compact(r.xpHr)} XP/hr · ${a.done} done</small><div class="bar thin"><i data-prog="action"></i></div></div></button>
    <button class="btn stop" data-act="stop">${icon('stop')}Stop</button>`;
}

// ============================================================ sidebar
function rSide() {
  const active = activeSkills();
  return `<div class="side-sum"><span>Total level <b>${fmt(totalLevel(S))}</b></span><span>Combat <b>${combatLevel(S)}</b></span></div><div class="side-skills">` + CATEGORIES.map(c => `<section><h2>${c.name}</h2>` + SKILL_LIST.filter(s => s.category === c.id).map(s => {
    if (!s.implemented) return `<div class="sk soon" title="${s.blurb}">${icon(s.icon)}<span class="nm">${s.name}</span><span class="tag">Soon</span></div>`;
    const x = xpProgress(s.id);
    const view = c.id === 'combat' ? 'combat' : 'skill:' + s.id;
    const on = S.view === view && (c.id !== 'combat' || (ui.combatTab === 'bounties' ? s.id === 'bounty' : s.id === ui.side));
    return `<button class="sk${on ? ' on' : ''}"${on ? ' aria-current="page"' : ''} data-act="view" data-view="${view}"${c.id === 'combat' ? ` data-ctab="${s.id === 'bounty' ? 'bounties' : 'arena'}" data-skill="${s.id}"` : ''} title="${s.name} — RuneStone's take on ${s.mirrors}">
      <span class="sk-ic">${icon(s.icon, s.color)}${pic(skillArt(s.id))}</span><span class="nm">${s.name}</span>${active.has(s.id) ? '<i class="pulse" title="Training now"></i>' : ''}${s.id === 'farming' && S.ranch.plots.some(ripe) ? '<i class="pulse ranch" title="A crop is ripe"></i>' : ''}${skillUnlocked(S, s.id) ? `<span class="lv${x.L > MAX_LEVEL ? ' virt' : ''}">${x.L}</span>` : `<span class="tag">${icon('lock')}Elite</span>`}
      <span class="xp"><i style="width:${x.p.toFixed(1)}%;background:${s.color}"></i></span></button>`;
  }).join('') + '</section>').join('') + '</div><div class="side-hub"><h2 class="hub-h">Sanctum, Skyport, Codex and Exchange</h2>' +
    `<button class="sk ex${S.view === 'sanctum' ? ' on' : ''}"${S.view === 'sanctum' ? ' aria-current="page"' : ''} data-act="view" data-view="sanctum" title="Runic Sanctum${kc('sanctum')}"><span class="sk-ic">${icon('landmark', '#D4AF37')}${pic(wingArt('sanctum'))}</span><span class="nm">Sanctum${anyAffordable(S) ? '<i class="pulse" title="An upgrade is ready"></i>' : ''}${ranchReady(S) ? '<i class="pulse ranch" title="The Ranch has produce or young waiting"></i>' : ''}</span><span class="lv">Lv. ${sanctumLevel(S)} / ${SANCTUM_MAX}</span></button>` +
    `<button class="sk ex${S.view === 'skyport' ? ' on' : ''}"${S.view === 'skyport' ? ' aria-current="page"' : ''} data-act="view" data-view="skyport" title="Astral Skyport${kc('skyport')}"><span class="sk-ic">${icon('landmark', '#BFE3FF')}${pic(wingArt('skyport'))}</span><span class="nm">Skyport${shipReady(S) ? '<i class="pulse" title="A skyship has returned"></i>' : ''}</span><span class="lv">${skyOpen(S) ? 'Sector ' + (sectorOf(S) + 1) : 'locked'}</span></button>` +
    `<button class="sk ex${S.view === 'codex' ? ' on' : ''}"${S.view === 'codex' ? ' aria-current="page"' : ''} data-act="view" data-view="codex" title="Codex${kc('codex')}"><span class="sk-ic">${icon('scroll', '#6FCF97')}${pic(wingArt('codex'))}</span><span class="nm">Codex${stepReady(S) || TRAIL_TIERS.some(t => count(S, casketId(t.id)) > 0) ? '<i class="pulse" title="A trail step or Reward Casket is waiting"></i>' : ''}</span><span class="lv">${Math.floor(logCount(S) / LOG_TOTAL * 100)}%</span></button>` +
    `<button class="sk ex${S.view === 'exchange' ? ' on' : ''}"${S.view === 'exchange' ? ' aria-current="page"' : ''} data-act="view" data-view="exchange" title="Astral Exchange${kc('exchange')}"><span class="sk-ic">${icon('scales', '#D4AF37')}${pic(wingArt('exchange'))}</span><span class="nm">Astral Exchange</span></button></div>`;
}

// ============================================================ skill stations
function skillOfView(): SkillId | null { return S.view.startsWith('skill:') ? S.view.slice(6) as SkillId : null; }
function groupsFor(skill: SkillId) {
  if (skill === 'aethertech') return skillUnlocked(S, skill) ? ['Augments', 'Workbench', 'Disassembler', 'Machine', 'Milestones'] : [];
  const g = [...new Set(actionsFor(skill).map(a => a.group))];
  if (skill === 'relicLore') g.push('Relic Powers');
  if (skill === 'soulbinding') g.unshift('Familiars');
  if (skill === 'farming') g.unshift('Crop Plots');
  const shop = shopOf(skill);
  if (shop) g.push(shop.name);                                              // a skill with an upgrade shop sells its permanent upgrades there instead of awarding milestones
  else if (MILESTONES.some(m => m.skill === skill)) g.push('Milestones');
  return g;
}
const curGroup = (skill: SkillId) => { const g = groupsFor(skill); return g.includes(ui.group[skill]) ? ui.group[skill] : g[0] ?? ''; };

function headSkill(skill: SkillId) {
  const s = SKILLS[skill], x = xpProgress(skill);
  return `<div class="hd"><div class="hd-ic" style="--c:${s.color}">${icon(s.icon, s.color)}${pic(skillArt(skill), true)}</div>
    <div class="hd-t"><h1>${s.name}</h1><p>${s.blurb}</p></div>
    <div class="hd-lv"><div class="num">${Math.min(x.L, MAX_LEVEL)}<small>/ 99${x.L > MAX_LEVEL ? ` · virtual ${x.L}` : ''}</small></div>
      ${bar(x.p, 'xpbar', '')}<div class="sub">${fmt(x.cur)} / ${fmt(x.next)} XP${x.L < MAX_VIRTUAL ? ` · ${fmt(x.next - x.cur)} to go` : ''}</div>${etaLine(skill)}</div></div>`;
}
function tabs(list: string[], cur: string, act: string) {
  return list.length < 2 ? '' : `<div class="tabs" role="tablist">${list.map(t => `<button role="tab" aria-selected="${t === cur}" class="${t === cur ? 'on' : ''}" data-act="${act}" data-id="${t}">${t}</button>`).join('')}</div>`;
}

function liveSkill(skill: SkillId) {
  const a = S.activity;
  const mine = a?.kind === 'skill' && ACTIONS[a.actionId].skill === skill ? a : null;
  let extra = '';
  if (skill === 'pyromancy') {
    const w = S.warmth;
    extra = `<div class="meter warm">${icon('flame')}<div><b>Warmth ${w.ticks > 0 ? `+${w.pct.toFixed(1)}% XP in every skill` : 'is out'}</b>${bar(pct(w.ticks, WARMTH_CAP_TICKS), 'warmbar')}<small>${w.ticks > 0 ? `${clock(w.ticks)} banked` : 'Burn logs to bank up to an hour of bonus XP'} · finer timber burns hotter</small></div></div>`;
  }
  if (skill === 'quarrying') {
    const sg = S.surge?.kind === 'vein' ? S.surge : null, def = mine ? ACTIONS[mine.actionId] : null, shaft = def?.mine?.kind === 'shaft', mods = collectMods(S);
    const pk = S.toolbelt.pickaxe ? ITEMS[S.toolbelt.pickaxe] : null, cd = S.breathCd, winded = !!mine?.resting && !shaft;
    const strike = QUARRY.surge.mult + mods.surgeStrikeMult, tm = pk?.tool?.temperDmgPct ?? 0;
    extra = `<div class="meter">${icon('pickaxe', '#B9C0C7')}<div><b>${pk ? `${pk.name} <span class="dim">· damage ${pk.tool!.mineDmg ?? 0} · penetration ${(pk.tool!.minePen ?? 0) + mods.minePen}${tm ? ` · tempered +${tm}%` : ''}</span>` : '<span class="neg">No pickaxe</span>'}</b><small>Every ${(QUARRY.swingTicks * 0.6).toFixed(1)} s you swing: your level plus a roll of the pickaxe's damage, softened by the rock's resilience and cut if the rock is harder than your penetration. ${Math.round(critChance(lvl(S, 'quarrying'), mods.mineCritPts) * 100)}% of swings are critical (+${Math.round((QUARRY.crit.bonus + mods.mineCritDmgPct / 100) * 100)}%). When the damage reaches the rock's durability an ore breaks; one ore a swing at most.</small></div></div>
      <div class="meter">${icon('heart', '#F2994A')}<div><b>Stamina ${Math.round(S.stamina)} / ${QUARRY.stamina.max}${shaft ? ' · shafts use none' : winded ? ' · <span class="warnc">Winded</span>: half damage until full' : ''}</b>${bar(pct(S.stamina, QUARRY.stamina.max), 'stam')}<small>A swing costs ${+(QUARRY.stamina.cost * (1 - mods.staminaCostPct / 100)).toFixed(2)} stamina and you recover ${+(QUARRY.stamina.regen * (1 + mods.staminaRegenPct / 100)).toFixed(3)} a tick. At zero you are Winded: you keep mining at half damage, recover faster and need nothing until you are full. Catch Breath refills you while Winded, once every ${clock(QUARRY.stamina.catchCooldown)}.</small></div>
      <button class="btn" data-act="breath" ${winded && cd <= 0 ? '' : 'disabled'} aria-label="Catch Breath${cd > 0 ? `, ready in ${clock(cd)}` : winded ? '' : ', only while Winded'}">Catch Breath${cd > 0 ? ` · ${clock(cd)}` : ''}</button></div>
      ${sg ? `<div class="meter surge">${icon('gem', '#38BDF8')}<div><b>${sg.empowered ? 'Surge Strike ready' : 'Vein Surge!'}</b><small>${sg.empowered ? `Your next swing deals ×${+strike.toFixed(2)} damage and can break up to ${QUARRY.surge.maxOres} ores, Winded or not.` : `A rich seam is glowing — ${clock(sg.ticks)} left. Seize it and your next swing is a Surge Strike: ×${+strike.toFixed(2)} damage, up to ${QUARRY.surge.maxOres} ores.`}</small></div>${sg.empowered ? '' : '<button class="btn cyan" data-act="surge">Strike the vein</button>'}</div>` : ''}`;
  }
  if (skill === 'forestry') {
    const h = S.toolbelt.hatchet ? ITEMS[S.toolbelt.hatchet] : null, mods = collectMods(S), b = h ? chopBonusApplied(S, ACTIONS.chop_ash, mods) : 0;
    extra = `<div class="meter">${icon('axe', '#7FB069')}<div><b>${h ? `${h.name} <span class="dim">· power ${fmt(h.tool!.power ?? 0)}${h.tool!.chancePct ? ` · tempered +${h.tool!.chancePct}%` : ''}</span>` : '<span class="neg">No hatchet</span>'}</b><small>Every ${(FORESTRY.attemptTicks * 0.6).toFixed(1)} s you swing and roll the tree's chop chance: a better hatchet and a higher level raise it, up to about 1.3× the tree's chance at its requirement. Bonuses on top: <b>+${b.toFixed(b % 1 ? 1 : 0)}%</b> (at most ${poolCap()} from buffs and gear, ${FORESTRY.temper.chancePct} from a tempered hatchet, plus Keen Edge and Swift Felling). Hatchets are made at Forging.</small></div></div>`;
  }
  if (skill === 'forestry' && S.surge?.kind === 'felling') {
    const sg = S.surge;
    extra += `<div class="meter surge">${icon('axe', '#38BDF8')}<div><b>Felling Focus${sg.empowered ? ' — empowered' : ''}</b><small>${sg.empowered ? 'Double logs and XP' : `+${Math.round((FORESTRY.focus.mult - 1) * 100)}% chop chance`} for ${clock(sg.ticks)}.${sg.empowered ? '' : ' Seize it to double your logs and XP.'}</small></div>${sg.empowered ? '' : '<button class="btn cyan" data-act="surge">Seize the moment</button>'}</div>`;
  }
  if (skill === 'angling') {
    const rod = S.toolbelt.rod ? ITEMS[S.toolbelt.rod] : null, harp = S.toolbelt.harpoon ? ITEMS[S.toolbelt.harpoon] : null;
    const bait = S.bait ? ITEMS[S.bait] : null, n = bait ? count(S, bait.id) : 0, rig = S.toolbelt.rig ? ITEMS[S.toolbelt.rig] : null;
    const ar = rig && mine ? activeRig(S, ACTIONS[mine.actionId]) : null, rigNote = rig && mine && ar && ar.tier < ar.want ? `<span class="dim">(working at tier ${RIG_ROMAN[ar.tier]}: this tool is too low for tier ${RIG_ROMAN[ar.want]})</span>` : rig && mine && !ar ? '<span class="dim">(inactive: this rod or harpoon is too low)</span>' : '';
    const tk = (it: ItemDefinition | null, none: string) => (it ? `${it.name} <span class="dim">(power ${toolStats(it.tool!.slot as 'rod' | 'harpoon', it.tool!.level).power}, strength ${toolStats(it.tool!.slot as 'rod' | 'harpoon', it.tool!.level).strength})</span>` : `<span class="neg">${none}</span>`);
    extra = `<div class="meter">${icon('rod', '#5FA8D3')}<div><b>${tk(rod, 'No rod')} · ${tk(harp, 'No harpoon')}</b><small>Every few seconds you cast; a bite is a roll, and a better rod or harpoon (and level) lands bigger fish more often. Rods are made at Artificing and harpoons at Forging; the Exchange buys old tackle but does not sell it. Deep-sea and leviathan spots need a harpoon.</small></div></div>
      <div class="meter">${icon('bait', bait?.tint ?? '#B08968')}<div><b>Bait: ${bait ? `${bait.name} ×${fmt(n)}` : 'none'}</b><small>${bait ? (n ? bait.desc : 'You have run out. Buy or craft more, or choose another bait from the vault.') : 'Optional. Marsh Grubs raise bite chance, Silvered Spinners add extra fish, Pearl Lures also double the chance of rare finds. One bait is used for each fish landed. Choose one from the vault.'}</small></div>
      ${bait ? '<button class="btn" data-act="unbait">Remove</button>' : `<button class="btn" data-act="grubs" ${S.gc < 300 ? 'disabled' : ''}>Buy 100 grubs · 300 GC</button>`}</div>
      <div class="meter">${icon('rod', rig?.tint ?? '#7FB069')}<div><b>${rig ? `${rig.name} ${rigNote}` : 'No tackle rig'}</b><small>${rig ? rig.desc : 'Optional. Tackle Rigs are crafted at Artificing from Tide Pearls (rare, found while fishing from coastal spots on). One rig fits the rig slot and works on any rod or harpoon.'}</small></div></div>
      ${S.surge?.kind === 'frenzy' ? `<div class="meter surge">${icon('fish', '#38BDF8')}<div><b>Feeding Frenzy${S.surge.empowered ? ` — ${S.surge.casts} casts left` : ''}</b><small>${S.surge.empowered ? 'Every cast bites until the frenzy is over.' : `The water is boiling — ${clock(S.surge.ticks)} left. Seize it and your next ${5 + collectMods(S).frenzyCasts} casts all get a bite.`}</small></div>${S.surge.empowered ? '' : '<button class="btn cyan" data-act="surge">Seize the moment</button>'}</div>` : ''}`;
  }
  if (skill === 'runecrafting') {
    const pouch = S.toolbelt.pouch ? ITEMS[S.toolbelt.pouch] : null, b = runeBatch(S, collectMods(S)), cost = buyPrice('blank_runestone') * 1000;
    extra = `<div class="meter">${icon('pouch', pouch?.tint ?? '#B08968')}<div><b>${pouch ? pouch.name : 'No Runic Pouch'} · ${b} Blank Runestones per action</b><small>${fmt(count(S, 'blank_runestone'))} Blank Runestones in the vault. Mine them at a Runestone Vein (Quarrying), take them from magical creatures, or buy them. Runic Pouches are stitched with Artificing and raise the batch.</small></div>
      <button class="btn" data-act="buy" data-id="blank_runestone" data-qty="1000" ${S.gc < cost ? 'disabled' : ''}>Buy 1,000 · ${fmt(cost)} GC</button></div>`;
  }
  if (skill === 'soulbinding') extra = familiarMeter();
  if (skill === 'aethertech') { if (!skillUnlocked(S, skill)) return unlockTracker(skill); extra = chargeMeter(); }
  if (skill === 'provisioning') {
    const warm = S.warmth.ticks > 0;
    extra = `<div class="meter warm">${icon('flame')}<div><b>${warm ? 'The hearth is lit: +10% Provisioning XP and 5% less burning' : 'The hearth is cold'}</b><small>${warm ? `${clock(S.warmth.ticks)} of Warmth left.` : 'Burn logs with Pyromancy first. Cooking beside a fire gives +10% Provisioning XP and takes 5 points off every burn chance.'}${S.stats.burnt ? ` ${fmt(S.stats.burnt)} meal${S.stats.burnt === 1 ? '' : 's'} burnt so far.` : ''}</small></div></div>`;
  }
  if (skill === 'apothecary') {
    const sum = (f: (h: string) => string) => HERB_IDS.reduce((t, h) => t + count(S, f(h)), 0);
    const stepBox = (n: number, name: string, what: string, have: string) => `<div class="wf-step" data-step="${n}"><span class="wf-n">${n}</span><div><b>${name}</b><small>${what}</small><em>${have}</em></div></div>`;
    const buy = VESSELS.map(v => { const n = v.doses === 3 ? 500 : 100, cost = buyPrice(v.id) * n; return `<button class="btn" data-act="buy" data-id="${v.id}" data-qty="${n}" ${S.gc < cost ? 'disabled' : ''} title="${v.name}: ${v.doses} doses a mix. Also blown in Artificing from level ${v.artificing}.">Buy ${n} ${v.short}s · ${fmt(cost)} GC</button>`; }).join('');
    extra = `<div class="meter wf">${stepBox(1, 'Wash', 'Grimy herb → washed herb', fmt(sum(grimy)) + ' grimy')}<span class="arr">→</span>${stepBox(2, 'Infuse', 'Washed herb + its water vessel', `${fmt(sum(h => h))} washed · ${VESSELS.map(v => `${fmt(count(S, v.id))} ${v.short.replace(/ Vial| Flask/, '').toLowerCase()}`).join(' · ')}`)}<span class="arr">→</span>${stepBox(3, 'Mix', 'Infusion + secondary: 3, 4 or 6 doses', fmt(sum(unf)) + ' infusions')}
      <div class="rowb">${buy}</div></div>`;
  }
  if (skill === 'farming') { const n = S.ranch.plots.filter(ripe).length, used = S.ranch.plots.filter(Boolean).length;
    extra = `<div class="meter${n ? ' surge' : ''}">${icon('leaf', '#8FD694')}<div><b>Crop plots: ${used} of ${S.ranch.plots.length} planted${n ? ` · ${n} ripe` : ''}</b><small>Crops grow in real time, online or away. ${S.ranch.plots.length < PLOT_LEVELS.length ? `Next plot at Farming ${PLOT_LEVELS[S.ranch.plots.length]}.` : 'All six plots are open.'}</small></div><button class="btn${n ? ' gold' : ''}" data-act="group" data-id="Crop Plots">Open the plots</button></div>`; }
  // One place shows what is running: the sticky header (progress bar and Stop). The running recipe's own card is highlighted below.
  return sanctumNote(skill) + extra;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
function unlockTracker(skill: SkillId) {
  const req = SKILLS[skill].unlock!;
  const rows = Object.entries(req).map(([k, v]) => { const id = k as SkillId, L = lvl(S, id), done = L >= v!;
    return `<div class="task">${icon(SKILLS[id].icon, SKILLS[id].color)}<div><b>${SKILLS[id].name} ${Math.min(L, v!)} / ${v}${done ? ' <span class="ok">· ready</span>' : ''}</b>${bar(pct(S.skills[id].xp, XP_TABLE[v!]), done ? 'gd' : 'xpbar')}<small>${done ? 'Requirement met.' : `${fmt(XP_TABLE[v!] - S.skills[id].xp)} XP to go.`}</small></div></div>`; }).join('');
  const met = Object.entries(req).filter(([k, v]) => lvl(S, k as SkillId) >= v!).length;
  return `<div class="card"><h3>${icon('lock')}Elite skill: locked <small>${met} of ${Object.keys(req).length} requirements met</small></h3>
    <p>${SKILLS[skill].name} opens when all three of its parent skills reach level 60. The moment they do, a starter cache of components, an Aetheric Augmentor and Charge Cells lands in your vault.</p>${rows}</div>`;
}
function chargeMeter() {
  const ids = activeAugments(S), drain = drainPerTick(ids, collectMods(S)), cells = count(S, 'charge_cell');
  return `<div class="meter">${icon('cell', '#38BDF8')}<div><b>Aetheric Charge ${fmt(S.charge)} / ${fmt(CHARGE_CAP)}</b>${bar(pct(S.charge, CHARGE_CAP), 'famb')}
    <small>${ids.length ? `${ids.length} augmented item${ids.length > 1 ? 's' : ''} in use, draining ${drain.toFixed(1)} a tick: about ${dur(S.charge / drain * TICK_MS)} left in the pack, then ${cells} Charge Cell${cells === 1 ? '' : 's'} load themselves.` : `Nothing augmented is in use, so nothing is draining. ${cells} Charge Cell${cells === 1 ? '' : 's'} in the vault.`} With an empty pack augmented gear works as ordinary gear: no perks and no Item XP.</small></div>
    <button class="btn" data-act="use" data-id="charge_cell" ${cells && S.charge + 2000 <= CHARGE_CAP ? '' : 'disabled'}>Load a cell</button></div>`;
}
function augmentsTab() {
  const ids = new Set<string>(Object.keys(S.augments));
  for (const id of [...Object.values(S.equipment), ...Object.values(S.toolbelt), ...Object.keys(S.vault)]) if (id && augmentable(ITEMS[id])) ids.add(id);
  const worn = (id: string) => (Object.values(S.equipment).includes(id) ? 'worn' : Object.values(S.toolbelt).includes(id) ? 'on your toolbelt' : 'in the vault');
  const L = lvl(S, 'aethertech'), aug8 = count(S, 'aetheric_augmentor'), sip = count(S, 'aetheric_siphon');
  const list = [...ids].sort((a, b) => Number(!!S.augments[b]) - Number(!!S.augments[a]) || ITEMS[b].tier - ITEMS[a].tier || ITEMS[a].name.localeCompare(ITEMS[b].name));
  const cards = list.map(id => {
    const it = ITEMS[id], aug = S.augments[id];
    if (!aug) return `<div class="act"><div class="act-ic">${icon(it.icon, it.tint)}</div><div class="act-m"><div class="act-n">${it.name}<span class="lvl">tier ${it.tier}</span></div><div class="act-s dim">Not augmented · ${worn(id)}</div></div>
      <button class="btn gold" data-act="augment" data-id="${id}" ${aug8 ? '' : 'disabled title="Assemble an Aetheric Augmentor at the Workbench"'}>Augment</button></div>`;
    const lv = itemLevel(aug.xp), kind = perkKind(it), maxed = lv >= ITEM_MAX_LEVEL;
    const slots = [0, 1].map(i => { const g = aug.gizmos[i];
      const perks = PERK_LIST.filter(p => p.fits === kind).map(p => { const short = p.cost.find(c => count(S, c.item) < c.qty); const dup = aug.gizmos[1 - i]?.perk === p.id; const odds = rankOdds(L, p.ranks.length);
        return `<button class="pchip${g?.perk === p.id ? ' on' : ''}" aria-pressed="${g?.perk === p.id}" data-act="gizmo" data-id="${id}" data-slot="${i}" data-perk="${p.id}" ${L < p.level || short || dup ? 'disabled' : ''} title="${p.name}: ${p.ranks[0]} at rank I, ${p.ranks[p.ranks.length - 1]} at rank ${ROMAN[p.ranks.length]}. Costs ${p.cost.map(c => `${c.qty} ${ITEMS[c.item].name}`).join(', ')}. Rank odds now: ${odds.map((o, r) => `${ROMAN[r + 1]} ${Math.round(o * 100)}%`).join(', ')}.${L < p.level ? ` Needs Aethertech ${p.level}.` : short ? ` You are short of ${ITEMS[short.item].name}.` : dup ? ' Already in the other slot.' : ''}">${icon(p.icon)}${p.name}${L < p.level ? `<em>Lv ${p.level}</em>` : ''}</button>`; }).join('');
      return `<div class="phase"><div class="phase-h"><b>Gizmo slot ${i + 1}</b>${g ? `<span class="tag gold">${PERKS[g.perk].name} ${ROMAN[g.rank]}</span>` : '<small>empty</small>'}</div>${g ? `<div class="act-s">${PERKS[g.perk].ranks[g.rank - 1]}</div>` : ''}<div class="chips">${perks}</div></div>`; }).join('');
    return `<div class="boss" style="--c:${it.tint}"><div class="boss-h"><div class="mon-ic big">${icon(it.icon, it.tint)}<b>${lv}</b></div>
      <div class="mon-m"><h3>${it.name} <em>· Item Level ${lv} / ${ITEM_MAX_LEVEL}</em></h3>${bar(pct(aug.xp, ITEM_MAX_XP), maxed ? 'gd' : 'xpbar')}
        <div class="act-s">${maxed ? `Ready to siphon for <b>${fmt(SIPHON_XP[it.tier])}</b> Aethertech XP, or disassemble it for triple components.` : `${fmt(aug.xp)} / ${fmt(ITEM_MAX_XP)} Item XP · gains 1 a tick while ${it.tool ? 'you gather with it' : 'you fight wearing it'} · siphons for ${fmt(SIPHON_XP[it.tier])} XP at level 12`} · ${worn(id)}</div></div>
      <div class="mon-s"><button class="btn gold" data-act="siphon" data-id="${id}" ${maxed && sip ? '' : 'disabled'}>Siphon</button></div></div><div class="phases">${slots}</div></div>`;
  }).join('');
  return `<p class="note">Augment a tier 5+ weapon, cuirass, leg armour or tool with an Aetheric Augmentor. It then gains Item XP in use and holds two gizmo perks, rolled from components: your Aethertech level sets the odds of a higher rank. You hold <b>${aug8}</b> Augmentor${aug8 === 1 ? '' : 's'} and <b>${sip}</b> Siphon${sip === 1 ? '' : 's'}.
    <button class="btn" data-act="autosiphon" aria-pressed="${S.autoSiphon}">Auto-siphon at level 12: ${S.autoSiphon ? 'on' : 'off'}</button></p>${cards || '<p class="dim">You own nothing that can be augmented yet. Forge or craft tier 5 gear (Obsidian, Ironwood) or better.</p>'}`;
}
function machineTab() {
  const m = S.machine, L = lvl(S, 'aethertech'), speed = 1 + collectMods(S).machineSpeedPct / 100, perHour = 6000 / MACHINE_PERIOD * speed;
  const modes: [string, string, number, string][] = [['off', 'Off', 0, 'stop'], ['alchemy', 'Auto-Alchemist', MACHINE_LEVEL.alchemy, 'coins'], ['condense', 'Condenser', MACHINE_LEVEL.condense, 'parts']];
  const btns = modes.map(([id, n, req, ic]) => `<button class="btn${m.mode === id ? ' gold' : ''}" aria-pressed="${m.mode === id}" data-act="machine-mode" data-id="${id}" ${L < req ? 'disabled' : ''}>${icon(ic)}${n}${L < req ? ` · Lv ${req}` : ''}</button>`).join('');
  const hopper = m.item ? ITEMS[m.item] : null;
  const stock = Object.keys(S.vault).filter(id => machineAccepts(ITEMS[id]) && ITEMS[id].category !== 'component').sort((a, b) => ITEMS[b].value * S.vault[b] - ITEMS[a].value * S.vault[a]).slice(0, 18);
  const pay = hopper ? Math.max(1, Math.floor(hopper.value * ALCHEMY_RATE)) : 0;
  const junk = count(S, 'aetheric_junk');
  return `<div class="card"><h3>${icon('cog')}Workshop machine</h3><p>One machine runs in the background whatever else you are doing, including while you are away. It processes ${fmt(perHour)} items an hour.</p><div class="rowb">${btns}</div></div>
    <div class="grid two"><div class="card"><h3>${icon('coins', '#D4AF37')}Auto-Alchemist <small>Aethertech ${MACHINE_LEVEL.alchemy}</small></h3>
      <p>Turns one stack from your vault into Gold Crowns at ${Math.round(ALCHEMY_RATE * 100)}% of trade value, one item at a time. The Exchange sells at 130%, so nothing bought can be alchemised at a profit.</p>
      <p>${hopper ? `Hopper: <b>${hopper.name}</b> ×${fmt(count(S, hopper.id))} · ${fmt(pay)} GC each${m.mode === 'alchemy' ? ` · <b class="gd">${compact(pay * perHour)}</b> GC/hr while it lasts` : ''}` : 'Hopper: empty. Choose a stack below.'}</p>
      <div class="chips">${stock.map(id => `<button class="pchip${m.item === id ? ' on' : ''}" aria-pressed="${m.item === id}" data-act="machine-item" data-id="${id}" title="${ITEMS[id].name}: ${fmt(Math.max(1, Math.floor(ITEMS[id].value * ALCHEMY_RATE)))} GC each">${icon(ITEMS[id].icon, ITEMS[id].tint)}${ITEMS[id].name}<em>${compact(S.vault[id])}</em></button>`).join('') || '<span class="dim">No stackable goods in the vault.</span>'}</div></div>
    <div class="card"><h3>${icon('parts', '#C7D0D9')}Condenser <small>Aethertech ${MACHINE_LEVEL.condense}</small></h3>
      <p>Presses ${CONDENSE_JUNK} Aetheric Junk into one random common part. You hold <b>${fmt(junk)}</b> junk: ${fmt(Math.floor(junk / CONDENSE_JUNK))} parts' worth.</p>
      <p class="dim">${m.mode === 'condense' ? (junk >= CONDENSE_JUNK ? 'Condensing now.' : 'Waiting for more junk.') : 'Switch the machine to Condenser to start.'}</p></div></div>`;
}

function familiarMeter() {
  const f = S.familiar ? FAMILIARS[S.familiar.id] : null;
  if (!f) return `<div class="meter">${icon('paw', '#56CFE1')}<div><b>No familiar summoned</b><small>Bind a pouch, then summon it from the Familiars tab or the vault. One familiar is out at a time; it lasts 45 to 60 minutes and renews itself from spare pouches, even while you are away.</small></div></div>`;
  const stock = count(S, f.pouch);
  return `<div class="meter fam">${icon(f.icon, f.tint)}<div><b>${f.name} · ${clock(S.familiar!.ticks)} left</b>${bar(pct(S.familiar!.ticks, familiarTicks(S, f.id)), 'famb')}
    <small>${f.desc} ${S.familiarAuto ? (stock ? `Auto-renew is on: ${stock} spare pouch${stock === 1 ? '' : 'es'}.` : 'Auto-renew is on, but there are no spare pouches.') : 'Auto-renew is off.'}</small></div>
    <button class="btn" data-act="famauto" aria-pressed="${S.familiarAuto}">Auto-renew: ${S.familiarAuto ? 'on' : 'off'}</button><button class="btn stop" data-act="dismiss">Dismiss</button></div>`;
}
function familiarsTab() {
  const L = lvl(S, 'soulbinding');
  const rows = FAMILIAR_LIST.map(f => {
    const n = count(S, f.pouch), locked = L < f.level, on = S.familiar?.id === f.id;
    return `<div class="act${on ? ' on' : ''}${locked ? ' locked' : ''}"><div class="act-ic">${icon(f.icon, locked ? '#5B6068' : f.tint)}</div>
      <div class="act-m"><div class="act-n">${f.name}<span class="tag ${f.kind === 'combat' ? 'bad' : 'bonus'}">${f.kind === 'combat' ? 'Combat' : 'Skilling'}</span><span class="lvl">Lv ${f.level}</span></div>
        <div class="act-s">${f.desc}</div><div class="act-s dim">${f.minutes} minutes a pouch · ${n} pouch${n === 1 ? '' : 'es'} held${f.scroll ? ` · ${count(S, f.scroll.item)} ${f.scroll.name} Scrolls` : ''}</div></div>
      ${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<button class="btn stop" data-act="dismiss">Dismiss</button>` : `<button class="btn gold" data-act="summon" data-id="${f.pouch}" ${n ? '' : 'disabled title="Bind a pouch first"'}>Summon</button>`}</div>`;
  }).join('');
  return `<p class="note">Slain creatures drop Soul Charms; the Arcanist sells Spirit Shards at the Exchange. Bind them with a secondary ingredient under Pouches, then summon here. Combat familiars with a Scroll use it on their own once you arm the scroll in the Combat Arena.</p><div class="grid">${rows}</div>`;
}

function actionCard(def: ActionDefinition) {
  const a = S.activity;
  const on = a?.kind === 'skill' && a.actionId === def.id;
  const locked = lvl(S, def.skill) < def.level;
  const why = chainBlocker(S, def);
  const r = locked ? null : ratesFor(S, def);
  const flow = !locked && def.chain && def.group === 'Mix' ? chainRates(S, def) : null;
  let outs = (def.outputs ?? []).map(o => io(o.item, o.qty, false)).join('');
  if (def.salvage && !locked) { const p = salvagePreview(S, def), t = SALVAGE[def.salvage.profile];
    outs = `<span class="io">${def.salvage.rolls} rolls</span>${io(t.common, 1, false)}${io(t.uncommon, 1, false).replace('</span>', `<em>${Math.round(p.uncommon * 100)}%</em></span>`)}${p.rare > 0 ? io(t.rare, 1, false).replace('</span>', `<em>${(p.rare * 100).toFixed(0)}%</em></span>`) : ''}<span class="io short">junk ${Math.round(p.junk * 100)}%</span>`; }
  const ins = (def.inputs ?? []).map(i => io(i.item, i.qty, true)).join('');
  return `<div class="act${on ? ' on' : ''}${locked ? ' locked' : ''}">
    <div class="act-ic">${icon(def.icon, locked ? '#5B6068' : def.tint)}</div>
    <div class="act-m"><div class="act-n">${def.name}${def.mode === 'disassemble' ? `<span class="lvl">tier ${ITEMS[def.inputs![0].item].tier}</span>` : `<span class="lvl">Lv ${def.level}</span>`}</div>
      <div class="act-s">${locked ? `Unlocks at ${SKILLS[def.skill].name} ${def.level}` : `<span class="rt" data-k="xp"><b class="cy">${compact(flow ? flow.xpHr : r!.xpHr)}</b> XP/hr</span> · <span class="rt" data-k="items"><b>${fmt(Math.round(flow ? flow.perHour : r!.itemsHr))}</b> items/hr</span> · <span class="rt" data-k="gc"><b class="${r!.gcHr < 0 ? 'neg' : 'gd'}">${r!.gcHr < 0 ? '−' : ''}${compact(Math.abs(r!.gcHr))}</b> GC/hr</span> · <span class="rt" data-k="time">${def.mine ? mineLine(def, r!) : def.chop ? `${Math.round(chopChance(S, def, collectMods(S), false) * 100)}% chance a swing · ${r!.seconds.toFixed(1)} s a log` : `${r!.seconds.toFixed(1)} s`}, ${xpf(def.xp)} XP each</span>`}${def.multi && !locked ? (() => { const m = runeMult(S, def); return ` · <span class="ok">${m} rune${m > 1 ? 's' : ''} per stone</span>${m < def.multi!.max && def.level + m * def.multi!.every <= MAX_LEVEL ? `, ${m + 1} at level ${def.level + m * def.multi!.every}` : ''}`; })() : ''}${def.burn && !locked ? ` · <span class="${r!.burn > 0 ? 'neg' : 'ok'}">${r!.burn > 0 ? `burns ${(r!.burn * 100).toFixed(0)}%` : 'never burns'}</span>` : ''}${def.desc && !locked ? ` · ${def.desc}` : ''}</div>
      ${def.chop?.grove && !locked ? groveLine(def, on) : ''}${def.mine && !locked ? rockLine(def) : ''}
      ${flow ? `<div class="act-s dim">Rates are for the whole workflow, from grimy herbs${on && stepFor(S, def) !== def ? ` · <span class="cy">now: ${stepFor(S, def).name}</span>` : ''}</div>` : ''}
      ${!locked && (ins || outs) ? `<div class="ios">${ins}${ins && outs ? '<span class="arr">→</span>' : ''}${outs}</div>` : ''}</div>
    ${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<span class="tag gold running" title="Running. Stop it from the bar at the top.">${icon('clock')}Running${a.kind === 'skill' ? ` · ${a.done}` : ''}</span>` : `<button class="btn gold" data-act="start" data-id="${def.id}" ${why ? 'disabled title="' + why + '"' : ''}>${def.mode === 'gather' || def.mode === 'forage' || def.mode === 'excavate' ? 'Start' : def.mode === 'cook' ? 'Cook' : def.mode === 'imbue' ? 'Imbue' : def.mode === 'disassemble' ? 'Break down' : def.skill === 'soulbinding' ? 'Bind' : 'Make'}</button>`}</div>`;
}

/** A mining method's rate cell: swings an ore and seconds an ore. */
function mineLine(def: ActionDefinition, r: Rates) {
  const mods = collectMods(S);
  return `${(def.mine!.dur / Math.max(1e-9, mineHit(S, def, mods) * mineEff(def, mods))).toFixed(1)} swings an ore (${r.seconds.toFixed(1)} s)`;
}
/** A mining method's rock line: durability, hardness against penetration, shafts. */
function rockLine(def: ActionDefinition) {
  const mods = collectMods(S), m = def.mine!, q = mineParts(S, def, mods), pen = q.pick.pen + mods.minePen;
  return `<div class="act-s dim">Durability ${fmt(m.dur)} · hardness ${m.hard}${pen < m.hard ? ` <span class="neg">(your penetration ${pen}: −${Math.round((1 - q.pen) * 100)}% damage)</span>` : ''}${m.kind === 'shaft' ? ' · no stamina, no surges' : ''}</div>`;
}
/** Status of an ancient grove circuit: the tree being cut, regrowth, uptime and Heartwood. */
function groveLine(def: ActionDefinition, on: boolean) {
  const L = lvl(S, 'forestry'), n = groveTrees(L), gm = collectMods(S), R = groveRegrow(gm.groveRegrowPct), W = groveWindow(gm.groveWindowPct), st = S.gather.forestry.groves[def.id];
  const i = groveStanding(S, def), under = ACTIONS[def.chop!.grove!.understory];
  const regrowing = st ? st.trees.slice(0, n).filter(t => t.regrow > 0).map(t => t.regrow) : [];
  const now = !on ? '' : i < 0 ? `Cutting the ${under.name} understory · next grove tree in ${clock(Math.min(...regrowing))}` : `Grove tree ${i + 1} of ${n} · ${clock(W - (st?.trees[i].cut ?? 0))} left${regrowing.length ? ` · next regrows in ${clock(Math.min(...regrowing))}` : ''}`;
  return `<div class="act-s dim">${now ? `<span class="cy">${now}</span> · ` : ''}${n} grove tree${n > 1 ? 's' : ''} in the circuit${n < 3 ? ` (${n + 1} at Forestry ${FORESTRY.grove.circuit[n][0]})` : ''}, each cut ${clock(W)} then regrowing ${clock(R)}: grove trees ${Math.round(groveUptime(n, R, W) * 100)}% of the time, ${under.name} the rest · Heartwood 1 in ${Math.round(1 / (FORESTRY.grove.heartwoodChance * (1 + gm.heartwoodPct / 100)))} grove logs</div>`;
}

function relicPowers() {
  const slots = relicSlots(S);
  const rows = Object.values(RELIC_POWERS).map(r => {
    const got = S.relics.unlocked.includes(r.id), on = S.relics.slotted.includes(r.id);
    return `<div class="act${on ? ' on' : ''}${got ? '' : ' locked'}"><div class="act-ic">${icon(r.icon, got ? '#D4AF37' : '#5B6068')}</div>
      <div class="act-m"><div class="act-n">${r.name}</div><div class="act-s">${r.desc}</div><div class="act-s dim">${got ? 'Awakened' : `Dormant — restore the ${ITEMS[r.relic].name}`}</div></div>
      ${got ? `<button class="btn ${on ? '' : 'gold'}" data-act="${on ? 'unslot' : 'slot'}" data-id="${r.id}">${on ? 'Remove' : 'Slot'}</button>` : `<span class="lockic">${icon('lock')}</span>`}</div>`;
  }).join('');
  return `<p class="note">Up to three Relic Powers apply account-wide. You have <b>${slots}</b> of 3 slots (more at Relic Lore 30 and 60). ${S.relics.unlocked.length} of ${Object.keys(RELIC_POWERS).length} powers awakened.</p><div class="grid">${rows}</div>`;
}

/** A skill's upgrade shop (the Forester's Lodge): twelve permanent upgrades bought with Runic Tokens. */
function lodge(skill: SkillId) {
  const sh = shopOf(skill)!, tokens = Math.floor(S.runic.tokens), maxRanks = sh.upgrades.reduce((t, u) => t + u.max, 0);
  const num = (x: number) => String(Number(x.toFixed(2)));
  const cards = sh.upgrades.map(u => {
    const r = rankOf(S, u.id), e = u.effect, shown = (n: number) => `+${num(e.per * e.scale * n)}${e.unit} ${e.text}`, cost = nextCost(S, u.id), maxed = cost === null;
    const kind = e.kind === 'relative' ? 'relative increase' : 'additive';
    const buy = maxed ? `<span class="tag good">MAXED</span>`
      : `<button class="btn${tokens >= cost! ? ' gold' : ''}" data-act="upgrade" data-id="${u.id}" ${tokens >= cost! ? '' : 'disabled'} aria-label="${tokens >= cost! ? `Buy rank ${r + 1} of ${u.name} for ${cost} Runic Token${cost! > 1 ? 's' : ''}` : `${u.name}: needs ${cost} Runic Tokens, you have ${tokens}`}">${tokens >= cost! ? `Buy · ${cost} token${cost! > 1 ? 's' : ''}` : `Need ${cost! - tokens} more token${cost! - tokens > 1 ? 's' : ''}`}</button>`;
    return `<div class="act${r > 0 ? ' on' : ''}" data-upgrade="${u.id}"><div class="act-ic">${icon(r >= u.max ? 'sparkles' : SKILLS[skill].icon, r > 0 ? '#D4AF37' : SKILLS[skill].color)}</div>
      <div class="act-m"><div class="act-n">${u.name}<span class="lvl">Rank ${r} / ${u.max}</span></div>
      <div class="act-s">${u.desc} ${shown(1)} per rank <span class="dim">(${kind})</span>.</div>
      <div class="act-s dim">${r > 0 ? `Now: ${shown(r)}` : 'Not yet bought'}${maxed ? '' : ` · Next: ${shown(r + 1)}`}</div></div>
      ${buy}</div>`;
  }).join('');
  return `<div class="meter">${icon('gem', '#D4AF37')}<div><b>${sh.name}</b><small>Runic Tokens: <b data-tokens>${fmt(tokens)}</b> · ${ranksIn(S, skill)} of ${maxRanks} ranks bought · ${fmt(S.runic.earned)} earned in all. Upgrades are permanent and need no level. Tokens are found by training any skill, about one every two hours, and are spent in any shop.</small></div></div>
    <div class="grid">${cards}</div>`;
}

function milestones(skill: SkillId) {
  const rows = MILESTONES.filter(m => m.skill === skill).map(m => {
    const got = lvl(S, skill) >= m.level;
    return `<div class="act${got ? ' on' : ' locked'}"><div class="act-ic">${icon(m.cape ? 'cape' : 'sparkles', got ? '#D4AF37' : '#5B6068')}</div>
      <div class="act-m"><div class="act-n">${m.name}<span class="lvl">Lv ${m.level}</span></div><div class="act-s">${m.desc}</div><div class="act-s dim">${got ? 'Active' : `Unlocks at ${SKILLS[skill].name} ${m.level}`}</div></div>
      ${got ? '' : `<span class="lockic">${icon('lock')}</span>`}</div>`;
  }).join('');
  return `<p class="note">Milestones are permanent. Every skill's level 25, 50 and 75 milestone adds +4% XP in that skill; some carry a perk as well, and a level-99 skillcape perk is always on.</p><div class="grid">${rows}</div>`;
}

// ============================================================ combat
const COMBAT_TABS: [string, string][] = [['arena', 'Arena'], ['bestiary', 'Bestiary'], ['bosses', 'Bosses'], ['abilities', 'Abilities'], ['bounties', 'Bounty Board']];

function combatPace() {
  return COMBAT_SKILL_IDS.map(id => {
    const L = vlvl(S, id), xp = S.skills[id].xp, m = measuredRate(id), goal = L < MAX_LEVEL ? MAX_LEVEL : MAX_VIRTUAL;
    return `<div class="barrow">${icon(SKILLS[id].icon, SKILLS[id].color)}<b>${SKILLS[id].name}</b><span class="dim">${Math.min(L, MAX_LEVEL)}</span><span class="sp"></span>
      <span class="eta">${m && L < MAX_VIRTUAL ? `<span>${compact(m)} XP/hr</span><span>next level <b>${eta((XP_TABLE[L + 1] - xp) / m)}</b></span><span><b>${eta((XP_TABLE[goal] - xp) / m)}</b> to ${goal}</span>` : '<span class="dim">not training</span>'}</span></div>`;
  }).join('') + '<p class="dim">Measured over your last few minutes of fighting. Time to 99 assumes this pace; stronger creatures and gear shorten it.</p>';
}

function headCombat() {
  const st = playerStats(S);
  return `<div class="hd"><div class="hd-ic" style="--c:#E5484D">${icon('d20', '#E5484D')}</div>
    <div class="hd-t"><h1>Combat Arena</h1><p>Every attack is <b>1d20 + proficiency + modifier + weapon bonus</b> against Armour Class. Natural 20s crit, natural 1s fumble. Melee beats ranged, ranged beats magic, magic beats melee.</p></div>
    <div class="hd-lv"><div class="num">${combatLevel(S)}<small>combat level</small></div><div class="sub">${st.weaponName} · ${styleChip(st.style)}</div></div></div>`;
}

function triText(mode: number, good: string, bad: string) {
  return mode > 0 ? `<span class="tri adv">▲ ${good}</span>` : mode < 0 ? `<span class="tri dis">▼ ${bad}</span>` : '';
}

function arenaLive() {
  const a = S.activity?.kind === 'combat' ? S.activity : null;
  const st = playerStats(S);
  const fam = S.familiar ? FAMILIARS[S.familiar.id] : null;
  const buffs = (fam ? `<span class="buff ability" title="Familiar: ${fam.desc}">${icon(fam.icon, fam.tint)}${fam.name}<em>${clock(S.familiar!.ticks)}</em></span>` : '') +
    S.buffs.map(b => { const d = BUFFS[b.id]; return `<span class="buff ${d.kind}" title="${d.desc}">${icon(d.icon, d.tint)}${d.name}<em>${clock(b.ticks)}</em></span>`; }).join('');
  const ammo = st.weapon.usesAmmo ? `<div><span>Arrows</span><b class="${st.ammoOk ? '' : 'neg'}">${st.ammoId ? fmt(count(S, st.ammoId)) : 'none'}</b></div>` : '';
  const you = `<div class="cbt you"><div class="cbt-h">${icon(SKILLS[st.accSkill].icon, SKILLS[st.accSkill].color)}<div><b>You</b><small>${st.weaponName}</small></div>${styleChip(st.style)}</div>
    ${bar(pct(S.hp, st.maxHp), 'hp', `${fmt(Math.max(0, S.hp))} / ${fmt(st.maxHp)} HP`)}
    ${bar(pct(S.focus, FOCUS_MAX), 'focus', `${Math.floor(S.focus)} Focus`)}
    <div class="stats"><div title="10 + Bulwark modifier + armour"><span>AC</span><b>${st.ac}</b></div>
      <div title="Proficiency ${sign(st.prof)} (${SKILLS[st.accSkill].name}) + modifier ${sign(st.mod)} (${SKILLS[st.powSkill].name}) + weapon ${sign(st.weapon.bonus)} + other bonuses"><span>To hit</span><b>d20${sign(st.toHit)}</b></div>
      <div><span>Damage</span><b>${diceText(st.weapon.dice, st.dmgBonus)}</b></div><div title="Extra attacks at level 30 and 70"><span>Attacks</span><b>×${st.attacks}</b></div>
      <div><span>Crit on</span><b>${st.critOn}${st.critOn < 20 ? '–20' : ''}</b></div><div title="Fortitude / Reflex / Will"><span>Saves</span><b>${sign(st.saves.fortitude)} ${sign(st.saves.reflex)} ${sign(st.saves.will)}</b></div>${ammo}</div>
    ${buffs ? `<div class="buffs">${buffs}</div>` : ''}</div>`;

  let foe: string;
  if (a) {
    const mon = MONSTERS[a.monsterId], en = enemyNow(mon, a);
    const tel = a.telegraph ? mon.boss!.phases[a.phase].specials.find(x => x.id === a.telegraph!.id) : null;
    foe = `<div class="cbt foe${a.respawn > 0 ? ' gone' : ''}">${mon.boss ? banner(headerArt(mon.id), icon(mon.icon, mon.tint), true) : ''}<div class="cbt-h"><span class="mon-ic${mon.boss ? ' fr-pinnacle' : ''}" role="img" aria-label="${mon.name}, level ${mon.level}" data-insp="mon:${mon.id}:open">${icon(mon.icon, mon.tint)}${pic(entityArt(mon), true)}</span><div><b>${a.superior ? '<span class="gd">Superior</span> ' : ''}${mon.name}</b><small>${mon.boss ? mon.boss.title + ' · ' : ''}${a.superior ? `Elite · ${SUPERIOR.reward}× XP and loot · ` : ''}Level ${mon.level}${en.phaseName ? ` · Phase ${a.phase + 1}: ${en.phaseName}` : ''}</small></div>${styleChip(en.style)}</div>
      ${bar(a.respawn > 0 ? 0 : pct(a.enemyHp, enemyMaxHp(mon, a)), 'hp foe', a.respawn > 0 ? 'Seeking the next one…' : `${fmt(a.enemyHp)} / ${fmt(enemyMaxHp(mon, a))} HP`)}
      <div class="bar thin"><i data-prog="turn"></i></div>
      <div class="stats"><div><span>AC</span><b>${en.ac}</b></div><div><span>To hit</span><b>d20${sign(en.toHit)}</b></div><div><span>Damage</span><b>${diceText(en.damage, en.damage.bonus)}${en.attacks > 1 ? ' ×' + en.attacks : ''}</b></div><div><span>Slain</span><b>${a.kills}</b></div></div>
      <div class="tris">${triText(triangle(st.style, en.style), `Your ${STYLE_NAME[st.style].toLowerCase()} attacks have advantage`, `Your ${STYLE_NAME[st.style].toLowerCase()} attacks have disadvantage`)}
        ${triText(-triangle(en.style, st.armorStyle), 'Its attacks have disadvantage against your armour', 'Its attacks have advantage against your armour')}</div>
      ${tel ? `<div class="telegraph">${icon('warn')}<div><b>${tel.name}</b> in ${a.telegraph!.turns} turn${a.telegraph!.turns > 1 ? 's' : ''} — ${diceText(tel.damage, tel.damage.bonus)} ${tel.damageType}, ${tel.save} DC ${tel.dc}</div></div>` : ''}</div>`;
  } else {
    foe = `<div class="cbt foe empty">${icon('skull')}<b>No opponent</b><small>Pick a creature from the Bestiary, or challenge a boss.</small><button class="btn gold" data-act="ctab" data-id="bestiary">Open the Bestiary</button></div>`;
  }

  const slots = [];
  for (let i = 0; i < BAR_SLOTS; i++) {
    const ab = ABILITIES[S.combat.bar[i]];
    if (!ab) { slots.push(`<button class="slot empty" data-act="ctab" data-id="abilities" title="Empty slot — add an ability">+</button>`); continue; }
    const cd = a?.cooldowns[ab.id] ?? 0;
    const wrong = ab.style !== 'any' && ab.style !== st.style;
    const ready = !wrong && cd <= 0 && abilityReady(S, a, st, ab);
    const dry = (ab.runes ?? []).some(r => count(S, r.item) < r.qty);
    slots.push(`<div class="slot ${ab.slot}${wrong ? ' wrong' : ''}${ready ? ' ready' : ''}${dry ? ' dry' : ''}" title="${ab.name} (${ab.slot === 'bonus' ? 'Bonus Action' : 'Action'}): ${ab.desc}${ab.runes ? ' Costs ' + runeText(ab, false) + '.' : ''}${wrong ? ' — needs a ' + ab.style + ' weapon' : ''}${dry ? ' — out of runes' : ''}">
      ${icon(ab.icon)}<span>${ab.name}</span>${cd > 0 ? `<b class="cd">${cd}</b>` : ''}${ab.focusCost ? `<em>${ab.focusCost}</em>` : ''}${ab.runes ? `<i class="rn">${icon('rune')}</i>` : ''}</div>`);
  }
  return `<div class="arena">${you}<div class="vs">${icon('d20')}<span>vs</span></div>${foe}</div>
    <div class="revo"><div class="revo-h"><b>Revolution bar</b><small>Each 2.4 s turn fires the first ready Bonus Action, then the first ready Action. Nothing ready: a basic attack, +10 Focus.</small></div><div class="slots">${slots.join('')}</div></div>`;
}

/** "2 Ember Rune, 1 Sunfire Rune"; with `have`, also what you hold, in red when short. */
function runeText(ab: { runes?: { item: string; qty: number }[] }, have = true) {
  return (ab.runes ?? []).map(r => (have
    ? `<span class="${count(S, r.item) < r.qty ? 'neg' : ''}">${r.qty} ${ITEMS[r.item].name} (${compact(count(S, r.item))} held)</span>`
    : `${r.qty} ${ITEMS[r.item].name}`)).join(', ');
}

function rLog() {
  if (S.view !== 'combat' || ui.combatTab !== 'arena') return '';
  return `<div class="log-h"><b>${icon('d20')}Roll log</b><small>newest first</small></div><div class="log">${ui.log.length ? ui.log.map(l => `<div class="ln l-${l.cls}">${l.html}</div>`).join('') : '<div class="ln l-sys">Attack rolls, damage dice, saves and loot appear here.</div>'}</div>`;
}

function arenaBody() {
  const c = S.combat;
  let foodHp = 0; const foods: string[] = [];
  for (const id in S.vault) if (ITEMS[id].food && !ITEMS[id].food!.buff) { foodHp += foodHeal(ITEMS[id].food!, playerStats(S).maxHp) * S.vault[id]; foods.push(`${fmt(S.vault[id])}× ${ITEMS[id].name}`); }
  const potions = ITEM_LIST.filter(i => (i.potion || i.food?.buff || i.category === 'scroll') && (count(S, i.id) > 0 || c.autoPotions.includes(i.id)));
  const sel = (key: string, cur: string, opts: [string, string][]) => `<select data-inp="${key}" id="sel-${key}">${opts.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<div class="grid three">
    <div class="card"><h3>${icon('food')}Auto-eat</h3>
      <label class="rng" for="rng-eat">Eat when HP falls below <b id="lbl-eat">${c.autoEatPct}%</b></label><input id="rng-eat" type="range" min="0" max="90" step="5" value="${c.autoEatPct}" data-inp="eat">
      <p class="${foodHp ? '' : 'neg'}">${foodHp ? `${foods.join(', ')} — ${fmt(foodHp)} HP in the vault.` : 'No rations in the vault. Cook your catch with Provisioning, or buy provisions at the Astral Exchange.'}</p></div>
    <div class="card"><h3>${icon('stone')}Teleport Stone</h3>
      <label class="chk"><input type="checkbox" id="chk-tele" data-inp="tele" ${c.useTeleport ? 'checked' : ''}>Escape when HP falls below <b id="lbl-telepct">${c.teleportPct}%</b></label><input id="rng-telepct" type="range" min="5" max="60" step="5" value="${c.teleportPct}" data-inp="telepct" aria-label="Teleport threshold">
      <p class="${count(S, 'teleport_stone') ? '' : 'neg'}">${count(S, 'teleport_stone')} stone${count(S, 'teleport_stone') === 1 ? '' : 's'} held. If you die, the Gravewarden charges 10% of your worn gear's value — and keeps your best item if you cannot pay.</p></div>
    <div class="card"><h3>${icon('chevrons')}Training focus</h3>
      <label class="row" for="sel-trainMelee">Melee XP ${sel('trainMelee', c.trainMelee, [['balanced', 'Balanced'], ['vanguard', 'Vanguard'], ['might', 'Might'], ['bulwark', 'Bulwark'], ['vitality', 'Vitality']])}</label>
      <label class="row" for="sel-trainRanged">Ranged XP ${sel('trainRanged', c.trainRanged, [['marksmanship', 'Marksmanship'], ['split', 'Split with Bulwark'], ['bulwark', 'Bulwark'], ['vitality', 'Vitality']])}</label>
      <label class="row" for="sel-trainMagic">Magic XP ${sel('trainMagic', c.trainMagic, [['arcana', 'Arcana'], ['split', 'Split with Bulwark'], ['bulwark', 'Bulwark'], ['vitality', 'Vitality']])}</label>
      <p>Vitality earns a third on top of the skill you train, or everything if you make it the focus.</p></div>
    <div class="card pace"><h3>${icon('clock')}Training pace</h3>${combatPace()}</div>
    </div>
    <div class="card"><h3>${icon('flask')}Auto-consume: draughts, Feasts and armed scrolls</h3>${potions.length ? `<div class="chips">${potions.map(p => `<button class="pchip${c.autoPotions.includes(p.id) ? ' on' : ''}" aria-pressed="${c.autoPotions.includes(p.id)}" data-act="potion" data-id="${p.id}" title="${p.desc}">${icon(p.icon, p.tint)}${p.name}<em>${count(S, p.id)}</em></button>`).join('')}</div><p>Selected draughts and Feasts are taken in a fight whenever their effect runs out; one Feast buff at a time. A selected Ward Scroll is armed and triggers on its own. A selected Familiar Scroll is used by its familiar about every 20 turns.</p>` : '<p>Brew draughts (Apothecary), cook Feasts (Provisioning), scribe Ward Scrolls (Runecrafting) or bind Familiar Scrolls (Soulbinding), then toggle them here.</p>'}</div>`;
}

const chanceText = (c: number) => (c >= 1 ? 'always' : +(c * 100).toFixed(1) + '%');
function dropChips(mon: CombatEntity) {
  return mon.drops.map(d => `<span class="dchip" data-insp="item:${d.item}">${icon(ITEMS[d.item].icon, ITEMS[d.item].tint)}${ITEMS[d.item].name}<em>${chanceText(d.chance)}</em></span>`).join('');
}
function monCard(mon: CombatEntity) {
  const st = playerStats(S);
  const locked = lvl(S, 'bounty') < mon.bountyLevel;
  const a = S.activity;
  const on = a?.kind === 'combat' && a.monsterId === mon.id;
  const task = S.bountyTask?.monsterId === mon.id;
  return `<div class="mon${on ? ' on' : ''}${locked ? ' locked' : ''}">
    <div class="mon-ic" role="img" aria-label="${mon.name}, level ${mon.level}" data-insp="mon:${mon.id}:open">${icon(mon.icon, mon.tint)}${pic(entityArt(mon))}<b>${mon.level}</b></div>
    <div class="mon-m"><div class="act-n">${mon.name}${styleChip(mon.style)}${task ? '<span class="tag gold">Bounty</span>' : ''}${mon.bountyLevel > 1 ? `<span class="tag${locked ? ' bad' : ''}">Bounty Hunting ${mon.bountyLevel}</span>` : ''}</div>
      <div class="act-s">${mon.zone} · AC ${mon.ac} · ${fmt(mon.maxHp)} HP · d20${sign(mon.toHit)} · ${diceText(mon.damage, mon.damage.bonus)}${mon.damageType !== 'physical' ? ' ' + mon.damageType : ''} · ${fmt(mon.xp)} XP</div>
      <div class="act-s dim">${mon.desc}</div>
      <div class="tris">${triText(triangle(st.style, mon.style), 'Advantage with your ' + STYLE_NAME[st.style].toLowerCase() + ' weapon', 'Disadvantage with your ' + STYLE_NAME[st.style].toLowerCase() + ' weapon')}</div>
      <div class="drops">${dropChips(mon)}</div></div>
    <div class="mon-s"><small>${fmt(S.stats.kills[mon.id] ?? 0)} slain${info(`mon:${mon.id}:open`, mon.name)}</small>${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<button class="btn stop" data-act="stop">Flee</button>` : `<button class="btn gold" data-act="fight" data-id="${mon.id}">Fight</button>`}</div></div>`;
}
function bossCard(mon: CombatEntity) {
  const st = playerStats(S), b = mon.boss!;
  const a = S.activity;
  const on = a?.kind === 'combat' && a.monsterId === mon.id;
  const phases = b.phases.map((p, i) => `<div class="phase"><div class="phase-h"><b>Phase ${i + 1} · ${p.name}</b><small>${i ? `at ${p.atHpPct}% HP` : 'opening'}</small>${styleChip(p.style)}</div>
    <div class="act-s">AC ${p.ac} · d20${sign(p.toHit)} · ${diceText(p.damage, p.damage.bonus)} ${p.damageType}${p.attacks > 1 ? ` ×${p.attacks}` : ''}</div>
    ${p.specials.map(sp => { const res = st.resist[sp.damageType]; const gear = (sp.mitigations ?? []).map(m => `<span class="ctr${(m.kind === 'shieldTier' ? st.shieldTier : st.armorTier) >= m.min ? ' ok' : ''}">${m.label} −${Math.round((1 - m.mult) * 100)}%</span>`).join('');
      return `<div class="special">${icon('warn')}<div><b>${sp.name}</b> every ${sp.every} turns, telegraphed ${sp.telegraphTurns} turn${sp.telegraphTurns > 1 ? 's' : ''} ahead: <b>${diceText(sp.damage, sp.damage.bonus)}</b> ${sp.damageType}. ${sp.save[0].toUpperCase() + sp.save.slice(1)} save DC ${sp.dc} for half (yours: ${sign(st.saves[sp.save])}).${sp.inflicts ? ` Failing ${BUFFS[sp.inflicts.buff].name.toLowerCase()}s you.` : ''}
        <div class="ctrs"><span class="ctr${res > 0 ? ' ok' : ''}">${sp.damageType} resistance ${res > 0 ? Math.round(res * 100) + '%' : 'none'}</span>${gear}</div></div></div>`; }).join('')}</div>`).join('');
  const engaged = (S.stats.kills[mon.id] ?? 0) > 0;
  return `<div class="boss${on ? ' on' : ''}" style="--c:${mon.tint}">${banner(headerArt(mon.id), icon(mon.icon, mon.tint), false, `mon:${mon.id}`)}
    <div class="boss-h"><div class="mon-ic big fr-pinnacle" role="img" aria-label="${mon.name}, level ${mon.level}" data-insp="mon:${mon.id}">${icon(mon.icon, mon.tint)}${pic(entityArt(mon))}<b>${mon.level}</b></div>
      <div class="mon-m"><h3>${mon.name}, <em>${b.title}</em></h3><div class="act-s dim">${mon.desc}</div>
        <div class="act-s">${fmt(mon.maxHp)} HP · ${fmt(mon.xp)} XP · Recommended: ${b.recommended}</div></div>
      <div class="mon-s"><small>${info(`mon:${mon.id}`, mon.name)}${fmt(S.stats.kills[mon.id] ?? 0)} kills · ${count(S, b.trophy) ? icon('trophy', '#D4AF37') + ' trophy won' : 'no trophy yet'}</small>${on ? `<button class="btn stop" data-act="stop">Flee</button>` : `<button class="btn gold" data-act="fight" data-id="${mon.id}">Challenge</button>`}</div></div>
    ${engaged ? `<div class="phases">${phases}</div>` : `<p class="note">Scouted only. Its phases, saves and specials are written into the Bestiary once you have beaten it${b.legendary ? '; it is said to shrug off spells' : ''}. Go by the recommendation above.</p>`}</div>`;
}

function abilitiesTab() {
  const st = playerStats(S);
  const barHtml = S.combat.bar.map((id, i) => { const ab = ABILITIES[id];
    return `<div class="barrow"><span class="ord">${i + 1}</span>${icon(ab.icon)}<b>${ab.name}</b><span class="tag ${ab.slot}">${ab.slot === 'bonus' ? 'Bonus Action' : 'Action'}</span>
      <span class="sp"></span><button class="mini" data-act="barmove" data-id="${id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${ab.name} earlier">${icon('up')}</button><button class="mini" data-act="barmove" data-id="${id}" data-dir="1" ${i === S.combat.bar.length - 1 ? 'disabled' : ''} aria-label="Move ${ab.name} later">${icon('down')}</button><button class="mini" data-act="bar" data-id="${id}" aria-label="Remove ${ab.name}">${icon('x')}</button></div>`; }).join('');
  const sect = (style: string, title: string) => `<h3 class="sect">${title}</h3><div class="grid">` + ABILITY_LIST.filter(a => a.style === style).map(ab => {
    const got = abilityUnlocked(S, ab), on = S.combat.bar.includes(ab.id);
    return `<div class="act${on ? ' on' : ''}${got ? '' : ' locked'}"><div class="act-ic">${icon(ab.icon, got ? SKILLS[ab.reqSkill].color : '#5B6068')}</div>
      <div class="act-m"><div class="act-n">${ab.name}<span class="tag ${ab.slot}">${ab.slot === 'bonus' ? 'Bonus Action' : 'Action'}</span><span class="lvl">${SKILLS[ab.reqSkill].name} ${ab.level}</span></div>
        <div class="act-s">${ab.desc}</div><div class="act-s dim">Cooldown ${ab.cooldown} turns${ab.focusCost ? ` · ${ab.focusCost} Focus` : ''}${ab.requires ? ' · shield' : ''}${ab.runes ? ` · runes: ${runeText(ab)}` : ''}</div></div>
      ${got ? `<button class="btn ${on ? '' : 'gold'}" data-act="bar" data-id="${ab.id}">${on ? 'Remove' : 'Add'}</button>` : `<span class="lockic">${icon('lock')}</span>`}</div>`; }).join('') + '</div>';
  return `<div class="card"><h3>${icon('d20')}Your Revolution bar <small>${S.combat.bar.length} / ${BAR_SLOTS}</small></h3>
      <p>Order is priority. You are wielding a <b>${STYLE_NAME[st.style].toLowerCase()}</b> weapon; abilities of other styles wait on the bar until you swap.</p>
      ${barHtml || '<p class="dim">The bar is empty. You will only make basic attacks.</p>'}<button class="btn" data-act="barauto" title="Refill the Revolution bar${kc('revo')}">Fill with my best ${STYLE_NAME[st.style].toLowerCase()} abilities</button></div>
    ${sect('any', 'Any weapon')}${sect('melee', 'Melee')}${sect('ranged', 'Ranged')}${sect('magic', 'Magic')}`;
}

function bountiesTab() {
  const t = S.bountyTask, x = xpProgress('bounty');
  const mon = t ? MONSTERS[t.monsterId] : null;
  const a = S.activity;
  return `<div class="grid two"><div class="card"><h3>${icon('skull', '#B48EAD')}Bounty Hunting <small>level ${Math.min(x.L, 99)}</small></h3>${bar(x.p, 'xpbar')}${etaLine('bounty')}
      ${t && mon ? `<div class="task">${icon(mon.icon, mon.tint)}<div><b>${t.total}× ${mon.name}</b><small>${t.total - t.remaining} of ${t.total} slain · ${fmt(mon.bountyXp)} Bounty XP each</small>${bar(pct(t.total - t.remaining, t.total), 'gd')}</div></div>
        <div class="rowb">${a?.kind === 'combat' && a.monsterId === mon.id ? '<span class="dim">Hunting now…</span>' : `<button class="btn gold" data-act="fight" data-id="${mon.id}">Hunt ${mon.name}</button>`}<button class="btn" data-act="bounty-drop">Abandon</button></div>`
        : `<p>The board posts a contract matched to your combat level. Kills on contract pay Bounty XP; finishing one pays Bounty Marks and a purse of Gold Crowns.</p><div class="rowb"><button class="btn gold" data-act="bounty-get">Take a contract</button></div>`}
      <button class="btn" data-act="bounty-auto" aria-pressed="${S.combat.bountyAuto}" title="Take the next contract the moment one is finished and carry the fight to it. Works while you are away.">Standing contracts: ${S.combat.bountyAuto ? 'on' : 'off'}</button>
      <p class="dim">${S.stats.tasksDone} contracts completed.</p></div>
    <div class="card"><h3>${icon('coins', '#D4AF37')}Bounty rewards <small>${fmt(Math.floor(S.bountyMarks))} Marks</small></h3>
      ${REWARDS.map(r => `<div class="barrow">${tile(r.item)}<b>${r.qty > 1 ? r.qty + '× ' : ''}${ITEMS[r.item].name}</b><span class="sp"></span><button class="btn" data-act="reward" data-id="${r.id}" ${S.bountyMarks < r.marks ? 'disabled' : ''}>${r.marks} Marks</button></div>`).join('')}</div></div>
    <h3 class="sect">Creatures that need a hunter's training</h3><div class="grid">${CREATURES.filter(m => m.bountyLevel > 1).map(bestCard).join('')}</div>`;
}

// ============================================================ exchange
function exchange() {
  if (ui.exTab === 'buy') {
    return `<p class="note">The Exchange sells raw goods and provisions at a 30% premium over their trade value. Crafted goods are worth only slightly more than their parts, so the profit is in gathering, hunting and restoring — not flipping.</p><div class="grid">` +
      ITEM_LIST.filter(canBuy).sort((a, b) => a.tab.localeCompare(b.tab) || a.category.localeCompare(b.category) || a.value - b.value).map(i => { const p = buyPrice(i.id);
        return `<div class="act"><div class="act-ic">${icon(i.icon, i.tint)}</div><div class="act-m"><div class="act-n">${i.name}</div><div class="act-s"><b class="gd">${fmt(p)}</b> GC each · you have ${fmt(count(S, i.id))}${i.food ? ` · heals ${i.food.heal}` : ''}</div></div>
          <div class="qty">${[1, 10, 100].map(q => `<button class="btn" data-act="buy" data-id="${i.id}" data-qty="${q}" ${S.gc < p * q ? 'disabled' : ''}>${q}</button>`).join('')}</div></div>`; }).join('') + '</div>';
  }
  const rows = Object.keys(S.vault).map(id => ({ id, total: sellPrice(S, id) * S.vault[id] })).sort((a, b) => b.total - a.total);
  return `<p class="note">Sell anything in your vault at its trade value. Your vault is worth <b class="gd">${fmt(rows.reduce((t, r) => t + r.total, 0))}</b> GC.</p><div class="grid">` +
    rows.map(r => `<div class="act"><div class="act-ic">${icon(ITEMS[r.id].icon, ITEMS[r.id].tint)}</div><div class="act-m"><div class="act-n">${ITEMS[r.id].name}<span class="lvl">×${fmt(S.vault[r.id])}</span></div><div class="act-s"><b class="gd">${fmt(sellPrice(S, r.id))}</b> GC each · ${fmt(r.total)} for the stack</div></div>
      <div class="qty"><button class="btn" data-act="sell" data-id="${r.id}" data-qty="1">1</button><button class="btn" data-act="sell" data-id="${r.id}" data-qty="all">All</button></div></div>`).join('') + '</div>';
}

// ============================================================ bestiary + codex
const WEAK_TO: Record<CombatStyle, CombatStyle> = { melee: 'magic', ranged: 'melee', magic: 'ranged' };
const killsOf = (id: string) => S.stats.kills[id] ?? 0;
function bestiaryFilters() {
  const f = ui.bf, opt = (v: string, t: string, cur: string) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  return `<div class="bf"><input type="search" id="bf-q" data-inp="bf-q" placeholder="Search ${BESTIARY.length} entries" aria-label="Search the Bestiary" value="${f.q.replace(/"/g, '&quot;')}" autocomplete="off">
    <select data-inp="bf-realm" id="bf-realm" aria-label="Realm">${opt('all', 'All realms', f.realm)}${REALMS.map(r => opt(r.id, `${r.short} (${r.levels[0]}–${r.levels[1]})`, f.realm)).join('')}</select>
    <select data-inp="bf-style" id="bf-style" aria-label="Combat style">${opt('all', 'Any style', f.style)}${(['melee', 'ranged', 'magic'] as CombatStyle[]).map(st => opt(st, STYLE_NAME[st], f.style)).join('')}</select>
    <select data-inp="bf-intel" id="bf-intel" aria-label="Intel rank">${opt('all', 'Any intel rank', f.intel)}${INTEL.map((r, i) => opt(String(i), r.name, f.intel)).join('')}${opt('boss', 'Bosses only', f.intel)}</select></div>`;
}
function bestiaryList() {
  const f = ui.bf, q = f.q.trim().toLowerCase();
  const list = BESTIARY.filter(m => (f.realm === 'all' || m.realm === f.realm) && (f.style === 'all' || m.style === f.style)
    && (f.intel === 'all' || (f.intel === 'boss' ? !!m.boss : intelRank(killsOf(m.id)) === Number(f.intel)))
    && (!q || m.name.toLowerCase().includes(q) || FAMILIES[m.family].name.toLowerCase().includes(q) || REALM[m.realm].name.toLowerCase().includes(q)));
  const ranks = INTEL.map((r, i) => `${r.name} ${BESTIARY.filter(m => intelRank(killsOf(m.id)) === i).length}`).join(' · ');
  return `<p class="note"><b>${list.length}</b> of ${BESTIARY.length} entries. ${ranks}. Intel grows with kills: ${INTEL.slice(1).map(r => `${r.name} at ${r.kills} (${r.shows.toLowerCase()})`).join('; ')}.</p>
    <div class="grid">${list.map(bestCard).join('') || '<p class="dim">Nothing in the Bestiary matches those filters.</p>'}</div>`;
}
function bestCard(mon: CombatEntity) {
  const k = killsOf(mon.id), rank = intelRank(k), realm = REALM[mon.realm], st = playerStats(S);
  const locked = lvl(S, 'bounty') < mon.bountyLevel, a = S.activity, on = a?.kind === 'combat' && a.monsterId === mon.id;
  const next = INTEL[rank + 1];
  let intel = `<div class="act-s dim">Defeat one to record its HP, Armour Class, attacks and saves.</div>`;
  if (rank >= 1) {
    intel = `<div class="act-s">${fmt(mon.maxHp)} HP · AC ${mon.ac} · d20${sign(mon.toHit)} · ${diceText(mon.damage, mon.damage.bonus)}${mon.damageType !== 'physical' ? ' ' + mon.damageType : ''} · saves Fort ${sign(mon.saves.fortitude)} Ref ${sign(mon.saves.reflex)} Will ${sign(mon.saves.will)}</div>`
      + (mon.boss ? `<div class="act-s">${mon.boss.phases.map((p, i) => `<b>P${i + 1} ${p.name}</b>${i ? ` at ${p.atHpPct}%` : ''}: ${p.specials.map(sp => `${sp.name} (${sp.damageType}, ${sp.save} DC ${sp.dc})`).join(', ')}`).join(' · ')}${mon.boss.legendary ? ` · Legendary Resistance ×${mon.boss.legendary}` : ''}</div>` : '');
    intel += rank >= 2
      ? `<div class="drops">${mon.drops.map(d => `<span class="dchip${logged(S, d.item) ? ' got' : ''}" data-insp="item:${d.item}">${icon(ITEMS[d.item].icon, ITEMS[d.item].tint)}${ITEMS[d.item].name}${d.max > 1 ? ` ×${d.min === d.max ? d.min : d.min + '–' + d.max}` : ''}<em>${oddsText(d.chance)}</em>${logged(S, d.item) ? '<i>✓</i>' : ''}</span>`).join('')}</div>`
      : `<div class="act-s dim">Drop table and exact odds at ${INTEL[2].kills} kills.</div>`;
  }
  return `<div class="mon best${on ? ' on' : ''}${locked ? ' locked' : ''}" data-mon="${mon.id}">
    <div class="mon-ic${mon.boss ? ' fr-pinnacle' : ''}" role="img" aria-label="${mon.name}, level ${mon.level}" data-insp="mon:${mon.id}">${icon(mon.icon, mon.tint)}${pic(entityArt(mon))}<b>${mon.level}</b></div>
    <div class="mon-m"><div class="act-n">${mon.name}${styleChip(mon.style)}<span class="tag intel r${rank}">${INTEL[rank].name}</span>${mon.boss ? '<span class="tag gold">Boss</span>' : ''}${S.bountyTask?.monsterId === mon.id ? '<span class="tag gold">Bounty</span>' : ''}${mon.bountyLevel > 1 ? `<span class="tag${locked ? ' bad' : ''}">Bounty Hunting ${mon.bountyLevel}</span>` : ''}</div>
      <div class="act-s"><span style="color:${realm.tint}">${realm.short}</span> · ${FAMILIES[mon.family].name} · weak to ${STYLE_NAME[WEAK_TO[mon.style]].toLowerCase()}${triText(triangle(st.style, mon.style), ' you have advantage', ' you have disadvantage')}</div>
      ${intel}
      <div class="act-s dim">${rank >= 3 ? `<span class="ok">Mastered: +${MASTERY.toHit} to attack rolls and +${MASTERY.damagePct}% damage against it.</span>` : `${fmt(k)} / ${next.kills} kills to ${next.name}`}</div></div>
    <div class="mon-s"><small>${fmt(k)} slain${info(`mon:${mon.id}`, mon.name)}</small>${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<button class="btn stop" data-act="stop">Flee</button>` : `<button class="btn gold" data-act="fight" data-id="${mon.id}">Fight now</button>`}</div></div>`;
}

const reqRow = (r: Requirement) => `<div class="req${r.have >= r.need ? ' done' : ''}"><span>${r.have >= r.need ? '✓' : '○'} ${r.label}</span><b>${fmt(r.have)} / ${fmt(r.need)}</b>${bar(pct(r.have, r.need), r.have >= r.need ? 'ok' : 'gd')}</div>`;
function trailsBody() {
  const tr = S.trails, a = tr.active, st = activeStep(S);
  const clues = TRAIL_TIERS.map((t, i) => `<div class="barrow">${icon('scroll', t.tint)}<b>${t.name}</b><span class="dim">${count(S, clueId(t.id))} sealed · ${t.steps[0]}–${t.steps[1]} steps · ${tr.done[t.id] ?? 0} done</span><span class="sp"></span>${i > 0 && i < 4 && tr.perks.converter ? `<button class="btn" data-act="clue-down" data-id="${t.id}" ${count(S, clueId(t.id)) ? '' : 'disabled'}>Convert down</button>` : ''}<button class="btn gold" data-act="clue-open" data-id="${t.id}" ${count(S, clueId(t.id)) && !a ? '' : 'disabled'}>Open</button></div>`).join('');
  let active = '<p class="dim">No trail under way. Open a sealed clue to begin; steps progress on their own while you train or fight.</p>';
  if (a && st) {
    const done = st.have >= st.need;
    const extra = st.kind === 'gear' ? '<button class="btn gold" data-act="clue-verify">Verify gear</button>' : st.kind === 'puzzle' ? RUNE_KEYS.map((r, i) => `<button class="btn" data-act="clue-rune" data-id="${i}">${r}</button>`).join('') + `<button class="btn" data-act="clue-skip" ${count(S, 'puzzle_skip_ticket') ? '' : 'disabled'}>Skip ticket ×${count(S, 'puzzle_skip_ticket')}</button>` : '';
    active = `<div class="task"><div><b>${TRAIL_TIERS.find(t => t.id === a.tier)!.name} trail · step ${a.i + 1} of ${a.steps.length}</b><small>${stepText(st)}</small>${bar(pct(st.have, st.need), done ? 'ok' : 'gd')}<small>${st.have} / ${st.need}${st.kind === 'puzzle' ? ' runes pressed in order (a wrong rune resets the lock)' : ''}</small></div></div>
      <div class="rowb">${st.kind !== 'puzzle' ? '<button class="btn" data-act="clue-jump">Jump to target</button>' : ''}${extra}${done ? '<button class="btn gold" data-act="clue-claim">Claim step</button>' : ''}${tr.outfit > 0 && !a.rerolled ? '<button class="btn" data-act="clue-reroll">Re-roll this step</button>' : ''}</div>`;
  }
  const caskets = TRAIL_TIERS.filter(t => count(S, casketId(t.id)) > 0).map(t => `<button class="btn gold" data-act="casket-open" data-id="${t.id}">Open ${t.name} casket ×${count(S, casketId(t.id))}</button>`).join('') || '<span class="dim">No Reward Caskets waiting.</span>';
  const shop = TRAIL_SHOP.map(w => { const own = w.id === 'outfit' ? tr.outfit >= OUTFIT.length : !w.repeat && tr.perks[w.id]; return `<div class="barrow"><b>${w.id === 'outfit' ? (OUTFIT[tr.outfit] ?? 'Globetrotter outfit') + ` (${tr.outfit}/5)` : w.name}</b><span class="dim">${w.desc}</span><span class="sp"></span><button class="btn" data-act="trail-buy" data-id="${w.id}" ${own || tr.points < w.points ? 'disabled' : ''}>${own ? 'Owned' : w.points + ' points'}</button></div>`; }).join('');
  const dyes = MEGA_IDS.filter(id => id.endsWith('_dye') && count(S, id) > 0).map(id => `<button class="btn" data-act="dye" data-id="${id}">Apply ${ITEMS[id].name} to worn weapon</button>`).join('');
  return `<div class="grid two"><div class="card"><h3>${icon('scroll', '#D4AF37')}Active trail</h3>${active}<h4>Reward Caskets</h4><div class="rowb">${caskets}</div>${dyes ? `<div class="rowb">${dyes}</div>` : ''}</div>
    <div class="card"><h3>${icon('scroll')}Sealed clues <small>${trailsDone(S)} trails completed</small></h3>${clues}<div class="rowb"><button class="btn" data-act="clue-master">Combine one of each into a Master clue</button></div><p class="dim">Clues drop from creatures and gathering of the matching level band, nests, caskets, bosses and bounties. Up to ${tr.perks.satchel ? 50 : 25} of each tier.</p></div></div>
    <div class="card"><h3>${icon('coins', '#38BDF8')}Trail shop <small>${fmt(tr.points)} Trail Points</small></h3>${shop}</div>`;
}
function casketReveal(tier: string) {
  const loot = openCasket(S, tier); if (!loot) return;
  play(loot.some(l => l.rare) ? 'fanfare' : 'coin');
  openModal(`<h2>${TRAIL_TIERS.find(t => t.id === tier)!.name} Reward Casket</h2><div class="grid log">${loot.map(l => `<div class="lg got${l.rare ? ' rare' : ''}"><div class="act-ic">${icon(l.gc ? 'coins' : ITEMS[l.item!].icon, l.gc ? '#D4AF37' : ITEMS[l.item!].tint)}</div><div><b>${l.gc ? fmt(l.gc) + ' Gold Crowns' : (l.qty > 1 ? l.qty + ' × ' : '') + ITEMS[l.item!].name}</b><small>${l.rare === 'mega' ? 'MEGA-RARE' : l.rare === 'fortunate' ? 'Fortunate item' : 'Loot'}</small></div></div>`).join('')}</div><p class="dim">+${TRAIL_TIERS.find(t => t.id === tier)!.points} Trail Points.</p><div class="m-a"><button class="btn gold" data-act="modal-close">Take it all</button></div>`, 'casket');
}
function codexBody() {
  if (ui.codexTab === 'trailhub') return trailsBody();
  if (ui.codexTab === 'completionist') {
    const p = capeProgress(S), maxed = LIVE_SKILLS.filter(id => lvl(S, id) >= MAX_LEVEL).length;
    const bless = `+${BLESSING.toHit} to every d20 attack roll and saving throw, +${BLESSING.ac} Armour Class and +${BLESSING.skillingXpPct}% XP in every non-combat skill`;
    return `<div class="grid two">
      <div class="card${S.completionist ? ' green' : ''}"><h3>${icon('banner', '#D4AF37')}Max Guild Banner <small>${S.completionist ? 'earned' : 'in progress'}</small></h3>${reqRow({ label: 'All 19 skills at level 99', have: maxed, need: LIVE_SKILLS.length })}</div>
      <div class="card${S.capes.completionist ? ' green' : ''}"><h3>${icon('cape', '#6FCF97')}Completionist Cape <small>${S.capes.completionist ? 'earned' : 'in progress'}</small></h3>${p.completionist.map(reqRow).join('')}
        <p class="${S.capes.completionist ? 'ok' : 'dim'}"><b>Completionist Blessing${S.capes.completionist ? ' (active)' : ''}:</b> ${bless}. Permanent.</p></div>
      <div class="card${S.capes.trimmed ? ' green' : ''}"><h3>${icon('cape', '#D4AF37')}Trimmed Completionist Cape <small>${S.capes.trimmed ? 'earned' : S.capes.completionist ? 'in progress' : 'needs the Completionist Cape first'}</small></h3>${p.trimmed.map(reqRow).join('')}</div>
      <div class="card"><h3>${icon('skull')}Bestiary intel</h3>${INTEL.map((r, i) => reqRow({ label: `${r.name}${i ? ' or better' : ''} (${r.kills}+ kills)`, have: BESTIARY.filter(m => intelRank(killsOf(m.id)) >= i).length, need: BESTIARY.length })).slice(1).join('')}
        <button class="btn" data-act="view" data-view="combat" data-ctab="bestiary">Open the Bestiary</button></div></div>`;
  }
  const tab = LOG_TABS.find(t => t.id === ui.codexTab) ?? LOG_TABS[0], n = tabCount(S, tab), done = n === tab.entries.length;
  return `<p class="note${done ? ' green' : ''}"><b>${tab.name}: ${n} / ${tab.entries.length}</b>${done ? ' · Green-logged' : ''}. An entry is logged the first time the item reaches your vault, and stays logged if you sell or use it.</p>
    <div class="grid log">${tab.entries.map(e => { const got = logged(S, e.key); return `<div class="lg${got ? ' got' : ''}"${ITEMS[e.key] ? ` data-insp="item:${e.key}" tabindex="0"` : ''}><div class="act-ic">${icon(e.icon, got ? e.tint : '#5B6068')}${ITEMS[e.key] ? pic(itemArt(ITEMS[e.key]), false, 'thumb', got ? '' : 'dim') : ''}</div><div><b>${e.name}</b><small>${e.source}</small></div><span class="chk">${got ? '✓' : ''}</span></div>`; }).join('')}</div>`;
}

// ============================================================ Runic Sanctum
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Who makes an item: shown on a missing material. */
function producer(id: string): string {
  const a = ACTION_LIST_UI.find(x => x.outputs?.some(o => o.item === id));
  if (a) return `${SKILLS[a.skill].name}: ${a.mode === 'gather' || a.mode === 'excavate' || a.mode === 'forage' ? a.name : 'make ' + a.name}`;
  const m = BESTIARY.find(x => x.drops.some(d => d.item === id));
  return m ? `Dropped by ${m.name}${m.boss ? ' (boss)' : ' and others'}` : canBuy(ITEMS[id]) ? 'Sold at the Astral Exchange' : ITEMS[id].tool ? 'Crafted' : 'Found while skilling';
}
const ACTION_LIST_UI = SKILL_LIST.flatMap(sk => actionsFor(sk.id)).filter(a => a.mode !== 'disassemble');
function sanctumNote(skill: SkillId) {
  const sp = fx(S, 'speed', skill), pr = fx(S, 'proc', skill), xp = sanctumMods(S).xpPct ?? 0, rest = S.sanctum.rested > 0 ? fx(S, 'rested') : 0;
  const extra = skill === 'runecrafting' && fx(S, 'runeExtra') ? ` · +${fx(S, 'runeExtra')} runes a stone` : skill === 'aethertech' && tierOf(S, 'vault') ? ` · +${sanctumMods(S).itemXpPct}% Item XP` : '';
  if (!sp && !pr && !xp && !rest && !extra) return '';
  return `<div class="meter sanc">${icon('landmark', '#D4AF37')}<div><b>Runic Sanctum: ${[sp ? `+${sp}% speed` : '', pr ? `${pr}% double action` : '', xp ? `+${xp}% XP` : '', rest ? `Rested +${rest}% XP for ${clock(S.sanctum.rested)}` : ''].filter(Boolean).join(' · ')}${extra}</b><small>Already counted in every XP/hr and time-to-99 figure on this page.</small></div><button class="btn" data-act="view" data-view="sanctum">Sanctum</button></div>`;
}
/** The XP/hr a workshop's next tier would add, measured on your best method in the skill it serves. */
function payoff(b: Building, tier: number): string {
  const act = S.activity?.kind === 'skill' ? ACTIONS[S.activity.actionId].skill : null;
  const skill = b.skills.find(k => k === act) ?? b.skills.find(k => lvl(S, k) > 1) ?? b.skills[0] ?? (b.id === 'hall' ? act ?? 'forestry' : b.id === 'observatory' ? 'runecrafting' : null);
  const ref = skill ? refAction(skill) : null;
  if (!skill || !ref) return '';
  const now = ratesFor(S, ref).xpHr;
  S.sanctum.tiers[b.id] = tier + 1;
  let next = now; try { next = ratesFor(S, ref).xpHr; } finally { S.sanctum.tiers[b.id] = tier; if (!tier) delete S.sanctum.tiers[b.id]; }
  return next > now * 1.001 ? `<div class="jump">${SKILLS[skill].name} (${ref.name}): <b>${compact(now)}</b> → <b class="ok">${compact(next)} XP/hr</b> <em>+${((next / now - 1) * 100).toFixed(1)}%</em></div>` : '';
}
function sanctumBody() {
  const cards = BUILDINGS.map(b => {
    const p = plan(S, b), t = p.tier;
    const gates = p.gates.map(g => g.have >= g.need ? `<span class="gate ok">✓ ${gateLabel(g.gate)} ${fmt(g.need)}</span>` : `<span class="gate lock">${icon('lock')}${gateLabel(g.gate)} ${fmt(g.have)} / ${fmt(g.need)}</span>`).join('');
    const mats = p.mats.map(m => `<span class="bom ${m.have >= m.qty ? 'ok' : 'short'}" title="${esc(producer(m.item))}">${icon(ITEMS[m.item].icon, ITEMS[m.item].tint)}${ITEMS[m.item].name} <b>${compact(m.have)} / ${compact(m.qty)}</b></span>`).join('')
      + `<span class="bom ${S.gc >= p.gc ? 'ok' : 'short'}" title="Gold Crowns">${icon('coins', '#D4AF37')}Gold Crowns <b>${compact(S.gc)} / ${compact(p.gc)}</b></span>`;
    return `<div class="card bp${p.ok ? ' ready' : ''}" style="--c:${b.tint}">${banner(sanctumArt(b.id), icon(b.icon, b.tint))}<h3>${icon(b.icon, b.tint)}${b.name}<small>${t ? `Tier ${t} / ${TIERS}` : 'Ruined foundation'}</small></h3>
      <div class="pips">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= t ? 'on' : ''}"></i>`).join('')}</div><p class="dim">${b.blurb}</p>
      ${t ? `<ul class="fxl">${b.lines(t).map(l => `<li>${l}</li>`).join('')}</ul>` : '<p class="dim">No bonuses yet.</p>'}
      ${p.maxed ? '<div class="payoff done"><b>Fully built</b></div>' : `<div class="payoff"><b>Next Tier Payoff · Tier ${t + 1}</b><ul class="fxl">${b.lines(t + 1).map(l => `<li>${l}</li>`).join('')}</ul>${payoff(b, t)}</div>
        <div class="gates">${gates}${p.capped ? `<span class="gate lock">${icon('lock')}Command Hall tier ${t + 1}</span>` : ''}</div><div class="boms">${mats}</div>
        <button class="btn gold" data-act="sanctum-up" data-id="${b.id}" ${p.ok ? '' : 'disabled'}>${t ? 'Upgrade' : 'Construct'} · tier ${t + 1}</button>`}</div>`;
  }).join('');
  const crew = WORKERS.map(w => { const open = tierOf(S, w.needs) > 0, on = workerOn(S, w.id);
    return `<div class="barrow"><b>${w.name}</b><span class="dim">${w.desc} Upkeep ${fmt(w.upkeep)} GC an hour.</span><span class="sp"></span><button class="btn${on ? ' gold' : ''}" data-act="worker" data-id="${w.id}" ${open ? '' : 'disabled'}>${open ? (on ? 'On duty' : 'Hire') : 'Needs the ' + BUILDINGS.find(x => x.id === w.needs)!.short}</button></div>`; }).join('');
  return `<p class="note">Each workshop asks for levels and goods from several skills, and pays back for good. The Command Hall caps the rest. Hover a material to see who makes it.</p>
    <div class="grid two">${cards}</div>
    <div class="card"><h3>${icon('user')}Sanctum Garrison <small>paid by the hour from your Gold Crowns</small></h3>${crew}<p class="dim">Specialists work whatever you are doing, online or away. If the coffers run dry they wait unpaid and resume when you can cover them. They earn no XP.</p></div>`;
}

// ============================================================ training methods
function plotsBody() {
  const r = S.ranch, L = lvl(S, 'farming'), hrs = (t: number) => eta(Math.max(0, t) / 6000), speed = 1 + (fx(S, 'growth') + (L >= GREENFINGER ? 10 : 0)) / 100;
  const owned = SEEDS.filter(sd => count(S, sd.id) > 0);
  const plots = r.plots.map((p, i) => {
    const perk = PLOTS[i]?.perk ? `<div class="act-s"><span class="tag bonus">Plot ${i + 1}</span> ${PLOTS[i].perk}</div>` : '';
    if (!p) return `<div class="card plot"><h3>${icon('leaf', '#5B6068')}Plot ${i + 1}<small>empty</small></h3>${perk}<div class="rowb">${owned.map(sd => `<button class="btn" data-act="plant" data-plot="${i}" data-id="${sd.id}" ${L < sd.level ? 'disabled' : ''} title="${sd.minutes >= 60 ? sd.minutes / 60 + ' h' : sd.minutes + ' min'} · Farming ${sd.level}">${sd.name.replace(/ (Seed|Spore)$/, '')} ×${count(S, sd.id)}</button>`).join('') || '<span class="dim">No seeds in the vault. Creatures, Runic Nests and Sunken Caskets carry them.</span>'}</div></div>`;
    const sd = SEED[p.seed], g = growTicks(p.seed), done = p.t >= g;
    return `<div class="card plot${done ? ' ready' : ''}"><h3>${icon('leaf', sd.tint)}${sd.name.replace(/ (Seed|Spore)$/, '')}<small>${done ? 'ripe' : hrs((g - p.t) / speed) + ' left'}</small></h3>${bar(pct(p.t, g), done ? 'ok' : 'gd')}
      <div class="act-s dim">${COMPOST[p.compost].id ? `${COMPOST[p.compost].name}: +${COMPOST[p.compost].yield * 100}% harvest${COMPOST[p.compost].xp ? `, +${COMPOST[p.compost].xp * 100}% XP` : ''}, no blight` : L >= GREENFINGER ? 'No compost; a level-90 gardener’s crops never blight' : blightChance(i) > 0 ? `No compost: ${Math.round(blightChance(i) * 100)}% risk of blight` : 'No compost; this plot never blights'} · ${fmt(sd.xp * (1 + COMPOST[p.compost].xp))} Farming XP</div>${perk}
      <div class="rowb">${done ? `<button class="btn gold" data-act="harvest" data-plot="${i}">Harvest</button>` : ''}${[1, 2, 3].filter(k => p.compost < k && count(S, COMPOST[k].id) > 0).map(k => `<button class="btn" data-act="compost" data-plot="${i}" data-id="${k}">${COMPOST[k].name}</button>`).join('')}</div></div>`;
  }).join('');
  const locked = PLOT_LEVELS.map((lv, i) => (i < r.plots.length ? '' : `<div class="card plot locked"><h3>${icon('lock', '#5B6068')}Plot ${i + 1}<small>Farming ${lv}</small></h3><p class="dim">Opens at Farming level ${lv}${PLOTS[i].perk ? ': ' + PLOTS[i].perk : ''}.</p></div>`)).join('');
  return `<p class="note">Crops grow in real time, online or away${speed > 1 ? ` (${Math.round((speed - 1) * 100)}% faster here)` : ''}. Herbs come up grimy (unwashed), for the Apothecary to wash. Plots open at Farming levels ${PLOT_LEVELS.slice(2).join(', ')}, each better than the last; Standard Compost, Ash Supercompost and Aetheric Ultracompost raise the harvest and stop blight. At ${GREENFINGER} your crops stop blighting and grow 10% faster.</p>
    <div class="rowb"><button class="btn gold" data-act="harvest-all" ${r.plots.some(ripe) ? '' : 'disabled'}>Harvest all</button><button class="btn" data-act="sundrop" ${count(S, 'sundrop_potion') ? '' : 'disabled'}>Use Sundrop Potion ×${count(S, 'sundrop_potion')}</button><span class="dim">${r.plots.length} of ${PLOT_LEVELS.length} plots open.</span></div>
    <div class="grid">${plots}${locked}</div>`;
}

// ============================================================ skyport
function skyBody() {
  const k = S.sky;
  if (!skyOpen(S)) return `<p class="note">The Astral Skyport opens once two of ${SKY_SKILLS.map(x => SKILLS[x].name).join(', ')} reach level ${SKY_GATE} (you have ${SKY_SKILLS.filter(x => lvl(S, x) >= SKY_GATE).length}) and the <b>Skyport Dockyard</b> stands in the Runic Sanctum${skyGate(S) ? ': the gate is met, so build the Dockyard' : ''}.</p><button class="btn" data-act="view" data-view="sanctum">Open the Sanctum</button>`;
  const crewLine = (c: (typeof k.crew)[number]) => `${c.trait ? '<span class="gd">Captain</span> ' : ''}${c.name} <span class="dim">${ROLE[c.role].name}${c.trait ? ' · ' + TRAITS3[c.trait].name : ''} · rank ${c.rank}</span>`;
  if (ui.skyTab === 'tavern') {
    const out = new Set(k.ships.flatMap(sh => sh.voyage?.crew ?? []));
    return `<div class="grid two"><div class="card"><h3>${icon('user')}Tavern <small>${fmt(k.chimes)} chimes</small></h3>${k.tavern.map((c, i) => `<div class="barrow"><b>${crewLine(c)}</b><span class="dim">${[0, 1, 2].map(j => STAT_NAMES[j][0] + ' ' + crewStat(c.role, 1, j)).join(' · ')}${c.trait ? ' · ' + TRAITS3[c.trait].desc : ROLE[c.role].goods ? ' · +15% trade goods' : ''}</span><span class="sp"></span><button class="btn gold" data-act="sky-hire" data-id="${i}" ${k.chimes < ROLE[c.role].cost || k.crew.length >= CREW_CAP ? 'disabled' : ''}>Hire · ${ROLE[c.role].cost}</button></div>`).join('') || '<p class="dim">Nobody is looking for work.</p>'}
        <button class="btn" data-act="sky-tavern" ${k.chimes < TAVERN_REFRESH ? 'disabled' : ''}>New faces · ${TAVERN_REFRESH} chimes</button></div>
      <div class="card"><h3>${icon('user')}Crew roster <small>${k.crew.length} / ${CREW_CAP}</small></h3>${k.crew.map(c => `<div class="barrow"><b>${crewLine(c)}</b><span class="dim">${[0, 1, 2].map(j => STAT_NAMES[j][0] + ' ' + crewStat(c.role, c.rank, j)).join(' · ')} · ${c.rank < 10 ? `${Math.floor(c.xp)} / ${rankXp(c.rank)} XP` : 'max rank'}</span><span class="sp"></span>${c.hurt > 0 ? `<span class="neg">injured ${eta(c.hurt / 6000)}</span><button class="btn" data-act="sky-treat" data-id="${c.id}">Treat</button>` : out.has(c.id) ? '<span class="tag">at sea</span>' : `<button class="btn" data-act="sky-dismiss" data-id="${c.id}">Dismiss</button>`}</div>`).join('')}</div></div>`;
  }
  if (ui.skyTab === 'shipyard') return `<p class="note">${fmt(k.chimes)} chimes. Each part has three upgrades, paid in chimes and goods from your own skills.</p><div class="grid two">${k.ships.map((sh, si) => `<div class="card"><h3>${icon('landmark', '#BFE3FF')}Skyship ${si + 1}<small>${shipStats(S, si, []).map((v, j) => STAT_NAMES[j][0] + ' ' + v).join(' · ')}</small></h3>
      ${PARTS.map((p, pi) => { const c = PART_COST[sh.parts[pi]]; return `<div class="barrow"><b>${p.name} ${ROMAN[sh.parts[pi]] || '0'}</b><span class="dim">${p.note}</span><span class="sp"></span><button class="btn" data-act="sky-part" data-ship="${si}" data-id="${pi}" ${!c || k.chimes < c.chimes || count(S, p.mat) < c.mats ? 'disabled' : ''}>${c ? `${c.chimes} chimes + ${c.mats} ${ITEMS[p.mat].name}` : 'Best fitted'}</button></div>`; }).join('')}</div>`).join('')}
      <div class="card"><h3>${icon('shield')}${LIFEBOAT.name}</h3><p class="dim">${LIFEBOAT.desc}</p><button class="btn" data-act="sky-lifeboat" ${k.lifeboat || k.chimes < LIFEBOAT.chimes ? 'disabled' : ''}>${k.lifeboat ? 'Fitted' : LIFEBOAT.chimes + ' chimes'}</button></div></div>`;
  if (ui.skyTab === 'workshop') {
    const frag = (b: string) => (k.blueprints[b] ? '<span class="tag gold">blueprint</span>' : `<span class="tag">${k.fragments[b] ?? 0} / ${FRAGMENTS} fragments</span>`);
    const need = (g: [string, number][], m = 1) => g.map(x => `<span class="bom ${count(S, x[0]) >= Math.ceil(x[1] * m) ? 'ok' : 'short'}">${ITEMS[x[0]].name} <b>${count(S, x[0])} / ${Math.ceil(x[1] * m)}</b></span>`).join('');
    return `<p class="note">Scroll Voyages bring back blueprint fragments, four to a blueprint. The pocket slot holds one scrimshaw; it drains only while switched on and doing its kind of work.</p>
      <div class="grid two">${SCRIMS.map(sc => { const own = k.charge[sc.id] !== undefined, on = k.pocket.id === sc.id; return `<div class="card"><h3>${icon('rune', '#BFE3FF')}${sc.name}<small>${sc.kind}</small></h3><p>${sc.desc}. ${frag(sc.id)}${own ? ` <span class="tag bonus">${eta(k.charge[sc.id] / 6000)} of ${SCRIM_TICKS / 6000}h charge</span>` : ''}</p>
        <div class="boms">${need(sc.goods, own ? 0.5 : 1)}<span class="gate ${lvl(S, sc.level[0]) >= sc.level[1] ? 'ok' : 'lock'}">${SKILLS[sc.level[0]].name} ${sc.level[1]}</span></div>
        <div class="rowb"><button class="btn gold" data-act="sky-carve" data-id="${sc.id}" ${k.blueprints[sc.id] ? '' : 'disabled'}>${own ? 'Recharge' : 'Carve'}</button>${own ? `<button class="btn" data-act="sky-pocket" aria-pressed="${on}" data-id="${on ? '' : sc.id}">${on ? 'Take out of pocket' : 'Put in pocket'}</button>` : ''}${on ? `<button class="btn" data-act="sky-toggle" aria-pressed="${k.pocket.on}">${k.pocket.on ? 'Switch off' : 'Switch on'}</button>` : ''}</div></div>`; }).join('')}
      ${SUPERIOR_SETS.map(set => `<div class="card"><h3>${icon('sword', '#BFE3FF')}${set.name} set<small>${set.style}</small></h3><p>Superior fleet gear: each piece is remade from its ${ITEMS[set.base.body].name.split(' ')[0]}-tier original with +${set.plus} Armour Class (weapon: +${set.plus} to hit and damage), needs ${SKILLS[set.skill].name} ${set.req}, and can still be augmented and dyed. ${frag('set_' + set.id)}</p><div class="boms">${need(set.goods)}<span class="gate ${lvl(S, set.level[0]) >= set.level[1] ? 'ok' : 'lock'}">${SKILLS[set.level[0]].name} ${set.level[1]}</span></div>
        <div class="rowb">${SET_SLOTS.filter(sl => ITEMS[`superior_${set.id}_${sl}`]).map(sl => `<button class="btn" data-act="sky-superior" data-set="${set.id}" data-id="${sl}" ${k.blueprints['set_' + set.id] ? '' : 'disabled'} title="${ITEMS[`superior_${set.id}_${sl}`].name}">Make ${sl}${count(S, `superior_${set.id}_${sl}`) ? ' ✓' : ''}</button>`).join('')}</div></div>`).join('')}</div>`;
  }
  const si = Math.min(ui.skyShip, k.ships.length - 1), free = idleCrew(S);
  const ships = k.ships.map((sh, i) => { const v = sh.voyage;
    return `<div class="card${v && v.left <= 0 ? ' green' : i === si && !v ? ' sel' : ''}"><h3>${icon('landmark', '#BFE3FF')}Skyship ${i + 1}<small>${v ? (v.left > 0 ? eta(v.left / 6000) + ' to go' : 'returned') : 'in dock'}</small></h3>
      ${v ? `<p>${KIND_NAME[v.kind]} · ${SECTORS[v.sector].name} · ${v.crew.length} aboard · ${successPct(shipStats(S, i, v.crew), v.need)}% chance</p>${bar(pct(voyageTicks(S, i, v, v.crew) - v.left, voyageTicks(S, i, v, v.crew)), v.left > 0 ? 'gd' : 'ok')}<button class="btn gold" data-act="sky-collect" data-id="${i}" ${v.left > 0 ? 'disabled' : ''}>Bring her in</button>`
        : `<p class="dim">${shipStats(S, i, []).map((x, j) => STAT_NAMES[j] + ' ' + x).join(' · ')} from her fittings.</p><button class="btn" data-act="sky-ship" data-id="${i}" ${i === si ? 'disabled' : ''}>${i === si ? 'Selected for launch' : 'Select'}</button>`}</div>`; }).join('');
  const docked = k.ships[si] && !k.ships[si].voyage;
  const board = k.board.map((v, vi) => { const picks = (ui.skyPick[vi] ?? []).filter(id => free.some(c => c.id === id)), have = docked ? shipStats(S, si, picks) : [0, 0, 0] as [number, number, number];
    return `<div class="card voy"><h3>${icon('scroll', SECTORS[v.sector].tint)}${v.kind === 'story' ? TRAITS3[v.trait!].story : KIND_NAME[v.kind]}<small>${v.hours}h${docked && picks.length ? ' → ' + eta(voyageTicks(S, si, v, picks) / 6000) : ''}</small></h3>
      <p class="dim">${SECTORS[v.sector].name}${v.good ? ' · brings back ' + ITEMS[v.good].name : v.kind === 'scroll' ? ' · a blueprint fragment' : v.kind === 'story' ? ` · needs your ${TRAITS3[v.trait!].name} Captain` : ' · chimes'}</p>
      ${[0, 1, 2].map(j => `<div class="req${have[j] >= v.need[j] ? ' done' : ''}"><span>${STAT_NAMES[j]}</span><b>${have[j]} / ${v.need[j]}</b>${bar(pct(have[j], v.need[j]), have[j] >= v.need[j] ? 'ok' : 'gd')}</div>`).join('')}
      <div class="rowb"><b class="${successPct(have, v.need) >= 75 ? 'ok' : successPct(have, v.need) >= 40 ? 'gd' : 'neg'}">${picks.length ? successPct(have, v.need) + '% success' : 'No crew chosen'}</b><span class="dim">${picks.length} / ${SHIP_CREW} aboard</span><span class="sp"></span><button class="btn" data-act="sky-auto" data-id="${vi}" ${docked ? '' : 'disabled'}>Best crew</button><button class="btn gold" data-act="sky-launch" data-id="${vi}" ${docked && picks.length ? '' : 'disabled'}>Launch</button></div>
      <div class="rowb">${free.map(c => `<button class="btn${picks.includes(c.id) ? ' gold' : ''}" data-act="sky-pick" data-v="${vi}" data-id="${c.id}" title="${ROLE[c.role].name}, rank ${c.rank}">${c.name}</button>`).join('')}</div></div>`; }).join('');
  return `<h3 class="sect">Fleet</h3><div class="grid">${ships}</div><h3 class="sect">Voyage board <small class="dim">new postings in ${eta((24000 - k.boardAt) / 6000)}</small></h3><div class="grid two">${board || '<p class="dim">Every posting is taken. The board refreshes every four hours.</p>'}</div>`;
}

// ============================================================ ranch
function ranchBody() {
  const r = S.ranch, hrs = (t: number) => eta(Math.max(0, t) / 6000);
  const moved = `<div class="meter">${icon('leaf', '#8FD694')}<div><b>Crop plots are part of Farming now</b><small>Planting, compost and harvests live in the Farming skill, and plots open by Farming level. The Ranch keeps the creatures.</small></div><button class="btn" data-act="open-group" data-skill="farming" data-id="Crop Plots">Go to the plots</button></div>`;
  if (!r.pens.length) return moved + `<p class="note">Build the <b>Menagerie</b> (Workshops tab) for creature pens. Unchecked young drop from their own kind.</p>`;
  const young = SPECIES.filter(sp => count(S, unchecked(sp.id)) > 0);
  const pens = r.pens.map((pen, pi) => {
    const rows = pen.animals.map((a, ai) => { const sp = SPEC[a.sp];
      return `<div class="barrow">${icon(sp.icon, sp.tint)}<b>${a.traits.includes('chromatic') ? '<span class="gd">Chromatic</span> ' : ''}${sp.name}</b><span class="tag">${STAGES[a.stage]}</span>${a.traits.filter(t => t !== 'chromatic').map(t => `<span class="tag bonus" title="${TRAITS[t].desc}">${TRAITS[t].name}</span>`).join('')}
        <span class="sp"></span><span class="dim">${a.stage < 3 ? hrs(stageTicks(a) - a.t) + ' to ' + STAGES[a.stage + 1] : 'gives ' + sp.produce[1]}</span>
        ${a.stage >= 3 ? [0, 1].map(k => `<button class="btn" data-act="totem" data-pen="${pi}" data-idx="${ai}" data-id="${k}" title="${sp.totem.desc}">Totem ${k + 1}</button>`).join('') : ''}<button class="btn" data-act="ranch-sell" data-pen="${pi}" data-idx="${ai}">Trade · ${BEANS[a.stage] * (a.traits.includes('chromatic') ? 3 : 1)} beans</button></div>`; }).join('');
    const can = young.filter(sp => sp.size <= pi);
    return `<div class="card pen${pen.out >= 1 || pen.born ? ' ready' : ''}"><h3>${icon('boar', '#D9A566')}${PEN_NAMES[pi]}<small>${pen.animals.length} / ${PEN_ROOM}${pen.born ? ` · ${pen.born} newborn` : ''}</small></h3>
      ${rows || '<p class="dim">Empty. House an unchecked creature from your vault.</p>'}
      <div class="meter"><div><b>Trough ${Math.floor(pen.trough)} / ${TROUGH_CAP}</b>${bar(pct(pen.trough, TROUGH_CAP), pen.trough > 0 ? 'gd' : 'hp foe')}<small>${pen.animals.length ? `Eats ${{ herb: 'herbs', fish: 'raw fish', ore: 'ores and Blank Runestones' }[SPEC[pen.animals[0].sp].diet]}. An empty trough pauses growth; nothing starves.` : 'Stock it once something lives here.'}</small></div>
        <button class="btn" data-act="ranch-fill" data-pen="${pi}" ${pen.animals.length ? '' : 'disabled'}>Fill trough</button><button class="btn gold" data-act="ranch-collect" data-pen="${pi}" ${pen.out >= 1 || pen.born ? '' : 'disabled'}>Collect produce${pen.out >= 1 ? ' · ' + Math.floor(pen.out) : ''}</button></div>
      <div class="rowb">${can.map(sp => `<button class="btn" data-act="house" data-pen="${pi}" data-id="${sp.id}">House ${sp.baby} ×${count(S, unchecked(sp.id))}</button>`).join('')}</div></div>`;
  }).join('');
  const totems = [0, 1].map(k => { const sp = r.totems[k] ? SPEC[r.totems[k]!] : null; return `<div class="barrow">${icon(sp ? sp.icon : 'lock', sp?.tint)}<b>Pedestal ${k + 1}: ${sp ? sp.totem.name : 'empty'}</b><span class="dim">${sp ? sp.totem.desc : 'Stand an Elder creature here for a permanent passive.'}</span></div>`; }).join('');
  const shop = RANCH_SHOP.map(w => `<div class="barrow"><b>${w.name}</b><span class="dim">${w.desc}</span><span class="sp"></span><button class="btn" data-act="ranch-buy" data-id="${w.id}" ${r.beans < w.beans || (!w.item && r.perks[w.id]) ? 'disabled' : ''}>${!w.item && r.perks[w.id] ? 'Owned' : w.beans + ' beans'}</button></div>`).join('');
  return moved + `<h3 class="sect">Breeding pens</h3><div class="grid two">${pens}</div>
    <div class="grid two"><div class="card"><h3>${icon('landmark')}Ranch Totems</h3>${totems}<p class="dim">Totems: ${SPECIES.map(sp => `${sp.totem.name} (${sp.totem.desc})`).join('; ')}.</p></div>
    <div class="card"><h3>${icon('coins', '#6FCF97')}Ranch Quartermaster <small>${fmt(r.beans)} Ranch Beans</small></h3>${shop}<p class="dim">Trade grown creatures for beans from their pen.</p></div></div>`;
}

// ============================================================ game menu, profile, settings
// ---- sound and feedback. The engine only raises events; everything audible or animated starts here, and never during offline catch-up.
function syncAudio() { const z = S.settings; mixer.enabled = !z.mute; mixer.volume = z.sfx / 100; mixer.skilling = z.catSkilling; mixer.combat = z.catCombat; mixer.fanfare = z.catFanfare; }
function chime(kind: 'tick' | 'level' | 'ui') { play(kind === 'level' ? 'fanfare' : kind, kind === 'tick' ? S.settings.tickChime : kind === 'level' ? S.settings.milestoneChime : true); }
const SKILL_SOUND: Partial<Record<SkillId, Sound>> = { forestry: 'chop', quarrying: 'clink', angling: 'splash', relicLore: 'dig', forging: 'anvil', artificing: 'anvil', aethertech: 'anvil',
  apothecary: 'vial', provisioning: 'vial', pyromancy: 'hum', runecrafting: 'hum', soulbinding: 'hum' };
const FX_CAP = 12, fxStats = { spawned: 0, removed: 0 };
/** A short-lived floating element (XP drop, hitsplat, spark) anchored to something on screen. It removes itself when its animation ends. */
/** People who ask their system for less motion get no floating numbers or screen flashes; sound, toasts and the log still tell the story. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
function float(html: string, cls: string, anchor: Element | null, dx = 0) {
  if (!S.settings.juice || document.hidden || calm.matches) return;
  const layer = $('#fx');
  while (layer.children.length >= FX_CAP) { layer.firstElementChild!.remove(); fxStats.removed++; }
  const r = (anchor ?? $('#r-head')).getBoundingClientRect(), el = document.createElement('div');
  el.className = 'fl ' + cls; el.innerHTML = html;
  el.style.left = Math.round(Math.min(window.innerWidth - 70, Math.max(8, r.left + r.width * (0.5 + dx)))) + 'px'; el.style.top = Math.round(Math.max(8, r.top + r.height * 0.35)) + 'px';
  el.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 60) + 'px');
  el.addEventListener('animationend', () => { el.remove(); fxStats.removed++; }, { once: true });
  layer.appendChild(el); fxStats.spawned++;
}
const xpQueue = new Map<SkillId, { amount: number; boosted: boolean }>();
let hpSeen = -1, warned = false;
/** After the live ticks of a frame: one XP drop per skill, and the player's own hitsplats from the change in HP. */
function flushFx() {
  let i = 0;
  const bar = document.querySelector('#r-live .bar.big') ?? document.querySelector('#r-live .cbt.you') ?? document.querySelector('#r-head .hd-lv');
  for (const [skill, x] of xpQueue) { if (x.amount >= 0.5 && i < 4) float(`${icon(SKILLS[skill].icon, SKILLS[skill].color)}+${xpf(Math.round(x.amount * 10) / 10)} XP`, 'xp' + (x.boosted ? ' boost' : ''), bar, -0.3 + 0.2 * i++); }
  xpQueue.clear();
  const you = document.querySelector('#r-live .cbt.you');
  if (S.activity?.kind === 'combat' && hpSeen >= 0 && S.hp !== hpSeen) {
    const d = S.hp - hpSeen, cap = maxHp(S);
    if (d < 0) float(String(-d), 'splat red', you, 0.15);
    else if (d >= cap * 0.04) { float('+' + d, 'splat green', you, -0.15); play('heal'); }
    if (S.hp < cap * 0.25 && !warned) { warned = true; play('rumble'); } else if (S.hp > cap * 0.5) warned = false;
  }
  hpSeen = S.hp;
}
function flash(cls: string, ms = 600) { if (!S.settings.juice || calm.matches) return; const el = $('#r-live'); el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }
function celebrate(text: string, skill?: SkillId) {
  if (!S.settings.juice) return;
  const box = $('#fx-banner'); box.innerHTML = `<div class="celebrate" role="status">${icon('sparkles', '#D4AF37')}<b>${text}</b><button aria-label="Dismiss">×</button></div>`;
  const el = box.firstElementChild as HTMLElement; el.querySelector('button')!.onclick = () => el.remove(); setTimeout(() => el.remove(), 5000);
  const row = skill ? document.querySelector(`.sk[data-view="skill:${skill}"], .sk[data-skill="${skill}"]`) : null;
  if (row) for (let k = 0; k < 6; k++) float('', 'spark', row, -0.35 + k * 0.14);
}
function onFx(e: Extract<GameEvent, { type: 'fx' }>) {
  const foe = document.querySelector('#r-live .cbt.foe');
  if (e.kind === 'hit') { float(String(e.amount), 'splat red', foe); play('hit'); }
  else if (e.kind === 'crit') { float(`${e.amount}! CRIT`, 'splat gold', foe); play('crit'); flash('crit'); }
  else if (e.kind === 'miss') { float('0', 'splat blue', foe); play('miss'); }
  else if (e.kind === 'fumble') { float('0', 'splat blue', foe); play('fumble'); flash('fumble'); }
  else if (e.kind === 'phase') { play('rumble'); flash('crit'); }
  else if (e.kind === 'action') play(SKILL_SOUND[e.skill!] ?? 'ui');
  else play('sparkle');      // a rare find, or a Focus Surge to seize
}
function applySettings() { syncAudio(); document.body.dataset.density = S.settings.density; document.body.dataset.tiers = S.settings.tierBorders ? 'on' : 'off'; }
const MENU_TABS: [string, string][] = [['character', 'Character & Titles'], ['settings', 'Settings'], ['save', 'Save & Transfer'], ['keys', 'Keyboard'], ['guide', 'Field Guide']];
function menuHtml(tab: string) {
  const z = S.settings, tog = (id: string, on: boolean, label: string, hint = '') => `<div class="setrow"><div><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</div><button class="btn sw${on ? ' gold' : ''}" data-act="set" data-id="${id}" aria-pressed="${on}">${on ? 'On' : 'Off'}</button></div>`;
  const nav = `<div class="menu-nav"><button class="btn gold" data-act="modal-close">Resume Play</button>${MENU_TABS.map(([id, n]) => `<button class="btn${tab === id ? ' on' : ''}" data-act="menu" data-id="${id}"${tab === id ? ' aria-current="page"' : ''}>${n}</button>`).join('')}</div>`;
  let body = `<p>${esc(displayName(S))} · Total level ${fmt(totalLevel(S))} · Combat ${combatLevel(S)} · Sanctum ${sanctumLevel(S)} / ${SANCTUM_MAX}</p><p class="dim">The game keeps running behind this menu. Press Esc to close it.</p>`;
  if (tab === 'character') {
    const cur = titleOf(S);
    body = `<h4>Name</h4><div class="setrow"><input id="name-inp" maxlength="24" value="${esc(S.playerName)}" aria-label="Character name" autocomplete="off"><button class="btn gold" data-act="name-save">Save name</button></div><p class="dim">2 to 24 characters. Shown as <b>${esc(displayName(S))}</b>.</p>
      <h4>Titles <small>${TITLES.filter(t => t.has(S)).length} of ${TITLES.length} earned</small></h4><div class="titles"><div class="setrow"><div><b>No title</b></div><button class="btn${cur ? '' : ' gold'}" data-act="title" data-id="">${cur ? 'Wear none' : 'Worn'}</button></div>
      ${TITLES.map(t => { const has = t.has(S), on = cur?.id === t.id; return `<div class="setrow${has ? '' : ' off'}"><div><b>${t.name}</b><small>${t.how}</small></div>${has ? `<button class="btn${on ? ' gold' : ''}" data-act="title" data-id="${t.id}">${on ? 'Worn' : 'Wear'}</button>` : `<span class="dim">${icon('lock')}</span>`}</div>`; }).join('')}</div>
      <h4>At a glance</h4><p>Total level ${fmt(totalLevel(S))} · Combat ${combatLevel(S)} · ${fmt(Object.values(S.stats.kills).reduce((a, b) => a + b, 0))} kills · ${S.stats.tasksDone} contracts · Sanctum ${sanctumLevel(S)} / ${SANCTUM_MAX} · Collection Log ${logCount(S)} / ${LOG_TOTAL}</p>`;
  } else if (tab === 'settings') {
    body = `<h4>Audio</h4>${tog('mute', z.mute, 'Mute everything')}<div class="setrow"><div><b>Effects volume</b><small id="lbl-sfx">${z.sfx}%</small></div><input type="range" min="0" max="100" step="5" value="${z.sfx}" data-inp="set-sfx" aria-label="Effects volume"></div>
      ${tog('catSkilling', z.catSkilling, 'Skilling sounds', 'Chops, clinks, splashes, hammer strikes.')}${tog('catCombat', z.catCombat, 'Combat sounds', 'Hits, misses, natural 20s and 1s, boss rumbles.')}${tog('catFanfare', z.catFanfare, 'Fanfares and alerts', 'Coins, rare finds, Focus Surges, level-ups.')}${tog('milestoneChime', z.milestoneChime, 'Level-up and Sanctum fanfare')}${tog('tickChime', z.tickChime, 'Soft tick on every game tick', 'Off by default: 600 ms is a lot of ticks.')}
      <h4>Visuals</h4><div class="setrow"><div><b>Art Style</b><small>Custom pictures over the built-in icons, or the icons alone. A picture that is missing or fails to load always shows its icon.</small></div><button class="btn sw${z.art ? ' gold' : ''}" data-act="set" data-id="art" aria-pressed="${z.art}">${z.art ? 'Custom + Built-In Icons' : 'Built-In Icons Only'}</button></div>
      ${tog('juice', z.juice, 'Floating XP, hitsplats and celebrations')}${tog('tierBorders', z.tierBorders, 'Tier and rarity borders on items and gear')}<div class="setrow"><div><b>Density</b><small>Compact fits more on small screens.</small></div><button class="btn sw" data-act="set" data-id="density">${z.density === 'compact' ? 'Compact' : 'Comfortable'}</button></div>
      <h4>Gameplay & readability</h4><div class="setrow"><div><b>Combat log</b><small>Brief hides misses and keeps hits, specials, saves and kills.</small></div><button class="btn sw" data-act="set" data-id="rolls">${z.rolls === 'brief' ? 'Brief' : 'Every roll'}</button></div>
      ${tog('hotkeys', z.hotkeys, 'Keyboard shortcuts', `Single keys on desktop: ${HOTKEYS.filter(h => h.group === 'Views').slice(0, 6).map(h => keycap(h.keys[0])).join(' ')} for views, V E for panels, T F R for actions, M for this menu. The Keyboard page lists them all.`)}
      ${tog('welcome', z.welcome, 'Welcome Back summary after time away', 'Off shows a short notice instead.')}<div class="setrow"><div><b>Autosave</b><small>Every 10 seconds, and whenever the tab is hidden.</small></div><span class="dim">${ui.savedAt ? `saved ${Math.max(0, Math.round((Date.now() - ui.savedAt) / 1000))}s ago` : 'not yet saved'}</span></div>
      <h4>Save data</h4><div class="menu-nav"><button class="btn" data-act="menu" data-id="save">Open Save & Transfer</button></div>`;
  } else if (tab === 'save') {
    body = `<div class="setrow"><div><b>Save status</b><small>${ui.savedAt ? `Saved ${Math.max(0, Math.round((Date.now() - ui.savedAt) / 1000))} seconds ago to this browser.` : 'Not saved yet this session.'}</small></div><button class="btn gold" data-act="save-now">Save now</button></div>
      <h4>Quick Save Code (Base64)</h4><textarea id="b64-out" readonly rows="3" aria-label="Base64 save string">${toBase64(S)}</textarea><div class="menu-nav"><button class="btn" data-act="b64-copy">Copy Quick Save Code</button></div>
      <h4>Load a save</h4><textarea id="load-text" rows="3" placeholder="Paste a Base64 string or the JSON from an export" aria-label="Save to load"></textarea><p id="load-err" class="neg"></p>
      <div class="menu-nav"><button class="btn" data-act="load-go">Load pasted save</button><button class="btn" data-act="export">Download JSON file</button><button class="btn" data-act="import">Upload JSON file</button><button class="btn bad" data-act="reset">Hard reset…</button></div>
      <p class="dim">Loading replaces the current character. Hard reset asks twice.</p>`;
  } else if (tab === 'keys') {
    body = keysHtml();
  } else if (tab === 'guide') {
    body = `<h4>Time</h4><p>The world advances one tick every 600 ms. Whatever you start keeps running, and up to ${offlineCapTicks(S) / 6000} hours of it are replayed when you return.</p>
      <h4>Training</h4><p>Start a recipe and it runs until you stop it or the materials run out, at the same rate whether you watch or not. The sticky bar at the top shows what is running, with its Stop button. Felling Focus and Vein Surges are small bonuses you can seize when they appear.</p>
      <h4>Combat</h4><p>An attack is 1d20 + proficiency + modifier + weapon bonus against Armour Class. A natural 20 crits, a natural 1 misses. Melee beats ranged, ranged beats magic, magic beats melee: the favoured side rolls with advantage. Boss specials are telegraphed and call for a Fortitude, Reflex or Will save; the right draught or scroll halves them.</p>
      <h4>Sanctum and Codex</h4><p>Workshops trade goods from many skills for permanent speed and XP. The Bestiary learns a creature at 1, 25 and 100 kills.</p>
      <h4>Controls</h4><p>${kbd('escape')} opens and closes this menu and any dialog. On desktop, ${HOTKEYS.filter(h => h.group === 'Views').slice(0, 6).map(h => kbd(h.keys[0])).join(' ')} switch views, ${kbd('v')} ${kbd('e')} switch the right-hand panel, ${kbd('f')} seizes a surge and ${kbd('m')} opens this menu; the Keyboard page has the full list and its off switch. Everything is also a click or a tap; on a phone the bottom bar switches between Skills, the Active stage, Vault and gear, the Sanctum hub and this menu; on a tablet the Skills and Vault buttons in the top bar slide those panels in. Hover or long-press an item for details.</p>`;
  }
  return `<h2>Game Menu</h2>${nav}<div class="menu-b">${body}</div>`;
}
function openMenu(tab = ui.menuTab) { ui.menuTab = tab; openModal(menuHtml(tab), 'menu'); }

// ============================================================ stage router
function rHead() {
  const sk = skillOfView();
  if (sk) return headSkill(sk);
  if (S.view === 'skyport') { const sec = SECTORS[sectorOf(S)], next = SECTORS[sectorOf(S) + 1]; return `<div class="hd"><div class="hd-ic" style="--c:#BFE3FF">${icon('landmark', '#BFE3FF')}${pic(wingArt('skyport'), true)}</div><div class="hd-t"><h1>Astral Skyport</h1><p>Crew your skyships, send them out for hours at a time, and turn what they bring home into scrimshaws and Superior gear.</p></div>
    <div class="hd-lv"><div class="num gold">${fmt(S.sky.chimes)}<small>chimes</small></div>${next ? bar(pct(S.sky.distance - sec.distance, next.distance - sec.distance), 'xpbar') : ''}<div class="sub">${skyOpen(S) ? `Sector ${sec.id + 1}: ${sec.name}${next ? ` · ${Math.floor(S.sky.distance)} / ${next.distance} voyage-hours to the next` : ' · the edge of the charts'}` : 'Locked'}</div></div></div>`; }
  if (S.view === 'sanctum') { const lv = sanctumLevel(S); return `<div class="hd"><div class="hd-ic" style="--c:#D4AF37">${icon('landmark', '#D4AF37')}${pic(wingArt('sanctum'), true)}</div><div class="hd-t"><h1>Runic Sanctum</h1><p>Your stronghold. Eight workshops, five tiers each, built from the work of every skill.${S.sanctum.architect ? ' <b class="gd">Grand Architect.</b>' : ''}</p></div>
    <div class="hd-lv"><div class="num gold">Lv. ${lv}<small>/ ${SANCTUM_MAX}</small></div>${bar(pct(lv, SANCTUM_MAX), 'xpbar')}<div class="sub">Offline progress ${offlineCapTicks(S) / 6000} hours${S.sanctum.rested > 0 && fx(S, 'rested') ? ` · Rested +${fx(S, 'rested')}% XP for ${clock(S.sanctum.rested)}` : ''}</div></div></div>`; }
  if (S.view === 'codex') { const n = logCount(S); return `<div class="hd"><div class="hd-ic" style="--c:#6FCF97">${icon('scroll', '#6FCF97')}${pic(wingArt(ui.codexTab === 'trails' ? 'trails' : 'codex'), true)}</div><div class="hd-t"><h1>Codex</h1><p>Everything the realm has shown you: the Collection Log, and the long road to the Completionist capes. The Bestiary's ${BESTIARY.length} entries live under Combat.</p></div>
    <div class="hd-lv"><div class="num${n === LOG_TOTAL ? ' ok' : ''}">${n}<small>/ ${LOG_TOTAL} logged</small></div>${bar(pct(n, LOG_TOTAL), n === LOG_TOTAL ? 'ok' : 'xpbar')}<div class="sub">${BESTIARY.filter(m => killsOf(m.id) > 0).length} of ${BESTIARY.length} Bestiary entries engaged · ${BOSSES.filter(b => killsOf(b.id) > 0).length} of ${BOSSES.length} bosses defeated</div></div></div>`; }
  if (S.view === 'combat') return headCombat();
  return `<div class="hd"><div class="hd-ic" style="--c:#D4AF37">${icon('scales', '#D4AF37')}${pic(wingArt('exchange'), true)}</div><div class="hd-t"><h1>The Astral Exchange</h1><p>The realm's trading floor, lit by a monolith that never sleeps.</p></div>
    <div class="hd-lv"><div class="num gold">${compact(S.gc)}<small>Gold Crowns</small></div></div></div>`;
}
/** View tabs, with tab semantics added in one place: a tablist of tabs, the open one aria-selected. */
const rTabs = () => tabRow().replace('<div class="tabs">', '<div class="tabs" role="tablist">').replace(/<button class="(on\b)?/g, (m, on) => `<button role="tab" aria-selected="${!!on}" class="${on ?? ''}`);
function tabRow() {
  const sk = skillOfView();
  if (S.view === 'skyport') return skyOpen(S) ? `<div class="tabs">${[['fleet', 'Fleet & Voyages'], ['shipyard', 'Shipyard'], ['tavern', 'Tavern'], ['workshop', 'Workshop']].map(([id, n]) => `<button class="${ui.skyTab === id ? 'on' : ''}" data-act="skytab" data-id="${id}">${n}</button>`).join('')}</div>` : '';
  if (S.view === 'sanctum') return `<div class="tabs"><button class="${ui.sanctumTab === 'workshops' ? 'on' : ''}" data-act="sxtab" data-id="workshops">Workshops</button><button class="${ui.sanctumTab === 'ranch' ? 'on' : ''}" data-act="sxtab" data-id="ranch">Ranch${ranchReady(S) ? ' <small class="ok">ready</small>' : ''}</button></div>`;
  if (S.view === 'codex') return `<div class="tabs">${LOG_TABS.map(t => { const full = tabCount(S, t) === t.entries.length; return `<button class="${ui.codexTab === t.id ? 'on' : ''}${full ? ' green' : ''}" data-act="cxtab" data-id="${t.id}">${t.name} <small>${tabCount(S, t)}/${t.entries.length}</small></button>`; }).join('')}<button class="${ui.codexTab === 'trailhub' ? 'on' : ''}" data-act="cxtab" data-id="trailhub">Trails${S.trails.active ? ' <small>active</small>' : ''}</button><button class="${ui.codexTab === 'completionist' ? 'on' : ''}" data-act="cxtab" data-id="completionist">Completionist</button></div>`;
  if (sk) return tabs(groupsFor(sk), curGroup(sk), 'group');
  if (S.view === 'combat') return `<div class="tabs">${COMBAT_TABS.map(([id, n]) => `<button class="${ui.combatTab === id ? 'on' : ''}" data-act="ctab" data-id="${id}">${n}</button>`).join('')}</div>`;
  return `<div class="tabs"><button class="${ui.exTab === 'buy' ? 'on' : ''}" data-act="extab" data-id="buy">Buy</button><button class="${ui.exTab === 'sell' ? 'on' : ''}" data-act="extab" data-id="sell">Sell</button></div>`;
}
function rLive() {
  const sk = skillOfView();
  if (sk) return liveSkill(sk);
  if (S.view === 'combat' && ui.combatTab === 'arena') return arenaLive();
  if (S.view === 'combat' && ui.combatTab === 'bestiary') return bestiaryFilters();
  return '';
}
function rBody() {
  const sk = skillOfView();
  if (S.view === 'codex') return codexBody();
  if (S.view === 'skyport') return skyBody();
  if (S.view === 'sanctum') return ui.sanctumTab === 'ranch' ? ranchBody() : sanctumBody();
  if (sk) {
    const g = curGroup(sk);
    if (g === 'Relic Powers') return relicPowers();
    if (g === 'Milestones') return milestones(sk);
    if (shopOf(sk) && g === shopOf(sk)!.name) return lodge(sk);
    if (g === 'Familiars') return familiarsTab();
    if (g === 'Crop Plots') return plotsBody();
    if (sk === 'apothecary' && g !== 'Milestones') return `<p class="note">${{ Wash: 'Step 1. Grimy herbs from Farming, creature drops and the Exchange cannot be brewed as they are: wash them first.', Infuse: 'Step 2. A washed herb and its water vessel make an unfinished infusion. The first four herbs steep in a Glass Vial, the next three in a Runic Crystal Vial, the last three in an Aether-Sealed Flask.', Mix: 'Step 3. Mix an infusion with its secondary ingredient: a Glass Vial gives 3 doses, a Runic Crystal Vial 4, an Aether-Sealed Flask 6. Start any potion here and the batch washes and infuses whatever it is short of first, online or away. Draughts on the same line (attack, guard, critical, charge, skilling) replace one another.' }[g] ?? ''}</p><div class="grid">${actionsFor(sk).filter(a => a.group === g).map(actionCard).join('')}</div>`;
    if (sk === 'aethertech') {
      if (!skillUnlocked(S, sk)) return '';
      if (g === 'Augments') return augmentsTab();
      if (g === 'Machine') return machineTab();
      if (g === 'Disassembler') {
        const acts = actionsFor(sk).filter(a => a.mode === 'disassemble' && count(S, a.inputs![0].item) >= a.inputs![0].qty)
          .sort((a, b) => ITEMS[b.inputs![0].item].tier - ITEMS[a.inputs![0].item].tier || a.name.localeCompare(b.name));
        return `<p class="note">Break surplus goods from your vault into Aetheric components. Higher-tier goods leave less junk and can yield rare essence (tier 5 and up). Worn items are safe: only what is in the vault is listed. Every component is worth 1 GC, so this is a one-way trade of goods for endgame fuel.</p>
          <div class="grid">${acts.slice(0, 90).map(actionCard).join('') || '<p class="dim">Nothing in the vault can be broken down.</p>'}</div>${acts.length > 90 ? `<p class="dim">…and ${acts.length - 90} more kinds of goods. Lowest tiers are hidden until the list is shorter.</p>` : ''}`;
      }
    }
    return `<div class="grid">${actionsFor(sk).filter(a => a.group === g).map(actionCard).join('')}</div>`;
  }
  if (S.view === 'combat') {
    switch (ui.combatTab) {
      case 'bestiary': return bestiaryList();
      case 'bosses': return BOSSES.map(bossCard).join('');
      case 'abilities': return abilitiesTab();
      case 'bounties': return bountiesTab();
      default: return arenaBody();
    }
  }
  return exchange();
}

// ============================================================ right panel
const VAULT_TABS: [string, string][] = [['all', 'All'], ['materials', 'Materials'], ['gear', 'Gear'], ['supplies', 'Supplies'], ['relics', 'Relics']];
function rRightTabs() {
  return [['vault', 'Vault', 'vault'], ['gear', 'Equipment', 'user'], ['save', 'Save', 'save']].map(([id, n, ic]) => `<button role="tab" aria-selected="${ui.rightTab === id}" class="${ui.rightTab === id ? 'on' : ''}" data-act="rtab" data-id="${id}"${id === 'save' ? '' : ` title="${n}${kc(id)}"`}>${icon(ic)}${n}</button>`).join('');
}
const CAT_ORDER = ['food', 'potion', 'device', 'pouch', 'scroll', 'bait', 'misc', 'component', 'rune', 'charm', 'fish', 'pantry', 'log', 'ore', 'bar', 'gem', 'herb', 'reagent', 'hide', 'cloth', 'weapon', 'armor', 'ammo', 'tool', 'jewelry', 'relic', 'soil', 'trophy'];
function vaultHtml() {
  const q = ui.search.trim().toLowerCase();
  const ids = Object.keys(S.vault).filter(id => (ui.vaultTab === 'all' || ITEMS[id].tab === ui.vaultTab) && (!q || ITEMS[id].name.toLowerCase().includes(q)))
    .sort((a, b) => CAT_ORDER.indexOf(ITEMS[a].category) - CAT_ORDER.indexOf(ITEMS[b].category) || ITEMS[a].tier - ITEMS[b].tier || ITEMS[a].name.localeCompare(ITEMS[b].name));
  const worth = Object.keys(S.vault).reduce((t, id) => t + ITEMS[id].value * S.vault[id], 0);
  return `<div class="vtabs" role="tablist" aria-label="Vault filter">${VAULT_TABS.map(([id, n]) => `<button role="tab" aria-selected="${ui.vaultTab === id}" class="${ui.vaultTab === id ? 'on' : ''}" data-act="vtab" data-id="${id}">${n}</button>`).join('')}</div>
    <div class="vgrid">${ids.map(id => `<button class="vt${ui.sel === id ? ' on' : ''}" data-act="sel" data-id="${id}" data-insp="item:${id}" aria-label="${ITEMS[id].name}, ${fmt(S.vault[id])}">${tile(id, S.vault[id])}<span class="vt-n">${ITEMS[id].name}</span></button>`).join('') || `<p class="dim empty">${q ? 'Nothing matches “' + q.replace(/[<>&"]/g, '') + '”.' : 'Nothing here yet.'}</p>`}</div>
    <div class="vfoot">${Object.keys(S.vault).length} stacks · worth ${compact(worth)} GC<span class="touch-hint"> · press and hold an item to inspect it</span></div>`;
}
function itemStats(it: ItemDefinition) {
  const out: string[] = [], e = it.equip;
  if (e?.weapon) out.push(`${STYLE_NAME[e.weapon.style]} · ${diceText(e.weapon.dice)} ${e.weapon.damageType} · ${sign(e.weapon.bonus)} to hit and damage${e.weapon.twoHanded ? ' · two-handed' : ''}`);
  if (e?.ac) out.push(`+${e.ac} Armour Class${e.armorStyle ? ` · ${STYLE_NAME[e.armorStyle].toLowerCase()} armour` : ''}`);
  if (e?.ammoDamage !== undefined) out.push(`+${e.ammoDamage} damage per shot`);
  const names: Record<string, string> = { toHit: 'to hit', toHitRanged: 'ranged to hit', toHitMagic: 'magic to hit', damage: 'damage', damageRanged: 'ranged damage', damageMagic: 'magic damage', critRange: 'crit range', focusPerTurn: 'Focus per turn' };
  for (const k in e?.mods ?? {}) { const v = (e!.mods as any)[k]; if (v && names[k]) out.push(`${sign(v)} ${names[k]}`); else if (v && k.startsWith('resist')) out.push(`${Math.round(v * 100)}% ${k.slice(6).toLowerCase()} resistance`); }
  if (it.tool) out.push(`Tier ${it.tier} ${it.tool.slot} · needs ${SKILLS[it.tool.skill].name} ${it.tool.level}${it.tool.power ? ` · power ${fmt(it.tool.power)}` : ''}${it.tool.chancePct ? ` · +${it.tool.chancePct}% chop chance` : ''}`);
  if (it.summons) out.push(`Needs Soulbinding ${FAMILIARS[it.summons].level}`);
  const aug = S.augments[it.id];
  if (aug) out.push(`Augmented · Item Level ${itemLevel(aug.xp)}${aug.gizmos.filter(Boolean).map(g => ` · ${PERKS[g!.perk].name} ${ROMAN[g!.rank]}`).join('')}${owned(S, it.id) === 1 ? '. Selling or disassembling your only one destroys the augment.' : ''}`);
  else if (augmentable(it)) out.push('Can be augmented with Aethertech');
  const reqs = Object.entries(e?.reqs ?? {}).map(([k, v]) => `<span class="${lvl(S, k as SkillId) >= v! ? '' : 'neg'}">${SKILLS[k as SkillId].name} ${v}</span>`).join(', ');
  if (reqs) out.push('Requires ' + reqs);
  return out;
}
function rDetail() {
  const id = ui.sel;
  if (!id || ui.rightTab !== 'vault' || !count(S, id)) return '';
  const it = ITEMS[id], n = count(S, id), p = sellPrice(S, id);
  const acts: string[] = [];
  if (it.equip || it.tool) acts.push(`<button class="btn gold" data-act="equip" data-id="${id}">${it.equip?.slot === 'ammo' ? 'Use as ammo' : it.tool ? 'Put on toolbelt' : 'Equip'}</button>`);
  if (it.summons) acts.push(`<button class="btn gold" data-act="summon" data-id="${id}">Summon</button>`);
  if (it.category === 'scroll') acts.push(`<button class="btn gold" data-act="potion" aria-pressed="${S.combat.autoPotions.includes(id)}" data-id="${id}">${S.combat.autoPotions.includes(id) ? 'Disarm' : 'Arm for combat'}</button>`);
  if (it.bait) acts.push(`<button class="btn gold" data-act="equip" data-id="${id}">${S.bait === id ? 'In use as bait' : 'Use as bait'}</button>`);
  if (it.food) acts.push(`<button class="btn gold" data-act="use" data-id="${id}">${it.category === 'potion' ? 'Drink' : it.food.buff ? 'Eat the Feast' : 'Eat'}</button>`);
  if (it.potion) acts.push(`<button class="btn gold" data-act="use" data-id="${id}">Drink</button>`);
  if (it.open) acts.push(`<button class="btn gold" data-act="open" data-id="${id}">Open</button>`);
  if (it.charge) acts.push(`<button class="btn gold" data-act="use" data-id="${id}">Load into the charge pack</button>`);
  return `<div class="detail"><div class="d-h">${tile(id)}<div><b>${it.name}</b><small>×${fmt(n)} · tier ${it.tier} · ${fmt(p)} GC each</small></div>${info('item:' + id, it.name)}<button class="mini" data-act="sel" data-id="" aria-label="Close">${icon('x')}</button></div>
    ${it.desc ? `<p>${it.desc}</p>` : ''}${itemStats(it).map(s => `<p class="st">${s}</p>`).join('')}
    <div class="d-a">${acts.join('')}<button class="btn" data-act="sell" data-id="${id}" data-qty="1">Sell 1</button>${n > 10 ? `<button class="btn" data-act="sell" data-id="${id}" data-qty="10">Sell 10</button>` : ''}<button class="btn" data-act="sell" data-id="${id}" data-qty="all">Sell all · ${compact(p * n)}</button></div></div>`;
}

const SLOT_ICON: Record<EquipSlot, string> = { head: 'helm', amulet: 'amulet', weapon: 'sword', body: 'body', offhand: 'shield', legs: 'legs', ring: 'ring', ammo: 'arrow' };
const SLOT_NAME: Record<EquipSlot, string> = { head: 'Head', amulet: 'Amulet', weapon: 'Weapon', body: 'Body', offhand: 'Off-hand', legs: 'Legs', ring: 'Ring', ammo: 'Ammo' };
function gearHtml() {
  const st = playerStats(S);
  const cell = (slot: EquipSlot) => {
    const id = S.equipment[slot];
    if (!id) return `<div class="cell empty ${slot}" title="${SLOT_NAME[slot]}: empty">${icon(SLOT_ICON[slot])}<small>${SLOT_NAME[slot]}</small></div>`;
    const it = ITEMS[id];
    return `<button class="cell ${slot} t${it.tier} ${rim(it)}" data-act="unequip" data-slot="${slot}" data-insp="item:${id}" aria-label="${it.name}. Press to remove."><span class="cell-ic">${icon(it.icon, it.tint)}${pic(itemArt(it))}</span>${badges(id)}<small>${slot === 'ammo' ? fmt(count(S, id)) : it.name.split(' ').slice(-1)[0]}</small></button>`;
  };
  const tool = (slot: ToolSlot) => { const it = S.toolbelt[slot] ? ITEMS[S.toolbelt[slot]!] : null;
    if (!it) return `<div class="cell empty" title="${slot === 'rig' ? 'No tackle rig. Craft one at Artificing from Tide Pearls.' : `No ${slot} yet. Forge one or buy one at the Astral Exchange.`}">${icon(slot === 'rig' ? 'rod' : slot)}<small>${slot}</small></div>`;
    if (slot === 'rig') return `<button class="cell t${it.tier} ${rim(it)}" data-act="unrig" data-insp="item:${it.id}" aria-label="${it.name}. Press to take it off the belt."><span class="cell-ic">${icon(it.icon, it.tint)}${pic(itemArt(it))}</span>${badges(it.id)}<small>${it.name.split(' ')[0]}</small></button>`;
    return `<div class="cell t${it.tier} ${rim(it)}" data-insp="item:${it.id}" tabindex="0" aria-label="${it.name}: tier ${it.tier} ${slot}. Equip a better one from the vault."><span class="cell-ic">${icon(it.icon, it.tint)}${pic(itemArt(it))}</span>${badges(it.id)}<small>${it.name.split(' ')[0]}</small></div>`; };
  const bait = S.bait ? ITEMS[S.bait] : null;
  const row = (name: string, skill: SkillId, what: string) => { const L = lvl(S, skill);
    return `<tr><td>${icon(SKILLS[skill].icon, SKILLS[skill].color)}${name}</td><td>${abilityScore(L)}</td><td>${sign(modifier(L))}</td><td>${sign(proficiency(L))}</td><td class="dim">${what}</td></tr>`; };
  return `<div class="doll">${(['head', 'amulet', 'weapon', 'body', 'offhand', 'ring', 'legs', 'ammo'] as EquipSlot[]).map(cell).join('')}</div>
    <p class="dim small touch-hint">Press and hold a slot to inspect it. A tap removes the item.</p>
    <h4>Toolbelt</h4><div class="belt">${(['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon', 'rig', 'pouch'] as ToolSlot[]).map(tool).join('')}${bait ? `<button class="cell ${rim(bait)}" data-act="unbait" data-insp="item:${bait.id}" aria-label="${bait.name}. Press to remove.">${icon('bait', bait.tint)}<small>${fmt(count(S, bait.id))}</small></button>` : `<div class="cell empty" title="No bait selected. Choose one from the vault.">${icon('bait')}<small>bait</small></div>`}</div>
    <h4>Character sheet</h4>
    <div class="stats cs"><div><span>Armour Class</span><b>${st.ac}</b></div><div><span>Hit points</span><b>${fmt(st.maxHp)}</b></div><div><span>Attack</span><b>d20${sign(st.toHit)}</b></div><div><span>Damage</span><b>${diceText(st.weapon.dice, st.dmgBonus)}</b></div>
      <div><span>Spell DC</span><b>${st.spellDc}</b></div>${S.sky.pocket.id ? `<div title="${SCRIM[S.sky.pocket.id].desc}"><span>Pocket</span><b class="${scrimOn(S) ? 'ok' : 'dim'}">${SCRIM[S.sky.pocket.id].name.replace('Scrimshaw of ', '')} · ${eta((S.sky.charge[S.sky.pocket.id] ?? 0) / 6000)} · ${S.sky.pocket.on ? (scrimOn(S) ? 'active' : 'idle') : 'off'}</b></div>` : ''}${S.ranch.totems.some(Boolean) ? `<div title="${S.ranch.totems.filter(Boolean).map(t => SPEC[t!].totem.name + ': ' + SPEC[t!].totem.desc).join(' · ')}"><span>Ranch totems</span><b class="ok">${S.ranch.totems.filter(Boolean).map(t => SPEC[t!].totem.name).join(' · ')}</b></div>` : ''}${tierOf(S, 'war') ? `<div><span>Runic Sanctum</span><b class="ok">+${sanctumMods(S).toHit} attack · +${sanctumMods(S).ac} AC · +${sanctumMods(S).combatXpPct}% XP</b></div>` : ''}<div><span>Armour type</span><b>${st.armorStyle ? STYLE_NAME[st.armorStyle] : 'None'}</b></div></div>
    <table class="scores"><thead><tr><th>Skill</th><th title="Ability score">Score</th><th title="Modifier">Mod</th><th title="Proficiency bonus">Prof</th><th></th></tr></thead><tbody>
      ${row('Vanguard', 'vanguard', 'melee accuracy')}${row('Might', 'might', 'melee power')}${row('Marksmanship', 'marksmanship', 'ranged')}${row('Arcana', 'arcana', 'magic, DC')}${row('Bulwark', 'bulwark', 'AC, saves')}${row('Vitality', 'vitality', 'hit points')}</tbody></table>
    <p class="dim small">Modifier = level ÷ 10. Proficiency = 2 + level ÷ 12. An extra attack at level 30 and again at 70.</p>`;
}
function saveHtml() {
  return `<div class="card flat"><h3>${icon('save')}Your save</h3>
    <p>Saved in this browser every 10 seconds, and whenever you leave the page, under <code>${SAVE_KEY}</code>.</p>
    <div class="col"><button class="btn gold" data-act="save-now">Save now</button></div></div>
    <div class="card flat qs"><h3>${icon('scroll', '#38BDF8')}Quick Save Code</h3><p>The fastest way to move this character between your computer, tablet and phone: copy the code here, paste it there. No file needed.</p>
      <div class="col"><button class="btn gold" data-act="qs-copy">Copy Quick Save Code</button></div>
      <textarea id="qs-text" data-inp="qs" rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="Paste a Quick Save Code here" aria-label="Quick Save Code to load"></textarea><p id="qs-err" class="neg">${ui.qsErr}</p>
      <div class="col two"><button class="btn" data-act="qs-paste">Paste</button><button class="btn" data-act="qs-load">Load this code</button></div>
      <p class="dim">Loading replaces the character on this device.</p></div>
    <div class="card flat"><h3>${icon('save')}Save file (JSON)</h3><p>A file you can keep as a backup or share.</p>
      <div class="col"><button class="btn" data-act="export">Download runestone_save.json</button><button class="btn" data-act="import">Upload a save file</button></div></div>
    <div class="card flat"><h3>${icon('book')}Chronicle</h3><div class="stats cs"><div><span>Actions</span><b>${compact(S.stats.actions)}</b></div><div><span>Kills</span><b>${compact(Object.values(S.stats.kills).reduce((a, b) => a + b, 0))}</b></div><div><span>Deaths</span><b>${S.stats.deaths}</b></div><div><span>Escapes</span><b>${S.stats.teleports}</b></div><div><span>Bounties</span><b>${S.stats.tasksDone}</b></div><div><span>Game time</span><b>${dur(S.tick * TICK_MS)}</b></div></div></div>
    <div class="card flat"><h3>${icon('banner', '#D4AF37')}Max Guild <small>${LIVE_SKILLS.filter(id => lvl(S, id) >= MAX_LEVEL).length} / ${LIVE_SKILLS.length}</small></h3>${bar(pct(LIVE_SKILLS.filter(id => lvl(S, id) >= MAX_LEVEL).length, LIVE_SKILLS.length), 'xpbar')}
      <p>${S.completionist ? 'Every skill is at level 99. The Max Guild Banner is yours.' : `Reach level 99 in all ${LIVE_SKILLS.length} skills to raise the Max Guild Banner. Total level ${fmt(totalLevel(S))} of ${fmt(LIVE_SKILLS.length * MAX_LEVEL)}.`}</p></div>
    <div class="card flat"><h3>${icon('warn')}Start over</h3><p>Erase this character and begin again at level 1.</p><button class="btn bad" data-act="reset">Reset the game</button></div>`;
}
function rRight() { return ui.rightTab === 'vault' ? vaultHtml() : ui.rightTab === 'gear' ? gearHtml() : saveHtml(); }
/** Phone navigation: five destinations along the bottom edge. */
function rMob() {
  const alert = { side: S.ranch.plots.some(ripe), stage: false, right: false, hub: anyAffordable(S) || ranchReady(S) || shipReady(S) || stepReady(S) || TRAIL_TIERS.some(t => count(S, casketId(t.id)) > 0), more: false } as Record<string, boolean>;
  return ([['side', 'Skills', 'book', 'Skills'], ['stage', 'Active', 'd20', 'Arena and active task'], ['right', 'Vault', 'vault', 'Vault and gear'], ['hub', 'Sanctum', 'landmark', 'Sanctum, Skyport, Codex and Exchange'], ['more', 'More', 'save', 'Save and more']] as const)
    .map(([id, n, ic, label]) => `<button class="${ui.mob === id ? 'on' : ''}" data-act="mob" data-id="${id}" aria-label="${label}" ${ui.mob === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${n}</span>${alert[id] ? '<i class="pulse"></i>' : ''}</button>`).join('');
}

// ============================================================ paint
const REGIONS: [string, () => string][] = [['#r-top', rTop], ['#r-relics', rRelics], ['#r-banner', rBanner], ['#r-side', rSide], ['#r-head', rHead], ['#r-tabs', rTabs],
  ['#r-live', rLive], ['#r-log', rLog], ['#r-body', rBody], ['#r-rtabs', rRightTabs], ['#r-right', rRight], ['#r-detail', rDetail], ['#r-mob', rMob]];
const last: Record<string, string> = {};
function paint() {
  if (pointerDown) { dirty = true; return; }
  dirty = false;
  const act = document.activeElement;
  const typing = act && /^(SELECT|INPUT|TEXTAREA)$/.test(act.tagName) && act.id !== 'search' ? act : null;
  for (const [sel, fn] of REGIONS) {
    const html = fn();
    if (html === last[sel]) continue;
    const el = $(sel);
    if (typing && el.contains(typing)) { dirty = true; continue; }
    // A focused button inside the region is about to be replaced: find its twin afterwards so keyboard users keep their place.
    const held = act instanceof HTMLElement && act !== document.body && el.contains(act) ? focusKey(act) : null;
    el.innerHTML = html;
    last[sel] = html;
    if (held) twin(held, el)?.focus({ preventScroll: true });
  }
  $('#search-wrap').hidden = ui.rightTab !== 'vault';
  document.body.dataset.mob = ui.mob;
  document.body.dataset.drawer = ui.drawer;
  // The Quick Save box keeps what was typed or pasted across repaints of its panel.
  const qs = document.querySelector<HTMLTextAreaElement>('#qs-text');
  if (qs && qs !== act && qs.value !== ui.qs) qs.value = ui.qs;
  document.body.dataset.view = S.view.split(':')[0];
  syncDrawer();
  syncInspect();
}
/** A slide-over drawer (tablet widths) is a dialog while it is open: labelled, focus moved inside, focus returned on close. */
let drawerShown = '', drawerReturn: (() => void) | null = null;
function syncDrawer() {
  if (ui.drawer === drawerShown) return;
  const was = drawerShown; drawerShown = ui.drawer;
  for (const id of ['side', 'right']) { const el = $('#' + id);
    if (ui.drawer === id) { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.tabIndex = -1; } else { el.removeAttribute('role'); el.removeAttribute('aria-modal'); el.removeAttribute('tabindex'); } }
  if (ui.drawer) {
    if (!was) drawerReturn = rememberFocus();
    // The drawer slides in with a visibility transition and cannot take focus until its first frame has been drawn.
    const id = ui.drawer; setTimeout(() => { if (ui.drawer !== id) return; const el = $('#' + id); (el.querySelector<HTMLElement>('.sk.on, [role="tab"][aria-selected="true"]') ?? focusables(el)[0] ?? el).focus({ preventScroll: true }); }, 50);
  } else { drawerReturn?.(); drawerReturn = null; }
}
/** What an inspection key ("item:<id>", "mon:<id>" or "mon:<id>:open") shows. */
function inspectCard(key: string): string | null {
  const [kind, id, flag] = key.split(':'), kit = { tile: (i: string) => tile(i), pic };
  return kind === 'item' ? itemCard(S, id, kit) : kind === 'mon' ? monsterCard(S, id, kit, flag === 'open') : null;
}
function frame() {
  const a = S.activity;
  const f = Math.min(1, acc / TICK_MS);
  let p = 0;
  if (a?.kind === 'skill') {
    const def = stepFor(S, ACTIONS[a.actionId]);
    p = def.mine ? (a.dmg ?? 0) / def.mine.dur : a.resting ? a.progress / def.ticks : (a.progress + actionSpeed(S, def, collectMods(S)) * f) / def.ticks;
  } else if (a?.kind === 'combat') p = a.respawn > 0 ? 0 : (TURN_TICKS - a.turnTimer + f) / TURN_TICKS;
  const w = Math.min(100, p * 100).toFixed(1) + '%';
  document.querySelectorAll<HTMLElement>('[data-prog]').forEach(el => { el.style.width = w; });
  requestAnimationFrame(frame);
}

// ============================================================ modals
let modalReturn: (() => void) | null = null;
/** Open a dialog (or replace the open one's content). Focus moves inside; where it was is remembered for `closeModal`. */
function openModal(html: string, kind: string) {
  const m = $('#modal'), at = document.activeElement as HTMLElement | null;
  // Re-rendering an open dialog (a settings switch, another menu page): stay on the same control.
  const stay = ui.modal && at && m.contains(at) ? focusKey(at) : null;
  if (!ui.modal) modalReturn = rememberFocus();
  ui.modal = kind;
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  const sheet = m.firstElementChild as HTMLElement, title = sheet.querySelector('h2');
  if (title) { title.id = 'modal-title'; sheet.setAttribute('aria-labelledby', 'modal-title'); } else sheet.setAttribute('aria-label', 'RuneStone');
  m.hidden = false;
  ((stay && twin(stay, m)) || sheet.querySelector<HTMLElement>('button,textarea') || sheet).focus({ preventScroll: true });
}
function closeModal() {
  if (!ui.modal) return;
  ui.modal = null; $('#modal').hidden = true; $('#modal').innerHTML = '';
  modalReturn?.(); modalReturn = null;
}

function welcomeBack(sum: OfflineSummary) {
  const xp = Object.entries(sum.xp).sort((a, b) => b[1]! - a[1]!).map(([id, v]) => { const lv = sum.levels[id as SkillId];
    return `<div class="wrow">${icon(SKILLS[id as SkillId].icon, SKILLS[id as SkillId].color)}<span>${SKILLS[id as SkillId].name}</span>${lv ? `<em class="lvup">${lv[0]} → ${lv[1]}</em>` : ''}<b class="cy">+${compact(v!)} XP</b></div>`; }).join('');
  const gained = Object.entries(sum.items).filter(([, q]) => q > 0).sort((a, b) => ITEMS[b[0]].value * b[1] - ITEMS[a[0]].value * a[1]);
  const used = Object.entries(sum.items).filter(([, q]) => q < 0);
  const how = sum.died ? `<p class="neg"><b>You were slain</b> while away. The Gravewarden has taken his fee.</p>` : sum.teleported ? `<p class="warnc"><b>You escaped the fight</b> by Teleport Stone or Feather Step when things turned dangerous.</p>` : sum.stoppedReason ? `<p class="warnc">Work stopped early: ${sum.stoppedReason}.</p>` : '';
  const sip = sum.siphons ?? 0;
  const notes = (sum.tokens ? `<p class="dim">${icon('gem', '#D4AF37')} ${sum.tokens} Runic Token${sum.tokens > 1 ? 's' : ''} earned while you were away.</p>` : '') + (sum.trailSteps ? `<p class="dim">${icon('scroll', '#D4AF37')} ${sum.trailSteps} Treasure Trail step${sum.trailSteps > 1 ? 's' : ''} finished while you were away.</p>` : '')
    + (sip > 2 ? `<p class="dim">${sip} automatic siphons this offline window. After the first two they pay ${OFFLINE_SIPHON_TAPER[2] * 100}%, and from the fifth ${OFFLINE_SIPHON_TAPER[4] * 100}%. Siphons made while you play always pay in full.</p>` : '');
  openModal(`<div class="wb-h">${CREST}<div><h2>Welcome Back to RuneStone</h2><p>You were away for <b>${dur(sum.awayMs)}</b>${sum.capped ? ' — progress is banked for the first <b>12 hours</b>' : ''}. ${sum.activityLabel === 'Idle' ? 'Nothing was running.' : `Your task: <b>${sum.activityLabel}</b>.`}</p></div></div>
    ${how}${notes}
    <div class="wb-g"><div><h4>Experience</h4>${xp || '<p class="dim">None gained.</p>'}</div>
    <div><h4>Vault</h4>${sum.gc ? `<div class="wrow">${icon('coins', '#D4AF37')}<span>Gold Crowns</span><b class="${sum.gc < 0 ? 'neg' : 'gd'}">${sum.gc > 0 ? '+' : '−'}${compact(Math.abs(sum.gc))}</b></div>` : ''}${sum.kills ? `<div class="wrow">${icon('skull')}<span>Creatures slain</span><b>${fmt(sum.kills)}</b></div>` : ''}
      ${gained.slice(0, 14).map(([id, q]) => `<div class="wrow">${icon(ITEMS[id].icon, ITEMS[id].tint)}<span>${ITEMS[id].name}</span><b>+${compact(q)}</b></div>`).join('')}${gained.length > 14 ? `<p class="dim">…and ${gained.length - 14} more kinds of loot.</p>` : ''}
      ${used.map(([id, q]) => `<div class="wrow used">${icon(ITEMS[id].icon, ITEMS[id].tint)}<span>${ITEMS[id].name} used</span><b>${compact(q)}</b></div>`).join('')}
      ${!gained.length && !sum.gc && !used.length ? '<p class="dim">No changes.</p>' : ''}</div></div>
    <div class="m-a"><button class="btn gold" data-act="modal-close">Continue</button></div>`, 'welcome');
}

// ============================================================ persistence
function save() {
  S.lastSeen = Date.now();
  try { localStorage.setItem(SAVE_KEY, serialize(S)); ui.savedAt = Date.now(); return true; } catch { return false; }
}
function validView(v: string) { return v === 'combat' || v === 'exchange' || (v.startsWith('skill:') && SKILLS[v.slice(6) as SkillId]?.implemented && SKILLS[v.slice(6) as SkillId].category !== 'combat'); }
function load(): PlayerState {
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) { const s = deserialize(raw); if (!validView(s.view)) s.view = 'skill:forestry'; return s; } } catch { /* fall through to a new game */ }
  return newPlayer();
}
async function exportSave() {
  save();
  const json = JSON.stringify(JSON.parse(serialize(S)), null, 1);
  if (downloads) {
    try { await downloads.save({ filename: 'runestone_save.json', data: json }); toast('gold', 'Saved runestone_save.json', 'save'); return; }
    catch (e: any) { if (e?.code === 'declined') return; }
  } else if (!(window as any).claude) {
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = 'runestone_save.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('gold', 'Downloading runestone_save.json', 'save'); return; } catch { /* show the text instead */ }
  }
  openModal(`<h2>Export save</h2><p>Copy this text into a file named <code>runestone_save.json</code>. Import reads it back.</p><textarea id="export-text" readonly spellcheck="false"></textarea><div class="m-a"><button class="btn gold" data-act="copy-save">Copy to clipboard</button><button class="btn" data-act="modal-close">Close</button></div>`, 'export');
  ($('#export-text') as HTMLTextAreaElement).value = json;
}
function applyImport(text: string, errSel = '#import-err') {
  try {
    const next = fromSaveText(text);
    if (!validView(next.view)) next.view = 'skill:forestry';
    next.lastSeen = Date.now(); // imported saves do not earn offline time
    S = next; ui.log = []; ui.sel = null;
    applySettings(); save(); closeModal(); paint(); toast('gold', 'Save imported', 'save');
    for (const note of migrationNotes) toast('gold', note, 'rune', 15000);
  } catch (e: any) {
    const err = $(errSel); if (err) err.textContent = e?.message?.includes('RuneStone') ? e.message : 'That text is not a valid RuneStone save. Paste the Base64 string or the JSON from Export.';
  }
}

// ============================================================ input
function go(view: string) { S.view = view; if (view.startsWith('skill:')) ui.lastSkill = view; ui.mob = 'stage'; ui.drawer = ''; $('#stage').scrollTop = 0; }
const handlers: Record<string, (d: DOMStringMap, el: HTMLElement) => void> = {
  view: d => { if (d.ctab) ui.combatTab = d.ctab; if (d.skill && d.skill !== 'bounty') ui.side = d.skill; if (d.group && d.view) ui.group[d.view.slice(6)] = d.group; go(d.view!); },
  group: d => { const sk = skillOfView(); if (sk) ui.group[sk] = d.id!; },
  ctab: d => { ui.combatTab = d.id!; },
  cxtab: d => { ui.codexTab = d.id!; },
  sxtab: d => { ui.sanctumTab = d.id!; },
  skytab: d => { ui.skyTab = d.id!; },
  'sky-ship': d => { ui.skyShip = Number(d.id); },
  'sky-pick': d => { const v = Number(d.v), id = Number(d.id), p = (ui.skyPick[v] ??= []); const i = p.indexOf(id); if (i >= 0) p.splice(i, 1); else if (p.length < SHIP_CREW) p.push(id); },
  'sky-auto': d => { ui.skyPick[Number(d.id)] = autoCrew(S, Math.min(ui.skyShip, S.sky.ships.length - 1), S.sky.board[Number(d.id)]); },
  'sky-launch': d => { const vi = Number(d.id); if (fail(launch(S, Math.min(ui.skyShip, S.sky.ships.length - 1), vi, ui.skyPick[vi] ?? []))) { ui.skyPick = {}; ui.skyShip = Math.max(0, S.sky.ships.findIndex(sh => !sh.voyage)); play('splash'); } },
  'sky-collect': d => { const r = skyCollect(S, Number(d.id)); if (!r) return; play(r.ok ? 'fanfare' : 'fumble');
    openModal(`<h2>${r.ok ? 'The voyage succeeded' : 'The voyage failed'}</h2><p>The roll was against a ${r.pct}% chance.</p>${r.ok ? `<p>${fmt(r.chimes)} chimes${r.goods.map(g => ` · ${g[1]} × ${ITEMS[g[0]].name}`).join('')}${r.fragment ? ` · a fragment of the ${r.fragment.startsWith('set_') ? SUPERIOR_SETS.find(x => 'set_' + x.id === r.fragment)!.name + ' set' : SCRIM[r.fragment].name} blueprint` : ''}${r.blueprint ? ' <b class="gd">(blueprint complete)</b>' : ''}${r.story ? ` · <b class="gd">${TRAITS3[r.story].story} is told</b>` : ''}${r.trophy ? ' · <b class="gd">a Celestial Astrolabe</b>' : ''}</p>` : '<p class="dim">The crew still learned something: half voyage XP.</p>'}${r.sector !== undefined ? `<p class="ok"><b>New sector charted: ${SECTORS[r.sector].name}</b></p>` : ''}${r.injured ? `<p class="neg">${r.injured} was injured and needs two hours, or a Healing Draught.</p>` : ''}${r.ranks.length ? `<p>Promoted: ${[...new Set(r.ranks)].join(', ')}.</p>` : ''}<div class="m-a"><button class="btn gold" data-act="modal-close">Carry on</button></div>`, 'voyage'); },
  'sky-hire': d => { fail(hire(S, Number(d.id))); },
  'sky-tavern': () => { fail(refreshTavern(S)); },
  'sky-dismiss': d => skyDismiss(S, Number(d.id)),
  'sky-treat': d => { fail(treat(S, Number(d.id))); },
  'sky-part': d => { if (fail(upgradePart(S, Number(d.ship), Number(d.id)))) play('anvil'); },
  'sky-lifeboat': () => { fail(buyLifeboat(S)); },
  'sky-carve': d => { if (fail(carve(S, d.id!))) play('sparkle'); },
  'sky-pocket': d => setPocket(S, d.id || null),
  'sky-toggle': () => { S.sky.pocket.on = !S.sky.pocket.on; },
  'sky-superior': d => { if (fail(makeSuperior(S, d.set!, d.id!))) play('anvil'); },
  'trail-hub': () => { ui.codexTab = 'trailhub'; go('codex'); },
  'clue-open': d => { if (fail(openClue(S, d.id!))) play('sparkle'); },
  'clue-claim': () => { if (claimStep(S)) play('sparkle'); },
  'clue-verify': () => { fail(verifyGear(S)); },
  'clue-rune': d => { play(pressRune(S, Number(d.id)) ? 'ui' : 'fumble'); },
  'clue-skip': () => { fail(skipPuzzle(S)); },
  'clue-reroll': () => { fail(rerollStep(S)); },
  'clue-master': () => { fail(combineMaster(S)); },
  'clue-down': d => { fail(downgrade(S, d.id!)); },
  'clue-jump': () => { const st = activeStep(S); if (!st) return;
    if (st.kind === 'kill') { ui.bf = { realm: 'all', style: 'all', intel: 'all', q: MONSTERS[st.id].name }; ui.combatTab = MONSTERS[st.id].boss ? 'bosses' : 'bestiary'; go('combat'); }
    else { const act = st.kind === 'skill' ? ACTIONS[st.id] : ACTION_LIST_UI.find(x => x.outputs?.[0].item === st.id); if (act) { ui.group[act.skill] = act.group; go('skill:' + act.skill); } } },
  'casket-open': d => casketReveal(d.id!),
  'trail-buy': d => { fail(buyTrail(S, d.id!)); },
  dye: d => { if (fail(applyDye(S, d.id!))) celebrate('Your weapon glows with prismatic dye!'); },
  plant: d => { fail(plant(S, Number(d.plot), d.id!)); },
  compost: d => { fail(compost(S, Number(d.plot), Number(d.id))); },
  'harvest-all': () => { const n = harvestAll(S); if (n) { play('sparkle'); toast('gold', `Harvested ${n} plot${n > 1 ? 's' : ''}`, 'leaf'); } },
  sundrop: () => { fail(sundrop(S)); },
  house: d => { fail(house(S, Number(d.pen), d.id!)); },
  'ranch-fill': d => { const n = fill(S, Number(d.pen)); toast(n ? 'gold' : 'bad', n ? `Trough stocked with ${fmt(n)}` : 'Nothing in the vault that these creatures eat', 'boar'); },
  'ranch-collect': d => { const n = collect(S, Number(d.pen)); if (n) { play('coin'); toast('gold', `Collected ${n} produce`, 'boar'); } },
  'ranch-sell': d => { const b = sellAnimal(S, Number(d.pen), Number(d.idx)); if (b) toast('gold', `Traded for ${b} Ranch Beans`, 'coins'); },
  totem: d => { if (fail(setTotem(S, Number(d.id), Number(d.pen), Number(d.idx)))) { chime('level'); celebrate('A Ranch Totem has been raised!'); } },
  'ranch-buy': d => { fail(buyRanch(S, d.id!)); },
  'sanctum-up': d => { if (fail(upgrade(S, d.id!))) { chime('level'); celebrate(`${BUILDINGS.find(b => b.id === d.id)!.name} reached tier ${tierOf(S, d.id!)}!`); } },
  worker: d => { S.sanctum.workers[d.id!] = !workerOn(S, d.id!); },
  menu: d => { chime('ui'); openMenu(d.id || 'menu'); },
  mute: () => { S.settings.mute = !S.settings.mute; syncAudio(); save(); play('ui'); if (ui.modal === 'menu') openMenu('settings'); },
  set: d => { const z = S.settings as any, id = d.id!; if (id === 'density') z.density = z.density === 'compact' ? 'comfortable' : 'compact'; else if (id === 'rolls') z.rolls = z.rolls === 'brief' ? 'full' : 'brief'; else z[id] = !z[id]; applySettings(); save(); chime('ui'); openMenu(d.back || 'settings'); },
  'name-save': () => { const n = cleanName(($('#name-inp') as HTMLInputElement).value); if (!n) return void toast('bad', 'A name needs 2 to 24 characters', 'warn'); S.playerName = n; S.settings.named = true; save(); openMenu('character'); toast('gold', `You are ${displayName(S)}`); },
  title: d => { const t = TITLES.find(x => x.id === d.id); S.selectedTitleId = t && t.has(S) ? t.id : null; save(); openMenu('character'); },
  'b64-copy': () => { const el = $('#b64-out') as HTMLTextAreaElement; navigator.clipboard.writeText(el.value).then(() => toast('gold', 'Save string copied', 'save'), () => { el.select(); toast('bad', 'Copy was blocked: the text is selected, copy it by hand', 'warn'); }); },
  'load-go': () => applyImport(($('#load-text') as HTMLTextAreaElement).value, '#load-err'),
  extab: d => { ui.exTab = d.id!; },
  rtab: d => { ui.rightTab = d.id!; },
  vtab: d => { ui.vaultTab = d.id!; },
  mob: d => {
    if (d.id === 'more') { openMenu('save'); return; }
    // "Active" twice in a row jumps to whatever is running.
    if (d.id === 'stage' && ui.mob === 'stage' && S.activity) { const a = S.activity; if (a.kind === 'combat') { ui.combatTab = 'arena'; go('combat'); } else go('skill:' + ACTIONS[a.actionId].skill); return; }
    ui.mob = d.id!;
  },
  drawer: d => { ui.drawer = ui.drawer === d.id ? '' : d.id!; },
  'drawer-close': () => { ui.drawer = ''; },
  'qs-copy': () => {
    const code = toBase64(S), done = () => toast('gold', 'Quick Save Code copied. Paste it into RuneStone on your other device.', 'save', 6000);
    const byHand = () => { ui.qs = code; paint(); const el = $('#qs-text') as HTMLTextAreaElement; el.focus(); el.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* blocked */ } if (ok) done(); else toast('warnc', 'Copy was blocked: the code is selected in the box, copy it by hand', 'warn', 6000); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code).then(done, byHand); else byHand();
  },
  'qs-paste': () => {
    const blocked = () => toast('warnc', 'This browser will not paste for you: tap the box and choose Paste', 'warn', 6000);
    if (navigator.clipboard?.readText) navigator.clipboard.readText().then(t => { ui.qs = t.trim(); ui.qsErr = ''; if (!ui.qs) blocked(); paint(); }, blocked); else blocked();
  },
  'qs-load': () => {
    const text = (($('#qs-text') as HTMLTextAreaElement | null)?.value ?? ui.qs).trim(), before = S;
    if (!text) { ui.qsErr = 'Paste a Quick Save Code first.'; return; }
    applyImport(text, '#qs-err');
    if (S !== before) { ui.qs = ''; ui.qsErr = ''; } else ui.qsErr = 'That is not a valid Quick Save Code. Copy it again on the other device and paste the whole of it.';
  },
  sel: d => { ui.sel = d.id || null; },
  start: d => { const def = ACTIONS[d.id!]; if (!def || !fail(chainBlocker(S, def))) return; stopActivity(S); fail(startAction(S, d.id!)); },
  stop: () => stopActivity(S),
  fight: d => { stopActivity(S); ui.log = []; if (fail(startCombat(S, d.id!))) { ui.combatTab = 'arena'; go('combat'); } },
  upgrade: d => { const why = buyUpgrade(S, d.id!); if (why) toast('warnc', why, 'gem'); else { toast('gold', `${UPGRADES[d.id!].name} rank ${rankOf(S, d.id!)}`, 'gem'); } },
  surge: () => { if (seizeSurge(S)) toast('cyan', 'Seized!', 'sparkles'); },
  'bounty-auto': () => { S.combat.bountyAuto = !S.combat.bountyAuto; if (S.combat.bountyAuto && !S.bountyTask) fail(assignBounty(S)); },
  breath: () => { if (catchBreath(S)) toast('', 'You catch your breath', 'heart', 1500); },
  equip: d => { fail(equip(S, d.id!)); },
  unequip: d => unequip(S, d.slot as EquipSlot),
  unrig: () => unequipRig(S),
  use: d => { fail(consume(S, d.id!)); },
  open: d => { const it = ITEMS[d.id!]; const got = openItem(S, d.id!); if (got.length) toast('cyan', `${it.name}: ${got.join(', ')}`, it.icon); },
  unbait: () => { S.bait = null; },
  summon: d => { if (fail(summon(S, d.id!))) toast('cyan', `${FAMILIARS[ITEMS[d.id!].summons!].name} summoned`, ITEMS[d.id!].icon); },
  dismiss: () => dismiss(S),
  famauto: () => { S.familiarAuto = !S.familiarAuto; },
  augment: d => { if (fail(augment(S, d.id!))) toast('gold', `${ITEMS[d.id!].name} augmented`, 'augmentor'); },
  gizmo: d => { const r = installGizmo(S, d.id!, Number(d.slot), d.perk!); if (r.error) fail(r.error); else toast('gold', `${PERKS[d.perk!].name} ${ROMAN[r.rank!]} fitted: ${PERKS[d.perk!].ranks[r.rank! - 1]}`, PERKS[d.perk!].icon, 7000); },
  siphon: d => { const xp = SIPHON_XP[ITEMS[d.id!].tier]; if (fail(siphon(S, d.id!))) toast('gold', `Siphoned ${fmt(xp)} Aethertech XP`, 'siphon'); },
  autosiphon: () => { S.autoSiphon = !S.autoSiphon; },
  'machine-mode': d => { fail(setMachine(S, d.id as 'off' | 'alchemy' | 'condense')); },
  'machine-item': d => { fail(setMachine(S, S.machine.mode, d.id!)); },
  grubs: () => { if (fail(buy(S, 'marsh_grubs', 100))) S.bait = 'marsh_grubs'; },
  sell: d => { const n = d.qty === 'all' ? count(S, d.id!) : Number(d.qty); const gc = sell(S, d.id!, n); if (gc) play('coin'); if (gc) toast('gold', `Sold for ${fmt(gc)} GC`, 'coins'); },
  buy: d => { fail(buy(S, d.id!, Number(d.qty))); },
  slot: d => { fail(slotRelic(S, d.id!)); },
  unslot: d => unslotRelic(S, d.id!),
  bar: d => { fail(toggleBar(S, d.id!)); },
  barmove: d => moveBar(S, d.id!, Number(d.dir) as 1 | -1),
  barauto: () => { const st = playerStats(S);
    S.combat.bar = ABILITY_LIST.filter(a => (a.style === st.style || a.style === 'any') && abilityUnlocked(S, a) && (a.requires !== 'shield' || st.shieldTier > 0)).sort((a, b) => b.level - a.level).slice(0, BAR_SLOTS).map(a => a.id); },
  potion: d => { const l = S.combat.autoPotions, i = l.indexOf(d.id!); if (i >= 0) l.splice(i, 1); else l.push(d.id!); },
  'open-group': d => { ui.group[d.skill!] = d.id!; go('skill:' + d.skill); },
  'bounty-get': () => { fail(assignBounty(S)); },
  harvest: d => { if (harvest(S, Number(d.plot))) play('sparkle'); },
  'bounty-drop': () => { S.bountyTask = null; },
  reward: d => { if (fail(buyReward(S, d.id!))) toast('gold', 'Reward claimed', 'skull'); },
  'save-now': () => { const ok = save(); toast(ok ? 'gold' : 'bad', ok ? 'Game saved' : 'This browser is blocking storage — use Export instead', 'save'); },
  export: () => { exportSave(); },
  'copy-save': () => { navigator.clipboard.writeText(($('#export-text') as HTMLTextAreaElement).value).then(() => toast('gold', 'Save copied', 'save'), () => { ($('#export-text') as HTMLTextAreaElement).select(); toast('bad', 'Copy was blocked — the text is selected, press Ctrl/⌘+C', 'warn'); }); },
  import: () => openModal(`<h2>Import a save</h2><p>Choose your <code>runestone_save.json</code> or paste its contents. This replaces the current character.</p><input type="file" id="import-file" accept=".json,application/json,text/plain"><textarea id="import-text" spellcheck="false" placeholder='{"version":1, …}'></textarea><p id="import-err" class="neg"></p><div class="m-a"><button class="btn gold" data-act="import-go">Load this save</button><button class="btn" data-act="modal-close">Cancel</button></div>`, 'import'),
  'import-go': () => applyImport(($('#import-text') as HTMLTextAreaElement).value),
  reset: () => openModal(`<h2>Reset the game?</h2><p>This erases your character, vault and every level. It cannot be undone. Export a save first if you might want it back.</p><div class="m-a"><button class="btn bad" data-act="reset-go">Erase everything</button><button class="btn" data-act="modal-close">Keep playing</button></div>`, 'reset'),
  'reset-go': () => { S = newPlayer(); ui.log = []; ui.sel = null; save(); closeModal(); toast('gold', 'A new adventure begins', 'rune'); },
  'modal-close': () => closeModal(),
  insp: (d, el) => toggleInspect(d.insp, el),
  'insp-close': () => closeInspect(),
};

function onInput(el: HTMLInputElement | HTMLSelectElement) {
  const key = el.dataset.inp, c = S.combat;
  if (key === 'qs') { ui.qs = el.value; return; }
  if (key === 'eat') { c.autoEatPct = Number(el.value); $('#lbl-eat').textContent = el.value + '%'; }
  else if (key === 'telepct') { c.teleportPct = Number(el.value); $('#lbl-telepct').textContent = el.value + '%'; }
  else if (key === 'tele') c.useTeleport = (el as HTMLInputElement).checked;
  else if (key === 'trainMelee' || key === 'trainRanged' || key === 'trainMagic') (c as any)[key] = el.value;
  else if (key === 'set-sfx') { S.settings.sfx = Number(el.value); const l = document.querySelector('#lbl-sfx'); if (l) l.textContent = el.value + '%'; syncAudio(); save(); play('ui'); }
  else if (key?.startsWith('bf-')) { (ui.bf as any)[key.slice(3)] = el.value; paint(); }
}

// ============================================================ boot + loops
function loop() {
  const now = Date.now();
  const dt = now - lastWall;
  lastWall = now;
  if (dt > 30_000) {             // the tab slept: batch-simulate instead of replaying tick by tick
    const sum = simulateOffline(S, dt);
    acc = 0; S.lastSeen = now; sampleXp(true); xpQueue.clear(); hpSeen = S.hp;
    if (dt >= 300_000 && S.settings.welcome) welcomeBack(sum); else toast('cyan', `Caught up ${dur(dt)} of progress`, 'clock');
    paint();
    return;
  }
  acc += dt;
  let n = 0;
  while (acc >= TICK_MS) { tick(S); acc -= TICK_MS; n++; }
  if (n) { S.lastSeen = now; sampleXp(); chime('tick'); paint(); flushFx(); }
}

// ============================================================ keyboard shortcuts (dispatcher and rules: ui/hotkeys.ts)
const SKILL_VIEWS = SKILL_LIST.filter(sk => sk.implemented && sk.category !== 'combat').map(sk => 'skill:' + sk.id);
function stepSkill(dir: number) { const i = SKILL_VIEWS.indexOf(S.view); go(SKILL_VIEWS[i < 0 ? Math.max(0, SKILL_VIEWS.indexOf(ui.lastSkill)) : (i + dir + SKILL_VIEWS.length) % SKILL_VIEWS.length]); }
const pressable = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].filter(b => !b.disabled && b.checkVisibility());
/** F: seize whatever surge is on offer (Felling Focus, Vein Surge). */
function seizeNow() {
  const b = pressable('#stage [data-act="surge"]')[0];
  if (!b) return toast('', 'No surge to seize right now', 'info', 1800);
  handlers[b.dataset.act!](b.dataset, b);
}
const rightTab = (id: string) => { ui.rightTab = id; };
const HOTKEYS: Hotkey[] = [
  { id: 'skills', keys: ['1'], group: 'Views', label: 'Skills: your last skill station', run: () => go(ui.lastSkill) },
  { id: 'combat', keys: ['2'], group: 'Views', label: 'Combat Arena', run: () => go('combat') },
  { id: 'sanctum', keys: ['3'], group: 'Views', label: 'Runic Sanctum', run: () => go('sanctum') },
  { id: 'skyport', keys: ['4'], group: 'Views', label: 'Astral Skyport', run: () => go('skyport') },
  { id: 'codex', keys: ['5'], group: 'Views', label: 'Codex', run: () => go('codex') },
  { id: 'exchange', keys: ['6'], group: 'Views', label: 'Astral Exchange', run: () => go('exchange') },
  { id: 'prev', keys: ['['], group: 'Views', label: 'Previous skill', run: () => stepSkill(-1) },
  { id: 'next', keys: [']'], group: 'Views', label: 'Next skill', run: () => stepSkill(1) },
  { id: 'vault', keys: ['v'], group: 'Panels', label: 'Vault', run: () => rightTab('vault') },
  { id: 'gear', keys: ['e'], group: 'Panels', label: 'Equipment', run: () => rightTab('gear') },
  { id: 'search', keys: ['/'], group: 'Panels', label: 'Search the vault', run: () => { rightTab('vault'); setTimeout(() => ($('#search') as HTMLInputElement).focus(), 0); } },
  { id: 'surge', keys: ['f'], group: 'Actions', label: 'Seize a Felling Focus, Vein Surge or Feeding Frenzy', run: seizeNow },
  { id: 'revo', keys: ['r'], group: 'Actions', label: 'Refill the Revolution bar with your best abilities', run: () => handlers.barauto({}, document.body) },
  { id: 'menu', keys: ['m'], group: 'Menu', label: 'Game Menu', run: () => openMenu('menu') },
  { id: 'keys', keys: ['?'], group: 'Menu', label: 'This list of shortcuts', run: () => openMenu('keys') },
];
/** " (K)" for a tooltip, or nothing when shortcuts are switched off. */
const kc = (id: string) => (S.settings.hotkeys ? ` (${keycap(HOTKEYS.find(h => h.id === id)!.keys[0])})` : '');
const kbd = (k: string) => `<kbd>${keycap(k)}</kbd>`;
function keysHtml() {
  const on = S.settings.hotkeys;
  return `<div class="setrow"><div><b>Keyboard shortcuts</b><small>Single keys for views and quick actions on desktop. They never fire while you type in a field or hold Ctrl, Alt or ⌘. ${kbd('escape')} and ${kbd('Tab')} work either way.</small></div><button class="btn sw${on ? ' gold' : ''}" data-act="set" data-id="hotkeys" data-back="keys" aria-pressed="${on}">${on ? 'On' : 'Off'}</button></div>
    ${isDesktop() ? '' : '<p class="note">Shortcuts need a window at least 1024 px wide. On this screen only Esc and Tab apply.</p>'}
    ${(['Views', 'Panels', 'Actions', 'Menu'] as const).map(g => `<h4>${g}</h4><dl class="keys${on ? '' : ' off'}">${HOTKEYS.filter(h => h.group === g).map(h => `<div><dt>${h.keys.map(kbd).join(' ')}</dt><dd>${h.label}</dd></div>`).join('')}</dl>`).join('')}
    <h4>Always available</h4><dl class="keys"><div><dt>${kbd('escape')}</dt><dd>Close the topmost card, dialog or drawer. With nothing open, open the Game Menu.</dd></div><div><dt>${kbd('Tab')} ${kbd('Shift')}+${kbd('Tab')}</dt><dd>Move between controls. Inside a dialog or drawer, focus stays inside it. Focusing an item shows its details.</dd></div><div><dt>${kbd('Enter')} ${kbd(' ')}</dt><dd>Press the focused control.</dd></div></dl>`;
}

export function boot() {
  S = load();
  ctx.listener = e => {
    if (e.type === 'levelup') { chime('level'); celebrate(`${SKILLS[e.skill].name} reached Level ${e.level}!`, e.skill); }
    else if (e.type === 'xp') { const q = xpQueue.get(e.skill) ?? { amount: 0, boosted: false }; q.amount += e.amount; q.boosted ||= e.boosted; xpQueue.set(e.skill, q); return; }
    else if (e.type === 'fx') return onFx(e);
    else if (e.type === 'teleport' || e.type === 'death') play('rumble');
    if (e.type === 'log') { if (S.settings.rolls === 'brief' && e.cls === 'miss') return; ui.log.unshift(e); if (ui.log.length > 70) ui.log.length = 70; }
    else if (e.type === 'toast') toast(e.cls, e.text, e.icon);
    else if (e.type === 'stopped') { toast('warnc', `Stopped: ${e.reason}`, 'warn'); announce(`Stopped: ${e.reason}`); }
    else if (e.type === 'death') toast('bad', 'You died. The Gravewarden has taken his fee.', 'skull');
    else if (e.type === 'teleport') toast('cyan', `${e.by} used — you escaped.`, 'stone');
    else if (e.type === 'completionist') setTimeout(() => openModal(`<div class="wb-h">${CREST}<div><h2>Max Guild</h2><p>All <b>${LIVE_SKILLS.length} skills</b> stand at level 99. The Max Guild Banner hangs in your vault, and its mark sits beside your name.</p></div></div><p>Virtual levels run on to 120 for anyone who is not finished.</p><div class="m-a"><button class="btn gold" data-act="modal-close">Raise the banner</button></div>`, 'completionist'), 0);
  };
  $('#crest').innerHTML = CREST;

  for (const note of migrationNotes) toast('gold', note, 'rune', 15000);
  const away = Date.now() - S.lastSeen;
  let sum: OfflineSummary | null = null;
  if (away > 5000) sum = simulateOffline(S, away);
  S.lastSeen = lastWall = Date.now();

  document.addEventListener('click', e => {
    const el = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!el || (el as HTMLButtonElement).disabled) { if ((e.target as HTMLElement).id === 'modal' && ui.modal !== 'welcome') closeModal(); return; }
    // Safari keeps focus on a slider or select after a click elsewhere; release it so its panel can repaint.
    const f = document.activeElement as HTMLElement | null;
    if (f && f !== el && /^(SELECT|INPUT)$/.test(f.tagName) && f.id !== 'search' && !f.closest('#modal')) f.blur();
    handlers[el.dataset.act!]?.(el.dataset, el);
    pointerDown = false; clearTimeout(upTimer);   // the press is over: repaint at once
    paint();
  });
  document.addEventListener('input', e => { const el = e.target as HTMLInputElement; if (el.id === 'search') { ui.search = el.value; paint(); } else if (el.dataset.inp) onInput(el); });
  document.addEventListener('change', e => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'import-file' && el.files?.[0]) { el.files[0].text().then(t => { ($('#import-text') as HTMLTextAreaElement).value = t; }); return; }
    if (el.dataset.inp) { onInput(el); if (el.tagName !== 'TEXTAREA') { el.blur(); paint(); } }
  });
  initHotkeys({
    keys: HOTKEYS, enabled: () => S.settings.hotkeys, blocked: () => !!ui.modal || inspecting().mode === 'sheet',
    escape: () => { if (inspecting().mode) closeInspect(); else if (ui.modal) closeModal(); else if (ui.drawer) ui.drawer = ''; else return false; return true; },
    idleEscape: () => openMenu('menu'),
    trap: () => (inspecting().mode === 'sheet' ? $('#insp') : ui.modal ? $('#modal .sheet') : ui.drawer ? $('#' + ui.drawer) : null),
    after: paint,
  });
  // A drawer only exists at tablet widths; if the window leaves them it must not stay "open" as a dialog.
  window.addEventListener('resize', () => { if (ui.drawer && (window.innerWidth >= 1024 || window.innerWidth < 768)) { ui.drawer = ''; paint(); } });
  applySettings();
  initInspect(inspectCard);
  for (const ev of ['pointerdown', 'keydown'] as const) document.addEventListener(ev, unlock, { capture: true, passive: true });
  // A picture that fails to load is dropped for the session and its slot shows the built-in icon underneath.
  // (`error` does not bubble, so it is caught on the way down; regions are re-rendered as strings, so an inline onerror would be lost.)
  document.addEventListener('error', e => { const t = e.target; if (t instanceof HTMLImageElement && t.classList.contains('pic')) { artBad.add(t.getAttribute('src')!); t.remove(); } }, true);
  (window as any).__rs = { audio: audioState, audioStats, fx: fxStats, floating: () => $('#fx').children.length, art: { root: ART_ROOT, files: allArt(), broken: artBad }, insp: inspecting, live: liveStats, hotkeys: HOTKEYS.map(h => ({ id: h.id, keys: h.keys, group: h.group })) };
  if (!S.settings.named) toast('cyan', 'Welcome to RuneStone. Name your character any time from the Game Menu (Esc).', undefined, 9000);
  // No region is repainted between a press and its click, or the click would land on a replaced node. On touch screens the
  // click arrives a moment after pointerup (and after a focused field's blur), so the hold is released a beat later.
  window.addEventListener('pointerdown', () => { clearTimeout(upTimer); pointerDown = true; }, true);
  const up = () => { clearTimeout(upTimer); upTimer = setTimeout(() => { pointerDown = false; if (dirty) paint(); }, 80); };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else loop(); });
  window.addEventListener('pagehide', () => save());

  (window as any).claude?.use?.('downloads').then((d: any) => { downloads = d; }, () => {});

  paint();
  if ((window as any).__rs) (window as any).__rs.afterCatchUp = { spawned: fxStats.spawned, played: audioStats.played };   // what the offline batch itself produced: always nothing
  if (sum && away >= 60_000) { if (S.settings.welcome) welcomeBack(sum); else toast('cyan', `Caught up ${dur(Math.min(away, offlineCapTicks(S) * 600))} of progress`, 'clock'); }
  save();
  setInterval(loop, 100);
  setInterval(save, 10_000);   // auto-save every 10 seconds
  requestAnimationFrame(frame);
}
