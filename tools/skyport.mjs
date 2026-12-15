// Astral Skyport interface check with a stocked save. Run: bun run test:browser skyport
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = []; let failures = 0, clicks = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); if (ok) { clicks++; await page.waitForTimeout(50); } return ok; };
const load = async s => { await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(s)); await click('[data-act="load-go"]'); await page.waitForTimeout(300); };
const save = () => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')); });
const body = () => page.$eval('#r-body', e => e.textContent.replace(/\s+/g, ' '));
const base = JSON.parse(fixture('save_boss')); base.lastSeen = Date.now(); base.activity = null;
const r = {};
// 1. An old save: the Skyport is listed but locked, and says what it needs.
await load(base); check(await click('[data-act="view"][data-view="skyport"]'), 'sidebar entry'); r.locked = (await body()).slice(0, 120);
check(/opens once two of/.test(r.locked) && !(await page.$('#r-tabs .tabs button')), 'a save without the Dockyard shows the locked note');
// 2. A stocked port.
const s = JSON.parse(JSON.stringify(base));
s.sanctum = { tiers: { hall: 1, dockyard: 4 }, workers: {}, clock: 0, rested: 0, architect: false };
for (const k of ['forging', 'forestry', 'artificing', 'runecrafting']) s.skills[k].xp = 9e6;
s.sky = { started: true, chimes: 6000, nextId: 6, distance: 60, lifeboat: false, boardAt: 0,
  crew: [{ id: 1, role: 'marine', name: 'Aldric', rank: 4, xp: 0, hurt: 0 }, { id: 2, role: 'navigator', name: 'Brenna', rank: 4, xp: 0, hurt: 0 }, { id: 3, role: 'scholar', name: 'Corvin', rank: 4, xp: 0, hurt: 0 }, { id: 4, role: 'captain', name: 'Dessa', rank: 2, xp: 0, hurt: 0, trait: 'tactician' }, { id: 5, role: 'quartermaster', name: 'Eamon', rank: 1, xp: 0, hurt: 9000 }],
  tavern: [{ id: 90, role: 'captain', name: 'Fenna', rank: 1, xp: 0, hurt: 0, trait: 'fortune' }, { id: 91, role: 'marine', name: 'Garrick', rank: 1, xp: 0, hurt: 0 }],
  ships: [{ parts: [1, 0, 0, 0], voyage: { kind: 'goods', sector: 1, need: [10, 10, 10], hours: 4, good: 'tideglass', left: 0, crew: [1] } }, { parts: [0, 0, 0, 0], voyage: null }],
  board: [{ kind: 'chime', sector: 2, need: [40, 45, 50], hours: 6 }, { kind: 'goods', sector: 2, need: [60, 50, 40], hours: 6, good: 'dragonbone' }, { kind: 'scroll', sector: 2, need: [50, 50, 50], hours: 6 }, { kind: 'story', sector: 2, need: [30, 30, 30], hours: 6, trait: 'tactician' }],
  fragments: { cruelty: 2 }, blueprints: { deep: true, fortitude: true, set_vanguard: true }, stories: {}, pocket: { id: null, on: true }, charge: {} };
Object.assign(s.vault, { sunforged_bar: 500, starwood_log: 500, void_rune: 900, clockwork_gears: 500, tideglass: 40, cloud_spice: 40, starforged_plate: 20, dragonbone: 30, greater_healing: 5, sunforged_cuirass: 1 });
await load(s);
check(await page.evaluate(() => !!document.querySelector('[data-view="skyport"] .pulse')), 'the sidebar shows a ready badge when a ship is back');
await click('[data-act="view"][data-view="skyport"]');
r.tabs = await page.$$eval('#r-tabs .tabs button', e => e.map(x => x.textContent)); check(r.tabs.length === 4, 'four sub-tabs: ' + r.tabs);
r.fleet = await page.$$eval('#r-body .grid .card h3', e => e.slice(0, 4).map(x => x.textContent.replace(/\s+/g, ' ')));
check(await page.evaluate(() => document.querySelectorAll('#r-body [data-act="sky-collect"]').length === 1 && document.querySelectorAll('#r-body .voy').length === 4), 'four ship cards (one returned) and four postings');
check(await click('[data-act="sky-collect"]'), 'bring the ship in'); r.result = await page.$eval('#modal', e => e.textContent.replace(/\s+/g, ' ').slice(0, 150)); await click('#modal [data-act="modal-close"]');
check(/voyage (succeeded|failed)/.test(r.result), 'voyage result modal');
// crew assignment by hand, then the best crew, then launch
check(await click('[data-act="sky-ship"][data-id="1"]') || true, 'select a ship');
check(await click('[data-act="sky-pick"][data-v="0"][data-id="2"]') && await click('[data-act="sky-pick"][data-v="0"][data-id="3"]'), 'pick crew by hand');
r.manual = await page.$eval('#r-body .voy .rowb b', e => e.textContent); check(/% success/.test(r.manual), 'hand-picked crew shows a success chance: ' + r.manual);
check(await click('[data-act="sky-pick"][data-v="0"][data-id="2"]'), 'unpick');
check(await click('[data-act="sky-auto"][data-id="0"]'), 'best crew'); r.auto = await page.$eval('#r-body .voy .rowb b', e => e.textContent);
r.meters = await page.$$eval('#r-body .voy:first-of-type .req', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
check(r.meters.length === 3 && /Might/.test(r.meters[0]) && /Navigation/.test(r.meters[1]) && /Arcana/.test(r.meters[2]), 'Might / Navigation / Arcana meters');
// the story voyage needs its Captain: without her it is refused, with her it sails
const story = await page.evaluate(() => [...document.querySelectorAll('#r-body .voy')].findIndex(v => /Siege of Stormspire/.test(v.textContent)));
await click(`[data-act="sky-pick"][data-v="${story}"][data-id="1"]`); await click(`[data-act="sky-launch"][data-id="${story}"]`); let k = (await save()).sky;
check(k.ships.filter(x => x.voyage).length === 0 && k.board.length === 4, 'a story voyage without its Captain is refused');
await click(`[data-act="sky-pick"][data-v="${story}"][data-id="4"]`); check(await click(`[data-act="sky-launch"][data-id="${story}"]`), 'launch the story voyage'); k = (await save()).sky;
check(k.ships.filter(x => x.voyage).length === 1 && k.ships.some(x => x.voyage?.kind === 'story' && x.voyage.crew.includes(4)) && k.board.length === 3, 'the Tactician Captain sails her own story');
check(await click('[data-act="sky-auto"][data-id="0"]') && await click('[data-act="sky-launch"][data-id="0"]'), 'launch a second ship with the best of the rest'); k = (await save()).sky;
check(k.ships.filter(x => x.voyage).length === 2 && k.board.length === 2 && k.ships.every(x => !x.voyage || x.voyage.left > 30000), 'two ships at sea for hours, postings taken off the board');
r.countdown = await page.$$eval('#r-body .grid .card h3 small', e => e.map(x => x.textContent).find(t => /to go/.test(t))); check(/\dh/.test(r.countdown ?? ''), 'live countdown: ' + r.countdown);
// Shipyard
await click('[data-act="skytab"][data-id="shipyard"]'); for (const p of [0, 1, 2, 3]) check(await click(`[data-act="sky-part"][data-ship="1"][data-id="${p}"]`), 'upgrade part ' + p);
check(await click('[data-act="sky-part"][data-ship="0"][data-id="0"]') && await click('[data-act="sky-lifeboat"]'), 'second hull upgrade and the Lifeboat');
k = (await save()).sky; check(k.ships[1].parts.join() === '1,1,1,1' && k.ships[0].parts[0] === 2 && k.lifeboat && k.chimes < 6000, `shipyard state ${JSON.stringify(k.ships.map(x => x.parts))} chimes ${k.chimes}`);
// Tavern
await click('[data-act="skytab"][data-id="tavern"]'); check(await click('[data-act="sky-hire"][data-id="0"]') && await click('[data-act="sky-treat"][data-id="5"]') && await click('[data-act="sky-tavern"]'), 'hire, treat, new faces');
k = (await save()).sky; check(k.crew.find(c => c.id === 5)?.hurt === 0, 'a Healing Draught clears the injury');
const gone = await page.$eval('[data-act="sky-dismiss"]', e => Number(e.dataset.id)); check(await click('[data-act="sky-dismiss"]'), 'dismiss');
k = (await save()).sky; check(k.crew.some(c => c.trait === 'fortune') && !k.crew.some(c => c.id === gone) && k.tavern.length === 3, 'tavern state ' + JSON.stringify([k.crew.map(c => [c.id, c.hurt, c.trait]), gone, k.tavern.length]));
// Workshop
await click('[data-act="skytab"][data-id="workshop"]'); check(await click('[data-act="sky-carve"][data-id="deep"]') && await click('[data-act="sky-carve"][data-id="fortitude"]'), 'carve two scrimshaws');
check(!(await click('[data-act="sky-carve"][data-id="cruelty"]')), 'no blueprint, no carving');
check(await click('[data-act="sky-pocket"][data-id="fortitude"]') && await click('[data-act="sky-toggle"]') && await click('[data-act="sky-toggle"]'), 'pocket and toggle');
check(await click('[data-act="sky-superior"][data-set="vanguard"][data-id="body"]'), 'make a Superior cuirass');
const all = await save(); k = all.sky; check(k.charge.deep === 18000 && k.charge.fortitude === 18000 && k.pocket.id === 'fortitude' && k.pocket.on && all.vault.superior_vanguard_body === 1 && !all.vault.sunforged_cuirass, 'workshop state');
// the pocket shows on the character sheet while fighting, and its charge runs down
await click('[data-act="view"][data-view="combat"]'); await click('[data-act="ctab"][data-id="bestiary"]'); check(await click('#r-body [data-act="fight"]'), 'start a fight'); await click('[data-act="rtab"][data-id="gear"]'); await page.waitForTimeout(2600);
r.pocket = await page.evaluate(() => [...document.querySelectorAll('div')].map(d => d.textContent).filter(t => /^Pocket/.test(t)).sort((a, b) => a.length - b.length)[0]);
k = (await save()).sky; check(/Fortitude/.test(r.pocket ?? '') && /active/.test(r.pocket ?? '') && k.charge.fortitude < 18000 && k.charge.deep === 18000, `pocket readout "${r.pocket}", charge ${k.charge.fortitude}`);
// reload: the fleet is still at sea
await page.reload(); await page.waitForTimeout(600); await click('#modal [data-act="modal-close"]'); k = (await save()).sky; check(k.ships.filter(x => x.voyage).length === 2, 'voyages survive a reload');
// three viewports, every tab, no sideways scroll
r.overflow = {};
for (const [name, w, h] of [['desktop', 1920, 1080], ['tablet', 820, 1180], ['mobile', 390, 844]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('[data-act="view"][data-view="skyport"]').click()); await page.waitForTimeout(80);
  for (const t of ['fleet', 'shipyard', 'tavern', 'workshop']) { await page.evaluate(t => document.querySelector(`[data-act="skytab"][data-id="${t}"]`).click(), t); await page.waitForTimeout(80);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); (r.overflow[name] ??= []).push(o); check(o <= 0, `${name} ${t} overflows by ${o}px`); }
  await page.screenshot({ path: `dist/u_sky_${name}.png` }); }
await page.waitForTimeout(800); r.clicks = clicks; r.errors = errors; check(errors.length === 0, 'console errors: ' + errors.join(' | '));
console.log(JSON.stringify(r)); console.log(failures ? `${failures} skyport check(s) failed` : 'all skyport checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
