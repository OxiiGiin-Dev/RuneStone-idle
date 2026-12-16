# Gathering

Forestry, Quarrying and Relic Lore use the shared **durability** action. Angling, Farming, Beastcraft and Leyweaving
will keep their own mechanics (casts and bites, growth cycles, captures, wisps) and get their own engine modules.

## The durability action (`src/engine/gathering.ts`)

```
progress per action = Power × 100 / (100 + max(0, Hardness − Penetration))
                      × critMultiplier with probability Crit Chance %
a unit completes when progress reaches the resource's durability
excess progress:  none → lost · handling → kept × Handling % after each unit · full → kept ·
                  remainder → every whole unit the action's progress covers completes, then what is left is kept × Handling %
at most maxUnitsPerAction units per action (a safety limit); Efficiency % rolls once per unit for one extra unit
an action happens every baseTicks ÷ (1 + Speed / 100) ticks, Speed capped at speedCapPct
XP = units × resource XP × (1 + xpPct / 100)   (Efficiency extras pay XP only if efficiencyPaysXp)
```

Worked example (the approved one): Ash has durability 500; a Bronze Hatchet has Power 100; each chop adds 100, so five
chops make one Ash Log. The engine test checks exactly that. The leftover progress at the per-action cap is kept
below one unit, so a strong tool never builds up a backlog.

Every rule is data, per skill, in `content/rules.json → gathering` (`defaults`, overridden by `skills.<id>`):

<!-- generated:gathering-rules -->
| Rule | Default | Meaning |
| --- | --- | --- |
| critMultiplier | 2 | progress multiplier on a critical action |
| carryover | handling | none: excess lost · handling: excess × Handling % kept · full: all kept |
| maxUnitsPerAction | 1 | most units one action can complete (Efficiency extras come on top) |
| speedCapPct | 100 | Speed above this is ignored |
| chanceCapPct | 95 | ceiling for Crit Chance and Efficiency rolls |
| efficiencyPaysXp | false | whether Efficiency extras pay XP |
| bareHandsPower | 100 | Power on resources that need no tool |
<!-- /generated:gathering-rules -->

Rates (`src/engine/rates.ts`) are measured by running `gatherAction` itself thousands of times on a fixed seed, so
the game's previews, the editor's balance panel and `tools/balance/gathering.ts` cannot disagree with play.

## Forestry's rule (proposed, awaiting approval)

Forestry uses `remainder` with a safety limit of 25 logs per chop (never reached: the strongest hatchet's crit on Ash
completes 2). Strong hatchets therefore cut several low-level logs per chop, while on a tree of their own tier a chop
is smaller than a log and progression is the same as one-log-per-chop. `bun run balance` prints both options side by
side; the comparison is in the Forestry proposal.

## Resources

<!-- generated:resources -->
| Resource | Id | Skill | Level | Tool | Durability | Hardness | XP | Ticks | Drops | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ash | `tree_ash` | forestry | 1 | hatchet | 500 | 0 | 10 | 4 | 1 ash_log | provisional |
| Oak | `tree_oak` | forestry | 10 | hatchet | 850 | 8 | 17.5 | 4 | 1 oak_log | provisional |
| Willow | `tree_willow` | forestry | 20 | hatchet | 1225 | 16 | 26 | 4 | 1 willow_log | provisional |
| Maple | `tree_maple` | forestry | 30 | hatchet | 1600 | 24 | 35 | 4 | 1 maple_log | provisional |
| Yew | `tree_yew` | forestry | 42 | hatchet | 1975 | 32 | 44.5 | 4 | 1 yew_log | provisional |
| Ironwood | `tree_ironwood` | forestry | 54 | hatchet | 2350 | 40 | 54.5 | 4 | 1 ironwood_log | provisional |
| Spiritwood | `tree_spiritwood` | forestry | 66 | hatchet | 2700 | 50 | 64.5 | 4 | 1 spiritwood_log | provisional |
| Wyrmwood | `tree_wyrmwood` | forestry | 76 | hatchet | 3025 | 60 | 74.5 | 4 | 1 wyrmwood_log | provisional |
| Elder Starwood | `tree_starwood` | forestry | 86 | hatchet | 3325 | 72 | 84 | 4 | 1 starwood_log | provisional |
| Abyssal Worldroot | `tree_worldroot` | forestry | 95 | hatchet | 3650 | 90 | 95 | 4 | 1 worldroot_log | provisional |
<!-- /generated:resources -->
