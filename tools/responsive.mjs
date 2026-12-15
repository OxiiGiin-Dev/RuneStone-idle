// Layout check at five screen sizes: no sideways scroll, no overlapping HUD, 44 px touch targets on touch layouts,
// and every control on every view, tab and dialog reachable by a real click or tap.
// Run: bun run test:browser responsive      (ONLY=mobile limits it to one size; SHOTS=1 writes screenshots to dist/)
import { fixture, launch, URL_UNDER_TEST, VIEWPORTS, EXTRA_VIEWPORTS } from './lib/browser.mjs';
const browser = await launch();
let failures = 0; const summary = {};
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } return ok; };

// A mid-game save with every wing open, so no view is an empty "locked" notice.
const save = JSON.parse(fixture('save_boss')); save.lastSeen = Date.now(); save.activity = null;
save.sanctum = { tiers: { hall: 3, smithy: 2, terraces: 2, menagerie: 3, dockyard: 2 }, workers: {}, clock: 0, rested: 0, architect: false };
for (const k of ['forging', 'forestry', 'artificing']) save.skills[k].xp = 9e6;
save.ranch = { plots: [{ seed: 'bitterleaf_seed', t: 4500, compost: 0 }, null, null], pens: [{ animals: [{ sp: 'beetle', stage: 3, t: 0, traits: ['sturdy'] }, { sp: 'beetle', stage: 1, t: 0, traits: [] }], trough: 50, out: 4.2, born: 1 }, { animals: [], trough: 0, out: 0, born: 0 }], totems: [null, null], beans: 60, perks: {}, starter: true };
save.trails = { active: { tier: 'elite', i: 1, rerolled: false, steps: [{ kind: 'gear', id: 'bronze_shield', need: 1, have: 1 }, { kind: 'puzzle', id: 'lock', need: 3, have: 0, seq: [1, 3, 0] }, { kind: 'kill', id: 'storm_giant', need: 20, have: 3 }] }, done: { easy: 3 }, points: 120, perks: {}, outfit: 1, dye: {}, starter: true };
Object.assign(save.vault, { clue_easy: 2, casket_easy: 1, bitterleaf_seed: 4, ash_compost: 2, unchecked_beetle: 1, grimy_amberroot: 40, vial_of_water: 80, sunforged_bar: 200, starwood_log: 200 });

const SIZES = { ...VIEWPORTS, ...EXTRA_VIEWPORTS };
for (const [name, [width, height]] of Object.entries(SIZES)) {
  if (process.env.ONLY && process.env.ONLY !== name) continue;
  const touch = width < 1024, phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await ctx.newPage(), errors = [], r = { screens: 0, controls: 0, taps: 0 };
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.addInitScript(json => { if (!localStorage.getItem('rs_seeded')) { localStorage.setItem('runestone_save_v1', json); localStorage.setItem('rs_seeded', '1'); } }, JSON.stringify(save));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(600);
  // A real tap or click, with Playwright's own checks that the control is visible, stable and not covered.
  // (Regions repaint on game ticks, so a control can be replaced mid-gesture: that one case is retried.)
  const press = async sel => { for (let attempt = 0; ; attempt++) { try { const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded({ timeout: 4000 }); if (touch) await el.tap({ timeout: 4000 }); else await el.click({ timeout: 4000 }); break; } catch (e) { if (attempt >= 2 || !/not attached|detached/.test(e.message)) throw e; } } r.taps++; await page.waitForTimeout(90); };
  const tryPress = async (sel, what) => { try { await press(sel); return true; } catch (e) { check(false, `${name}: cannot ${touch ? 'tap' : 'click'} ${what} (${sel}): ${String(e.message).split('\n')[0]}`); return false; } };
  if (await page.locator('#modal:not([hidden]) [data-act="modal-close"]').count()) await press('#modal [data-act="modal-close"]');

  /** Everything measurable about the screen as it stands. Runs in the page. */
  const audit = async where => {
    const a = await page.evaluate(({ touch, phone }) => {
      const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, small: [], covered: [], outside: [], hud: [], strips: [], controls: 0 };
      const vis = el => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }) && el.getClientRects().length > 0;
      const sig = el => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '') + (el.dataset.act ? `[${el.dataset.act}]` : '') + ' "' + (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 26) + '"');
      const modal = document.querySelector('#modal:not([hidden])');
      // A dialog or an open drawer owns the screen: only its own controls need to be reachable.
      const drawer = document.body.dataset.drawer && getComputedStyle(document.querySelector('#scrim')).display !== 'none' ? document.querySelector(document.body.dataset.drawer === 'side' ? '#side' : '#right') : null;
      const scope = modal ?? drawer ?? document.querySelector('#app');
      const controls = [...scope.querySelectorAll('button, select, textarea, input, a[href], [data-act]')].filter(el => vis(el) && !el.closest('[aria-hidden="true"]'));
      out.controls = controls.length;
      // HUD: the bars must not overlap each other or the panel between them, and nothing in them may overlap or leave the screen.
      const R = q => { const el = document.querySelector(q); return el && vis(el) ? el.getBoundingClientRect() : null; };
      const hit = (p, q) => p && q && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1;
      const top = R('#top'), mob = R('#r-mob'), panel = ['#stage', '#side', '#right'].map(q => [q, R(q)]).filter(x => x[1] && getComputedStyle(document.querySelector(x[0])).position !== 'fixed');
      if (!modal) {
        if (hit(top, mob)) out.hud.push('top bar overlaps bottom bar');
        for (const [q, p] of panel) { if (hit(top, p)) out.hud.push(`top bar overlaps ${q}`); if (hit(mob, p)) out.hud.push(`bottom bar overlaps ${q}`); }
        if (phone && panel.length !== 1) out.hud.push(`${panel.length} panels showing on a phone: ${panel.map(x => x[0])}`);
        for (const bar of ['#top', '#r-mob']) {
          const kids = [...document.querySelectorAll(`${bar} button, ${bar} .chip, ${bar} .brand, ${bar} .ban`)].filter(vis).filter(el => !el.parentElement.closest('button, .chip, .ban'));
          kids.forEach((el, i) => { const p = el.getBoundingClientRect(); if (p.left < -0.5 || p.right > window.innerWidth + 0.5) out.hud.push(`${sig(el)} leaves the screen`); for (const o of kids.slice(i + 1)) if (hit(p, o.getBoundingClientRect())) out.hud.push(`${sig(el)} overlaps ${sig(o)}`); });
        }
        for (const t of document.querySelectorAll('#toasts .toast')) { const p = t.getBoundingClientRect(); if (hit(p, mob)) out.hud.push('a toast covers the bottom bar'); if (phone && hit(p, top)) out.hud.push('a toast covers the status strip'); }
      }
      // Sideways-scrolling containers: only a phone's tab strip may swipe, and it shows no scrollbar.
      for (const el of scope.querySelectorAll('*')) if (el.scrollWidth > el.clientWidth + 1 && vis(el)) { const ox = getComputedStyle(el).overflowX; if ((ox === 'auto' || ox === 'scroll') && !(phone && el.classList.contains('tabs'))) out.strips.push(sig(el)); }
      for (const el of controls) {
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const p = el.getBoundingClientRect();
        if (p.left < -0.5 || p.right > window.innerWidth + 0.5) out.outside.push(sig(el));
        // touch size: a checkbox or radio is judged by its label
        if (touch) { const t = (el.type === 'checkbox' || el.type === 'radio') && el.closest('label') ? el.closest('label').getBoundingClientRect() : p; if (t.width < 43.5 || t.height < 43.5) out.small.push(`${sig(el)} ${Math.round(t.width)}×${Math.round(t.height)}`); }
        // reachable: the point a finger lands on belongs to the control, not to something lying over it
        const at = document.elementFromPoint(Math.min(window.innerWidth - 1, Math.max(0, p.left + p.width / 2)), p.top + p.height / 2);
        if (!at || !(el === at || el.contains(at) || at.contains(el) || (el.labels && [...el.labels].some(l => l.contains(at))))) out.covered.push(`${sig(el)} under ${at ? sig(at) : 'nothing'}`);
      }
      return out;
    }, { touch, phone });
    r.screens++; r.controls += a.controls;
    check(a.overflow <= 0, `${name} · ${where}: page scrolls sideways by ${a.overflow}px`);
    check(a.strips.length === 0, `${name} · ${where}: sideways-scrolling box ${a.strips.slice(0, 3).join(' | ')}`);
    check(a.outside.length === 0, `${name} · ${where}: off-screen controls ${a.outside.slice(0, 4).join(' | ')}`);
    check(a.hud.length === 0, `${name} · ${where}: HUD ${[...new Set(a.hud)].slice(0, 4).join(' | ')}`);
    check(a.small.length === 0, `${name} · ${where}: ${a.small.length} touch targets under 44px: ${[...new Set(a.small)].slice(0, 6).join(' | ')}`);
    check(a.covered.length === 0, `${name} · ${where}: covered controls ${a.covered.slice(0, 4).join(' | ')}`);
  };
  /** Get to a destination the way a player would at this size. */
  const open = async (view, what) => {
    const sel = `#side [data-act="view"][data-view="${view}"]${what ? `[data-skill="${what}"]` : ''}`, hub = ['sanctum', 'skyport', 'codex', 'exchange'].includes(view);
    if (phone) { if (!(await tryPress(`#r-mob [data-id="${hub ? 'hub' : 'side'}"]`, 'bottom bar'))) return false; }
    else if (touch) { if (!(await tryPress('#top .nav-t[data-id="side"]', 'Skills drawer button'))) return false; await page.waitForTimeout(260); }
    const ok = await tryPress(sel, view); await page.waitForTimeout(touch && !phone ? 260 : 60);
    if (ok && touch && !phone) check(await page.evaluate(() => !document.querySelector('#side').checkVisibility({ checkVisibilityCSS: true })), `${name}: the Skills drawer closes after choosing ${view}`);
    return ok;
  };
  const tabs = async (where, container = '#r-tabs') => {
    const n = await page.locator(`${container} button`).count();
    for (let i = 0; i < Math.max(1, n); i++) {
      if (n) { if (!(await tryPress(`${container} button >> nth=${i}`, `${where} tab ${i}`))) continue; }
      const label = n ? (await page.locator(`${container} button >> nth=${i}`).textContent()).replace(/\s+/g, ' ').trim().slice(0, 18) : '';
      await audit(`${where}${label ? ' › ' + label : ''}`);
    }
  };

  // ---- 1. every skill and every one of its tabs
  await audit('first screen');
  const skills = await page.$$eval('#side .side-skills [data-view^="skill:"]', e => e.map(x => x.dataset.view));
  for (const v of skills) { if (await open(v)) await tabs(v.slice(6)); }
  // a task running: the top bar holds the only progress bar and Stop; the running card is highlighted with its rates
  await open('skill:forestry'); await press('#r-tabs button >> nth=0'); await tryPress('#r-body [data-act="start"]:not([disabled])', 'Start'); await page.waitForTimeout(700);
  await audit('forestry, task running');
  const run = await page.evaluate(() => { const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }; const on = [...document.querySelectorAll('#r-body .act.on')];
    return { stops: [...document.querySelectorAll('[data-act="stop"]')].filter(vis).length, inTop: !!document.querySelector('#top [data-act="stop"]'), bars: [...document.querySelectorAll('[data-prog="action"]')].filter(vis).length, on: on.length, rt: on[0] ? [...on[0].querySelectorAll('.rt')].map(e => e.dataset.k).join() : '', dup: document.querySelectorAll('#r-live .live, .modes, .mode, [data-act="mode"]').length, words: /Training Mode|High-Focus|Overdrive|In the Zone/i.test(document.body.innerText) }; });
  check(run.stops === 1 && run.inTop && run.bars === 1 && run.on === 1 && run.rt === 'xp,items,gc,time' && run.dup === 0 && !run.words, `${name}: one Stop and one progress bar (top bar), the running card lit with XP/hr, items/hr, GC/hr and action time, no mode controls (${JSON.stringify(run)})`);
  check(await page.locator('#top .ban [data-prog]').count() > 0, `${name}: the top bar shows the running task with a progress bar`);
  // ---- 2. combat: all five tabs, then a fight in progress
  for (const sk of ['vanguard', 'bounty']) if (await open('combat', sk)) await tabs('combat via ' + sk);
  await press('#r-tabs [data-id="bestiary"]'); await tryPress('#r-body [data-act="fight"]', 'Fight'); await page.waitForTimeout(900); await audit('arena, fight in progress');
  check(await page.locator('#r-live .slot').count() >= 6, `${name}: the Revolution bar is on screen`);
  await tryPress('#top [data-act="stop"]', 'Flee in the top bar');
  // ---- 3. Sanctum, Skyport, Codex, Exchange
  for (const v of ['sanctum', 'skyport', 'codex', 'exchange']) if (await open(v)) await tabs(v);
  // ---- 4. Vault and gear
  const right = async () => { if (phone) await tryPress('#r-mob [data-id="right"]', 'Vault in the bottom bar'); else if (touch) { if (!(await page.evaluate(() => document.querySelector('#right').checkVisibility({ checkVisibilityCSS: true })))) { await tryPress('#top .nav-t[data-id="right"]', 'Vault drawer button'); await page.waitForTimeout(260); } } };
  await right();
  for (const t of ['vault', 'gear', 'save']) { await tryPress(`#r-rtabs [data-id="${t}"]`, `${t} tab`); await audit('right panel › ' + t); }
  await press('#r-rtabs [data-id="vault"]');
  for (const vt of await page.$$eval('#r-right .vtabs button', e => e.map(x => x.dataset.id))) { await tryPress(`#r-right .vtabs [data-id="${vt}"]`, 'vault filter ' + vt); await audit('vault › ' + vt); }
  await press('#r-right .vtabs [data-id="all"]'); await tryPress('#r-right .vt >> nth=3', 'a vault item'); await page.waitForTimeout(120);
  check(await page.locator('#r-detail .detail').count() === 1, `${name}: choosing a vault item opens its detail`); await audit('vault, item selected');
  r.vaultColumns = await page.evaluate(() => getComputedStyle(document.querySelector('.vgrid')).gridTemplateColumns.split(' ').length);
  // Quick Save Code: copy falls back to a selectable box, paste-and-load round-trips the character
  await press('#r-rtabs [data-id="save"]');
  const code = await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return btoa(unescape(encodeURIComponent(localStorage.getItem('runestone_save_v1')))); });
  await tryPress('#r-right [data-act="qs-copy"]', 'Copy Quick Save Code'); await page.waitForTimeout(250);
  await page.fill('#qs-text', 'not a save'); await tryPress('#r-right [data-act="qs-load"]', 'Load this code'); check((await page.textContent('#qs-err')).length > 10, `${name}: a bad code is refused with a message`);
  await page.fill('#qs-text', code); await tryPress('#r-right [data-act="qs-load"]', 'Load this code'); await page.waitForTimeout(300);
  check(await page.evaluate(() => /Save imported/.test(document.querySelector('#toasts').textContent)), `${name}: a Quick Save Code loads the character`);
  if (touch && !phone) { await page.evaluate(() => { const s = document.querySelector('#scrim'); const p = s.getBoundingClientRect(); document.elementFromPoint(p.left + 20, p.top + p.height / 2)?.click(); }); await page.waitForTimeout(260); check(await page.evaluate(() => !document.querySelector('#right').checkVisibility({ checkVisibilityCSS: true })), `${name}: tapping outside closes the Vault drawer`); }
  // ---- 5. dialogs
  const menu = async () => { if (phone) await tryPress('#r-mob [data-id="more"]', 'More in the bottom bar'); else await tryPress('#menu-btn', 'Menu'); await page.waitForTimeout(120); };
  await menu();
  for (const t of await page.$$eval('#modal .menu-nav [data-act="menu"]', e => [...new Set(e.map(x => x.dataset.id))])) { await tryPress(`#modal .menu-nav [data-act="menu"][data-id="${t}"]`, 'menu tab ' + t); await audit('Game Menu › ' + t); }
  await tryPress('#modal .menu-nav [data-act="menu"][data-id="save"]', 'Save & Transfer'); await tryPress('#modal [data-act="import"]', 'Upload JSON'); await audit('Import dialog'); await tryPress('#modal [data-act="modal-close"]', 'close import');
  await menu(); await tryPress('#modal .menu-nav [data-act="menu"][data-id="save"]', 'Save & Transfer'); await tryPress('#modal [data-act="reset"]', 'Hard reset'); await audit('Reset dialog'); await tryPress('#modal [data-act="modal-close"]', 'Keep playing');
  check(await page.evaluate(() => document.querySelector('#modal').hidden), `${name}: dialogs close`);
  // ---- 6. the phone's five destinations and status strip
  if (phone) {
    r.nav = await page.$$eval('#r-mob button', e => e.map(x => x.textContent.trim()));
    check(r.nav.join('/') === 'Skills/Active/Vault/Sanctum/More', `${name}: bottom bar reads ${r.nav}`);
    for (const id of ['side', 'hub', 'right', 'stage']) { await tryPress(`#r-mob [data-id="${id}"]`, id); await audit('bottom bar › ' + id); }
    r.strip = await page.evaluate(() => ({ title: !!document.querySelector('#top .brand')?.checkVisibility(), pouch: !!document.querySelector('#top .gc')?.checkVisibility(), mute: !!document.querySelector('#mute-btn')?.checkVisibility(), task: !!document.querySelector('#top .ban')?.checkVisibility(), height: Math.round(document.querySelector('#top').getBoundingClientRect().height), fixed: document.querySelector('#stage').scrollHeight > document.querySelector('#stage').clientHeight }));
    check(r.strip.title && r.strip.pouch && r.strip.mute && r.strip.task && r.strip.height <= 112, `${name}: status strip ${JSON.stringify(r.strip)}`);
    await page.evaluate(() => { document.querySelector('#stage').scrollTop = 600; }); const y = await page.evaluate(() => document.querySelector('#top').getBoundingClientRect().top); check(y === 0, `${name}: the status strip stays put while the stage scrolls`);
    await tryPress('#mute-btn', 'mute'); await tryPress('#mute-btn', 'unmute');
  } else {
    r.columns = await page.evaluate(() => ['#side', '#stage', '#right'].map(q => { const el = document.querySelector(q); return el.checkVisibility({ checkVisibilityCSS: true }) && getComputedStyle(el).position !== 'fixed' ? Math.round(el.getBoundingClientRect().width) : 0; }));
    if (!touch) check(r.columns.every(w => w > 0) && r.columns[1] >= 480, `${name}: three columns ${r.columns}`);
    else check(r.columns[0] === 0 && r.columns[2] === 0 && r.columns[1] === width, `${name}: one full-width stage with drawers (${r.columns})`);
    if (width >= 1440) { r.app = await page.evaluate(() => Math.round(document.querySelector('#app').getBoundingClientRect().width)); r.widest = await page.evaluate(() => Math.round(Math.max(...[...document.querySelectorAll('#stage > *')].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect().width)))); check(r.app <= 2560 && r.widest <= 1480 && r.columns[0] <= 292 && r.columns[2] <= 440, `${name}: capped proportions app ${r.app}, widest stage block ${r.widest}, columns ${r.columns}`); }
  }
  r.manifest = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); if (!l) return null; try { const m = await (await fetch(l.href)).json(); const icons = await Promise.all(m.icons.map(i => fetch(new URL(i.src, l.href)).then(x => x.ok))); return { display: m.display, start: m.start_url, icons: icons.every(Boolean) && icons.length }; } catch (e) { return 'unreachable: ' + e.message; } });
  if (URL_UNDER_TEST.startsWith('http')) check(r.manifest && r.manifest.display === 'standalone' && r.manifest.start === './' && r.manifest.icons >= 3, `${name}: manifest ${JSON.stringify(r.manifest)}`);
  check(await page.evaluate(() => /viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content)), `${name}: viewport-fit=cover`);
  if (process.env.SHOTS) { await open('skill:apothecary'); await page.screenshot({ path: `dist/w_${name}_skill.png` }); await open('combat', 'vanguard'); await page.screenshot({ path: `dist/w_${name}_arena.png` }); await right(); await page.waitForTimeout(300); await page.screenshot({ path: `dist/w_${name}_vault.png` }); }
  await page.waitForTimeout(400); r.errors = errors.length; check(errors.length === 0, `${name}: console errors: ${errors.slice(0, 3).join(' | ')}`);
  summary[name] = r; console.log(`${name} ${width}×${height}: ${r.screens} screens, ${r.controls} controls measured, ${r.taps} real ${touch ? 'taps' : 'clicks'}, ${errors.length} errors` + (r.columns ? `, columns ${r.columns}` : '') + (r.strip ? `, strip ${r.strip.height}px` : '') + (r.vaultColumns ? `, vault ${r.vaultColumns} col` : ''));
  await ctx.close();
}
console.log(failures ? `${failures} responsive check(s) failed` : 'all responsive checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
