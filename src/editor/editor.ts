/* ============================================================================
 * RuneStone developer content editor (docs/DEVELOPER_EDITOR.md).
 *
 * Edits a DRAFT of the content files in the browser: validate as you type,
 * preview balance with the real engine, keep the draft in local storage, and
 * export the JSON files to commit to /content. It never writes to GitHub and
 * holds no credentials; the game only changes when exported files are
 * committed and the site is rebuilt. It is built separately (dist-editor/)
 * and is not part of the published game.
 * ========================================================================== */
import { buildRegistry, ContentError } from '../content/registry';
import { CONTENT_FILES, type ContentPack, type ToolDef } from '../content/schema';
import { shippedPack } from '../content/shipped';
import { errorsOf, validate, type Issue } from '../content/validate';
import { craftRates, climbHours, gatherRates, statsOf, clearRateCache } from '../engine/rates';
import { MODIFIER_KEYS, STAT_KEYS, TABS, type Field, type Row, type Tab } from './fields';

const DRAFT_KEY = 'runestone_editor_draft_v1';
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');

let draft: ContentPack = shippedPack();
let issues: Issue[] = [];
const st = { tab: 'items', sel: {} as Record<string, number>, q: '', savedAt: 0, restored: false, jsonErr: '' as string };

// ---------------------------------------------------------------- draft storage
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    const d = JSON.parse(raw) as { savedAt: number; pack: ContentPack };
    if (d && d.pack && CONTENT_FILES.every(k => k in d.pack)) { draft = d.pack; st.savedAt = d.savedAt; st.restored = true; }
  } catch { /* a broken draft is ignored; the shipped content is used */ }
}
let saveTimer = 0;
function changed() {
  issues = validate(draft);
  clearRateCache();
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { st.savedAt = Date.now(); try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: st.savedAt, pack: draft })); } catch { /* full */ } renderHead(); }, 300);
  renderHead(); renderList(); renderIssuesFor();
}
const dirtyFiles = () => { const ship = shippedPack(); return CONTENT_FILES.filter(f => JSON.stringify(ship[f]) !== JSON.stringify(draft[f])); };

// ---------------------------------------------------------------- header and tabs
const ALL_TABS = [...TABS.map(t => [t.id, t.label]), ['rules', 'Rules'], ['balance', 'Balance'], ['issues', 'Validation'], ['files', 'Import / export']];
function renderHead() {
  const e = errorsOf(issues).length, w = issues.length - e, dirty = dirtyFiles();
  $('#hd').innerHTML = `<b>RuneStone content editor</b><span class="pill ${e ? 'bad' : 'ok'}">${e ? `${e} error${e === 1 ? '' : 's'}` : 'valid'}</span>${w ? `<span class="pill">${w} warning${w === 1 ? '' : 's'}</span>` : ''}
    <span class="dim">${dirty.length ? `changed: ${dirty.join(', ')}` : 'no changes from the shipped content'}${st.savedAt ? ` · draft saved ${new Date(st.savedAt).toLocaleTimeString()}` : ''}</span>`;
  $('#tabs').innerHTML = ALL_TABS.map(([id, n]) => `<button class="${st.tab === id ? 'on' : ''}" data-act="tab" data-id="${id}">${n}${id === 'issues' && e ? ` <span class="pill bad">${e}</span>` : ''}</button>`).join('');
}

// ---------------------------------------------------------------- list
const tab = () => TABS.find(t => t.id === st.tab);
function renderList() {
  const t = tab();
  if (!t) { $('#list').innerHTML = ''; $('#list').hidden = true; return; }
  $('#list').hidden = false;
  const rows = t.rows(draft), q = st.q.toLowerCase(), sel = st.sel[t.id] ?? 0;
  const bad = new Set(issues.filter(i => i.level === 'error').map(i => i.id));
  $('#list').innerHTML = `<input id="q" type="search" placeholder="Search ${esc(t.label.toLowerCase())}" value="${esc(st.q)}"><div class="row-btns"><button data-act="add">Add</button><button data-act="dup">Duplicate</button><button data-act="del">Delete</button></div>
    <ul>${rows.map((r, i) => ({ r, i })).filter(({ r }) => !q || JSON.stringify(r).toLowerCase().includes(q)).map(({ r, i }) =>
      `<li><button class="${i === sel ? 'on' : ''}${bad.has(r.id) ? ' err' : ''}${r.disabled ? ' off' : ''}" data-act="sel" data-i="${i}"><b>${esc((r.name as string) ?? r.id)}</b><small>${esc(r.id)} · ${esc(t.sub(r, draft))}</small></button></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- form
const opts = (f: Field) => (typeof f.options === 'function' ? f.options(draft) : f.options ?? []);
const skillSel = (val: unknown, attrs: string, blank = false) => `<select ${attrs}>${blank ? '<option value="">(any)</option>' : ''}${draft.skills.skills.map(s => `<option value="${s.id}"${s.id === val ? ' selected' : ''}>${esc(s.name)} (${s.id})</option>`).join('')}</select>`;
function fieldHtml(f: Field, r: Row) {
  const v = r[f.key], a = `data-f="${f.key}"`;
  const help = f.help ? `<small class="help">${esc(f.help)}</small>` : '';
  const wrap = (inner: string) => `<label class="fld"><span>${esc(f.label)}${f.optional ? ' <i>optional</i>' : ''}</span>${inner}${help}</label>`;
  switch (f.type) {
    case 'text': return wrap(`<input ${a} value="${esc(v)}">`);
    case 'textarea': return wrap(`<textarea ${a} rows="2">${esc(v)}</textarea>`);
    case 'num': return wrap(`<input ${a} type="number" ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} step="${f.step ?? 'any'}" value="${v ?? ''}">`);
    case 'bool': return `<label class="fld chk"><input ${a} type="checkbox"${v ? ' checked' : ''}><span>${esc(f.label)}</span>${help}</label>`;
    case 'select': return wrap(`<select ${a}>${opts(f).map(o => `<option value="${esc(o)}"${o === (v ?? '') ? ' selected' : ''}>${o === '' ? '(none)' : esc(o)}</option>`).join('')}</select>`);
    case 'item': return wrap(`<input ${a} list="dl-items" value="${esc(v)}">`);
    case 'skill': return wrap(skillSel(v, a));
    case 'skills': return wrap(`<input ${a} data-kind="csv" value="${esc(((v as string[]) ?? []).join(', '))}"><small class="help">Skill ids, separated by commas.</small>`);
    case 'stats': {
      const s = (v ?? {}) as Record<string, number>;
      return wrap(`<div class="grid6">${STAT_KEYS.map(k => `<label><small>${k}</small><input type="number" step="any" data-f="${f.key}" data-k="${k}" value="${s[k] ?? ''}" placeholder="unused"></label>`).join('')}</div>`);
    }
    case 'qty': case 'drops': case 'mdrops': {
      const list = (v ?? []) as Record<string, unknown>[];
      const cols = f.type === 'qty' ? ['qty'] : f.type === 'drops' ? ['qty', 'chance'] : ['min', 'max', 'chance'];
      return wrap(`<table class="sub"><tr><th>Item</th>${cols.map(c => `<th>${c}</th>`).join('')}<th></th></tr>${list.map((e, i) => `<tr><td><input list="dl-items" data-f="${f.key}" data-i="${i}" data-k="item" value="${esc(e.item)}"></td>${cols.map(c => `<td><input type="number" step="any" data-f="${f.key}" data-i="${i}" data-k="${c}" value="${e[c] ?? ''}" ${c === 'chance' && f.type === 'drops' ? 'placeholder="1"' : ''}></td>`).join('')}<td><button data-act="rm" data-f="${f.key}" data-i="${i}" aria-label="Remove">×</button></td></tr>`).join('')}</table>
        <button data-act="addrow" data-f="${f.key}" data-kind="${f.type}">Add ${f.type === 'qty' ? 'item' : 'drop'}</button>`);
    }
    case 'mods': {
      const list = (v ?? []) as Record<string, unknown>[];
      return wrap(`<table class="sub"><tr><th>Key</th><th>Value</th><th>Skill</th><th></th></tr>${list.map((m, i) => `<tr><td><select data-f="${f.key}" data-i="${i}" data-k="key">${MODIFIER_KEYS.map(k => `<option${k === m.key ? ' selected' : ''}>${k}</option>`).join('')}</select></td>
        <td><input type="number" step="any" data-f="${f.key}" data-i="${i}" data-k="value" value="${m.value ?? ''}"></td><td>${skillSel(m.skill, `data-f="${f.key}" data-i="${i}" data-k="skill"`, true)}</td><td><button data-act="rm" data-f="${f.key}" data-i="${i}" aria-label="Remove">×</button></td></tr>`).join('')}</table>
        <button data-act="addrow" data-f="${f.key}" data-kind="mods">Add modifier</button>`);
    }
    case 'json': return wrap(`<textarea data-f="${f.key}" data-kind="json" rows="6" spellcheck="false">${esc(v === undefined ? '' : JSON.stringify(v, null, 2))}</textarea>`);
  }
}
function renderForm() {
  const t = tab();
  if (!t) return renderPage();
  const rows = t.rows(draft), r = rows[st.sel[t.id] ?? 0];
  if (!r) { $('#form').innerHTML = `<p class="dim">No ${esc(t.label.toLowerCase())} yet. Press Add.</p>`; return; }
  $('#form').innerHTML = `<h2>${esc((r.name as string) ?? r.id)}</h2><div id="row-issues"></div><div id="row-preview"></div>${t.fields.map(f => fieldHtml(f, r)).join('')}`;
  renderIssuesFor();
}
function renderIssuesFor() {
  const t = tab(), box = document.getElementById('row-issues');
  if (!t || !box) return;
  const r = t.rows(draft)[st.sel[t.id] ?? 0];
  const mine = r ? issues.filter(i => i.id === r.id && i.file === t.file + '.json') : [];
  box.innerHTML = (st.jsonErr ? `<p class="err">${esc(st.jsonErr)}</p>` : '') + mine.map(i => `<p class="${i.level === 'error' ? 'err' : 'warn'}">${esc(i.field)}: ${esc(i.message)}</p>`).join('');
  const pv = document.getElementById('row-preview');
  if (pv && r) pv.innerHTML = rowPreview(t, r);
}
/** A one-line balance preview under the form for the row being edited. */
function rowPreview(t: Tab, r: Row): string {
  try {
    const C = buildRegistry(draft);
    if (t.id === 'resources') {
      const res = C.resources[r.id]; if (!res || !res.toolType) return '';
      const tools = Object.values(C.tools).filter(x => x.type === res.toolType).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0));
      return `<table class="mini"><tr><th>Tool</th><th>actions / unit</th><th>units / h</th><th>XP / h</th></tr>${tools.map(x => { const g = gatherRates(C, statsOf(x), res, 1, 4000); return `<tr><td>${esc(C.items[x.id].name)}</td><td>${fmt(g.actionsPerUnit, 2)}</td><td>${fmt(g.unitsPerHour)}</td><td>${fmt(g.xpPerHour)}</td></tr>`; }).join('')}</table>`;
    }
    if (t.id === 'recipes') { const rc = C.recipes[r.id]; if (!rc) return ''; const k = craftRates(C, rc); return `<p class="dim">${fmt(k.craftsPerHour)} crafts and ${fmt(k.xpPerHour)} XP an hour; uses ${k.inputsPerHour.map(i => `${fmt(i.qty)} ${esc(C.items[i.item].name)}`).join(', ') || 'nothing'} an hour.</p>`; }
    if (t.id === 'tools') {
      const x = C.tools[r.id]; if (!x) return '';
      const res = Object.values(C.resources).filter(q => q.toolType === x.type && q.level <= x.requiredLevel).sort((a, b) => b.level - a.level)[0];
      if (!res) return '<p class="dim">No resource of this tool\'s type at or below its level to preview on.</p>';
      const g = gatherRates(C, statsOf(x), res, 1, 4000);
      return `<p class="dim">On ${esc(res.name)} (level ${res.level}): ${fmt(g.actionsPerUnit, 2)} actions a unit, ${fmt(g.unitsPerHour)} an hour, ${fmt(g.xpPerHour)} XP an hour.</p>`;
    }
  } catch (e) { if (e instanceof ContentError) return '<p class="dim">Preview appears once the content has no errors.</p>'; throw e; }
  return '';
}

// ---------------------------------------------------------------- whole-page tabs
function renderPage() {
  const f = $('#form');
  if (st.tab === 'rules') { f.innerHTML = `<h2>Rules</h2><p class="dim">Global numbers: tick length, XP curve, offline cap, tool stat units and limits, gathering rules, economy, Runic Tokens, starter kit.</p><div id="row-issues"></div><textarea id="rules" data-kind="rules" rows="40" spellcheck="false">${esc(JSON.stringify(draft.rules, null, 2))}</textarea>`; return renderIssuesFor(); }
  if (st.tab === 'issues') {
    f.innerHTML = `<h2>Validation</h2>${issues.length ? `<table class="mini"><tr><th></th><th>File</th><th>Id</th><th>Field</th><th>Problem</th></tr>${issues.map(i => `<tr class="${i.level}"><td>${i.level}</td><td>${esc(i.file)}</td><td>${esc(i.id)}</td><td>${esc(i.field)}</td><td>${esc(i.message)}</td></tr>`).join('')}</table>` : '<p>No problems found.</p>'}`;
    return;
  }
  if (st.tab === 'files') {
    const dirty = dirtyFiles();
    f.innerHTML = `<h2>Import and export</h2>
      <p>Export writes the content files exactly as the repository stores them. To publish a change: export, put the files in <code>/content</code>, run <code>bun run test</code>, commit and push. This editor never writes to GitHub.</p>
      <p>${errorsOf(issues).length ? '<b class="err">Fix the validation errors before exporting.</b>' : dirty.length ? `Changed files: <b>${dirty.join(', ')}</b>` : 'Nothing has changed.'}</p>
      <div class="row-btns"><button data-act="export-changed" ${errorsOf(issues).length || !dirty.length ? 'disabled' : ''}>Download changed files</button><button data-act="export-all" ${errorsOf(issues).length ? 'disabled' : ''}>Download all files</button><button data-act="export-bundle">Download a draft bundle (one file, any state)</button></div>
      <h3>Import</h3><p>Choose content files (items.json, recipes.json…) or a draft bundle. They replace those parts of the draft.</p><input type="file" id="imp" accept=".json,application/json" multiple>
      <h3>Draft</h3><p>The draft is kept in this browser as you work${st.savedAt ? ` (saved ${new Date(st.savedAt).toLocaleString()})` : ''}.</p><button data-act="revert">Discard the draft and reload the shipped content</button>`;
    return;
  }
  if (st.tab === 'balance') return renderBalance();
}
function renderBalance() {
  const f = $('#form');
  let C;
  try { C = buildRegistry(draft); } catch (e) { if (e instanceof ContentError) { f.innerHTML = `<h2>Balance</h2><p class="err">Fix the ${errorsOf(e.issues).length} validation error(s) first.</p>`; return; } throw e; }
  const ladders = new Map<string, ToolDef[]>();
  for (const t of Object.values(C.tools)) if (t.tier) { const k = `${t.skill}:${t.type}`; ladders.set(k, [...(ladders.get(k) ?? []), t]); }
  const ladderHtml = [...ladders].map(([k, tools]) => {
    tools.sort((a, b) => a.tier! - b.tier!);
    const res = Object.values(C.resources).filter(r => r.toolType === tools[0].type).sort((a, b) => a.level - b.level);
    if (!res.length) return `<h3>${esc(k)}</h3><p class="dim">No resources use this tool type yet.</p>`;
    return `<h3>${esc(k)} — actions per unit</h3><table class="mini"><tr><th>Tool</th><th>Power</th>${res.map(r => `<th>${esc(r.name)} (${r.level})</th>`).join('')}</tr>${tools.map(t => `<tr><td>${esc(C.items[t.id].name)} (${t.requiredLevel})</td><td>${t.stats.power ?? 0}</td>${res.map(r => `<td>${fmt(gatherRates(C, statsOf(t), r, 1, 4000).actionsPerUnit, 2)}</td>`).join('')}</tr>`).join('')}</table>`;
  }).join('');
  const skills = [...new Set(Object.values(C.resources).map(r => r.skill))];
  const climbs = skills.map(s => { const cl = climbHours(C, s); return `<tr><td>${esc(C.skills[s].name)}</td><td>${Number.isFinite(cl.hours) ? `${fmt(cl.hours, 1)} h (${fmt(cl.hours / 24, 1)} days)` : `stuck at level ${cl.stuckAt}`}</td><td>${C.skills[s].status}</td></tr>`; }).join('');
  const recipes = Object.values(C.recipes).map(r => { const k = craftRates(C, r); return `<tr><td>${esc(r.id)}</td><td>${esc(r.skill)} ${r.level}</td><td>${fmt(k.craftsPerHour)}</td><td>${fmt(k.xpPerHour)}</td><td>${k.inputsPerHour.map(i => `${fmt(i.qty)} ${esc(C.items[i.item].name)}`).join(', ')}</td></tr>`; }).join('');
  f.innerHTML = `<h2>Balance</h2><p class="dim">Every number here comes from the game's own formulas on this draft (base tool stats, no bonuses). The 1→99 estimate takes the best resource and the best tool each level allows.</p>
    <h3>Estimated 1→99</h3><table class="mini"><tr><th>Skill</th><th>Hours</th><th>Status</th></tr>${climbs}</table>${ladderHtml}
    <h3>Recipes</h3><table class="mini"><tr><th>Recipe</th><th>Level</th><th>Crafts / h</th><th>XP / h</th><th>Consumes / h</th></tr>${recipes}</table>`;
}

function render() { renderHead(); renderList(); if (tab()) renderForm(); else renderPage(); }

// ---------------------------------------------------------------- editing
const currentRow = () => { const t = tab()!; return t.rows(draft)[st.sel[t.id] ?? 0]; };
function onInput(e: Event) {
  const el = e.target as HTMLInputElement;
  if (el.id === 'q') { st.q = el.value; renderList(); return; }
  if (el.dataset.kind === 'rules') { try { draft.rules = JSON.parse(el.value); st.jsonErr = ''; } catch (x) { st.jsonErr = 'Rules: ' + (x as Error).message; } changed(); return; }
  const key = el.dataset.f; if (!key) return;
  const t = tab(); if (!t) return;
  const r = currentRow(), f = t.fields.find(x => x.key === key)!;
  const raw = el.type === 'checkbox' ? el.checked : el.value;
  const num = (s: unknown) => (s === '' ? undefined : Number(s));
  st.jsonErr = '';
  if (el.dataset.i !== undefined) {
    const list = r[key] as Record<string, unknown>[], item = list[Number(el.dataset.i)], k = el.dataset.k!;
    if (k === 'item' || k === 'key') item[k] = raw;
    else if (k === 'skill') { if (raw) item.skill = raw; else delete item.skill; }
    else { const n = num(raw); if (n === undefined) delete item[k]; else item[k] = n; }
  } else if (f.type === 'stats') {
    const s = (r[key] ?? (r[key] = {})) as Record<string, number>; const n = num(raw);
    if (n === undefined) delete s[el.dataset.k!]; else s[el.dataset.k!] = n;
  } else if (el.dataset.kind === 'json') {
    if (!String(raw).trim()) { delete r[key]; } else try { r[key] = JSON.parse(String(raw)); } catch (x) { st.jsonErr = `${f.label}: ${(x as Error).message}`; }
  } else if (el.dataset.kind === 'csv') r[key] = String(raw).split(',').map(s => s.trim()).filter(Boolean);
  else if (f.type === 'num') { const n = num(raw); if (n === undefined && f.optional) delete r[key]; else r[key] = n; }
  else if (f.type === 'bool') { if (raw) r[key] = true; else if (f.optional) delete r[key]; else r[key] = false; }
  else if ((raw === '' || raw === undefined) && f.optional) delete r[key];
  else r[key] = raw;
  changed();
}
function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileText = (k: keyof ContentPack) => JSON.stringify(draft[k], null, 2) + '\n';
const act: Record<string, (d: DOMStringMap) => void> = {
  tab: d => { st.tab = d.id!; st.q = ''; st.jsonErr = ''; render(); },
  sel: d => { st.sel[st.tab] = Number(d.i); st.jsonErr = ''; renderList(); renderForm(); },
  add: () => { const t = tab()!, rows = t.rows(draft), row = t.blank(draft); let n = 1; const base = row.id; while (rows.some(r => r.id === row.id)) row.id = `${base}_${++n}`; rows.push(row); st.sel[t.id] = rows.length - 1; changed(); renderForm(); },
  dup: () => { const t = tab()!, rows = t.rows(draft), r = currentRow(); if (!r) return; const c = structuredClone(r); let n = 2; while (rows.some(x => x.id === `${r.id}_${n}`)) n++; c.id = `${r.id}_${n}`; rows.push(c); st.sel[t.id] = rows.length - 1; changed(); renderForm(); },
  del: () => {
    const t = tab()!, rows = t.rows(draft), r = currentRow(); if (!r) return;
    const token = JSON.stringify(r.id), refs: string[] = [];
    for (const tt of TABS) for (const x of tt.rows(draft)) if (x !== r && JSON.stringify(x).includes(token)) refs.push(`${tt.label}: ${x.id}`);
    if (JSON.stringify(draft.rules).includes(token)) refs.push('Rules');
    if (JSON.stringify(draft.shops.exchange).includes(token)) refs.push('Exchange stock');
    if (refs.length) { alert(`"${r.id}" is used by ${refs.slice(0, 12).join(', ')}${refs.length > 12 ? '…' : ''}.\n\nRemove those uses first, or mark it Disabled instead (safer: old saves keep their ids).`); return; }
    if (!confirm(`Delete "${r.id}" from the draft? If this id has shipped, old saves lose it; disabling is safer.`)) return;
    rows.splice(rows.indexOf(r), 1); st.sel[t.id] = Math.max(0, (st.sel[t.id] ?? 0) - 1); changed(); renderForm();
  },
  addrow: d => { const r = currentRow(); const list = ((r[d.f!] ?? (r[d.f!] = [])) as Record<string, unknown>[]);
    list.push(d.kind === 'mods' ? { key: 'power', value: 0 } : d.kind === 'mdrops' ? { item: draft.items.items[0]?.id ?? '', min: 1, max: 1, chance: 1 } : { item: draft.items.items[0]?.id ?? '', qty: 1 }); changed(); renderForm(); },
  rm: d => { const r = currentRow(); (r[d.f!] as unknown[]).splice(Number(d.i), 1); changed(); renderForm(); },
  'export-changed': () => dirtyFiles().forEach(k => download(`${k}.json`, fileText(k))),
  'export-all': () => CONTENT_FILES.forEach(k => download(`${k}.json`, fileText(k))),
  'export-bundle': () => download(`runestone-content-draft-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ format: 'runestone-content-bundle', version: 1, pack: draft }, null, 2) + '\n'),
  revert: () => { if (!confirm('Discard every change in the draft?')) return; localStorage.removeItem(DRAFT_KEY); draft = shippedPack(); st.savedAt = 0; changed(); render(); },
};
async function onImport(files: FileList) {
  const msgs: string[] = [];
  for (const file of Array.from(files)) {
    try {
      const data = JSON.parse(await file.text());
      if (data?.format === 'runestone-content-bundle' && data.pack) { for (const k of CONTENT_FILES) if (data.pack[k]) draft[k] = data.pack[k]; msgs.push(`${file.name}: draft bundle loaded`); continue; }
      const k = file.name.replace(/\.json$/i, '').replace(/ \(\d+\)$/, '') as keyof ContentPack;
      if (!CONTENT_FILES.includes(k)) { msgs.push(`${file.name}: not a content file name (${CONTENT_FILES.join(', ')}.json)`); continue; }
      (draft as unknown as Record<string, unknown>)[k] = data; msgs.push(`${file.name}: loaded`);
    } catch (e) { msgs.push(`${file.name}: ${(e as Error).message}`); }
  }
  changed(); render();
  alert(msgs.join('\n') + `\n\n${errorsOf(issues).length} validation error(s) now.`);
}

export function bootEditor() {
  loadDraft();
  issues = validate(draft);
  document.body.innerHTML = `<header id="hd"></header><nav id="tabs"></nav><div id="main"><aside id="list"></aside><section id="form"></section></div><datalist id="dl-items"></datalist>
    ${st.restored ? '<div id="toast">Your saved draft was restored. Discard it on the Import / export tab.</div>' : ''}`;
  const refreshItems = () => { $('#dl-items').innerHTML = draft.items.items.map(i => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join(''); };
  refreshItems();
  document.addEventListener('input', e => { onInput(e); if (st.tab === 'items') refreshItems(); });
  document.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.id === 'imp' && t.files) onImport(t.files); else if (t.type === 'checkbox' || t.tagName === 'SELECT') { /* handled by input */ } });
  document.addEventListener('click', e => { const el = (e.target as Element).closest<HTMLElement>('[data-act]'); if (!el || (el as HTMLButtonElement).disabled) return; act[el.dataset.act!]?.(el.dataset); });
  render();
  setTimeout(() => document.getElementById('toast')?.remove(), 5000);
  (window as unknown as { __ed: unknown }).__ed = { draft: () => draft, issues: () => issues };
}
