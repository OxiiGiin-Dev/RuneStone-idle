# Architecture

RuneStone V2 separates **definitions** (what exists: `/content`), **rules of play** (how it behaves: `src/engine`),
and **presentation** (`src/ui`, `src/editor`). Every routine content change is an edit to `/content`.

## Layers

| Layer | Folder | Knows about | Never does |
| --- | --- | --- | --- |
| Content | `content/*.json` | nothing; plain data | contain logic |
| Schema and validation | `src/content/` | the shape of content | read the player's state |
| Engine | `src/engine/` | a `Registry` (validated content) and a `PlayerState` | touch the DOM, the clock or `Math.random` |
| Game UI | `src/ui/` | engine results and content | calculate gameplay numbers itself |
| Developer editor | `src/editor/` | content, validation, engine rate functions | write to GitHub or ship with the game |
| Tools | `tools/` | all of the above | keep their own copies of formulas or values |

Every engine function takes the `Registry` as its first argument, so the same code runs on the shipped content and on
an editor draft.

## Data flow

1. `src/content/shipped.ts` bundles the JSON files into the build.
2. `buildRegistry(pack)` validates them and builds lookup maps; errors throw `ContentError` with every issue listed.
3. `newPlayer` / `deserialize` produce a `PlayerState`.
4. Every 600 ms the UI calls `tick(C, S, sink)`; the engine reports events (XP, level-ups, loot, stops, tokens) into the sink.
5. The UI paints regions from the state and from engine queries (`gatherRates`, `craftBlocker`, `toolStats`…).
6. `serialize` saves; on return, `owedTicks` + `simulateOffline` run the same `tick` for the time away (capped).

## Rebuild stages

| Stage | Scope | State |
| --- | --- | --- |
| 1 | Archive V1, create `rebuild/v2` | Done (archive branch; the archive **tag** could not be pushed from the build environment) |
| 2 | Folder structure, skill registry (29 skills), content schemas and validation, player state, core engine | Done |
| 3 | Developer content editor: items, equipment, recipes, gathering, monsters, skills, shops, buffs, enhancements, rules; validation, balance preview, drafts, import and export | Done |
| 4 | XP and levels, inventory, toolbelt, idle gathering and crafting, Exchange, skill-shop framework, Runic Tokens, save and load, offline progress | Done |
| 5 | Forestry on the durability framework, ten hatchet tiers, Forging recipes, balance | Proposal in content (provisional): ten trees, ten hatchets, ten Forging recipes, bars at the Exchange, the `remainder` rule; Forestry V2 calculator. Awaiting approval; tempering and the Lodge catalog follow it |
| 6–9 | Remaining Gathering skills, Artisan skills, combat and support, integration and release | Not started |

## What is reused from V1

`src/index.html` (page shell and every style), `src/ui/icons.ts`, `a11y.ts`, `hotkeys.ts`, `inspect.ts`,
`src/audio/synth.ts`, the art in `public/assets/art/` and its manifest (`src/ui/artManifest.ts`). V1's engine, data,
interface code and tests are not carried over; they remain on `archive/runestone-v1`.
