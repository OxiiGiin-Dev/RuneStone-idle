# RuneStone

A browser idle RPG inspired by RuneScape 3, with tabletop d20 combat. Twenty skills, 98 creatures and 10 multi-phase
bosses, a Runic Sanctum to build, a ranch, treasure trails and a skyship fleet. It keeps running while you are away.

- **Zero-framework TypeScript.** No runtime dependencies. The build is one self-contained `dist/index.html`
  (about 550 KB) plus a web manifest and icons.
- **Deterministic.** The world advances one tick every 600 ms from a seeded RNG, so time away is replayed exactly.
- **Plays on anything.** Ultrawide and desktop monitors, laptops, tablets and phones, with a Quick Save Code to carry a
  character between them.

## Quick start

You need [Bun](https://bun.sh) 1.1 or newer.

```sh
bun install          # TypeScript (and Playwright, used only by the browser checks)
bun run dev          # build, serve on http://localhost:5173 and rebuild when src/ changes
bun run build        # type-check, bundle and write dist/
bun run preview      # serve the built dist/ on http://localhost:4173
bun run test         # balance and pacing harnesses (about 3 minutes, no browser needed)
```

| Script | What it does |
| --- | --- |
| `dev` | `tools/dev.ts`: builds without type-checking, serves `dist/`, rebuilds on change. Reload the page to see it. |
| `build` | `tools/build.ts`: `tsc` in strict mode, then Bun bundles `src/main.ts` and inlines it into `src/index.html`; `public/` is copied beside it. |
| `preview` | `tools/serve.ts`: a static server for `dist/`. It listens on every interface, so a phone on the same Wi-Fi can open `http://<your computer's IP>:4173/`. |
| `typecheck` | `tsc -p .` on its own. |
| `test` | `tools/sim.ts` (rules, economy, determinism, save migration) and `tools/pacing.ts` (hours to 99 for every skill). |
| `test:browser` | Builds, serves, and runs the headless browser checks. `bun run test:browser responsive` runs one of them. |

The browser checks also need Node 18+ and a browser for Playwright: `bunx playwright install chromium` once, or set
`CHROME_PATH` to a Chrome you already have.

## Deploying

`dist/` is a static site and every path in it is relative (`./manifest.json`, `./icons/…`), so it works at a domain
root or under a sub-path with no configuration. There is no Vite here; the equivalent of `base: "./"` is that
`tools/build.ts` never writes an absolute URL.

- **GitHub Pages.** `.github/workflows/pages.yml` builds, tests and deploys on every push to `main`. In the
  repository's Settings → Pages, set Source to "GitHub Actions" once.
- **Vercel or Netlify.** Install command `bun install`, build command `bun run build`, output directory `dist`.
- **Anything else.** Run `bun run build` and upload the contents of `dist/`.

## Playing on several devices

| Screen | Layout |
| --- | --- |
| 1440 px and wider | Three columns, capped at 2560 px and centred, with the middle column's content held to a readable width. |
| 1024–1439 px | Three compact columns: skills, stage, vault and equipment. |
| 768–1023 px | One full-width stage. **Skills** and **Vault** buttons in the top bar slide those panels in as drawers. |
| Under 768 px | A status strip (title, pouch, mute, the running task and its progress), one panel at a time, and a bottom bar: Skills, Active, Vault, Sanctum, More. |

**Moving a save.** Open the Save tab (on a phone: More, or Vault → Save), press **Copy Quick Save Code**, and paste
the code into the same place on the other device. The JSON download and upload are still there for backups.
Saves live in each browser's `localStorage`, and an app added to an iPhone's Home Screen has storage of its own, so
the code is also how a save gets from Safari into the installed app.

**Add to Home Screen.** Open the deployed site (it must be https), then use Share → Add to Home Screen on iOS or
the browser menu → Install app on Android. RuneStone then opens full-screen from its own icon. There is no service
worker, so it still needs a connection to load.

## Project layout

```
src/
  types.ts        every schema: PlayerState, items, actions, creatures, StatMods
  data/           declarative registries: skills, items and recipes, creatures, pacing, Sanctum, ranch, trails, Skyport
  engine/         the 600 ms tick, combat, skilling, saves; never touches the DOM
  ui/             rendering and input
  audio/          synthesised sound
  index.html      page shell and all CSS; the bundle is inlined at /*__BUNDLE__*/
public/           manifest.json, icons and assets/art/ (pictures), copied into dist/ as they are
tools/            build, dev server, balance and pacing harnesses, browser checks, save fixtures
tools/art/        the art pipeline: importer, starter emblems, manifest sync, prompt list, checks
docs/             ART_PROMPTS.md and art-prompts.jsonl: one consistent prompt for every picture slot
```

`CLAUDE.md` is the architecture guide: the tick engine, the pacing model, every registry, the save rules, and how to
add content without breaking any of them. Read it before changing the engine.

## Custom artwork

Every skill, item, creature, boss, Sanctum workshop and hub wing has a picture slot. A slot shows a picture when one
exists and the built-in icon when it does not, so the game is complete at every stage of an art pass.

- **Where pictures live:** `public/assets/art/` (`skills/`, `items/`, `items/family/`, `items/tier/`, `entities/`,
  `entities/family/`, `headers/`, `sanctum/`, `wings/`). `src/data/artManifest.ts` lists them; it is rewritten from
  the folder, never by hand.
- **What the repository ships:** a starter pack of 271 emblems (556 KB) drawn by `bun run art:emblems` from the
  built-in glyphs in the house style. They are placeholders with the right shape and palette, not painted
  illustrations. Replace any of them by importing a picture with the same name.
- **Inheritance:** an item uses its own picture, else its family at its tier (`items/tier/sword_t6.webp`), else its
  family (`items/family/sword.webp`), else the built-in icon. A creature uses its own picture, else its family's.
  With the starter pack every one of the 491 items and 98 creatures already resolves to a picture.
- **Sizes:** thumbnails 128×128 WebP (12 KB budget); boss and Sanctum headers 320×180 WebP (40 KB budget).
- **Loading:** lists, the Bestiary and the Collection Log load lazily; the open skill's header and the fight load at
  once. Slots have fixed sizes, so nothing moves when a picture arrives. A picture that fails to load is replaced by
  the built-in icon and not asked for again.
- **Player setting:** Game Menu → Settings → Visuals → **Art Style**: *Custom + Built-In Icons* or *Built-In Icons
  Only*. It is saved with the profile.

To add your own art:

```sh
bun run art:prompts     # writes docs/ART_PROMPTS.md and docs/art-prompts.jsonl (860 slots, one style preamble)
# generate or paint pictures, any size, and save them as art-inbox/<category>/<id>.png (names are in the prompt list)
bun run art:import      # crops, resizes, compresses to WebP, checks the style bible, updates the manifest
bun run art:check       # manifest and files agree, sizes and budgets hold
bun run build
```

The importer refuses a picture with a bright frame or large near-white areas (the style bible, measured), one smaller
than its slot, or one whose name matches nothing in the game. `--force` overrides the style refusal only.

## Tier borders and inspection cards

**Borders.** Every item tile and worn slot is framed by tier or rarity: a tinted border with a faint inner rim, no
outer glow. `src/data/rarity.ts` holds the rules; the colours are the `.fr-*` classes in `src/index.html`.

| Frame | Colour | Used for |
| --- | --- | --- |
| Slate | `#334155` | tier 1–2 |
| Verdigris | `#2E6F5E` | tier 3 |
| Bronze | `#8C6239` | tier 4 |
| Cyan | `#38BDF8` at 42% | tier 5–6, and anything rare in itself (keepsakes, boss parts, Fortunate gear, restored relics) |
| Gold | `#D4AF37` at 50% | tier 7 |
| Pinnacle | `#D4AF37` at 82% | tier 8, boss trophies, boss portraits |
| Mythic | gold with a `#A855F7` inner rim | First-Age relics, Prismatic Dyes, Superior fleet gear, and any augmented gear |

Augmented gear carries a corner badge with its Item Level (`Lv.12`); a dyed weapon carries a gem in the dye's colour.
Settings → Visuals → *Tier and rarity borders* switches the frames off; the badges stay.

**Inspection cards.** Items, worn slots, tools, recipe inputs, drop chips, Collection Log entries, creature and boss
portraits can all be inspected.

| Input | How | What opens |
| --- | --- | --- |
| Mouse | hover | a popover beside the pointer's target; it never takes clicks and never leaves the viewport |
| Keyboard | Tab to an item, slot or ⓘ button | the same popover; `Esc` closes it |
| Mouse | click an ⓘ button | the popover stays until `Esc`, a click elsewhere or the button again |
| Touch | press and hold (about half a second), or tap an ⓘ button | a bottom sheet; close it with ×, a tap on the dimmed page or `Esc` |

A short tap or click still does what it always did (select, equip, remove): a press-and-hold swallows the tap that
follows it. Item cards give tier, value, vault count, source and what the item does; gear adds damage dice or Armour
Class, enhancement, slot, requirements, gizmo perks and Item XP; creature cards give level, AC, HP, attack bonus, damage
dice, saves, Bounty gate, kills and Collection Log progress. Creature numbers follow the Bestiary's intel ranks: a
creature you have not beaten shows `?`.

## Keyboard and accessibility

**Shortcuts** (desktop: a window at least 1024 px wide). The Game Menu's *Keyboard* page lists them and has the off
switch; so does Settings. Tooltips show the keycap.

| Key | Does |
| --- | --- |
| `1` | Skills: your last skill station |
| `2` `3` `4` `5` `6` | Combat Arena, Runic Sanctum, Astral Skyport, Codex, Astral Exchange |
| `[` `]` | Previous / next skill |
| `V` `E` | Vault / Equipment panel |
| `/` | Search the vault |
| `F` | Seize a Felling Focus or Vein Surge |
| `R` | Refill the Revolution bar with your best abilities |
| `M` | Game Menu |
| `?` | The shortcut list |
| `Esc` | Close the topmost card, dialog or drawer, one per press; with nothing open, open the Game Menu. Works at every size and with shortcuts off. |

A single key never fires while you type in a field, a select or anything editable, while Ctrl, Alt or ⌘ is held, on
key repeat, or while a dialog is open.

**Focus.** Dialogs, the inspection sheet and the tablet drawers are labelled dialogs: focus moves inside when they
open, Tab and Shift+Tab stay inside, and focus returns to whatever opened them when they close.

**Screen readers.** Every control and picture has a name; toggles report `aria-pressed`, tabs `aria-selected`,
expanders and drawer buttons `aria-expanded`, the current view `aria-current`. One polite live region announces
milestones, rare loot, saves, failures and "Stopped: …", at most one message every two seconds.

**Contrast.** All text meets WCAG AA (4.5:1, or 3:1 for large text) on every obsidian surface; buttons and fields are
outlined at 3:1 or better (`--edge`). Locked cards are shown sunken with dashed borders instead of being faded. The
tier frames are decorative and stay as specified in the brief. Against a tile they measure 1.5:1 (slate), 2.7:1
(verdigris), 2.9:1 (bronze), 2.4:1 (cyan at 42%) and 2.9:1 (gold at 50%); only the Pinnacle and Mythic frames exceed
3:1. The tier is never told by the frame alone: it is written on the item's inspection card and in the Vault's detail panel.

**Motion.** With `prefers-reduced-motion: reduce` nothing animates or transitions, and floating numbers and screen
flashes are not shown.

## Tests

| Command | Proves |
| --- | --- |
| `bun run balance` | The Forestry balance calculator: hours 1→99 for every profile, best method by level, Felling Focus, hatchet upgrades, Heartwood supply; checks it agrees with the game's own preview. |
| `bun run test` | Shortcut rules (typing, modifiers, repeat), the contrast formula. Tier and rarity frames for all items; inspection card placement at five viewport sizes. Art manifest and files agree and stay inside their size budgets. XP table, no Exchange flips, drop rates, boss win rates, offline determinism, every save migration, hours to 99 inside the 10–21 day band; Forestry preview against real ticks for every tree and hatchet, groves, Heartwood, tempering, crafted-only tools. |
| `bun run test:browser responsive` | At 1920×1080, 820×1180, 390×844, 1280×720, 1024×768 and 3440×1440: no sideways scroll, no overlapping HUD, 44 px touch targets on touch layouts, every control on every view, tab and dialog reachable by a real click or tap. |
| `bun run test:browser crawl@desktop crawl@tablet crawl@mobile` | Presses every action in every view at each size and reports any runtime error. |
| `bun run test:browser art` | At desktop, tablet and phone sizes: every picture loads, no broken requests, lists lazy and headers eager, no layout shift as pictures arrive, Built-In Icons Only shows and requests none, a missing picture falls back to its icon, every file passes the style bible. |
| `bun run test:browser inspect` | Frames paint the palette with no outer glow; badges sit inside their slot; hover and focus cards stay inside the viewport and off their trigger on every screen (also at 1280×720); press-and-hold and ⓘ open a bottom sheet inside the viewport; every way of closing works; a tap still selects; creature numbers follow intel ranks; the tick loop keeps time with a card open. |
| `bun run test:browser a11y` | Escape closes one layer per press and focus returns to the opener; Tab stays inside dialogs, sheets and drawers; every shortcut works on desktop and none fires while typing, with modifiers, with a dialog open, when switched off, or on tablet and phone; every control and picture on every screen has a name and a truthful state; every text run on every screen meets AA and every button and field is outlined at 3:1; announcements stay few; reduced motion is honoured. |
| `bun run test:browser menu apothecary skyport ranch trails juice` | Feature checks: Game Menu and saves, Farming plots, the Apothecary matrix and its save migration, Skyport, Ranch, Treasure Trails, sound and feedback. |

## Key numbers

- Tick 600 ms. Combat turn 4 ticks. Offline cap 72,000 ticks (12 hours; up to 24 with the Command Hall).
- Autosave every 10 seconds to `localStorage["runestone_save_v1"]`, `version: 1`. Old saves always load.
- `XP(L) = floor(1/4 * sum_{l=1}^{L-1} floor(l + 300 * 2^(l/7)))`: level 99 is 13,034,431 XP, virtual levels run to 120.
- Attack roll `1d20 + proficiency + modifier + weapon bonus` against Armour Class.
- Crafted goods are worth inputs × 1.06 and the Exchange sells at × 1.30, so buying, crafting and selling always loses.
- Level 99 takes 10–21 days of a skill's best method, or 7–12 with a fully built Sanctum.
- There is no early-level XP bonus: displayed XP/hr and time-to-level are exactly what each tick pays. With no gear or
  buffs, level 20 takes about an hour (0.7–1.4 h) and level 40 about 3.4–5.2 h, depending on the skill.

## Farming plots

| Plot | Farming level | Bonus |
|---|---|---|
| 1, 2 | 1 | none |
| 3 | 18 | +10% harvest |
| 4 | 40 | +15% harvest, blight chance down 10 points |
| 5 | 65 | +20% harvest, 10% chance the seed comes back |
| 6 | 88 | +30% harvest, never blights |

Compost: Standard Compost (+25% harvest), Ash Supercompost (+50%, +5% Farming XP), Aetheric Ultracompost (+75%, +10%
XP; Pyromancy 60). Any compost prevents blight. Plots harvest grimy herbs, which the Apothecary washes, infuses in a
water vessel, then mixes with a secondary. Plots a save already had open stay open.

## Gathering ladders and the metal ladder

| Ladder | Tiers (level) |
|---|---|
| Forestry | Ash 1 · Oak 10 · Willow 20 · Maple 30 · Yew 42 · Ironwood 54 · Spiritwood 66 · Wyrmwood 76 · Elder Starwood 86 · Abyssal Worldroot 95 |
| Quarrying | Copper, Tin 1 · Iron 12 · Coal 22 · Mithryl 34 · Adamantite 44 · Cobalt 54 · Runic Ore 64 · Aetherium 78 · Sunforged 88 · Abyssal Aetherite 95 |
| Forging | Bronze 1 · Iron 12 · Steel 22 · Mithryl 34 · Adamantite 44 · Cobalt 54 · Runesteel 64 · Drakeforged 72 (Runesteel + wyvern scale) · Aetherium 78 · Sunforged 88 · Abyssal Aetherite 95 |
| Angling | Minnow, Crayfish 1 · Trout 12 · Salmon 24 · Lobster 35 · Swordfish 46 · Monkfish 56 · Shark 68 · Manta Ray 78 · Starlight Leviathan 88 · Abyssal Kraken 95 |

Every log burns (Pyromancy) and makes a shortbow, a rod and a staff; every bar makes two blades, four armour pieces, four
tools and arrows; every fish cooks (Provisioning). Item tiers still run 1 to 8 (tool speed, rarity frames, art and
Aethertech use them), so several metals share a tier.

Gear power is written out per metal and per timber (`METALS`, `TIMBERS` in `src/data/content.ts`) so that power at a given
level stays close to the original eight-tier ladder. Offence tops out where it always did (Sunforged, Elder Starwood);
the level-95 tier adds defence, and one point on the staff, because the pace curve has no room for more damage.

Old saves: Birch, Elderwood, Duskwillow, Ironbark and Starlight Timber become Oak, Willow, Yew, Ironwood and Elder
Starwood; Obsidian becomes Adamantite and Astral becomes Runesteel; Cobalt, Aetherium and Sunforged keep their ids.
Level requirements moved, so gear already worn stays worn. Working notes for the next pass are in `docs/REWRITE_PLAN.md`.

## One way to train

There are no Training Modes. Every skill task runs at one rate, the same whether you watch, leave the tab or come
back after a night away, and `src/data/pace.ts` is tuned on that rate alone (1→99 in 10 to 21 days of play).
Felling Focus (Forestry) and Vein Surges (Quarrying) are the only active bonuses: click them, or press `F`.

## Forestry

Each swing (every 2.4 s) fells a log with a chance set by the tree, your level and your hatchet's power. Better hatchets
and levels always help, by less and less past a tree's own level, and no chance ever passes 95%. Vines (Thornvine 28,
Stranglevine 68) give no logs but more nests and resin; ancient groves (Yew 45, Spiritwood 70, Starwood 90) are a circuit
of grove trees that regrow while you work the grove's ordinary tree, and they drop Heartwood (1 per 200 grove logs).
Heartwood tempers a hatchet at Forging for +4% chop chance (outside the 56-point pool cap, so it always counts; pool and tempering stop at 60, and the Lodge's Keen Edge and Swift Felling add up to 7.5 more on top). Permanent Forestry upgrades are bought with Runic Tokens (about one per two hours of training) at the Forester's Lodge; the Skillcape (99) is separate. The model and every number are in `docs/FORESTRY.md`.

Gathering tools are made, not bought: the Astral Exchange buys old hatchets, pickaxes, mattocks, rods and harpoons, but
does not sell them. A new character starts with a Bronze hatchet, pickaxe and mattock and an Ash rod.

While a task runs, the sticky top bar holds its progress bar and the one Stop button. The task's own card in the
list lights up (gold edge, "Running" badge); every card shows XP/hr, items/hr, GC/hr and the action time.

An old save drops `trainingMode`, `flow`, `inTheZone` and the Overdrive stats on load. Runic Catalysts no longer
exist: each one in the vault is paid out at 14 Gold Crowns, with a note on the welcome screen.

## Apothecary

**Ten herbs** (Farming and Apothecary level): Bitterleaf 1, Silvermint 9, Amberroot 18, Gloomcap 28, Sunpetal 38,
Tidekelp 48, Bloodthorn 58, Wyrmgrass 70, Starlight Lotus 81, Abyssal Nightshade 92. Each has a seed (45 minutes to
8 hours), a herb bed, a wash and one infusion.

**Three water vessels**, blown in Artificing (Glassblowing) or bought from the Exchange. The herb decides the vessel and
the vessel decides the doses one mix makes:

| Vessel | Herbs | Doses | Artificing |
|---|---|---|---|
| Glass Vial of Water | Bitterleaf to Gloomcap | 3 | 1 |
| Runic Crystal Vial of Water | Sunpetal to Bloodthorn | 4 | 45 |
| Aether-Sealed Flask of Water | Wyrmgrass to Abyssal Nightshade | 6 | 75 |

**Twenty recipes** (`POTIONS` in `src/data/content.ts`): Wash → Infuse → Mix, from Minor Vigor Draught (1) to the Apex
Runestone Elixir (99). Rules that are not obvious from the recipe list:

- Draughts on the same line replace one another: attack, guard, critical, charge, skilling (`POTION_FAMILIES`).
- Percent damage is applied to the damage dice, before the flat bonus from strength, weapon and ammunition.
- Skilling draughts (Artisan's Haste, Prospector's Focus, Leviathan's Bounty, Grandmaster Crafter, and the Apex
  elixir's +5% XP) add nothing to combat XP.
- The Bounty Hunter's Draught pays its +12% on standing contracts.
- A flask that needs a dose of another potion (Supreme Warlord, Apex) brews that dose itself if it can.

**Old saves** (`src/engine/migrate.ts`): the six old herbs, their seeds and the creature reagents are renamed or merged,
each old Flask of Water becomes three Glass Vials, and the 21 old potions become the nearest of the new 20. Saves stay
`version: 1`; the migration is safe to run twice.
