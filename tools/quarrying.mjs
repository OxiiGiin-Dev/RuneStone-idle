// Quarrying interface check: the action cards show the engine's numbers, the Stonewright's Hall sells its twelve upgrades, the banner follows the rock's
// damage, and the stamina meter offers Catch Breath only while Winded. Run: bun run test:browser quarrying
import { execFileSync } from 'node:child_process';
import { launch, URL_UNDER_TEST, ROOT } from './lib/browser.mjs';
const saves = JSON.parse(execFileSync('bun', ['tools/lib/quarryingSave.ts'], { cwd: ROOT, encoding: 'utf8' }));
const browser = await launch(), errors = []; let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
for (const [name, w, h] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); await page.waitForTimeout(150); return ok; };
  const load = async key => {
    await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', saves[key].save); await click('[data-act="load-go"]'); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#modal [data-act="close"]')?.click()); await page.waitForTimeout(100);
    if (name === 'mobile') { await click('#r-mob [data-mob="side"]'); await page.waitForTimeout(150); }
    await click('#r-side [data-view="skill:quarrying"]'); await page.waitForTimeout(300);
  };
  const tab = async re => { const ok = await page.evaluate(src => { const b = [...document.querySelectorAll('#r-tabs .tabs button')].find(x => new RegExp(src).test(x.textContent)); b?.click(); return !!b; }, re); await page.waitForTimeout(250); return ok; };
  const text = sel => page.evaluate(sel => (document.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' '), sel);
  await load('fresh');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#r-tabs .tabs button')].map(b => b.textContent.trim()));
  check(tabs.includes("Stonewright's Hall") && tabs.includes('Deposits') && !tabs.includes('Milestones'), `${name}: tabs are the seams, the deposits and the Stonewright's Hall (${tabs.join(' | ')})`);
  const card = await page.evaluate(() => [...document.querySelectorAll('#r-body .act')].map(e => e.textContent.replace(/\s+/g, ' ')).find(t => /Runic Ore/.test(t)) ?? '');
  check(card.includes(`${saves.fresh.swings} swings an ore`) && card.includes(`Durability ${saves.fresh.dur}`) && /hardness 100/.test(card), `${name}: the Runic Ore card shows the engine's ${saves.fresh.swings} swings an ore and the rock's durability and hardness (${card.slice(0, 220)})`);
  const meters = await text('#r-live');
  check(/Runesteel Pickaxe/.test(meters) && /penetration 100/.test(meters) && /Stamina 100 \/ 100/.test(meters), `${name}: the pickaxe and stamina meters (${meters.slice(0, 160)})`);
  check(await page.evaluate(() => document.querySelector('[data-act="breath"]')?.disabled === true), `${name}: Catch Breath is disabled while fresh`);
  check(await tab('Deposits'), `${name}: the Deposits tab opens`);
  const dep = await text('#r-body');
  check(/Geode Bed/.test(dep) && /Crystal Geode Bed/.test(dep) && /Coal Shaft/.test(dep) && /no stamina, no surges/.test(dep), `${name}: Geode Beds and Coal Shafts are listed`);
  check(await tab("Stonewright"), `${name}: the Hall opens`);
  const hall = await page.evaluate(() => ({ cards: document.querySelectorAll('#r-body [data-upgrade]').length, text: document.querySelector('#r-body').textContent.replace(/\s+/g, ' ') }));
  check(hall.cards === 12 && /0 of 46 ranks/.test(hall.text) && /Stonebreaker/.test(hall.text) && /Gem Seeker/.test(hall.text), `${name}: the Hall has 12 cards and 46 ranks`);
  check(await click('[data-act="upgrade"][data-id="stonebreaker"]'), `${name}: buying Stonebreaker`);
  check(/Now: \+0\.5% mining damage/.test(await text('#r-body')) && (await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).shop.stonebreaker; })) === 1, `${name}: the rank shows and is saved`);
  // a Winded save: the banner shows the rock half broken; Catch Breath works once, then shows its cooldown
  await load('winded');
  const live = await page.evaluate(() => ({ t: document.querySelector('#r-live')?.textContent.replace(/\s+/g, ' ') ?? '', w: parseFloat(document.querySelector('[data-prog]')?.style.width ?? '0') }));
  check(/Winded: half damage/.test(live.t) && live.w > 40 && live.w <= 60, `${name}: Winded is shown and the banner follows the rock's damage (${live.w}%)`);
  check(await click('[data-act="breath"]'), `${name}: Catch Breath can be pressed while Winded`);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ t: document.querySelector('#r-live')?.textContent.replace(/\s+/g, ' ') ?? '', d: document.querySelector('[data-act="breath"]')?.disabled }));
  check(!/Winded: half damage/.test(after.t) && after.d === true && /Catch Breath · \d/.test(after.t), `${name}: stamina refilled and the button shows its cooldown (${after.t.slice(0, 200)})`);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)), `${name}: no sideways scrolling`);
  await page.close();
}
check(!errors.length, 'no console errors: ' + errors.join(' | '));
await browser.close();
console.log(failures ? failures + ' quarrying UI check(s) failed' : 'all quarrying UI checks passed');
process.exit(failures ? 1 : 0);
