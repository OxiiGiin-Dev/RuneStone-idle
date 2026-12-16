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
  a tempered hatchet (+4), and the Lodge's Keen Edge (+1.5 a rank) and Swift Felling (+1 a rank). The pool is capped at 56, tempering adds
  at most 4, and the Lodge points are added after both caps: at most 56 + 4 + 7.5 = 67.5 (see the cap section).
- XP per log is set by the pacing pass from `1500 · π` attempts-and-successes per hour at the tree's own level; vines and groves
  use a 1.15 share of the gathering curve.

## Felling Focus

A Focus is rolled on **every swing**, hit or miss, with probability `FORESTRY.focus.chance` = 1/35 (2.857%). It lasts 30 ticks
and multiplies the chop chance by 1.25 while it runs; the swings it covers are `floor((30-1)/4)` = 7. It is never seized for
the player: seizing it (click or `F`) doubles logs and XP for the rest of the window. Previews average it in
(`averageChance`, `focusShare`). Surges are not saved, so a reload ends one and nothing accumulates across save, load or
switching activity. The Skillcape makes it 50% more frequent (`fellingMult`).

**Derivation, not a constant picked by hand.** The share of swings that run boosted is `w / (w + 1/(s(1+m)))` (w = 7 swings,
s = chance per swing, m = frequency bonus), independent of the hit chance. Seized every time, the gain is about
`1.25f / (1 + 0.25f)` for boosted share f. `tools/balance/forestry.ts` solves s by bisection for a 20% seized gain and gets
1 in 35.00; the check then holds the gain to 19-21% on all 15 methods (spread under 0.5 points) at levels 28, 45, 60, 75,
90 and 98. A flat 2.75% (as first proposed) would give 19.4%; 1/35 gives 20.0%.

Deliberate exceptions: (1) at 99 the cape's +50% frequency lifts the gain to 27.3%; (2) with gear, Haste and tempering
stacked the 95% chance cap flattens the boosted swings, so the gain dips to 18.3% (geared, level 60) and 17.2% (everything
stacked, level 60). Idle and offline rates move by under 1.3% on any method (hours 1->99 up about 0.5%).

## Vines and ancient groves

- **Vines** (Thornvine 28, Stranglevine 68): no logs; three times the Runic Nest chance and twice the resin; 1.15 share.
- **Ancient groves** (Yew 45, Spiritwood 70, Starwood 90): a circuit of grove trees (1, 2 at 60, 3 at 80). A grove tree can be
  worked for 500 ticks, then regrows for 1,000 (Grove Renewal makes it up to 9% faster). While every grove tree regrows, the player works
  the grove's own base tree (the understory). Regrowth runs on every tick, whatever the player does, and offline in bulk.
  State: `PlayerState.gather.forestry.groves[actionId] = { at, trees: [{ cut, regrow }] }`.
- **Heartwood**: 1 per 200 grove-tree logs (`FORESTRY.grove.heartwoodChance`, 0.5%) (never from the understory or ordinary trees), not multiplied by extra-log or
  double-action bonuses. It sells for 400 GC. A full 1->99 run on the best method yields about 1,540 (3,080 at the old
  1 per 100); the whole tempering ladder costs 210. Hours of unbuffed grove work to temper each tier: Cobalt 5.7,
  Runesteel 5.3, Drakeforged 7.9, Aetherium 8.7, Sunforged 8.6, Abyssal Aetherite 10.3 (none over 24 h). There are no other
  Heartwood sinks yet.

## Tools

Gathering tools (hatchets, pickaxes, mattocks, rods, harpoons) are made at Forging or Artificing and are never sold by the
Astral Exchange: `canBuy()` in `content.ts` filters the stock and `buy()` in `engine/game.ts` refuses them whatever an
item's `buyable` flag says. Old tools still sell for their value. The exception is the starting kit `newPlayer()` hands
out (Bronze hatchet, pickaxe and mattock, Ash rod).

**Tempering** (Forging group "Tempering", hatchet recipe level + 4): a hatchet, 2 of its bars and Heartwood (Cobalt 10,
Runesteel 20, Drakeforged 30, Aetherium 40, Sunforged 50, Abyssal Aetherite 60) make a tempered hatchet: same power and
level, +4 chop chance, value = inputs × 1.06. A tempered hatchet cannot be tempered again.

## The Forester's Lodge and the cape

The automatic 25/50/75 Forestry milestones (Sure Grip, Keen Eye, Grove Keeper, and the +4% XP rows) are gone. Forestry's permanent
bonuses are bought with Runic Tokens (about one per two hours of eligible training, account-wide) at the Forester's Lodge: twelve
upgrades, 245 tokens in all (3-rank upgrades cost 1/3/6, 5-rank 1/3/6/10/15; no level requirement, any order, no respec).
Definitions are in `src/data/shops.ts`; purchases in `src/engine/tokens.ts`.

| Upgrade | Ranks | Per rank | Kind |
| --- | --- | --- | --- |
| Keen Edge | 3 | +1.5 chop-chance points (outside the caps) | additive |
| Swift Felling | 3 | +1 chop-chance point (outside the caps) | additive |
| Bountiful Harvest | 3 | +1% extra-log chance | additive |
| Timber Wisdom | 5 | +0.4% Forestry XP | additive |
| Nest Seeker | 5 | +4% Runic Nest chance | relative |
| Felling Awareness | 3 | +4% Felling Focus frequency | relative |
| Focused Precision | 3 | +3% Focus reward XP | relative |
| Vine Specialist | 5 | +1.5% vine XP | additive |
| Canopy Forager | 5 | +4% vine nest chance | relative |
| Ancient Bounty | 3 | +1% extra-log chance, ancient grove trees only | additive |
| Grove Wisdom | 3 | +1% XP, ancient grove trees only | additive |
| Heartwood Instinct | 5 | +4% Heartwood chance | relative |

Every upgrade counts on every stack (`bun tools/balance/forestry.ts` sections 6 and 7). Hours 1→99 with no ranks → a full Lodge: unbuffed
482 → 420 h, fully buffed 334 → 298 h, strongest non-Sanctum 310 → 278 h, tier-5 Sanctum with everything and a tempered hatchet 182 → 168.9 h
(the 168 h floor; 0.9 h of margin). At that strongest stack Keen Edge III adds 2.0% XP/h, Swift Felling III 1.3% and tempering 1.8%.

Decisions behind the current numbers (December 2026): Keen Edge and Swift Felling moved outside the caps, because inside the 56 pool they
were worth nothing on the strongest stack. That, with Grove Wisdom, took the strongest stack to 165.2 h, so Timber Wisdom went from 1% to 0.4%
a rank (168.9 h). Ancient Endurance and Grove Renewal were replaced by Ancient Bounty and Grove Wisdom (three grove trees from level 80 already
give 100% uptime, so the old pair did nothing there); a save with ranks in either is refunded in full on load. Ancient Bounty shares the single
extra-log roll and its 50% cap, and Heartwood is rolled per tree, never per bonus log. Grove Wisdom is added to the XP sum, not multiplied.

The level-99 Skillcape of Forestry is separate and needs no tokens (Felling Focus 50% more often, +5% extra-log chance, cap 50%). A save
written before the rebuild that already has Forestry 99 gets the cape once on load (guarded by the absence of `gather` and by the Collection Log).

## Balance

`bun run balance` prints hours 1→99 for each profile, the best method by level, Felling Focus value, hatchet upgrade
gains and Heartwood supply, and checks them. `tools/sim.ts` checks the preview against real ticks for every tree and
hatchet; the calculator checks itself against the preview.

## The chop-chance bonus cap: 56 + 4

**Rule (approved).** Every temporary or gear chop-chance bonus (gathering, Forestry and skilling speed, the Timber Lodge, Honed) forms the
*pool*, capped at **56** points. A tempered hatchet adds its own **4** on top; pool and tool together never pass **60**
(`FORESTRY.chanceBonusCap`). The Forester's Lodge's permanent points (`forestryChancePct`: Keen Edge up to 4.5, Swift Felling up to 3) are
added after both caps, so a bought rank always counts: the largest total is 67.5. In code (`src/data/forestry.ts`):

```
bonusTotal(pool, tool, perm) = min(56, max(0, pool)) + min(4, max(0, tool)) + max(0, perm)     // 56 = chanceBonusCap - temper.chancePct
effectiveChance(q, pool, tool, perm) = min(0.95, q * (1 + bonusTotal(pool, tool, perm) / 100))
```

`chopParts()` in `engine/skilling.ts` splits the sum into `pool`, `tool` and `perm` (the tool part is read from the equipped hatchet in the
toolbelt only, so unequipping removes it and a tempered hatchet in the vault counts for nothing). The runtime (`chopChance`), the
preview, the Forestry card and `tools/balance/forestry.ts` all call the same `effectiveChance` / `bonusTotal`. The cap is
Forestry-only; no other skill's cap changed, and the 95% ceiling, the chance formula and the diminishing-returns curve are untouched.

**Why.** Before, one 60-point cap covered everything. Only the "tier-5 Sanctum + everything + Haste" stack (pool 62 before the tool) hit it,
and there tempering was worth 0.0%; on a 56-point stack it was worth 2.4%. Modelled in `tools/balance/forestry.ts` section 5, hours 1→99 at
that stack, untempered → tempered: legacy single cap 168 → 168; tool outside the cap 168 → 165; tool multiplies 168 → 163; cap raised to 64
168 → 165; **split cap 171 → 168**. The split cap is identical to the legacy rule on every setup whose pool is at most 56 (checked on the four
weaker stacks at levels 40, 70 and 99) and keeps the 168 h Sanctum floor.

**Results.** Strongest tested stack: 171 h untempered, 168 h tempered; tempering adds 1.9% XP/h and logs/h there (2.4% at pool 56, 3.0–3.3% on
weaker stacks). Strongest non-Sanctum stack 273 h. The offline run (12 h at the strongest stack) equals the same number of ticks exactly.
