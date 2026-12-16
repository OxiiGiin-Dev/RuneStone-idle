// Type-check, bundle the TypeScript into one script, inline it into a single self-contained page, and copy public/ beside it.
// Run: bun run build        (bun tools/build.ts --no-check skips tsc, for the dev watcher)
// Every reference in the output is relative ("./manifest.json", "./icons/…"), so dist/ works from any sub-path:
// GitHub Pages project sites, Vercel, Netlify, or a file opened from disk.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..'), dist = path.join(root, 'dist');

/** The developer content editor: built to dist-editor/, never into dist/, so the published game does not include it. */
export async function buildEditor(): Promise<boolean> {
  const out = await Bun.build({ entrypoints: [path.join(root, 'src/editor/main.ts')], format: 'iife', target: 'browser' });
  if (!out.success) { for (const m of out.logs) console.error(m); return false; }
  const js = (await out.outputs[0].text()).replaceAll('</script', '<\\/script');
  const html = fs.readFileSync(path.join(root, 'src/editor/index.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);
  const dir = path.join(root, 'dist-editor');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  console.log(`dist-editor/index.html ${Math.round(html.length / 1024)} KB (developer tool; not published)`);
  return true;
}
export async function build(check = true): Promise<boolean> {
  if (check) {
    const tsc = Bun.spawnSync(['bunx', 'tsc', '-p', root], { stdout: 'inherit', stderr: 'inherit' });
    if (tsc.exitCode !== 0) return false;
  }
  const out = await Bun.build({ entrypoints: [path.join(root, 'src/main.ts')], format: 'iife', target: 'browser' });
  if (!out.success) { for (const m of out.logs) console.error(m); return false; }
  const js = (await out.outputs[0].text()).replaceAll('</script', '<\\/script');
  const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), html);
  fs.cpSync(path.join(root, 'public'), dist, { recursive: true });
  console.log(`dist/index.html ${Math.round(html.length / 1024)} KB`);
  return true;
}
if (import.meta.main) process.exit((process.argv.includes('--editor') ? await buildEditor() : await build(!process.argv.includes('--no-check'))) ? 0 : 1);
