// Treasure Trails interface check with a stocked save. Run: bun run test:browser trails
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = []; let failures = 0, clicks = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); if (ok) { clicks++; await page.waitForTimeout(50); } return ok; };
const s = JSON.parse(fixture('save_boss')); s.lastSeen = Date.now(); s.activity = null;
s.sanctum = { tiers: { hall: 1, observatory: 1 }, workers: {}, clock: 0, rested: 0, architect: false };
s.trails = { active: { tier: 'elite', i: 0, rerolled: false, steps: [{ kind: 'gear', id: 'bronze_shield', need: 1, have: 0 }, { kind: 'puzzle', id: 'lock', need: 3, have: 0, seq: [1, 3, 0] }, { kind: 'kill', id: 'storm_giant', need: 20, have: 3 }, { kind: 'skill', id: 'chop_ash', need: 50, have: 0 }] },
  done: { easy: 3 }, points: 400, perks: {}, outfit: 0, dye: {}, starter: true };
Object.assign(s.vault, { bronze_shield: 1, clue_easy: 3, clue_medium: 2, clue_hard: 2, clue_elite: 2, casket_easy: 1, casket_medium: 1, casket_hard: 1, casket_elite: 1, casket_master: 1, puzzle_skip_ticket: 1 });
await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(s)); await click('[data-act="load-go"]'); await page.waitForTimeout(300);
const r = {}; const trails = () => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')); });
check(await page.evaluate(() => !!document.querySelector('.chip.clue')), 'the top bar should show the active clue');
check(await click('.chip.clue') && await page.evaluate(() => /Active trail/.test(document.querySelector('#r-body').textContent)), 'the clue pill opens the Trails tab');
r.step1 = await page.$eval('#r-body .task', e => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 110));
check(await click('[data-act="clue-verify"]'), 'verify gear');
await click('[data-act="clue-rune"][data-id="1"]'); await click('[data-act="clue-rune"][data-id="2"]');                       // a wrong rune resets the lock
for (const i of [1, 3, 0]) await click(`[data-act="clue-rune"][data-id="${i}"]`);
let t = (await trails()).trails; check(t.active.i === 2 && t.active.steps[2].kind === 'kill', `gear check and lock should leave the kill step active (at step ${t.active.i})`);
check(await click('[data-act="clue-jump"]') && await page.evaluate(() => document.querySelectorAll('#r-body .mon.best').length === 1 && /Storm Giant/.test(document.querySelector('#r-body .mon.best').textContent)), 'jump to the kill target');
r.jump = 'Bestiary filtered to Storm Giant';
await click('.chip.clue');
for (const id of ['satchel', 'converter', 'outfit', 'outfit', 'outfit', 'outfit', 'outfit', 'ticket']) check(await click(`[data-act="trail-buy"][data-id="${id}"]`), 'buy ' + id);
check(await click('[data-act="clue-reroll"]'), 're-roll a step'); check(await click('[data-act="clue-down"][data-id="elite"]'), 'convert an Elite clue down'); check(await click('[data-act="clue-master"]'), 'combine a Master clue');
r.reveals = [];
for (const tier of ['easy', 'medium', 'hard', 'elite', 'master']) { check(await click(`[data-act="casket-open"][data-id="${tier}"]`), 'open ' + tier + ' casket'); r.reveals.push(await page.$$eval('#modal .lg', e => e.length)); await click('#modal [data-act="modal-close"]'); }
await click('[data-act="clue-jump"]'); await page.waitForTimeout(100); await click('.chip.clue');
t = (await trails()).trails; r.after = { points: t.points, outfit: t.outfit, perks: Object.keys(t.perks), rerolled: t.active?.rerolled, master: (await trails()).vault.clue_master ?? 0, hard: (await trails()).vault.clue_hard };
check(t.outfit === 5 && t.perks.satchel && t.perks.converter && r.after.master === 1 && r.after.hard === 2 && r.reveals.every(n => n >= 3) && t.points === 400 - 40 - 25 - 150 - 10 + 2 + 4 + 7 + 11 + 16, `state after the clicks: ${JSON.stringify(r.after)} reveals ${r.reveals}`);
await click('#r-tabs [data-act="cxtab"][data-id="trails"]'); r.log = await page.$$eval('#r-body .lg', e => e.length + ' entries, ' + e.filter(x => x.classList.contains('got')).length + ' logged');
await click('#r-tabs [data-act="cxtab"][data-id="completionist"]'); r.capeRows = await page.$$eval('#r-body .req', e => e.length);
await page.waitForTimeout(1200); r.clicks = clicks; r.errors = errors; check(errors.length === 0, 'console errors: ' + errors.join(' | '));
console.log(JSON.stringify(r)); console.log(failures ? `${failures} trails check(s) failed` : 'all trails checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
