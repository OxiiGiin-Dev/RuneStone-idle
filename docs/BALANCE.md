# Balance

**Reward players who min/max without penalising players who prefer idle progression.** Casual idle players reach 99
through normal play; optimized players progress faster through equipment, upgrades and consumables; active play may
add optional rewards; nothing essential needs constant clicking. The old 168-hour optimized floor is not enforced.

## Modifier stacking (`src/engine/modifiers.ts`)

Every bonus is a modifier `{ key, value, skill? }` from content. For one key and one skill:

1. the tool's base stat;
2. enhancements on that tool (none live yet);
3. the sum of additive bonuses (buffs, and later familiars, house perks, relics, events), capped by the key's pool
   (`content/rules.json → modifiers.pools`) if one is set;
4. skill-shop ranks, added after the pool so permanent investment is never wasted;
5. the stat's safety range (`rules.toolStats`).

Each part keeps its source so the game can explain a number. XP bonuses (`xpPct`) multiply XP as `1 + Σ/100`.

## Safety limits, not progression caps

Speed beyond `speedCapPct`, chances beyond `chanceCapPct`, units beyond `maxUnitsPerAction`, XP beyond 200 million
per skill: these keep the mechanics working. They are not set to slow optimized players down.

## Calculators

- `bun run balance` (`tools/balance/forestry.ts`): the Forestry V2 calculator. Hatchet and tree tables, production
  (chops per log, logs/h, XP/h, GC/h) for every hatchet on every tree, option A (one log per chop) against option B
  (several), 1→99 for six playstyles, the Forging chain, and checks: the 500 / 100 / five-chop reference, every tier
  faster on every tree, the highest open tree always best for XP, tempering never replacing an upgrade, the casual band.
  Its proposals (Heartwood Tempering, the Forester's Lodge, Felling Focus, future-buff allowances) are modelled as
  modifiers through the engine and marked as proposals. `--content <dir>` runs it on files exported from the editor.
- `bun run balance:gathering` (`tools/balance/gathering.ts`): every tool ladder against every resource (actions per unit,
  units per hour, XP per hour) and the estimated 1→99 hours per gathering skill. Its checks are structural (each tier
  at least as fast as the one below, playable skills can reach 99). Pace targets are added per skill when its numbers
  are approved.
- The developer editor's Balance tab shows the same figures for a draft before it is exported.

## Provisional numbers

Rows marked `"provisional": true` are first drafts awaiting approval: today every Forestry tree and hatchet and the
hatchet Forging recipes (the Forestry V2 proposal). The game tags them; they are not final balance.
