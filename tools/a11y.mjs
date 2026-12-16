// Keyboard, focus, ARIA, contrast and reduced motion, at three viewport sizes.
//   keyboard  Escape closes the topmost layer, one per press, and focus returns to what opened it; Tab stays inside
//             dialogs, sheets and drawers; single-key shortcuts switch views and run quick actions on desktop only, and
//             never while typing, with Ctrl/Alt/Meta held, with a dialog open, or when switched off in Settings
//   ARIA      every control and picture has a name on every screen; toggles, tabs and expanders say their state;
//             dialogs and drawers are labelled; announcements are polite and few
//   contrast  the colour tokens and every piece of visible text on every screen meet WCAG AA; controls are outlined at 3:1
//   motion    prefers-reduced-motion stops pulses, transitions and floating numbers
//   engine    the 600 ms loop keeps time throughout and the save keeps its shape
// Run: bun run test:browser a11y
import { fixture, launch, URL_UNDER_TEST, VIEWPORTS } from './lib/browser.mjs';
import { auditAria, auditContrast, ratioHex } from './lib/contrast.mjs';
const browser = await launch();
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } return ok; };
const save = JSON.parse(fixture('save_boss')); save.lastSeen = Date.now(); save.activity = null;
save.sanctum = { tiers: { hall: 2, dockyard: 1 }, workers: {}, clock: 0, rested: 0, architect: false };
save.combat = { ...(save.combat ?? {}), bar: [] };

const SCREENS = [['forestry', `go('skill:forestry')`], ['aethertech', `go('skill:aethertech')`], ['farming', `go('skill:farming')`], ['apothecary', `go('skill:apothecary')`], ['arena', `go('combat', 'arena')`], ['bestiary', `go('combat', 'bestiary')`], ['bosses', `go('combat', 'bosses')`],
  ['abilities', `go('combat', 'abilities')`], ['bounties', `go('combat', 'bounties')`], ['sanctum', `go('sanctum')`], ['skyport', `go('skyport')`], ['codex', `go('codex')`], ['collection log', `go('codex'); document.querySelectorAll('#r-tabs button')[1]?.click()`], ['exchange', `go('exchange')`],
  ['vault', `rt('vault')`], ['equipment', `rt('gear')`], ['save panel', `rt('save')`]];
const MENU = ['menu', 'character', 'settings', 'save', 'keys', 'guide'];

for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
  const touch = width < 1024, phone = width < 768, desktop = !touch;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.addInitScript(json => { if (!localStorage.getItem('rs_seeded')) { localStorage.setItem('runestone_save_v1', json); localStorage.setItem('rs_seeded', '1'); }
    window.go = (v, tab) => { document.querySelector(`[data-view="${v}"]`).click(); if (tab) document.querySelector(`[data-act="ctab"][data-id="${tab}"]`)?.click(); };
    window.rt = id => document.querySelector(`[data-act="rtab"][data-id="${id}"]`).click(); }, JSON.stringify(save));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  const js = (code, wait = 160) => page.evaluate(code).then(v => page.waitForTimeout(wait).then(() => v));
  await js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`);
  const key = async (k, wait = 140) => { await page.keyboard.press(k); await page.waitForTimeout(wait); };
  const press = async sel => { for (let i = 0; ; i++) { try { await page.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 4000 }); break; } catch (e) { if (i >= 3) throw e; await page.waitForTimeout(150); } }   // a region repaint can swap the element mid-scroll: look it up again
    if (touch) { const b = await page.locator(sel).first().boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); } else await page.click(sel); await page.waitForTimeout(220); };
  const at = () => page.evaluate(() => { const a = document.activeElement, s = window.__rs.insp(); return { tag: a?.tagName, id: a?.id ?? '', act: a?.dataset?.act ?? '', did: a?.dataset?.id ?? '', cls: typeof a?.className === 'string' ? a.className : '', inModal: !!a?.closest('#modal'), inSide: !!a?.closest('#side'), inRight: !!a?.closest('#right'), inInsp: !!a?.closest('#insp'),
    view: document.body.dataset.view, modal: !document.getElementById('modal').hidden, title: document.querySelector('#modal h2')?.textContent ?? '', drawer: document.body.dataset.drawer ?? '', insp: s.mode, rtab: document.querySelector('#r-rtabs [aria-selected="true"]')?.dataset.id, skill: document.querySelector('#r-side .sk.on')?.dataset.view ?? '' }; });
  const tickNow = () => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).tick; });
  const panel = async which => { if (phone) await js(`document.querySelector('#r-mob [data-id="${which}"]').click()`);
    else if (touch) await js(`{ const open = document.body.dataset.drawer; if ('${which}' === 'right' && open !== 'right') document.querySelector('.nav-r').click(); if ('${which}' === 'stage' && open) document.querySelector('#scrim').click(); }`, 320); };
  const blur = () => js(`document.activeElement?.blur()`, 40);
  const MENU_BTN = phone ? '#r-mob [data-id="more"]' : '#menu-btn';
  const r = { text: 0, controls: 0, screens: 0 };
  const t0 = await tickNow(), started = Date.now();

  // ---------------------------------------------------------------- colour tokens (once: they are the same at every size)
  if (desktop) {
    const tok = await page.evaluate(() => Object.fromEntries(['bg', 'panel', 'panel2', 'panel3', 'sunk', 'ink', 'muted', 'dim', 'gold', 'cyan', 'good', 'warn', 'veil', 'edge', 'line'].map(k => [k, getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim()])));
    const rows = [];
    for (const t of ['ink', 'muted', 'dim', 'gold', 'cyan', 'good', 'warn', 'veil']) for (const s of ['bg', 'panel', 'panel2', 'sunk']) { const k = ratioHex(tok[t], tok[s]); rows.push(k); check(k >= 4.5, `token --${t} ${tok[t]} on --${s} ${tok[s]} is ${k.toFixed(2)}:1, under 4.5`); }
    for (const t of ['ink', 'muted', 'gold', 'cyan', 'good', 'warn', 'veil']) check(ratioHex(tok[t], tok.panel3) >= 4.5, `token --${t} on --panel3 is ${ratioHex(tok[t], tok.panel3).toFixed(2)}:1, under 4.5`);
    for (const s of ['bg', 'panel', 'panel2', 'panel3', 'sunk']) check(ratioHex(tok.edge, tok[s]) >= 3, `control outline --edge ${tok.edge} on --${s} is ${ratioHex(tok.edge, tok[s]).toFixed(2)}:1, under 3`);
    check(tok.bg.toUpperCase() === '#0F1115' && tok.panel.toUpperCase() === '#181B22' && tok.gold.toUpperCase() === '#D4AF37' && tok.cyan.toUpperCase() === '#38BDF8', `the obsidian, gold and cyan tokens are unchanged (${tok.bg} ${tok.panel} ${tok.gold} ${tok.cyan})`);
    console.log(`tokens: text on obsidian surfaces ${Math.min(...rows).toFixed(2)}–${Math.max(...rows).toFixed(2)}:1 (muted ${ratioHex(tok.muted, tok.panel).toFixed(2)}, dim ${ratioHex(tok.dim, tok.panel).toFixed(2)}, gold ${ratioHex(tok.gold, tok.panel).toFixed(2)}, cyan ${ratioHex(tok.cyan, tok.panel).toFixed(2)} on #181B22); control outline ${ratioHex(tok.edge, tok.panel).toFixed(2)}:1`);
  }

  // ---------------------------------------------------------------- every screen: contrast, names, states
  const audit = async where => { const c = await page.evaluate(auditContrast), a = await page.evaluate(auditAria); r.text += c.checked; r.controls += a.controls; r.screens++;
    check(c.text.length === 0, `${name} · ${where}: ${c.text.length} low-contrast text runs, e.g. ${c.text.slice(0, 3).map(t => `${t.el} “${t.text}” ${t.fg} on ${t.bg} = ${t.ratio} (needs ${t.need})`).join(' | ')}`);
    check(c.borders.length === 0, `${name} · ${where}: ${c.borders.length} controls outlined under 3:1, e.g. ${c.borders.slice(0, 3).map(b => `${b.el} ${b.ratio}`).join(' | ')}`);
    check(a.unnamed.length === 0, `${name} · ${where}: ${a.unnamed.length} controls or pictures without a name: ${[...new Set(a.unnamed)].slice(0, 5).join(' | ')}`);
    check(a.states.length === 0, `${name} · ${where}: ARIA states: ${a.states.slice(0, 4).join(' | ')}`); return a; };
  let pressed = 0, tabs = 0, images = 0;
  for (const [where, go] of SCREENS) { const side = /vault|equipment|save panel/.test(where); if (side) await panel('right');
    await js(go, 240); if (!side) await panel('stage'); const a = await audit(where); pressed += a.pressed; tabs += a.selected; images += a.images; }
  check(pressed >= 6 && tabs >= 20 && images >= 100, `${name}: toggles, tabs and labelled pictures were found (${pressed}, ${tabs}, ${images})`);
  // a fight in progress, then the Game Menu's pages
  await panel('stage'); await js(`go('combat', 'bestiary'); document.querySelector('#r-body [data-act="fight"]').click()`, 1500); await audit('a fight'); await page.waitForTimeout(1300); await audit('a fight, later'); await js(`document.querySelector('[data-act="stop"]')?.click()`);
  await js(`document.querySelector('#menu-btn').click()`);
  for (const tab of MENU) { await js(`document.querySelector('#modal [data-act="menu"][data-id="${tab}"]')?.click()`, 200); await audit('Game Menu ' + tab); }
  await js(`document.querySelector('#modal [data-act="modal-close"]').click()`);

  // ---------------------------------------------------------------- toggles say what they are
  await panel('stage'); await js(`go('skill:forestry')`, 240);
  const noModes = await page.evaluate(() => ({ els: document.querySelectorAll('.mode, .modes, [data-act="mode"], [data-act="focus-surge"]').length, words: /Training Mode|High-Focus|Overdrive|In the Zone/i.test(document.body.innerText) }));
  check(noModes.els === 0 && !noModes.words, `${name}: no Training Mode controls or words on the Forestry page (${JSON.stringify(noModes)})`);
  const snd0 = await page.evaluate(() => { const b = document.getElementById('mute-btn'); return [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]; }); await js(`document.getElementById('mute-btn').click()`);
  const snd1 = await page.evaluate(() => { const b = document.getElementById('mute-btn'); return [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')]; }); await js(`document.getElementById('mute-btn').click()`);
  check(snd0.join() === 'Sound,true' && snd1.join() === 'Sound,false', `${name}: the sound button keeps its name and flips aria-pressed (${snd0} → ${snd1})`);

  // ---------------------------------------------------------------- dialogs: label, focus in, Tab trap, Escape, focus back
  await panel('stage'); await blur();
  await press(MENU_BTN); const m1 = await at();
  const dlg = await page.evaluate(() => { const d = document.querySelector('#modal [role="dialog"]'); return d ? { modal: d.getAttribute('aria-modal'), label: document.getElementById(d.getAttribute('aria-labelledby'))?.textContent, popup: document.getElementById('menu-btn').getAttribute('aria-haspopup') } : null; });
  check(m1.modal && m1.inModal && dlg?.modal === 'true' && dlg.label === 'Game Menu' && dlg.popup === 'dialog', `${name}: the Game Menu is a labelled modal dialog with focus inside (${JSON.stringify(dlg)}, focus in dialog ${m1.inModal})`);
  let escaped = 0; const count = await page.evaluate(() => document.querySelectorAll('#modal button, #modal input, #modal textarea').length);
  for (let i = 0; i < count + 3; i++) { await key('Tab', 25); if (!(await at()).inModal) escaped++; }
  for (let i = 0; i < count + 3; i++) { await key('Shift+Tab', 25); if (!(await at()).inModal) escaped++; }
  check(escaped === 0 && count >= 6, `${name}: Tab and Shift+Tab stay inside the Game Menu (${escaped} escapes over ${2 * (count + 3)} presses)`);
  await key('Escape'); const m2 = await at();
  check(!m2.modal && (phone ? m2.act === 'mob' && m2.did === 'more' : m2.id === 'menu-btn'), `${name}: Escape closes the Game Menu and focus returns to its button (focus on ${m2.tag}#${m2.id} ${m2.act}:${m2.did})`);
  // a second dialog opened from a button in the page: Escape returns focus to that button
  await panel('right'); await js(`rt('save')`, 200); await press('#r-right [data-act="reset"]'); const m3 = await at();
  check(m3.modal && /Reset/.test(m3.title) && m3.inModal, `${name}: the reset confirmation opens as a dialog (${m3.title})`);
  await key('Escape'); const m4 = await at(); check(!m4.modal && m4.act === 'reset', `${name}: Escape closes it and focus returns to the Reset button (focus on ${m4.tag} ${m4.act})`); await panel('stage');
  // a switch inside the menu re-renders the dialog: focus stays on the switch
  await press(MENU_BTN); await js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`, 200); await page.focus('#modal [data-act="set"][data-id="juice"]'); await key('Enter'); const sw = await at(), swv = await page.evaluate(() => document.activeElement.getAttribute('aria-pressed'));
  check(sw.inModal && sw.act === 'set' && sw.did === 'juice' && swv === 'false', `${name}: pressing a switch in Settings keeps focus on it (${sw.act}:${sw.did} pressed=${swv})`);
  await key('Enter'); await key('Escape'); check(!(await at()).modal, `${name}: the menu closes again`);

  // ---------------------------------------------------------------- typing never triggers a shortcut
  await panel('stage'); await js(`go('skill:forestry')`, 200); const before = await at(); await panel('right'); await js(`rt('vault')`, 200);
  await page.focus('#search'); await page.keyboard.type('2em/t?', { delay: 20 }); await page.waitForTimeout(150); const s1 = await at(), sv = await page.$eval('#search', e => e.value);
  check(sv === '2em/t?' && s1.view === before.view && !s1.modal && s1.rtab === 'vault', `${name}: typing “2em/t?” in the vault search types it and nothing else (value “${sv}”, view ${s1.view}, menu ${s1.modal}, tab ${s1.rtab})`);
  await page.fill('#search', ''); await page.dispatchEvent('#search', 'input'); await page.waitForTimeout(120);
  await js(`rt('save')`, 200); await page.focus('#qs-text'); await page.keyboard.type('m2 v e t 3', { delay: 15 }); await page.waitForTimeout(150); const s2 = await at(), qv = await page.$eval('#qs-text', e => e.value);
  check(qv.endsWith('m2 v e t 3') && s2.view === before.view && !s2.modal && s2.rtab === 'save', `${name}: typing in the Quick Save (Base64) box triggers nothing (view ${s2.view}, menu ${s2.modal}, tab ${s2.rtab})`);
  await page.fill('#qs-text', ''); await blur(); await panel('stage');
  await press(MENU_BTN); await js(`document.querySelector('#modal [data-act="menu"][data-id="character"]').click()`, 200); const nameWas = await page.$eval('#name-inp', e => e.value);
  await page.focus('#name-inp'); await page.keyboard.press('End'); await page.keyboard.type('2m?', { delay: 20 }); await page.waitForTimeout(150); const s3 = await at(), nv = await page.$eval('#name-inp', e => e.value);
  check(nv === nameWas + '2m?' && s3.modal && s3.id === 'name-inp' && s3.view === before.view, `${name}: typing in the name field types it (“${nv}”), keeps the menu open and switches nothing`);
  await js(`document.querySelector('#modal [data-act="menu"][data-id="save"]').click()`, 200); await page.focus('#load-text'); await page.keyboard.type('m12', { delay: 20 }); await page.waitForTimeout(120); const s4 = await at();
  check(s4.modal && s4.id === 'load-text' && await page.$eval('#load-text', e => e.value) === 'm12' && s4.view === before.view, `${name}: typing in the Load a save box types it and switches nothing`);
  await key('Escape'); const s5 = await at(); check(!s5.modal && await page.evaluate(() => JSON.parse(localStorage.getItem('runestone_save_v1')).playerName) === nameWas, `${name}: Escape from a field closes the menu, and the unsaved name was not applied`);

  // ---------------------------------------------------------------- single-key shortcuts
  await panel('stage'); await js(`go('skill:forestry')`, 200); await blur();
  if (desktop) {
    const seen = [];
    for (const [k, want] of [['2', 'combat'], ['3', 'sanctum'], ['4', 'skyport'], ['5', 'codex'], ['6', 'exchange'], ['1', 'skill']]) { await key(k); const a = await at(); seen.push(k + '→' + a.view); check(a.view === want && !a.modal, `${name}: key ${k} opens ${want} (got ${a.view})`); }
    check((await at()).skill === 'skill:forestry', `${name}: key 1 returns to the last skill station (${(await at()).skill})`);
    await key(']'); const nx = (await at()).skill; await key('['); const bk = (await at()).skill; await key('['); const pv = (await at()).skill; await key(']');
    check(nx === 'skill:quarrying' && bk === 'skill:forestry' && pv !== 'skill:forestry' && pv.startsWith('skill:'), `${name}: ] and [ step through the skills (${nx}, ${bk}, ${pv})`);
    await key('e'); const e1 = (await at()).rtab; await key('v'); const v1 = (await at()).rtab; check(e1 === 'gear' && v1 === 'vault', `${name}: E and V switch the right-hand panel (${e1}, ${v1})`);
    await key('/'); await page.waitForTimeout(80); const sf = await at(); check(sf.id === 'search', `${name}: / focuses the vault search (${sf.tag}#${sf.id})`);
    await page.keyboard.type('2', { delay: 20 }); check((await at()).view === 'skill' && await page.$eval('#search', e => e.value) === '2', `${name}: and what is typed there stays there`); await page.fill('#search', ''); await page.dispatchEvent('#search', 'input'); await blur();
    // modifiers and other editable things
    for (const combo of ['Control+2', 'Alt+2', 'Meta+2', 'Control+m', 'Alt+e']) { await key(combo, 60); const a = await at(); check(a.view === 'skill' && !a.modal && a.rtab === 'vault', `${name}: ${combo} is left to the system (view ${a.view}, menu ${a.modal}, tab ${a.rtab})`); }
    await js(`{ const d = document.createElement('div'); d.id = 'ce-probe'; d.contentEditable = 'true'; d.textContent = 'x'; d.style.cssText = 'position:fixed;left:8px;bottom:8px;min-width:40px;color:#E7E9EE;background:#0F1115'; document.body.append(d); d.focus(); }`); await page.keyboard.type('23m', { delay: 20 }); await page.waitForTimeout(100);
    const ce = await at(); check(ce.view === 'skill' && !ce.modal && (await page.$eval('#ce-probe', e => e.textContent)).includes('23m'), `${name}: typing in a contenteditable element triggers nothing`); await js(`document.getElementById('ce-probe').remove()`);
    await js(`go('combat', 'bestiary')`, 200); await page.focus('#bf-realm'); await key('2', 80); await key('3', 80); check((await at()).view === 'combat', `${name}: keys pressed on a focused select switch nothing`); await blur(); await js(`go('skill:forestry')`, 200);
    // quick actions
    await key('t', 200); check((await at()).view === 'skill' && !(await page.evaluate(() => document.querySelector('.mode, [data-act="mode"]'))), `${name}: T does nothing now that Training Modes are gone`);
    await key('f', 200); check(await page.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /No surge/.test(t.textContent))), `${name}: F with no surge on offer says so`);
    await key('r', 200); const bar = await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).combat.bar.length; }); check(bar >= 3, `${name}: R refills the Revolution bar (${bar} abilities)`);
    // M opens the menu from wherever focus is, shortcuts wait while it is open, Escape returns focus
    await page.focus('#r-side [data-view="skill:angling"]'); await key('m'); const km = await at(); check(km.modal && km.title === 'Game Menu' && km.inModal, `${name}: M opens the Game Menu`);
    await key('2'); await key('e'); const blocked = await at(); check(blocked.view === 'skill' && blocked.modal && blocked.rtab === 'vault', `${name}: shortcuts wait while a dialog is open (view ${blocked.view}, tab ${blocked.rtab})`);
    await key('Escape'); const back = await at(); check(!back.modal && back.cls.includes('sk') && back.skill !== undefined && await page.evaluate(() => document.activeElement.dataset.view) === 'skill:angling', `${name}: Escape closes it and focus returns to the control that had it (${back.tag}.${back.cls})`);
    await blur(); await key('?'); const kq = await page.evaluate(() => ({ open: !document.getElementById('modal').hidden, caps: document.querySelectorAll('#modal .keys kbd').length, listed: [...document.querySelectorAll('#modal .keys dt')].map(d => d.textContent.trim()) }));
    const declared = await page.evaluate(() => window.__rs.hotkeys);
    check(kq.open && declared.length >= 14 && declared.every(h => kq.listed.includes(h.keys[0].toUpperCase())) && new Set(declared.flatMap(h => h.keys)).size === declared.flatMap(h => h.keys).length, `${name}: ? opens the Keyboard page, which lists every shortcut, each key bound once (${kq.caps} keycaps for ${declared.length} shortcuts)`);
    await key('Escape');
    const tips = await page.evaluate(() => ({ menu: document.getElementById('menu-btn').title, sanctum: document.querySelector('#r-side [data-view="sanctum"]').title, vault: document.querySelector('[data-act="rtab"][data-id="vault"]').title }));
    check(/\(M\)/.test(tips.menu) && /\(3\)/.test(tips.sanctum) && /\(V\)/.test(tips.vault), `${name}: tooltips show the keycaps (${JSON.stringify(tips).slice(0, 200)})`);
    // a seizable Felling Focus: F takes it
    await js(`document.querySelector('#r-body [data-act="start"]').click()`, 300);
    let surge = false; for (let i = 0; i < 1200 && !surge; i++) { await page.waitForTimeout(500); surge = await page.evaluate(() => !!document.querySelector('#stage [data-act="surge"]')); }
    if (check(surge, `${name}: a Felling Focus appears while felling, with no mode switcher`)) { await blur(); await key('f', 250); const z = await page.evaluate(() => ({ gone: !document.querySelector('#stage [data-act="surge"]'), empowered: /empowered/.test(document.querySelector('#stage .meter.surge')?.textContent ?? '') })); check(z.gone && z.empowered, `${name}: F seizes the Felling Focus (${JSON.stringify(z)})`); }
    await js(`document.querySelector('[data-act="stop"]')?.click()`);
    // the Settings switch: off means no single-key shortcuts and no keycaps; Escape still works; it is saved
    await key('m'); await js(`document.querySelector('#modal [data-act="menu"][data-id="keys"]').click()`, 200); await js(`document.querySelector('#modal [data-act="set"][data-id="hotkeys"]').click()`, 200);
    const off = await page.evaluate(() => ({ pressed: document.querySelector('#modal [data-act="set"][data-id="hotkeys"]').getAttribute('aria-pressed'), page: document.querySelector('#modal .keys') !== null })); await key('Escape'); await blur();
    for (const k of ['2', 'e', 'm', 't', '?']) await key(k, 60); const offAt = await at(), offTip = await page.evaluate(() => document.getElementById('menu-btn').title + '|' + document.querySelector('#r-side [data-view="sanctum"]').title);
    check(off.pressed === 'false' && off.page && offAt.view === 'skill' && !offAt.modal && offAt.rtab === 'vault' && !/\([M3]\)/.test(offTip), `${name}: with shortcuts switched off, keys do nothing and keycaps leave the tooltips (${offAt.view}, menu ${offAt.modal}, “${offTip}”)`);
    await key('Escape'); const eo = (await at()).modal; await key('Escape'); check(eo && !(await at()).modal, `${name}: Escape still opens and closes the Game Menu with shortcuts off`);
    await page.reload(); await page.waitForTimeout(500); await js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`); await blur(); await key('2');
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('runestone_save_v1')).settings.hotkeys === false) && (await at()).view === 'skill', `${name}: the switch is saved and still off after a reload`);
    await js(`document.querySelector('#menu-btn').click()`); await js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`, 200); await js(`document.querySelector('#modal [data-act="set"][data-id="hotkeys"]').click()`, 200); await key('Escape'); await blur(); await key('2'); check((await at()).view === 'combat', `${name}: switched back on, 2 opens the Combat Arena`); await key('1');
    // layers: a pinned card over the menu closes first
    await js(`go('combat', 'bestiary')`, 220); await page.focus('#r-body .insp-b'); await key('Enter'); const pin = await at(); await key('m'); const both = await at(); await key('Escape'); const one = await at(); await key('Escape'); const none = await at();
    check(pin.insp === 'pin' && both.modal && both.insp === 'pin' && one.modal && one.insp === null && !none.modal, `${name}: Escape closes one layer per press, the card before the menu (${pin.insp}; ${both.modal}/${both.insp}; ${one.modal}/${one.insp}; ${none.modal})`);
  } else {
    for (const k of ['2', '3', 'e', 'm', 't']) await key(k, 60); const a = await at();
    check(a.view === 'skill' && !a.modal, `${name}: single-key shortcuts are a desktop feature and do nothing here (view ${a.view}, menu ${a.modal})`);
    await key('Escape'); const eo = await at(); await key('Escape'); const ec = await at(); check(eo.modal && !ec.modal, `${name}: Escape opens and closes the Game Menu`);
    await press(MENU_BTN); await js(`document.querySelector('#modal [data-act="menu"][data-id="keys"]').click()`, 200); check(await page.evaluate(() => /1024/.test(document.querySelector('#modal .note')?.textContent ?? '')), `${name}: the Keyboard page says shortcuts need a wider window`); await key('Escape');
  }
  if (touch && !phone) {
    // ---------------------------------------------------------------- tablet drawers are dialogs
    for (const [id, sel, label] of [['side', '.nav-t:not(.nav-r)', 'Skills'], ['right', '.nav-r', 'Vault and equipment']]) {
      await press(sel); const d = await at(), attrs = await page.evaluate(i => { const el = document.getElementById(i), t = document.querySelector(`[data-act="drawer"][data-id="${i}"]`); return { role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), label: el.getAttribute('aria-label'), expanded: t.getAttribute('aria-expanded') }; }, id);
      check(d.drawer === id && attrs.role === 'dialog' && attrs.modal === 'true' && attrs.label === label && attrs.expanded === 'true' && (id === 'side' ? d.inSide : d.inRight), `${name}: the ${id} drawer opens as a labelled dialog with focus inside (${JSON.stringify(attrs)})`);
      await audit(`${id} drawer`);
      let out = 0; for (let i = 0; i < 40; i++) { await key(i % 5 === 4 ? 'Shift+Tab' : 'Tab', 15); const a = await at(); if (!(id === 'side' ? a.inSide : a.inRight)) out++; } check(out === 0, `${name}: Tab stays inside the ${id} drawer (${out} escapes in 40 presses)`);
      await key('Escape'); const c = await at(), after = await page.evaluate(i => ({ role: document.getElementById(i).getAttribute('role'), expanded: document.querySelector(`[data-act="drawer"][data-id="${i}"]`).getAttribute('aria-expanded') }), id);
      check(c.drawer === '' && c.act === 'drawer' && c.did === id && after.role === null && after.expanded === 'false', `${name}: Escape closes the ${id} drawer and focus returns to its button (${c.act}:${c.did}, role ${after.role})`);
    }
    // layers on a tablet: sheet over drawer, one per press
    await press('.nav-r'); await js(`rt('vault')`, 200); const b = await page.locator('#r-right .vt').nth(2).boundingBox(), cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] }); await page.waitForTimeout(650); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(200);
    const l0 = await at(), sheet = await page.evaluate(() => { const el = document.getElementById('insp'); return { role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), label: el.getAttribute('aria-label') }; });
    check(l0.insp === 'sheet' && l0.inInsp && sheet.role === 'dialog' && sheet.modal === 'true' && /^Details: \S/.test(sheet.label ?? ''), `${name}: the inspection sheet is a labelled modal dialog with focus inside (${JSON.stringify(sheet)})`);
    await audit('inspection sheet'); for (let i = 0; i < 4; i++) await key('Tab', 20); check((await at()).inInsp, `${name}: Tab stays inside the sheet`);
    await key('Escape'); const l1 = await at(); await key('Escape'); const l2 = await at();
    check(l1.insp === null && l1.drawer === 'right' && l1.inRight && l2.drawer === '' && !l2.modal, `${name}: Escape closes the sheet, then the drawer (${l1.insp}/${l1.drawer}; ${l2.drawer})`);
  }

  // ---------------------------------------------------------------- announcements: polite, few, and never per tick
  const live = await page.evaluate(() => { const l = document.getElementById('live'); return { live: l.getAttribute('aria-live'), role: l.getAttribute('role'), toasts: document.getElementById('toasts').getAttribute('aria-live'), shown: l.getBoundingClientRect().width <= 1 }; });
  check(live.live === 'polite' && live.role === 'status' && live.toasts === null && live.shown, `${name}: one polite, visually hidden live region (${JSON.stringify(live)})`);
  await panel('stage'); await js(`go('skill:forestry'); document.querySelector('#r-body [data-act="start"]').click()`, 300);
  await page.evaluate(() => { window.__liveLog = []; new MutationObserver(() => window.__liveLog.push(document.getElementById('live').textContent)).observe(document.getElementById('live'), { childList: true, characterData: true, subtree: true }); });
  const tA = await tickNow(); await page.waitForTimeout(4200); const tB = await tickNow(), quiet = await page.evaluate(() => window.__liveLog.filter(Boolean));
  check(tB - tA >= 6 && tB - tA <= 8 && quiet.length <= 1, `${name}: ${tB - tA} ticks of training caused ${quiet.length} announcements (${quiet.join(' | ')})`);
  await js(`document.querySelector('[data-act="stop"]')?.click()`); await panel('right'); await js(`rt('save')`, 200);
  for (let i = 0; i < 7; i++) await js(`document.querySelector('#r-right [data-act="save-now"]').click()`, 60);
  await page.waitForTimeout(2300); const said = await page.evaluate(() => ({ text: document.getElementById('live').textContent, log: window.__liveLog.filter(Boolean).length, stats: window.__rs.live }));
  check(said.text === 'Game saved' && said.log <= quiet.length + 3 && said.stats.dropped >= 3, `${name}: saving is announced once or twice, not seven times (“${said.text}”, ${said.log - quiet.length} announcements, ${said.stats.dropped} dropped)`);

  // ---------------------------------------------------------------- engine and save
  const t1 = await tickNow(), elapsed = (Date.now() - started) / 600, endState = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('runestone_save_v1')); return { version: s.version, hotkeys: s.settings.hotkeys, overflow: document.documentElement.scrollWidth - window.innerWidth }; });
  check(Math.abs((t1 - t0) - elapsed) <= Math.max(6, elapsed * 0.04), `${name}: the loop kept time through the whole check (${t1 - t0} ticks in ${elapsed.toFixed(0)} tick-lengths)`);
  check(endState.version === 1 && endState.hotkeys === true && endState.overflow <= 0, `${name}: save version ${endState.version}, hotkeys ${endState.hotkeys}, overflow ${endState.overflow}px`);
  check(errors.length === 0, `${name}: console errors ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${name} ${width}×${height}: ${r.screens} screens audited, ${r.text.toLocaleString('en-US')} text runs at AA, ${r.controls.toLocaleString('en-US')} named controls and pictures, ${t1 - t0} ticks, ${errors.length} console errors`);
  await ctx.close();
}

// ---------------------------------------------------------------- reduced motion
{ const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(json => { localStorage.setItem('runestone_save_v1', json); }, JSON.stringify(save)); await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  await page.evaluate(`document.querySelector('#modal [data-act="modal-close"]')?.click(); document.querySelector('[data-view="skill:forestry"]').click(); document.querySelector('#r-body [data-act="start"]').click()`); await page.waitForTimeout(3200);
  const calm = await page.evaluate(() => ({ pulses: [...document.querySelectorAll('.pulse')].map(p => getComputedStyle(p).animationName), moving: [...document.querySelectorAll('*')].filter(e => getComputedStyle(e).animationName !== 'none' || parseFloat(getComputedStyle(e).transitionDuration) > 0).length, floating: window.__rs.floating(), spawned: window.__rs.fx.spawned, xp: JSON.parse(localStorage.getItem('runestone_save_v1') ?? '{}').version }));
  await page.click('#menu-btn'); await page.waitForTimeout(200); const menu = await page.evaluate(() => !document.getElementById('modal').hidden);
  check(calm.pulses.length >= 1 && calm.pulses.every(a => a === 'none') && calm.moving === 0 && calm.floating === 0 && calm.spawned === 0 && menu && errors.length === 0, `reduced motion: ${calm.pulses.length} pulses still (${calm.pulses}), ${calm.moving} elements animating, ${calm.floating} floating numbers (${calm.spawned} spawned), menu opens ${menu}, errors ${errors}`);
  console.log(`reduced motion: ${calm.pulses.length} pulse indicators stand still, no element animates or transitions, no floating numbers`); await ctx.close(); }

console.log(failures ? `${failures} accessibility check(s) failed` : 'all accessibility checks passed (desktop 1920×1080, tablet 820×1180, mobile 390×844)');
await browser.close();
process.exit(failures ? 1 : 0);
