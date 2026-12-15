// Game Menu, profile, settings, Sanctum and saves at desktop, tablet and phone sizes. Run: node tools/menu.mjs
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch();
const out = {}; let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
for (const [name, width, height] of [['desktop', 1920, 1080], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height } }), page = await ctx.newPage(), errors = [], r = (out[name] = {});
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  const raw = JSON.parse(fixture('save_boss')); raw.lastSeen = Date.now(); raw.activity = null;
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem('menu_seeded')) { localStorage.setItem(k, v); localStorage.setItem('menu_seeded', '1'); } }, ['runestone_save_v1', JSON.stringify(raw)]);
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(400);
  const click = q => page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const modalOpen = () => page.evaluate(() => !document.querySelector('#modal').hidden);
  const fits = () => page.evaluate(() => { const s = document.querySelector('#modal .sheet'); if (!s) return true; const b = s.getBoundingClientRect(); return b.left >= -1 && b.right <= window.innerWidth + 1 && b.top >= -1 && b.bottom <= window.innerHeight + 1; });
  await click('[data-act="modal-close"]');
  // menu opens from the top bar and from Esc, and closes cleanly
  check(await click('#menu-btn') && await modalOpen() && await fits(), `${name}: menu button`);
  await page.keyboard.press('Escape'); check(!(await modalOpen()), `${name}: Esc closes`);
  await page.keyboard.press('Escape'); check(await modalOpen(), `${name}: Esc opens`);
  r.overflowWithMenu = await overflow();
  for (const tab of ['character', 'settings', 'save', 'guide']) { check(await click(`#modal [data-act="menu"][data-id="${tab}"]`) && await fits(), `${name}: ${tab} tab fits`); check((await overflow()) <= 0, `${name}: ${tab} overflows`); }
  // name and title
  await click('#modal [data-act="menu"][data-id="character"]'); await page.fill('#name-inp', '  Aria   Stormveil  '); await click('[data-act="name-save"]');
  r.titles = await page.$$eval('#modal [data-act="title"]', b => b.map(x => x.dataset.id).filter(Boolean));
  await click(`#modal [data-act="title"][data-id="${r.titles[r.titles.length - 1]}"]`);
  r.hud = await page.$eval('.chip.who', e => e.textContent.trim());
  await page.fill('#name-inp', 'x'); await click('[data-act="name-save"]'); check((await page.$eval('.chip.who', e => e.textContent.trim())) === r.hud, `${name}: a one-letter name must be refused`);
  // every settings toggle, twice, then leave compact + brief + muted on
  await click('#modal [data-act="menu"][data-id="settings"]');
  const ids = await page.$$eval('#modal [data-act="set"]', b => b.map(x => x.dataset.id));
  for (const id of [...ids, ...ids]) await click(`#modal [data-act="set"][data-id="${id}"]`);
  for (const id of ['density', 'rolls', 'mute']) await click(`#modal [data-act="set"][data-id="${id}"]`);
  await page.$eval('#modal [data-inp="set-sfx"]', e => { e.value = '35'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  r.settings = ids.length; r.density = await page.evaluate(() => document.body.dataset.density);
  // Base64 out, JSON export text, save now
  await click('#modal [data-act="menu"][data-id="save"]'); await click('[data-act="save-now"]'); await click('#modal [data-act="menu"][data-id="save"]');
  const b64 = await page.$eval('#b64-out', e => e.value); r.base64Chars = b64.length;
  const json = await page.evaluate(() => localStorage.getItem('runestone_save_v1'));
  await page.keyboard.press('Escape');
  // play: skilling ticks, Sanctum view, a fight
  await click('.sk[data-view="skill:forestry"]'); await click('#r-body [data-act="start"]:not([disabled])'); await page.waitForTimeout(2500);
  await click('.sk[data-view="sanctum"]'); await page.waitForTimeout(150);
  r.sanctum = { cards: await page.$$eval('#r-body .bp', c => c.length), badge: await page.$eval('.sk[data-view="sanctum"] .lv', e => e.textContent), payoffs: await page.$$eval('#r-body .jump', c => c.length), sample: await page.$eval('#r-body .bp', e => e.textContent.replace(/\s+/g, ' ').slice(0, 260)) };
  for (const b of await page.$$eval('#r-body [data-act="sanctum-up"]', x => x.map(y => y.dataset.id))) await click(`#r-body [data-act="sanctum-up"][data-id="${b}"]`);
  for (const w of await page.$$eval('#r-body [data-act="worker"]', x => x.map(y => y.dataset.id))) await click(`#r-body [data-act="worker"][data-id="${w}"]`);
  check((await overflow()) <= 0, `${name}: Sanctum view overflows by ${await overflow()}`);
  await click('.sk[data-skill="vanguard"]'); await click('[data-act="ctab"][data-id="bestiary"]'); await click('#r-body [data-act="fight"]'); await page.waitForTimeout(3000);
  check((await overflow()) <= 0, `${name}: combat overflows`);
  // reload: name, title and settings persist
  await page.reload(); await page.waitForTimeout(500); await click('[data-act="modal-close"]');
  r.afterReload = await page.$eval('.chip.who', e => e.textContent.trim()); r.reloadTotal = await page.$eval('#r-top', e => e.textContent.replace(/\s+/g, ' ').match(/Total level[\d,]+/)?.[0]); r.densityAfterReload = await page.evaluate(() => document.body.dataset.density);
  check(r.afterReload === r.hud && r.hud.startsWith('Aria Stormveil') && r.densityAfterReload === 'compact', `${name}: profile did not survive a reload (${r.afterReload})`);
  // hard reset (two steps), then bring the character back from Base64 and again from JSON
  await page.keyboard.press('Escape'); await click('#modal [data-act="menu"][data-id="save"]'); await click('#modal [data-act="reset"]'); await click('[data-act="reset-go"]'); await page.waitForTimeout(200);
  r.afterReset = await page.$eval('.chip.who', e => e.textContent.trim());
  for (const [kind, text] of [['base64', b64], ['json', json]]) {
    await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', 'not a save'); await click('[data-act="load-go"]');
    check((await modalOpen()) && (await page.$eval('#load-err', e => e.textContent.length)) > 0, `${name}: bad ${kind} text must be refused with a message`);
    await page.fill('#load-text', text); await click('[data-act="load-go"]'); await page.waitForTimeout(250);
    r['after_' + kind] = await page.$eval('.chip.who', e => e.textContent.trim());
    check(r['after_' + kind] === r.hud && !(await modalOpen()), `${name}: ${kind} import lost the profile (${r['after_' + kind]})`);
  }
  r.finalOverflow = await overflow(); r.errors = errors;
  check(errors.length === 0 && r.finalOverflow <= 0 && r.sanctum.cards === 11, `${name}: errors ${errors.length}, overflow ${r.finalOverflow}`);
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1)); console.log(failures ? `${failures} menu check(s) failed` : 'all menu checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
