/**
 * Inspection cards: where and when they appear.
 *
 * Anything carrying `data-insp="item:<id>"` or `data-insp="mon:<id>"` can be inspected. One element (#insp) shows the
 * card in one of four ways:
 *   hover  mouse over a trigger         floating popover, never takes clicks, follows the pointer from trigger to trigger
 *   focus  keyboard focus on a trigger  the same popover
 *   pin    click on an info button      the popover stays until Escape, a click elsewhere or the button again
 *   sheet  touch: press and hold a trigger, or tap an info button    bottom sheet over a dimmed page
 * A press-and-hold swallows the click that follows it, so the trigger's normal tap (select, equip, remove) is untouched.
 *
 * The page is re-rendered as strings around this element, so the trigger node is not kept: after every paint `sync()`
 * finds it again (under the pointer, at the focus, or by key), refreshes the card and re-places it.
 */

export interface Box { left: number; top: number; width: number; height: number }
export type Side = 'right' | 'left' | 'below' | 'above';
/** Where a w×h popover goes beside anchor `a` in a vw×vh viewport: the first side with room, then clamped inside the margin. Pure. */
export function place(a: Box, w: number, h: number, vw: number, vh: number, gap = 10, margin = 8): { left: number; top: number; side: Side } {
  const room: Record<Side, number> = { right: vw - margin - (a.left + a.width + gap), left: a.left - gap - margin, below: vh - margin - (a.top + a.height + gap), above: a.top - gap - margin };
  const order: Side[] = ['right', 'left', 'below', 'above'];
  const fits = (s: Side) => (s === 'right' || s === 'left' ? room[s] >= w : room[s] >= h);
  const side = order.find(fits) ?? order.reduce((best, s) => ((s === 'right' || s === 'left' ? room[s] / w : room[s] / h) > (best === 'right' || best === 'left' ? room[best] / w : room[best] / h) ? s : best));
  let left = side === 'right' ? a.left + a.width + gap : side === 'left' ? a.left - gap - w : a.left + a.width / 2 - w / 2;
  let top = side === 'below' ? a.top + a.height + gap : side === 'above' ? a.top - gap - h : a.top - 6;
  left = Math.max(margin, Math.min(left, vw - margin - w));
  top = Math.max(margin, Math.min(top, vh - margin - h));
  return { left: Math.round(left), top: Math.round(top), side };
}

type Mode = 'hover' | 'focus' | 'pin' | 'sheet';
const LONG_PRESS_MS = 450, HOVER_MS = 130, WARM_MS = 350, SHEET_BELOW = 768;

let render: (key: string) => string | null = () => null;
let root: HTMLElement, scrim: HTMLElement;
const st = { key: '', mode: null as Mode | null, anchor: null as Element | null, html: '', x: -1, y: -1, touch: false, opener: null as HTMLElement | null };
let quiet = false, hoverTimer = 0, warmUntil = 0, pressTimer = 0, press: { x: number; y: number } | null = null, swallow = false;

const trigger = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-insp]') : null);
const underPointer = () => (st.x < 0 ? null : trigger(document.elementFromPoint(st.x, st.y)));

function position() {
  if (!st.mode || st.mode === 'sheet' || !st.anchor) return;
  const r = st.anchor.getBoundingClientRect(), b = root.getBoundingClientRect();
  const p = place(r, b.width, b.height, document.documentElement.clientWidth, window.innerHeight);
  root.style.left = p.left + 'px'; root.style.top = p.top + 'px'; root.dataset.side = p.side;
}
function draw(html: string) {
  st.html = html;
  const x = st.mode === 'pin' || st.mode === 'sheet' ? `<button class="mini insp-x" data-act="insp-close" aria-label="Close">×</button>` : '';
  root.innerHTML = `${st.mode === 'sheet' ? '<div class="insp-grip" aria-hidden="true"></div>' : ''}${x}<div class="insp-c">${html}</div>`;
}
function open(key: string, mode: Mode, anchor: Element | null) {
  const html = render(key);
  if (html === null) return close();
  clearTimeout(hoverTimer);
  st.key = key; st.mode = mode; st.anchor = anchor;
  root.className = mode === 'sheet' ? 'bs' : 'pop' + (mode === 'pin' ? ' pin' : '');
  root.setAttribute('role', mode === 'hover' || mode === 'focus' ? 'tooltip' : 'dialog');
  root.style.left = root.style.top = '';
  draw(html);
  root.hidden = false; scrim.hidden = mode !== 'sheet';
  document.body.dataset.inspecting = mode;
  root.setAttribute('aria-label', 'Details: ' + (root.querySelector('.ic-n > b')?.textContent ?? 'item'));
  if (mode === 'sheet') root.setAttribute('aria-modal', 'true'); else root.removeAttribute('aria-modal');
  if (mode === 'sheet' || mode === 'pin') st.opener = anchor instanceof HTMLElement ? anchor : null;
  if (mode === 'sheet') root.querySelector<HTMLElement>('.insp-x')?.focus({ preventScroll: true }); else position();
}
export function close() {
  clearTimeout(hoverTimer);
  if (!st.mode) return;
  const was = st.mode, key = st.key, held = root.contains(document.activeElement);
  st.mode = null; st.key = ''; st.anchor = null; st.html = '';
  root.hidden = true; scrim.hidden = true; root.innerHTML = '';
  delete document.body.dataset.inspecting;
  // Focus goes back to whatever opened the sheet, without that focus opening a card of its own.
  if (was === 'sheet' || (was === 'pin' && held)) {
    // The opener may have been re-rendered since: fall back to the same trigger by key.
    const near = st.opener?.isConnected ? st.opener.closest<HTMLElement>('button, a[href], [tabindex]') : null;
    const to = near ?? [...document.querySelectorAll<HTMLElement>('button[data-insp], [data-insp][tabindex]')].find(e => e.dataset.insp === key && e.checkVisibility());
    if (to) { quiet = true; to.focus({ preventScroll: true }); quiet = false; }
  }
  st.opener = null;
}
/** An info button was pressed: pin the popover beside it, or open the sheet on touch and narrow screens. Pressing it again closes. */
export function toggle(key: string | undefined, el: Element) {
  if (!key) return;
  if (st.key === key && (st.mode === 'pin' || st.mode === 'sheet')) return close();
  open(key, st.touch || window.innerWidth < SHEET_BELOW ? 'sheet' : 'pin', el);
}
export const inspecting = () => ({ key: st.key, mode: st.mode });

/** Call after every paint. Finds the trigger again, drops the card if it is gone, refreshes what it says. */
export function sync() {
  if (!st.mode) return;
  if (st.mode === 'hover') { const el = underPointer(); if (!el || el.dataset.insp !== st.key) return close(); st.anchor = el; }
  else if (st.mode === 'focus') { const el = trigger(document.activeElement); if (!el || el.dataset.insp !== st.key) return close(); st.anchor = el; }
  else if (st.mode === 'pin' && !st.anchor?.isConnected) {
    const el = [...document.querySelectorAll<HTMLElement>('[data-insp]')].find(e => e.dataset.insp === st.key && e.dataset.act === 'insp' && e.checkVisibility());
    if (!el) return close();
    st.anchor = el;
  }
  const html = render(st.key);
  if (html === null) return close();
  if (html !== st.html) draw(html);
  position();
}

function hoverTo(el: HTMLElement | null) {
  clearTimeout(hoverTimer);
  if (st.mode === 'pin' || st.mode === 'sheet') return;
  if (!el) { if (st.mode === 'hover') { close(); warmUntil = performance.now() + WARM_MS; } return; }
  const key = el.dataset.insp!;
  if (st.mode === 'hover') { if (st.key === key) st.anchor = el; else open(key, 'hover', el); return; }
  // Crossing the gap between two tiles closes one card and opens the next at once, so a sweep across a grid reads as one card moving.
  if (performance.now() < warmUntil) return open(key, 'hover', el);
  // A short pause before the first card, so sweeping across a grid does not flicker. The node may have been re-rendered meanwhile.
  hoverTimer = window.setTimeout(() => { const now = underPointer(); if (now && now.dataset.insp === key) open(key, 'hover', now); }, HOVER_MS);
}
const endPress = () => { clearTimeout(pressTimer); press = null; };

export function initInspect(renderCard: (key: string) => string | null) {
  render = renderCard;
  root = document.getElementById('insp')!; scrim = document.getElementById('insp-scrim')!;
  scrim.addEventListener('click', () => close());

  // ---- mouse: hover
  document.addEventListener('pointerover', e => {
    st.touch = e.pointerType !== 'mouse';
    if (st.touch || e.buttons) return;
    st.x = e.clientX; st.y = e.clientY;
    hoverTo(trigger(e.target));
  });
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { st.x = e.clientX; st.y = e.clientY; }
    else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { st.x = st.y = -1; hoverTo(null); });

  // ---- keyboard: focus shows the card (Escape is handled by ui/hotkeys.ts, which closes the topmost layer)
  document.addEventListener('focusin', e => {
    const el = trigger(e.target);
    if (quiet || !el || st.mode === 'pin' || st.mode === 'sheet' || !(e.target as Element).matches(':focus-visible')) return;
    if (st.key !== el.dataset.insp || st.mode !== 'focus') open(el.dataset.insp!, 'focus', el);
  });
  document.addEventListener('focusout', () => { if (st.mode === 'focus') setTimeout(() => { if (st.mode === 'focus' && trigger(document.activeElement)?.dataset.insp !== st.key) close(); }, 0); });

  // ---- touch: press and hold. Also: a press anywhere else dismisses a pinned popover.
  window.addEventListener('pointerdown', e => {
    swallow = false; endPress();
    st.touch = e.pointerType !== 'mouse';
    const el = trigger(e.target);
    if (st.mode === 'pin' && !root.contains(e.target as Node) && !(el && el.dataset.act === 'insp')) close();
    if (st.mode === 'hover' || st.mode === 'focus') close();   // a click is an action: get out of its way
    if (!st.touch || !el || st.mode === 'sheet') return;
    press = { x: e.clientX, y: e.clientY };
    pressTimer = window.setTimeout(() => { press = null; if (!el.isConnected) return; swallow = true; open(el.dataset.insp!, 'sheet', el); }, LONG_PRESS_MS);
  }, true);
  // Lifting the finger after a press-and-hold must not pull focus out of the sheet that just opened.
  window.addEventListener('mousedown', e => { if (st.mode === 'sheet' && !(e.target as Element).closest?.('button, a[href], input, textarea, select, [tabindex]')) e.preventDefault(); }, true);
  window.addEventListener('pointerup', endPress, true);
  window.addEventListener('pointercancel', endPress, true);
  window.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('contextmenu', e => { if (st.touch && trigger(e.target)) e.preventDefault(); });

  // ---- the page moved under the card
  window.addEventListener('scroll', () => { endPress(); if (st.mode === 'hover') close(); else if (st.mode === 'focus' || st.mode === 'pin') position(); }, { capture: true, passive: true });
  window.addEventListener('resize', () => { if (st.mode && st.mode !== 'sheet') close(); });
}
