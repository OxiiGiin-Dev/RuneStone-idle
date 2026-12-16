/* ============================================================================
 * Content validation. Pure: takes a ContentPack, returns a list of issues.
 *
 * Errors make content unusable (the game refuses to start on it and the editor
 * blocks export); warnings flag content that works but is probably unfinished
 * (an item nothing produces yet, a recipe for a planned skill).
 *
 * Every message names the file, the id and the field, so a broken row is found
 * without reading code.
 * ========================================================================== */
import type { ContentPack, Id, ModifierDef, Qty } from './schema';
import { MOD_KEYS, TOOL_STAT_KEYS } from './schema';

export type IssueLevel = 'error' | 'warning';
export interface Issue { level: IssueLevel; file: string; id: string; field: string; message: string }
export const ID_PATTERN = /^[a-z][a-zA-Z0-9_]*$/;
const SKILL_CATEGORIES = ['gathering', 'artisan', 'combat', 'support', 'elite'];
const STATUSES = ['live', 'preview', 'planned'];

export function validate(pack: ContentPack): Issue[] {
  const out: Issue[] = [];
  const err = (file: string, id: string, field: string, message: string) => out.push({ level: 'error', file, id, field, message });
  const warn = (file: string, id: string, field: string, message: string) => out.push({ level: 'warning', file, id, field, message });

  // ---- structure: a missing array would crash everything below, so stop early
  const need: [string, unknown][] = [['skills.categories', pack.skills?.categories], ['skills.skills', pack.skills?.skills], ['items.items', pack.items?.items],
    ['tools.tools', pack.tools?.tools], ['resources.resources', pack.resources?.resources], ['recipes.recipes', pack.recipes?.recipes], ['recipes.stations', pack.recipes?.stations],
    ['monsters.monsters', pack.monsters?.monsters], ['buffs.buffs', pack.buffs?.buffs], ['buffs.familiars', pack.buffs?.familiars], ['buffs.abilities', pack.buffs?.abilities],
    ['shops.shops', pack.shops?.shops], ['shops.exchange.stock', pack.shops?.exchange?.stock], ['enhancements.enhancements', pack.enhancements?.enhancements],
    ['enhancements.skillcapes', pack.enhancements?.skillcapes]];
  for (const [path, v] of need) if (!Array.isArray(v)) err(path.split('.')[0] + '.json', '-', path, 'must be a list');
  if (!pack.rules || typeof pack.rules !== 'object') err('rules.json', '-', '-', 'missing');
  if (out.length) return out;

  const R = pack.rules;
  const maxLevel = num(R.xp?.maxLevel) ? R.xp.maxLevel : 99;

  // ---- field helpers
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const range = (file: string, id: string, field: string, v: unknown, lo: number, hi: number, int = false) => {
    if (!isNum(v)) return err(file, id, field, `must be a number (got ${JSON.stringify(v)})`), false;
    if (v < lo || v > hi) return err(file, id, field, `must be between ${lo} and ${hi} (got ${v})`), false;
    if (int && !Number.isInteger(v)) return err(file, id, field, `must be a whole number (got ${v})`), false;
    return true;
  };
  const text = (file: string, id: string, field: string, v: unknown) => { if (typeof v !== 'string' || !v.trim()) err(file, id, field, 'is required'); };
  const ids = <T extends { id: Id }>(file: string, rows: T[]) => {
    const seen = new Set<Id>();
    for (const r of rows) {
      if (typeof r.id !== 'string' || !ID_PATTERN.test(r.id)) err(file, String(r.id), 'id', 'must start with a lower-case letter and use only letters, digits and _');
      else if (seen.has(r.id)) err(file, r.id, 'id', 'is used twice');
      seen.add(r.id);
    }
    return seen;
  };

  // ---- skills
  const catIds = ids('skills.json', pack.skills.categories as { id: Id }[]);
  for (const c of pack.skills.categories) { if (!SKILL_CATEGORIES.includes(c.id)) err('skills.json', c.id, 'categories', `unknown category (use ${SKILL_CATEGORIES.join(', ')})`); text('skills.json', c.id, 'name', c.name); }
  const skillIds = ids('skills.json', pack.skills.skills);
  const skillStatus = new Map(pack.skills.skills.map(s => [s.id, s.status]));
  const playable = (skill: Id) => skillStatus.get(skill) === 'live' || skillStatus.get(skill) === 'preview';
  for (const s of pack.skills.skills) {
    text('skills.json', s.id, 'name', s.name);
    if (!catIds.has(s.category)) err('skills.json', s.id, 'category', `"${s.category}" is not a category`);
    if (!STATUSES.includes(s.status)) err('skills.json', s.id, 'status', `must be one of ${STATUSES.join(', ')}`);
    if (s.startLevel !== undefined) range('skills.json', s.id, 'startLevel', s.startLevel, 1, maxLevel, true);
    for (const [k, v] of Object.entries(s.unlock ?? {})) { if (!skillIds.has(k)) err('skills.json', s.id, 'unlock', `"${k}" is not a skill`); range('skills.json', s.id, `unlock.${k}`, v, 1, maxLevel, true); }
  }
  const skillRef = (file: string, id: string, field: string, v: Id) => { if (!skillIds.has(v)) err(file, id, field, `"${v}" is not a skill`); };

  // ---- items
  const itemIds = ids('items.json', pack.items.items);
  const item = new Map(pack.items.items.map(i => [i.id, i]));
  for (const i of pack.items.items) {
    text('items.json', i.id, 'name', i.name); text('items.json', i.id, 'category', i.category); text('items.json', i.id, 'icon', i.icon);
    range('items.json', i.id, 'tier', i.tier, 1, 8, true);
    range('items.json', i.id, 'value', i.value, 0, 1e12);
    for (const f of ['stackable', 'buyable', 'sellable'] as const) if (typeof i[f] !== 'boolean') err('items.json', i.id, f, 'must be true or false');
  }
  const itemRef = (file: string, id: string, field: string, v: Id) => {
    if (!itemIds.has(v)) return err(file, id, field, `"${v}" is not an item`), false;
    if (item.get(v)!.disabled) warn(file, id, field, `"${v}" is disabled`);
    return true;
  };
  const qtyList = (file: string, id: string, field: string, list: Qty[] | undefined, allowEmpty: boolean) => {
    if (!Array.isArray(list)) return err(file, id, field, 'must be a list');
    if (!list.length && !allowEmpty) err(file, id, field, 'needs at least one entry');
    const seen = new Set<Id>();
    list.forEach((q, n) => { itemRef(file, id, `${field}[${n}].item`, q.item); range(file, id, `${field}[${n}].qty`, q.qty, 1, 1e9, true); if (seen.has(q.item)) err(file, id, field, `"${q.item}" is listed twice`); seen.add(q.item); });
  };
  const mods = (file: string, id: string, field: string, list: ModifierDef[] | undefined) => {
    if (list === undefined) return;
    if (!Array.isArray(list)) return err(file, id, field, 'must be a list');
    list.forEach((m, n) => { if (!MOD_KEYS.includes(m.key)) err(file, id, `${field}[${n}].key`, `"${m.key}" is not a modifier key (${MOD_KEYS.join(', ')})`); if (!isNum(m.value)) err(file, id, `${field}[${n}].value`, 'must be a number'); if (m.skill !== undefined) skillRef(file, id, `${field}[${n}].skill`, m.skill); });
  };

  // ---- tools
  const toolIds = ids('tools.json', pack.tools.tools);
  const toolTypes = new Set(pack.tools.tools.map(t => t.type));
  const enhIds = new Set(pack.enhancements.enhancements.map(e => e.id));
  for (const t of pack.tools.tools) {
    if (itemRef('tools.json', t.id, 'id', t.id) && item.get(t.id)!.buyable) warn('tools.json', t.id, 'id', 'its item is marked buyable; gathering tools are never stocked by the Exchange');
    skillRef('tools.json', t.id, 'skill', t.skill); text('tools.json', t.id, 'type', t.type);
    range('tools.json', t.id, 'requiredLevel', t.requiredLevel, 1, maxLevel, true);
    if (t.tier !== undefined) range('tools.json', t.id, 'tier', t.tier, 1, 10, true);
    if (!t.stats || typeof t.stats !== 'object') err('tools.json', t.id, 'stats', 'must be an object');
    else for (const [k, v] of Object.entries(t.stats)) {
      if (!TOOL_STAT_KEYS.includes(k as never)) { err('tools.json', t.id, `stats.${k}`, `"${k}" is not a tool stat (${TOOL_STAT_KEYS.join(', ')})`); continue; }
      const lim = R.toolStats?.[k as keyof typeof R.toolStats];
      range('tools.json', t.id, `stats.${k}`, v, lim?.min ?? 0, lim?.max ?? 1e6);
    }
    if (t.enhancement !== undefined && !enhIds.has(t.enhancement)) err('tools.json', t.id, 'enhancement', `"${t.enhancement}" is not an enhancement`);
  }
  // ladders: within one skill and type, tiers run 1..n with no gaps, and Power and level never fall
  const ladders = new Map<string, typeof pack.tools.tools>();
  for (const t of pack.tools.tools) if (t.tier !== undefined) { const k = t.skill + ':' + t.type; ladders.set(k, [...(ladders.get(k) ?? []), t]); }
  for (const [k, rows] of ladders) {
    const sorted = [...rows].sort((a, b) => a.tier! - b.tier!);
    sorted.forEach((t, n) => {
      if (t.tier !== n + 1) err('tools.json', t.id, 'tier', `${k} ladder: expected tier ${n + 1}, found ${t.tier} (tiers must run 1, 2, 3… with no gaps or repeats)`);
      const prev = sorted[n - 1];
      if (prev && (t.stats.power ?? 0) <= (prev.stats.power ?? 0)) err('tools.json', t.id, 'stats.power', `${k} ladder: Power must rise with tier (${prev.id} has ${prev.stats.power ?? 0})`);
      if (prev && t.requiredLevel < prev.requiredLevel) err('tools.json', t.id, 'requiredLevel', `${k} ladder: level must not fall with tier`);
    });
  }

  // ---- resources
  ids('resources.json', pack.resources.resources);
  for (const r of pack.resources.resources) {
    text('resources.json', r.id, 'name', r.name); text('resources.json', r.id, 'group', r.group); skillRef('resources.json', r.id, 'skill', r.skill);
    range('resources.json', r.id, 'level', r.level, 1, maxLevel, true);
    range('resources.json', r.id, 'durability', r.durability, 1, 1e9);
    range('resources.json', r.id, 'hardness', r.hardness, 0, 1e6);
    range('resources.json', r.id, 'xp', r.xp, 0, 1e7);
    range('resources.json', r.id, 'baseTicks', r.baseTicks, 1, 1000, true);
    if (r.toolType !== undefined && !toolTypes.has(r.toolType)) (playable(r.skill) ? err : warn)('resources.json', r.id, 'toolType', `no tool has type "${r.toolType}"`);
    if (!Array.isArray(r.drops) || !r.drops.length) err('resources.json', r.id, 'drops', 'needs at least one drop');
    else r.drops.forEach((d, n) => { itemRef('resources.json', r.id, `drops[${n}].item`, d.item); range('resources.json', r.id, `drops[${n}].qty`, d.qty, 1, 1e6, true); if (d.chance !== undefined) range('resources.json', r.id, `drops[${n}].chance`, d.chance, 1e-9, 1); });
  }

  // ---- recipes and stations
  const stationIds = ids('recipes.json', pack.recipes.stations);
  for (const st of pack.recipes.stations) { text('recipes.json', st.id, 'name', st.name); (st.skills ?? []).forEach(s => skillRef('recipes.json', st.id, 'skills', s)); }
  ids('recipes.json', pack.recipes.recipes);
  for (const r of pack.recipes.recipes) {
    skillRef('recipes.json', r.id, 'skill', r.skill); text('recipes.json', r.id, 'group', r.group);
    if (r.station !== undefined && !stationIds.has(r.station)) err('recipes.json', r.id, 'station', `"${r.station}" is not a station`);
    range('recipes.json', r.id, 'level', r.level, 1, maxLevel, true);
    range('recipes.json', r.id, 'xp', r.xp, 0, 1e7);
    range('recipes.json', r.id, 'ticks', r.ticks, 1, 100000, true);
    qtyList('recipes.json', r.id, 'inputs', r.inputs, true); qtyList('recipes.json', r.id, 'outputs', r.outputs, true);
    if (!r.inputs?.length && !r.outputs?.length) err('recipes.json', r.id, 'inputs', 'a recipe needs inputs, outputs or both');
    for (const o of r.outputs ?? []) { const i = (r.inputs ?? []).find(x => x.item === o.item); if (i && o.qty >= i.qty) err('recipes.json', r.id, 'outputs', `"${o.item}" comes out at least as many as go in: an endless loop`); }
  }

  // ---- monsters
  ids('monsters.json', pack.monsters.monsters);
  for (const m of pack.monsters.monsters) {
    text('monsters.json', m.id, 'name', m.name); text('monsters.json', m.id, 'icon', m.icon);
    range('monsters.json', m.id, 'level', m.level, 1, 1000, true); range('monsters.json', m.id, 'hp', m.hp, 1, 1e9);
    for (const f of ['attack', 'defence', 'maxHit', 'xp'] as const) range('monsters.json', m.id, f, m[f], 0, 1e9);
    range('monsters.json', m.id, 'attackTicks', m.attackTicks, 1, 1000, true);
    (m.drops ?? []).forEach((d, n) => { itemRef('monsters.json', m.id, `drops[${n}].item`, d.item); range('monsters.json', m.id, `drops[${n}].chance`, d.chance, 1e-9, 1);
      range('monsters.json', m.id, `drops[${n}].min`, d.min, 1, 1e9, true); range('monsters.json', m.id, `drops[${n}].max`, d.max, 1, 1e9, true); if (d.max < d.min) err('monsters.json', m.id, `drops[${n}]`, 'max is below min'); });
  }

  // ---- buffs, familiars, abilities
  const buffIds = ids('buffs.json', pack.buffs.buffs);
  for (const b of pack.buffs.buffs) { text('buffs.json', b.id, 'name', b.name); range('buffs.json', b.id, 'durationTicks', b.durationTicks, 1, 1e9, true); mods('buffs.json', b.id, 'modifiers', b.modifiers); }
  ids('buffs.json', pack.buffs.familiars);
  for (const f of pack.buffs.familiars) { text('buffs.json', f.id, 'name', f.name); range('buffs.json', f.id, 'level', f.level, 1, maxLevel, true); range('buffs.json', f.id, 'durationTicks', f.durationTicks, 1, 1e9, true); mods('buffs.json', f.id, 'modifiers', f.modifiers); }
  ids('buffs.json', pack.buffs.abilities);
  for (const a of pack.buffs.abilities) { text('buffs.json', a.id, 'name', a.name); skillRef('buffs.json', a.id, 'skill', a.skill); range('buffs.json', a.id, 'cooldownTicks', a.cooldownTicks, 0, 1e6, true); }
  for (const i of pack.items.items) if (i.consumable && !buffIds.has(i.consumable.buff)) err('items.json', i.id, 'consumable.buff', `"${i.consumable.buff}" is not a buff`);

  // ---- shops
  const shopIds = ids('shops.json', pack.shops.shops);
  void shopIds;
  const upgradeIds = new Set<Id>();
  for (const s of pack.shops.shops) {
    text('shops.json', s.id, 'name', s.name); skillRef('shops.json', s.id, 'skill', s.skill);
    if (s.currency !== 'runicTokens') err('shops.json', s.id, 'currency', 'only "runicTokens" is supported');
    for (const u of s.upgrades ?? []) {
      if (!ID_PATTERN.test(u.id)) err('shops.json', u.id, 'id', 'bad id'); else if (upgradeIds.has(u.id)) err('shops.json', u.id, 'id', 'is used twice (upgrade ids are global save keys)');
      upgradeIds.add(u.id);
      text('shops.json', u.id, 'name', u.name);
      if (range('shops.json', u.id, 'maxRank', u.maxRank, 1, 100, true) && (!Array.isArray(u.costs) || u.costs.length !== u.maxRank)) err('shops.json', u.id, 'costs', `needs exactly ${u.maxRank} costs, one per rank`);
      (u.costs ?? []).forEach((c, n) => range('shops.json', u.id, `costs[${n}]`, c, 0, 1e9, true));
      mods('shops.json', u.id, 'modifiers', u.modifiers);
      if (!u.modifiers?.length) err('shops.json', u.id, 'modifiers', 'an upgrade must do something');
    }
  }
  for (const id of pack.shops.exchange.stock) if (itemRef('shops.json', id, 'exchange.stock', id)) {
    if (toolIds.has(id)) err('shops.json', id, 'exchange.stock', 'gathering tools are crafted, never sold by the Exchange');
    else if (!item.get(id)!.buyable) err('shops.json', id, 'exchange.stock', 'the item is not marked buyable');
  }

  // ---- enhancements and capes
  ids('enhancements.json', pack.enhancements.enhancements);
  for (const e of pack.enhancements.enhancements) {
    text('enhancements.json', e.id, 'name', e.name); (e.skills ?? []).forEach(s => skillRef('enhancements.json', e.id, 'skills', s));
    if (!STATUSES.includes(e.status)) err('enhancements.json', e.id, 'status', `must be one of ${STATUSES.join(', ')}`);
    if (e.material !== undefined) itemRef('enhancements.json', e.id, 'material', e.material);
    mods('enhancements.json', e.id, 'modifiers', e.modifiers);
  }
  ids('enhancements.json', pack.enhancements.skillcapes);
  for (const c of pack.enhancements.skillcapes) { skillRef('enhancements.json', c.id, 'skill', c.skill); itemRef('enhancements.json', c.id, 'item', c.item); mods('enhancements.json', c.id, 'modifiers', c.modifiers); }

  // ---- rules
  range('rules.json', 'tickMs', 'tickMs', R.tickMs, 50, 10000, true);
  range('rules.json', 'xp', 'maxLevel', R.xp?.maxLevel, 2, 200, true);
  range('rules.json', 'xp', 'maxVirtualLevel', R.xp?.maxVirtualLevel, R.xp?.maxLevel ?? 2, 200, true);
  range('rules.json', 'offline', 'capHours', R.offline?.capHours, 0, 168);
  for (const k of TOOL_STAT_KEYS) if (!R.toolStats?.[k]) err('rules.json', 'toolStats', k, 'missing (unit, min, max)');
  const g = R.gathering?.defaults;
  if (!g) err('rules.json', 'gathering', 'defaults', 'missing');
  else {
    range('rules.json', 'gathering.defaults', 'critMultiplier', g.critMultiplier, 1, 100);
    if (!['none', 'handling', 'full', 'remainder'].includes(g.carryover)) err('rules.json', 'gathering.defaults', 'carryover', 'must be none, handling, full or remainder');
    for (const [s, o] of Object.entries(R.gathering.skills ?? {})) if (o.carryover !== undefined && !['none', 'handling', 'full', 'remainder'].includes(o.carryover)) err('rules.json', `gathering.skills.${s}`, 'carryover', 'must be none, handling, full or remainder');
    range('rules.json', 'gathering.defaults', 'maxUnitsPerAction', g.maxUnitsPerAction, 1, 1000, true);
    range('rules.json', 'gathering.defaults', 'speedCapPct', g.speedCapPct, 0, 1000);
    range('rules.json', 'gathering.defaults', 'chanceCapPct', g.chanceCapPct, 0, 100);
    range('rules.json', 'gathering.defaults', 'bareHandsPower', g.bareHandsPower, 1, 1e6);
  }
  for (const s of Object.keys(R.gathering?.skills ?? {})) if (!s.startsWith('_')) skillRef('rules.json', 'gathering.skills', s, s);
  range('rules.json', 'economy', 'sellRate', R.economy?.sellRate, 0, 1);
  range('rules.json', 'economy', 'buyMarkup', R.economy?.buyMarkup, 1, 100);
  range('rules.json', 'economy', 'startingGc', R.economy?.startingGc, 0, 1e12, true);
  range('rules.json', 'runicTokens', 'rollEveryTicks', R.runicTokens?.rollEveryTicks, 1, 1e7, true);
  range('rules.json', 'runicTokens', 'chancePerRoll', R.runicTokens?.chancePerRoll, 0, 1);
  qtyList('rules.json', 'starterKit', 'items', R.starterKit?.items, true);
  for (const id of R.starterKit?.toolbelt ?? []) if (itemRef('rules.json', 'starterKit', 'toolbelt', id) && !toolIds.has(id)) err('rules.json', 'starterKit', 'toolbelt', `"${id}" is not a tool`);

  // ---- every item that something needs must come from somewhere
  const sources = new Set<Id>([...pack.shops.exchange.stock, ...(R.starterKit?.items ?? []).map(q => q.item), ...(R.starterKit?.toolbelt ?? [])]);
  for (const r of pack.resources.resources) if (!r.disabled) r.drops.forEach(d => sources.add(d.item));
  for (const r of pack.recipes.recipes) if (!r.disabled) r.outputs.forEach(o => sources.add(o.item));
  for (const m of pack.monsters.monsters) if (!m.disabled) m.drops.forEach(d => sources.add(d.item));
  for (const r of pack.recipes.recipes) if (!r.disabled) for (const i of r.inputs) if (itemIds.has(i.item) && !sources.has(i.item))
    (playable(r.skill) ? err : warn)('recipes.json', r.id, 'inputs', `nothing produces "${i.item}" (no resource, recipe, monster, shop or starter kit): the recipe can never be made`);
  for (const t of pack.tools.tools) if (itemIds.has(t.id) && !sources.has(t.id) && playable(t.skill))
    warn('tools.json', t.id, 'id', 'no recipe or starter kit provides this tool yet');

  // ---- circular crafting: an item that can be made, through recipes, from itself
  const edges = new Map<Id, Set<Id>>();
  for (const r of pack.recipes.recipes) if (!r.disabled) for (const o of r.outputs) for (const i of r.inputs) { if (!edges.has(i.item)) edges.set(i.item, new Set()); edges.get(i.item)!.add(o.item); }
  const state = new Map<Id, 1 | 2>(), stack: Id[] = [];
  const reported = new Set<string>();
  const dfs = (n: Id) => {
    state.set(n, 1); stack.push(n);
    for (const m of edges.get(n) ?? []) {
      if (state.get(m) === 1) { const cyc = stack.slice(stack.indexOf(m)).concat(m); const key = [...cyc].sort().join(); if (!reported.has(key)) { reported.add(key); err('recipes.json', m, 'inputs', `circular crafting: ${cyc.join(' → ')}`); } }
      else if (!state.has(m)) dfs(m);
    }
    stack.pop(); state.set(n, 2);
  };
  for (const n of edges.keys()) if (!state.has(n)) dfs(n);

  return out;
}
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
export const errorsOf = (issues: Issue[]) => issues.filter(i => i.level === 'error');
export const formatIssue = (i: Issue) => `${i.level === 'error' ? 'ERROR' : 'warn '} ${i.file} · ${i.id} · ${i.field}: ${i.message}`;
