// Developer editor checks: load, edit a value, see validation and the balance preview react, refuse a broken export,
// block deleting a referenced item, keep the draft across a reload.
import { launch } from '../lib/browser.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const URL = process.env.RS_EDITOR_URL;
let fails = 0; const ok = (c, m, d = '') => { if (!c) { fails++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } else console.log('  ok   ' + m); };
const b = await launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; p.on('pageerror', e => errors.push(e.message));
let alerted = ''; p.on('dialog', async d => { alerted = d.message(); await d.accept(); });
await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload();
ok(/valid/.test(await p.textContent('#hd')), 'shipped content loads as valid');
// gathering tab: edit Ash durability and watch the preview
await p.click('#tabs [data-id="resources"]');
const pre = await p.textContent('#row-preview');
ok(/Bronze Hatchet/.test(pre) && /5\.00|4\.9/.test(pre), 'the gathering preview shows chops per log for each hatchet');
await p.fill('[data-f="durability"]', '1000');
await p.waitForTimeout(100);
ok(/9\.\d\d|10\.00/.test(await p.textContent('#row-preview')), 'doubling durability doubles the chops in the preview');
// break something
await p.click('#tabs [data-id="items"]');
await p.fill('[data-f="value"]', '-5');
await p.waitForTimeout(100);
ok(/1 error/.test(await p.textContent('#hd')), 'a negative value is reported as an error at once');
ok(/value: must be between/.test(await p.textContent('#row-issues')), 'the error is shown on the row being edited');
await p.click('#tabs [data-id="files"]');
ok(await p.isDisabled('[data-act="export-all"]'), 'export is blocked while there are errors');
await p.click('#tabs [data-id="items"]');
await p.fill('[data-f="value"]', '9');
await p.waitForTimeout(400);
// deleting an item that recipes and resources use is refused
await p.click('[data-act="del"]');
ok(/used by/.test(alerted), 'deleting a referenced item is refused with its uses listed', alerted.slice(0, 80));
// the draft survives a reload
await p.reload(); await p.waitForTimeout(200);
ok(await p.evaluate(() => window.__ed.draft().items.items[0].value) === 9, 'the draft is restored after a reload');
await p.click('#tabs [data-id="files"]');
ok(/changed: items, resources/.test(await p.textContent('#hd')), 'the header lists the changed files');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export-changed"]')]);
const text = await (await dl.createReadStream()).toArray().then(c => Buffer.concat(c).toString());
ok(/^\{\n  "items": \[/.test(text) && text.endsWith('\n'), 'exported files use the repository format', dl.suggestedFilename());
await p.click('#tabs [data-id="balance"]');
ok(/Estimated 1→99/.test(await p.textContent('#form')), 'the balance tab renders');

// ---- the owner's eight edits, then export, then the Forestry calculator on the exported files
await p.click('#tabs [data-id="files"]'); await p.click('[data-act="revert"]').catch(() => {});
await p.evaluate(() => localStorage.clear()); await p.reload();
const sel = async (tab, n = 0) => { await p.click(`#tabs [data-id="${tab}"]`); await p.click(`#list li:nth-child(${n + 1}) button`); };
await sel('resources');                                   // 1. Ash durability 500 → 600, 4. Ash XP → 12
await p.fill('[data-f="durability"]', '600'); await p.fill('[data-f="xp"]', '12');
await sel('tools');                                       // 2. Bronze Power 100 → 120, 3. crit → 3
await p.fill('[data-f="stats"][data-k="power"]', '120'); await p.fill('[data-f="stats"][data-k="critChance"]', '3');
ok(/4\.8\d actions/.test(await p.textContent('#row-preview')), 'the tool preview reacts: Bronze at Power 120 with 3% crits on Ash at 600 is about 4.9 chops a log', (await p.textContent('#row-preview')).slice(0, 90));
await sel('recipes');                                     // 5. ingredient quantity, 6. recipe XP
await p.fill('[data-f="inputs"][data-i="0"][data-k="qty"]', '2'); await p.fill('[data-f="xp"]', '15');
await p.click('#tabs [data-id="resources"]'); await p.click('[data-act="add"]');   // 7. a new tree
await p.fill('[data-f="id"]', 'tree_test'); await p.fill('[data-f="name"]', 'Test Tree'); await p.fill('[data-f="level"]', '5');
await p.click('[data-act="addrow"][data-f="drops"]');
await p.click('#tabs [data-id="items"]'); await p.click('[data-act="add"]');        // 8. a new tool: its item, then the tool
await p.fill('[data-f="id"]', 'test_hatchet'); await p.fill('[data-f="name"]', 'Test Hatchet'); await p.fill('[data-f="category"]', 'tool'); await p.fill('[data-f="icon"]', 'axe');
await p.click('#tabs [data-id="tools"]'); await p.click('[data-act="add"]');
await p.fill('[data-f="id"]', 'test_hatchet'); await p.fill('[data-f="stats"][data-k="power"]', '150');
await p.waitForTimeout(400);
ok(/valid/.test(await p.textContent('#hd')) && !/error/.test(await p.textContent('#hd')), 'after all eight edits the content is still valid', await p.textContent('#hd'));
const d = await p.evaluate(() => window.__ed.draft());
ok(d.resources.resources[0].durability === 600 && d.resources.resources[0].xp === 12 && d.tools.tools[0].stats.power === 120 && d.tools.tools[0].stats.critChance === 3
  && d.recipes.recipes[0].inputs[0].qty === 2 && d.recipes.recipes[0].xp === 15 && d.resources.resources.some(r => r.id === 'tree_test') && d.tools.tools.some(x => x.id === 'test_hatchet'), 'the draft holds every edit');
await p.click('#tabs [data-id="balance"]');
ok(/Test Tree/.test(await p.textContent('#form')), "the editor's Balance tab includes the new tree");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-export-'));
await p.click('#tabs [data-id="files"]');
let saved = 0; p.on('download', async dl => { await dl.saveAs(path.join(dir, dl.suggestedFilename())); saved++; });
await p.click('[data-act="export-all"]');
for (let i = 0; i < 50 && saved < 10; i++) await p.waitForTimeout(100);
ok(saved === 10, 'Download all files gives the ten content files', String(saved));
const calc = spawnSync('bun', ['tools/balance/forestry.ts', '--content', dir], { encoding: 'utf8' });
const calcOut = calc.stdout ?? '';
ok(/Ash\s+1\s+600\s/.test(calcOut) && /Bronze Hatchet\s+1\s+120\s/.test(calcOut) && /Test Tree/.test(calcOut) && /Test Hatchet/.test(calcOut) && /15 XP/.test(calcOut) && /2 Bronze Bar/.test(calcOut), 'the Forestry calculator run on the exported files shows every change', calcOut.slice(0, 200));

ok(!errors.length, 'no page errors', errors.join(' | '));
await b.close();
console.log(fails ? `${fails} editor browser check(s) failed` : 'all editor browser checks passed');
process.exit(fails ? 1 : 0);
