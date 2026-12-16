# Forestry

Forestry was rebuilt in the Gathering overhaul (Phase 21). This note records the model and where each number lives.
Every tunable number is in `src/data/forestry.ts` (`FORESTRY`); the engine (`src/engine/skilling.ts`), the pacing pass
(`src/data/content.ts`) and the balance calculator (`tools/balance/forestry.ts`) all import it.

## The chop roll

One attempt every `attemptTicks` (4 ticks, 2.4 s). An attempt fells one log with chance

```
P   = 10 (L_h + 9)                      hatchet power (Bronze 100, Abyssal Aetherite 1040)
T   = 1 + (P − 100) / 200               tool factor
λ   = 1 + 2.125 (min(L, 99) − 1) / 98   level factor, 1 → 3.125
r   = c · T · λ / π                      how far past its requirement-level chance the tree is pushed
g(r)= r                     (r ≤ 1)
    = 1 + K (1 − e^(−(r−1)/K))  (r > 1)   smooth diminishing returns, K = 0.3: approaches 1.3 π, never a hard stop
q   = π · g(r)
p   = min(0.95, q (1 + min(B, 60) / 100))
```

- `π` (per tree, frozen in `TIMBERS`) is the chance at the tree's requirement with the best untempered hatchet of that level.
  `c` is derived from it in `content.ts` (`treeConstant`). They are calibration constants: changing one moves that tree's pace.
- `B` is the summed chance bonus (percent): gathering/Forestry/skilling speed mods, Sanctum `speed` fx, 1.5 per Honed rank,
  Sure Grip (+5 at 25) and a tempered hatchet (+4). It is capped at 60.
- XP per log is set by the pacing pass from `1500 · π` attempts-and-successes per hour at the tree's own level; vines and groves
  use a 1.15 share of the gathering curve.

## Felling Focus

A Focus starts on 5% of logs, lasts 30 ticks and multiplies the chop chance by 1.25 while it runs. It is never seized for
the player: seizing it (click or `F`) doubles logs and XP for the rest of the window. Previews average it in
(`averageChance`). Surges are not saved, so a reload ends one. The Skillcape makes it 50% more frequent (`fellingMult`).

Seized every time, it adds 20.0% at 30 (Maple), 21.0% at 60 (Ironwood) and 19.2% at 92 (Elder Starwood). Because it
starts per log, it is worth more on methods with a higher chop chance: 19–27% on vines and groves, the most at 99 with the cape.

## Vines and ancient groves

- **Vines** (Thornvine 28, Stranglevine 68): no logs; three times the Runic Nest chance and twice the resin; 1.15 share.
- **Ancient groves** (Yew 45, Spiritwood 70, Starwood 90): a circuit of grove trees (1, 2 at 60, 3 at 80). A grove tree can be
  worked for 500 ticks, then regrows for 1,000 (750 with Grove Keeper at 75). While every grove tree regrows, the player works
  the grove's own base tree (the understory). Regrowth runs on every tick, whatever the player does, and offline in bulk.
  State: `PlayerState.gather.forestry.groves[actionId] = { at, trees: [{ cut, regrow }] }`.
- **Heartwood**: 1 per 100 grove-tree logs (never from the understory or ordinary trees), not multiplied by extra-log or
  double-action bonuses. It sells for 400 GC.

## Tools

Gathering tools (hatchets, pickaxes, mattocks, rods, harpoons) are made at Forging or Artificing and are never sold by the
Astral Exchange: `canBuy()` in `content.ts` filters the stock and `buy()` in `engine/game.ts` refuses them whatever an
item's `buyable` flag says. Old tools still sell for their value. The exception is the starting kit `newPlayer()` hands
out (Bronze hatchet, pickaxe and mattock, Ash rod).

**Tempering** (Forging group "Tempering", hatchet recipe level + 4): a hatchet, 2 of its bars and Heartwood (Cobalt 10,
Runesteel 20, Drakeforged 30, Aetherium 40, Sunforged 50, Abyssal Aetherite 60) make a tempered hatchet: same power and
level, +4 chop chance, value = inputs × 1.06. A tempered hatchet cannot be tempered again.

## Milestones and the cape

25 Sure Grip (+5 chop chance) · 50 Keen Eye (+50% Runic Nests) · 75 Grove Keeper (grove regrowth −25%) · 99 Skillcape of
Forestry (Felling Focus 50% more often, +5% extra-log chance, cap 50%). A save written before the rebuild that already has
Forestry 99 gets the cape once on load (guarded by the absence of `gather` and by the Collection Log).

## Balance

`bun run balance` prints hours 1→99 for each profile, the best method by level, Felling Focus value, hatchet upgrade
gains and Heartwood supply, and checks them. `tools/sim.ts` checks the preview against real ticks for every tree and
hatchet; the calculator checks itself against the preview.
