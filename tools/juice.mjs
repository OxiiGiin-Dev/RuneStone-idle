// Sound and feedback checks: audio unlock, persistence, floating-node cleanup, hitsplats, silence during offline catch-up. Run: bun run test:browser juice
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch(['--autoplay-policy=user-gesture-required']);
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } }), errors = [], r = {}; let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
const raw = JSON.parse(fixture('save_boss')); raw.lastSeen = Date.now(); raw.activity = null;
await page.addInitScript(([k, v]) => { if (!localStorage.getItem('juice_seeded')) { localStorage.setItem(k, v); localStorage.setItem('juice_seeded', '1'); } }, ['runestone_save_v1', JSON.stringify(raw)]);
await page.goto(URL_UNDER_TEST); await page.waitForTimeout(700);
const rs = f => page.evaluate(f);
const click = q => page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q);
r.beforeGesture = await rs(() => window.__rs.audio()); check(r.beforeGesture === 'none' && errors.length === 0, 'audio must not exist before a gesture');
await page.mouse.click(700, 500); await page.waitForTimeout(200);
r.afterGesture = await rs(() => window.__rs.audio()); check(r.afterGesture !== 'none', 'audio should unlock on the first click');
await click('[data-act="modal-close"]');
// skilling: XP drops, capped at 12, each removed when its animation ends
await click('.sk[data-view="skill:forestry"]'); await click('#r-body [data-act="start"]:not([disabled])');
let maxFloat = 0; for (let i = 0; i < 20; i++) { await page.waitForTimeout(250); maxFloat = Math.max(maxFloat, await rs(() => window.__rs.floating())); r.xpDrop ??= await page.evaluate(() => document.querySelector('#fx .fl.xp')?.textContent ?? null); }
// combat: hitsplats on both cards, then wait for a natural 20
await click('.sk[data-skill="vanguard"]'); await click('[data-act="ctab"][data-id="bestiary"]'); await page.selectOption('#bf-realm', 'coast'); await click('#r-body [data-act="fight"]');
const seen = new Set();
for (let i = 0; i < 60; i++) { await page.waitForTimeout(200); maxFloat = Math.max(maxFloat, await rs(() => window.__rs.floating())); for (const c of await page.$$eval('#fx .splat', e => e.map(x => x.className.replace('fl splat ', '')))) seen.add(c); }
await page.waitForSelector('#fx .splat.gold', { state: 'attached', timeout: 150000 }); r.crit = await page.$eval('#fx .splat.gold', e => e.textContent); r.critFlash = await page.$eval('#r-live', e => e.classList.contains('crit'));
r.nat20Badge = await page.evaluate(() => !!document.querySelector('#r-log .d20.n20'));
r.splats = [...seen].sort(); r.maxFloating = maxFloat;
check(maxFloat > 0 && maxFloat <= 12 && seen.has('red') && r.xpDrop && /XP/.test(r.xpDrop), `floating feedback: max ${maxFloat}, splats ${[...seen]}`);
await click('#r-banner [data-act="stop"]'); await page.waitForTimeout(2500);
r.afterStop = await rs(() => ({ floating: window.__rs.floating(), ...window.__rs.fx, audio: window.__rs.audio(), ...window.__rs.audioStats }));
check(r.afterStop.floating === 0 && r.afterStop.spawned === r.afterStop.removed && r.afterStop.spawned > 10, `floating nodes must clean up: ${JSON.stringify(r.afterStop)}`);
if (r.afterStop.audio === 'running') check(r.afterStop.played > 5, 'cues should have played');
// mute, volume and a category toggle persist across a reload
await click('#mute-btn'); await page.$eval('.vol', e => { e.disabled = false; e.value = '35'; e.dispatchEvent(new Event('input', { bubbles: true })); });
await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="settings"]'); await click('#modal [data-act="set"][data-id="catCombat"]'); await page.keyboard.press('Escape');
// leave a task running and come back two hours later: nothing may animate or sound for the time away
await click('.sk[data-view="skill:forestry"]'); await click('#r-body [data-act="start"]:not([disabled])'); await page.waitForTimeout(700);
await page.evaluate(() => { const k = 'runestone_save_v1'; window.dispatchEvent(new Event('pagehide')); const s = JSON.parse(localStorage.getItem(k)); s.lastSeen = Date.now() - 2 * 3600 * 1000; window.__frozen = JSON.stringify(s); });
await page.addInitScript(() => { const f = sessionStorage.getItem('frozen'); if (f) { localStorage.setItem('runestone_save_v1', f); sessionStorage.removeItem('frozen'); } });
await page.evaluate(() => sessionStorage.setItem('frozen', window.__frozen)); await page.reload(); await page.waitForTimeout(600);
r.afterOffline = await rs(() => ({ welcome: !document.querySelector('#modal').hidden, ...window.__rs.afterCatchUp, audio: window.__rs.audio() }));
r.persisted = await rs(() => { const s = JSON.parse(localStorage.getItem('runestone_save_v1')).settings; return { mute: s.mute, sfx: s.sfx, catCombat: s.catCombat, icon: document.querySelector('#mute-btn').textContent }; });
check(r.afterOffline.spawned === 0 && r.afterOffline.played === 0 && r.afterOffline.audio === 'none', `offline catch-up must be silent and still: ${JSON.stringify(r.afterOffline)}`);
check(r.persisted.mute === true && r.persisted.sfx === 35 && r.persisted.catCombat === false && r.persisted.icon === '🔇', `audio settings did not persist: ${JSON.stringify(r.persisted)}`);
// a new character's first level-up (about two and a half minutes with no early XP bonus): celebration banner, dismissible
await click('[data-act="modal-close"]'); await click('#mute-btn'); await click('[data-act="rtab"][data-id="save"]'); await click('[data-act="reset"]'); await click('[data-act="reset-go"]');
await click('.sk[data-view="skill:forestry"]'); await click('#r-body [data-act="start"]:not([disabled])');
await page.waitForSelector('.celebrate', { timeout: 240000 }); r.celebrate = await page.$eval('.celebrate b', e => e.textContent);
await page.click('.celebrate button'); check((await page.$$('.celebrate')).length === 0 && /Forestry reached Level/.test(r.celebrate), 'level-up banner');
r.errors = errors; check(errors.length === 0, 'console errors: ' + errors.join(' | '));
console.log(JSON.stringify(r)); console.log(failures ? `${failures} feedback check(s) failed` : 'all feedback checks passed');
await browser.close();
process.exit(failures ? 1 : 0);
