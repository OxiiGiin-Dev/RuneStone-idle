import type { SkillDefinition, SkillId, SkillCategory } from '../types';

/** Skill registry. Skills still to come are declared with implemented:false so saves,
 *  the XP table and the sidebar already have a slot for them. */
export const SKILL_LIST: SkillDefinition[] = [
  { id: 'forestry', name: 'Forestry', mirrors: 'Woodcutting', category: 'gathering', icon: 'axe', color: '#7FB069', implemented: true,
    blurb: 'Fell timber across the realm. Felling Focus quickens your swing; Runic Nests fall from the canopy.' },
  { id: 'quarrying', name: 'Quarrying', mirrors: 'Mining', category: 'gathering', icon: 'pickaxe', color: '#B08968', implemented: true,
    blurb: 'Work ore seams until your stamina gives out. Strike a Vein Surge while it glows for a burst of ore.' },
  { id: 'angling', name: 'Angling', mirrors: 'Fishing', category: 'gathering', icon: 'fish', color: '#5FA8D3', implemented: true,
    blurb: 'Fish brooks, reefs, trenches and planar rifts. Better tackle lands double catches; rare hauls bring up Sunken Caskets and Pearl Fragments.' },
  { id: 'farming', name: 'Farming', mirrors: 'Farming', category: 'gathering', icon: 'leaf', color: '#8FD694', implemented: true,
    blurb: 'Tend herb beds for grimy herbs and raise crops in real-time plots. More plots open at levels 15, 35, 55 and 75.' },

  { id: 'pyromancy', name: 'Pyromancy', mirrors: 'Firemaking', category: 'artisan', icon: 'flame', color: '#F28C38', implemented: true,
    blurb: 'Feed the hearth. Warmth from your fire boosts all XP gained, and leaves ash for the apothecary.' },
  { id: 'forging', name: 'Forging', mirrors: 'Smithing', category: 'artisan', icon: 'hammer', color: '#C7D0D9', implemented: true,
    blurb: 'Smelt alloys and hammer out tools, blades and plate, from Bronze to Sunforged.' },
  { id: 'artificing', name: 'Artificing', mirrors: 'Fletching & Crafting', category: 'artisan', icon: 'bow', color: '#D9A566', implemented: true,
    blurb: 'String bows, fletch runic arrows, carve staves, stitch hide and cloth, and set enchanted jewellery.' },
  { id: 'apothecary', name: 'Apothecary', mirrors: 'Herblore', category: 'artisan', icon: 'flask', color: '#6FCF97', implemented: true,
    blurb: 'Wash grimy herbs, infuse them in water, then mix in a secondary ingredient: healing, accuracy, might, warding and boss resistances.' },
  { id: 'provisioning', name: 'Provisioning', mirrors: 'Cooking', category: 'artisan', icon: 'pot', color: '#E07A5F', implemented: true,
    blurb: 'Cook your catch into rations for auto-eat, and combine fish, herbs and pantry staples into Feasts that grant a 15-minute buff.' },
  { id: 'runecrafting', name: 'Runecrafting', mirrors: 'Runecrafting', category: 'artisan', icon: 'rune', color: '#9D8DF1', implemented: true,
    blurb: 'Imbue Blank Runestones at nine altars. Higher levels draw several runes from each stone; runes fuel Arcana spells and Ward Scrolls.' },

  { id: 'relicLore', name: 'Relic Lore', mirrors: 'Archaeology', category: 'lore', icon: 'landmark', color: '#D4AF37', implemented: true,
    blurb: 'Excavate ruins, restore damaged relics for large XP bursts, and awaken Relic Powers.' },
  { id: 'soulbinding', name: 'Soulbinding', mirrors: 'Summoning', category: 'lore', icon: 'paw', color: '#56CFE1', implemented: true,
    blurb: 'Bind Soul Charms and Spirit Shards into Familiar Pouches at the Soul Obelisk, then summon one familiar to work or fight beside you.' },
  { id: 'aethertech', name: 'Aethertech', mirrors: 'Invention', category: 'lore', icon: 'cog', color: '#F4D35E', implemented: true, unlock: { forging: 60, artificing: 60, runecrafting: 60 },
    blurb: 'Elite skill. Break surplus items into Aetheric components, augment high-tier gear so it gains Item XP, and fit it with gizmo perks.' },

  { id: 'vanguard', name: 'Vanguard', mirrors: 'Attack', category: 'combat', icon: 'sword', color: '#E5484D', implemented: true,
    blurb: 'Melee accuracy. Sets your proficiency bonus on d20 melee attack rolls.' },
  { id: 'might', name: 'Might', mirrors: 'Strength', category: 'combat', icon: 'chevrons', color: '#F2994A', implemented: true,
    blurb: 'Melee power. Your Might modifier is added to melee attack and damage rolls.' },
  { id: 'bulwark', name: 'Bulwark', mirrors: 'Defence', category: 'combat', icon: 'shield', color: '#5B8DEF', implemented: true,
    blurb: 'Armour Class, saving throws and the right to wear heavier armour.' },
  { id: 'vitality', name: 'Vitality', mirrors: 'Constitution', category: 'combat', icon: 'heart', color: '#EB5757', implemented: true, startLevel: 10,
    blurb: 'Ten hit points per level.' },
  { id: 'marksmanship', name: 'Marksmanship', mirrors: 'Ranged', category: 'combat', icon: 'target', color: '#6FCF97', implemented: true,
    blurb: 'Bows and arrows. Beats magic, loses to melee.' },
  { id: 'arcana', name: 'Arcana', mirrors: 'Magic', category: 'combat', icon: 'sparkles', color: '#38BDF8', implemented: true,
    blurb: 'Staves and spells. Beats melee, loses to ranged.' },
  { id: 'bounty', name: 'Bounty Hunting', mirrors: 'Slayer', category: 'combat', icon: 'skull', color: '#B48EAD', implemented: true,
    blurb: 'Take contracts from the Bounty Board. Some creatures can only be harmed by a seasoned hunter.' },
];

export const SKILLS = Object.fromEntries(SKILL_LIST.map(s => [s.id, s])) as Record<SkillId, SkillDefinition>;
export const SKILL_IDS = SKILL_LIST.map(s => s.id);
export const LIVE_SKILLS = SKILL_LIST.filter(s => s.implemented).map(s => s.id);
export const COMBAT_SKILLS: SkillId[] = ['vanguard', 'might', 'bulwark', 'vitality', 'marksmanship', 'arcana', 'bounty'];
export const CATEGORIES: { id: SkillCategory; name: string }[] = [
  { id: 'gathering', name: 'Gathering' }, { id: 'artisan', name: 'Artisan' },
  { id: 'lore', name: 'Lore' }, { id: 'combat', name: 'Combat' },
];
