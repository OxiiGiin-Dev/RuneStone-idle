// Developer editor checks: load, edit a value, see validation and the balance preview react, refuse a broken export,
// block deleting a referenced item, keep the draft across a reload.
import { launch } from '../lib/browser.mjs';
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
ok(!errors.length, 'no page errors', errors.join(' | '));
await b.close();
console.log(fails ? `${fails} editor browser check(s) failed` : 'all editor browser checks passed');
process.exit(fails ? 1 : 0);
