# Quarrying

Quarrying was rebuilt after Forestry (Gathering overhaul). It is a damage race against the rock, not a tick timer.
Every number lives in `src/data/quarrying.ts` (`QUARRY`, `PICKAXE_STATS`, `MINE_SPECS`, `GEODES`); the engine
(`src/engine/skilling.ts`: `mineParts`, `mineHit`, `mineTick`, `mineOresPerHour`), the pacing pass (`src/data/content.ts`)
and the previews all read them. The balance calculator `tools/balance/quarrying.ts` models the same rules independently and
is the source of truth; `tools/sim.ts` checks the game against it (data, previews, 1→99 hours, real ticks, active play).

## A swing

One swing every 4 ticks (2.4 s, 1,500 an hour).

```
F   = L + roll,  roll ~ U[0.6, 1.4] × pickaxe damage          L = Quarrying level
F'  = R · (F / R)^0.6                                        resilience; R = rock level + its own-tier pickaxe's damage
f   = 1 − 0.75 · min(1, max(0, H − P) / H)                    penetration P (pickaxe + Deep Penetration) against hardness H
c   = min(35%, 10% + 0.1% · L + Critical Insight)            critical chance (none in shafts)
D   = F' · f · (crit ? 1.5 + Shattering Force : 1) · (1 + (speed + Stonebreaker + tempering) / 100) · (Winded ? 0.5 : 1)
```

`speed` is every speed bonus the game already has for Quarrying (gathering, Quarrying and skilling speed, the Sanctum's
`speed` fx, 1.5 per Honed rank); it counts in full (100%) as mining damage (80% before the min/max decision of 16 Dec 2026). Damage accumulates on the rock; when it reaches the
rock's durability an ore breaks. At most one ore a swing (three on a Surge Strike); the excess carries over, short of a whole ore.

Durability is derived, not typed: `round5(swings × own-level fresh hit)`, where the own-level hit uses the rock's own-tier
pickaxe, no resilience and no bonuses, and `swings = 2 + 0.07 · level` (Deep Runestone Seam 6, geode beds 8, Coal Shaft 9,
Abyssal Shaft 10). XP per ore is `targetRate(gathering, level) × share × 1.025 ÷ ore an hour` at the rock's own level,
unattended. Shares: seams 1.08 (Aetherium 1.12, Sunforged 1.18, Abyssal Aetherite 1.36), Runestone Vein 0.75, Deep Runestone
Seam, geode beds and Coal Shaft 0.8, Abyssal Shaft 0.88.

Near the one-ore ceiling some damage is lost to it. The preview then runs the same swing rules on a private fixed random stream
(`capRun`), so previews and play agree everywhere; the calculator uses the plain ratio there (it only matters for out-levelled rocks).

## Stamina

100 stamina; a swing costs 6 (Iron Endurance −1.5% a rank); 1.0 regenerates a tick (Second Wind +1.5% a rank). At 0 the miner is
**Winded**: mining continues at half damage, costs nothing and regenerates 1.5 a tick until full. Unattended that is 87.5% of fresh
damage. **Catch Breath** refills stamina, only while Winded, once every 300 ticks (`breathCd`, saved, so neither a reload nor a
restart resets it). Shafts use no stamina. Winded mining is training: it earns Runic Tokens.

## Vein Surges

Rolled per swing: 1/30 × (1 + Brass Astrolabe 1 + cape 0.5 + Vein Awareness 0.06 a rank). A window lasts 20 ticks; one at a time.
Seized (button or F), the next swing is a **Surge Strike**: ×(4 + 0.5 per Surge Mastery rank) damage, up to three ores, no Winded
penalty. A seized surge waits for the next swing while mining; it is never saved and never seized offline. No surges in shafts.

## Deposits

- Geode Bed (30) and Crystal Geode Bed (70) yield a Geode / Crystal Geode: a container that opens to exactly one gem by weight
  (Topaz/Moonstone/Ruby/Starlight Opal 61.5/25/10.5/3% and 41/33/20/6%, 478.8 and 767.7 GC expected). Gem Seeker raises the
  rarer weights by 4% a rank and takes it from Topaz. Geodes are never sold.
- Coal Shaft (65) and Abyssal Shaft (90): 3 Coal a break plus Runic / Sunforged Ore on 25% of breaks. No stamina, no crits, no surges.

## Pickaxes and tempering

Pickaxes are forged (two bars) and never bought; old ones can be sold. Damage/penetration: Bronze 6/0, Iron 16/10, Steel 25/22,
Mithryl 36/40, Adamantite 45/58, Cobalt 54/78, Runesteel 63/100, Drakeforged 70/116, Aetherium 75/128, Sunforged 84/152,
Abyssal Aetherite 90/172. From Cobalt a pickaxe can be tempered at Forging (59/69/77/83/93/99, the hatchet levels) with two bars
and 10–60 Heartwood: +3% mining damage.

## Stonewright's Hall

Twelve upgrades in the shared shop framework (`data/shops.ts`), 46 ranks, 245 tokens. Quarrying has no 25/50/75 milestones;
the Skillcape of Quarrying (99) gives +50% Vein Surge frequency and +5% extra ore. A save from before the rebuild (no `breathCd`)
already at 99 receives the cape once on load (the Collection Log guards against a second copy).

## Future work

Unattended, a miner is Winded about 26% of the time (26.1% measured in real ticks against the model's 25.0%). That makes stamina
restoration a natural optimisation for future Apothecary potions and familiars: a stamina effect can be added as a new modifier
(cost or regeneration) without changing the Quarrying model, and `tools/balance/quarrying.ts` already prices one (`costPct`, `regenPct`).
Keep the Winded phase reachable (the calculator's check) so Iron Endurance and Second Wind keep their value.

## Saves

`SkillActivity.dmg` is the damage on the current rock; `progress` counts swing ticks (0–3); `resting` means Winded. An old save
mid-ore keeps its share: `dmg = progress / old ticks × durability`.
