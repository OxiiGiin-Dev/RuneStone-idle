// Runs the headless browser checks against freshly built and served copies. Run: bun run test:browser [game|editor]
// Needs Playwright (PLAYWRIGHT_MODULE) and Chrome (CHROME_PATH); see README.
import path from 'node:path';
import { buildEditor } from './build';
import { serve } from './serve';

const ALL = ['game', 'editor'];
const want = process.argv.slice(2).filter(a => !a.startsWith('-'));
if (!(await buildEditor())) process.exit(1);
const game = serve(Number(process.env.PORT ?? 8765), '127.0.0.1');
const editor = serve(8766, '127.0.0.1', 'dist-editor');
let failed = 0;
for (const name of want.length ? want : ALL) {
  console.log(`\n== ${name} ==`);
  const run = Bun.spawn(['node', path.resolve(import.meta.dir, 'browser', name + '.mjs')], { cwd: path.resolve(import.meta.dir, '..'), stdout: 'inherit', stderr: 'inherit',
    env: { ...process.env, RS_URL: `http://127.0.0.1:${game.port}/`, RS_EDITOR_URL: `http://127.0.0.1:${editor.port}/` } });
  if ((await run.exited) !== 0) failed++;
}
game.stop(true); editor.stop(true);
console.log(failed ? `\n${failed} browser check(s) failed` : '\nall browser checks passed');
process.exit(failed ? 1 : 0);
