/* ============================================================================
 * RuneStone V2 interface.
 *
 * Presentation only: every number shown here comes from the engine (rates,
 * blockers, stats) or straight from content. The markup reuses V1's classes,
 * so src/index.html's styles, the icons, the art and the responsive layouts
 * look as they did.
 *
 * Regions are functions returning HTML strings; paint() swaps a region only
 * when its string changed. One delegated click listener reads data-act.
 * ========================================================================== */
import type { Registry } from '../content/registry';
import { buildRegistry, ContentError } from '../content/registry';
import type { Id, ItemDef, RecipeDef, ResourceDef } from '../content/schema';
import { shippedPack } from '../content/shipped';
import { formatIssue } from '../content/validate';
import { count, level, levelForXp, newPlayer, sink, totalLevel, xpTable, type PlayerState, type Sink } from '../engine/core';
import { buy, buyPrice, buyUpgrade, craftBlocker, equipTool, exchangeStock, gatherStats, rankOf, sell, sellPrice, startCraft, startGather, stop, tick, unequipTool, type Result } from '../engine/game';
import { gatherBlocker, toolTypeName } from '../engine/gathering';
import { toolStats, xpMultiplier } from '../engine/modifiers';
import { owedTicks, simulateOffline, type OfflineSummary } from '../engine/offline';
import { craftRates, gatherRates } from '../engine/rates';
import { deserialize, fromCode, SaveError, serialize, STORAGE_KEY, toCode, V1_STORAGE_KEY } from '../engine/save';
import { mixer, play, unlock } from '../audio/synth';
import { announce, focusKey, rememberFocus, twin } from './a11y';
import { itemArt, skillArt, wingArt } from './artManifest';
import { initHotkeys, type Hotkey } from './hotkeys';
import { icon } from './icons';
import { close as closeInspect, initInspect, inspecting, sync as syncInspect, toggle as toggleInspect } from './inspect';

let C: Registry;
let S: PlayerState;
const ui = {
  view: 'skill:forestry', group: {} as Record<Id, string>, rightTab: 'vault' as 'vault' | 'gear' | 'save', vaultTab: 'all', sel: '' as Id,
  search: '', mob: 'stage', drawer: '' as '' | 'side' | 'right', modal: null as string | null, qs: '', qsErr: '', exTab: 'buy' as 'buy' | 'sell',
};
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');
const compact = (n: number) => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : fmt(n); };
const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const pct = (a: number, b: number) => (b <= 0 ? 100 : Math.max(0, Math.min(100, (a / b) * 100)));
const bar = (p: number, cls = '') => `<div class="bar ${cls}"><i style="width:${p.toFixed(1)}%"></i></div>`;
const eta = (hours: number) => (!Number.isFinite(hours) ? '—' : hours < 1 ? `${Math.max(1, Math.round(hours * 60))}m` : hours < 48 ? `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m` : `${Math.floor(hours / 24)}d ${Math.round(hours % 24)}h`);

// ---------------------------------------------------------------- art, tiles, frames
const artBad = new Set<string>();
function pic(src: string | null, eager = false) {
  if (!src || !S.settings.art || artBad.has(src)) return '';
  return `<img class="pic" src="${src}" alt="" width="128" height="128" loading="${eager ? 'eager' : 'lazy'}" decoding="async" draggable="false">`;
}
const TIER_FRAME = ['slate', 'slate', 'slate', 'verdigris', 'bronze', 'cyan', 'cyan', 'gold', 'pinnacle'];
const RARITY_FRAME: Record<string, string> = { common: 'slate', uncommon: 'verdigris', rare: 'cyan', pinnacle: 'pinnacle', mythic: 'mythic', trophy: 'pinnacle' };
const rim = (it: ItemDef) => 'fr-' + (it.rarity ? RARITY_FRAME[it.rarity] : TIER_FRAME[Math.max(0, Math.min(8, it.tier))]);
function tile(id: Id, qty?: number) {
  const it = C.items[id], p = pic(itemArt(it));
  return `<span class="tile t${it.tier} ${rim(it)}${p ? ' has-pic' : ''}" style="--tint:${it.tint ?? '#D4AF37'}" data-insp="item:${id}" role="img" aria-label="${esc(it.name)}${qty !== undefined ? ', ' + fmt(qty) : ''}">${icon(it.icon, it.tint)}${p}${qty !== undefined ? `<b>${compact(qty)}</b>` : ''}</span>`;
}
const io = (id: Id, qty: number, need: boolean) => `<span class="io${need && count(S, id) < qty ? ' short' : ''}" data-insp="item:${id}">${icon(C.items[id].icon, C.items[id].tint)}${qty > 1 ? qty + '× ' : ''}${esc(C.items[id].name)}${need ? `<em>${compact(count(S, id))}</em>` : ''}</span>`;
const provisional = (x: { provisional?: boolean }) => (x.provisional ? '<span class="tag" title="These numbers are first drafts awaiting balance approval.">Provisional</span>' : '');

// ---------------------------------------------------------------- toasts and dialogs
function toast(cls: string, text: string, ic?: string) {
  const box = $('#toasts'), el = document.createElement('div');
  el.className = 'toast ' + cls; el.innerHTML = (ic ? icon(ic) : '') + '<span></span>'; el.querySelector('span')!.textContent = text;
  box.appendChild(el); while (box.children.length > 5) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 4200);
  if (cls === 'gold' || cls === 'bad') announce(text);
}
let modalReturn: (() => void) | null = null;
function openModal(html: string, kind: string) {
  const m = $('#modal');
  if (!ui.modal) modalReturn = rememberFocus();
  ui.modal = kind;
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  const sheet = m.firstElementChild as HTMLElement, title = sheet.querySelector('h2');
  if (title) { title.id = 'modal-title'; sheet.setAttribute('aria-labelledby', 'modal-title'); } else sheet.setAttribute('aria-label', 'RuneStone');
  m.hidden = false;
  (sheet.querySelector<HTMLElement>('button,textarea') ?? sheet).focus({ preventScroll: true });
}
function closeModal() { if (!ui.modal) return; ui.modal = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; modalReturn?.(); modalReturn = null; }
const report = (r: Result, good?: string) => { if (!r.ok) toast('bad', r.reason, 'lock'); else if (good) toast('', good); };

// ---------------------------------------------------------------- helpers over content
const skillOfView = () => (ui.view.startsWith('skill:') ? ui.view.slice(6) : null);
const resourcesOf = (skill: Id) => Object.values(C.resources).filter(r => r.skill === skill && !r.disabled).sort((a, b) => a.level - b.level);
const recipesOf = (skill: Id) => Object.values(C.recipes).filter(r => r.skill === skill && !r.disabled).sort((a, b) => a.level - b.level);
const shopOf = (skill: Id) => Object.values(C.shops).find(s => s.skill === skill) ?? null;
function groupsFor(skill: Id) {
  const g = [...new Set([...resourcesOf(skill).map(r => r.group), ...recipesOf(skill).map(r => r.group)])];
  const shop = shopOf(skill); if (shop) g.push(shop.name);
  return g;
}
const curGroup = (skill: Id) => { const g = groupsFor(skill); return g.includes(ui.group[skill]) ? ui.group[skill] : g[0] ?? ''; };
function xpProgress(skill: Id) {
  const t = xpTable(C.rules.xp.maxVirtualLevel), xp = S.skills[skill] ?? 0, L = levelForXp(C, xp, true);
  const cur = xp - t[L], next = L >= C.rules.xp.maxVirtualLevel ? 0 : t[L + 1] - t[L];
  return { L, cur, next, p: next ? pct(cur, next) : 100 };
}
const activeSkill = () => { const a = S.activity; return !a ? null : a.kind === 'gather' ? C.resources[a.id]?.skill : C.recipes[a.id]?.skill; };
function activityName() {
  const a = S.activity; if (!a) return '';
  return a.kind === 'gather' ? `${C.skills[C.resources[a.id].skill].name}: ${C.resources[a.id].name}` : `${C.skills[C.recipes[a.id].skill].name}: ${recipeName(C.recipes[a.id])}`;
}
const recipeName = (r: RecipeDef) => r.name ?? (r.outputs[0] ? C.items[r.outputs[0].item].name : r.id);

// ---------------------------------------------------------------- regions: top bar, banner, sidebar
function rTop() {
  return `<button class="chip nav-t" data-act="drawer" data-id="side" aria-label="Skills and navigation" aria-expanded="${ui.drawer === 'side'}">${icon('book')}<b>Skills</b></button>
    <button class="chip who" data-act="name" aria-label="Character: ${esc(S.name)}">${esc(S.name)}</button>
    <div class="chip lvl" title="Sum of your ${C.skillList.length} skill levels"><span>Total level</span><b>${fmt(totalLevel(C, S))}</b></div>
    <div class="chip lvl" title="Runic Tokens, earned while training; spent in skill shops"><span>Tokens</span><b>${fmt(S.runic.tokens)}</b></div>
    <button class="chip gold gc" data-act="view" data-view="exchange" aria-label="${fmt(S.gc)} Gold Crowns. Open the Astral Exchange">${icon('coins')}<b>${compact(S.gc)}</b><span>GC</span></button>
    <button class="chip nav-t nav-r" data-act="drawer" data-id="right" aria-label="Vault and equipment" aria-expanded="${ui.drawer === 'right'}">${icon('vault')}<b>Vault</b></button>`;
}
function rBanner() {
  const a = S.activity;
  if (!a) return `<div class="ban idle">${icon('clock')}<div><b>Idle</b><small>Pick a task. It keeps running while you are away, up to ${C.rules.offline.capHours} hours.</small></div></div>`;
  const skill = activeSkill()!, sk = C.skills[skill];
  let rate = '';
  if (a.kind === 'gather') { const r = gatherRates(C, gatherStats(C, S, C.resources[a.id]), C.resources[a.id], xpMultiplier(C, S, skill)); rate = `${compact(r.xpPerHour)} XP/hr`; }
  else rate = `${compact(craftRates(C, C.recipes[a.id], xpMultiplier(C, S, skill)).xpPerHour)} XP/hr`;
  return `<button class="ban" data-act="view" data-view="skill:${skill}">${icon(sk.icon, sk.color)}<div><b>${esc(activityName())}</b><small>${rate} · ${fmt(a.done)} done</small><div class="bar thin"><i data-prog="action"></i></div></div></button>
    <button class="btn stop" data-act="stop">${icon('stop')}Stop</button>`;
}
function rSide() {
  const active = activeSkill();
  return `<div class="side-sum"><span>Total level <b>${fmt(totalLevel(C, S))}</b></span><span>Tokens <b>${fmt(S.runic.tokens)}</b></span></div><div class="side-skills">` + C.categories.map(cat => `<section><h2>${cat.name}</h2>` +
    C.skillList.filter(s => s.category === cat.id).map(s => {
      const on = ui.view === 'skill:' + s.id, x = xpProgress(s.id), cur = on ? ' aria-current="page"' : '';
      const title = `${esc(s.name)} — RuneStone's take on ${esc(s.mirrors)}`;
      if (s.status === 'planned') return `<button class="sk soon${on ? ' on' : ''}"${cur} data-act="view" data-view="skill:${s.id}" title="${title} (planned)"><span class="sk-ic">${icon(s.icon)}</span><span class="nm">${esc(s.name)}</span><span class="tag">Planned</span></button>`;
      return `<button class="sk${on ? ' on' : ''}"${cur} data-act="view" data-view="skill:${s.id}" title="${title}${s.status === 'preview' ? ' (preview: provisional numbers)' : ''}">
        <span class="sk-ic">${icon(s.icon, s.color)}${pic(skillArt(s.id))}</span><span class="nm">${esc(s.name)}</span>${active === s.id ? '<i class="pulse" title="Training now"></i>' : '<span></span>'}<span class="lv">${Math.min(x.L, C.rules.xp.maxLevel)}</span>
        <span class="xp"><i style="width:${x.p.toFixed(1)}%;background:${s.color}"></i></span></button>`;
    }).join('') + '</section>').join('') + `</div><div class="side-hub"><h2 class="hub-h">Exchange</h2>
    <button class="sk ex${ui.view === 'exchange' ? ' on' : ''}"${ui.view === 'exchange' ? ' aria-current="page"' : ''} data-act="view" data-view="exchange"><span class="sk-ic">${icon('scales', '#D4AF37')}${pic(wingArt('exchange'))}</span><span class="nm">Astral Exchange</span></button></div>`;
}

// ---------------------------------------------------------------- regions: stage
function rHead() {
  const sk = skillOfView();
  if (!sk) return `<div class="hd"><div class="hd-ic" style="--c:#D4AF37">${icon('scales', '#D4AF37')}${pic(wingArt('exchange'), true)}</div><div class="hd-t"><h1>The Astral Exchange</h1><p>The realm's trading floor. Gathering tools are crafted, never sold here.</p></div>
    <div class="hd-lv"><div class="num gold">${compact(S.gc)}<small>Gold Crowns</small></div></div></div>`;
  const s = C.skills[sk], x = xpProgress(sk);
  return `<div class="hd"><div class="hd-ic" style="--c:${s.color}">${icon(s.icon, s.color)}${pic(skillArt(sk), true)}</div>
    <div class="hd-t"><h1>${esc(s.name)}${s.status === 'preview' ? ' <span class="tag" title="Playable for testing; its numbers are provisional and will change">Preview</span>' : ''}</h1><p>${esc(s.blurb)}</p></div>
    <div class="hd-lv"><div class="num">${Math.min(x.L, C.rules.xp.maxLevel)}<small>/ ${C.rules.xp.maxLevel}</small></div>${bar(x.p, 'xpbar')}<div class="sub">${fmt(x.cur)} / ${fmt(x.next)} XP${x.next ? ` · ${fmt(x.next - x.cur)} to go` : ''}</div></div></div>`;
}
function rTabs() {
  const sk = skillOfView();
  const list = sk ? (C.playable(sk) ? groupsFor(sk) : []) : ['buy', 'sell'];
  const cur = sk ? curGroup(sk) : ui.exTab;
  if (list.length < 2) return '';
  return `<div class="tabs" role="tablist">${list.map(t => `<button role="tab" aria-selected="${t === cur}" class="${t === cur ? 'on' : ''}" data-act="${sk ? 'group' : 'extab'}" data-id="${esc(t)}">${sk ? esc(t) : t === 'buy' ? 'Buy' : 'Sell'}</button>`).join('')}</div>`;
}
function rLive() {
  const sk = skillOfView();
  if (!sk || !C.playable(sk)) return '';
  const type = C.rules.gathering.skills[sk]?.toolType;
  if (!type) return '';
  const id = S.toolbelt[type], tool = id ? C.tools[id] : null;
  if (!tool) return `<div class="act locked"><div class="act-ic">${icon('lock')}</div><div class="act-m"><div class="act-n">No ${toolTypeName(type)} on your toolbelt</div><div class="act-s">Put one on from the vault.</div></div></div>`;
  const st = toolStats(C, S, tool, sk), units = C.rules.toolStats;
  const shown = (['power', 'speed', 'critChance', 'penetration', 'efficiency', 'handling'] as const).filter(k => tool.stats[k] !== undefined || st[k].value);
  const name = { power: 'Power', speed: 'Speed', critChance: 'Crit', penetration: 'Penetration', efficiency: 'Efficiency', handling: 'Handling' } as const;
  const ti = C.items[tool.id];
  return `<div class="act"><div class="act-ic">${icon(ti.icon, ti.tint)}${pic(itemArt(ti), true)}</div><div class="act-m"><div class="act-n">${esc(ti.name)}${tool.tier ? `<span class="lvl">Tier ${tool.tier}</span>` : ''}${provisional(tool)}</div>
    <div class="stats">${shown.map(k => `<div title="${esc(units[k].unit)}${st[k].parts.length > 1 ? ': ' + st[k].parts.map(p => `${p.source} ${p.value > 0 ? '+' : ''}${p.value}`).join(', ') : ''}"><span>${name[k]}</span><b>${st[k].value}${k === 'power' || k === 'penetration' ? '' : '%'}</b></div>`).join('')}</div></div></div>`;
}
function resourceCard(r: ResourceDef) {
  const a = S.activity, on = a?.kind === 'gather' && a.id === r.id;
  const locked = level(C, S, r.skill) < r.level, why = gatherBlocker(C, S, r);
  const rate = !why || on ? gatherRates(C, gatherStats(C, S, r), r, xpMultiplier(C, S, r.skill)) : null;
  const outs = r.drops.map(d => io(d.item, d.qty, false)).join('');
  return `<div class="act${on ? ' on' : ''}${locked ? ' locked' : ''}"><div class="act-ic">${icon(r.icon, locked ? '#5B6068' : r.tint)}</div>
    <div class="act-m"><div class="act-n">${esc(r.name)}<span class="lvl">Lv ${r.level}</span>${provisional(r)}</div>
      <div class="act-s">${locked ? `Unlocks at ${esc(C.skills[r.skill].name)} ${r.level}` : rate ? `<span class="rt"><b class="cy">${compact(rate.xpPerHour)}</b> XP/hr</span> · <span class="rt"><b>${fmt(rate.unitsPerHour)}</b> items/hr</span> · <span class="rt">${rate.actionsPerUnit.toFixed(1)} actions an item (${rate.secondsPerUnit.toFixed(1)} s)</span>` : esc(why ?? '')}</div>
      <div class="act-s dim">Durability ${fmt(r.durability)}${r.hardness ? ` · hardness ${r.hardness}` : ''} · ${r.xp} XP each</div>
      <div class="ios">${outs}</div></div>
    ${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<span class="tag gold running">${icon('clock')}Running · ${fmt(a!.done)}</span>` : `<button class="btn gold" data-act="gather" data-id="${r.id}" ${why ? `disabled title="${esc(why)}"` : ''}>Start</button>`}</div>`;
}
function recipeCard(r: RecipeDef) {
  const a = S.activity, on = a?.kind === 'craft' && a.id === r.id;
  const locked = level(C, S, r.skill) < r.level, why = craftBlocker(C, S, r);
  const rate = craftRates(C, r, xpMultiplier(C, S, r.skill));
  const ins = r.inputs.map(i => io(i.item, i.qty, true)).join(''), outs = r.outputs.map(o => io(o.item, o.qty, false)).join('');
  return `<div class="act${on ? ' on' : ''}${locked ? ' locked' : ''}"><div class="act-ic">${r.outputs[0] ? icon(C.items[r.outputs[0].item].icon, locked ? '#5B6068' : C.items[r.outputs[0].item].tint) : icon(C.skills[r.skill].icon)}</div>
    <div class="act-m"><div class="act-n">${esc(recipeName(r))}<span class="lvl">Lv ${r.level}</span>${provisional(r)}</div>
      <div class="act-s">${locked ? `Unlocks at ${esc(C.skills[r.skill].name)} ${r.level}` : `<span class="rt"><b class="cy">${compact(rate.xpPerHour)}</b> XP/hr</span> · <span class="rt"><b>${fmt(rate.craftsPerHour)}</b> an hour</span> · ${(r.ticks * C.rules.tickMs / 1000).toFixed(1)} s each`}</div>
      <div class="ios">${ins}${ins && outs ? '<span class="arr">→</span>' : ''}${outs}</div></div>
    ${locked ? `<span class="lockic">${icon('lock')}</span>` : on ? `<span class="tag gold running">${icon('clock')}Running · ${fmt(a!.done)}</span>` : `<button class="btn gold" data-act="craft" data-id="${r.id}" ${why ? `disabled title="${esc(why)}"` : ''}>Make</button>`}</div>`;
}
function shopBody(skill: Id) {
  const shop = shopOf(skill)!;
  if (!shop.upgrades.length) return `<div class="card flat"><h3>${icon('landmark', '#D4AF37')}${esc(shop.name)}</h3><p>Permanent upgrades bought with Runic Tokens. This shop's catalog is designed during ${esc(C.skills[skill].name)}'s rebuild; your tokens are kept until then.</p><p>You have <b>${fmt(S.runic.tokens)}</b> Runic Tokens.</p></div>`;
  return `<div class="grid">${shop.upgrades.map(u => { const r = rankOf(S, u.id), max = r >= u.maxRank, cost = max ? 0 : u.costs[r];
    return `<div class="act"><div class="act-m"><div class="act-n">${esc(u.name)}<span class="lvl">${r} / ${u.maxRank}</span></div><div class="act-s">${esc(u.desc)}</div></div>
      ${max ? '<span class="tag gold">Complete</span>' : `<button class="btn gold" data-act="upgrade" data-id="${u.id}" ${S.runic.tokens < cost ? 'disabled' : ''}>${cost} token${cost === 1 ? '' : 's'}</button>`}</div>`; }).join('')}</div>`;
}
function rBody() {
  const sk = skillOfView();
  if (!sk) return exchangeBody();
  const s = C.skills[sk];
  if (!C.playable(sk)) return `<div class="card flat"><h3>${icon('lock')}${esc(s.name)} is planned</h3><p>${esc(s.name)} (RuneStone's ${esc(s.mirrors)}) is part of RuneStone V2's skill list and will open when its rebuild stage is complete.</p></div>`;
  const g = curGroup(sk), shop = shopOf(sk);
  if (shop && g === shop.name) return shopBody(sk);
  const res = resourcesOf(sk).filter(r => r.group === g), rec = recipesOf(sk).filter(r => r.group === g);
  return `<div class="grid">${res.map(resourceCard).join('')}${rec.map(recipeCard).join('')}</div>`;
}
function exchangeBody() {
  if (ui.exTab === 'sell') {
    const ids = Object.keys(S.inventory).filter(id => C.items[id].sellable);
    return ids.length ? `<div class="grid">${ids.map(id => `<div class="act"><div class="act-ic">${tile(id, count(S, id))}</div><div class="act-m"><div class="act-n">${esc(C.items[id].name)}</div><div class="act-s">${fmt(sellPrice(C, id))} GC each</div></div>
      <button class="btn" data-act="sell" data-id="${id}" data-qty="1">Sell 1</button><button class="btn" data-act="sell" data-id="${id}" data-qty="all">Sell all</button></div>`).join('')}</div>` : '<p class="dim">Nothing in your vault can be sold.</p>';
  }
  const stock = exchangeStock(C);
  return stock.length ? `<div class="grid">${stock.map(id => `<div class="act"><div class="act-ic">${tile(id)}</div><div class="act-m"><div class="act-n">${esc(C.items[id].name)}</div><div class="act-s">${fmt(buyPrice(C, id))} GC each</div></div>
    <button class="btn gold" data-act="buy" data-id="${id}" data-qty="1">Buy 1</button><button class="btn" data-act="buy" data-id="${id}" data-qty="10">Buy 10</button></div>`).join('')}</div>`
    : '<div class="card flat"><p>The Exchange has no stock yet. Its goods are listed in content/shops.json.</p></div>';
}

// ---------------------------------------------------------------- regions: right panel
function rRightTabs() {
  return ([['vault', 'Vault', 'vault'], ['gear', 'Equipment', 'user'], ['save', 'Save', 'save']] as const).map(([id, n, ic]) => `<button role="tab" aria-selected="${ui.rightTab === id}" class="${ui.rightTab === id ? 'on' : ''}" data-act="rtab" data-id="${id}">${icon(ic)}${n}</button>`).join('');
}
const VAULT_TABS: [string, string][] = [['all', 'All'], ['materials', 'Materials'], ['tools', 'Tools']];
const tabOf = (id: Id) => (C.tools[id] ? 'tools' : 'materials');
function vaultHtml() {
  const q = ui.search.trim().toLowerCase();
  const ids = Object.keys(S.inventory).filter(id => (ui.vaultTab === 'all' || tabOf(id) === ui.vaultTab) && (!q || C.items[id].name.toLowerCase().includes(q)))
    .sort((a, b) => C.items[a].category.localeCompare(C.items[b].category) || C.items[a].tier - C.items[b].tier || C.items[a].name.localeCompare(C.items[b].name));
  const worth = Object.keys(S.inventory).reduce((t, id) => t + sellPrice(C, id) * S.inventory[id], 0);
  return `<div class="vtabs" role="tablist" aria-label="Vault filter">${VAULT_TABS.map(([id, n]) => `<button role="tab" aria-selected="${ui.vaultTab === id}" class="${ui.vaultTab === id ? 'on' : ''}" data-act="vtab" data-id="${id}">${n}</button>`).join('')}</div>
    <div class="vgrid">${ids.map(id => `<button class="vt${ui.sel === id ? ' on' : ''}" data-act="sel" data-id="${id}" data-insp="item:${id}" aria-label="${esc(C.items[id].name)}, ${fmt(S.inventory[id])}">${tile(id, S.inventory[id])}<span class="vt-n">${esc(C.items[id].name)}</span></button>`).join('') || '<p class="dim">Nothing here yet.</p>'}</div>
    <div class="vfoot">${Object.keys(S.inventory).length} stacks · worth ${compact(worth)} GC<span class="touch-hint"> · press and hold an item to inspect it</span></div>`;
}
function rDetail() {
  const id = ui.sel;
  if (!id || ui.rightTab !== 'vault' || !count(S, id)) return '';
  const it = C.items[id], n = count(S, id), tool = C.tools[id];
  return `<div class="detail"><div class="d-h">${tile(id)}<div><b>${esc(it.name)}</b><small>×${fmt(n)} · tier ${it.tier}${it.sellable ? ` · ${fmt(sellPrice(C, id))} GC each` : ''}</small></div><button class="mini" data-act="sel" data-id="" aria-label="Close">${icon('x')}</button></div>
    ${it.desc ? `<p>${esc(it.desc)}</p>` : ''}${tool ? `<p class="st">${esc(toolTypeName(tool.type))}${tool.tier ? ` · tier ${tool.tier}` : ''} · needs ${esc(C.skills[tool.skill].name)} ${tool.requiredLevel}</p>` : ''}
    <div class="d-a">${tool ? `<button class="btn gold" data-act="equip" data-id="${id}">Put on toolbelt</button>` : ''}${it.sellable ? `<button class="btn" data-act="sell" data-id="${id}" data-qty="1">Sell 1</button><button class="btn" data-act="sell" data-id="${id}" data-qty="all">Sell all</button>` : ''}</div></div>`;
}
function gearHtml() {
  const cell = (type: string) => {
    const id = S.toolbelt[type];
    if (!id) return `<div class="cell empty" title="No ${toolTypeName(type)}">${icon('lock')}<small>${toolTypeName(type)}</small></div>`;
    const it = C.items[id];
    return `<button class="cell t${it.tier} ${rim(it)}" data-act="unequip" data-type="${type}" data-insp="item:${id}" aria-label="${esc(it.name)}. Press to take it off the toolbelt."><span class="cell-ic">${icon(it.icon, it.tint)}${pic(itemArt(it))}</span><small>${esc(it.name.split(' ')[0])}</small></button>`;
  };
  return `<h4>Toolbelt</h4><div class="belt">${C.toolTypes.map(cell).join('')}</div>
    <p class="dim small">Gear slots, weapons and armour arrive with the combat rebuild.</p>`;
}
function saveHtml() {
  return `<div class="card flat"><h3>${icon('save')}Your save</h3><p>Saved in this browser every 10 seconds and whenever you leave the page, under <code>${STORAGE_KEY}</code>. A RuneStone V1 save, if this browser has one, is kept separately and never changed.</p>
    <div class="col"><button class="btn gold" data-act="save-now">Save now</button></div></div>
    <div class="card flat qs"><h3>${icon('scroll', '#38BDF8')}Quick Save Code</h3><p>Copy the code here, paste it on another device.</p>
      <div class="col"><button class="btn gold" data-act="qs-copy">Copy Quick Save Code</button></div>
      <textarea id="qs-text" data-inp="qs" rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="Paste a Quick Save Code here" aria-label="Quick Save Code to load"></textarea><p id="qs-err" class="neg">${esc(ui.qsErr)}</p>
      <div class="col"><button class="btn" data-act="qs-load">Load this code</button></div></div>
    <div class="card flat"><h3>${icon('x')}Start over</h3><p>Deletes this V2 character from this browser. Copy your Quick Save Code first if you might want it back.</p><div class="col"><button class="btn" data-act="reset-ask">Start a new character…</button></div></div>`;
}
const rRight = () => (ui.rightTab === 'vault' ? vaultHtml() : ui.rightTab === 'gear' ? gearHtml() : saveHtml());
function rMob() {
  return ([['side', 'Skills', 'book'], ['stage', 'Active', 'clock'], ['right', 'Vault', 'vault'], ['hub', 'Exchange', 'scales']] as const)
    .map(([id, n, ic]) => `<button class="${ui.mob === id ? 'on' : ''}" data-act="mob" data-id="${id}" ${ui.mob === id ? 'aria-current="page"' : ''}>${icon(ic)}<span>${n}</span></button>`).join('');
}

// ---------------------------------------------------------------- inspection cards
function inspectCard(key: string): string | null {
  const [kind, id] = key.split(':');
  if (kind !== 'item' || !C.items[id]) return null;
  const it = C.items[id], tool = C.tools[id];
  const row = (k: string, v: string) => `<div class="ic-r"><dt>${k}</dt><dd>${v}</dd></div>`;
  const rows = [row('Trade value', it.sellable ? `${fmt(sellPrice(C, id))} GC` : '<span class="dim">Not sold</span>'), row('In vault', fmt(count(S, id)))];
  if (tool) {
    rows.push(row('Tool', `${esc(toolTypeName(tool.type))}${tool.tier ? ` · tier ${tool.tier}` : ''}`), row('Requires', `<span class="${level(C, S, tool.skill) >= tool.requiredLevel ? 'ok' : 'neg'}">${esc(C.skills[tool.skill].name)} ${tool.requiredLevel}</span>`));
    const stats = Object.entries(tool.stats).map(([k, v]) => `${k} ${v}`).join(' · ');
    if (stats) rows.push(row('Stats', esc(stats)));
  }
  const src = [...Object.values(C.resources).filter(r => r.drops.some(d => d.item === id)).map(r => `${C.skills[r.skill].name}: ${r.name}`), ...Object.values(C.recipes).filter(r => r.outputs.some(o => o.item === id)).map(r => `${C.skills[r.skill].name} ${r.level}`)];
  return `<div class="ic-h"><div class="ic-t">${tile(id)}</div><div class="ic-n"><b>${esc(it.name)}</b><small>Tier ${it.tier} · ${esc(it.category)}</small></div></div>
    <dl class="ic-g">${rows.join('')}</dl>${it.desc ? `<p class="ic-d">${esc(it.desc)}</p>` : ''}${src.length ? `<p class="ic-src">${icon('scroll')}${esc(src.join(' · '))}</p>` : ''}${it.provisional || tool?.provisional ? '<p class="ic-p dim">Provisional numbers.</p>' : ''}`;
}

// ---------------------------------------------------------------- paint
const REGIONS: [string, () => string][] = [['#r-top', rTop], ['#r-banner', rBanner], ['#r-side', rSide], ['#r-head', rHead], ['#r-tabs', rTabs], ['#r-live', rLive], ['#r-body', rBody], ['#r-rtabs', rRightTabs], ['#r-right', rRight], ['#r-detail', rDetail], ['#r-mob', rMob]];
const last: Record<string, string> = {};
let pointerDown = false, dirty = false;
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
    const held = act instanceof HTMLElement && act !== document.body && el.contains(act) ? focusKey(act) : null;
    el.innerHTML = html; last[sel] = html;
    if (held) twin(held, el)?.focus({ preventScroll: true });
  }
  ($('#search-wrap') as HTMLElement).hidden = ui.rightTab !== 'vault';
  const qs = document.querySelector<HTMLTextAreaElement>('#qs-text'); if (qs && qs !== act && qs.value !== ui.qs) qs.value = ui.qs;
  document.body.dataset.mob = ui.mob; document.body.dataset.drawer = ui.drawer; document.body.dataset.view = ui.view.split(':')[0];
  document.body.dataset.tiers = S.settings.tierBorders ? 'on' : 'off';
  progressBar();
  syncInspect();
}
function progressBar() {
  const el = document.querySelector<HTMLElement>('[data-prog="action"]'), a = S.activity;
  if (!el || !a) return;
  const p = a.kind === 'gather' ? pct(a.progress, C.resources[a.id].durability) : pct(a.timer, C.recipes[a.id].ticks);
  el.style.width = p.toFixed(1) + '%';
}

// ---------------------------------------------------------------- input
const handlers: Record<string, (d: DOMStringMap) => void> = {
  view: d => { ui.view = d.view!; ui.drawer = ''; ui.mob = 'stage'; },
  group: d => { const sk = skillOfView(); if (sk) ui.group[sk] = d.id!; },
  extab: d => { ui.exTab = d.id as 'buy' | 'sell'; },
  gather: d => report(startGather(C, S, d.id!)),
  craft: d => report(startCraft(C, S, d.id!)),
  stop: () => stop(S),
  equip: d => report(equipTool(C, S, d.id!), `${C.items[d.id!].name} is on your toolbelt.`),
  unequip: d => report(unequipTool(C, S, d.type!)),
  sell: d => { const n = d.qty === 'all' ? count(S, d.id!) : Number(d.qty); report(sell(C, S, d.id!, n)); },
  buy: d => report(buy(C, S, d.id!, Number(d.qty))),
  upgrade: d => report(buyUpgrade(C, S, d.id!), 'Upgrade bought.'),
  rtab: d => { ui.rightTab = d.id as typeof ui.rightTab; },
  vtab: d => { ui.vaultTab = d.id!; },
  sel: d => { ui.sel = d.id ?? ''; },
  mob: d => { ui.mob = d.id!; if (d.id === 'hub') ui.view = 'exchange'; },
  drawer: d => { ui.drawer = ui.drawer === d.id ? '' : (d.id as 'side' | 'right'); },
  'drawer-close': () => { ui.drawer = ''; },
  'save-now': () => { save(); toast('', 'Saved.'); },
  'qs-copy': async () => { try { await navigator.clipboard.writeText(toCode(S)); toast('', 'Quick Save Code copied.'); } catch { ui.qs = toCode(S); toast('', 'Copy the code from the box.'); } },
  'qs-load': () => { try { const r = deserialize(C, fromCode(ui.qs)); S = r.state; S.lastSeen = Date.now(); ui.qs = ''; ui.qsErr = ''; save(); toast('gold', 'Save loaded.'); } catch (e) { ui.qsErr = e instanceof SaveError ? e.message : 'That code could not be read.'; } },
  'reset-ask': () => openModal(`<h2>Start a new character?</h2><p>This deletes the V2 character saved in this browser. It cannot be undone. Your V1 save, if any, is not touched.</p><div class="col"><button class="btn" data-act="modal-close">Keep my character</button><button class="btn stop" data-act="reset-do">Delete and start over</button></div>`, 'reset'),
  'reset-do': () => { closeModal(); S = newPlayer(C, seed(), Date.now()); save(); toast('', 'A new character begins.'); },
  'modal-close': () => closeModal(),
  name: () => { const n = prompt('Character name (up to 24 letters):', S.name); if (n && n.trim()) S.name = n.trim().slice(0, 24); },
  insp: (d) => toggleInspect(d.insp, document.activeElement ?? document.body),
};
function onClick(e: MouseEvent) {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  unlock();
  const h = handlers[el.dataset.act!];
  if (!h) return;
  h(el.dataset);
  paint();
}

// ---------------------------------------------------------------- feedback
function feedback(ev: Sink) {
  for (const e of ev.events) {
    if (e.type === 'levelup') { toast('gold', `${C.skills[e.skill].name} level ${e.level}!`, C.skills[e.skill].icon); play('fanfare'); }
    else if (e.type === 'stopped') toast('bad', `Stopped: ${e.reason}`, 'stop');
    else if (e.type === 'token') toast('gold', `A Runic Token! You have ${e.total}.`, 'rune');
    else if (e.type === 'loot' && activeSkill() === 'forestry' && S.settings.sound) play('chop');
  }
  ev.events.length = 0;
}

// ---------------------------------------------------------------- save, offline, loop
const seed = () => (Math.random() * 2 ** 31) | 0;     // only for a brand-new character; the engine never calls Math.random
function save() { S.lastSeen = Date.now(); try { localStorage.setItem(STORAGE_KEY, serialize(S)); } catch { /* storage full or blocked: keep playing */ } }
function welcome(sum: OfflineSummary) {
  const xp = Object.entries(sum.xp), items = Object.entries(sum.items).filter(([, q]) => q > 0);
  if (!xp.length && !items.length) return;
  openModal(`<h2>Welcome back</h2><p>You were away ${eta(sum.awayMs / 3600000)}${sum.capped ? ` (progress is capped at ${C.rules.offline.capHours} hours)` : ''}.</p>
    ${xp.map(([k, v]) => `<p>${icon(C.skills[k].icon, C.skills[k].color)} <b>${fmt(v)}</b> ${esc(C.skills[k].name)} XP</p>`).join('')}
    <div class="ios">${items.map(([id, q]) => io(id, q, false)).join('')}</div>${sum.tokens ? `<p><b>${sum.tokens}</b> Runic Token${sum.tokens === 1 ? '' : 's'}</p>` : ''}${sum.stopped ? `<p class="neg">Stopped: ${esc(sum.stopped)}</p>` : ''}
    <div class="col"><button class="btn gold" data-act="modal-close">Carry on</button></div>`, 'welcome');
}
function catchUp(now: number) {
  const o = owedTicks(C, S, now);
  if (o.ticks <= 0) { S.lastSeen = now; return; }
  const sum = simulateOffline(C, S, o.ticks, o.awayMs, o.capped);
  S.lastSeen = now;
  welcome(sum);
}
let acc = 0, lastFrame = 0;
function loop() {
  const now = Date.now();
  const dt = now - lastFrame; lastFrame = now;
  if (dt > C.rules.offline.minAwaySeconds * 1000) { catchUp(now); save(); paint(); return; }
  acc += dt;
  const ev = sink();
  let n = 0;
  while (acc >= C.rules.tickMs && n < 50) { tick(C, S, ev); acc -= C.rules.tickMs; n++; }
  S.lastSeen = now;
  if (n) { feedback(ev); paint(); } else progressBar();
}

const HOTKEYS: Hotkey[] = [
  { id: 'vault', keys: ['v'], group: 'Panels', label: 'Vault', run: () => { ui.rightTab = 'vault'; } },
  { id: 'gear', keys: ['e'], group: 'Panels', label: 'Equipment', run: () => { ui.rightTab = 'gear'; } },
  { id: 'exchange', keys: ['x'], group: 'Views', label: 'Astral Exchange', run: () => { ui.view = 'exchange'; } },
  { id: 'stop', keys: ['s'], group: 'Actions', label: 'Stop the current task', run: () => stop(S) },
];

function contentErrorScreen(e: ContentError) {
  document.body.innerHTML = `<main style="padding:24px;max-width:900px;margin:auto;font-family:system-ui;color:#E8E6E1;background:#0F1115"><h1>RuneStone cannot start: its content has errors</h1>
    <p>Fix these in /content and rebuild (bun run test lists the same issues).</p><pre style="white-space:pre-wrap">${esc(e.issues.filter(i => i.level === 'error').map(formatIssue).join('\n'))}</pre></main>`;
}

export function boot() {
  try { C = buildRegistry(shippedPack()); } catch (e) { if (e instanceof ContentError) return contentErrorScreen(e); throw e; }
  const now = Date.now();
  const raw = localStorage.getItem(STORAGE_KEY);
  let notes: string[] = [];
  if (raw) {
    try { const r = deserialize(C, raw); S = r.state; notes = r.notes; }
    catch (e) {
      // A damaged V2 save is never overwritten silently: it is kept under a backup key and the player is told.
      localStorage.setItem(STORAGE_KEY + '_unreadable_' + now, raw);
      S = newPlayer(C, seed(), now); notes = [`Your saved game could not be read (${e instanceof Error ? e.message : 'unknown error'}). It was kept as a backup in this browser; a new character has started.`];
    }
  } else {
    S = newPlayer(C, seed(), now);
    if (localStorage.getItem(V1_STORAGE_KEY)) notes.push('RuneStone V2 is a fresh start. Your V1 character is still saved in this browser, untouched.');
  }
  mixer.enabled = S.settings.sound;
  document.addEventListener('click', onClick);
  document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  document.addEventListener('pointerup', () => { setTimeout(() => { pointerDown = false; if (dirty) paint(); }, 120); }, true);
  document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'search') { ui.search = t.value; paint(); } else if (t.dataset.inp === 'qs') ui.qs = t.value; });
  document.addEventListener('error', e => { const t = e.target as HTMLImageElement; if (t?.tagName === 'IMG' && t.classList.contains('pic')) { artBad.add(t.getAttribute('src')!); t.remove(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  initInspect(inspectCard);
  initHotkeys({ keys: HOTKEYS, enabled: () => true, blocked: () => !!ui.modal, escape: () => { if (inspecting().mode) { closeInspect(); return true; } if (ui.modal) { closeModal(); return true; } if (ui.drawer) { ui.drawer = ''; return true; } return false; },
    idleEscape: () => {}, trap: () => (ui.modal ? $('#modal .sheet') : ui.drawer ? $('#' + ui.drawer) : null), after: paint });
  catchUp(now);
  if (notes.length) openModal(`<h2>Before you begin</h2>${notes.map(n => `<p>${esc(n)}</p>`).join('')}<div class="col"><button class="btn gold" data-act="modal-close">Understood</button></div>`, 'notes');
  save();
  lastFrame = Date.now();
  paint();
  setInterval(loop, 100);
  setInterval(save, 10000);
  (window as unknown as { __rs: unknown }).__rs = { state: () => S, content: () => C, paint, tick: (n: number) => { const ev = sink(); for (let i = 0; i < n; i++) tick(C, S, ev); paint(); } };
}
