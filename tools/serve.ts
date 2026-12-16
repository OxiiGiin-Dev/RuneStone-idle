// Serve dist/ over http. Run: bun run preview   (PORT=4173 by default; HOST=0.0.0.0 to reach it from a phone on the same network)
import path from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.js': 'text/javascript' };
export function serve(port = Number(process.env.PORT ?? 4173), hostname = process.env.HOST ?? '0.0.0.0', folder = 'dist') {
  const dist = path.resolve(import.meta.dir, '..', folder);
  return Bun.serve({ port, hostname, async fetch(req) {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/\/$/, '/index.html');
    const file = path.join(dist, path.normalize(rel));
    if (!file.startsWith(dist)) return new Response('Not found', { status: 404 });
    const f = Bun.file(file);
    return (await f.exists()) ? new Response(f, { headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' } }) : new Response('Not found', { status: 404 });
  } });
}
if (import.meta.main) { const s = serve(); console.log(`RuneStone preview: http://localhost:${s.port}/  (on your network: http://<this computer's IP>:${s.port}/)`); }
