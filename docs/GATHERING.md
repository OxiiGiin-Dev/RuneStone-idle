# Gathering

Forestry, Quarrying and Relic Lore use the shared **durability** action. Angling, Farming, Beastcraft and Leyweaving
will keep their own mechanics (casts and bites, growth cycles, captures, wisps) and get their own engine modules.

## The durability action (`src/engine/gathering.ts`)

```
progress per action = Power × 100 / (100 + max(0, Hardness − Penetration))
                      × critMultiplier with probability Crit Chance %
a unit completes when progress reaches the resource's durability
excess progress:  none → lost · handling → kept × Handling % · full → kept
at most maxUnitsPerAction units per action; Efficiency % rolls once per unit for one extra unit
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

## Resources

<!-- generated:resources -->
| Resource | Id | Skill | Level | Tool | Durability | Hardness | XP | Ticks | Drops | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ash | `tree_ash` | forestry | 1 | hatchet | 500 | 0 | 25 | 4 | 1 ash_log | provisional |
<!-- /generated:resources -->
