// Ranch interface check with a stocked save: every plot, pen, totem and bean-shop control. Run: bun run test:browser ranch
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = []; let failures = 0, clicks = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); if (ok) { clicks++; await page.waitForTimeout(40); } return ok; };
const s = JSON.parse(fixture('save_boss')); s.lastSeen = Date.now(); s.activity = null;
s.sanctum = { tiers: { hall: 5, terraces: 5, menagerie: 5 }, workers: {}, clock: 0, rested: 0, architect: false };
s.ranch = { plots: [{ seed: 'bitterleaf_seed', t: 4500, compost: 0 }, { seed: 'silvermint_seed', t: 10, compost: 0 }, null, null, null, null],
  pens: [{ animals: [{ sp: 'beetle', stage: 3, t: 0, traits: ['sturdy'] }, { sp: 'beetle', stage: 3, t: 0, traits: ['chromatic'] }, { sp: 'beetle', stage: 1, t: 0, traits: [] }], trough: 50, out: 4.2, born: 1 }, { animals: [], trough: 0, out: 0, born: 0 }, { animals: [], trough: 0, out: 0, born: 0 }],
  totems: [null, null], beans: 200, perks: {}, starter: true };
Object.assign(s.vault, { ash_compost: 3, supercompost: 3, bitterleaf: 500, unchecked_beetle: 2, unchecked_drake: 1, amberroot_seed: 3, sundrop_potion: 1, minnow: 300 });
await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(s)); await click('[data-act="load-go"]'); await page.waitForTimeout(300);
const state = () => page.evaluate(() => { document.querySelector('[data-act="save-now"]'); window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')); });
check(await page.evaluate(() => !!document.querySelector('.sk .pulse.ranch')), 'the sidebar should flag a ripe crop and waiting produce');
// Crops live in the Farming skill now; the Ranch keeps the pens.
const farm = async () => { await click('.sk[data-view="skill:farming"]'); await click('#r-tabs [data-act="group"][data-id="Crop Plots"]'); await page.waitForTimeout(100); };
await farm(); const r = { plots: await page.$$eval('#r-body .plot', e => e.length) };
check(await click('#r-body [data-act="compost"][data-id="2"]'), 'supercompost'); check(await click('#r-body [data-act="plant"]'), 'plant');
check(await click('#r-body [data-act="harvest-all"]'), 'harvest all'); check(await click('#r-body [data-act="sundrop"]'), 'sundrop'); check(await click('#r-body [data-act="harvest-all"]'), 'harvest after Sundrop');
await click('.sk[data-view="sanctum"]'); await click('#r-tabs [data-act="sxtab"][data-id="ranch"]'); await page.waitForTimeout(100);
Object.assign(r, { ranchPlots: await page.$$eval('#r-body .plot', e => e.length), pens: await page.$$eval('#r-body .pen', e => e.length), sample: await page.$eval('#r-body .pen', e => e.textContent.replace(/\s+/g, ' ').slice(0, 230)) });
check(r.plots === 6 && r.ranchPlots === 0 && r.pens === 3, `expected 6 plots in Farming, none on the Ranch and 3 pens, saw ${r.plots}, ${r.ranchPlots} and ${r.pens}`);
check(await click('#r-body [data-act="ranch-fill"]'), 'fill'); check(await click('#r-body [data-act="ranch-collect"]'), 'collect');
check(await click('#r-body [data-act="house"][data-id="drake"]'), 'house a drake in the Large Pen'); check(await click('#r-body [data-act="totem"][data-id="0"]'), 'raise a totem');
check(await click('#r-body [data-act="ranch-sell"]'), 'trade a creature');
for (const id of await page.$$eval('#r-body [data-act="ranch-buy"]', b => b.map(x => x.dataset.id))) check(await click(`#r-body [data-act="ranch-buy"][data-id="${id}"]`), 'buy ' + id);
await farm(); for (let i = 0; i < 6; i++) await click('#r-body [data-act="plant"]');
const z = (await state()).ranch;
r.after = { planted: z.plots.filter(Boolean).length, totems: z.totems, beans: z.beans, perks: Object.keys(z.perks), pen0: z.pens[0].animals.length, pen2: z.pens[2].animals.length, trough: Math.floor(z.pens[0].trough), out: z.pens[0].out };
check(z.totems[0] === 'beetle' && z.pens[2].animals.length === 1 && Object.keys(z.perks).length === 3 && z.pens[0].trough > 200 && z.pens[0].out < 1 && z.pens[0].animals.length === 1 && z.beans === 200 + 30 - 138, `ranch state after the clicks: ${JSON.stringify(r.after)}`);
await click('.sk[data-skill="vanguard"]'); await click('[data-act="rtab"][data-id="gear"]');
r.totemInSheet = await page.evaluate(() => /Ranch totems/.test(document.querySelector('#r-right').textContent));
check(r.totemInSheet, 'the character sheet should list Ranch totems');
await click('.sk[data-view="codex"]'); await click('#r-tabs [data-act="cxtab"][data-id="ranch"]'); r.codexRanch = await page.$$eval('#r-body .lg', e => e.length + ' entries, ' + e.filter(x => x.classList.contains('got')).length + ' logged');
await page.waitForTimeout(1500); r.clicks = clicks; r.errors = errors; check(errors.length === 0, 'console errors: ' + errors.join(' | '));
console.log(JSON.stringify(r)); console.log(failures ? `${failures} ranch check(s) failed` : 'all ranch checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
