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

- `bun run balance` (`tools/balance/gathering.ts`): every tool ladder against every resource (actions per unit,
  units per hour, XP per hour) and the estimated 1→99 hours per gathering skill. Its checks are structural (each tier
  at least as fast as the one below, playable skills can reach 99). Pace targets are added per skill when its numbers
  are approved.
- The developer editor's Balance tab shows the same figures for a draft before it is exported.

## Provisional numbers

Rows marked `"provisional": true` are first drafts (today: the ten hatchet tiers' stats, Ash's XP of 25, the
hatchet Forging recipes). The game tags them; they are not final balance.
