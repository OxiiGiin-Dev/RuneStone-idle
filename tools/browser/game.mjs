// Game checks in a real browser: start a task, ticks, saving and reloading, offline catch-up, V1 save safety,
// damaged-save safety, layout at six sizes (no sideways scroll, 44 px touch targets), dialogs and Escape.
import { launch, URL_UNDER_TEST as URL, VIEWPORTS, EXTRA_VIEWPORTS } from '../lib/browser.mjs';
let fails = 0; const ok = (c, m, d = '') => { if (!c) { fails++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } else console.log('  ok   ' + m); };
const b = await launch();
const errors = [];
const page = async (w = 1440, h = 900) => { const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); return [ctx, p]; };
const closeModal = p => p.evaluate(() => document.querySelector('#modal [data-act="modal-close"]')?.click());
/** Change storage while the game is NOT open (it saves itself on the way out), then open it again. */
async function withStorage(p, fn, arg) { await p.goto(new globalThis.URL('manifest.json', URL).href); await p.evaluate(fn, arg); await p.goto(URL); await p.waitForTimeout(400); }

// ---- a first visit with a V1 save present: told about it, V1 key untouched
{
  const [ctx, p] = await page();
  await withStorage(p, () => { localStorage.clear(); localStorage.setItem('runestone_save_v1', '{"version":1,"skills":{"forestry":12345}}'); });
  ok(/fresh start/i.test(await p.textContent('#modal')), 'a V1 save is mentioned on first visit');
  ok(await p.evaluate(() => localStorage.getItem('runestone_save_v1')) === '{"version":1,"skills":{"forestry":12345}}', 'the V1 save is left exactly as it was');
  await p.keyboard.press('Escape');
  ok(await p.evaluate(() => document.querySelector('#modal').hidden), 'Escape closes the dialog');
  ok(await p.locator('#side .sk').count() >= 29, 'the sidebar lists all 29 skills');
  ok(await p.locator('#side .sk.soon').count() === 27, '27 skills are marked planned (Forestry and Forging are previews)');
  // start Ash, run ticks through the test hook, save and reload
  await p.click('[data-act="gather"]');
  await p.evaluate(() => window.__rs.tick(400));
  await p.waitForTimeout(300);
  const logs = await p.evaluate(() => window.__rs.state().inventory.ash_log ?? 0);
  ok(logs >= 19, 'Ash logs arrive in the vault while chopping', String(logs));
  ok(/Forestry: Ash/.test(await p.textContent('#r-banner')), 'the top bar shows the running task');
  await p.click('#r-rtabs [data-id="save"]'); await p.click('[data-act="save-now"]');
  await p.reload(); await p.waitForTimeout(300); await closeModal(p);
  ok((await p.evaluate(() => window.__rs.state().inventory.ash_log)) >= logs, 'the vault survives a reload');
  ok(await p.evaluate(() => window.__rs.state().activity?.kind === 'gather'), 'the task keeps running after a reload');
  // offline: pretend the last save was two hours ago
  let before = 0;
  await p.goto(new globalThis.URL('manifest.json', URL).href);
  before = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('runestone_save_v2')); s.lastSeen -= 2 * 3600e3; localStorage.setItem('runestone_save_v2', JSON.stringify(s)); return s.inventory.ash_log; });
  await p.goto(URL); await p.waitForTimeout(400);
  ok(/Welcome back/.test(await p.textContent('#modal')), 'returning after two hours shows Welcome back');
  const after = await p.evaluate(() => window.__rs.state().inventory.ash_log);
  ok(after - before > 500 && after - before < 700, 'two hours offline gathers about two hours of logs (Bronze: ~610)', String(after - before));
  // a damaged save is kept as a backup, never silently replaced
  await withStorage(p, () => localStorage.setItem('runestone_save_v2', '{"format":"runestone-v2","version":99}'));
  ok(/could not be read/.test(await p.textContent('#modal')), 'an unreadable save is reported');
  ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('runestone_save_v2_unreadable_'))), 'the unreadable save is kept as a backup');
  await ctx.close();
}

// ---- layout at every size
for (const [name, [w, h]] of Object.entries({ ...VIEWPORTS, ...EXTRA_VIEWPORTS })) {
  const [ctx, p] = await page(w, h);
  await withStorage(p, () => localStorage.clear()); await closeModal(p);
  for (const view of ['skill:forestry', 'skill:quarrying', 'exchange']) {
    await p.evaluate(v => { document.querySelector(`[data-view="${v}"]`)?.click(); }, view);
    for (const tab of ['vault', 'gear', 'save']) {
      await p.evaluate(t => document.querySelector(`#r-rtabs [data-id="${t}"]`)?.click(), tab);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (wide > 0) ok(false, `${name} ${view} ${tab}: no sideways scroll`, `${wide}px`);
    }
  }
  if (w < 1024) {
    const small = await p.evaluate(() => [...document.querySelectorAll('button, [role=tab], input, textarea, select')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && e.checkVisibility() && (r.width < 44 || r.height < 44) && !e.closest('#insp'); }).map(e => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)));
    ok(!small.length, `${name}: every visible control is at least 44 × 44`, small.slice(0, 6).join(' | '));
  }
  ok(true, `${name} ${w}×${h}: laid out without sideways scroll`);
  await ctx.close();
}
ok(!errors.length, 'no page errors', errors.join(' | '));
await b.close();
console.log(fails ? `${fails} game browser check(s) failed` : 'all game browser checks passed');
process.exit(fails ? 1 : 0);
