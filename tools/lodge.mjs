// The Forester's Lodge: twelve cards, the token balance, purchases and the phone layout. Run: bun run test:browser lodge
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch(), errors = []; let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
for (const [name, w, h] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); await page.waitForTimeout(150); return ok; };
  const s = JSON.parse(fixture('save_boss')); s.lastSeen = Date.now(); s.activity = null; s.runic = { tokens: 4, earned: 9, ticks: 0, rng: 5 }; s.shop = { timber_wisdom: 5 };
  await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(s)); await click('[data-act="load-go"]'); await page.waitForTimeout(400);
  if (name === 'mobile') { await click('#r-mob [data-mob="side"]'); await page.waitForTimeout(150); }
  await click('#r-side [data-view="skill:forestry"]'); await page.waitForTimeout(300);
  const tabs = await page.evaluate(() => [...document.querySelectorAll('#r-tabs .tabs button')].map(b => b.textContent.trim()));
  check(tabs.includes("Forester's Lodge") && !tabs.includes('Milestones'), `${name}: the Milestones tab is now the Forester's Lodge (${tabs.join(' | ')})`);
  const open = await page.evaluate(() => { const b = [...document.querySelectorAll('#r-tabs .tabs button')].find(x => /Forester/.test(x.textContent)); b?.click(); return !!b; }); await page.waitForTimeout(300);
  check(open, `${name}: the Lodge tab opens`);
  const info = () => page.evaluate(() => ({ cards: document.querySelectorAll('#r-body [data-upgrade]').length, tokens: document.querySelector('#r-body [data-tokens]')?.textContent, text: document.querySelector('#r-body').textContent.replace(/\s+/g, ' '),
    maxed: document.querySelectorAll('#r-body [data-upgrade] .tag.good').length, buyable: [...document.querySelectorAll('#r-body [data-act="upgrade"]:not([disabled])')].map(b => b.dataset.id), disabled: [...document.querySelectorAll('#r-body [data-act="upgrade"][disabled]')].map(b => b.textContent.trim()),
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }));
  let i = await info();
  check(i.cards === 12 && i.tokens === '4' && /5 of 46 ranks/.test(i.text) && i.maxed === 1, `${name}: 12 cards, 4 tokens, 5 of 46 ranks bought, Timber Wisdom MAXED (${i.cards} cards, ${i.tokens} tokens)`);
  check(/Now: \+2% Forestry XP/.test(i.text) && /Next: \+1\.5 points chop chance/.test(i.text) && /relative increase/.test(i.text) && /additive/.test(i.text), `${name}: cards show current and next bonuses and say whether each is additive or relative`);
  check(!i.overflow, `${name}: the page does not scroll sideways`);
  check(await click('[data-act="upgrade"][data-id="keen_edge"]'), `${name}: buying Keen Edge rank 1`); i = await info();
  check(i.tokens === '3' && /Rank 1 \/ 3/.test(i.text) && /Now: \+1\.5 points chop chance/.test(i.text), `${name}: the balance falls to 3 and the card shows rank 1 (${i.tokens})`);
  const saved = await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); const g = JSON.parse(localStorage.getItem('runestone_save_v1')); return { t: g.runic.tokens, r: g.shop.keen_edge }; });
  check(saved.t === 3 && saved.r === 1, `${name}: the purchase is saved (${JSON.stringify(saved)})`);
  check(await click('[data-act="upgrade"][data-id="keen_edge"]'), `${name}: rank 2 costs 3`); i = await info();
  check(i.tokens === '0' && !/Buy ·/.test(i.text), `${name}: with 0 tokens nothing can be bought (${i.tokens})`);
  i = await info();
  check(i.disabled.length > 0 && i.disabled.every(t => /^Need \d+ more tokens?$/.test(t)) , `${name}: a button you cannot afford says how many more tokens it needs (${i.disabled[0]})`);
  check(!(await click('[data-act="upgrade"][data-id="keen_edge"]')), `${name}: a disabled button does nothing`);
  const small = await page.evaluate(() => { const bs = [...document.querySelectorAll('#r-body [data-act="upgrade"]')]; return bs.every(b => b.getBoundingClientRect().height >= 40); });
  if (name === 'mobile') check(small, 'mobile: purchase buttons are at least 40 px tall');
  await page.close();
}
check(!errors.length, 'no console errors: ' + errors.join(' | '));
await browser.close();
console.log(failures ? failures + ' lodge check(s) failed' : 'all lodge checks passed');
process.exit(failures ? 1 : 0);
