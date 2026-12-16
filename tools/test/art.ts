// Every picture the art manifest names must exist on disk, and every path must be relative. Run: bun tools/test/art.ts
import fs from 'node:fs';
import path from 'node:path';
import { allArt, ART_ROOT } from '../../src/ui/artManifest';

const root = path.resolve(import.meta.dir, '../../public');
const files = allArt();
const missing = files.filter(f => !fs.existsSync(path.join(root, ART_ROOT, f)));
const absolute = files.filter(f => f.startsWith('/') || /^[a-z]+:/i.test(f));
for (const m of missing) console.log(`  FAIL missing picture: ${m}`);
for (const a of absolute) console.log(`  FAIL not a relative path: ${a}`);
console.log(missing.length || absolute.length ? 'art check failed' : `all ${files.length} art files present`);
process.exit(missing.length || absolute.length ? 1 : 0);
