// Runs the headless browser checks against a freshly served dist/. Run: bun run test:browser [name …]
// Without names it runs them all. Needs Node 18+ and Playwright (see README).
import path from 'node:path';
import { serve } from './serve';

const ALL = ['responsive', 'art', 'inspect', 'a11y', 'menu', 'apothecary', 'skyport', 'ranch', 'trails', 'forestry', 'lodge', 'quarrying', 'juice', 'crawl@desktop', 'crawl@tablet', 'crawl@mobile'];
const want = process.argv.slice(2).filter(a => !a.startsWith('-'));
const server = serve(Number(process.env.PORT ?? 8765), '127.0.0.1');
let failed = 0;
for (const name of want.length ? want : ALL) {
  console.log(`\n== ${name} ==`);
  // name@size runs a check at one of the standard viewports, e.g. crawl@mobile
  const [file, size] = name.split('@');
  const run = Bun.spawn(['node', path.resolve(import.meta.dir, file + '.mjs')], { cwd: path.resolve(import.meta.dir, '..'), stdout: 'inherit', stderr: 'inherit', env: { ...process.env, RS_URL: `http://127.0.0.1:${server.port}/index.html`, ...(size ? { VIEWPORT: size } : {}) } });
  if ((await run.exited) !== 0) failed++;   // (not spawnSync: the preview server above lives in this process)
}
server.stop(true);
console.log(failed ? `\n${failed} browser check(s) failed` : '\nall browser checks passed');
process.exit(failed ? 1 : 0);
