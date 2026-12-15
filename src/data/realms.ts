import type { CombatStyle, DamageType, SaveId } from '../types';

/* ============================================================================
 * Realms, creature families and the roster table.
 * Every standard Bestiary entry is one short row: name, level, style, family.
 * monsters.ts expands a row into a CombatEntity from three declarative sources:
 * the level curve (STAT_CURVE), the family (shape and loot template) and the
 * realm (loot tier, element, keepsake). Nothing here imports the item registry.
 * ========================================================================== */

export interface Realm {
  id: string; name: string; short: string; levels: [number, number]; tint: string; element: DamageType;
  /** Loot pool by role; families pick from it. All are existing vault items. */
  pool: { reagent: [string, string]; hide: string; cloth: string; herb: string; ore: string; bar: string; gem: string; food: string; arrows: string; log: string; rune: string };
  /** Rare keepsake from every creature of the realm, and the drop only a Superior Elite carries. */
  keepsake: [string, string]; superior: [string, string];
}
const pool = (reagent: [string, string], hide: string, cloth: string, herb: string, ore: string, bar: string, gem: string, food: string, arrows: string, log: string, rune: string) =>
  ({ reagent, hide, cloth, herb, ore, bar, gem, food, arrows, log, rune });

export const REALMS: Realm[] = [
  { id: 'wilds', name: 'Whispering Wilds & Borderlands', short: 'Whispering Wilds', levels: [1, 15], tint: '#8FD694', element: 'poison',
    pool: pool(['beetle_shell', 'boar_tusk'], 'rough_hide', 'linen_bolt', 'bitterleaf', 'copper_ore', 'bronze_bar', 'topaz', 'hearth_bread', 'bronze_arrows', 'ash_log', 'ember_rune'),
    keepsake: ['keepsake_wilds', 'Whisperwood Charm'], superior: ['superior_wilds', "Packleader's Fang"] },
  { id: 'fen', name: 'Sunken Fen & Mistwood', short: 'Sunken Fen', levels: [15, 30], tint: '#6A994E', element: 'poison',
    pool: pool(['venom_sac', 'ember_ash'], 'lurker_hide', 'wispcloth', 'silvermint', 'iron_ore', 'iron_bar', 'topaz', 'smoked_trout', 'iron_arrows', 'oak_log', 'tide_rune'),
    keepsake: ['keepsake_fen', 'Mistwood Lantern'], superior: ['superior_fen', 'Fenlord Signet'] },
  { id: 'ironcrag', name: 'Ironcrag Mines & Deep Caverns', short: 'Ironcrag Mines', levels: [30, 45], tint: '#B9C0C7', element: 'fire',
    pool: pool(['cave_moss', 'ground_bone'], 'lurker_hide', 'wispcloth', 'gloomcap', 'coal', 'steel_bar', 'moonstone', 'venison_pie', 'steel_arrows', 'willow_log', 'terra_rune'),
    keepsake: ['keepsake_ironcrag', 'Deepvein Geode'], superior: ['superior_ironcrag', 'Foreman’s Brand'] },
  { id: 'bloodthorn', name: 'Bloodthorn Vale & Ancient Ruins', short: 'Bloodthorn Vale', levels: [45, 60], tint: '#B48EAD', element: 'arcane',
    pool: pool(['venom_sac', 'crimson_golem_core'], 'stalker_pelt', 'gloomweave', 'tidekelp', 'adamantite_ore', 'mithryl_bar', 'moonstone', 'venison_pie', 'mithryl_arrows', 'yew_log', 'rime_rune'),
    keepsake: ['keepsake_bloodthorn', 'Bloodthorn Rose'], superior: ['superior_bloodthorn', 'Ruinwarden Seal'] },
  { id: 'ashen', name: 'Ashen Wastes & Obsidian Peaks', short: 'Ashen Wastes', levels: [60, 75], tint: '#F2683C', element: 'fire',
    pool: pool(['wyvern_scale', 'crimson_golem_core'], 'stalker_pelt', 'gloomweave', 'bloodthorn', 'runic_ore', 'adamantite_bar', 'ruby', 'spiced_stew', 'adamantite_arrows', 'ironwood_log', 'astral_rune'),
    keepsake: ['keepsake_ashen', 'Cinderglass Idol'], superior: ['superior_ashen', 'Ashen Warlord Crest'] },
  { id: 'coast', name: 'Shattered Coast & Abyssal Depths', short: 'Shattered Coast', levels: [75, 90], tint: '#56CFE1', element: 'frost',
    pool: pool(['ground_bone', 'wyvern_scale'], 'prowler_hide', 'rimesilk', 'wyrmgrass', 'aether_ore', 'cobalt_bar', 'ruby', 'spiced_stew', 'cobalt_arrows', 'wyrmwood_log', 'veil_rune'),
    keepsake: ['keepsake_coast', 'Drowned Compass'], superior: ['superior_coast', 'Tidebreaker Pearl'] },
  { id: 'astral', name: 'Astral Plane', short: 'Astral Plane', levels: [90, 102], tint: '#B48EF7', element: 'veil',
    pool: pool(['void_crystal', 'wyvern_scale'], 'prowler_hide', 'rimesilk', 'starlight_lotus', 'sunforged_ore', 'aetherium_bar', 'starlight_opal', 'wyrmfeast_platter', 'aetherium_arrows', 'starwood_log', 'void_rune'),
    keepsake: ['keepsake_astral', 'Starglass Prism'], superior: ['superior_astral', 'Archon’s Halo Shard'] },
  { id: 'sanctum', name: 'Sunforged Sanctum', short: 'Sunforged Sanctum', levels: [102, 115], tint: '#F5B942', element: 'fire',
    pool: pool(['void_crystal', 'ground_bone'], 'prowler_hide', 'rimesilk', 'abyssal_nightshade', 'sunforged_ore', 'sunforged_bar', 'starlight_opal', 'wyrmfeast_platter', 'sunforged_arrows', 'starwood_log', 'sunfire_rune'),
    keepsake: ['keepsake_sanctum', 'Sunforged Laurel'], superior: ['superior_sanctum', 'Praetorian Sunmark'] },
];
export const REALM: Record<string, Realm> = Object.fromEntries(REALMS.map(r => [r.id, r]));
export const KEEPSAKE_CHANCE = 1 / 300;
export const SUPERIOR = { chance: 1 / 50, hp: 3, ac: 2, reward: 4, dropChance: 0.25 };

/** [level, HP, AC, attack bonus, average hit, GC low, GC high]: the balance curve the original thirteen creatures were tuned on, carried on to 115. */
export const STAT_CURVE: number[][] = [
  [1, 16, 9, 1, 2.5, 2, 8], [5, 40, 10, 2, 4.5, 5, 20], [10, 70, 12, 4, 6.5, 15, 50], [18, 110, 13, 5, 9, 25, 80], [25, 140, 16, 7, 11, 40, 110],
  [32, 180, 18, 9, 15.5, 70, 200], [40, 250, 21, 12, 18.5, 120, 320], [48, 300, 22, 12, 21, 150, 400], [58, 460, 24, 13, 27, 300, 800], [66, 560, 27, 17, 30.5, 400, 1000],
  [74, 700, 29, 18, 35.5, 600, 1500], [84, 1000, 32, 19, 41, 1000, 2600], [92, 1400, 33, 20, 48, 1800, 4200], [100, 1650, 35, 21, 52, 2200, 5000], [115, 2200, 38, 23, 60, 3000, 6500],
];
export function curve(level: number): number[] {
  const c = STAT_CURVE;
  if (level <= c[0][0]) return c[0];
  for (let i = 1; i < c.length; i++) if (level <= c[i][0]) { const a = c[i - 1], b = c[i], t = (level - a[0]) / (b[0] - a[0]); return a.map((v, k) => v + (b[k] - v) * t); }
  return c[c.length - 1];
}

export type LootKind = 'beast' | 'folk' | 'caster' | 'undead' | 'earth' | 'plant' | 'greater';
export interface Family { name: string; hp: number; ac: number; dmg: number; die: number; save: SaveId; loot: LootKind; icon: string; tint: string; elemental?: boolean; blurb: string }
export const FAMILIES: Record<string, Family> = {
  vermin:     { name: 'Vermin',     hp: 0.85, ac: -1, dmg: 0.9,  die: 6,  save: 'reflex',    loot: 'beast',   icon: 'rat',      tint: '#C9A28B', blurb: 'Quick, hungry and never alone in' },
  beast:      { name: 'Beast',      hp: 1,    ac: 0,  dmg: 1,    die: 8,  save: 'fortitude', loot: 'beast',   icon: 'boar',     tint: '#B08968', blurb: 'A predator that hunts' },
  folk:       { name: 'Humanoid',   hp: 0.95, ac: 1,  dmg: 1,    die: 8,  save: 'reflex',    loot: 'folk',    icon: 'hood',     tint: '#7FB069', blurb: 'An outlaw who has made a living in' },
  caster:     { name: 'Spellcaster', hp: 0.85, ac: 0, dmg: 1.1,  die: 8,  save: 'will',      loot: 'caster',  icon: 'hood',     tint: '#9D8DF1', elemental: true, blurb: 'Works forbidden craft in' },
  undead:     { name: 'Undead',     hp: 1.05, ac: 0,  dmg: 1,    die: 8,  save: 'will',      loot: 'undead',  icon: 'sentinel', tint: '#A8B5C4', blurb: 'Something that should have stayed buried in' },
  elemental:  { name: 'Elemental',  hp: 0.95, ac: 1,  dmg: 1.05, die: 10, save: 'reflex',    loot: 'earth',   icon: 'wisp',     tint: '#F28C38', elemental: true, blurb: 'Raw element given a temper, loose in' },
  construct:  { name: 'Construct',  hp: 1.15, ac: 1,  dmg: 0.9,  die: 10, save: 'fortitude', loot: 'earth',   icon: 'gargoyle', tint: '#8E9AAF', blurb: 'Built to guard, and still guarding,' },
  plant:      { name: 'Plant',      hp: 1.15, ac: -1, dmg: 0.95, die: 8,  save: 'fortitude', loot: 'plant',   icon: 'lurker',   tint: '#6FCF97', blurb: 'Rooted, patient and older than the paths of' },
  dragon:     { name: 'Dragonkin',  hp: 1.1,  ac: 1,  dmg: 1.1,  die: 10, save: 'fortitude', loot: 'greater', icon: 'wyvern',   tint: '#56CFE1', elemental: true, blurb: 'Scaled, winged and territorial over' },
  demon:      { name: 'Demon',      hp: 1.05, ac: 0,  dmg: 1.1,  die: 10, save: 'will',      loot: 'greater', icon: 'brute',    tint: '#E5484D', blurb: 'Slipped through a crack in the world into' },
  aberration: { name: 'Aberration', hp: 1,    ac: 0,  dmg: 1.05, die: 8,  save: 'will',      loot: 'greater', icon: 'weaver',   tint: '#B48EF7', elemental: true, blurb: 'A wrong shape that drifts through' },
  giant:      { name: 'Giant',      hp: 1.25, ac: -1, dmg: 1.05, die: 12, save: 'fortitude', loot: 'greater', icon: 'brute',    tint: '#D9A566', blurb: 'Big enough to be a landmark in' },
  celestial:  { name: 'Celestial',  hp: 1,    ac: 1,  dmg: 1.05, die: 10, save: 'will',      loot: 'greater', icon: 'sentinel', tint: '#F4D35E', blurb: 'A warden of the high planes, posted to' },
};

type S = 'm' | 'r' | 'g';
export const STYLE: Record<S, CombatStyle> = { m: 'melee', r: 'ranged', g: 'magic' };
/** [name, level, style, family, Bounty Hunting gate?, damage type override?] */
export type RosterRow = [string, number, S, string, number?, DamageType?];
export const ROSTER: Record<string, RosterRow[]> = {
  wilds: [['Field Rat', 2, 'm', 'vermin'], ['Moss Beetle', 3, 'm', 'vermin'], ['Creek Serpent', 4, 'm', 'beast'], ['Swamp Toad', 6, 'r', 'beast'], ['Briar Goblin', 7, 'm', 'folk'], ['Feral Boar', 8, 'm', 'beast'],
    ['Outlaw Cutpurse', 9, 'm', 'folk'], ['Thorn Wolf', 11, 'm', 'beast'], ['Poacher Scout', 12, 'r', 'folk'], ['Fungal Crawler', 13, 'g', 'plant', 0, 'poison'], ['Hedge Mage', 14, 'g', 'caster', 0, 'arcane'], ['Grave Ghoul', 15, 'm', 'undead']],
  fen: [['Acidic Newt', 16, 'r', 'beast', 0, 'poison'], ['Wisp Lantern', 17, 'g', 'elemental', 0, 'fire'], ['Mire Witch', 19, 'g', 'caster'], ['Fen Stalker', 20, 'r', 'beast'], ['Sunken Corsair', 21, 'm', 'folk'], ['Cursed Scarecrow', 22, 'm', 'construct'],
    ['Duskwood Ranger', 23, 'r', 'folk'], ['Barrow Wight', 24, 'm', 'undead'], ['Plague Doctor', 26, 'g', 'caster'], ['Willow Treant', 27, 'm', 'plant'], ['River Troll', 29, 'm', 'giant']],
  ironcrag: [['Kobold Sapper', 30, 'r', 'folk'], ['Cave Basilisk', 31, 'm', 'beast'], ['Crystal Spider', 33, 'r', 'vermin'], ['Cinder Hound', 34, 'm', 'beast', 0, 'fire'], ['Magma Slug', 35, 'g', 'elemental'], ['Deep Dwarf Renegade', 36, 'm', 'folk'],
    ['Clockwork Automaton', 37, 'm', 'construct'], ['Stone Gargoyle', 38, 'm', 'construct'], ['Ore Golem', 39, 'm', 'construct'], ['Drow Shadowblade', 41, 'r', 'folk', 30], ['Runebound Sentinel', 42, 'g', 'construct', 0, 'arcane'], ['Subterranean Horror', 44, 'g', 'aberration']],
  bloodthorn: [['Amber Scorpion', 45, 'm', 'beast', 0, 'poison'], ['Cultist Zealot', 46, 'g', 'caster'], ['Bloodthorn Druid', 47, 'g', 'caster', 0, 'poison'], ['Skeletal Centurion', 49, 'm', 'undead'], ['Harpy Windcaller', 52, 'r', 'beast'], ['Flesh Golem', 51, 'm', 'construct'],
    ['Ogre Brute', 53, 'm', 'giant'], ['Spectral Banshee', 54, 'g', 'undead', 42, 'arcane'], ['Manticore', 55, 'r', 'beast', 40], ['Grove Guardian', 57, 'm', 'plant']],
  ashen: [['Brimstone Imp', 60, 'g', 'demon', 0, 'fire'], ['Ash Elemental', 61, 'g', 'elemental'], ['Hellhound Packleader', 62, 'm', 'demon', 0, 'fire'], ['Cinder Knight', 63, 'm', 'folk'], ['Frostbound Yeti', 64, 'm', 'giant', 0, 'frost'], ['Pyre Revenant', 65, 'm', 'undead', 0, 'fire'],
    ['Crimson Inquisitor', 67, 'g', 'caster'], ['Obsidian Drake', 68, 'r', 'dragon', 55], ['Thunderbird', 69, 'r', 'beast'], ['Dread Necromancer', 70, 'g', 'caster', 58, 'veil'], ['Volcanic Wyvern', 72, 'g', 'dragon'], ['Slag Colossus', 73, 'm', 'construct']],
  coast: [['Kraken Tentacle', 75, 'm', 'aberration', 0, 'physical'], ['Tidecaller Siren', 76, 'g', 'caster'], ['Depths Stalker', 77, 'r', 'beast'], ['Shadowstalker Assassin', 78, 'r', 'folk'], ['Sunken Paladin', 79, 'm', 'undead'], ['Coral Behemoth', 83, 'm', 'giant'],
    ['Nightmare Steed', 81, 'm', 'demon'], ['Void Weaver', 82, 'g', 'aberration', 70, 'veil'], ['Storm Giant', 85, 'r', 'giant'], ['Blight Hydra', 87, 'm', 'dragon', 78, 'poison'], ['Arcane Horror', 89, 'g', 'aberration', 0, 'arcane']],
  astral: [['Astral Inquisitor', 90, 'g', 'caster'], ['Aetherium Golem', 91, 'm', 'construct'], ['Starlight Phoenix', 93, 'g', 'elemental', 0, 'fire'], ['Radiant Valkyrie', 94, 'm', 'celestial'], ['Solar Griffin', 95, 'r', 'beast'], ['Abyssal Dreadlord', 96, 'm', 'demon'],
    ['Void Leviathan Spawn', 98, 'g', 'aberration'], ['Chrono-Warden', 99, 'r', 'construct'], ['Rift Archon', 101, 'g', 'celestial', 88, 'veil']],
  sanctum: [['Celestial Seraph', 102, 'r', 'celestial'], ['Sunforged Praetorian', 103, 'm', 'folk'], ['Eldritch Watcher', 105, 'g', 'aberration', 0, 'veil'], ['Oblivion Knight', 106, 'm', 'undead', 0, 'veil'], ['Starborn Oracle', 108, 'g', 'caster', 0, 'arcane'], ['Runic Titan', 109, 'm', 'giant'],
    ['Apex Chimera', 111, 'r', 'dragon', 92], ['Nether Dragon', 113, 'g', 'dragon', 95, 'veil']],
};
/** Where the original thirteen creatures and three bosses belong. */
export const LEGACY: Record<string, [string, string]> = {
  barrow_rat: ['wilds', 'vermin'], thicket_boar: ['wilds', 'beast'], hollow_poacher: ['wilds', 'folk'], bog_lurker: ['fen', 'beast'], ember_wisp: ['fen', 'elemental'], stonehide_brute: ['ironcrag', 'giant'],
  rift_stalker: ['bloodthorn', 'beast'], hollow_acolyte: ['bloodthorn', 'caster'], ironclad_gargoyle: ['bloodthorn', 'construct'], rimebound_sentinel: ['ashen', 'undead'], veil_prowler: ['ashen', 'aberration'],
  abyssal_wyvern: ['coast', 'dragon'], sunscar_colossus: ['astral', 'giant'], old_mossjaw: ['fen', 'beast'], korvax: ['ashen', 'construct'], vespera: ['astral', 'aberration'],
};

/** New bosses. Numbers come from the level curve; each phase lists its special as a share of an on-level player's HP. */
export interface BossPhaseRow { name: string; at: number; text: string; style: S; attacks: 1 | 2;
  special: { name: string; every: number; warn: 1 | 2; telegraph: string; type: DamageType; save: SaveId; share: number; shieldTier?: number; armorTier?: number; entangle?: boolean } }
export interface BossRow { id: string; name: string; title: string; level: number; realm: string; family: string; hp: number; desc: string; recommended: string; trophy: [string, string]; tint: string; icon: string; legendary?: number; phases: BossPhaseRow[] }
export const BOSS_ROWS: BossRow[] = [
  { id: 'arachne', name: 'Broodmother Arachne', title: 'the Silk Matron', level: 25, realm: 'fen', family: 'beast', hp: 900, tint: '#9AA86B', icon: 'weaver', trophy: ['trophy_arachne', "Arachne's Spinneret"],
    desc: 'Every thread in the Mistwood leads back to her larder.', recommended: 'Combat 28+, Antivenom & Ward Elixir, melee for advantage while she spits',
    phases: [
      { name: 'Web-spinner', at: 100, text: 'Arachne descends on a single thread.', style: 'r', attacks: 1, special: { name: 'Venom Spray', every: 5, warn: 1, telegraph: 'Her fangs bead with green venom…', type: 'poison', save: 'fortitude', share: 0.45 } },
      { name: 'Brood Frenzy', at: 50, text: 'The egg sacs split. She comes down among her brood, biting twice a turn.', style: 'm', attacks: 2, special: { name: 'Hatchling Swarm', every: 4, warn: 1, telegraph: 'The floor ripples with hatchlings…', type: 'poison', save: 'reflex', share: 0.6 } }] },
  { id: 'kaelen', name: 'Kaelen', title: 'the Iron Tyrant', level: 45, realm: 'ironcrag', family: 'folk', hp: 2600, tint: '#B9C0C7', icon: 'gargoyle', trophy: ['trophy_kaelen', "Tyrant's Gauntlet"],
    desc: 'He chained the deep mines to his name, and then chained himself to the armour.', recommended: 'Combat 48+, a Mithryl shield or better, Grand Combat Bastion',
    phases: [
      { name: 'Iron Guard', at: 100, text: 'Kaelen plants his tower shield.', style: 'm', attacks: 1, special: { name: "Tyrant's Cleave", every: 5, warn: 1, telegraph: 'Kaelen hauls his greataxe back…', type: 'physical', save: 'reflex', share: 0.45, shieldTier: 4 } },
      { name: 'Unchained', at: 45, text: 'He throws the shield aside and swings twice a turn.', style: 'm', attacks: 2, special: { name: 'Earthshatter', every: 4, warn: 1, telegraph: 'The axe rises over his head…', type: 'physical', save: 'fortitude', share: 0.55, shieldTier: 4 } }] },
  { id: 'sylvara', name: 'Lady Sylvara', title: 'Mistress of Thorns', level: 62, realm: 'bloodthorn', family: 'plant', hp: 4800, tint: '#C2436B', icon: 'lurker', trophy: ['trophy_sylvara', 'Crown of Thorns'],
    desc: 'The Vale blooms because she feeds it.', recommended: 'Combat 68+, Antivenom & Ward Elixir, ranged for advantage',
    phases: [
      { name: 'The Briar Court', at: 100, text: 'Roses turn to follow you.', style: 'g', attacks: 1, special: { name: 'Thornlash', every: 5, warn: 1, telegraph: 'Briars coil back like springs…', type: 'poison', save: 'reflex', share: 0.5 } },
      { name: 'Bloodpetal Storm', at: 60, text: 'Petals fill the air like knives.', style: 'r', attacks: 2, special: { name: 'Strangling Vines', every: 5, warn: 1, telegraph: 'Roots break the flagstones under your feet…', type: 'poison', save: 'fortitude', share: 0.5, entangle: true } },
      { name: 'Heartwood', at: 25, text: 'Sylvara opens the great rose at the heart of the court.', style: 'g', attacks: 1, special: { name: 'Heartwood Bloom', every: 6, warn: 2, telegraph: 'The great rose drinks every colour from the Vale!', type: 'poison', save: 'will', share: 1 } }] },
  { id: 'xylaroth', name: 'Xylaroth', title: 'the Astral Leviathan', level: 78, realm: 'coast', family: 'aberration', hp: 8000, tint: '#56CFE1', icon: 'wyvern', trophy: ['trophy_xylaroth', 'Leviathan Scale'],
    desc: 'It swam in from between the stars and the tide came with it.', recommended: 'Combat 88+, Dragonfire & Rift Shield, ranged for advantage',
    phases: [
      { name: 'Deepcurrent', at: 100, text: 'The sea stands up.', style: 'g', attacks: 1, special: { name: 'Tidal Rift', every: 5, warn: 1, telegraph: 'The water tears open along a bright seam…', type: 'veil', save: 'reflex', share: 0.5 } },
      { name: 'Crushing Coils', at: 55, text: 'Xylaroth hauls itself onto the rocks and strikes twice a turn.', style: 'm', attacks: 2, special: { name: 'Constrict', every: 5, warn: 1, telegraph: 'A coil as thick as a tower closes around you…', type: 'physical', save: 'fortitude', share: 0.45, armorTier: 7 } },
      { name: 'Starfall Tide', at: 25, text: 'Stars shine up through the water.', style: 'g', attacks: 1, special: { name: 'Astral Maelstrom', every: 6, warn: 2, telegraph: 'The whole tide draws back into its throat!', type: 'veil', save: 'will', share: 1.05 } }] },
  { id: 'malakor', name: 'Malakor', title: 'Lord of the Shattered Forge', level: 92, realm: 'ashen', family: 'demon', hp: 12500, tint: '#F2683C', icon: 'brute', trophy: ['trophy_malakor', 'Shattered Anvil'],
    desc: 'He broke the first forge so that nothing made after it could rival him.', recommended: 'Combat 100+, Dragonfire & Rift Shield, an Elder Sovereign Flask, a tier 6 shield or magic',
    phases: [
      { name: 'Forge-lord', at: 100, text: 'Malakor lifts a hammer the size of a door.', style: 'm', attacks: 1, special: { name: 'Anvil Slam', every: 5, warn: 1, telegraph: 'The hammer goes up…', type: 'physical', save: 'reflex', share: 0.5, shieldTier: 6 } },
      { name: 'Slagstorm', at: 60, text: 'The broken forge vomits fire.', style: 'g', attacks: 2, special: { name: 'Rain of Slag', every: 4, warn: 1, telegraph: 'Molten iron arcs overhead…', type: 'fire', save: 'reflex', share: 0.5 } },
      { name: 'Forgebreak', at: 25, text: 'He cracks the anvil for the second time.', style: 'm', attacks: 1, special: { name: 'Forgebreak', every: 6, warn: 2, telegraph: 'Every ember in the Wastes rushes to his hammer!', type: 'fire', save: 'fortitude', share: 1.1 } }] },
  { id: 'morgath', name: 'Morgath', title: 'Sovereign of the Abyss', level: 100, realm: 'coast', family: 'undead', hp: 16000, tint: '#7A6FF0', icon: 'sentinel', trophy: ['trophy_morgath', 'Abyssal Diadem'],
    desc: 'A drowned king who kept his court, his crown and his grudge.', recommended: 'Level 99 combat, Dragonfire & Rift Shield, an Elder Sovereign Flask, a Feast and a familiar',
    phases: [
      { name: 'The Abyssal Throne', at: 100, text: 'Morgath does not rise. The dark does it for him.', style: 'g', attacks: 1, special: { name: 'Drowning Dark', every: 5, warn: 1, telegraph: 'The light is going out of the water…', type: 'veil', save: 'will', share: 0.5 } },
      { name: 'The Drowned Court', at: 60, text: 'His court surfaces around you, bows drawn.', style: 'r', attacks: 2, special: { name: 'Chains of the Deep', every: 5, warn: 1, telegraph: 'Anchor chains slither across the floor…', type: 'veil', save: 'reflex', share: 0.45, entangle: true } },
      { name: 'Sovereign', at: 25, text: 'Morgath stands.', style: 'g', attacks: 1, special: { name: "Sovereign's Decree", every: 6, warn: 2, telegraph: 'He raises the diadem and the abyss answers!', type: 'veil', save: 'fortitude', share: 1.1 } }] },
  { id: 'aurelion', name: 'Aurelion', title: 'the Sunforged Archon', level: 110, realm: 'sanctum', family: 'celestial', hp: 21000, tint: '#F5B942', icon: 'sentinel', trophy: ['trophy_aurelion', "Archon's Sunblade"], legendary: 3,
    desc: 'The last guardian of the Sanctum, and the measure of everything you have built.', recommended: 'Everything: level 99 combat, Dragonfire & Rift Shield, an Elder Sovereign Flask, Leviathan Sunfeast, Aether Phoenix, augmented tier 8 armour',
    phases: [
      { name: 'Radiant Aegis', at: 100, text: 'Aurelion salutes you. It is not a kindness.', style: 'm', attacks: 1, special: { name: 'Solar Lance', every: 5, warn: 1, telegraph: 'A spear of daylight forms in his hand…', type: 'fire', save: 'reflex', share: 0.5 } },
      { name: 'Halo of Blades', at: 66, text: 'His halo breaks into a hundred swords.', style: 'r', attacks: 2, special: { name: 'Bladed Halo', every: 5, warn: 1, telegraph: 'The swords turn their points toward you…', type: 'physical', save: 'reflex', share: 0.45, armorTier: 8 } },
      { name: 'Second Dawn', at: 30, text: 'The Sanctum roof opens to a sun that was not there before.', style: 'g', attacks: 1, special: { name: 'Supernova', every: 6, warn: 2, telegraph: 'The second sun begins to fall!', type: 'fire', save: 'fortitude', share: 1.1 } }] },
];
