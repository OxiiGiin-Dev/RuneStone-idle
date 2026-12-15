// Tier and rarity frames, corner badges and inspection cards, at three viewport sizes.
//   frames    every item tile and worn slot carries one frame; each frame paints its palette colour, with no outer glow;
//             augmented gear shows "Lv.N", a dyed weapon its gem; switching borders off in Settings flattens them all
//   desktop   hover and keyboard focus open a popover that stays inside the viewport and off its trigger on every screen;
//             it never takes clicks, follows the pointer, closes on leave, Escape, click; the info button pins it
//   touch     press-and-hold or the info button opens a bottom sheet inside the viewport; a short tap still selects,
//             a hold does not; the sheet closes by its button, the dimmed page or Escape; a scrolling finger opens nothing
//   content   items, consumables, weapons, armour, augments, creatures and bosses say what the brief asks, and creature
//             numbers follow the Bestiary's intel ranks
//   engine    the tick loop keeps time with a card open, the save gains no fields, and nothing is logged to the console
// Run: bun run test:browser inspect
import { fixture, launch, URL_UNDER_TEST, VIEWPORTS } from './lib/browser.mjs';
const browser = await launch();
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } return ok; };
const save = JSON.parse(fixture('save_boss')); save.lastSeen = Date.now(); save.activity = null;
Object.assign(save.vault, { first_age_helm: 1, trophy_korvax: 1, keepsake_wilds: 1, ash_log: 50, fenlander_chowder: 3, marsh_grubs: 40, runic_nest: 2 });
save.trails = { dye: { sunforged_greatsword: 'aurora_dye' } };
const PALETTE = { slate: 'rgb(51, 65, 85)', verdigris: 'rgb(46, 111, 94)', bronze: 'rgb(140, 98, 57)', cyan: 'rgba(56, 189, 248, 0.42)', gold: 'rgba(212, 175, 55, 0.5)', pinnacle: 'rgba(212, 175, 55, 0.82)', mythic: 'rgba(212, 175, 55, 0.8)' };

for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
  const touch = width < 1024, phone = width < 768;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.addInitScript(json => { if (!localStorage.getItem('rs_seeded')) { localStorage.setItem('runestone_save_v1', json); localStorage.setItem('rs_seeded', '1'); } }, JSON.stringify(save));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  const js = (code, wait = 140) => page.evaluate(code).then(v => page.waitForTimeout(wait).then(() => v));
  await js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`);
  await js(`document.querySelectorAll('.toast').forEach(t => t.remove())`);
  const cdp = await ctx.newCDPSession(page);
  const centre = async sel => { const b = await page.locator(sel).first().boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; };
  const hold = async (sel, ms = 650, drag = 0) => { const p = await centre(sel); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    if (drag) { await page.waitForTimeout(60); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y - drag }] }); }
    await page.waitForTimeout(ms); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(160); };
  const tap = async sel => { const p = await centre(sel); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(200); };
  /** The card as the player sees it: where it is, how it was opened and what it says. */
  const card = () => page.evaluate(() => { const el = document.getElementById('insp'), s = window.__rs.insp(); if (el.hidden) return null; const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: document.documentElement.clientWidth, vh: window.innerHeight, mode: s.mode, key: s.key, text: el.innerText.replace(/\s+/g, ' ').toLowerCase(), clipped: el.scrollHeight - el.clientHeight,
      events: getComputedStyle(el).pointerEvents, scrim: !document.getElementById('insp-scrim').hidden, close: !!el.querySelector('.insp-x'), banner: !!el.querySelector('.ic-b img') }; });
  const inside = c => !!c && c.l >= -0.5 && c.t >= -0.5 && c.r <= c.vw + 0.5 && c.b <= c.vh + 0.5;
  const closed = async () => (await card()) === null;
  const view = (v, tab) => js(`document.querySelector('[data-view="${v}"]').click(); ${tab ? `document.querySelector('[data-act="ctab"][data-id="${tab}"]')?.click();` : ''}`, 220);
  const panel = async which => { if (phone) await js(`document.querySelector('#r-mob [data-id="${which}"]').click()`); else if (touch) await js(`{ const open = document.body.dataset.drawer; if ('${which}' === 'right' && open !== 'right') document.querySelector('.nav-r').click(); if ('${which}' === 'stage' && open) document.querySelector('#scrim').click(); }`, 320); };
  const rtab = id => js(`document.querySelector('[data-act="rtab"][data-id="${id}"]').click()`, 200);
  const tickNow = () => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).tick; });

  // ---------------------------------------------------------------- frames and badges
  await panel('right'); await rtab('vault');
  const frames = await page.evaluate(() => { const out = { tiles: 0, bad: [], colours: {}, glow: [] };
    for (const t of document.querySelectorAll('#r-right .tile')) { out.tiles++; const fr = [...t.classList].filter(c => c.startsWith('fr-')); if (fr.length !== 1) { out.bad.push(t.dataset.insp + ' ' + fr.join(',')); continue; }
      const cs = getComputedStyle(t); out.colours[fr[0].slice(3)] = cs.borderTopColor; if (cs.boxShadow !== 'none') out.glow.push(t.dataset.insp);
      const rim = getComputedStyle(t, '::before').boxShadow; if (rim !== 'none' && !/inset/.test(rim)) out.glow.push(t.dataset.insp + ' rim'); }
    const f = id => [...(document.querySelector(`#r-right .tile[data-insp="item:${id}"]`)?.classList ?? [])].find(c => c.startsWith('fr-'));
    out.known = { first_age_helm: f('first_age_helm'), trophy_korvax: f('trophy_korvax'), keepsake_wilds: f('keepsake_wilds'), ash_log: f('ash_log') }; return out; });
  check(frames.tiles > 40 && frames.bad.length === 0, `${name}: every vault tile carries exactly one frame (${frames.tiles} tiles; ${frames.bad.slice(0, 3)})`);
  for (const [fr, colour] of Object.entries(frames.colours)) check(PALETTE[fr] === colour, `${name}: frame ${fr} paints ${colour}, expected ${PALETTE[fr]}`);
  check(Object.keys(frames.colours).length >= 6, `${name}: the vault shows at least six different frames (${Object.keys(frames.colours)})`);
  check(frames.glow.length === 0, `${name}: frames have no outer glow (${frames.glow.slice(0, 3)})`);
  check(frames.known.first_age_helm === 'fr-mythic' && frames.known.trophy_korvax === 'fr-pinnacle' && frames.known.keepsake_wilds === 'fr-cyan' && frames.known.ash_log === 'fr-slate', `${name}: First-Age, trophy, keepsake and tier 1 frames (${JSON.stringify(frames.known)})`);
  await rtab('gear');
  const gear = await page.evaluate(() => { const inBox = (a, b) => a.left >= b.left - 1.5 && a.top >= b.top - 1.5 && a.right <= b.right + 1.5 && a.bottom <= b.bottom + 1.5, cells = [...document.querySelectorAll('#r-right .cell:not(.empty)')];
    const w = document.querySelector('#r-right .cell.weapon'), aug = [...document.querySelectorAll('#r-right .cell .bdg.aug')];
    return { cells: cells.length, framed: cells.filter(c => [...c.classList].some(k => k.startsWith('fr-'))).length, aug: aug.map(b => b.textContent), augIn: aug.every(b => inBox(b.getBoundingClientRect(), b.parentElement.getBoundingClientRect())),
      weapon: [...w.classList].find(k => k.startsWith('fr-')), dye: !!w.querySelector('.bdg.dye'), dyeIn: !!w.querySelector('.bdg.dye') && inBox(w.querySelector('.bdg.dye').getBoundingClientRect(), w.getBoundingClientRect()), overflow: document.documentElement.scrollWidth - window.innerWidth }; });
  check(gear.cells >= 9 && gear.framed === gear.cells, `${name}: every worn slot and tool is framed (${gear.framed} of ${gear.cells})`);
  check(gear.aug.length === 3 && gear.aug.every(t => /^Lv\.\d{1,2}$/.test(t)) && gear.augIn && gear.weapon === 'fr-mythic', `${name}: augmented gear shows its Item Level in the top frame (${gear.aug}, ${gear.weapon})`);
  check(gear.dye && gear.dyeIn, `${name}: the dyed weapon shows its gem`);
  check(gear.overflow <= 0, `${name}: equipment overflows sideways by ${gear.overflow}px`);
  // Settings → Tier and rarity borders off: every frame goes back to the plain line colour, badges stay.
  await rtab('vault');
  await js(`document.querySelector('#menu-btn').click()`); await js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`); await js(`document.querySelector('#modal [data-act="set"][data-id="tierBorders"]').click()`); await js(`document.querySelector('#modal [data-act="modal-close"]').click()`);
  const flat = await page.evaluate(() => { const line = getComputedStyle(document.documentElement).getPropertyValue('--line').trim(), probe = document.createElement('i'); probe.style.color = line; document.body.append(probe); const want = getComputedStyle(probe).color; probe.remove();
    return { want, off: [...document.querySelectorAll('#r-right .tile')].filter(t => getComputedStyle(t).borderTopColor !== want || getComputedStyle(t, '::before').boxShadow !== 'none').length }; });
  check(flat.off === 0, `${name}: with borders switched off ${flat.off} tiles still show a frame`);
  await js(`document.querySelector('#menu-btn').click()`); await js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`); await js(`document.querySelector('#modal [data-act="set"][data-id="tierBorders"]').click()`); await js(`document.querySelector('#modal [data-act="modal-close"]').click()`);

  const r = { cards: 0 };
  if (!touch) {
    // ---------------------------------------------------------------- desktop: hover on every screen
    const sweep = async where => {
      const pts = await page.evaluate(() => { const vw = window.innerWidth, vh = window.innerHeight, seen = new Set(), out = [];
        for (const el of document.querySelectorAll('[data-insp]')) { const b = el.getBoundingClientRect(); if (b.width < 6 || b.bottom > vh - 2 || b.top < 2 || b.right > vw || !el.checkVisibility()) continue;
          const x = b.left + b.width / 2, y = b.top + b.height / 2, at = document.elementFromPoint(x, y)?.closest('[data-insp]'); if (!at || at.dataset.insp !== el.dataset.insp) continue;
          const k = Math.round(x) + ',' + Math.round(y); if (seen.has(k)) continue; seen.add(k); out.push({ x, y, key: el.dataset.insp, l: b.left, t: b.top, r: b.right, b: b.bottom }); }
        return out; });
      // every trigger near an edge, and an even sample of the rest
      const edge = pts.filter(p => p.l < 320 || p.r > width - 120 || p.t < 200 || p.b > height - 140), step = Math.max(1, Math.floor(pts.length / 14));
      const pick = [...new Set([...edge.slice(0, 14), ...pts.filter((_, i) => i % step === 0)])];
      let first = true;
      for (const p of pick) { await page.mouse.move(p.x, p.y, { steps: 2 }); await page.waitForTimeout(first ? 260 : 70); first = false; const c = await card(); r.cards++;
        if (!check(c && c.key === p.key && c.mode === 'hover', `${name} · ${where}: hovering ${p.key} at ${Math.round(p.x)},${Math.round(p.y)} shows ${c ? c.key + ' ' + c.mode : 'nothing'}`)) continue;
        check(inside(c), `${name} · ${where}: the card for ${p.key} leaves the viewport (${[c.l, c.t, c.r, c.b].map(Math.round)} in ${c.vw}×${c.vh})`);
        check(c.clipped <= 1, `${name} · ${where}: the card for ${p.key} is cut off by ${c.clipped}px`);
        check(c.r <= p.l + 0.5 || c.l >= p.r - 0.5 || c.b <= p.t + 0.5 || c.t >= p.b - 0.5, `${name} · ${where}: the card for ${p.key} covers its own trigger`);
        check(c.events === 'none' && !c.scrim && !c.close, `${name} · ${where}: a hover card must not take clicks`); }
      await page.mouse.move(width / 2, 4); await page.waitForTimeout(120); check(await closed(), `${name} · ${where}: the card stays after the pointer leaves`);
      return pick.length;
    };
    const swept = {};
    await rtab('vault'); await view('skill:forestry'); swept.skill = await sweep('skill + vault');
    await rtab('gear'); await view('combat', 'arena'); swept.arena = await sweep('arena + equipment');
    await view('combat', 'bestiary'); swept.bestiary = await sweep('bestiary');
    await view('combat', 'bosses'); swept.bosses = await sweep('bosses');
    await view('codex'); await js(`document.querySelectorAll('#r-tabs button')[1]?.click()`); swept.log = await sweep('collection log');
    await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(200); await rtab('gear'); await view('combat', 'bosses'); swept.laptop = await sweep('laptop 1280×720 bosses + equipment');
    await page.setViewportSize({ width, height }); await page.waitForTimeout(200);
    r.swept = swept;

    // what the cards say
    const say = async sel => { await js(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' })`, 120); const p = await centre(sel); await page.mouse.move(width / 2, 4); await page.waitForTimeout(60); await page.mouse.move(p.x, p.y, { steps: 2 }); await page.waitForTimeout(280); const c = await card(); return c ? c.text : ''; };
    const has = (text, words, what) => check(words.every(w => text.includes(w.toLowerCase())), `${name}: ${what} card lacks ${words.filter(w => !text.includes(w.toLowerCase())).join(', ')} — “${text.slice(0, 160)}”`);
    await rtab('gear');
    has(await say('#r-right .cell.weapon'), ['Sunforged Greatsword', 'Tier 8', 'Pinnacle', 'Augmented', 'Dyed', 'Trade value', 'GC', 'In vault', 'Combat style', 'Melee', 'Damage Dice', '2d12', 'Might Mod', 'Enhancement', 'to hit and damage', 'Two-handed', 'Weapon slot', 'Aethertech · Item Level 12', 'Precise II', 'Empty gizmo slot', 'Aurora Dye', 'Forging'], 'augmented weapon');
    has(await say('#r-right .cell.body'), ['Armour Class', '+', 'Body', 'Item Level', 'Item XP to level', 'Crystalline Ward'], 'augmented armour');
    has(await say('#r-right .belt .cell[data-insp="item:aetherium_hatchet"]'), ['hatchet', 'Forestry', 'Honed IV'], 'augmented tool');
    await rtab('vault');
    const kinds = await page.evaluate(() => [...document.querySelectorAll('#r-right .vt')].map(v => v.dataset.insp));
    const texts = {}; let first = true;
    for (const k of kinds) { const p = await centre(`#r-right .vt[data-insp="${k}"]`); if (!p || p.y > height - 4 || p.y < 0) { await js(`document.querySelector('#r-right .vt[data-insp="${k}"]').scrollIntoView({ block: 'center' })`, 40); }
      const q = await centre(`#r-right .vt[data-insp="${k}"]`); await page.mouse.move(q.x, q.y, { steps: 2 }); await page.waitForTimeout(first ? 260 : 45); first = false; const c = await card();
      if (c && c.key === k) { texts[k] = c.text; r.cards++; check(inside(c) && c.clipped <= 1, `${name}: the card for ${k} leaves the viewport or is cut off`); } }
    await js(`document.querySelector('#right').scrollTop = 0; document.querySelector('#r-right').scrollTop = 0`);
    const all = Object.values(texts).join(' § ');
    check(Object.keys(texts).length >= kinds.length - 2, `${name}: ${Object.keys(texts).length} of ${kinds.length} vault items opened a card`);
    for (const w of ['Heals', 'when eaten', 'Feast ·', 'Draught ·', 'Rune spent by', 'Charge Cell', 'Aetheric Charge', 'Bait:', 'Container:', 'Summons', 'Not bought by the Exchange', 'Dropped by', 'Sold at the Astral Exchange', 'First-Age', 'Boss Trophy', 'Rare', 'Low tier', 'Mid tier', 'High tier', 'stack']) check(all.includes(w.toLowerCase()), `${name}: no vault item card says “${w}”`);
    check(Object.values(texts).every(t => t.includes('trade value') && t.includes('in vault') && /tier \d/.test(t)), `${name}: every item card gives name, tier, value and vault count`);

    // creatures: numbers follow the intel rank; bosses add a header picture and, once beaten, their phases
    await view('combat', 'bestiary');
    const seenMon = await say('#r-body [data-mon="ironclad_gargoyle"] .mon-ic'), unseen = await say('#r-body .mon.best:has(.tag.intel.r0):not(:has(.tag.gold)) .mon-ic');
    has(seenMon, ['Ironclad Gargoyle', 'Combat Level', 'Armour Class', 'Hit Points', 'Attack Bonus', 'd20+', 'Damage Dice', 'Saving Throws', 'Fort', 'Ref', 'Will', 'Bounty gate', 'Slain 412', 'Mastered', 'Collection Log', 'logged', 'Weak to'], 'mastered creature');
    check(/armour class \d+/.test(seenMon) && /hit points [\d,]+/.test(seenMon), `${name}: a mastered creature shows its numbers — “${seenMon.slice(0, 200)}”`);
    check(/armour class \?/.test(unseen) && /hit points \?/.test(unseen) && /attack bonus \?/.test(unseen) && /damage dice \?/.test(unseen) && /saving throws \?/.test(unseen) && /combat level \d+/.test(unseen) && unseen.includes('scouted') && unseen.includes('defeat one'), `${name}: a scouted creature hides its numbers — “${unseen.slice(0, 220)}”`);
    await view('combat', 'bosses');
    await page.mouse.move(width / 2, 4); const bp = await centre('#r-body .boss:has([data-insp="mon:old_mossjaw"]) .mon-ic'); await page.mouse.move(bp.x, bp.y, { steps: 2 }); await page.waitForTimeout(300); const boss = await card();
    has(boss?.text ?? '', ['Old Mossjaw', 'Boss', 'Combat Level', 'Armour Class', 'Hit Points', 'Attack Bonus', 'Damage Dice', 'Saving Throws', 'Slain 7', 'Phases', 'Collection Log'], 'beaten boss');
    check(boss?.banner && inside(boss), `${name}: the boss card shows its header picture inside the viewport`);
    const fresh = await say('#r-body .boss:has([data-insp="mon:arachne"]) .mon-ic');
    check(/armour class \?/.test(fresh) && /hit points [\d,]+/.test(fresh) && !fresh.includes('phases') && fresh.includes('recommended'), `${name}: an unbeaten boss shows only what its card already tells — “${fresh.slice(0, 200)}”`);

    // a click goes through the hover card; the engine keeps time while one is open
    await rtab('vault'); const vp = await centre('#r-right .vt:nth-child(4)'); await page.mouse.move(vp.x, vp.y, { steps: 2 }); await page.waitForTimeout(280);
    const t0 = await tickNow(); await page.waitForTimeout(3000); const t1 = await tickNow(), still = await card();
    check(t1 - t0 >= 4 && t1 - t0 <= 6 && still?.mode === 'hover', `${name}: ${t1 - t0} ticks in 3 seconds with a card open (600 ms loop), card ${still?.mode}`);
    await page.mouse.click(vp.x, vp.y); await page.waitForTimeout(200);
    check(await page.evaluate(() => document.querySelector('#r-right .vt:nth-child(4)').classList.contains('on') && !!document.querySelector('.detail')), `${name}: clicking through a hover card still selects the item`);
    await page.waitForTimeout(300); check((await card())?.mode === 'hover', `${name}: the card comes back while the pointer rests on the item`);

    // keyboard: Tab to an item, the card follows focus, Enter keeps focus and card, Escape closes the card and only the card
    await page.mouse.move(width / 2, 4); await page.waitForTimeout(100); await page.focus('#search');
    let onItem = false; for (let i = 0; i < 14 && !onItem; i++) { await page.keyboard.press('Tab'); onItem = await page.evaluate(() => document.activeElement?.classList.contains('vt')); }
    await page.waitForTimeout(150); const kc = await card();
    check(onItem && kc?.mode === 'focus' && inside(kc) && kc.events === 'none', `${name}: keyboard focus on a vault item opens its card (${kc?.mode})`);
    await page.keyboard.press('Tab'); await page.waitForTimeout(120); const kc2 = await card(); check(kc2?.mode === 'focus' && kc2.key !== kc?.key, `${name}: the card follows focus to the next item`);
    await page.keyboard.press('Enter'); await page.waitForTimeout(220);
    const kept = await page.evaluate(() => ({ focus: document.activeElement?.dataset.insp, on: document.activeElement?.classList.contains('on') })), kc3 = await card();
    check(kept.focus === kc2?.key && kept.on && kc3?.mode === 'focus' && kc3.key === kc2?.key, `${name}: Enter selects the item and focus and card stay on it (${JSON.stringify(kept)}, ${kc3?.mode})`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    check(await closed() && await page.evaluate(() => document.getElementById('modal').hidden), `${name}: Escape closes the card without opening the Game Menu`);

    // the info button pins the card; Escape, a click elsewhere or the button again unpins it
    await view('combat', 'bestiary'); await page.click('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); await page.waitForTimeout(200); const pin = await card();
    check(pin?.mode === 'pin' && inside(pin) && pin.close && pin.events === 'auto' && !pin.scrim, `${name}: the info button pins a card (${pin?.mode})`);
    await page.mouse.move(width / 2, 4); await page.waitForTimeout(250); check((await card())?.mode === 'pin', `${name}: a pinned card stays when the pointer leaves`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(120); check(await closed(), `${name}: Escape unpins`);
    await page.click('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); await page.waitForTimeout(150); await page.click('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); await page.waitForTimeout(150); check(await closed(), `${name}: the info button toggles`);
    await page.click('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); await page.waitForTimeout(150); await page.click('#insp .insp-x'); await page.waitForTimeout(60); check((await card())?.mode !== 'pin', `${name}: the pinned card's own button closes it`); await page.mouse.move(width / 2, 4); await page.waitForTimeout(150);
    await page.click('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); await page.waitForTimeout(150); await page.mouse.click(width / 2, 6); await page.waitForTimeout(150); check(await closed(), `${name}: a click elsewhere unpins`);
  } else {
    // ---------------------------------------------------------------- touch: tap still acts, press-and-hold inspects
    const sheet = async what => { const c = await card(); r.cards++;
      check(c?.mode === 'sheet' && c.scrim && c.close, `${name}: ${what} opens a bottom sheet (${c ? c.mode : 'nothing'})`);
      if (c) { check(inside(c) && Math.abs(c.b - c.vh) <= 1 && c.b - c.t <= c.vh * 0.8 + 1 && c.r - c.l <= Math.min(560, c.vw) + 1, `${name}: the sheet for ${what} sits inside the viewport at the bottom (${[c.l, c.t, c.r, c.b].map(Math.round)} in ${c.vw}×${c.vh})`); }
      return c; };
    await panel('right'); await rtab('vault');
    check(await page.evaluate(() => !!document.querySelector('.vfoot .touch-hint')?.checkVisibility()), `${name}: the vault says how to inspect on touch`);
    await tap('#r-right .vt:nth-child(3)');
    check(await closed() && await page.evaluate(() => document.querySelector('#r-right .vt:nth-child(3)').classList.contains('on') && !!document.querySelector('.detail')), `${name}: a short tap selects the item and opens no card`);
    await hold('#r-right .vt:nth-child(5)');
    const s1 = await sheet('press-and-hold on a vault item');
    check(s1?.key === await page.evaluate(() => document.querySelector('#r-right .vt:nth-child(5)').dataset.insp) && s1.text.includes('trade value') && s1.text.includes('in vault'), `${name}: the sheet shows the held item`);
    check(await page.evaluate(() => document.querySelector('#r-right .vt:nth-child(3)').classList.contains('on') && !document.querySelector('#r-right .vt:nth-child(5)').classList.contains('on')), `${name}: press-and-hold does not select the item`);
    await tap('#insp .insp-x'); check(await closed(), `${name}: the sheet's button closes it`);
    await hold('#r-right .vt:nth-child(5)'); await sheet('a second press-and-hold'); await page.touchscreen.tap(width / 2, 40); await page.waitForTimeout(200); check(await closed(), `${name}: tapping the dimmed page closes the sheet`);
    await hold('#r-right .vt:nth-child(5)'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); check(await closed() && await page.evaluate(() => document.getElementById('modal').hidden), `${name}: Escape closes the sheet and nothing else`);
    await hold('#r-right .vt:nth-child(6)', 650, 40); check(await closed(), `${name}: a finger that moves (a scroll) opens no card`);
    await hold('#r-right .vt:nth-child(6)', 200); check(await closed(), `${name}: a short hold opens no card`);
    // the selected item's detail panel has an info button
    await tap('.detail .insp-b'); const s2 = await sheet('the info button in the item panel'); check(s2?.key === await page.evaluate(() => document.querySelector('#r-right .vt.on').dataset.insp), `${name}: the item panel's info button shows that item`); await tap('#insp .insp-x');
    // worn gear: hold inspects and the item stays on; tap removes it
    await rtab('gear');
    check(await page.evaluate(() => !!document.querySelector('#r-right p.touch-hint')?.checkVisibility()), `${name}: the equipment tab says how to inspect on touch`);
    await hold('#r-right .cell.weapon'); const s3 = await sheet('press-and-hold on the worn weapon');
    for (const w of ['Sunforged Greatsword', 'Damage Dice', '2d12', 'Might Mod', 'Enhancement', 'Aethertech · Item Level 12', 'Precise II', 'Dyed']) check(s3?.text.includes(w.toLowerCase()), `${name}: the weapon sheet lacks “${w}”`);
    await tap('#insp .insp-x');
    check(await page.evaluate(() => !document.querySelector('#r-right .cell.weapon').classList.contains('empty')), `${name}: press-and-hold does not remove the weapon`);
    await hold('#r-right .cell.body'); const s4 = await sheet('press-and-hold on worn armour'); check(s4?.text.includes('armour class'), `${name}: the armour sheet gives its Armour Class`); await tap('#insp .insp-x');
    // creatures and bosses: the info button on each card
    await view('combat', 'bestiary'); await panel('stage');
    await js(`document.querySelector('#r-body [data-mon="ironclad_gargoyle"]').scrollIntoView({ block: 'center' })`, 200);
    await tap('#r-body [data-mon="ironclad_gargoyle"] .insp-b'); const s5 = await sheet('a Bestiary info button');
    for (const w of ['Ironclad Gargoyle', 'Combat Level', 'Armour Class', 'Hit Points', 'Attack Bonus', 'Damage Dice', 'Saving Throws', 'Bounty gate', 'Slain 412', 'Collection Log']) check(s5?.text.includes(w.toLowerCase()), `${name}: the creature sheet lacks “${w}”`);
    await page.touchscreen.tap(width / 2, 30); await page.waitForTimeout(200); check(await closed(), `${name}: the creature sheet closes`);
    await js(`document.querySelector('#r-body [data-mon="ironclad_gargoyle"]').scrollIntoView({ block: 'center' })`, 200);
    await hold('#r-body [data-mon="ironclad_gargoyle"] .mon-ic'); await sheet('press-and-hold on a portrait'); await tap('#insp .insp-x');
    await view('combat', 'bosses'); await panel('stage'); await js(`document.querySelector('#r-body .boss:has([data-insp="mon:old_mossjaw"]) .insp-b').scrollIntoView({ block: 'center' })`, 250);
    await tap('#r-body .boss:has([data-insp="mon:old_mossjaw"]) .insp-b'); const s6 = await sheet('a boss info button');
    for (const w of ['Old Mossjaw', 'Boss', 'Hit Points', 'Saving Throws', 'Phases', 'Slain 7']) check(s6?.text.includes(w.toLowerCase()), `${name}: the boss sheet lacks “${w}”`);
    check(s6?.banner, `${name}: the boss sheet shows its header picture`);
    // the engine keeps time under an open sheet
    const t0 = await tickNow(); await page.waitForTimeout(3000); const t1 = await tickNow();
    check(t1 - t0 >= 4 && t1 - t0 <= 6 && (await card())?.mode === 'sheet', `${name}: ${t1 - t0} ticks in 3 seconds with a sheet open (600 ms loop)`);
    await tap('#insp .insp-x'); check(await closed(), `${name}: the boss sheet closes`);
    // and a tap on worn gear still does its job
    await panel('right'); await rtab('gear'); await tap('#r-right .cell.ring');
    check(await page.evaluate(() => document.querySelector('#r-right .cell.ring').classList.contains('empty')) && await closed(), `${name}: a short tap on a worn slot still removes the item`);
  }
  // ---------------------------------------------------------------- nothing leaked into the page or the save
  const end = await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); const s = JSON.parse(localStorage.getItem('runestone_save_v1'));
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, version: s.version, keys: Object.keys(s).filter(k => /insp|rarit|frame/i.test(k)), settings: Object.keys(s.settings).filter(k => /insp|rarit|frame/i.test(k)), flag: document.body.dataset.inspecting ?? null }; });
  check(end.overflow <= 0 && end.flag === null, `${name}: page overflow ${end.overflow}px, leftover card state ${end.flag}`);
  check(end.version === 1 && end.keys.length === 0 && end.settings.length === 0, `${name}: the save gained fields ${[...end.keys, ...end.settings]}`);
  await page.reload(); await page.waitForTimeout(500);
  check(await page.evaluate(() => !!document.querySelector('#r-side .sk') && document.getElementById('insp').hidden), `${name}: the game reloads from its save with no card open`);
  check(errors.length === 0, `${name}: console errors ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${name} ${width}×${height}: ${r.cards} cards opened${r.swept ? ` (hover sweep ${JSON.stringify(r.swept)})` : ' (touch)'}, ${frames.tiles} framed tiles in ${Object.keys(frames.colours).length} frames, ${errors.length} console errors`);
  await ctx.close();
}
console.log(failures ? `${failures} inspection check(s) failed` : 'all inspection checks passed (desktop 1920×1080 + 1280×720, tablet 820×1180, mobile 390×844)');
await browser.close();
process.exit(failures ? 1 : 0);
