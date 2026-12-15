// Contrast audit that runs inside the page (pass `auditContrast` to page.evaluate).
// For every piece of visible text it works out the colour actually painted (text alpha and every ancestor's opacity
// included) and the colours behind it (solid backgrounds and every stop of a gradient, composited up from the page),
// and reports text under WCAG AA: 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
// It also reports form fields and buttons whose border is under 3:1 against the surface they sit on.
// Exempt, as in WCAG: disabled controls, anything aria-hidden (decoration), and text that is not rendered.
export function auditContrast() {
  const parse = c => { const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)/.exec(c); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, under, a) => [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a));
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const sig = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
  const page = parse(getComputedStyle(document.documentElement).backgroundColor)?.[3] ? parse(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3) : parse(getComputedStyle(document.body).backgroundColor)?.slice(0, 3) ?? [15, 17, 21];
  /** Colours that may be behind `el`'s content, and the opacity its own paint is seen at. */
  const behind = el => {
    const chain = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    let cands = [page], opacity = 1;
    for (const n of chain) { const cs = getComputedStyle(n); opacity *= +cs.opacity;
      const bg = parse(cs.backgroundColor); if (bg && bg[3] > 0) cands = cands.map(c => over(bg, c, bg[3] * opacity));
      if (cs.backgroundImage.includes('gradient')) { const stops = [...cs.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m => parse(m[0])).filter(Boolean);
        if (stops.length) { const next = []; for (const c of cands) for (const st of stops) next.push(over(st, c, st[3] * opacity)); const seen = new Set(); cands = next.filter(c => { const k = hex(c); return seen.has(k) ? false : seen.add(k); }).slice(0, 12); } } }
    return { cands, opacity };
  };
  const exempt = el => !!el.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"], #fx, #fx-banner, .sr-only');
  const text = [], borders = []; let checked = 0, fields = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue.trim()) continue; const el = t.parentElement; if (!el || done.has(el) || /^(SCRIPT|STYLE|OPTION)$/.test(el.tagName)) continue; done.add(el);
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || exempt(el)) continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el), fg = parse(cs.color); if (!fg) continue; checked++;
    const { cands, opacity } = behind(el), px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700), need = large ? 3 : 4.5;
    let worst = Infinity, on = null; for (const c of cands) { const k = ratio(over(fg, c, fg[3] * opacity), c); if (k < worst) { worst = k; on = c; } }
    if (worst < need - 0.005) text.push({ el: sig(el), text: t.nodeValue.trim().slice(0, 28), ratio: +worst.toFixed(2), need, fg: hex(over(fg, on, fg[3] * opacity)), bg: hex(on), px });
  }
  for (const el of document.querySelectorAll('input:not([type=range]):not([type=checkbox]):not([type=file]), select, textarea, .btn, .mini')) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || exempt(el)) continue; fields++;
    const cs = getComputedStyle(el), { cands, opacity } = behind(el.parentElement ?? el), fill = parse(cs.backgroundColor), edge = parse(cs.borderTopColor);
    // a control is found by its border, or failing that by a fill that stands out from the surface
    let worst = Infinity; for (const c of cands) { const b = edge && parseFloat(cs.borderTopWidth) > 0 ? ratio(over(edge, c, edge[3] * opacity), c) : 0, f = fill && fill[3] > 0 ? ratio(over(fill, c, fill[3] * opacity), c) : 0; worst = Math.min(worst, Math.max(b, f)); }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) { const fg = parse(cs.color), bgc = fill && fill[3] > 0 ? cands.map(c => over(fill, c, fill[3] * opacity)) : cands; const k = Math.min(...bgc.map(c => ratio(over(fg, c, fg[3] * opacity), c))); checked++; if (k < 4.495) text.push({ el: sig(el), text: '(field text)', ratio: +k.toFixed(2), need: 4.5, fg: cs.color, bg: hex(bgc[0]) }); }
    if (worst < 2.995) borders.push({ el: sig(el), ratio: +worst.toFixed(2), edge: cs.borderTopColor });
  }
  return { checked, fields, text, borders };
}

/** WCAG contrast ratio of two #rrggbb colours (runs in Node, for the token table). */
export function ratioHex(a, b) {
  const lum = h => { const [r, g, bl] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Controls and pictures without an accessible name, and ARIA states that contradict what is shown. Runs inside the page. */
export function auditAria() {
  const vis = el => el.checkVisibility({ checkVisibilityCSS: true });
  const sig = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '') + (el.dataset.act ? `[${el.dataset.act}${el.dataset.id ? ':' + el.dataset.id : ''}]` : '');
  const shownText = el => { const c = el.cloneNode(true); c.querySelectorAll('[aria-hidden="true"], svg, img').forEach(x => x.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
  const name = el => (el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ') || (el.labels && [...el.labels].map(l => l.textContent).join(' ')) || shownText(el) || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || '').trim();
  const out = { controls: 0, unnamed: [], states: [], images: 0, pressed: 0, selected: 0, expanded: 0 };
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="img"], [role="dialog"], [tabindex="0"]')) {
    if (!vis(el) || el.closest('[aria-hidden="true"]')) continue; out.controls++; if (el.getAttribute('role') === 'img') out.images++;
    if (!name(el)) out.unnamed.push(sig(el));
  }
  for (const el of document.querySelectorAll('[aria-pressed]')) { if (!vis(el)) continue; out.pressed++; const v = el.getAttribute('aria-pressed'); if (v !== 'true' && v !== 'false') out.states.push(`${sig(el)} aria-pressed="${v}"`);
    if (el.matches('.mode, .pchip') && (v === 'true') !== el.classList.contains('on')) out.states.push(`${sig(el)} pressed ${v} but ${el.classList.contains('on') ? 'shown on' : 'shown off'}`);
    if (el.matches('.btn.sw') && /^(On|Off)$/.test(el.textContent.trim()) && (v === 'true') !== (el.textContent.trim() === 'On')) out.states.push(`${sig(el)} pressed ${v} but reads ${el.textContent.trim()}`); }
  for (const list of document.querySelectorAll('[role="tablist"]')) { if (!vis(list)) continue; const tabs = [...list.querySelectorAll('[role="tab"]')]; out.selected += tabs.length;
    if (tabs.filter(t => t.getAttribute('aria-selected') === 'true').length !== 1) out.states.push(`${sig(list)} has ${tabs.filter(t => t.getAttribute('aria-selected') === 'true').length} selected tabs`);
    for (const t of tabs) if ((t.getAttribute('aria-selected') === 'true') !== t.classList.contains('on')) out.states.push(`${sig(t)} aria-selected disagrees with its look`); }
  for (const el of document.querySelectorAll('[aria-expanded]')) { if (!vis(el)) continue; out.expanded++; if (!/^(true|false)$/.test(el.getAttribute('aria-expanded'))) out.states.push(`${sig(el)} aria-expanded="${el.getAttribute('aria-expanded')}"`); }
  for (const el of document.querySelectorAll('.sk.on')) if (vis(el) && el.getAttribute('aria-current') !== 'page') out.states.push(`${sig(el)} is the current view without aria-current`);
  for (const img of document.querySelectorAll('img')) if (vis(img) && !img.hasAttribute('alt')) out.unnamed.push(sig(img) + ' (no alt)');
  for (const d of document.querySelectorAll('[role="dialog"]')) if (vis(d) && d.getAttribute('aria-labelledby') && !document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.trim()) out.states.push(`${sig(d)} is labelled by nothing`);
  return out;
}
