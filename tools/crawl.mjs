// Clicks through every view, tab and common action with a mid-game save and reports any runtime error.
// VIEWPORT=desktop|tablet|mobile picks the screen size (default 1440×1000); `bun run test:browser crawl@mobile` sets it.
// On a tablet or phone a control that is not on screen is reached the way a player would reach it: by opening its
// drawer or switching panels from the bottom bar first.
import { fixture, launch, URL_UNDER_TEST, VIEWPORTS } from './lib/browser.mjs';
const browser = await launch();
const errors = []; let clicks = 0;
const [vw, vh] = VIEWPORTS[process.env.VIEWPORT] ?? [1440, 1000];
const page = await (await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: vw < 1024, isMobile: vw < 1024 })).newPage();
let reveals = 0;
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
const raw = JSON.parse(fixture('save_boss')); raw.lastSeen = Date.now(); raw.activity = null;
await page.addInitScript(([k, v]) => { if (!localStorage.getItem('crawl_seeded')) { localStorage.setItem(k, v); localStorage.setItem('crawl_seeded', '1'); } /* a localStorage flag: sessionStorage is occasionally empty after reloading a file:// page */ }, ['runestone_save_v1', JSON.stringify(raw)]);
await page.goto(URL_UNDER_TEST);
await page.waitForTimeout(400);
const click = async sel => {
  const attempt = () => page.evaluate(q => {
    const el = document.querySelector(q);
    if (!el || el.disabled) return 'no';
    const open = document.body.dataset.drawer, scrim = document.querySelector('#scrim'), drawers = scrim && getComputedStyle(scrim).display !== 'none';
    const panel = el.closest('#right') ? 'right' : el.closest('.side-hub') ? 'hub' : el.closest('#side') ? 'side' : el.closest('#stage') ? 'stage' : null;
    if (el.checkVisibility({ checkVisibilityCSS: true }) && !(drawers && panel && panel !== (open === 'side' ? (panel === 'hub' ? 'hub' : 'side') : open))) { el.click(); return 'ok'; }
    if (!panel) return 'no';
    const nav = document.querySelector(`#r-mob [data-id="${panel}"]`), tab = document.querySelector(`#top .nav-t[data-id="${panel === 'hub' ? 'side' : panel}"]`);
    if (nav && nav.checkVisibility()) nav.click();                                   // phone: bottom bar
    else if (drawers) scrim.click();                                                  // tablet: a drawer is in the way
    else if (tab && tab.checkVisibility()) tab.click();                               // tablet: open the drawer
    else return 'no';
    return 'revealed';
  }, sel);
  let state = await attempt();
  for (let i = 0; i < 2 && state === 'revealed'; i++) { reveals++; await page.waitForTimeout(260); state = await attempt(); }
  if (state === 'ok') { clicks++; await page.waitForTimeout(30); }
  return state === 'ok';
};
const count = sel => page.$$eval(sel, els => els.length);
// every sidebar skill, every group tab, start the first available action in each
const nSkills = await count('#r-side button.sk');
for (let i = 0; i < nSkills; i++) {
  await page.evaluate(n => document.querySelectorAll('#r-side button.sk')[n].click(), i); clicks++; await page.waitForTimeout(40);
  const nTabs = await count('#r-tabs button');
  for (let t = 0; t < nTabs; t++) {
    await page.evaluate(n => document.querySelectorAll('#r-tabs button')[n].click(), t); clicks++; await page.waitForTimeout(40);
    for (const act of ['plant', 'compost', 'harvest', 'harvest-all', 'start', 'slot', 'unslot', 'bar', 'barauto', 'bounty-get', 'bounty-auto', 'bounty-drop', 'reward', 'buy', 'sell', 'potion', 'summon', 'famauto', 'dismiss', 'grubs', 'unbait', 'augment', 'gizmo', 'siphon', 'autosiphon', 'machine-mode', 'machine-item', 'insp', 'insp-close']) await click(`#r-body [data-act="${act}"]:not([disabled])`);
    await click('#r-live [data-act="surge"]'); await click('#r-live [data-act="breath"]');
  }
}
// One way to train: a running task shows in the top bar only, its card lights up, Felling Focus is still seizable.
const modes = {};
await click('.sk[data-view="skill:forestry"]'); await click('#r-tabs button'); await click('#r-body [data-act="start"]:not([disabled])'); await page.waitForTimeout(800);
modes.eta = await page.evaluate(() => document.querySelector('#r-head .eta')?.textContent.replace(/\s+/g, ' ').trim() ?? 'level 120: no estimate shown');
modes.running = await page.evaluate(() => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const on = [...document.querySelectorAll('#r-body .act.on')];
  return { stops: [...document.querySelectorAll('[data-act="stop"]')].filter(vis).length, headerStop: !!document.querySelector('#r-banner [data-act="stop"]'), headerBar: !!document.querySelector('#r-banner [data-prog="action"]'),
    bars: [...document.querySelectorAll('[data-prog="action"]')].filter(vis).length, activeCards: on.length, stats: on[0] ? [...on[0].querySelectorAll('.rt')].map(e => e.dataset.k) : [],
    liveCard: document.querySelectorAll('#r-live .live, #r-live .live-t, .modes, .mode, [data-act="mode"], [data-act="focus-surge"]').length,
    words: /Training Mode|High-Focus|Overdrive|In the Zone|completed this run/i.test(document.body.innerText) };
});
let surges = 0;
for (let i = 0; i < 2; i++) { try { await page.waitForSelector('#r-live [data-act="surge"]', { timeout: 600000 }); if (await click('#r-live [data-act="surge"]')) surges++; await page.waitForSelector('#r-live [data-act="surge"]', { state: 'detached', timeout: 30000 }); } catch { break; } }
modes.fellingFocusSeized = surges;
{ const r = modes.running; if (!(r.stops === 1 && r.headerStop && r.headerBar && r.bars === 1 && r.activeCards === 1 && r.stats.join() === 'xp,items,gc,time' && r.liveCard === 0 && !r.words && surges > 0)) errors.push('running task UI: ' + JSON.stringify(modes)); }
// Bestiary: every realm, style and intel filter, search, then Fight Now; Codex: every Collection Log tab and the Completionist view.
const codex = {};
await click('.sk[data-skill="vanguard"]'); await click('[data-act="ctab"][data-id="bestiary"]'); await page.waitForTimeout(100);
const cards = () => count('#r-body .mon.best');
const setSel = async (id, v) => { await page.selectOption('#' + id, v); clicks++; await page.waitForTimeout(40); return cards(); };
codex.all = await cards();
codex.byRealm = {}; for (const v of await page.$$eval('#bf-realm option', o => o.map(x => x.value).filter(x => x !== 'all'))) codex.byRealm[v] = await setSel('bf-realm', v);
await setSel('bf-realm', 'all');
codex.byStyle = {}; for (const v of ['melee', 'ranged', 'magic']) codex.byStyle[v] = await setSel('bf-style', v);
await setSel('bf-style', 'all');
codex.byIntel = {}; for (const v of ['0', '1', '2', '3', 'boss']) codex.byIntel[v] = await setSel('bf-intel', v);
await setSel('bf-intel', 'all');
await page.fill('#bf-q', 'dragon'); await page.waitForTimeout(80); codex.searchDragon = await cards();
await page.fill('#bf-q', 'zzzz'); await page.waitForTimeout(80); codex.searchNone = await cards();
await page.fill('#bf-q', ''); await page.waitForTimeout(80); codex.afterClear = await cards();
await page.evaluate(() => document.activeElement?.blur());
codex.sampleCards = await page.$$eval('#r-body .mon.best', els => [els[0], els.find(e => e.dataset.mon === 'old_mossjaw'), els.find(e => e.dataset.mon === 'aurelion')].map(e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 230)));
await click('#r-body .mon.best [data-act="fight"]'); await page.waitForTimeout(600); codex.fightNow = await page.$eval('#r-banner', e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40));
await click('.sk[data-view="codex"]'); await page.waitForTimeout(80);
codex.head = await page.$eval('#r-head .hd-lv', e => e.textContent.replace(/\s+/g, ' ').trim());
codex.tabs = {};
for (const id of await page.$$eval('#r-tabs [data-act="cxtab"]', b => b.map(x => x.dataset.id))) { await click(`#r-tabs [data-act="cxtab"][data-id="${id}"]`); codex.tabs[id] = id === 'completionist' ? (await count('#r-body .req')) + ' requirements' : (await count('#r-body .lg.got')) + '/' + (await count('#r-body .lg')); }
await click('#r-body [data-act="view"]'); codex.backToBestiary = await cards();
// Ranch: every plot, pen, totem and shop control that is enabled.
await click('.sk[data-view="sanctum"]'); await click('#r-tabs [data-act="sxtab"][data-id="ranch"]'); await page.waitForTimeout(80);
codex.ranchEmpty = await page.$eval('#r-body', e => e.textContent.replace(/\s+/g, ' ').slice(0, 60));
// (plots, pens, totems and the bean shop are driven with a stocked save in tools/ranch.mjs)
await click('#r-tabs [data-act="sxtab"][data-id="workshops"]');
// fight each creature briefly, then a boss
await click('.sk[data-skill="vanguard"]'); await click('[data-act="ctab"][data-id="bestiary"]');
const mons = await page.$$eval('#r-body [data-act="fight"]', els => els.map(e => e.dataset.id));
for (const id of mons) { await click('[data-act="ctab"][data-id="bestiary"]'); await click(`[data-act="fight"][data-id="${id}"]`); await page.waitForTimeout(220); }
await click('[data-act="ctab"][data-id="bosses"]'); await click('[data-act="fight"][data-id="vespera"]'); await page.waitForTimeout(3000);
// vault: every tab, select every item, try its actions
for (const tab of ['all', 'materials', 'gear', 'supplies', 'relics']) {
  await click(`[data-act="vtab"][data-id="${tab}"]`);
  const ids = await page.$$eval('#r-right [data-act="sel"]', els => els.map(e => e.dataset.id));
  for (const id of ids) { if (!await click(`#r-right [data-act="sel"][data-id="${id}"]`)) continue; for (const act of ['equip', 'use', 'open', 'summon', 'potion']) await click(`#r-detail [data-act="${act}"]`); await click('#r-detail [data-act="sell"][data-qty="1"]'); }
}
await page.fill('#search', 'bar'); await page.waitForTimeout(80); await page.fill('#search', 'zzz'); await page.waitForTimeout(80); await page.fill('#search', '');
await click('[data-act="rtab"][data-id="gear"]');
for (const slot of ['head', 'body', 'legs', 'weapon', 'offhand', 'ring', 'amulet', 'ammo']) await click(`[data-act="unequip"][data-slot="${slot}"]`);
await page.waitForTimeout(3000); // fight on unarmed and unarmoured
await click('[data-act="rtab"][data-id="save"]'); await click('[data-act="save-now"]');
await click('[data-act="import"]'); await page.fill('#import-text', 'not json'); await click('[data-act="import-go"]');
const errText = await page.$eval('#import-err', e => e.textContent);
await page.fill('#import-text', fixture('save_away')); await click('[data-act="import-go"]'); await page.waitForTimeout(200);
const afterImport = await page.$eval('#r-top', e => e.textContent.replace(/\s+/g, ' '));
await click('[data-act="reset"]'); await click('[data-act="reset-go"]'); await page.waitForTimeout(200);
const afterReset = await page.$eval('#r-top', e => e.textContent.replace(/\s+/g, ' '));
// reload: the reset game must persist and load
await page.reload(); await page.waitForTimeout(400);
const afterReload = await page.$eval('#r-top', e => e.textContent.replace(/\s+/g, ' '));
await click('.sk[data-view="skill:forestry"]'); await click('#r-body [data-act="start"]:not([disabled])'); await page.waitForTimeout(1500);
modes.newGameEta = await page.$eval('#r-head .eta', e => e.textContent.replace(/\s+/g, ' ').trim());
await click('.sk[data-skill="vanguard"]'); await click('[data-act="ctab"][data-id="bestiary"]'); await click('#r-body [data-act="fight"]'); await page.waitForTimeout(65000);
modes.newGameCombatPace = await page.$$eval('.pace .barrow', els => els.slice(0, 4).map(e => e.textContent.replace(/\s+/g, ' ').trim()));
console.log(JSON.stringify({ viewport: `${vw}×${vh}`, reveals, clicks, codex, modes, skills: nSkills, creatures: mons.length, errText, afterImport, afterReset, afterReload, errors }, null, 1));
await browser.close();
process.exit(errors.length ? 1 : 0);
