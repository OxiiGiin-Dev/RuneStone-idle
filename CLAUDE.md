# RuneStone V2 architecture guide

This file is for whoever edits the code next, human or AI. RuneStone V2 is a clean rebuild of the game on the
`rebuild/v2` branch. V1 is preserved, whole, on `archive/runestone-v1` (and `main` until V2 replaces it).
Details live in `docs/`; this page is the map and the rules.

## 1. Ground rules

1. **Content is data.** Every item, tool, resource, recipe, monster, buff, shop, enhancement and global rule is a row
   in `/content/*.json`. The engine (`src/engine/`) names no specific content. Adding or rebalancing content never
   means editing the engine. If a change seems to need an engine edit, add a field to the schema instead.
2. **One source of truth.** The game, the balance calculators (`tools/balance/`), the tests and the developer editor
   all read the same `/content` files through `src/content/`, and all compute rates through `src/engine/`.
   Never copy a formula or a number into a tool, a test or a doc. Docs tables are generated (`bun run docs`).
3. **Validate, don't crash.** `src/content/validate.ts` checks every file (types, ranges, references, unique ids,
   ladders, sources, circular crafting). Content with errors is refused with readable messages: by the tests, by
   the editor and by the game's start-up screen.
4. **Deterministic 600 ms tick.** All randomness is a mulberry32 stream stored in the save (`rand(s)`); the engine
   never calls `Math.random()` or `Date.now()`. Online play and offline catch-up run the same `tick()`.
5. **The engine never touches the DOM.** `src/content/` and `src/engine/` import nothing from `src/ui/` or `src/editor/`.
   The UI only displays what the engine computes.
6. **Saves never corrupt.** V2 saves live under `runestone_save_v2`; V1's key is never written or removed. Loading
   rebuilds the state field by field, so unknown ids are dropped and numbers clamped. An unreadable save is kept as
   a backup, never overwritten silently. Format changes go through `MIGRATIONS` (docs/SAVES.md).
7. **Ids are save keys.** Never rename a shipped id. Disable the row (`"disabled": true`) and add a new one.
8. **No unapproved numbers presented as final.** Rows whose numbers are first drafts carry `"provisional": true`;
   the game tags them. Balance values are approved by the project owner, with the calculator's figures.
9. **`main` is not touched** by V2 work until the owner approves the switch. GitHub Pages deploys only `main`.

## 2. Commands

```sh
bun run dev            # build + serve the game on :5173, rebuild on change
bun run build          # type-check + bundle the game into dist/index.html (what GitHub Pages publishes)
bun run editor         # build + serve the developer content editor on :5174 (dist-editor/, never published)
bun run test           # engine tests, content format, generated docs, gathering calculator, art files
bun run test:browser   # headless game and editor checks (needs PLAYWRIGHT_MODULE and CHROME_PATH)
bun run balance        # the Forestry V2 calculator (--content <dir> for editor exports); balance:gathering for every ladder
bun run docs           # regenerate the content tables in docs/*.md
bun run typecheck
```

## 3. Map

```
content/              the game's definitions (JSON). See docs/ITEMS.md, TOOLS.md, RECIPES.md, GATHERING.md
src/content/          schema.ts (every shape), validate.ts, registry.ts (lookup maps), shipped.ts (bundles /content)
src/engine/           core.ts (rng, XP curve, state, inventory, events), modifiers.ts, gathering.ts (durability action),
                      game.ts (tick and every command), rates.ts (previews and 1→99), offline.ts, save.ts
src/ui/               app.ts (the game interface), icons.ts, a11y.ts, hotkeys.ts, inspect.ts, artManifest.ts
src/editor/           the developer content editor (fields.ts describes every editable registry)
src/index.html        page shell and all game CSS (unchanged from V1); src/editor/index.html the editor's
src/audio/synth.ts    procedural sound
public/               manifest, icons, art (copied into dist/)
tools/                build, serve, dev, editor, docs; test/ (engine, content format, art); balance/; browser/
docs/                 ARCHITECTURE, SKILLS, TOOLS, ITEMS, RECIPES, GATHERING, BALANCE, DEVELOPER_EDITOR, SAVES
```

Dependency direction: `content/schema` ← `content/validate, registry` ← `engine` ← `ui`, `editor`, `tools`.

## 4. How to…

- **Add or change content:** edit `/content/*.json` (or use `bun run editor` and export), then `bun run test`.
  If you added rows that docs tables list, `bun run docs`.
- **Add a field to a definition:** add it to the interface in `src/content/schema.ts` (documented), validate it in
  `validate.ts`, read it in the engine, describe it for the editor in `src/editor/fields.ts`, test it.
- **Add a registry:** a file in `/content`, a key in `ContentPack` and `CONTENT_FILES`, a section in `validate.ts`,
  maps in `registry.ts`, a `Tab` in `src/editor/fields.ts`.
- **Add a modifier key:** `MOD_KEYS` in `schema.ts`; resolution in `engine/modifiers.ts` applies it automatically.
- **Add persistent state:** a field on `PlayerState` with a default in `newPlayer()`, rebuilt in `deserialize()`,
  a round-trip test in `tools/test/engine.ts`. Bump `SAVE_VERSION` with a `MIGRATIONS` entry only if old saves
  need converting.
- **Add a view:** a region function in `src/ui/app.ts`, reusing V1's CSS classes, and a line in
  `tools/browser/game.mjs` so it is measured at every size.

## 5. Stage status

See docs/ARCHITECTURE.md → "Rebuild stages". Today: the foundation, the editor and basic idle gathering and crafting
are built. Forestry and Forging are *preview* skills carrying the Forestry V2 proposal (ten trees, ten hatchets, hatchet
recipes; all provisional until approved); every other skill is *planned*. Do not start Quarrying before Forestry is approved.

## 6. Things that have bitten before

- Editing localStorage and then reloading the game page lets the page save itself on the way out and overwrite the
  edit. Browser tests change storage from another page on the same origin (`withStorage` in tools/browser/game.mjs).
- Repainting a region between `pointerdown` and `click` swallows the click (phones especially); `paint()` waits.
- An item tile inside a box that is not fixed-size lets its 128 px picture overflow. Put pictures in `.act-ic`,
  `.sk-ic`, `.hd-ic`, `.cell-ic` or `.tile` boxes only.
- GitHub tag pushes are refused by this environment's network policy; branches push normally.
