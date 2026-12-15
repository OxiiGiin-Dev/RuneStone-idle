// Reading the art folder: file listing, and image dimensions straight from WebP and PNG headers (no decoder needed).
import fs from 'node:fs';
import path from 'node:path';

export const ART_DIR = path.resolve(import.meta.dir, '../../public/assets/art');
export function listArt(dir = ART_DIR, base = ''): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? listArt(path.join(dir, e.name), base + e.name + '/') : /\.(webp|png)$/i.test(e.name) ? [base + e.name] : [])).sort();
}
export function dimensions(file: string): [number, number] | null {
  const b = fs.readFileSync(file);
  if (b.length > 24 && b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  if (chunk === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  return null;
}
