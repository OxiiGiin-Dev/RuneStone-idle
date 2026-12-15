// Custom art in the running game, at three viewport sizes.
//   every picture loads (no failed or missing image requests) · lists are lazy, headers and the fight are eager
//   · nothing moves when pictures arrive · Built-In Icons Only shows no pictures and asks for none, with every slot
//   the same size · a broken picture falls back to its icon and is not asked for again · every file follows the style
//   bible · the tick loop and saves are unaffected.
// Run: bun run test:browser art
import { fixture, launch, URL_UNDER_TEST, VIEWPORTS } from './lib/browser.mjs';
const browser = await launch();
let failures = 0; const out = {};
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } return ok; };
const save = JSON.parse(fixture('save_boss')); save.lastSeen = Date.now(); save.activity = null;
save.sanctum = { tiers: { hall: 2, dockyard: 1 }, workers: {}, clock: 0, rested: 0, architect: false }; for (const k of ['forging', 'forestry']) save.skills[k].xp = 9e6;
const SLOTS = '.tile, .mon-ic, .hd-ic, .sk-ic, .cell-ic, .lg .act-ic';
const isArt = u => /\/assets\/art\//.test(u);

async function open(width, height, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 1024 }), page = await ctx.newPage();
  const net = { asked: [], failed: [], errors: [] };
  page.on('request', q => { if (isArt(q.url())) net.asked.push(q.url().split('/assets/art/')[1]); });
  page.on('response', p => { if (isArt(p.url()) && p.status() >= 400) net.failed.push(`${p.status()} ${p.url().split('/assets/art/')[1]}`); });
  page.on('requestfailed', q => { if (isArt(q.url())) net.failed.push(`failed ${q.url().split('/assets/art/')[1]}`); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) net.errors.push(m.text()); });
  page.on('pageerror', e => net.errors.push('PAGEERROR ' + e.message));
  if (opts.route) await page.route('**/assets/art/**', opts.route);
  const s = { ...save, settings: { ...(save.settings ?? {}), ...(opts.settings ?? {}) } };
  await page.addInitScript(json => { if (!localStorage.getItem('rs_seeded')) { localStorage.setItem('runestone_save_v1', json); localStorage.setItem('rs_seeded', '1'); } }, JSON.stringify(s));
  await page.goto(URL_UNDER_TEST, { waitUntil: opts.waitUntil ?? 'load' }); await page.waitForTimeout(opts.wait ?? 500);
  const js = (code, wait = 120) => page.evaluate(code).then(v => page.waitForTimeout(wait).then(() => v));
  if (opts.wait !== 0) await js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`);
  return { ctx, page, net, js };
}
/** The screens that carry art, as [name, script that opens it]. */
const SCREENS = [
  ['skill header + sidebar', `document.querySelector('[data-view="skill:forestry"]').click()`],
  ['bestiary', `document.querySelector('[data-view="combat"]').click(); document.querySelector('[data-act="ctab"][data-id="bestiary"]').click()`],
  ['bosses', `document.querySelector('[data-act="ctab"][data-id="bosses"]').click()`],
  ['sanctum', `document.querySelector('[data-view="sanctum"]').click()`],
  ['skyport', `document.querySelector('[data-view="skyport"]').click()`],
  ['collection log', `document.querySelector('[data-view="codex"]').click(); document.querySelectorAll('#r-tabs button')[1]?.click()`],
  ['exchange', `document.querySelector('[data-view="exchange"]').click()`],
  ['vault', `document.querySelector('[data-act="rtab"][data-id="vault"]').click()`],
  ['equipment', `document.querySelector('[data-act="rtab"][data-id="gear"]').click()`],
];
/** Scroll every scrolling panel end to end so lazy pictures are asked for, then wait until every picture on a visible panel has arrived. */
const settle = page => page.evaluate(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms)), vis = e => e.checkVisibility({ checkVisibilityCSS: true });
  const scrollers = [...document.querySelectorAll('#stage, #right, #r-right, #side, #r-body *')].filter(e => vis(e) && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
  for (const el of scrollers) { for (let y = 0; y <= el.scrollHeight; y += Math.max(300, el.clientHeight * 0.9)) { el.scrollTop = y; await sleep(45); } el.scrollTop = 0; }
  for (let i = 0; i < 100 && [...document.querySelectorAll('img.pic')].some(p => vis(p) && !p.complete); i++) await sleep(50);
  await sleep(60);
});
const state = page => page.evaluate(SLOTS => { const vis = e => e.checkVisibility({ checkVisibilityCSS: true });
  const pics = [...document.querySelectorAll('img.pic')];
  return { pics: pics.filter(vis).length, loaded: pics.filter(i => vis(i) && i.complete && i.naturalWidth > 0).length, unloaded: pics.filter(i => vis(i) && !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')).slice(0, 5),
    distorted: pics.filter(i => getComputedStyle(i).objectFit !== 'cover').length,
    eagerOk: [...document.querySelectorAll('#r-head img.pic, #r-live img.pic')].every(i => i.loading === 'eager'), lazyOk: [...document.querySelectorAll('#r-body img.pic, #r-right img.pic, #side img.pic')].every(i => i.loading === 'lazy'),
    eager: document.querySelectorAll('#r-head img.pic, #r-live img.pic').length, banners: document.querySelectorAll('.banner').length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    rects: [...document.querySelectorAll(SLOTS)].filter(vis).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10].join('×'); }).join(','),
    places: [...document.querySelectorAll(SLOTS + ', .banner, .card, .mon, .boss, .act, .lg, .vt')].filter(vis).map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(' '); }).join('|') }; }, SLOTS);

for (const [name, [width, height]] of Object.entries(VIEWPORTS)) {
  const r = {};
  // ---- 1. Custom art on: every picture loads, lazily in lists and eagerly in headers; nothing overflows.
  const a = await open(width, height); const on = {};
  const vaultTab = () => a.js(`document.querySelector('[data-act="rtab"][data-id="vault"]').click()`);
  for (const [screen, go] of SCREENS) { if (/vault|equipment/.test(screen) && width < 768) await a.js(`document.querySelector('#r-mob [data-id="right"]').click()`); else if (width < 768) await a.js(`document.querySelector('#r-mob [data-id="stage"]').click()`);
    await a.js(go, 200); await settle(a.page); const st = await state(a.page); on[screen] = st;
    check(st.pics > 0 && st.loaded === st.pics && st.unloaded.length === 0, `${name} · ${screen}: ${st.loaded} of ${st.pics} pictures loaded ${st.unloaded}`);
    check(st.eagerOk && st.lazyOk && st.distorted === 0, `${name} · ${screen}: headers eager, lists lazy, object-fit cover (eager ${st.eagerOk}, lazy ${st.lazyOk}, distorted ${st.distorted})`);
    check(st.overflow <= 0, `${name} · ${screen}: overflows sideways by ${st.overflow}px`); }
  check(on['skill header + sidebar'].eager >= 1 && on.bosses.banners === 10 && on.sanctum.banners === 11, `${name}: skill header picture, 10 boss banners, 11 workshop banners (${on['skill header + sidebar'].eager}, ${on.bosses.banners}, ${on.sanctum.banners})`);
  // a boss fight: the header picture and portrait are eager
  if (width < 768) await a.js(`document.querySelector('#r-mob [data-id="stage"]').click()`);
  await a.js(`document.querySelector('[data-view="combat"]').click(); document.querySelector('[data-act="ctab"][data-id="bosses"]').click()`); await a.js(`document.querySelector('#r-body [data-act="fight"]').click()`, 900);
  const fight = await a.page.evaluate(() => ({ banner: [...document.querySelectorAll('#r-live .cbt.foe .banner img.pic')].map(i => [i.loading, i.complete && i.naturalWidth]), portrait: [...document.querySelectorAll('#r-live .cbt.foe .mon-ic img.pic')].map(i => [i.loading, i.complete && i.naturalWidth]) }));
  check(fight.banner.length === 1 && fight.banner[0][0] === 'eager' && fight.banner[0][1] === 320 && fight.portrait.length === 1 && fight.portrait[0][0] === 'eager' && fight.portrait[0][1] === 128, `${name}: boss fight shows an eager 320-wide header and a 128 portrait (${JSON.stringify(fight)})`);
  // the tick loop keeps time while all this is on screen
  const t0 = await a.page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).tick; }); await a.page.waitForTimeout(3000);
  const t1 = await a.page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).tick; });
  check(t1 - t0 >= 4 && t1 - t0 <= 6, `${name}: ${t1 - t0} ticks in 3 seconds (600 ms loop)`); await a.js(`document.querySelector('[data-act="stop"]')?.click()`);
  r.requests = new Set(a.net.asked).size; r.failed = a.net.failed.length;
  check(a.net.failed.length === 0, `${name}: broken picture requests: ${a.net.failed.slice(0, 5).join(', ')}`);
  check(a.net.errors.length === 0, `${name}: console errors ${a.net.errors.slice(0, 3).join(' | ')}`);

  // ---- 2. Built-In Icons Only: no pictures, no requests, every slot the same size as with art.
  const before = a.net.asked.length;
  await a.js(`document.querySelector('#menu-btn').click()`); await a.js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`);
  const label = await a.page.$eval('#modal [data-act="set"][data-id="art"]', e => e.textContent); await a.js(`document.querySelector('#modal [data-act="set"][data-id="art"]').click()`);
  const label2 = await a.page.$eval('#modal [data-act="set"][data-id="art"]', e => e.textContent); await a.js(`document.querySelector('#modal [data-act="modal-close"]').click()`);
  check(label === 'Custom + Built-In Icons' && label2 === 'Built-In Icons Only', `${name}: Art Style toggle reads "${label}" then "${label2}"`);
  await vaultTab();   // the same right-hand tab as the first pass began on
  for (const [screen, go] of SCREENS) { if (/vault|equipment/.test(screen) && width < 768) await a.js(`document.querySelector('#r-mob [data-id="right"]').click()`); else if (width < 768) await a.js(`document.querySelector('#r-mob [data-id="stage"]').click()`);
    await a.js(go, 200); await settle(a.page); const st = await state(a.page);
    check(st.pics === 0 && st.banners === 0, `${name} · ${screen}: Built-In Icons Only still shows ${st.pics} pictures and ${st.banners} banners`);
    check(st.rects === on[screen].rects, `${name} · ${screen}: slot sizes differ between Custom and Built-In modes`);
    check(st.overflow <= 0, `${name} · ${screen} (built-in): overflows sideways by ${st.overflow}px`); }
  check(a.net.asked.length === before, `${name}: Built-In Icons Only asked for ${a.net.asked.length - before} pictures`);
  // the choice is saved, survives a Quick Save Code round trip, and switching back restores the pictures
  const code = await a.page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); const raw = localStorage.getItem('runestone_save_v1'); return { art: JSON.parse(raw).settings.art, b64: btoa(unescape(encodeURIComponent(raw))) }; });
  await a.js(`document.querySelector('#menu-btn').click()`); await a.js(`document.querySelector('#modal [data-act="menu"][data-id="save"]').click()`); await a.page.fill('#load-text', code.b64); await a.js(`document.querySelector('#modal [data-act="load-go"]').click()`, 300);
  const after = await a.page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')).settings.art; });
  check(code.art === false && after === false, `${name}: the Art Style choice is saved and survives a Quick Save Code (${code.art}, ${after})`);
  await a.js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`); await a.js(`document.querySelector('#menu-btn').click()`); await a.js(`document.querySelector('#modal [data-act="menu"][data-id="settings"]').click()`); await a.js(`document.querySelector('#modal [data-act="set"][data-id="art"]').click()`); await a.js(`document.querySelector('#modal [data-act="modal-close"]').click()`);
  await a.js(SCREENS[0][1], 300); check((await state(a.page)).pics > 0, `${name}: switching back restores the pictures`);
  await a.ctx.close();

  // ---- 3. Nothing moves when pictures arrive: hold every picture back 700 ms and compare the page before and after.
  const slow = await open(width, height, { waitUntil: 'commit', wait: 0, route: async route => { await new Promise(res => setTimeout(res, 700)); await route.continue(); } }); r.shift = {};
  const quiet = async (screen, needPending) => {
    const pending = await slow.page.evaluate(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__cls += e.value; }).observe({ type: 'layout-shift' }); return [...document.querySelectorAll('img.pic')].filter(i => i.checkVisibility({ checkVisibilityCSS: true }) && !i.complete).length; });
    const p0 = (await state(slow.page)).places; await slow.page.waitForTimeout(1600); const s1 = await state(slow.page), cls = await slow.page.evaluate(() => window.__cls);
    r.shift[screen] = cls; if (needPending) check(pending > 0, `${name} · ${screen}: the delay test saw no pending pictures`);
    check(p0 === s1.places && cls === 0, `${name} · ${screen}: layout moved when pictures arrived (layout-shift score ${cls})`); };
  // first paint: skill header, sidebar and (on wide screens) the vault, all waiting for their pictures
  await slow.page.waitForSelector('#r-head .hd-ic'); await slow.page.waitForTimeout(80); await slow.js(`document.querySelector('#modal [data-act="modal-close"]')?.click()`, 40); await quiet('first paint', true);
  for (const [screen, go] of SCREENS.filter(x => /bestiary|bosses|sanctum|vault/.test(x[0]))) { if (/vault/.test(screen) && width < 768) await slow.js(`document.querySelector('#r-mob [data-id="right"]').click()`, 50); else if (width < 768) await slow.js(`document.querySelector('#r-mob [data-id="stage"]').click()`, 50);
    await slow.page.evaluate(go); await slow.page.waitForTimeout(60); await quiet(screen, /bestiary|bosses|sanctum/.test(screen)); }
  await slow.ctx.close();

  // ---- 4. A broken picture falls back to the built-in icon, once.
  const bad = await open(width, height, { route: route => (/skills\/forestry\.|items\/family\/flask\./.test(route.request().url()) ? route.fulfill({ status: 404, body: 'missing' }) : route.continue()) });
  if (width < 768) await bad.js(`document.querySelector('#r-mob [data-id="stage"]').click()`);
  await bad.js(`document.querySelector('[data-view="skill:forestry"]').click()`, 400); await bad.page.waitForTimeout(2600);   // several ticks and repaints
  const fb = await bad.page.evaluate(() => ({ img: document.querySelectorAll('#r-head .hd-ic img.pic').length, icon: !!document.querySelector('#r-head .hd-ic svg.ic')?.checkVisibility(), broken: [...window.__rs.art.broken], side: document.querySelectorAll('[data-view="skill:forestry"] .sk-ic img.pic').length, others: document.querySelectorAll('.sk-ic img.pic').length }));
  const asked = bad.net.asked.filter(u => /skills\/forestry\./.test(u)).length;
  check(fb.img === 0 && fb.icon && fb.side === 0 && fb.others >= 19 && fb.broken.some(u => /skills\/forestry/.test(u)), `${name}: a missing picture shows the built-in icon (${JSON.stringify(fb)})`);
  check(asked >= 1 && asked <= 2 && bad.net.errors.length === 0, `${name}: the missing picture was asked for ${asked} time(s) and raised no script error`);
  await bad.ctx.close();
  out[name] = r; console.log(`${name} ${width}×${height}: ${r.requests} distinct pictures requested, ${r.failed} failed; layout-shift scores ${JSON.stringify(r.shift)}`);
}

// ---- 5. Every file in the manifest: right size, dark frame, no large bright areas (the style bible, measured).
{ const s = await open(1280, 800);
  const lint = await s.page.evaluate(async () => { const { root, files } = window.__rs.art, bad = []; let n = 0;
    for (const f of files) { const img = new Image(); img.src = root + f; try { await img.decode(); } catch { bad.push(f + ' does not decode'); continue; }
      const w = img.naturalWidth, h = img.naturalHeight, wide = f.startsWith('headers/') || f.startsWith('sanctum/'); if (!(wide ? w === 320 && h === 180 : w === 128 && h === 128)) bad.push(`${f} is ${w}×${h}`);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, w, h).data, m = Math.round(Math.min(w, h) * 0.06); let e = 0, en = 0, b = 0, alpha = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; if (px[i + 3] < 250) alpha++; if (l > 0.8) b++; if (x < m || y < m || x >= w - m || y >= h - m) { e += l; en++; } }
      if (e / en > 0.2) bad.push(`${f} has a bright frame (${(e / en).toFixed(2)})`); if (b / (w * h) > 0.12) bad.push(`${f} is ${Math.round(100 * b / (w * h))}% near-white`); if (alpha) bad.push(`${f} has transparent pixels`); n++; }
    return { n, total: files.length, bad }; });
  check(lint.n === lint.total && lint.bad.length === 0, `style bible: ${lint.bad.slice(0, 6).join(' | ')}`);
  check(s.net.failed.length === 0, `manifest files that failed to load: ${s.net.failed.slice(0, 5).join(', ')}`);
  console.log(`style bible: ${lint.n} of ${lint.total} manifest files are the right size with an obsidian frame, no bright areas and no transparency`); await s.ctx.close(); }
console.log(failures ? `${failures} art check(s) failed` : 'all art checks passed (desktop 1920×1080, tablet 820×1180, mobile 390×844)');
await browser.close();
process.exit(failures ? 1 : 0);
