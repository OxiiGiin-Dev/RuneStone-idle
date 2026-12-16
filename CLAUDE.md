# RuneStone architecture guide

This file is for whoever edits the code next, human or AI. It says how the game is built, what must never change,
and where each kind of change goes. `README.md` covers setup, deployment and playtesting.

## 1. Ground rules

These hold for every change. The test suites enforce most of them.

1. **Zero-framework TypeScript, one bundle.** No runtime dependencies. `bun run build` produces a single
   self-contained `dist/index.html`; only `manifest.json` and the icons sit beside it. Every path is relative.
2. **The engine never touches the DOM.** `src/engine/` and `src/data/` import nothing from `src/ui/` or
   `src/audio/`. The engine reports through `ctx.listener` events; the UI decides what to show and play.
3. **Deterministic 600 ms tick.** All game time is counted in ticks. Every random outcome goes through
   `rand(s)` (mulberry32 state in `PlayerState.rng`). Never call `Math.random()` or `Date.now()` in the engine.
   Live play and offline catch-up run the same `tick()`, so the same state and the same number of ticks always give
   the same result.
4. **Saves never break.** `localStorage["runestone_save_v1"]`, `version: 1`, forever. New state gets a default in
   `newPlayer()` and a repair path in `deserialize()`. An old save must load, keep everything it had, and reload
   byte-for-byte identical. See section 7.
5. **Pacing lives in `src/data/pace.ts`.** Level 99 takes 10–21 days (240–504 hours) of a skill's best method, 7–12
   days with a fully built Sanctum, and levels 1–40 take 1.5–3.5 hours. Anything that adds XP must be checked with
   `bun tools/pacing.ts`.
6. **No Exchange flips.** Buying inputs, crafting and selling must never profit. See section 6.
7. **Content is data.** Items, recipes, creatures, abilities, workshops, seeds, clue tiers, sectors and training
   methods are rows in registries. The engine names no specific item, creature or workshop.
8. **Nothing audible or animated during offline catch-up.** `ctx.silent` and `ctx.offline` are true inside
   `simulateOffline()`; `xp` and `fx` events are not emitted then.

## 2. Commands

```sh
bun run dev            # build + serve on :5173 + rebuild on change (no type-check)
bun run build          # tsc (strict) + bundle + inline + copy public/ → dist/
bun run preview        # serve dist/ on :4173
bun run typecheck      # tsc -p .
bun run test           # tools/sim.ts, tools/pacing.ts, the forestry, quarrying and angling balance tools (angling also runtime and progress), then tools/art/check.ts
bun run balance        # Forestry balance calculator with its tables
bun run test:browser   # build, serve, run every headless browser check (or name some: responsive art crawl@mobile …)
bun run art:import     # art-inbox/ → public/assets/art/ (crop, resize, WebP, style check) + manifest sync
bun run art:sync       # rewrite the generated block of src/data/artManifest.ts from the files on disk
bun run art:emblems    # redraw missing starter emblems (--force redraws all, including imported ones)
bun run art:prompts    # docs/ART_PROMPTS.md + docs/art-prompts.jsonl
bun run art:check      # manifest ↔ disk, sizes, budgets, inheritance
```

Browser checks read `PLAYWRIGHT_MODULE` (path to Playwright's `index.mjs` if it is not in `node_modules`) and
`CHROME_PATH` (a Chrome binary to use). They must run against http, which `test:browser` arranges: Chrome sometimes
drops storage when a `file://` page reloads.

## 3. Map of the source

```
src/types.ts          all schemas
src/data/             registries and constants (pure data plus small pure helpers)
src/engine/           state transitions: tick, combat, skilling, subsystems, save/load
src/ui/app.ts         all rendering and input; src/ui/icons.ts the inline SVG icon set
src/audio/synth.ts    Web Audio cues built from oscillators and noise (no audio files)
src/index.html        page shell and all CSS; the bundle replaces /*__BUNDLE__*/
src/main.ts           calls boot()
src/data/rarity.ts       tier and rarity → border frame (pure)
src/ui/hotkeys.ts        keyboard dispatcher: Escape layers, Tab trap, single-key shortcuts and their guards
src/ui/a11y.ts           focus memory, Tab trap, throttled live region, WCAG contrast formula
src/ui/inspect.ts        inspection card controller: hover, focus, pin, bottom sheet, placement
src/ui/inspectCards.ts   what item and creature cards say
src/data/artManifest.ts  picture registry and resolvers (generated block + hand-written rules)
public/               manifest.json, icons/, assets/art/ → copied into dist/
tools/                build.ts, serve.ts, dev.ts, sim.ts, pacing.ts, browser checks, lib/, fixtures/
tools/art/            style.ts (palette, sizes, budgets, prompt preamble, emblem SVG), targets.ts (every slot),
                      render.ts (headless-Chrome canvas), emblems.ts, import.ts, sync.ts, check.ts, prompts.ts
docs/                 generated prompt list
```

Dependency direction: `types` ← `data` ← `engine` ← `ui`. `data` modules may import each other but watch for cycles
that are used at module top level (`content.ts` imports `pace`, `skills`, `realms`, `ranch`, `skyport`, `trails`;
`monsters.ts` must not import `content.ts`).

## 4. `src/types.ts`

One file holds every shape. The ones that matter most:

- **`SkillId`**: the 20 skills. Gathering: forestry, quarrying, angling, farming. Artisan: pyromancy, forging,
  artificing, apothecary, provisioning, runecrafting. Lore: relicLore, soulbinding, aethertech (elite; unlocks at
  Forging, Artificing and Runecrafting 60). Combat: vanguard, might, bulwark, vitality, marksmanship, arcana, bounty.
- **`ItemDefinition`**: `category`, `tab`, `tier`, `value`, optional `equip`, `tool`, `food`, `potion`, `open`
  (loot when opened), `buyable` (the Exchange stocks it), `noSell` (can never be sold).
- **`ActionDefinition`**: one trainable method. `mode` is `gather | forage | excavate | burn | craft | cook | imbue |
  restore | disassemble`; `ticks` is its base duration; `inputs`, `outputs`, `drops`; `group` is the tab it appears
  under; `chain` lists, per input, the actions that can make that input (see the Apothecary workflow).
- **`CombatEntity`**: a creature or boss: level, AC, HP, attack, saves, `drops`, `realm`, `family`, optional `boss`
  phases and specials.
- **`StatMods`**: the single additive bag of modifiers (to hit, damage, AC, resistances, XP percentages, per-skill
  speed and proc chances, save chances). Every bonus in the game is expressed as `StatMods`. A new kind of bonus is
  a new key here plus its name in `MOD_KEYS` in `engine/core.ts`.
- **`PlayerState`**: the whole save. Sub-states by system: `skills`, `vault`, `equipment`, `toolbelt`, `activity`,
  `combat` (settings, Revolution bar, `drill`), `bountyTask`, `relics`, `familiar`, `augments`/`charge`/`machine`
  (Aethertech), `sanctum`, `ranch` (crop plots and creature pens), `trails`,
  `sky` (Skyport), `log`/`capes` (Codex), `settings`, `playerName`, `stats`, `view`.
- **`GameEvent`**: what the engine tells the UI: `log`, `toast`, `levelup`, `stopped`, `death`, `teleport`,
  `completionist`, and the feedback cues `xp` and `fx`.

IDs are plain strings (`ItemId`, `ActionId`, `MonsterId`…). They are save keys: never rename one that has shipped.

## 5. The tick engine

`src/engine/core.ts` holds the foundations: `TICK_MS = 600`, `XP_TABLE` (the RS3 curve), `rand`/`randInt`/`rollDice`,
`ctx`, `addItem`/`removeItem`/`count`, `collectMods`, `addXp`, `maxHp`, `combatLevel`, `newPlayer`.

`tick(s)` in `src/engine/game.ts` advances one tick, in this order:

1. timers: buffs, Warmth, Felling/Vein surge, familiar (renewing from pouches), the Aetheric machine;
2. every 50 ticks `checkCapes`; then `sanctumRun(s, 1)`, which also drives `skyRun` (voyage clocks, crew injuries,
   voyage board) and, once per 600 ticks, workshop production, worker upkeep and `ranchPeriod` (crops and pens);
3. if something is running: `scrimTick` (pocket scrimshaw charge) and `aetherTick` (charge drain, Item XP);
4. `combatTick` if fighting, otherwise HP regeneration and `skillTick`.

`simulateOffline(s, awayMs)` runs `tick()` up to `offlineCapTicks(s)` times (12 hours; the Command Hall raises it
to 24) with `ctx.silent = ctx.offline = true`. If the activity stops early, the remaining timers are advanced in
bulk (`sanctumRun(s, rest)` and friends), which must give the same result as ticking one at a time. It returns an
`OfflineSummary` for the Welcome Back dialog.

The UI loop (`loop()` in `ui/app.ts`, every 100 ms) accumulates wall time and calls `tick()` once per 600 ms. If the
tab slept more than 30 seconds it calls `simulateOffline()` instead.

**Determinism checklist**

- Random rolls only through `rand(s)`, and only inside ticks or player commands.
- Engine code must not read the DOM, the clock, or UI state.
- `serialize()` output is compared as a string in tests, so **key order matters**: `deserialize()` must build each
  sub-object with its keys in the same order as `newPlayer()`.
- Anything that grants items on load must use `addItem` (it also writes the Collection Log) and must be guarded so
  it happens once.
- Real-time systems (crops, creatures, voyages, workshop output) count ticks on the Sanctum clock. They never use
  timestamps.

## 6. Pacing and economy: `src/data/pace.ts`

- `PACE` gives bank-standing XP per hour by level for the `gathering` and `artisan` curves as `[level, XP/hr]` knots;
  `targetRate(kind, level)` interpolates.
- `FAMILY` maps each family of methods to a curve and a share of it. Keys are `skill:mode` for gathering, burning,
  cooking and imbuing, and `skill:Group` for crafts (see `familyKey`).
- **The pacing pass** at the end of the main block of `content.ts` overwrites every action's `xp` with
  `targetRate × share ÷ actions per hour` at the action's own level. Tick timers are never changed by pacing.
  **Recipes registered after that pass keep the XP you typed**, so give them an on-curve value by hand (see the
  specialty brews, compost and sigils for examples) and run `bun tools/pacing.ts`.
- There is no early-level multiplier (Fresh Start was removed; `deserialize` drops its legacy fields). XP per action is
  `base × (global + milestone)`, so previews and ticks agree 1:1. Every skill's 25/50/75 milestone adds
  `MILESTONE_XP_PCT` (4%).
- Combat: `combatXpPerHp(level)` per point of damage, bosses half as much again; Bounty Hunting is `bountyXpPerHp`
  times the creature's HP per on-contract kill.
- **No Training Modes.** They were removed in Phase 20: every task runs one way, on- and offline alike, and the pace
  curve is tuned on that. Felling Focus and Vein Surges (`seizeSurge` in `engine/skilling.ts`) are the only active
  procs. `deserialize()` strips `trainingMode`/`flow`/`inTheZone`/sunk stats and refunds Runic Catalysts at
  `CATALYST_REFUND` GC each. Do not reintroduce a mode switcher.
- **Forestry.** Felling Focus is rolled per swing (`perSwing` in `data/opportunities.ts`, `rollOpportunity` in `engine/skilling.ts`); its 1/35 chance is derived by `tools/balance/forestry.ts`. Change it only with the calculator. The chop-chance bonus has a split cap: pool at most 56, a tempered hatchet adds its 4 (60), and the Lodge's permanent points (Keen Edge, Swift Felling: `forestryChancePct`, up to 7.5) are added after both caps (`bonusTotal`/`effectiveChance` in `data/forestry.ts`, the only place the rule lives). Removed Lodge upgrades go in `RETIRED_UPGRADES` and are refunded on load. Details in `docs/FORESTRY.md`.
- **Running task UI.** The sticky top bar (`rBanner`) is the only progress bar and Stop for a skill task; the running
  card gets `.act.on` and a "Running" badge. Do not add a second status card in `#r-live`.
- All percentage bonuses are **additive** with each other (`xpMultiplier` and `xpFactor` in `core.ts`).

**Economy rules** (asserted by `tools/sim.ts`):

- A crafted item's `value` is `floor(inputs × 1.06)` (`CRAFT_MARKUP`); the Exchange sells at `ceil(value × 1.3)`
  (`BUY_MARKUP`) and buys at `value`. The worst sell/buy ratio across every recipe must stay at or below 1.
- Double-action procs pay double XP; only gathering doubles the goods.
- Things that are multiplied by bonuses or handed out by the game are `noSell`: runes (except Blank Runestones),
  Ward Scrolls, Charge Cells, unchecked creatures, clues, caskets, Fortunate items, mega-rares, sigils,
  Superior gear. Skyport trade goods are never stocked by the Exchange.
- Every Aetheric component is worth 1 GC, so disassembly cannot return more than the goods were worth.
- Gathering tools (`GATHERING_TOOL_SLOTS`) are crafted, never bought: `canBuy()` filters the Exchange stock and `buy()`
  rejects them whatever `buyable` says. Players may still sell them. The starting kit in `newPlayer()` is the only exception.

**Forestry** (`src/data/forestry.ts`, `docs/FORESTRY.md`) does not use `actionSpeed`: a chop action (`def.chop`) attempts
every 4 ticks and succeeds with `effectiveChance(rawChance(c, π, power, level), B)`. Each tree's `π` in `TIMBERS` is a
calibration constant; the pacing pass prices chop XP from `1500 × π`. Speed mods become chop-chance points (`chopBonus`).
Grove timers live in `gather.forestry.groves` and run on every tick (`forestryTick`). Check any change with
`bun run balance`, which must agree with `ratesFor` to rounding error.

**Quarrying** (`src/data/quarrying.ts`, `docs/QUARRYING.md`) is a damage race: a swing every 4 ticks deals `resist(L + roll) ×
penetration × crit × (1 + (speed + damage)/100)` to the rock (`mineTick`); an ore breaks at the rock's durability, one a swing at most.
Durability and XP per ore are derived in `content.ts` from `MINE_SPECS` (never typed). Stamina (Winded at 0, half damage, never stops),
Catch Breath (`breathCd`, saved), Vein Surges per swing (`veinMult`; a seized one makes the next swing a Surge Strike, `surgeStrikeMult`),
Geode Beds (`openOne` containers) and Coal Shafts live there too. `tools/balance/quarrying.ts` is the source of truth; change a number only
with it and keep `bun tools/sim.ts`'s Quarrying section green. Speed bonuses count at `QUARRY.speedConv` (1.0) as mining damage; the old 168-hour optimized floor is a reference, not a limit.

**Runic Tokens and skill shops.** `S.runic = {tokens, earned, ticks, rng}` (own mulberry32 stream, so `s.rng` is untouched). `tokenTick`
(`engine/tokens.ts`) runs after `tickWorld` only when `trainingTick(s)` is true (an activity exists, not a resting Quarrying one): a roll
every 100 ticks with p = 1 − e^(−60/7200) (0.83%, about 1 token per 2 h; constants in `data/tokens.ts`). Passive clocks earn nothing; offline
runs the same `tick()`. Tokens are not items: no sale, purchase or crafting. Shops live in `data/shops.ts` (`RANK_COSTS`, `SHOPS`,
`shopMods`), purchases in `buyUpgrade` (atomic, validated, no respec); ranks are `S.shop[upgradeId]`, and `collectMods` adds `shopMods`.
Forestry's Forester's Lodge, Quarrying's Stonewright's Hall and Angling's Tidekeeper's Guild exist; a skill with a shop has no 25/50/75 milestones (`SHOP_SKILLS`). Other skills add a catalog, not code.

**Angling** (`src/data/angling.ts`, `src/engine/angling.ts`, `docs/ANGLING.md`) is a cast → bite → land model: a cast every 4 ticks (`castTick`), a bite roll (spot base 0.5, bait, Patient Lure, Trolling Rig), which fish (20% of bites are the spot's lower fish, less with a Trolling Rig), and a landing roll `slip(W, S) / (1 + (F/P)^2)`; a Steady Rig gives a lost fish a second roll. The formulas live in `data/angling.ts` and are shared by the engine, the previews (`anglingRates`) and the XP pricing (`buildSpots`); `tools/balance/angling.ts` is the independent calculator and `tools/balance/angling-runtime.ts` measures real ticks against it and `tools/balance/angling-progress.ts` reports 1→99 hours for six profiles from the live engine (all three run in `bun run test`). Change a number only with the calculator, and keep the runtime check green. Feeding Frenzy is rolled only on a *free* cast (no Frenzy running or waiting to be seized), so one can never begin inside another; it is never saved. Tackle Rigging: `toolbelt.rig` (one slot, `ToolSlot 'rig'`, not a gathering tool slot) holds a rig item `rig_<family>_<tier>`; a rig works at the best tier the rod or harpoon in use allows (`RIG_TOOL_LEVEL` 30/54/72); a rig is reusable and swappable (`equip` / `unequipRig`), crafting a tier consumes the rig below it from the vault (take it off the belt first). Tide Pearls (base XP ÷ 130,000 per landed fish at level 35+ spots, never changed by any bonus; 300 GC nominal), rigs and Message/Prize items are `noSell`. The 11 Prize catches are Collection Log entries and so count toward the Trimmed Completionist Cape.

**Gathering enhancement systems (design direction, 16 Dec 2026; Heartwood tempering and Angling's Tackle Rigging are live, the rest provisional).** Each gathering
skill gets its own way to enhance its equipment, separate from its 12-upgrade Runic Token shop. Only the two metal tools are tempered:

| Skill | Enhancement | Status |
| --- | --- | --- |
| Forestry (hatchets) | Heartwood tempering | Live (`FORESTRY.temper`) |
| Quarrying (pickaxes) | Heartwood tempering | Live (`QUARRY.temper`) |
| Angling | Tackle Rigging: one interchangeable rig slot, four rig families with three tiers each, built from Tide Pearls | Live (`data/angling.ts` `RIGS`, `engine/angling.ts`) |
| Farming | Soil Cultivation: permanently improve crop plots with rare harvest materials | Provisional |
| Leyweaving (Divination) | Focus Attunement: enhance magical focuses with resonance materials | Provisional |
| Relic Lore (Archaeology) | Restoration Expertise: better preservation, restoration and discoveries | Provisional |
| Beastcraft (Hunter) | Trap Imbuement: enhance traps and tracking gear with rare creature materials | Provisional |

Rules for every redesign that adds one:

- Each skill has its own identity and its own rare enhancement materials; do not extend Heartwood tempering to other skills.
- Enhancements must help idle and offline play, not only active play.
- Keep them separate from the 12 permanent shop upgrades: no shared currency, keys or catalog.
- Enhancements are crafted with the appropriate Artisan skill.
- Reward min/max players without slowing casual idle progression.
- Exact bonuses, costs and drop rates are decided, with a calculator, during that skill's redesign.

## 7. Saves and migration

`serialize(s)` is `JSON.stringify`. `deserialize(json)` in `engine/game.ts` starts from `newPlayer()` and copies each
field across with validation, so unknown ids are dropped and missing fields take defaults. `toBase64()` and
`fromSaveText()` wrap the same JSON for the Quick Save Code.

Adding persistent state:

1. Add the field to `PlayerState` with a doc comment.
2. Give it a default in `newPlayer()`.
3. Rebuild it in `deserialize()` with the same key order, clamping every number and checking every id against its
   registry.
4. If old saves should receive something (a starter pack, a seeded level), grant it once, guarded by a flag or by the
   absence of the new field, and push a line to `migrationNotes` so the player is told.
5. Add a migration check to `tools/sim.ts`: load `tools/fixtures/save_boss.json` with the field deleted, assert what
   was kept and granted, and assert `serialize(deserialize(serialize(x))) === serialize(x)`.

`tools/fixtures/*.json` are frozen saves from an early build. Do not regenerate them: being old is their job.

Migrations so far worth knowing: a save from before the Forestry rebuild (no `gather`) gets the Skillcape of Forestry once if it is already 99;
a save from before the Quarrying rebuild (no `breathCd`) gets the Skillcape of Quarrying once if it is already 99, and a mining task keeps its
share of the ore (`dmg = progress / legacyTicks × durability`); Farming XP is seeded from Apothecary XP for saves written before Farming existed;
crop plots are never removed once open; the Skyport opens on load if its gate and Dockyard are already met.

## 8. Registries

| File | Registry | A row is | Notes |
| --- | --- | --- | --- |
| `data/skills.ts` | `SKILL_LIST` | a skill | `category` decides the sidebar section; `unlock` gates an elite skill |
| `data/content.ts` | `METALS`, `TIMBERS`, `HERBS`, `FISH`, `RUNES`, … → `ITEMS`, `ACTIONS` | a material tier | tier tables expand into items and recipes; `crafted()` derives value from inputs |
| `data/content.ts` | `BUFFS`, `POTION_FAMILIES`, `FEASTS`, `MILESTONES`, `RELIC_POWERS`, `FAMILIARS`, `PERKS`, `REWARDS` | a buff, relic, familiar, gizmo perk, Bounty reward | potions in one family do not stack |
| `data/realms.ts` | `REALMS`, `FAMILIES`, `STAT_CURVE`, `ROSTER`, `BOSS_ROWS`, `SUPERIOR` | a creature or boss | `data/monsters.ts` expands rows into `CombatEntity`; adding a creature is one row |
| `data/abilities.ts` | `ABILITY_LIST` | a Revolution-bar ability | effects are declarative lists |
| `data/pace.ts` | `PACE`, `FAMILY`, `FOCUS`, `SINK` | a pace curve or share | section 6 |
| `data/sanctum.ts` | `BUILDINGS`, `WORKERS` | a workshop: gates per tier, bill of materials, `mods`, `fx` | the engine reads effects through `fx(s, key, skill?)`; no engine code names a building |
| `data/ranch.ts` | `SEEDS`, `PLOTS` (`PLOT_LEVELS`), `COMPOST`, `SPECIES`, `TRAITS`, `RANCH_SHOP` | a seed, a creature species | crop plots belong to Farming; pens to the Sanctum's Ranch |
| `data/trails.ts` | `TRAIL_TIERS`, `FORTUNATE`, `MEGA`, `SIGILS`, `TRAIL_SHOP` | a clue tier, a reward | steps are rolled from the live registries |
| `data/skyport.ts` | `SECTORS`, `ROLES`, `TRAITS3`, `PARTS`, `SCRIMS`, `SUPERIOR_SETS`, `BLUEPRINTS` | a sector, crew role, ship part, scrimshaw | voyage clocks are ticks; outcomes are one seeded roll on collection |
| `data/codex.ts` | `BESTIARY`, `LOG_TABS`, `LOG_REQUIRED`, `BLESSING` | derived, not hand-written | new items join the Collection Log by being added to a tab's entry list |
| `engine/titles.ts` | `TITLES` | a title and its unlock test | |

### `StatMods` and `collectMods`

`collectMods(s)` in `core.ts` sums every source into one bag: worn gear, active buffs, slotted Relic Powers, earned
milestones, the familiar, `sanctumMods`, `ranchMods`, `trailMods`, `skyMods` (the pocket scrimshaw, only while it is
on, charged and doing its kind of work), the Completionist Blessing and gizmo perks.
Anything that changes a number in play should arrive through this bag, not through a special case in the engine.

## 9. Systems in brief

- **Skilling** (`engine/skilling.ts`): `startAction`, `skillTick`, `complete`. `actionSpeed` applies tool tier, level
  and speed mods; `ratesFor(s, def, mode?)` is the hourly preview the UI and the pacing harness both use.
- **Apothecary workflow.** Three recipe groups: `Wash` (grimy herb → herb), `Infuse` (herb + Vial of Water, or three
  herbs + a Flask of Water from level 30 → unfinished infusion), `Mix` (infusion + secondary → potion). `stepFor()`
  returns the step a running batch should do now, so starting a Mix from grimy herbs washes and infuses by itself,
  live and offline. `chainBlocker()` names what the batch is missing, checking every input (a flask that needs a dose of
  another potion does not start unless that dose can be had); `chainRates()` rates the whole
  workflow. No potion recipe may take a herb directly.
- **Farming.** Herb beds are `forage` actions that yield grimy herbs. Crop plots (`ranch.plots`) open at
  `PLOTS[i].level` (1/1/18/40/65/88), each with its own yield, blight and seed-return bonus (`blightChance(i)`,
  `harvest()` in `engine/ranch.ts`), and grow on the Sanctum clock in six-minute steps; harvesting pays Farming XP.
  `COMPOST` has three grades (index 0 is none).
- **Combat** (`engine/combat.ts`): `1d20 + proficiency + modifier + weapon bonus` against AC, the combat triangle
  (advantage for the favoured style), the Revolution bar, boss phases and telegraphed specials with saving throws,
  auto-eat and auto-consume, Bounty contracts, Superior Elites.
- **Aethertech** (`engine/aether.ts`): disassembly rolls, augments keyed by item type, Item XP, gizmo perks,
  Aetheric Charge, siphoning (tapering while away), the background machine.
- **Runic Sanctum** (`engine/sanctum.ts`): `plan()` and `upgrade()` check gates and materials; `sanctumRun()` is the
  shared clock for production, the Ranch and the Skyport.
- **Treasure Trails** (`engine/trails.ts`): `rollStep`, `trailProgress` (called from kills and finished actions),
  `openCasket`.
- **Astral Skyport** (`engine/skyport.ts`): `launch`, `collect` (one roll against `successPct`), crew ranks and
  injuries, ship parts, `carve` and `makeSuperior`.
- **Codex** (`engine/codex.ts`): Collection Log counters, `backfillLog` for old saves, `capeProgress`/`checkCapes`.

## 10. The interface

`src/ui/app.ts` is deliberately plain:

- **Regions.** `REGIONS` maps a selector to a function that returns an HTML string. `paint()` re-renders a region
  only when its string changed. A region is not repainted while a field inside it has focus, or between a press and
  its click (`pointerDown`, with a short hold after `pointerup` so touch clicks land on the node that was pressed).
- **Input.** One delegated click listener looks up `data-act` in `handlers` (each gets `(dataset, element)`), then
  repaints. Inputs use `data-inp` and `onInput`. Dialogs go through `openModal(html, kind)`.
- **State.** `S` is the `PlayerState`; `ui` holds view state that is not saved (open tab, drawer, selection).
- **Feedback.** `float`, `flushFx`, `flash` and `celebrate` turn `xp` and `fx` events into XP drops, hitsplats and
  banners; `play()` in `audio/synth.ts` makes the sounds. Both are skipped during catch-up.
- **Test hook.** `window.__rs` exposes audio and FX counters for the browser checks.

### Responsive layout

All CSS is in `src/index.html`; the responsive block at the end documents itself. The UI sets two attributes on
`<body>` and CSS does the rest:

| Width | Layout | Driven by |
| --- | --- | --- |
| ≥ 1440 px | three columns, app capped at 2560 px, stage content capped at 1480 px | CSS only |
| 1024–1439 px | three compact columns | CSS only |
| 768–1023 px | one column; `#side` and `#right` are slide-over drawers | `body[data-drawer="side" \| "right"]`, opened by the `.nav-t` buttons in the top bar, closed by `#scrim`, Esc, or navigating |
| < 768 px | status strip, one panel at a time, bottom bar | `body[data-mob="side" \| "stage" \| "right" \| "hub"]`, set by `#r-mob`; `hub` shows the Sanctum, Skyport, Codex and Exchange entries; More opens the Game Menu |

Rules to keep when adding UI:

- On touch layouts (`max-width: 1023px` or `pointer: coarse`) every control is at least 44 × 44 px and text fields
  use 16 px type (smaller makes iOS zoom the page).
- Fixed bars pad with `env(safe-area-inset-*)`; the viewport meta tag carries `viewport-fit=cover`.
- Nothing may make the page scroll sideways. Rows that can grow (`.barrow`, `.setrow`, `.rowb`) wrap.
- New grids should use `.grid` (it collapses to one column on phones) rather than fixed column counts.
- `bun run test:browser responsive` measures all of this on every view, tab and dialog at six sizes; run it after
  any layout change.

### Custom art

`src/data/artManifest.ts` maps ids to files under `public/assets/art/` (`ART_ROOT = './assets/art/'`, always
relative). The block between `// <art:generated>` and `// </art:generated>` is rewritten by `tools/art/sync.ts` from
the files on disk; do not edit it by hand. Resolvers return a URL or `null`:

| Resolver | Order |
| --- | --- |
| `itemArt(item)` | `items/<id>` → `items/tier/<icon>_t<tier>` → `items/family/<icon>` → `null` |
| `entityArt(mon)` | `entities/<id>` → `entities/family/<family>` → `null` |
| `skillArt`, `headerArt(bossId)`, `sanctumArt(buildingId)`, `wingArt` | direct lookup → `null` |

An item's family is its built-in glyph id (`item.icon`), so new items inherit art with no manifest change.
`TIERED_FAMILIES` lists the families that get one emblem per tier.

In `ui/app.ts`, `pic(src, eager, kind, cls)` returns an `<img class="pic">` or `''`, and is always placed *after*
the built-in icon inside a fixed-size, `position: relative` box (`.tile`, `.sk-ic`, `.hd-ic`, `.mon-ic`, `.act-ic`,
`.cell-ic`). The picture is absolutely positioned over the icon with `object-fit: cover`, so:

- the slot's size never depends on the picture (no layout shift, and Built-In Icons Only has identical geometry);
- the icon is already there if the picture is slow, missing or broken.

`banner(src, fallback, eager)` is the wide strip on boss and Sanctum cards (`aspect-ratio: 8 / 3`, at most 420 px
wide); it is omitted entirely when art is off. Rules:

- `loading="lazy"` everywhere except the view header (`#r-head`) and the fight (`#r-live`), which are eager.
- Regions are re-rendered as strings, so there is no per-image `onerror` attribute. One capture-phase `error`
  listener on `document` removes a failed `<img>` and adds its URL to `artBad`; `pic()` skips those URLs from then on.
- `settings.art` (default `true`; `g.art !== false` in `deserialize`) is display-only. The engine never reads it.
- Art never goes in the bundle. `dist/index.html` must stay free of image data; pictures are separate cached files.
- Every file must pass the style bible: obsidian frame (mean edge luminance ≤ 0.2), near-white area ≤ 12%, opaque,
  exact stored size (128×128 or 320×180), inside its byte budget. `import.ts`, `check.ts` and `tools/art.mjs` enforce it.
- `window.__rs.art = { root, files, broken }` is the test hook.

### Tier and rarity frames

`data/rarity.ts` is pure: `rarityOf(item)` → `common | uncommon | rare | pinnacle | mythic | trophy`,
`frameOf(item, augmented)` → one of `FRAMES` (`slate, verdigris, bronze, cyan, gold, pinnacle, mythic`), and
`rarityLabel(item)` for the word on a card (ordinary goods are named by tier band, "High tier", because a tier 6 stew is
not rare; only things rare in themselves say "Rare", "Mythic", "First-Age" or "Boss Trophy"). Nothing is saved.

In `app.ts`, `rim(item)` returns the `fr-<frame>` class and `badges(id)` the corner badges (`.bdg.aug` "Lv.N" from
`S.augments`, `.bdg.dye` from `S.trails.dye`). `tile()` and the equipment and toolbelt cells use both. In the CSS a
frame only sets two variables, `--fr` (border colour) and `--rim` (inset shadow):

- on `.tile` the rim is painted by `::before` with `z-index: 1`, because the picture covers an inset shadow on the tile
  itself; quantity and badges sit at `z-index: 2`;
- boss portraits and banners draw the frame with `::after`;
- `body[data-tiers="off"]` (the existing `settings.tierBorders`) resets both variables. No new setting, no save change.

Keep it restrained: borders and inset rims only, no outer glow, no saturated fills. `tools/inspect.mjs` checks the
painted colours against the palette.

### Inspection cards

Anything with `data-insp="item:<id>"`, `data-insp="mon:<id>"` or `data-insp="mon:<id>:open"` can be inspected.
`ui/inspect.ts` owns one element, `#insp` (plus `#insp-scrim`), outside every paint region, and shows it in four modes:

| Mode | Opened by | Behaviour |
| --- | --- | --- |
| `hover` | mouse `pointerover` on a trigger (130 ms pause; none when moving from one trigger to the next) | `pointer-events: none`; closes on leave, scroll, press |
| `focus` | `focusin` on a trigger that matches `:focus-visible` | same popover; closes on blur or Escape |
| `pin` | `data-act="insp"` (the ⓘ button) with a mouse, at 768 px and wider | takes clicks, has ×; closes on Escape, outside press, or the button again |
| `sheet` | touch press-and-hold (450 ms) on a trigger, or ⓘ on touch or under 768 px | bottom sheet with scrim and ×; closes on ×, scrim, Escape |

Rules that keep it working:

- `place(anchor, w, h, vw, vh)` is pure and tested: first of right, left, below, above with room, then clamped to an
  8 px margin. `#insp` also has `max-width`/`max-height` of the viewport.
- The trigger node is never kept across paints. `paint()` ends with `syncInspect()`, which finds the trigger again
  (under the pointer, at the focus, or by key), re-renders the card (`inspectCard(key)` in `app.ts`) and re-places it,
  or closes the card if the trigger is gone.
- A press-and-hold sets `swallow`, and one capture-phase `click` listener eats the click that follows, so the trigger's
  own action does not fire. A finger that moves more than 10 px, `pointercancel` or a scroll cancels the hold.
- Escape is taken in the capture phase and stopped while a card is open, so it does not also open the Game Menu.
- Do not put `data-insp` on `<body>` or any ancestor of triggers: `closest('[data-insp]')` would match it for every
  element. The open mode is exposed as `body[data-inspecting]`.
- A vault row's whole `<button class="vt">` is the trigger (not only the tile inside it), so keyboard focus and
  press-and-hold on the name both work.
- `paint()` restores focus to the same control after re-rendering its region (`focusKey`), so a keyboard user and
  their card stay put when the vault repaints.
- Triggers carry no `title` (it would double up with the card); they carry `aria-label` instead.

`ui/inspectCards.ts` builds the content: `itemCard(S, id, kit)` and `monsterCard(S, id, kit, open)`. Creature numbers
are shown from intel rank 1 (Engaged); `open` is only for places that already print the numbers beside the trigger (the
Arena fight list and the foe in a fight). Which Collection Log drops a creature has is drop-table knowledge (rank 2).
`window.__rs.insp()` returns `{ key, mode }` for tests.

### Keyboard, focus and screen readers

**One keydown listener** (`ui/hotkeys.ts`, capture phase on `window`). Do not add another.

- *Escape* → `host.escape()` closes the topmost layer in this order: inspection card, dialog (`ui.modal`), drawer
  (`ui.drawer`). One layer per press. If nothing was open and the target is not a field, `idleEscape()` opens the Game
  Menu. Escape works at every width and with shortcuts switched off.
- *Tab* → `trapTab()` keeps focus inside `host.trap()`: the inspection sheet, else the dialog, else the open drawer.
- *Anything else* is a shortcut only if `settings.hotkeys` is on, the window is at least `DESKTOP_MIN` (1024) wide, no
  dialog or sheet is open, and `ignored(event, target)` is false: no Ctrl/Alt/Meta, no key repeat, no IME composition,
  target not an `<input>`, `<textarea>`, `<select>` or contenteditable. `ignored` and `typing` are pure and tested.

The shortcuts themselves are the `HOTKEYS` array in `app.ts` (`id`, `keys`, `group`, `label`, `run`). `initHotkeys`
throws if a key is bound twice. To add one: add a row, and put `kc('<id>')` in the tooltip of the control it mirrors;
the Keyboard page of the Game Menu and the test's completeness check pick it up from the array. Quick actions go
through the same handlers and engine calls as their buttons (`cycleMode` → `setTrainingMode`, `seizeNow` →
`handlers[...]`), so a key can never do what a click could not. There is no manual ability trigger in the engine;
`R` refills the Revolution bar.

**Focus.** `a11y.ts` has `rememberFocus()` (returns a restore function that falls back to the control's twin by
`focusKey` if the node was re-rendered), `focusables()`, `trapTab()`.

- `openModal` remembers focus only when no dialog was open, labels the dialog from its `<h2>` (`aria-labelledby`), and
  when it re-renders an open dialog (a Settings switch, another menu page) keeps focus on the same control.
  `closeModal` restores focus.
- `syncDrawer()` (end of `paint`) turns `#side` / `#right` into `role="dialog" aria-modal="true"` while open as a
  tablet drawer, moves focus inside 50 ms later (the drawer's visibility transition makes it unfocusable for its first
  frame), and restores focus on close. A resize out of tablet widths closes the drawer.
- The inspection sheet is `aria-modal`; a pinned card is a non-modal dialog. Both return focus to their opener's
  focusable ancestor. A `mousedown` guard stops the finger-up after a press-and-hold from pulling focus out of the sheet.

**ARIA conventions.** Icon-only buttons carry `aria-label` (and decorative glyphs `aria-hidden`); a toggle keeps one
name and flips `aria-pressed` (the sound button is "Sound", pressed = on); tab rows are `role="tablist"` with
`role="tab" aria-selected` (`tabs()` and `rTabs` add this in one place each); the open view's sidebar button has
`aria-current="page"`; item tiles and creature portraits are `role="img"` with a name, and the `<img>` inside has
`alt=""`. `tools/lib/contrast.mjs → auditAria` checks all of this on every screen.

**Announcements.** `announce(text)` writes to `#live` (`role="status" aria-live="polite"`, visually hidden), at most
one message per 2 s, three queued, oldest dropped. `toast()` announces only `gold` and `bad` toasts; "Stopped: …" is
announced too. `#toasts` itself is not a live region. Never announce from the tick loop.

### Colour and contrast

Tokens in `:root` (`src/index.html`). Surfaces `--bg #0F1115`, `--panel #181B22`, `--panel2`, `--panel3`, `--sunk`
(locked or unearned cards). Text `--ink`, `--muted`, `--dim`: every one is at least 4.5:1 on `--bg`, `--panel`,
`--panel2` and `--sunk` (`--dim` is 4.07:1 on `--panel3`: use `--muted` there, as tags do). `--gold`, `--cyan`,
`--good`, `--warn`, `--veil` pass as text on every surface; `--bad` is a fill colour, red text is `.neg` (`#FF8A8E`).
`--edge` (3:1 or better on every surface) outlines buttons, mini buttons and fields; `--line` is for decorative
dividers and card edges only.

Do not dim text with `opacity`: it fails AA at once. A locked or unearned card gets `background: var(--sunk)`, a
dashed border, `--muted` titles and a faded *icon*. `tools/a11y.mjs` walks every text run on every screen (compositing
alpha, ancestor opacity and gradient stops) and fails the build under AA; disabled controls and `aria-hidden`
decoration are exempt, as in WCAG. The tier frames are decorative and exempt by decision (see README).

Reduced motion: the global rule in `index.html` removes every animation and transition; `float()` and `flash()` also
return early when `calm.matches`, because a floater is removed on `animationend`, which never fires without animation.

### PWA

`public/manifest.json` and `public/icons/` are copied to `dist/`. `index.html` links them with relative URLs and
carries the Apple meta tags. There is no service worker; add one only together with a cache-busting plan.

## 11. Tests

| Tool | What it checks |
| --- | --- |
| `tools/sim.ts` | XP table; Exchange arbitrage; rates per method; drop-rate statistics; boss win rates; 12-hour offline runs and replay determinism; every subsystem's rules; every save migration. Ends with `all checks passed`. |
| `tools/balance/quarrying.ts` | Quarrying calculator: the approved mining model, rock table, playstyle hours, Hall values, active ratios. `tools/sim.ts` compares the game with it. Ends with `all quarrying design checks passed`. |
| `tools/balance/forestry.ts` | Forestry calculator: hours by profile, per-swing Felling Focus (solved, not hardcoded), hatchet upgrades, Heartwood (1 per 200), the 56 + 4 split-cap study; composition checked against `ratesFor`. Ends with `all forestry balance checks passed`. |
| `tools/pacing.ts` | Hours 1→99 for every skill in every gear profile; combat simulated tick by tick; Sanctum bands. Ends with `all pacing checks passed`. |
| `tools/art/check.ts` | Every manifest entry has a file and every file an entry; paths relative; stored sizes and byte budgets; every item, creature, boss and workshop resolves; unknown ids resolve to `null`. Ends with `all art checks passed`. |
| `tools/art.mjs` | Custom art in the browser at three sizes: all pictures load, lazy and eager placement, no layout shift on delayed load, Built-In Icons Only, broken-picture fallback, style bible on every file, tick rate. |
| `tools/inspect.mjs` | Frames, badges and inspection cards at three sizes (and a 1280×720 hover sweep): palette colours, in-viewport placement, every open and close path, tap versus press-and-hold, card content, intel ranks, tick rate with a card open. |
| `tools/a11y.mjs` (+ `tools/lib/contrast.mjs`) | Keyboard, focus, ARIA, contrast and reduced motion at three sizes: Escape layering and focus return, Tab traps, every shortcut and every guard, names and states of all controls on every screen, AA contrast of every text run, 3:1 control outlines, announcement rate, tick rate. |
| `tools/responsive.mjs` | Section 10's layout rules at six viewport sizes, with real clicks and taps. |
| `tools/crawl.mjs` | Presses every action in every view; `VIEWPORT=desktop\|tablet\|mobile`. |
| `tools/menu.mjs`, `apothecary.mjs`, `skyport.mjs`, `ranch.mjs`, `trails.mjs`, `forestry.mjs`, `lodge.mjs`, `quarrying.mjs`, `juice.mjs` | Feature flows with stocked saves. |

When a harness check fails after a change, decide whether the change or the expectation is wrong; do not loosen a
pace or economy assertion to make it pass. Hand-built test states must call `backfillLog(s)` and set
`s.aetherCache = true` before comparing serialized copies.

## 12. How to…

**Add an item and its recipe.** Add a row to the right tier table, or call `crafted({...item}, {...recipe})` in
`content.ts` before the pacing pass. Leave `value` out so it is derived. Make sure the recipe's `skill:Group` has a
`FAMILY` entry. Run `bun run test`.

**Add a creature.** One `ROSTER` row in `data/realms.ts` (realm, family, level, style). Loot comes from the realm
pool. The sim checks it does not out-earn the combat curve.

**Add a boss.** One `BOSS_ROWS` entry with phases and specials. Add its trophy to the Collection Log tab and give
the sim a recommended loadout so its win-rate check covers it.

**Add a Sanctum workshop.** One `BUILDINGS` entry: gates (three to five per tier), `mats(t)`, `mods`, `fx`, `lines`.
If it needs a new kind of effect, add an `FxKey` and read it with `fx()` where it applies. Update the card count in
`tools/menu.mjs`.

**Add a skill.** Extend `SkillId`, add it to `SKILL_LIST`, give it actions with `FAMILY` shares, add it to
`GATHERING_SKILLS` or `ARTISAN_SKILLS`, and decide
what an old save's level should be in `deserialize()`.

**Add a metal, a tree or a fish.** A row in `METALS`, `TIMBERS` or `FISH`: the loops below each table build the bar and
its full kit, the log with its burn, bow, rod and staff, or the fish with its ration. `tier` is the item tier (1–8, shared
where a ladder has more than eight rows); weapon dice, bonus and armour are written per row. Keep offence at or below
the top of the old ladder and rerun `bun tools/pacing.ts`: fully buffed ranged combat sits about 2% above the 10-day floor.

**Add a potion.** A `POTIONS` row: its herb decides the vessel and the doses (`vesselOf`), `with` lists the secondaries,
`mods` the buff. Put it on a `POTION_FAMILIES` line if it must not stack. A skilling bonus needs `standardOnly: true`
(and `tonic: true` if it has no combat use). Every secondary needs a real source and a row in the `SOURCE` table of
`tools/sim.ts`; nothing but the cheapest (Crushed Beetle Shell) and the three vessels may be sold by the Exchange.

**Rename or merge item ids.** Add the stems to `src/engine/migrate.ts` (`STEMS`, or `POTIONS` for a conversion with a
rate). `migrateIds()` rewrites every id in an old save before `deserialize` reads it; merged ids add their counts.

**Add or replace a picture.** Put it in `art-inbox/<category>/<id>.png` (names in `docs/ART_PROMPTS.md`) and run
`bun run art:import`, then `bun run art:check` and `bun run test:browser art`. To give a new *kind* of thing art, add
a map to `ArtManifest`, a resolver, a group in `tools/art/targets.ts` and a branch in `sync.ts`, then call `pic()`
inside a fixed-size box.

**Make something inspectable.** Add `data-insp="item:<id>"` or `data-insp="mon:<id>"` to it. If a tap on it already
does something, that is enough (hover, focus and press-and-hold work). If it is not focusable and has no action, add
`tabindex="0"`; where there is room on touch layouts add `info(key, name)` for an ⓘ button. New kinds of card need a
branch in `inspectCard()` and a builder in `ui/inspectCards.ts`.

**Add a view.** A sidebar entry in `rSide()`, cases in `rHead`/`rTabs`/`rBody`, handlers, and a line in
`tools/responsive.mjs` so it is measured at every size.

## 13. Things that have bitten before

- A recipe added after the pacing pass with a guessed XP value broke a skill's pace by 4×. Compute it from
  `targetRate` and `paceActionsPerHour`.
- `deserialize()` building a sub-object in a different key order from `newPlayer()` fails every determinism check.
- Granting starter items by writing to `vault` directly skips the Collection Log; use `addItem`.
- Anything that multiplies an item's quantity (extra runes, double crafts) is an Exchange flip unless that item is
  `noSell`.
- Bonuses that stack on the fully buffed pace push skills under the 10-day floor. Skilling draughts apply in Standard mode
  only, and percent damage from combat draughts goes on the dice, for exactly this reason.
- Repainting a region between `pointerdown` and `click` swallows the click, most visibly on phones.
- `Bun.spawnSync` blocks the event loop; a server in the same process cannot answer while it runs.
- A picture slot that sizes itself from its `<img>` shifts the page when the file arrives and changes size when art
  is switched off. Size the box, and lay the picture over the icon.
- Lazy pictures inside an inner scrolling list (the phone Collection Log) do not load until that list is scrolled;
  a test that only scrolls `#stage` will report them as missing.
- A `data-*` flag on `<body>` with the same name as a delegated trigger attribute makes every element a trigger.
- Restoring focus after closing a sheet reopened a focus card on the opener; such focus calls are made "quiet".
- Text with `text-transform: uppercase` comes back uppercased from `innerText`; compare case-insensitively in tests.
- An element with a `visibility` transition is still hidden at the instant it is shown; `focus()` on it does nothing
  until the next frame.
- After a touch long-press, the compatibility `mousedown` on release moves focus to whatever is under the finger.
- Under reduced motion `animationend` never fires: anything that cleans up on it must not be created.
- `tools/a11y.mjs` once crashed at tablet size on the drawer step (`press('.nav-t…')`: `boundingBox()` returned null, the button
  not on screen yet) and passed on a plain rerun with no code change (16 Dec 2026). If it recurs, wait for the button to be
  visible before tapping rather than loosening the check.
