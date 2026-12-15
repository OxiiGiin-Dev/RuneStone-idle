// Browser-backed image work for the art tools: SVG → WebP, and resize/crop of dropped-in pictures.
// Uses the same Playwright setup as the browser checks (PLAYWRIGHT_MODULE / CHROME_PATH).
import { launch } from '../lib/browser.mjs';

export async function withCanvas<T>(fn: (encode: (src: string, w: number, h: number, quality: number) => Promise<{ bytes: Uint8Array; edge: number; bright: number; sw: number; sh: number }>) => Promise<T>): Promise<T> {
  const browser = await launch(), page = await browser.newPage();
  await page.setContent('<!doctype html><body style="background:#000"></body>');
  /** `src` is a data: URL (SVG or raster). Draws it cover-cropped to w×h, returns WebP bytes plus two style measures:
   *  `edge` = mean luminance (0–1) of the outer 6% frame, `bright` = share of the whole picture brighter than 0.8. */
  const encode = async (src: string, w: number, h: number, quality: number) => {
    const out = await page.evaluate(async ({ src, w, h, quality }) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
      const sw = img.naturalWidth, sh = img.naturalHeight, k = Math.max(w / sw, h / sh), dw = sw * k, dh = sh * k;
      g.fillStyle = '#0F1115'; g.fillRect(0, 0, w, h);   // transparent pictures are flattened onto obsidian, so every file is opaque
      g.imageSmoothingQuality = 'high'; g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const px = g.getImageData(0, 0, w, h).data, m = Math.max(2, Math.round(Math.min(w, h) * 0.06)); let e = 0, n = 0, b = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; if (l > 0.8) b++; if (x < m || y < m || x >= w - m || y >= h - m) { e += l; n++; } }
      return { url: c.toDataURL('image/webp', quality), edge: e / n, bright: b / (w * h), sw, sh };
    }, { src, w, h, quality });
    return { bytes: Uint8Array.from(Buffer.from(out.url.split(',')[1], 'base64')), edge: out.edge, bright: out.bright, sw: out.sw, sh: out.sh };
  };
  try { return await fn(encode); } finally { await browser.close(); }
}
export const svgUrl = (svg: string) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
/** Style-bible limits for any picture, generated or dropped in: a dark frame, and no large bright areas. */
export const STYLE_LIMITS = { edge: 0.2, bright: 0.12 };
