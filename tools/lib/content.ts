// Load a ContentPack from a folder of exported content files (the developer editor's export), for the calculators.
// Missing files fall back to the shipped ones, so exporting only the changed files is enough.
import fs from 'node:fs';
import path from 'node:path';
import { CONTENT_FILES, type ContentPack } from '../../src/content/schema';
import { shippedPack } from '../../src/content/shipped';

export function packFrom(dir?: string): ContentPack {
  const pack = shippedPack();
  if (!dir) return pack;
  for (const k of CONTENT_FILES) {
    const p = path.join(dir, k + '.json');
    if (fs.existsSync(p)) (pack as unknown as Record<string, unknown>)[k] = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return pack;
}
/** `--content <dir>` from the command line, if given. */
export const contentArg = () => { const i = process.argv.indexOf('--content'); return i > 0 ? process.argv[i + 1] : undefined; };
