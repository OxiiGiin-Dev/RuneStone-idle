// Build and serve the developer content editor. Run: bun run editor   (http://localhost:5174/)
// It is a local tool: it edits a draft in your browser and exports content files to commit. It is not published with the game.
import { buildEditor } from './build';
import { serve } from './serve';

if (!(await buildEditor())) process.exit(1);
const s = serve(Number(process.env.PORT ?? 5174), process.env.HOST ?? '127.0.0.1', 'dist-editor');
console.log(`RuneStone content editor: http://localhost:${s.port}/`);
