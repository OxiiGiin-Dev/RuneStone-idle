/**
 * Accessibility helpers shared by the interface: finding and remembering focus, keeping Tab inside a dialog, a
 * throttled polite live region, and the WCAG contrast formula. Nothing here reads game state.
 *
 * The page is re-rendered as strings, so a remembered element may have been replaced by the time focus returns to it.
 * `focusKey` is enough of a control's identity (its id, or its data-act and arguments) to find its twin.
 */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** Everything in `root` that Tab would stop at, in order. */
export const focusables = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.checkVisibility({ checkVisibilityCSS: true }));

/** Enough of a control's identity to find it again after its region is re-rendered; null for things that cannot be told apart. */
export function focusKey(el: HTMLElement): string | null {
  if (el.id) return '#' + el.id;
  const d = el.dataset;
  return d.act || d.insp || d.view || d.inp ? [el.tagName, d.act, d.id, d.slot, d.qty, d.skill, d.insp, d.view, d.inp].join('|') : null;
}
/** The control in `root` with the same identity as `key`. */
export const twin = (key: string, root: ParentNode = document) => (key[0] === '#' ? document.getElementById(key.slice(1)) : [...root.querySelectorAll<HTMLElement>(key.split('|')[0])].find(x => focusKey(x) === key && x.checkVisibility()) ?? null);

/** Remember where focus is now. The returned function puts it back (on the same node, or its twin if that node was re-rendered). */
export function rememberFocus(): () => void {
  const el = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null, key = el && focusKey(el);
  return () => { const to = el?.isConnected && el.checkVisibility() ? el : key ? twin(key) : null; to?.focus({ preventScroll: true }); };
}

/** Handle a Tab key press so focus stays inside `root`. Returns true if it took the event. */
export function trapTab(e: KeyboardEvent, root: HTMLElement): boolean {
  if (e.key !== 'Tab') return false;
  const list = focusables(root), at = document.activeElement as HTMLElement | null;
  if (!list.length) { e.preventDefault(); root.focus({ preventScroll: true }); return true; }
  const first = list[0], last = list[list.length - 1], inside = !!at && root.contains(at);
  if (!inside || (e.shiftKey && at === first) || (!e.shiftKey && at === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return true; }
  return false;
}

// ---- polite announcements: a few a minute at most, never per tick
const GAP_MS = 2000, QUEUE = 3;
const waiting: string[] = [];
let lastAt = 0, timer = 0;
export const liveStats = { announced: 0, dropped: 0 };
function flush() {
  timer = 0;
  const el = document.getElementById('live'), text = waiting.shift();
  if (!el || text === undefined) return;
  // Clearing first makes a repeat of the same sentence be read again.
  el.textContent = ''; el.textContent = text; lastAt = performance.now(); liveStats.announced++;
  if (waiting.length) timer = window.setTimeout(flush, GAP_MS);
}
/** Say `text` to screen-reader users without moving focus. Spaced at least two seconds apart; if more than three are waiting the oldest is dropped. */
export function announce(text: string) {
  waiting.push(text);
  while (waiting.length > QUEUE) { waiting.shift(); liveStats.dropped++; }
  if (!timer) timer = window.setTimeout(flush, Math.max(0, GAP_MS - (performance.now() - lastAt)));
}

// ---- contrast (WCAG 2.x relative luminance)
export type RGB = [number, number, number];
export function parseColor(c: string): [number, number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex) { const h = hex[1].length === 3 ? [...hex[1]].map(x => x + x).join('') : hex[1]; return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]; }
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?\s*\)$/.exec(c.trim());
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]] : null;
}
const channel = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const luminance = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
export function contrast(a: RGB, b: RGB) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** `top` painted over `under` at opacity `alpha`. */
export const blend = (top: RGB, under: RGB, alpha: number): RGB => [0, 1, 2].map(i => top[i] * alpha + under[i] * (1 - alpha)) as RGB;
