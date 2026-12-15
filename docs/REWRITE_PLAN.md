# Content rewrite plan (working notes)

Naming rule: common real-world names stay; RuneScape-specific names get a light rename.
Approved: Magic tree → Spiritwood · Adamant → Adamantite · Runite → Runic Ore / Runesteel · Dragon → Drakeforged ·
Mithril → Mithryl · potions: Grand Combat Bastion, Supreme Warlord Flask, Astral Surge Flask.
No Training Method Types. New artisan activities are ordinary recipe tabs on the pace curve.

## Pass A (Phase 19): gathering + metal ladder

Id renames (all in `src/engine/migrate.ts`):
- Timber: birch → oak · elderwood → willow · duskwillow → yew · ironbark → ironwood · starlight (log, bow, rod, staff,
  chop, burn) → starwood. New: maple, spiritwood, worldroot. Levels 1/10/20/30/42/54/66/76/86/95.
- Ores: charstone → coal · obsidian_shard → adamantite_ore · astralite → runic_ore · solarite → sunforged_ore.
  cobalt_ore and aether_ore keep their ids. New: mithryl_ore, aetherite_ore.
- Metals (bars, gear, tools, arrows): obsidian → adamantite · astral → runesteel. bronze, iron, steel, cobalt,
  aetherium, sunforged keep their ids. New: mithryl, drakeforged, aetherite ("Abyssal Aetherite").
  Levels 1/12/22/34/44/54/64/72/78/88/95. Item tiers 1/2/3/4/5/6/7/7/8/8/8.
- Gems: amberglass → topaz · bloodgarnet → ruby · voidopal → starlight_opal (moonstone stays).
- Fish: mudskipper → minnow · silverfin_trout → trout · ironscale_pike → salmon · brinecrest_bass → lobster ·
  glimmer_eel → swordfish · stormfin_marlin → monkfish · abyssal_ray → shark · riftglass_koi → manta_ray ·
  suncrest_leviathan → starlight_leviathan. New: crayfish (1), abyssal_kraken (95). Levels 1/12/24/35/46/56/68/78/88/95.
- Potions: super_combat_bastion → grand_combat_bastion · extreme_warlord → supreme_warlord · astral_overload → astral_surge.

Gear power: authored per metal so that power at a given level stays close to the old 8-tier ladder
(Aetherium and Sunforged keep their old stats; Adamantite = old Obsidian; Cobalt = old Astral).

## Pass B (next): artisan tabs

Forging: Masterwork Tempering, Salvage Reforging (Refined Slag). Artificing: Glassblowing proper (Crystal Vial, Astral
Dust, Starlight Glass), Gemcutting (8 gems: Quartz, Topaz, Sapphire, Emerald, Ruby, Moonstone, Starlight Opal,
Prismatic Diamond; uncut from Quarrying), jewellery on Silver/Gold/Runesteel/Sunforged bars (Silver Ore 22, Gold Ore 32),
Clockwork Gears and Rift Lenses. Provisioning: Feast rework, Field Ration Preservation, Cooking Scraps → Standard Compost.
Pyromancy: Incense & Brazier (Pyromancy Ash, Ember Ash), Cremation Pyres (Soulbinding XP, Sanctified Ashes).
