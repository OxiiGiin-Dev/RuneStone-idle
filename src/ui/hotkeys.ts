/**
 * Keyboard shortcuts: one dispatcher for the whole page.
 *
 *   Escape   always works, on every screen size: it closes the topmost open layer (inspection card, dialog or Game
 *            Menu, slide-over drawer), one layer per press. With nothing open it opens the Game Menu, unless you are typing.
 *   Tab      stays inside the topmost dialog, sheet or drawer while one is open.
 *   hotkeys  single keys for views and quick actions. Desktop widths only, and never while typing in a field, while
 *            Ctrl, Alt or Meta is held, while a dialog is open, on key repeat, or when switched off in Settings.
 *
 * The keys themselves are declared in app.ts (they call its handlers); this module decides when a key press counts.
 */
import { trapTab } from './a11y';

export interface Hotkey {
  id: string;
  /** `KeyboardEvent.key` values, lower case for letters. The first is the one shown on keycaps. */
  keys: string[];
  group: 'Views' | 'Panels' | 'Actions' | 'Menu';
  label: string;
  run: () => void;
}
export interface HotkeyHost {
  keys: Hotkey[];
  /** The Settings switch. */
  enabled: () => boolean;
  /** A dialog (or sheet) is open: single-key shortcuts wait. */
  blocked: () => boolean;
  /** Close the topmost open layer. Returns false if nothing was open. */
  escape: () => boolean;
  /** Escape with nothing open. */
  idleEscape: () => void;
  /** The element Tab should stay inside right now, if any. */
  trap: () => HTMLElement | null;
  /** Called after a shortcut or Escape did something, to repaint. */
  after: () => void;
}

/** Shortcuts are a desktop feature: from this width up. Escape and the Tab trap work at every width. */
export const DESKTOP_MIN = 1024;
export const isDesktop = () => window.innerWidth >= DESKTOP_MIN;

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'repeat' | 'isComposing'>;
type TargetLike = { tagName?: string; isContentEditable?: boolean; closest?: (sel: string) => unknown } | null;
/** True while the user is typing somewhere: a field, a select, or anything editable. */
export function typing(t: TargetLike): boolean {
  if (!t || !t.tagName) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable === true || !!t.closest?.('[contenteditable=""], [contenteditable="true"]');
}
/** True if this key press must not be read as a single-key shortcut. Pure, so it can be tested without a browser. */
export function ignored(e: KeyLike, target: TargetLike): boolean {
  return e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing || typing(target);
}
/** The key as written on a keycap. */
export const keycap = (key: string) => (key === 'escape' ? 'Esc' : key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key);
const norm = (key: string) => (key.length === 1 ? key.toLowerCase() : key);

export function initHotkeys(host: HotkeyHost) {
  const byKey = new Map<string, Hotkey>();
  for (const h of host.keys) for (const k of h.keys) { if (byKey.has(k)) throw new Error(`Hotkey ${k} is bound twice: ${byKey.get(k)!.id} and ${h.id}`); byKey.set(k, h); }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (host.escape()) { e.preventDefault(); e.stopPropagation(); host.after(); }
      else if (!typing(e.target as Element)) { e.preventDefault(); host.idleEscape(); host.after(); }
      return;
    }
    if (e.key === 'Tab') { const root = host.trap(); if (root) trapTab(e, root); return; }
    if (!host.enabled() || !isDesktop() || host.blocked() || ignored(e, e.target as Element)) return;
    const hit = byKey.get(norm(e.key));
    if (!hit) return;
    e.preventDefault();
    hit.run();
    host.after();
  }, true);
}
