# Recipes

Every recipe is a row in `content/recipes.json` (`RecipeDef`), with optional crafting stations in the same file.
A craft takes `ticks` ticks, then removes every input at once (or none, if any is short), adds the outputs and pays
`xp`. Crafting stops by itself when materials run out.

Validation refuses: unknown items or skills, zero or fractional quantities, a recipe that gives back at least as many
of an input as it takes (an endless loop), any item that can be crafted, through recipes, from itself (circular
crafting), and for playable skills an input nothing produces (no resource, recipe, monster, Exchange stock or
starter kit). The test suite also checks that no recipe made from Exchange goods sells for more than it costs.

<!-- generated:recipes -->
| Recipe | Skill | Level | Inputs | Outputs | XP | Ticks | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `forge_bronze_hatchet` | forging | 2 | 1 bronze_bar | 1 bronze_hatchet | 12.5 | 4 | provisional |
| `forge_iron_hatchet` | forging | 13 | 1 iron_bar | 1 iron_hatchet | 25 | 4 | provisional |
| `forge_steel_hatchet` | forging | 23 | 1 steel_bar | 1 steel_hatchet | 37.5 | 4 | provisional |
| `forge_mithryl_hatchet` | forging | 35 | 1 mithryl_bar | 1 mithryl_hatchet | 50 | 4 | provisional |
| `forge_adamantite_hatchet` | forging | 45 | 1 adamantite_bar | 1 adamantite_hatchet | 62.5 | 4 | provisional |
| `forge_cobalt_hatchet` | forging | 55 | 1 cobalt_bar | 1 cobalt_hatchet | 75 | 4 | provisional |
| `forge_runesteel_hatchet` | forging | 65 | 1 runesteel_bar | 1 runesteel_hatchet | 88 | 4 | provisional |
| `forge_aetherium_hatchet` | forging | 79 | 1 aetherium_bar | 1 aetherium_hatchet | 100 | 4 | provisional |
| `forge_sunforged_hatchet` | forging | 89 | 1 sunforged_bar | 1 sunforged_hatchet | 135 | 4 | provisional |
| `forge_aetherite_hatchet` | forging | 96 | 1 aetherite_bar | 1 aetherite_hatchet | 160 | 4 | provisional |
<!-- /generated:recipes -->
