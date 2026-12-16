// Forestry interface check: the live game shows the bonus the engine applies (the split cap: 56 + 4). Run: bun run test:browser forestry
import { execFileSync } from 'node:child_process';
import { launch, URL_UNDER_TEST, ROOT } from './lib/browser.mjs';
const saves = JSON.parse(execFileSync('bun', ['tools/lib/forestrySave.ts'], { cwd: ROOT, encoding: 'utf8' }));
const browser = await launch(), errors = []; let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); await page.waitForTimeout(150); return ok; };
const shown = async (key) => {
  await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', saves[key].save); await click('[data-act="load-go"]'); await page.waitForTimeout(400);
  await click('#r-side [data-view="skill:forestry"]'); await page.waitForTimeout(300);
  return page.evaluate(() => { const m = [...document.querySelectorAll('.meter')].map(e => e.textContent).find(t => /Bonuses on top/.test(t)) ?? ''; return { text: m.replace(/\s+/g, ' '), n: Number((m.match(/\+([\d.]+)%\s+\(at most/) ?? [])[1]) }; });
};
for (const key of ['plain', 'tempered']) { const r = await shown(key); const want = Math.round(saves[key].applied);
  check(r.n === want && /at most 56 from buffs and gear, 4 from a tempered hatchet, plus Keen Edge and Swift Felling/.test(r.text), `${key}: the Forestry card shows +${want}% and the 56 + 4 + Keen Edge rule (it shows ${JSON.stringify(r.text.slice(0, 260))})`); }
check(saves.plain.applied === 56 && saves.tempered.applied === 60, `the engine applies 56 untempered and 60 tempered at the strongest stack (${saves.plain.applied}, ${saves.tempered.applied})`);
check(!errors.length, 'no console errors: ' + errors.join(' | '));
await browser.close();
console.log(failures ? failures + ' forestry UI check(s) failed' : 'all forestry UI checks passed');
process.exit(failures ? 1 : 0);
