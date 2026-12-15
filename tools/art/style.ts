// RuneStone's visual style bible, in one place: the palette, the sizes, the prompt preamble for generated
// illustrations, and the procedural emblem drawings that make up the built-in starter pack.
import { iconPath } from '../../src/ui/icons';

export const PALETTE = { obsidian: '#0F1115', charcoal: '#181B22', slate: '#232833', ink: '#07080B', gold: '#D4AF37', goldLight: '#F3DC8A', cyan: '#38BDF8' };
/** Pixel sizes every asset is stored at. */
export const SIZES = { thumb: [128, 128], header: [320, 180] } as const;
/** Largest file each kind may be. Lists show dozens of thumbnails, so they stay small. */
export const BUDGET = { thumb: 12 * 1024, header: 40 * 1024 };
/** Which size a file takes, from where it lives under public/assets/art/. */
export const kindOf = (rel: string): keyof typeof SIZES => (rel.startsWith('headers/') || rel.startsWith('sanctum/') ? 'header' : 'thumb');

/** Prepended to every illustration prompt so a whole batch comes out as one set. */
export const STYLE_PROMPT = [
  'Dark fantasy game icon in the style of a hand-inked illustration with soft painterly shading.',
  `Backdrop: deep obsidian to charcoal (${PALETTE.obsidian} to ${PALETTE.charcoal}), a faint vignette, nothing else behind the subject.`,
  'One subject, centred, filling about 70% of the frame with breathing room on every side, lit from the upper left.',
  `Crisp dark ink outline with a thin rim light. Accent colours limited to warm runic gold (${PALETTE.gold}) and arcane cyan (${PALETTE.cyan}); every other colour muted and dark.`,
  'No text, no letters, no numbers, no border, no frame, no watermark, no signature, no UI.',
  'Not a photograph, not photorealistic, no white or bright background, no pastel colours, no cartoon or chibi style.',
].join(' ');

// ---------------------------------------------------------------- procedural emblems (the starter pack)
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const rng = (seed: string) => { let a = hash(seed) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const glyph = (id: string, tint: string, x: number, y: number, px: number) => {
  const d = iconPath(id), k = px / 24;
  return `<g transform="translate(${x - px / 2} ${y - px / 2}) scale(${k})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="${d}" stroke="${PALETTE.ink}" stroke-width="4.2" opacity=".9"/>
    <path d="${d}" stroke="${tint}" stroke-width="1.9" fill="${tint}" fill-opacity=".13"/>
    <path d="${d}" stroke="#FFFFFF" stroke-width=".55" opacity=".28" transform="translate(-.35 -.4)"/></g>`;
};
const mote = (x: number, y: number, r: number, c: string, o: number) => `<path d="M${x} ${y - r}l${r * 0.7} ${r}l${-r * 0.7} ${r}l${-r * 0.7} ${-r}z" fill="${c}" opacity="${o}"/>`;

/** A 128×128 emblem: obsidian plate, a glow in the subject's colour, the glyph in ink and tint, and one cyan mote per tier. */
export function thumbSvg(o: { id: string; glyph: string; tint: string; tier?: number; ring?: boolean }): string {
  const r = rng(o.id), motes: string[] = [];
  for (let i = 0; i < (o.tier ?? 0); i++) { const a = Math.PI * (0.18 + 0.64 * (o.tier === 1 ? 0.5 : i / (o.tier! - 1))); motes.push(mote(64 - Math.cos(a) * 48, 66 + Math.sin(a) * 44, 2.6, i % 3 === 2 ? PALETTE.gold : PALETTE.cyan, 0.85)); }
  const dust = Array.from({ length: 7 }, () => `<circle cx="${(14 + r() * 100).toFixed(1)}" cy="${(12 + r() * 70).toFixed(1)}" r="${(0.5 + r() * 0.7).toFixed(2)}" fill="${r() < 0.5 ? PALETTE.cyan : PALETTE.goldLight}" opacity="${(0.12 + r() * 0.25).toFixed(2)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs><radialGradient id="bg" cx="50%" cy="42%" r="78%"><stop offset="0" stop-color="${PALETTE.slate}"/><stop offset=".55" stop-color="${PALETTE.charcoal}"/><stop offset="1" stop-color="${PALETTE.obsidian}"/></radialGradient>
    <radialGradient id="gl"><stop offset="0" stop-color="${o.tint}" stop-opacity=".34"/><stop offset=".6" stop-color="${o.tint}" stop-opacity=".08"/><stop offset="1" stop-color="${o.tint}" stop-opacity="0"/></radialGradient>
    <radialGradient id="vg" cx="50%" cy="50%" r="72%"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>
  <rect width="128" height="128" fill="url(#bg)"/>${dust}
  <ellipse cx="64" cy="60" rx="52" ry="46" fill="url(#gl)"/>
  ${o.ring ? `<circle cx="64" cy="61" r="43" fill="none" stroke="${PALETTE.gold}" stroke-opacity=".22" stroke-width="1" stroke-dasharray="1.5 6.5"/><circle cx="64" cy="61" r="47.5" fill="none" stroke="${PALETTE.cyan}" stroke-opacity=".1" stroke-width=".8"/>` : ''}
  <ellipse cx="64" cy="103" rx="27" ry="4.2" fill="#000" opacity=".5"/><path d="M40 103.5h48" stroke="${PALETTE.gold}" stroke-opacity=".28" stroke-width=".8" stroke-linecap="round"/>
  ${glyph(o.glyph, o.tint, 64, 60, 70)}${motes.join('')}
  <rect width="128" height="128" fill="url(#vg)"/></svg>`;
}

/** A 320×180 header: a dark skyline (spires for bosses, colonnades for workshops, cloud banks for the wings), light from behind, the glyph centred. */
export function headerSvg(o: { id: string; glyph: string; tint: string; scene: 'spires' | 'halls' | 'sky' }): string {
  const r = rng(o.id), W = 320, H = 180; let back = '', mid = '';
  if (o.scene === 'spires') { let d = `M0 ${H}`; for (let x = 0; x <= W; x += 10 + r() * 16) d += `L${x.toFixed(0)} ${(92 + r() * 46 - (Math.abs(x - 160) > 80 ? 26 * r() : 0)).toFixed(0)}`; back = `<path d="${d}L${W} ${H}z" fill="#12151B"/>`;
    let e = `M0 ${H}`; for (let x = 0; x <= W; x += 14 + r() * 22) e += `L${x.toFixed(0)} ${(128 + r() * 30).toFixed(0)}`; mid = `<path d="${e}L${W} ${H}z" fill="#0B0D11"/>`; }
  else if (o.scene === 'halls') { for (let i = 0; i < 9; i++) { const x = 8 + i * 37 + r() * 6, h = 70 + r() * 44, w = 12 + r() * 5; if (Math.abs(x - 152) < 44) continue; back += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="#12151B"/><rect x="${(x - 3).toFixed(0)}" y="${(H - h - 5).toFixed(0)}" width="${(w + 6).toFixed(0)}" height="5" fill="#161A21"/>`; }
    mid = `<path d="M0 152h${W}v28H0z" fill="#0B0D11"/><path d="M0 152h${W}" stroke="${PALETTE.gold}" stroke-opacity=".22"/>`; }
  else { for (let i = 0; i < 7; i++) back += `<ellipse cx="${(r() * W).toFixed(0)}" cy="${(110 + r() * 60).toFixed(0)}" rx="${(46 + r() * 50).toFixed(0)}" ry="${(12 + r() * 12).toFixed(0)}" fill="#12151B" opacity=".9"/>`;
    for (let i = 0; i < 5; i++) mid += `<ellipse cx="${(r() * W).toFixed(0)}" cy="${(150 + r() * 30).toFixed(0)}" rx="${(60 + r() * 50).toFixed(0)}" ry="${(12 + r() * 10).toFixed(0)}" fill="#0B0D11"/>`; }
  const stars = Array.from({ length: 22 }, () => `<circle cx="${(r() * W).toFixed(1)}" cy="${(6 + r() * 84).toFixed(1)}" r="${(0.5 + r() * 0.8).toFixed(2)}" fill="${r() < 0.6 ? PALETTE.cyan : PALETTE.goldLight}" opacity="${(0.15 + r() * 0.4).toFixed(2)}"/>`).join('');
  const rays = Array.from({ length: 9 }, (_x, i) => { const a = -Math.PI / 2 + (i - 4) * 0.3 + (r() - 0.5) * 0.1, len = 150; return `<path d="M160 84L${(160 + Math.cos(a - 0.035) * len).toFixed(1)} ${(84 + Math.sin(a - 0.035) * len).toFixed(1)}L${(160 + Math.cos(a + 0.035) * len).toFixed(1)} ${(84 + Math.sin(a + 0.035) * len).toFixed(1)}z" fill="${i % 2 ? PALETTE.gold : o.tint}" opacity=".05"/>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PALETTE.charcoal}"/><stop offset="1" stop-color="${PALETTE.obsidian}"/></linearGradient>
    <radialGradient id="gl" cx="50%" cy="46%" r="46%"><stop offset="0" stop-color="${o.tint}" stop-opacity=".42"/><stop offset=".55" stop-color="${o.tint}" stop-opacity=".1"/><stop offset="1" stop-color="${o.tint}" stop-opacity="0"/></radialGradient>
    <radialGradient id="vg" cx="50%" cy="50%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>${stars}${rays}<rect width="${W}" height="${H}" fill="url(#gl)"/>${back}${mid}
  <ellipse cx="160" cy="146" rx="44" ry="6" fill="#000" opacity=".55"/>
  ${glyph(o.glyph, o.tint, 160, 86, 104)}
  <rect width="${W}" height="${H}" fill="url(#vg)"/></svg>`;
}
