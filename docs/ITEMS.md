# Items

Every item is a row in `content/items.json` (shape: `ItemDef` in `src/content/schema.ts`).

| Field | Meaning |
| --- | --- |
| `id` | stable save key; never renamed once shipped |
| `name`, `desc` | shown to players |
| `category` | vault grouping (log, ore, bar, tool…) |
| `icon`, `tint` | built-in glyph (`src/ui/icons.ts`) and colour; the icon also picks the art family |
| `tier` | visual tier 1–8 (art and border frame); a tool's ladder tier is separate |
| `value` | Gold Crowns; the Exchange buys at `value × sellRate` and sells at `value × buyMarkup` (`content/rules.json → economy`) |
| `stackable` | stacks in the vault |
| `buyable` / `sellable` | the Exchange may stock it / players may sell it |
| `rarity` | overrides the tier frame (drops, trophies) |
| `disabled` | kept for old saves but never obtainable or shown |
| `provisional` | numbers await approval; the game tags it |
| `consumable.buff` | using it applies a buff |

Rare enhancement materials (Heartwood, Tide Pearls, Living Loam…) are ordinary items with `sellable: false`.

<!-- generated:items -->
| Item | Id | Category | Tier | Value | Buyable | Sellable | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ash Log | `ash_log` | log | 1 | 8 | no | yes | — |
| Oak Log | `oak_log` | log | 2 | 18 | no | yes | — |
| Willow Log | `willow_log` | log | 3 | 40 | no | yes | — |
| Maple Log | `maple_log` | log | 3 | 60 | no | yes | — |
| Yew Log | `yew_log` | log | 4 | 85 | no | yes | — |
| Ironwood Log | `ironwood_log` | log | 5 | 190 | no | yes | — |
| Spiritwood Log | `spiritwood_log` | log | 6 | 270 | no | yes | — |
| Wyrmwood Log | `wyrmwood_log` | log | 7 | 360 | no | yes | — |
| Elder Starwood Log | `starwood_log` | log | 8 | 620 | no | yes | — |
| Abyssal Worldroot Log | `worldroot_log` | log | 8 | 800 | no | yes | — |
| Bronze Bar | `bronze_bar` | bar | 1 | 12 | yes | yes | — |
| Iron Bar | `iron_bar` | bar | 2 | 23 | yes | yes | — |
| Steel Bar | `steel_bar` | bar | 3 | 55 | yes | yes | — |
| Mithryl Bar | `mithryl_bar` | bar | 4 | 137 | yes | yes | — |
| Adamantite Bar | `adamantite_bar` | bar | 5 | 201 | yes | yes | — |
| Cobalt Bar | `cobalt_bar` | bar | 6 | 349 | yes | yes | — |
| Runesteel Bar | `runesteel_bar` | bar | 7 | 445 | yes | yes | — |
| Aetherium Bar | `aetherium_bar` | bar | 8 | 540 | yes | yes | — |
| Sunforged Ingot | `sunforged_bar` | bar | 8 | 869 | yes | yes | — |
| Abyssal Aetherite Bar | `aetherite_bar` | bar | 8 | 1081 | yes | yes | — |
| Bronze Hatchet | `bronze_hatchet` | tool | 1 | 12 | no | yes | — |
| Iron Hatchet | `iron_hatchet` | tool | 2 | 24 | no | yes | — |
| Steel Hatchet | `steel_hatchet` | tool | 3 | 58 | no | yes | — |
| Mithryl Hatchet | `mithryl_hatchet` | tool | 4 | 145 | no | yes | — |
| Adamantite Hatchet | `adamantite_hatchet` | tool | 5 | 213 | no | yes | — |
| Cobalt Hatchet | `cobalt_hatchet` | tool | 6 | 369 | no | yes | — |
| Runesteel Hatchet | `runesteel_hatchet` | tool | 7 | 471 | no | yes | — |
| Aetherium Hatchet | `aetherium_hatchet` | tool | 8 | 572 | no | yes | — |
| Sunforged Hatchet | `sunforged_hatchet` | tool | 8 | 921 | no | yes | — |
| Abyssal Aetherite Hatchet | `aetherite_hatchet` | tool | 8 | 1145 | no | yes | — |
<!-- /generated:items -->
