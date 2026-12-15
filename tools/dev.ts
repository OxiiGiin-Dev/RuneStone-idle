// Build, serve and rebuild on change. Run: bun run dev   (http://localhost:5173/, reload the page after a rebuild)
import fs from 'node:fs';
import path from 'node:path';
import { build } from './build';
import { serve } from './serve';

await build(false);
const s = serve(Number(process.env.PORT ?? 5173));
console.log(`RuneStone dev: http://localhost:${s.port}/  (watching src/ and public/; type errors are reported by \`bun run typecheck\` and \`bun run build\`)`);
let timer: ReturnType<typeof setTimeout> | null = null;
for (const dir of ['src', 'public']) fs.watch(path.resolve(import.meta.dir, '..', dir), { recursive: true }, () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { build(false).catch(e => console.error(e)); }, 120);
});
