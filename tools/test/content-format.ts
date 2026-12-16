// Content files must be stored exactly as the developer editor exports them (2-space JSON, trailing newline),
// so an exported file always diffs cleanly against the repository. Run: bun tools/test/content-format.ts
import fs from 'node:fs';
import path from 'node:path';
import { CONTENT_FILES } from '../../src/content/schema';

const dir = path.resolve(import.meta.dir, '../../content');
let bad = 0;
for (const f of CONTENT_FILES) {
  const p = path.join(dir, f + '.json'), text = fs.readFileSync(p, 'utf8');
  if (text !== JSON.stringify(JSON.parse(text), null, 2) + '\n') { bad++; console.log(`  FAIL content/${f}.json is not in canonical format (run: bun tools/test/content-format.ts --fix)`); if (process.argv.includes('--fix')) fs.writeFileSync(p, JSON.stringify(JSON.parse(text), null, 2) + '\n'); }
}
const extra = fs.readdirSync(dir).filter(f => f.endsWith('.json') && !CONTENT_FILES.includes(f.replace('.json', '') as never));
if (extra.length) { bad++; console.log(`  FAIL content/ holds files the game does not read: ${extra.join(', ')}`); }
console.log(bad ? `${bad} content format problem(s)` : `all ${CONTENT_FILES.length} content files in canonical format`);
process.exit(bad && !process.argv.includes('--fix') ? 1 : 0);
