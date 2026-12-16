# Tools

Every gathering tool is a row in `content/tools.json` pointing at its item in `content/items.json`. A tool stores up
to six universal attributes; an attribute it lacks is **absent**, not zero, and simply does not apply.

<!-- generated:tool-units -->
| Attribute | Key | Unit | Range |
| --- | --- | --- | --- |
| Power | `power` | progress points per action | 0–5000 |
| Speed | `speed` | % faster actions (additive) | 0–100 |
| Crit Chance | `critChance` | % chance per action | 0–100 |
| Penetration | `penetration` | hardness points ignored | 0–1000 |
| Efficiency | `efficiency` | % chance of one extra unit per unit | 0–100 |
| Handling | `handling` | % of excess progress carried into the next unit | 0–100 |
<!-- /generated:tool-units -->

How each attribute acts is defined once, in `src/engine/gathering.ts` (docs/GATHERING.md). Modifiers from buffs and
shops add to a tool's attributes through `src/engine/modifiers.ts` (docs/BALANCE.md).

## Families

- **Ladders** (`tier` 1–10): Forestry hatchets, Quarrying pickaxes, Relic Lore mattocks. Validation requires tiers
  1…n without gaps, Power rising with tier and level never falling. Provisional use levels 1, 10 … 90.
- **Method tools** (no tier): Angling's net, rod, fly rod, crab cage and harpoon; Beastcraft's traps and snares.
- **None**: Farming uses no tools.

Gathering tools are crafted, never stocked by the Exchange (validation refuses it and `exchangeStock` filters them);
spare tools can be sold; tools on the toolbelt cannot (they are not in the vault).

## All tools

<!-- generated:tools -->
| Tool | Id | Skill | Type | Tier | Level | power | speed | critChance | penetration | efficiency | handling | Enhancement | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Bronze Hatchet | `bronze_hatchet` | forestry | hatchet | 1 | 1 | 100 | 0 | 2 | 0 | 0 | 50 | — | starter, provisional |
| Iron Hatchet | `iron_hatchet` | forestry | hatchet | 2 | 10 | 170 | 1 | 2.5 | 8 | 1 | 54 | — | provisional |
| Steel Hatchet | `steel_hatchet` | forestry | hatchet | 3 | 20 | 245 | 2 | 3 | 16 | 2 | 58 | — | provisional |
| Mithryl Hatchet | `mithryl_hatchet` | forestry | hatchet | 4 | 30 | 320 | 3 | 3.5 | 24 | 3 | 62 | — | provisional |
| Adamantite Hatchet | `adamantite_hatchet` | forestry | hatchet | 5 | 40 | 395 | 4 | 4 | 32 | 4 | 66 | — | provisional |
| Cobalt Hatchet | `cobalt_hatchet` | forestry | hatchet | 6 | 50 | 470 | 5 | 4.5 | 40 | 5 | 70 | tempering | provisional |
| Runesteel Hatchet | `runesteel_hatchet` | forestry | hatchet | 7 | 60 | 540 | 6 | 5 | 50 | 6 | 74 | tempering | provisional |
| Aetherium Hatchet | `aetherium_hatchet` | forestry | hatchet | 8 | 70 | 605 | 7 | 5.5 | 60 | 7 | 78 | tempering | provisional |
| Sunforged Hatchet | `sunforged_hatchet` | forestry | hatchet | 9 | 80 | 665 | 8 | 6 | 72 | 8 | 82 | tempering | provisional |
| Abyssal Aetherite Hatchet | `aetherite_hatchet` | forestry | hatchet | 10 | 90 | 730 | 10 | 7 | 90 | 10 | 88 | tempering | provisional |
<!-- /generated:tools -->

## Enhancements

<!-- generated:enhancements -->
| Enhancement | Skills | Applies to | Status |
| --- | --- | --- | --- |
| Hatchet and Pickaxe Tempering | forestry, quarrying | hatchet, pickaxe | planned |
| Tackle Rigging | angling | fishingNet, fishingRod, flyRod, crabCage, harpoon | planned |
| Soil Cultivation | farming | patch | planned |
| Trap Imbuement | beastcraft | trap | planned |
| Focus Attunement | leyweaving | player | planned |
| Restoration Expertise | relicLore | player | planned |
<!-- /generated:enhancements -->
