# Skills

29 skills in five categories, all in `content/skills.json`. A skill's `status` decides how it appears:
**live** (playable, balanced), **preview** (playable, provisional numbers, tagged "Preview"), **planned** (listed,
not playable). Category order in the file is the sidebar order. Ids are save keys.

<!-- generated:skills -->
| Category | Skill | Id | RS3 equivalent | Status |
| --- | --- | --- | --- | --- |
| Gathering | Forestry | `forestry` | Woodcutting | preview |
| Gathering | Quarrying | `quarrying` | Mining | planned |
| Gathering | Angling | `angling` | Fishing | planned |
| Gathering | Farming | `farming` | Farming | planned |
| Gathering | Beastcraft | `beastcraft` | Hunter | planned |
| Gathering | Leyweaving | `leyweaving` | Divination | planned |
| Gathering | Relic Lore | `relicLore` | Archaeology | planned |
| Artisan | Forging | `forging` | Smithing | preview |
| Artisan | Artificing | `artificing` | Crafting | planned |
| Artisan | Bowcraft | `bowcraft` | Fletching | planned |
| Artisan | Pyromancy | `pyromancy` | Firemaking | planned |
| Artisan | Provisioning | `provisioning` | Cooking | planned |
| Artisan | Apothecary | `apothecary` | Herblore | planned |
| Artisan | Runecrafting | `runecrafting` | Runecrafting | planned |
| Artisan | Homesteading | `homesteading` | Construction | planned |
| Combat | Vanguard | `vanguard` | Attack | planned |
| Combat | Might | `might` | Strength | planned |
| Combat | Bulwark | `bulwark` | Defence | planned |
| Combat | Vitality | `vitality` | Constitution | planned |
| Combat | Marksmanship | `marksmanship` | Ranged | planned |
| Combat | Arcana | `arcana` | Magic | planned |
| Combat | Devotion | `devotion` | Prayer | planned |
| Combat | Soulbinding | `soulbinding` | Summoning | planned |
| Combat | Gravebinding | `gravebinding` | Necromancy | planned |
| Support | Wayfaring | `wayfaring` | Agility | planned |
| Support | Shadowcraft | `shadowcraft` | Thieving | planned |
| Support | Bounty Hunting | `bounty` | Slayer | planned |
| Support | Delving | `delving` | Dungeoneering | planned |
| Elite | Aethertech | `aethertech` | Invention | planned |
<!-- /generated:skills -->

Elite skills carry an `unlock` map of other skill levels (Aethertech: Forging, Artificing and Runecrafting 60).
Vitality starts at level 10 (`startLevel`).

## Skill shops (Runic Tokens)

Runic Tokens are earned while any activity runs (rate in `content/rules.json → runicTokens`, V1's approved
universal rate of about one per two hours). Each skill shop is a row in `content/shops.json`; upgrades are data
(`maxRank`, `costs` per rank, `modifiers` per rank) and are bought with `buyUpgrade`. Shop modifiers are added after
pool limits (docs/BALANCE.md). Shops are separate from equipment enhancements.

<!-- generated:shops -->
| Shop | Skill | Upgrades |
| --- | --- | --- |
| Forester's Lodge | forestry | catalog not designed yet |
| Stonewright's Hall | quarrying | catalog not designed yet |
| Tidekeeper's Guild | angling | catalog not designed yet |
| Harvesters' Hall | farming | catalog not designed yet |
| Hunter's Enclave | beastcraft | catalog not designed yet |
| Leykeeper's Sanctuary | leyweaving | catalog not designed yet |
| Antiquarian's Society | relicLore | catalog not designed yet |
<!-- /generated:shops -->
