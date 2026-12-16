# RuneStone V2 (rebuild in progress)

A browser idle RPG inspired by RuneScape 3, being rebuilt on the `rebuild/v2` branch on a data-driven foundation:
every item, tool, resource, recipe, monster, buff, shop and rule lives in `/content` and can be changed without
touching the engine, by hand or with the developer content editor. The finished V1 game is preserved on
`archive/runestone-v1` and stays live from `main` until V2 is approved to replace it.

- **Zero-framework TypeScript.** No runtime dependencies. The game builds to one self-contained `dist/index.html`.
- **Deterministic.** One tick every 600 ms from a seeded RNG stored in the save, so time away is replayed exactly.
- **Same look as V1.** The page shell, styles, icons, art and accessibility helpers are V1's.

Start with `CLAUDE.md` (rules and map) and `docs/` (architecture, skills, tools, items, recipes, gathering, balance,
the editor, saves).

## Quick start

You need [Bun](https://bun.sh) 1.1 or newer.

```sh
bun install
bun run dev          # the game on http://localhost:5173, rebuilt on change
bun run editor       # the developer content editor on http://localhost:5174 (local only, never published)
bun run build        # type-check and bundle the game into dist/
bun run test         # engine tests, content format, generated docs, balance calculator, art files (seconds)
bun run test:browser # headless game and editor checks
```

The browser checks need Node 18+ and Playwright: `bunx playwright install chromium` once, or set `PLAYWRIGHT_MODULE`
and `CHROME_PATH`.

## Deploying

`dist/` is a static site and every path in it is relative (`./manifest.json`, `./icons/…`), so it works at a domain
root or under a sub-path with no configuration. There is no Vite here; the equivalent of `base: "./"` is that
`tools/build.ts` never writes an absolute URL.

- **GitHub Pages.** `.github/workflows/pages.yml` builds, tests and deploys on every push to `main`. In the
  repository's Settings → Pages, set Source to "GitHub Actions" once.
- **Vercel or Netlify.** Install command `bun install`, build command `bun run build`, output directory `dist`.
- **Anything else.** Run `bun run build` and upload the contents of `dist/`.

## Saves

V2 saves under its own key and never touches a V1 save in the same browser (docs/SAVES.md). The Save tab's Quick Save
Code moves a character between devices.

## Artwork

The pictures in `public/assets/art/` and their manifest (`src/ui/artManifest.ts`) are V1's and are reused as they are:
an item, skill or creature shows its picture when one exists and its built-in icon otherwise. V1's art pipeline
(importer, emblem generator, prompt list) is on `archive/runestone-v1` under `tools/art/` and will be restored to V2
when new art is added; `bun run test` already checks that every manifest entry has its file.
