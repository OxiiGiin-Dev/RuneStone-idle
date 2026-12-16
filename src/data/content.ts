import { SHOPS } from './shops';
import type {
  ActionDefinition, DropEntry, ItemDefinition, ItemId, ItemStack, RelicPower, RewardDefinition, StatMods,
  BuffDefinition, BuffId, Dice, ActionId, RelicPowerId, MilestoneDefinition, ToolSlot, FamiliarDefinition, FamiliarId, PerkDefinition, PerkId, SalvageProfile,
} from '../types';
import { BOSS_PARTS, BOSS_RECIPE_BONUS, disassemblyXpPerRoll, FAMILY, familyKey, MILESTONE_XP_PCT, RELIC_RESTORE_SHARE, SPEED, targetRate } from './pace';
import { SKILL_LIST } from './skills';
import { BOSS_ROWS, REALMS } from './realms';
import { grimy, HERB_IDS, RANCH_SHOP, SEEDS, SPECIES, unchecked, unf } from './ranch';
import { GOODS, SET_SLOTS, SKY_TROPHY, SUPERIOR_SETS } from './skyport';
import { casketId, CLUE_DROP, clueId, FORTUNATE, MEGA, SIGILS, TRAIL_TIERS } from './trails';
import { FORESTRY, hatchetPower, treeConstant } from './forestry';
import { durabilityOf, GEODES, MINE_SPECS, mineXp, PICKAXE_STATS, QUARRY } from './quarrying';
import { BOTTLE, buildSpots, CAST_TICKS, FINDS, PEARL_CONVERT, RIG_COST, RIG_IDS, RIG_RECIPE, RIGS, rigItemId, ROMAN, toolStats, type Spot } from './angling';

/* ============================================================================
 * Item + recipe registries.
 * Content is declared as tier tables; small generators expand each table into
 * ItemDefinition / ActionDefinition rows. Nothing in the engine names an item.
 * ========================================================================== */

export const ITEMS: Record<ItemId, ItemDefinition> = {};
export const ACTIONS: Record<ActionId, ActionDefinition> = {};
export const RELIC_POWERS: Record<RelicPowerId, RelicPower> = {};
export const BUFFS: Record<BuffId, BuffDefinition> = {};
export const FAMILIARS: Record<FamiliarId, FamiliarDefinition> = {};

/** Crafted goods are worth their inputs plus 6%. The Exchange sells raw goods at
 *  +30%, so buying materials to craft-and-flip always loses money. */
export const CRAFT_MARKUP = 1.06;
/** Toolbelt slots of the gathering skills. Their tools are crafted (Forging, Artificing), never bought: the Exchange may buy them back but never sells them. */
export const GATHERING_TOOL_SLOTS: ToolSlot[] = ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon'];
export const isGatheringTool = (it: ItemDefinition) => !!it.tool && GATHERING_TOOL_SLOTS.includes(it.tool.slot);
/** Whether the Exchange sells this item: it must be stocked, and gathering tools never are. Selling to the Exchange is governed by `noSell` alone. */
export const canBuy = (it: ItemDefinition) => !!it.buyable && !isGatheringTool(it);
export const BUY_MARKUP = 1.3;

const item = (d: ItemDefinition) => { ITEMS[d.id] = d; return d; };
const action = (d: ActionDefinition) => { ACTIONS[d.id] = d; return d; };
const worth = (inputs: ItemStack[]) => inputs.reduce((s, i) => s + ITEMS[i.item].value * i.qty, 0);

type Recipe = Pick<ActionDefinition, 'skill' | 'group' | 'level' | 'xp' | 'ticks'> & { inputs: ItemStack[]; qty?: number; unlocksRelic?: string; mode?: 'craft' | 'restore' | 'cook'; burn?: ActionDefinition['burn']; desc?: string };
function crafted(d: Omit<ItemDefinition, 'value'> & { value?: number }, r: Recipe) {
  const qty = r.qty ?? 1;
  const value = d.value ?? Math.max(1, Math.floor(worth(r.inputs) * CRAFT_MARKUP / qty));
  item({ ...d, value });
  action({ id: 'make_' + d.id, name: d.name, mode: r.mode ?? 'craft', skill: r.skill, group: r.group, level: Math.min(99, r.level), xp: r.xp, ticks: r.ticks,
    inputs: r.inputs, outputs: [{ item: d.id, qty }], icon: d.icon, tint: d.tint, unlocksRelic: r.unlocksRelic, burn: r.burn, desc: r.desc });
}
const one = (id: ItemId, qty = 1): ItemStack => ({ item: id, qty });
const drop = (itemId: ItemId, chance: number, min = 1, max = min): DropEntry => ({ item: itemId, chance, min, max });
const d = (n: number, sides: number): Dice => ({ n, d: sides });

// ============================================================ tier tables
/** The metal ladder. `tier` (1–8) is the item tier used for tool speed, rarity frames, art and Aethertech; the weapon and armour
 *  figures are written out per metal so that power at a given level stays close to the original eight-metal ladder
 *  (Adamantite, Cobalt, Aetherium and Sunforged carry the figures of the old tiers 5 to 8). Offence tops out at Sunforged, as it always did:
 *  Abyssal Aetherite adds defence (a better shield, +1 to saves on its blades), because the pace curve has no room for more damage.
 *  `ac` is helm, shield, greaves, cuirass. */
export interface MetalTier { id: string; name: string; level: number; tier: number; tint: string; ore: ItemStack[]; barXp: number; forgeXp: number;
  bonus: number; short: Dice; great: Dice; ac: [number, number, number, number]; ammo: number; perk?: StatMods }
export const METALS: MetalTier[] = [
  { id: 'bronze',      name: 'Bronze',            level: 1,  tier: 1, tint: '#B87333', ore: [one('copper_ore'), one('tin_ore')],          barXp: 7,   forgeXp: 12.5, bonus: 0, short: d(1, 6),  great: d(1, 10), ac: [1, 2, 1, 2], ammo: 0 },
  { id: 'iron',        name: 'Iron',              level: 12, tier: 2, tint: '#9AA3AD', ore: [one('iron_ore')],                            barXp: 12.5, forgeXp: 25,  bonus: 1, short: d(1, 6),  great: d(1, 12), ac: [1, 2, 1, 2], ammo: 0 },
  { id: 'steel',       name: 'Steel',             level: 22, tier: 3, tint: '#D5DCE4', ore: [one('iron_ore'), one('coal')],               barXp: 17.5, forgeXp: 37.5, bonus: 2, short: d(1, 8),  great: d(2, 6),  ac: [1, 2, 2, 3], ammo: 0 },
  { id: 'mithryl',     name: 'Mithryl',           level: 34, tier: 4, tint: '#6FA8DC', ore: [one('mithryl_ore'), one('coal', 2)],         barXp: 30,  forgeXp: 50,   bonus: 3, short: d(1, 8),  great: d(2, 8),  ac: [2, 3, 2, 3], ammo: 1 },
  { id: 'adamantite',  name: 'Adamantite',        level: 44, tier: 5, tint: '#5E9E6B', ore: [one('adamantite_ore'), one('coal', 2)],      barXp: 37.5, forgeXp: 62.5, bonus: 4, short: d(1, 10), great: d(2, 8),  ac: [2, 3, 3, 4], ammo: 1 },
  { id: 'cobalt',      name: 'Cobalt',            level: 54, tier: 6, tint: '#4C7DF0', ore: [one('cobalt_ore'), one('coal', 3)],          barXp: 50,  forgeXp: 75,   bonus: 5, short: d(1, 10), great: d(2, 10), ac: [2, 3, 3, 4], ammo: 1 },
  { id: 'runesteel',   name: 'Runesteel',         level: 64, tier: 7, tint: '#38BDF8', ore: [one('runic_ore'), one('coal', 3)],           barXp: 60,  forgeXp: 88,   bonus: 5, short: d(1, 12), great: d(2, 10), ac: [2, 4, 3, 4], ammo: 1 },
  { id: 'drakeforged', name: 'Drakeforged',       level: 72, tier: 7, tint: '#D0654A', ore: [one('runesteel_bar'), one('wyvern_scale')],  barXp: 65,  forgeXp: 95,   bonus: 6, short: d(1, 12), great: d(2, 10), ac: [3, 4, 4, 4], ammo: 2 },
  { id: 'aetherium',   name: 'Aetherium',         level: 78, tier: 8, tint: '#7FE3C4', ore: [one('aether_ore'), one('coal', 3)],          barXp: 70,  forgeXp: 100,  bonus: 6, short: d(1, 12), great: d(2, 10), ac: [3, 4, 4, 5], ammo: 2 },
  { id: 'sunforged',   name: 'Sunforged',         level: 88, tier: 8, tint: '#F5B942', ore: [one('sunforged_ore'), one('coal', 4)],       barXp: 100, forgeXp: 135,  bonus: 7, short: d(2, 6),  great: d(2, 12), ac: [3, 4, 4, 5], ammo: 2 },
  { id: 'aetherite',   name: 'Abyssal Aetherite', level: 95, tier: 8, tint: '#7A6FF0', ore: [one('aetherite_ore'), one('coal', 4)],       barXp: 120, forgeXp: 160,  bonus: 7, short: d(2, 6),  great: d(2, 12), ac: [3, 5, 4, 5], ammo: 2, perk: { saveBonus: 1 } },
];

const ORES = [
  { id: 'copper_ore',     name: 'Copper Ore',            level: 1,  xp: 17.5, ticks: 4, value: 6,   tier: 1, tint: '#C77B43' },
  { id: 'tin_ore',        name: 'Tin Ore',               level: 1,  xp: 17.5, ticks: 4, value: 6,   tier: 1, tint: '#B9C0C7' },
  { id: 'iron_ore',       name: 'Iron Ore',              level: 12, xp: 35,   ticks: 5, value: 22,  tier: 2, tint: '#9A6B5A' },
  { id: 'coal',           name: 'Coal',                  level: 22, xp: 50,   ticks: 5, value: 30,  tier: 3, tint: '#5B6068' },
  { id: 'mithryl_ore',    name: 'Mithryl Ore',           level: 34, xp: 80,   ticks: 6, value: 70,  tier: 4, tint: '#6FA8DC' },
  { id: 'adamantite_ore', name: 'Adamantite Ore',        level: 44, xp: 110,  ticks: 6, value: 130, tier: 5, tint: '#5E9E6B' },
  { id: 'cobalt_ore',     name: 'Cobalt Ore',            level: 54, xp: 145,  ticks: 7, value: 240, tier: 6, tint: '#4C7DF0' },
  { id: 'runic_ore',      name: 'Runic Ore',             level: 64, xp: 180,  ticks: 7, value: 330, tier: 7, tint: '#38BDF8' },
  { id: 'aether_ore',     name: 'Aetherium Ore',         level: 78, xp: 210,  ticks: 8, value: 420, tier: 8, tint: '#7FE3C4' },
  { id: 'sunforged_ore',  name: 'Sunforged Ore',         level: 88, xp: 300,  ticks: 9, value: 700, tier: 8, tint: '#F5B942' },
  { id: 'aetherite_ore',  name: 'Abyssal Aetherite Ore', level: 95, xp: 340,  ticks: 9, value: 900, tier: 8, tint: '#7A6FF0' },
];

/** `bow` and `staff` are [dice, bonus] of the shortbow and staff cut from the timber. `tier` is the item tier (1–8).
 *  Offence tops out where the original ladder did (Elder Starwood carries the old top bow); the last tier adds a save bonus to the bow
 *  and one point to the staff, magic being the slowest style to train. */
/** `pi` is the tree's chop chance per attempt at its requirement with the best hatchet of that level (data/forestry.ts): frozen from the
 *  logs per hour the tree gave under the old progress-bar model, so the chop model kept every tree's output at its requirement. */
export const TIMBERS: { id: string; name: string; level: number; tier: number; xp: number; ticks: number; value: number; burnXp: number; warmth: number; tint: string; pi: number;
  bow: [Dice, number]; staff: [Dice, number]; gem: string | null; perk?: StatMods }[] = [
  { id: 'ash',        name: 'Ash',               level: 1,  tier: 1, pi: 0.545, xp: 25,   ticks: 4, value: 8,   burnXp: 40,  warmth: 2,    tint: '#C8B98A', bow: [d(1, 6), 0],  staff: [d(1, 6), 0],  gem: null },
  { id: 'oak',        name: 'Oak',               level: 10, tier: 2, pi: 0.545, xp: 37.5, ticks: 4, value: 18,  burnXp: 60,  warmth: 2.5,  tint: '#B08D57', bow: [d(1, 6), 1],  staff: [d(1, 8), 1],  gem: 'topaz' },
  { id: 'willow',     name: 'Willow',            level: 20, tier: 3, pi: 0.472, xp: 67.5, ticks: 5, value: 40,  burnXp: 90,  warmth: 3,    tint: '#A7B97C', bow: [d(1, 8), 2],  staff: [d(1, 8), 2],  gem: 'topaz' },
  { id: 'maple',      name: 'Maple',             level: 30, tier: 3, pi: 0.508, xp: 85,   ticks: 5, value: 60,  burnXp: 110, warmth: 3.25, tint: '#C96F3B', bow: [d(1, 8), 3],  staff: [d(1, 10), 3], gem: 'topaz' },
  { id: 'yew',        name: 'Yew',               level: 42, tier: 4, pi: 0.544, xp: 100,  ticks: 5, value: 85,  burnXp: 135, warmth: 3.5,  tint: '#7C8FC4', bow: [d(1, 10), 3], staff: [d(1, 12), 3], gem: 'moonstone' },
  { id: 'ironwood',   name: 'Ironwood',          level: 54, tier: 5, pi: 0.51333, xp: 175,  ticks: 6, value: 190, burnXp: 200, warmth: 4,    tint: '#7E9079', bow: [d(1, 10), 4], staff: [d(2, 6), 4],  gem: 'moonstone' },
  { id: 'spiritwood', name: 'Spiritwood',        level: 66, tier: 6, pi: 0.54333, xp: 215,  ticks: 6, value: 270, burnXp: 250, warmth: 4.5,  tint: '#9D8DF1', bow: [d(2, 6), 5],  staff: [d(2, 8), 6],  gem: 'ruby' },
  { id: 'wyrmwood',   name: 'Wyrmwood',          level: 76, tier: 7, pi: 0.46571, xp: 250,  ticks: 7, value: 360, burnXp: 300, warmth: 5,    tint: '#D0654A', bow: [d(2, 6), 7],  staff: [d(2, 8), 7],  gem: 'ruby' },
  { id: 'starwood',   name: 'Elder Starwood',    level: 86, tier: 8, pi: 0.43, xp: 330,  ticks: 8, value: 620, burnXp: 400, warmth: 5.5,  tint: '#BFE3FF', bow: [d(2, 8), 7],  staff: [d(2, 10), 7], gem: 'starlight_opal' },
  { id: 'worldroot',  name: 'Abyssal Worldroot', level: 95, tier: 8, pi: 0.43, xp: 380,  ticks: 8, value: 800, burnXp: 450, warmth: 6,    tint: '#7A6FF0', bow: [d(2, 8), 7],  staff: [d(2, 10), 8], gem: 'starlight_opal', perk: { saveBonus: 1 } },
];
const logId = (t: { id: string }) => t.id + '_log';

const GEMS = [
  { id: 'topaz',          name: 'Topaz',          value: 120,  tier: 2, tint: '#F2A93B', bar: 'iron_bar',       level: 14 },
  { id: 'moonstone',      name: 'Moonstone',      value: 450,  tier: 4, tint: '#C9D6FF', bar: 'mithryl_bar',    level: 36 },
  { id: 'ruby',           name: 'Ruby',           value: 1500, tier: 6, tint: '#E5484D', bar: 'cobalt_bar',     level: 56 },
  { id: 'starlight_opal', name: 'Starlight Opal', value: 4500, tier: 8, tint: '#B48EF7', bar: 'runesteel_bar',  level: 70 },
];

const HERBS = [
  { id: 'bitterleaf',         name: 'Bitterleaf',         level: 1,  xp: 10,  value: 10,  tier: 1, tint: '#8FD694', site: 'Greenmeadow' },
  { id: 'silvermint',         name: 'Silvermint',         level: 9,  xp: 16,  value: 22,  tier: 2, tint: '#B9E4D0', site: 'Thistle Fen' },
  { id: 'amberroot',          name: 'Amberroot',          level: 18, xp: 24,  value: 42,  tier: 3, tint: '#F28C38', site: 'Cinder Slopes' },
  { id: 'gloomcap',           name: 'Gloomcap',           level: 28, xp: 32,  value: 75,  tier: 3, tint: '#8E7CC3', site: 'Gloomcap Grotto' },
  { id: 'sunpetal',           name: 'Sunpetal',           level: 38, xp: 44,  value: 125, tier: 4, tint: '#F5D76E', site: 'Dusk Hollow' },
  { id: 'tidekelp',           name: 'Tidekelp',           level: 48, xp: 56,  value: 190, tier: 5, tint: '#4FB0A5', site: 'Tidewrack Shoal' },
  { id: 'bloodthorn',         name: 'Bloodthorn',         level: 58, xp: 68,  value: 270, tier: 6, tint: '#D7263D', site: 'Rime Shelf' },
  { id: 'wyrmgrass',          name: 'Wyrmgrass',          level: 70, xp: 88,  value: 500, tier: 7, tint: '#9BC53D', site: 'Starfall Glade' },
  { id: 'starlight_lotus',    name: 'Starlight Lotus',    level: 81, xp: 105, value: 700, tier: 8, tint: '#BFE3FF', site: 'Lotus Tarn' },
  { id: 'abyssal_nightshade', name: 'Abyssal Nightshade', level: 92, xp: 125, value: 950, tier: 8, tint: '#7A6FF0', site: 'Nightshade Rift' },
];

// ============================================================ raw materials
for (const o of ORES) {
  item({ id: o.id, name: o.name, category: 'ore', tab: 'materials', tier: o.tier, value: o.value, icon: 'ore', tint: o.tint, buyable: true });
  action({ id: 'mine_' + o.id, skill: 'quarrying', group: 'Ore Seams', name: o.name, mode: 'gather', level: o.level, xp: o.xp, ticks: o.ticks,
    outputs: [one(o.id)], toolSlot: 'pickaxe', icon: 'ore', tint: o.tint,
    drops: GEMS.filter(g => g.tier <= o.tier + 1).map((g, i) => drop(g.id, [0.012, 0.006, 0.003, 0.0012][i])) });
}
for (const g of GEMS) item({ id: g.id, name: g.name, category: 'gem', tab: 'materials', tier: g.tier, value: g.value, icon: 'gem', tint: g.tint, desc: 'A cut focus stone for jewellery and staves.' });

item({ id: 'fine_ash', name: 'Fine Ash', category: 'reagent', tab: 'materials', tier: 1, value: 3, icon: 'soil', tint: '#9AA3AD', desc: 'Left by a Pyromancy fire. Melted into glass vials in Artificing, and the base of compost.', buyable: true });

// Herbs are picked grimy (Farming beds and crops, creature drops, the Exchange) and washed by the Apothecary. The Exchange sells only the grimy kind.
for (const h of HERBS) {
  item({ id: grimy(h.id), name: 'Grimy ' + h.name, category: 'herb', tab: 'materials', tier: h.tier, value: Math.max(1, Math.floor(h.value / CRAFT_MARKUP)), icon: 'leaf', tint: '#8A9A72', buyable: true, desc: `Unwashed ${h.name}. Wash it (Apothecary ${h.level}) before it can be infused.` });
  item({ id: h.id, name: h.name, category: 'herb', tab: 'materials', tier: h.tier, value: h.value, icon: 'leaf', tint: h.tint, desc: 'A washed herb, ready to be infused in water or cooked into a Feast.' });
}

item({ id: 'runic_nest', name: 'Runic Nest', category: 'misc', tab: 'materials', tier: 3, value: 150, icon: 'nest', tint: '#D4AF37',
  desc: 'Shaken loose while felling. Open it to see what the birds hoarded.',
  open: [drop('topaz', 0.4), drop('moonstone', 0.15), drop('ruby', 0.05), drop('starlight_opal', 0.01),
    drop(grimy('bitterleaf'), 0.5, 1, 3), drop(grimy('silvermint'), 0.3, 1, 3), drop(grimy('sunpetal'), 0.15, 1, 2)] });

for (const t of TIMBERS) {
  item({ id: logId(t), name: t.name + ' Log', category: 'log', tab: 'materials', tier: t.tier, value: t.value, icon: 'log', tint: t.tint, buyable: true });
  action({ id: 'chop_' + t.id, skill: 'forestry', group: 'Timber', name: t.name, mode: 'gather', level: t.level, xp: t.xp, ticks: FORESTRY.attemptTicks,
    outputs: [one(logId(t))], toolSlot: 'hatchet', icon: 'tree', tint: t.tint, drops: [drop('runic_nest', FORESTRY.nestChance)], chop: { pi: t.pi, c: 0 } });
  action({ id: 'burn_' + t.id, skill: 'pyromancy', group: 'Hearth', name: 'Burn ' + t.name, mode: 'burn', level: t.level, xp: t.burnXp, ticks: 4,
    inputs: [one(logId(t))], drops: [drop('fine_ash', 0.5)], warmth: { pct: t.warmth, ticks: 40 }, icon: 'flame', tint: t.tint,
    desc: `Warmth: +${t.warmth}% XP in every skill` });
}

// Monster reagents, hides and cloth (dropped; not sold by the Exchange).
const REAGENTS: [string, string, number, number, string][] = [
  ['beetle_shell', 'Crushed Beetle Shell', 4, 1, '#C9A28B'], ['boar_tusk', 'Boar Tusk', 12, 1, '#EDE6D6'], ['hawk_feather', 'Hawk Feather', 25, 2, '#C8B08A'], ['venom_sac', 'Venom Sac', 30, 2, '#7FB069'],
  ['ember_ash', 'Ember Ash', 45, 3, '#F28C38'], ['ground_bone', 'Ground Monster Bone', 60, 3, '#E0D8C8'], ['cave_moss', 'Glowing Cave Moss', 80, 4, '#7FD6C2'],
  ['crimson_golem_core', 'Crimson Golem Core', 260, 6, '#C2363C'], ['wyvern_scale', 'Crushed Wyvern Scale', 420, 7, '#56CFE1'],
];
for (const [id, name, value, tier, tint] of REAGENTS) item({ id, name, category: 'reagent', tab: 'materials', tier, value, icon: 'reagent', tint, desc: 'A monster part used by the apothecary.', buyable: id === 'beetle_shell' });
// Secondaries that come from skilling, not from creatures: by-products of ordinary gathering and binding (see the end of this file). None is sold by the Exchange.
const SKILL_SECONDARIES: [string, string, number, number, string, string, string][] = [
  ['copper_sliver', 'Sliver of Copper', 3, 1, 'ore', '#C77B4A', 'Chipped loose while quarrying copper.'],
  ['pine_resin', 'Pine Resin', 14, 2, 'reagent', '#D9A441', 'Tapped now and then while felling (Forestry).'],
  ['quartz_dust', 'Crushed Quartz Dust', 25, 3, 'soil', '#E8EEF2', 'Ground out of the rock while quarrying.'],
  ['deep_sea_fish_oil', 'Deep-Sea Fish Oil', 60, 5, 'flask', '#5FA8D3', 'Rendered from the big fish of the Deep Sea and beyond (Angling 40 and up).'],
  ['soul_charm_dust', 'Soul Charm Dust', 90, 6, 'reagent', '#B48EF7', 'Paid with every finished Bounty contract, and shaken out when binding familiar pouches (Soulbinding).'],
  ['starlight_sawdust', 'Starlight Sawdust', 120, 7, 'soil', '#BFE3FF', 'Swept up when felling the high trees (Forestry 54 and up).'],
  ['prismatic_essence', 'Prismatic Essence', 2500, 8, 'gem', '#F0ABFC', 'Carried by every boss. The last ingredient of the Apex Runestone Elixir.'],
];
for (const [id, name, value, tier, icon, tint, desc] of SKILL_SECONDARIES) item({ id, name, category: 'reagent', tab: 'materials', tier, value, icon, tint, desc });

const HIDES = [
  { id: 'rough_hide',   name: 'Rough Hide',   set: 'Roughhide',   level: 1,  value: 10,  tier: 1, tint: '#B08968', xp: 18 },
  { id: 'lurker_hide',  name: 'Lurker Hide',  set: 'Lurkerhide',  level: 20, value: 45,  tier: 3, tint: '#7FB069', xp: 45 },
  { id: 'stalker_pelt', name: 'Stalker Pelt', set: 'Stalkerhide', level: 40, value: 180, tier: 5, tint: '#B48EAD', xp: 90 },
  { id: 'prowler_hide', name: 'Prowler Hide', set: 'Prowlerhide', level: 70, value: 600, tier: 7, tint: '#9D8DF1', xp: 160 },
];
const CLOTHS = [
  { id: 'linen_bolt', name: 'Linen Bolt', set: 'Linen',      level: 1,  value: 10,  tier: 1, tint: '#E6DDC6', xp: 18, buyable: true },
  { id: 'wispcloth',  name: 'Wispcloth',  set: 'Wispcloth',  level: 20, value: 60,  tier: 3, tint: '#F2A93B', xp: 45 },
  { id: 'gloomweave', name: 'Gloomweave', set: 'Gloomweave', level: 40, value: 220, tier: 5, tint: '#6F7FA8', xp: 90 },
  { id: 'rimesilk',   name: 'Rimesilk',   set: 'Rimesilk',   level: 70, value: 500, tier: 7, tint: '#A8E4F5', xp: 160 },
];
for (const h of HIDES) item({ id: h.id, name: h.name, category: 'hide', tab: 'materials', tier: h.tier, value: h.value, icon: 'hide', tint: h.tint });
for (const c of CLOTHS) item({ id: c.id, name: c.name, category: 'cloth', tab: 'materials', tier: c.tier, value: c.value, icon: 'cloth', tint: c.tint, buyable: c.buyable });

// Boss materials and trophies.
item({ id: 'mossjaw_tusk', name: 'Mossjaw Tusk', category: 'misc', tab: 'materials', tier: 5, value: 6000, icon: 'reagent', tint: '#7FB069', desc: 'Rare drop from Old Mossjaw. Set into an amulet by an artificer.' });
item({ id: 'molten_heart', name: 'Molten Heart', category: 'misc', tab: 'materials', tier: 8, value: 40000, icon: 'flame', tint: '#F2683C', desc: 'Rare drop from Korvax. Quenches into Sunforged steel.' });
item({ id: 'veilsilk', name: 'Veilsilk Skein', category: 'misc', tab: 'materials', tier: 8, value: 90000, icon: 'cloth', tint: '#B48EF7', desc: 'Rare drop from Vespera. Strings a bow or binds a staff.' });
item({ id: 'trophy_mossjaw', name: "Mossjaw's Jawbone", category: 'trophy', tab: 'relics', tier: 5, value: 25000, icon: 'trophy', tint: '#7FB069', desc: 'Boss Trophy. Proof you ended the Bog Tyrant.' });
item({ id: 'trophy_korvax', name: "Korvax's Cinder Crown", category: 'trophy', tab: 'relics', tier: 8, value: 150000, icon: 'trophy', tint: '#F2683C', desc: 'Boss Trophy. Still warm.' });
item({ id: 'trophy_vespera', name: "Vespera's Shuttle", category: 'trophy', tab: 'relics', tier: 8, value: 400000, icon: 'trophy', tint: '#B48EF7', desc: 'Boss Trophy. It hums when no one is looking.' });

// ============================================================ supplies
const FOODS: [string, string, number, number, number, string][] = [
  ['hearth_bread', 'Hearth Bread', 30, 8, 1, '#D9A566'], ['smoked_trout', 'Smoked Trout', 70, 30, 2, '#E07A5F'],
  ['venison_pie', 'Venison Pie', 130, 80, 4, '#B5533C'], ['spiced_stew', 'Spiced Stew', 220, 190, 6, '#F28C38'],
  ['wyrmfeast_platter', 'Wyrmfeast Platter', 350, 420, 8, '#F5B942'],
];
for (const [id, name, heal, value, tier, tint] of FOODS)
  item({ id, name, category: 'food', tab: 'supplies', tier, value, icon: 'food', tint, food: { heal }, buyable: true, desc: `Cooked provisions. Restores ${heal} HP.` });

item({ id: 'teleport_stone', name: 'Teleport Stone', category: 'misc', tab: 'supplies', tier: 4, value: 400, icon: 'stone', tint: '#38BDF8', buyable: true,
  desc: 'Shatters to pull you out of a fight when your HP falls below your escape threshold. One use.' });

// ============================================================ Forging
METALS.forEach(m => {
  const t = m.tier;
  const bar = m.id + '_bar';
  crafted({ id: bar, name: m.id === 'sunforged' ? 'Sunforged Ingot' : m.name + ' Bar', category: 'bar', tab: 'materials', tier: t, icon: 'bar', tint: m.tint, buyable: true },
    { skill: 'forging', group: 'Smelt', level: m.level, xp: m.barXp, ticks: 3, inputs: m.ore });

  const forge = (suffix: string, name: string, bars: number, offset: number, group: string, def: Partial<ItemDefinition>) =>
    crafted({ id: `${m.id}_${suffix}`, name: `${m.name} ${name}`, category: 'weapon', tab: 'gear', tier: t, icon: 'sword', tint: m.tint, ...def } as ItemDefinition,
      { skill: 'forging', group, level: Math.min(99, m.level + offset), xp: m.forgeXp * bars, ticks: 2 + bars * 2, inputs: [one(bar, bars)] });
  const off = (n: number) => (m.level >= 95 ? Math.min(n, 4) : n);   // the last metal's pieces all open by 99

  forge('shortsword', 'Shortsword', 1, 0, 'Blades', { equip: { slot: 'weapon', reqs: { vanguard: m.level },
    weapon: { style: 'melee', dice: m.short, bonus: m.bonus, twoHanded: false, damageType: 'physical', verb: 'slashes' }, mods: m.perk }, desc: m.perk ? '+1 to every saving throw.' : undefined });
  forge('greatsword', 'Greatsword', 3, off(5), 'Blades', { equip: { slot: 'weapon', reqs: { vanguard: m.level },
    weapon: { style: 'melee', dice: m.great, bonus: m.bonus, twoHanded: true, damageType: 'physical', verb: 'cleaves' }, mods: m.perk }, desc: m.perk ? '+1 to every saving throw.' : undefined });
  forge('helm', 'Helm', 2, off(3), 'Armour', { category: 'armor', icon: 'helm', equip: { slot: 'head', reqs: { bulwark: m.level }, ac: m.ac[0], armorStyle: 'melee' } });
  forge('shield', 'Shield', 2, off(4), 'Armour', { category: 'armor', icon: 'shield', equip: { slot: 'offhand', reqs: { bulwark: m.level }, ac: m.ac[1] } });
  forge('greaves', 'Greaves', 3, off(6), 'Armour', { category: 'armor', icon: 'legs', equip: { slot: 'legs', reqs: { bulwark: m.level }, ac: m.ac[2], armorStyle: 'melee' } });
  forge('cuirass', 'Cuirass', 5, off(8), 'Armour', { category: 'armor', icon: 'body', equip: { slot: 'body', reqs: { bulwark: m.level }, ac: m.ac[3], armorStyle: 'melee' } });
  forge('hatchet', 'Hatchet', 1, 1, 'Tools', { category: 'tool', icon: 'axe', tool: { slot: 'hatchet', skill: 'forestry', level: m.level, power: hatchetPower(m.level) } });
  forge('pickaxe', 'Pickaxe', 2, 2, 'Tools', { category: 'tool', icon: 'pickaxe', tool: { slot: 'pickaxe', skill: 'quarrying', level: m.level, mineDmg: PICKAXE_STATS[m.id].dmg, minePen: PICKAXE_STATS[m.id].pen },
    desc: `Mining damage ${PICKAXE_STATS[m.id].dmg} (rolls ${Math.round(QUARRY.roll[0] * PICKAXE_STATS[m.id].dmg)}–${Math.round(QUARRY.roll[1] * PICKAXE_STATS[m.id].dmg)}), penetration ${PICKAXE_STATS[m.id].pen}.` });
  forge('mattock', 'Mattock', 2, 3, 'Tools', { category: 'tool', icon: 'mattock', tool: { slot: 'mattock', skill: 'relicLore', level: m.level } });
  forge('harpoon', 'Harpoon', 2, 2, 'Tools', { category: 'tool', icon: 'harpoon', tool: { slot: 'harpoon', skill: 'angling', level: m.level },
    desc: `Deep-sea and rift tackle. Landing power ${toolStats('harpoon', m.level).power}, line strength ${toolStats('harpoon', m.level).strength}.` });

  // Artificing: runic arrows, 15 per bar.
  crafted({ id: m.id + '_arrows', name: `${m.name} Runic Arrows`, category: 'ammo', tab: 'gear', tier: t, icon: 'arrow', tint: m.tint,
    equip: { slot: 'ammo', reqs: { marksmanship: m.level }, ammoDamage: m.ammo }, desc: 'One is spent per shot.' },
    { skill: 'artificing', group: 'Arrows', level: m.level + 1, xp: m.forgeXp * 2, ticks: 4, inputs: [one(bar), one('ash_log')], qty: 15 });
});

// ============================================================ Forestry: Heartwood, tempered hatchets, vines and ancient groves
// Heartwood comes only from ancient grove logs (FORESTRY.grove.heartwoodChance) and is spent at Forging to temper a hatchet.
item({ id: 'heartwood', name: 'Heartwood', category: 'misc', tab: 'materials', tier: 6, value: 400, icon: 'log', tint: '#9C6B3C',
  desc: 'The dense core of an ancient grove tree, found now and then while felling one. Tempered into hatchets at Forging.' });
// A tempered hatchet is its own item: same power and Forestry level, +FORESTRY.temper.chancePct chop chance. It is made at Forging and never sold by the Exchange.
for (const m of METALS) {
  const cost = FORESTRY.temper.costs[m.id];
  if (!cost) continue;
  const base = ITEMS[m.id + '_hatchet'], made = ACTIONS['make_' + m.id + '_hatchet'] ?? Object.values(ACTIONS).find(a => a.outputs?.[0].item === base.id)!;
  crafted({ id: m.id + '_hatchet_tempered', name: 'Tempered ' + base.name, category: 'tool', tab: 'gear', tier: base.tier, icon: 'axe', tint: m.tint,
    tool: { ...base.tool!, chancePct: FORESTRY.temper.chancePct }, desc: `+${FORESTRY.temper.chancePct}% chop chance. Tempered with ${cost} Heartwood.` },
    { skill: 'forging', group: 'Tempering', level: Math.min(99, made.level + FORESTRY.temper.forgingOffset), xp: 1, ticks: 6,
      inputs: [one(base.id), one(m.id + '_bar', FORESTRY.temper.bars), one('heartwood', cost)], desc: `Base: ${base.name} · +${FORESTRY.temper.chancePct}% chop chance` });
}
// A tempered pickaxe: the same pickaxe with +QUARRY.temper.dmgPct mining damage (after the rock's resilience). Same Heartwood ladder, bars and Forging offset as a hatchet.
for (const m of METALS) {
  const cost = QUARRY.temper.costs[m.id];
  if (!cost) continue;
  // Forged at the same Forging level as the tempered hatchet of the metal (approved: 59/69/77/83/93/99).
  const base = ITEMS[m.id + '_pickaxe'], hatchet = Object.values(ACTIONS).find(a => a.outputs?.[0].item === m.id + '_hatchet_tempered')!;
  crafted({ id: m.id + '_pickaxe_tempered', name: 'Tempered ' + base.name, category: 'tool', tab: 'gear', tier: base.tier, icon: 'pickaxe', tint: m.tint,
    tool: { ...base.tool!, temperDmgPct: QUARRY.temper.dmgPct }, desc: `${base.desc} +${QUARRY.temper.dmgPct}% mining damage. Tempered with ${cost} Heartwood.` },
    { skill: 'forging', group: 'Tempering', level: hatchet.level, xp: 1, ticks: 6,
      inputs: [one(base.id), one(m.id + '_bar', QUARRY.temper.bars), one('heartwood', cost)], desc: `Base: ${base.name} · +${QUARRY.temper.dmgPct}% mining damage` });
}
// Vines: no logs, more nests and resin; XP on FORESTRY.vine.share of the curve. Each uses its base tree's chance, calibrated at the vine's own level.
const vine = (id: string, name: string, level: number, base: string, tint: string, desc: string) =>
  action({ id: 'vine_' + id, skill: 'forestry', group: 'Vines', name, mode: 'gather', level, xp: 1, ticks: FORESTRY.attemptTicks, toolSlot: 'hatchet', icon: 'leaf', tint,
    drops: [drop('runic_nest', FORESTRY.nestChance * FORESTRY.vine.nestMult)], chop: { pi: ACTIONS['chop_' + base].chop!.pi, c: 0, share: FORESTRY.vine.share, vine: true }, desc });
vine('thorn', 'Thornvine', 28, 'willow', '#8FAF5A', 'No logs · nests ×3 and resin ×2');
vine('strangle', 'Stranglevine', 68, 'spiritwood', '#6E8F4E', 'No logs · nests ×3 and resin ×2');
// Ancient groves: a circuit of grove trees, each cut for FORESTRY.grove.window ticks and then regrowing; while none stands, the grove's ordinary trees (the understory) are cut.
const grove = (id: string, name: string, level: number, base: string) => {
  const b = ACTIONS['chop_' + base];
  action({ id: 'grove_' + id, skill: 'forestry', group: 'Ancient Groves', name, mode: 'gather', level, xp: 1, ticks: FORESTRY.attemptTicks, outputs: b.outputs, toolSlot: 'hatchet', icon: 'tree', tint: b.tint,
    drops: [drop('runic_nest', FORESTRY.nestChance), drop('heartwood', FORESTRY.grove.heartwoodChance)], chop: { pi: b.chop!.pi, c: 0, share: FORESTRY.grove.share, grove: { understory: b.id } },
    desc: `${b.name} logs and Heartwood · ${b.name} understory while it regrows` });
};
grove('yew', 'Ancient Yew Grove', 45, 'yew');
grove('spiritwood', 'Ancient Spiritwood Grove', 70, 'spiritwood');
grove('starwood', 'Ancient Starwood Grove', 90, 'starwood');
// Tree constants: each chop action is calibrated at its own level with the most powerful untempered hatchet a player can hold there.
const refPower = (level: number) => Math.max(...Object.values(ITEMS).filter(i => i.tool?.slot === 'hatchet' && !i.tool.chancePct && i.tool.level <= level).map(i => i.tool!.power ?? 0));
for (const a of Object.values(ACTIONS)) if (a.chop) a.chop.c = treeConstant(a.chop.pi, refPower(a.level), a.level);

// ============================================================ Artificing
TIMBERS.forEach(t => {
  crafted({ id: t.id + '_shortbow', name: `${t.name} Shortbow`, category: 'weapon', tab: 'gear', tier: t.tier, icon: 'bow', tint: t.tint,
    equip: { slot: 'weapon', reqs: { marksmanship: t.level }, weapon: { style: 'ranged', dice: t.bow[0], bonus: t.bow[1], twoHanded: true, damageType: 'physical', usesAmmo: true, verb: 'looses at' }, mods: t.perk }, desc: t.perk ? '+1 to every saving throw.' : undefined },
    { skill: 'artificing', group: 'Bows', level: t.level, xp: t.xp, ticks: 4, inputs: [one(logId(t), 2)] });
  crafted({ id: t.id + '_rod', name: `${t.name} Rod`, category: 'tool', tab: 'gear', tier: t.tier, icon: 'rod', tint: t.tint,
    tool: { slot: 'rod', skill: 'angling', level: t.level }, desc: `Freshwater, coastal and rift-pool tackle. Landing power ${toolStats('rod', t.level).power}, line strength ${toolStats('rod', t.level).strength}.` },
    { skill: 'artificing', group: 'Tackle', level: Math.min(99, t.level + 1), xp: t.xp, ticks: 4, inputs: [one(logId(t), 2), one('linen_bolt')] });
  crafted({ id: t.id + '_staff', name: `${t.name} Staff`, category: 'weapon', tab: 'gear', tier: t.tier, icon: 'staff', tint: t.tint,
    equip: { slot: 'weapon', reqs: { arcana: t.level }, weapon: { style: 'magic', dice: t.staff[0], bonus: t.staff[1], twoHanded: true, damageType: 'arcane', verb: 'hurls a runic dart at' } } },
    { skill: 'artificing', group: 'Staves', level: Math.min(99, t.level + 2), xp: t.xp * 2, ticks: 5, inputs: t.gem ? [one(logId(t), 2), one(t.gem)] : [one(logId(t), 2)] });
});

HIDES.forEach((h, i) => {
  const mk = (suffix: string, name: string, n: number, off: number, slot: 'head' | 'body' | 'legs', ac: number, mods?: StatMods) =>
    crafted({ id: `${h.id}_${suffix}`, name: `${h.set} ${name}`, category: 'armor', tab: 'gear', tier: h.tier, icon: slot === 'head' ? 'helm' : slot, tint: h.tint,
      equip: { slot, reqs: { marksmanship: h.level, bulwark: h.level }, ac, armorStyle: 'ranged', mods } },
      { skill: 'artificing', group: 'Hide', level: h.level + off, xp: h.xp * n, ticks: 2 + n * 2, inputs: [one(h.id, n)] });
  mk('coif', 'Coif', 1, 0, 'head', [1, 1, 1, 2][i]);
  mk('chaps', 'Chaps', 2, 2, 'legs', [1, 1, 2, 3][i], { damageRanged: [0, 0, 1, 1][i] });
  mk('jerkin', 'Jerkin', 3, 4, 'body', [2, 2, 3, 4][i], { toHitRanged: [0, 1, 1, 1][i] });
});
CLOTHS.forEach((c, i) => {
  const mk = (suffix: string, name: string, n: number, off: number, slot: 'head' | 'body' | 'legs', ac: number, mods?: StatMods) =>
    crafted({ id: `${c.id}_${suffix}`, name: `${c.set} ${name}`, category: 'armor', tab: 'gear', tier: c.tier, icon: slot === 'head' ? 'helm' : slot, tint: c.tint,
      equip: { slot, reqs: { arcana: c.level }, ac, armorStyle: 'magic', mods } },
      { skill: 'artificing', group: 'Robes', level: c.level + off, xp: c.xp * n, ticks: 2 + n * 2, inputs: [one(c.id, n)] });
  mk('hood', 'Hood', 1, 0, 'head', [0, 1, 1, 1][i], { damageMagic: [0, 1, 1, 2][i] });
  mk('skirt', 'Robe Skirt', 2, 2, 'legs', [1, 1, 1, 2][i], { damageMagic: [0, 0, 1, 1][i] });
  mk('robe', 'Robe', 3, 4, 'body', [1, 2, 2, 3][i], { toHitMagic: [1, 1, 2, 2][i] });
});

GEMS.forEach((g, i) => {
  crafted({ id: g.id + '_ring', name: `${g.name} Ring`, category: 'jewelry', tab: 'gear', tier: g.tier, icon: 'ring', tint: g.tint,
    equip: { slot: 'ring', reqs: {}, mods: { damage: i + 1 } }, desc: `Enchanted: +${i + 1} damage on every hit.` },
    { skill: 'artificing', group: 'Jewellery', level: g.level, xp: [60, 150, 300, 500][i], ticks: 5, inputs: [one(g.bar), one(g.id)] });
  crafted({ id: g.id + '_amulet', name: `${g.name} Amulet`, category: 'jewelry', tab: 'gear', tier: g.tier, icon: 'amulet', tint: g.tint,
    equip: { slot: 'amulet', reqs: {}, mods: { toHit: [1, 2, 2, 3][i] } }, desc: `Enchanted: +${[1, 2, 2, 3][i]} to attack rolls.` },
    { skill: 'artificing', group: 'Jewellery', level: g.level + 3, xp: [70, 170, 330, 550][i], ticks: 5, inputs: [one(g.bar), one(g.id)] });
});

// Boss-material gear (best in slot).
crafted({ id: 'tyrant_fang', name: "Tyrant's Fang Amulet", category: 'jewelry', tab: 'gear', tier: 6, icon: 'amulet', tint: '#7FB069',
  equip: { slot: 'amulet', reqs: {}, mods: { toHit: 3, resistPoison: 0.25 } }, desc: '+3 to attack rolls, 25% poison resistance.' },
  { skill: 'artificing', group: 'Jewellery', level: 50, xp: 1500, ticks: 8, inputs: [one('mossjaw_tusk'), one('mithryl_bar', 2)] });
crafted({ id: 'emberbrand', name: 'Emberbrand', category: 'weapon', tab: 'gear', tier: 8, icon: 'sword', tint: '#F2683C',
  equip: { slot: 'weapon', reqs: { vanguard: 85 }, weapon: { style: 'melee', dice: d(3, 10), bonus: 8, twoHanded: true, damageType: 'fire', verb: 'sears' } }, desc: "Korvax's heart, hammered flat." },
  { skill: 'forging', group: 'Blades', level: 90, xp: 6000, ticks: 12, inputs: [one('sunforged_greatsword'), one('molten_heart')] });
crafted({ id: 'warden_bulwark', name: "Warden's Bulwark", category: 'armor', tab: 'gear', tier: 8, icon: 'shield', tint: '#F2683C',
  equip: { slot: 'offhand', reqs: { bulwark: 85 }, ac: 5, mods: { resistFire: 0.25 } }, desc: 'AC 5 shield, 25% fire resistance.' },
  { skill: 'forging', group: 'Armour', level: 90, xp: 6000, ticks: 12, inputs: [one('sunforged_shield'), one('molten_heart')] });
crafted({ id: 'veilpiercer', name: 'Veilpiercer', category: 'weapon', tab: 'gear', tier: 8, icon: 'bow', tint: '#B48EF7',
  equip: { slot: 'weapon', reqs: { marksmanship: 90 }, weapon: { style: 'ranged', dice: d(3, 8), bonus: 8, twoHanded: true, damageType: 'physical', usesAmmo: true, verb: 'looses at' }, mods: { critRange: 1 } }, desc: 'Crits on a natural 19 or 20.' },
  { skill: 'artificing', group: 'Bows', level: 92, xp: 7000, ticks: 12, inputs: [one('starwood_shortbow'), one('veilsilk')] });
crafted({ id: 'loomstaff', name: 'Loomstaff', category: 'weapon', tab: 'gear', tier: 8, icon: 'staff', tint: '#B48EF7',
  equip: { slot: 'weapon', reqs: { arcana: 90 }, weapon: { style: 'magic', dice: d(3, 8), bonus: 8, twoHanded: true, damageType: 'veil', verb: 'unravels' }, mods: { focusPerTurn: 2 } }, desc: '+2 Focus every turn.' },
  { skill: 'artificing', group: 'Staves', level: 92, xp: 7000, ticks: 12, inputs: [one('starwood_staff'), one('veilsilk')] });

item({ id: 'hunters_sigil', name: "Hunter's Sigil", category: 'jewelry', tab: 'gear', tier: 6, value: 5000, icon: 'ring', tint: '#B48EAD',
  equip: { slot: 'ring', reqs: { bounty: 40 }, mods: { damage: 3, toHit: 1 } }, desc: 'Bounty Board reward. +3 damage, +1 to attack rolls.' });

// ============================================================ Farming herb beds
HERBS.forEach(h => action({ id: 'forage_' + h.id, skill: 'farming', group: 'Herb Beds', name: h.site, mode: 'forage', level: h.level, xp: h.xp, ticks: 6,
  outputs: [one(grimy(h.id))], icon: 'leaf', tint: h.tint, desc: `Pick Grimy ${h.name}` }));

// ============================================================ Apothecary: wash → infuse → mix
// Three water vessels. The vessel decides how many doses one mix makes; each herb takes the vessel of its band.
export const VESSELS = [
  { id: 'vial_of_water', name: 'Glass Vial of Water', short: 'Glass Vial', doses: 3, artificing: 1, value: 2, tier: 1, tint: '#8FC9F2' },
  { id: 'crystal_vial_of_water', name: 'Runic Crystal Vial of Water', short: 'Runic Crystal Vial', doses: 4, artificing: 45, value: 33, tier: 4, tint: '#7DD3FC' },
  { id: 'aether_flask_of_water', name: 'Aether-Sealed Flask of Water', short: 'Aether-Sealed Flask', doses: 6, artificing: 75, value: 143, tier: 7, tint: '#C4B5FD' },
];
/** Herbs 1–4 steep in glass, 5–7 in runic crystal, 8–10 in an aether-sealed flask. */
export const vesselOf = (herb: string) => { const i = HERB_IDS.indexOf(herb); return VESSELS[i < 4 ? 0 : i < 7 ? 1 : 2]; };
for (const v of VESSELS) item({ id: v.id, name: v.name, category: 'reagent', tab: 'materials', tier: v.tier, value: v.value, icon: 'flask', tint: v.tint, buyable: true,
  desc: `Holds one infusion; a potion mixed in it gives ${v.doses} doses. Blown in Artificing (level ${v.artificing}) or stocked by the Astral Exchange.` });
for (const h of HERBS) {
  const v = vesselOf(h.id);
  // Step 1: wash.
  action({ id: 'wash_' + h.id, skill: 'apothecary', group: 'Wash', name: 'Wash ' + h.name, mode: 'craft', level: h.level, xp: 1, ticks: 1, inputs: [one(grimy(h.id))], outputs: [one(h.id)], icon: 'leaf', tint: h.tint, desc: `Grimy ${h.name} → ${h.name}` });
  // Step 2: infuse in the herb's water vessel.
  crafted({ id: unf(h.id), name: `${h.name} Infusion (unfinished)`, category: 'reagent', tab: 'materials', tier: h.tier, icon: 'flask', tint: h.tint, desc: `A base potion in a ${v.short}. Mix in a secondary ingredient to finish it: ${v.doses} doses.` },
    { skill: 'apothecary', group: 'Infuse', level: h.level, xp: 1, ticks: 2, inputs: [one(h.id), one(v.id)], desc: `${h.name} + ${v.short}` });
}
/** Step 3: a recipe written as [herb, secondary…] is mixed from that herb's unfinished infusion. */
const mix = (inputs: ItemStack[]) => [one(unf(inputs[0].item), inputs[0].qty), ...inputs.slice(1)];

const buff = (b: BuffDefinition) => { BUFFS[b.id] = b; };
/** Draughts that share a line do not stack: drinking one replaces the others on that line. A flask that covers several lines sits on each. */
export const POTION_FAMILIES: string[][] = [
  ['warriors_edge', 'deadeye_precision', 'arcane_conduit', 'grand_combat_bastion', 'supreme_warlord', 'astral_surge', 'elder_sovereign', 'apex_runestone'],
  ['ironbark_ward', 'grand_combat_bastion', 'supreme_warlord', 'astral_surge', 'elder_sovereign', 'apex_runestone'],
  ['executioners_fury', 'elder_sovereign', 'apex_runestone'],
  ['spirit_channeling', 'astral_surge', 'apex_runestone'],
  ['artisans_haste', 'prospectors_focus', 'leviathans_bounty', 'grandmaster_crafter', 'apex_runestone'],
];
/** Every buff that cannot run beside this one (itself included). */
export const potionRivals = (id: string) => { const out = new Set([id]); for (const f of POTION_FAMILIES) if (f.includes(id)) for (const b of f) out.add(b); return [...out]; };

// Ability buffs and debuffs.
buff({ id: 'hunters_mark', name: "Hunter's Mark", kind: 'ability', mods: {}, extraDice: d(1, 6), icon: 'target', tint: '#6FCF97', desc: 'Extra damage dice on every hit' });
buff({ id: 'shield_wall', name: 'Shield Wall', kind: 'ability', mods: { ac: 3 }, icon: 'shield', tint: '#5B8DEF', desc: '+3 AC' });
buff({ id: 'mage_ward', name: 'Mage Ward', kind: 'ability', mods: { ac: 3 }, icon: 'sparkles', tint: '#38BDF8', desc: '+3 AC' });
buff({ id: 'deadeye', name: 'Deadeye', kind: 'ability', mods: { toHitRanged: 2, critRange: 2 }, icon: 'target', tint: '#F5D76E', desc: '+2 to hit, crit on 18–20' });
buff({ id: 'reckless', name: 'Reckless', kind: 'debuff', mods: { enemyAdvantage: 1 }, icon: 'chevrons', tint: '#E5484D', desc: 'Enemies attack you with advantage' });
buff({ id: 'entangled', name: 'Entangled', kind: 'debuff', mods: { advantage: -1 }, icon: 'nest', tint: '#B48EF7', desc: 'Disadvantage on your attack rolls' });
buff({ id: 'sundered', name: 'Sundered', kind: 'debuff', mods: {}, enemyAc: -2, icon: 'shield', tint: '#F2994A', desc: 'Enemy AC reduced by 2' });

// ============================================================ Relic Lore
interface RelicSpec { key: string; name: string; power: string; desc: string; mods: StatMods; icon: string; }
const SITES: { id: string; name: string; level: number; xp: number; ticks: number; restoreXp: number; relicValue: number; tier: number; tint: string;
  soil: string; material: string; relics: RelicSpec[] }[] = [
  { id: 'barrow', name: 'Sunken Barrow', level: 1, xp: 10, ticks: 5, restoreXp: 240, relicValue: 150, tier: 1, tint: '#B08968', soil: 'Barrow Soil', material: 'Verdigris Fitting', relics: [
    { key: 'warden_idol', name: "Warden's Idol", power: "Warden's Vigil", desc: '+1 Armour Class.', mods: { ac: 1 }, icon: 'shield' },
    { key: 'tally_stones', name: 'Tally Stones', power: 'Bountiful Tally', desc: '10% chance of a second log, ore or fish when gathering.', mods: { doubleGatherPct: 10 }, icon: 'ore' } ] },
  { id: 'scriptorium', name: 'Drowned Scriptorium', level: 20, xp: 30, ticks: 6, restoreXp: 800, relicValue: 600, tier: 3, tint: '#5FA8D3', soil: 'Silted Loam', material: 'Vellum Scrap', relics: [
    { key: 'lectors_tome', name: "Lector's Tome", power: 'Patient Study', desc: '+4% XP in every skill.', mods: { xpPct: 4 }, icon: 'scroll' },
    { key: 'brass_astrolabe', name: 'Brass Astrolabe', power: 'Auspicious Hour', desc: 'Felling Focus, Vein Surges and Feeding Frenzies strike twice as often.', mods: { surgeMult: 1 }, icon: 'target' } ] },
  { id: 'foundry', name: 'Ember Foundry Ruins', level: 40, xp: 65, ticks: 7, restoreXp: 1900, relicValue: 2000, tier: 5, tint: '#F2683C', soil: 'Cinder Grit', material: 'Slag-glass', relics: [
    { key: 'forge_censer', name: 'Forge Censer', power: 'Lingering Embers', desc: 'Each log burned grants twice as much Warmth time.', mods: { warmthMult: 1 }, icon: 'flame' },
    { key: 'duelist_signet', name: "Duelist's Signet", power: "Duelist's Poise", desc: '+1 to all attack rolls.', mods: { toHit: 1 }, icon: 'sword' } ] },
  { id: 'observatory', name: 'Veilglass Observatory', level: 60, xp: 120, ticks: 8, restoreXp: 3800, relicValue: 5000, tier: 7, tint: '#9D8DF1', soil: 'Glass Sand', material: 'Veilglass Sliver', relics: [
    { key: 'prospector_lodestone', name: "Prospector's Lodestone", power: 'True North', desc: '+6% gathering speed (Forestry, Quarrying, Angling, foraging and Relic Lore).', mods: { gatherSpeedPct: 6 }, icon: 'pickaxe' },
    { key: 'merchant_seal', name: "Merchant's Seal", power: 'Favoured Trader', desc: 'Sell to the Astral Exchange for 10% more.', mods: { sellPct: 10 }, icon: 'coins' } ] },
  { id: 'crater', name: 'Starfall Crater', level: 80, xp: 200, ticks: 9, restoreXp: 7000, relicValue: 12000, tier: 8, tint: '#F5B942', soil: 'Star-ash', material: 'Star-iron Flake', relics: [
    { key: 'phoenix_reliquary', name: 'Phoenix Reliquary', power: 'Second Dawn', desc: 'Once per trip, a killing blow leaves you at 30% HP instead.', mods: { secondLife: 1 }, icon: 'flame' },
    { key: 'monolith_keystone', name: 'Monolith Keystone', power: 'Monolith Attunement', desc: '+10% maximum HP and +2 Focus every turn.', mods: { maxHpPct: 10, focusPerTurn: 2 }, icon: 'rune' } ] },
];
for (const s of SITES) {
  const soil = s.id + '_soil', mat = s.id + '_material';
  item({ id: soil, name: s.soil, category: 'soil', tab: 'relics', tier: s.tier, value: Math.max(1, Math.round(s.relicValue / 300)), icon: 'soil', tint: s.tint, desc: `Spoil from the ${s.name}. Packed around relics during restoration.` });
  item({ id: mat, name: s.material, category: 'relic', tab: 'relics', tier: s.tier, value: Math.round(s.relicValue / 40), icon: 'shard', tint: s.tint, desc: 'Restoration material.' });
  const drops: DropEntry[] = [drop(mat, 0.35)];
  for (const r of s.relics) {
    const dmg = 'damaged_' + r.key;
    item({ id: dmg, name: `Damaged ${r.name}`, category: 'relic', tab: 'relics', tier: s.tier, value: Math.round(s.relicValue / 10), icon: 'relic', tint: '#8B8F98', desc: 'Restore it at the Relic Lore bench.' });
    drops.push(drop(dmg, 0.03));
    RELIC_POWERS[r.key] = { id: r.key, name: r.power, desc: r.desc, mods: r.mods, icon: r.icon, relic: r.key };
    crafted({ id: r.key, name: r.name, category: 'relic', tab: 'relics', tier: s.tier, icon: 'relic', tint: s.tint, value: s.relicValue, desc: `Restored relic. Awakens the Relic Power “${r.power}”.` },
      { skill: 'relicLore', group: 'Restore', mode: 'restore', level: s.level + 2, xp: s.restoreXp, ticks: 10, inputs: [one(dmg), one(mat, 4), one(soil, 8)], unlocksRelic: r.key });
  }
  action({ id: 'dig_' + s.id, skill: 'relicLore', group: 'Excavate', name: s.name, mode: 'excavate', level: s.level, xp: s.xp, ticks: s.ticks,
    outputs: [one(soil)], drops, toolSlot: 'mattock', icon: 'landmark', tint: s.tint, desc: `Finds ${s.material} and damaged relics` });
}

/* ============================================================================
 * Phase 2 — Angling and Provisioning.
 * Same pattern as Phase 1: one tier table, expanded into raw catch, fishing spot,
 * cooked ration and cooking recipe. Feasts and milestones are rows too.
 * ========================================================================== */
export const FISH: { id: string; name: string; water: 'Freshwater' | 'Coastal' | 'Deep Sea' | 'Planar Rift'; spot: string; level: number; xp: number; ticks: number;
  value: number; heal: number; cookXp: number; tool: ToolSlot; tier: number; tint: string; casket: number; pearl: number }[] = [
  { id: 'minnow',              name: 'Minnow',              water: 'Freshwater',  spot: 'Greenmeadow Brook',   level: 1,  xp: 22,  ticks: 4, value: 7,   heal: 30,  cookXp: 30,  tool: 'rod',     tier: 1, tint: '#A98467', casket: 1 / 400, pearl: 0 },
  { id: 'crayfish',            name: 'Crayfish',            water: 'Freshwater',  spot: 'Millrace Shallows',   level: 1,  xp: 22,  ticks: 4, value: 7,   heal: 30,  cookXp: 30,  tool: 'rod',     tier: 1, tint: '#C96F3B', casket: 1 / 400, pearl: 0 },
  { id: 'trout',               name: 'Trout',               water: 'Freshwater',  spot: 'Thistle Fen Run',     level: 12, xp: 38,  ticks: 4, value: 14,  heal: 60,  cookXp: 55,  tool: 'rod',     tier: 2, tint: '#C7D0D9', casket: 1 / 400, pearl: 0 },
  { id: 'salmon',              name: 'Salmon',              water: 'Freshwater',  spot: 'Cinder Lake',         level: 24, xp: 62,  ticks: 5, value: 32,  heal: 95,  cookXp: 80,  tool: 'rod',     tier: 3, tint: '#E9967A', casket: 1 / 400, pearl: 0 },
  { id: 'lobster',             name: 'Lobster',             water: 'Coastal',     spot: 'Saltmarsh Shallows',  level: 35, xp: 85,  ticks: 5, value: 50,  heal: 130, cookXp: 105, tool: 'rod',     tier: 4, tint: '#D7263D', casket: 1 / 250, pearl: 1 / 80 },
  { id: 'swordfish',           name: 'Swordfish',           water: 'Coastal',     spot: 'Lantern Reef',        level: 46, xp: 115, ticks: 6, value: 85,  heal: 170, cookXp: 135, tool: 'rod',     tier: 5, tint: '#7FE3C4', casket: 1 / 250, pearl: 1 / 60 },
  { id: 'monkfish',            name: 'Monkfish',            water: 'Deep Sea',    spot: 'Gale Trench',         level: 56, xp: 150, ticks: 6, value: 130, heal: 220, cookXp: 170, tool: 'harpoon', tier: 6, tint: '#4C7DF0', casket: 1 / 160, pearl: 1 / 50 },
  { id: 'shark',               name: 'Shark',               water: 'Deep Sea',    spot: 'The Lightless Shelf', level: 68, xp: 205, ticks: 7, value: 230, heal: 280, cookXp: 215, tool: 'harpoon', tier: 7, tint: '#9D8DF1', casket: 1 / 160, pearl: 1 / 50 },
  { id: 'manta_ray',           name: 'Manta Ray',           water: 'Planar Rift', spot: 'Veilglass Pools',     level: 78, xp: 270, ticks: 7, value: 330, heal: 340, cookXp: 260, tool: 'rod',     tier: 8, tint: '#B48EF7', casket: 1 / 120, pearl: 1 / 40 },
  { id: 'starlight_leviathan', name: 'Starlight Leviathan', water: 'Planar Rift', spot: 'Starfall Maelstrom',  level: 88, xp: 420, ticks: 9, value: 500, heal: 420, cookXp: 320, tool: 'harpoon', tier: 8, tint: '#F5B942', casket: 1 / 120, pearl: 1 / 40 },
  { id: 'abyssal_kraken',      name: 'Abyssal Kraken',      water: 'Planar Rift', spot: 'The Sunless Deep',    level: 95, xp: 470, ticks: 9, value: 650, heal: 460, cookXp: 360, tool: 'harpoon', tier: 8, tint: '#7A6FF0', casket: 1 / 100, pearl: 1 / 35 },
];
/** Burn chance is 36% at the requirement and reaches zero 30 levels above it. */
const RATION_BURN = { atReq: 0.36, safeOver: 30 };

item({ id: 'pearl_fragment', name: 'Pearl Fragment', category: 'gem', tab: 'materials', tier: 4, value: 60, icon: 'pearl', tint: '#F4EDE4', desc: 'A rare catch from salt water. Artificers grind it into Pearl Lures.' });
item({ id: 'sunken_casket', name: 'Sunken Casket', category: 'misc', tab: 'materials', tier: 5, value: 400, icon: 'casket', tint: '#D4AF37',
  desc: 'A rare catch, crusted shut. Open it for Gold Crowns, gems and relic fragments.', openGc: [150, 900],
  open: [drop('pearl_fragment', 0.5, 1, 3), drop('topaz', 0.3), drop('moonstone', 0.12), drop('ruby', 0.04), drop('starlight_opal', 0.01),
    drop('barrow_material', 0.3, 1, 3), drop('scriptorium_material', 0.2, 1, 2), drop('foundry_material', 0.12, 1, 2), drop('observatory_material', 0.06), drop('crater_material', 0.03)] });

for (const f of FISH) {
  item({ id: f.id, name: 'Raw ' + f.name, category: 'fish', tab: 'materials', tier: f.tier, value: f.value, icon: 'fish', tint: f.tint, buyable: true, desc: 'Cook it with Provisioning.' });
  action({ id: 'fish_' + f.id, skill: 'angling', group: f.water, name: f.name, mode: 'gather', level: f.level, xp: f.xp, ticks: f.ticks,
    outputs: [one(f.id)], toolSlot: f.tool, icon: 'fish', tint: f.tint, desc: `${f.spot} · ${f.tool}`,
    drops: [drop('sunken_casket', f.casket), ...(f.pearl ? [drop('pearl_fragment', f.pearl)] : []), drop('message_bottle', FINDS.bottle), drop('prize_' + f.id, FINDS.prize)] });
  item({ id: 'prize_' + f.id, name: 'Prize ' + f.name, category: 'trophy', tab: 'relics', tier: f.tier, value: 1, icon: 'fish', tint: f.tint, noSell: true, desc: `A trophy catch from ${f.spot}: about one landed fish in two thousand.` });
  crafted({ id: 'cooked_' + f.id, name: 'Cooked ' + f.name, category: 'food', tab: 'supplies', tier: f.tier, icon: 'cooked', tint: f.tint, food: { heal: f.heal }, desc: `A ration for auto-eat. Restores ${f.heal} HP.` },
    { skill: 'provisioning', group: 'Rations', mode: 'cook', level: f.level, xp: f.cookXp, ticks: 3, inputs: [one(f.id)], burn: RATION_BURN });
}

// Bait: selected on the toolbelt, one used for each fish landed.
item({ id: 'marsh_grubs', name: 'Marsh Grubs', category: 'bait', tab: 'supplies', tier: 1, value: 2, icon: 'bait', tint: '#B08968', buyable: true, bait: { bitePct: 8 }, desc: 'Bait: +8% bite chance. One is used for each fish you land.' });
crafted({ id: 'silvered_spinner', name: 'Silvered Spinner', category: 'bait', tab: 'supplies', tier: 2, icon: 'bait', tint: '#C7D0D9', bait: { extraPct: 6 }, desc: 'Bait: +6% chance of an extra fish. One is used for each fish you land.' },
  { skill: 'artificing', group: 'Tackle', level: 20, xp: 45, ticks: 4, inputs: [one('iron_bar')], qty: 20 });
crafted({ id: 'pearl_lure', name: 'Pearl Lure', category: 'bait', tab: 'supplies', tier: 4, icon: 'bait', tint: '#F4EDE4', bait: { bitePct: 10, rareMult: FINDS.lureRareMult }, desc: 'Bait: +10% bite chance, and caskets, pearls, bottles and prizes are twice as likely. One is used for each fish you land.' },
  { skill: 'artificing', group: 'Tackle', level: 40, xp: 120, ticks: 4, inputs: [one('pearl_fragment'), one('linen_bolt')], qty: 12 });

// Pantry staples: the Innkeeper sells them through the Exchange.
const PANTRY: [string, string, number, string][] = [['milled_flour', 'Milled Flour', 6, '#E6DDC6'], ['hearth_salt', 'Hearth Salt', 4, '#C9D6FF'], ['pressed_oil', 'Pressed Oil', 10, '#D9A566'], ['ember_spice', 'Ember Spice', 40, '#F2683C']];
for (const [id, name, value, tint] of PANTRY) item({ id, name, category: 'pantry', tab: 'materials', tier: 1, value, icon: 'sack', tint, buyable: true, desc: "A pantry staple from the Innkeeper's shelf. Used in Feasts." });

/** Feasts: two cooked fish, a herb and pantry staples. Eating one grants a 15-minute
 *  buff, the D&D short-rest meal. Only one Feast buff is active at a time. */
export const FEAST_TICKS = 1500;
const FEASTS: { id: string; name: string; level: number; xp: number; fish: string; herb: string; pantry: string[]; tier: number; tint: string;
  buff: string; mods: StatMods; extraDice?: Dice; effect: string }[] = [
  { id: 'fenlander_chowder', name: "Fenlander's Chowder", level: 20, xp: 180, fish: 'trout', herb: 'silvermint', pantry: ['milled_flour', 'hearth_salt'], tier: 2, tint: '#E6DDC6',
    buff: 'Well Fed', mods: { maxHp: 30 }, effect: '+30 maximum HP' },
  { id: 'amberroot_skewers', name: 'Salmon and Amberroot Skewers', level: 35, xp: 320, fish: 'salmon', herb: 'amberroot', pantry: ['pressed_oil', 'hearth_salt'], tier: 3, tint: '#F28C38',
    buff: 'Sunwarmed Blade', mods: {}, extraDice: d(1, 4), effect: '+1d4 radiant damage on every hit' },
  { id: 'saltcrust_bass', name: 'Saltcrust Lobster', level: 48, xp: 480, fish: 'lobster', herb: 'sunpetal', pantry: ['hearth_salt', 'hearth_salt', 'pressed_oil'], tier: 4, tint: '#5FA8D3',
    buff: 'Ironhide', mods: { ac: 2 }, effect: '+2 Armour Class' },
  { id: 'glimmer_broth', name: 'Swordfish Broth', level: 60, xp: 650, fish: 'swordfish', herb: 'bloodthorn', pantry: ['ember_spice', 'milled_flour'], tier: 5, tint: '#7FE3C4',
    buff: 'Clear-headed', mods: { saveBonus: 2, focusPerTurn: 3 }, effect: '+2 to saving throws and +3 Focus every turn' },
  { id: 'stormfin_platter', name: 'Monkfish Steak Platter', level: 72, xp: 850, fish: 'monkfish', herb: 'bloodthorn', pantry: ['pressed_oil', 'ember_spice'], tier: 6, tint: '#4C7DF0',
    buff: 'Stormfed', mods: { maxHp: 80, ac: 1 }, effect: '+80 maximum HP and +1 Armour Class' },
  { id: 'abyssal_bouillabaisse', name: 'Abyssal Bouillabaisse', level: 84, xp: 1100, fish: 'shark', herb: 'wyrmgrass', pantry: ['ember_spice', 'hearth_salt'], tier: 7, tint: '#9D8DF1',
    buff: 'Deepfire', mods: {}, extraDice: d(1, 8), effect: '+1d8 radiant damage on every hit' },
  { id: 'leviathan_sunfeast', name: 'Leviathan Sunfeast', level: 94, xp: 1600, fish: 'starlight_leviathan', herb: 'wyrmgrass', pantry: ['ember_spice', 'ember_spice', 'pressed_oil', 'milled_flour'], tier: 8, tint: '#F5B942',
    buff: 'Sunfeast', mods: { maxHp: 120, ac: 2 }, extraDice: d(1, 6), effect: '+120 maximum HP, +2 Armour Class and +1d6 radiant damage on every hit' },
];
const feastFamily: string[] = [];
for (const f of FEASTS) {
  const buffId = 'feast_' + f.id;
  const heal = ITEMS['cooked_' + f.fish].food!.heal * 2;
  const inputs = [one('cooked_' + f.fish, 2), one(f.herb), ...[...new Set(f.pantry)].map(p => one(p, f.pantry.filter(x => x === p).length))];
  // Every Feast also sharpens the mind: +4% XP at the first tier, +6% at the last.
  const feastXp = [4, 4, 5, 5, 5, 6, 6][FEASTS.indexOf(f)];
  f.mods = { ...f.mods, xpPct: feastXp };
  f.effect += ` and +${feastXp}% XP in every skill`;
  buff({ id: buffId, name: f.buff, kind: 'feast', mods: f.mods, extraDice: f.extraDice, icon: 'feast', tint: f.tint, desc: f.effect });
  feastFamily.push(buffId);
  // A Feast is worth exactly its ingredients, so no perk or relic makes cooking-to-sell profitable.
  crafted({ id: f.id, name: f.name, category: 'food', tab: 'supplies', tier: f.tier, icon: 'feast', tint: f.tint, value: worth(inputs), food: { heal, buff: { id: buffId, ticks: FEAST_TICKS } },
    desc: `Feast: ${f.effect} for 15 minutes, and restores ${heal} HP. One Feast buff at a time.` },
    { skill: 'provisioning', group: 'Feasts', level: f.level, xp: f.xp, ticks: 6, inputs, desc: f.effect });
}
POTION_FAMILIES.push(feastFamily);

// Milestones (25 / 50 / 75) and the level-99 skillcape perk. All are passive.
item({ id: 'angling_cape', name: 'Skillcape of Angling', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#5FA8D3', desc: 'Awarded at Angling 99. Its perk is always active.' });
item({ id: 'provisioning_cape', name: 'Skillcape of Provisioning', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#E07A5F', desc: 'Awarded at Provisioning 99. Its perk is always active.' });
export const MILESTONES: MilestoneDefinition[] = [
  { id: 'provisioning_25', skill: 'provisioning', level: 25, name: 'Steady Hands', desc: 'Burn chance reduced by 5 percentage points.', mods: { burnReducePct: 5 } },
  { id: 'provisioning_50', skill: 'provisioning', level: 50, name: 'Second Helpings', desc: 'Everything you eat heals 10% more.', mods: { foodHealPct: 10 } },
  { id: 'provisioning_75', skill: 'provisioning', level: 75, name: 'Banquet Master', desc: 'Feast buffs last 50% longer.', mods: { feastDurationPct: 50 } },
  { id: 'provisioning_99', skill: 'provisioning', level: 99, name: 'Skillcape of Provisioning', desc: 'You never burn food, and have a 10% chance to cook a double portion of rations.', mods: { noBurn: 1, doubleCookPct: 10 }, cape: 'provisioning_cape' },
];

/* ============================================================================
 * Phase 3 — Runecrafting and Soulbinding.
 * ========================================================================== */
// ------------------------------------------------------------ Runecrafting
item({ id: 'blank_runestone', name: 'Blank Runestone', category: 'rune', tab: 'materials', tier: 1, value: 5, icon: 'runestone', tint: '#B9C0C7', buyable: true,
  desc: 'Unmarked essence-stone. Imbue it at an altar with Runecrafting. Mined, dropped by magical creatures, or bought.' });
action({ id: 'mine_blank_runestone', skill: 'quarrying', group: 'Ore Seams', name: 'Runestone Vein', mode: 'gather', level: 1, xp: 10, ticks: 4,
  outputs: [one('blank_runestone')], toolSlot: 'pickaxe', icon: 'runestone', tint: '#B9C0C7', desc: 'Blank Runestones for Runecrafting' });
action({ id: 'mine_deep_runestone', skill: 'quarrying', group: 'Ore Seams', name: 'Deep Runestone Seam', mode: 'gather', level: 40, xp: 60, ticks: 6,
  outputs: [one('blank_runestone', 4)], toolSlot: 'pickaxe', icon: 'runestone', tint: '#D5DCE4', desc: 'Four Blank Runestones a break' });

// ------------------------------------------------------------ Quarrying: Geode Beds and Coal Shafts (data/quarrying.ts)
for (const [id, name, tier, tint, desc] of [['geode', 'Geode', 4, '#B48EF7', 'A rough stone shell from a Geode Bed. Open it for one cut gem.'],
  ['crystal_geode', 'Crystal Geode', 6, '#9EE7F2', 'A glittering shell from a Crystal Geode Bed. Open it for one cut gem, rarer ones more often.']] as const) {
  const table = GEODES[id], ev = table.reduce((t, [g, w]) => t + w * ITEMS[g].value, 0);
  item({ id, name, category: 'misc', tab: 'materials', tier, value: Math.floor(ev), icon: 'gem', tint, noSell: true, openOne: true, open: table.map(([g, w]) => drop(g, w)), desc });
}
action({ id: 'mine_geode_bed', skill: 'quarrying', group: 'Deposits', name: 'Geode Bed', mode: 'gather', level: 30, xp: 1, ticks: 4,
  outputs: [one('geode')], toolSlot: 'pickaxe', icon: 'gem', tint: '#B48EF7', desc: 'Geodes, each holding one gem' });
action({ id: 'mine_crystal_geode_bed', skill: 'quarrying', group: 'Deposits', name: 'Crystal Geode Bed', mode: 'gather', level: 70, xp: 1, ticks: 4,
  outputs: [one('crystal_geode')], toolSlot: 'pickaxe', icon: 'gem', tint: '#9EE7F2', desc: 'Crystal Geodes, rarer gems more often' });
action({ id: 'mine_coal_shaft', skill: 'quarrying', group: 'Deposits', name: 'Coal Shaft', mode: 'gather', level: 65, xp: 1, ticks: 4,
  outputs: [one('coal', 3)], drops: [drop('runic_ore', 0.25)], toolSlot: 'pickaxe', icon: 'ore', tint: '#5B6068', desc: 'Three Coal a break, sometimes Runic Ore · no stamina' });
action({ id: 'mine_abyssal_shaft', skill: 'quarrying', group: 'Deposits', name: 'Abyssal Shaft', mode: 'gather', level: 90, xp: 1, ticks: 4,
  outputs: [one('coal', 3)], drops: [drop('sunforged_ore', 0.25)], toolSlot: 'pickaxe', icon: 'ore', tint: '#7A6FF0', desc: 'Three Coal a break, sometimes Sunforged Ore · no stamina' });

/** One extra rune per stone for every 15 levels above the altar's requirement, to a
 *  ceiling of 6. Rune values are set so the best multiplier never beats the stone's price. */
const RUNE_MULTI = { every: 15, max: 6 };
export const RUNES = [
  { id: 'ember',   name: 'Ember',   kind: 'Elemental', level: 1,  xp: 6.5,  value: 1, tint: '#F2683C' },
  { id: 'tide',    name: 'Tide',    kind: 'Elemental', level: 10, xp: 8,    value: 1, tint: '#5FA8D3' },
  { id: 'gale',    name: 'Gale',    kind: 'Elemental', level: 20, xp: 11,   value: 1, tint: '#BFE3FF' },
  { id: 'terra',   name: 'Terra',   kind: 'Elemental', level: 30, xp: 11,   value: 1, tint: '#7FB069' },
  { id: 'rime',    name: 'Rime',    kind: 'Elemental', level: 40, xp: 14,   value: 1, tint: '#A8E4F5' },
  { id: 'astral',  name: 'Astral',  kind: 'Astral',    level: 50, xp: 14.5, value: 1, tint: '#38BDF8' },
  { id: 'veil',    name: 'Veil',    kind: 'Planar',    level: 62, xp: 18,   value: 2, tint: '#B48EF7' },
  { id: 'void',    name: 'Void',    kind: 'Planar',    level: 75, xp: 20,   value: 3, tint: '#8E7CC3' },
  { id: 'sunfire', name: 'Sunfire', kind: 'Planar',    level: 88, xp: 26.5, value: 6, tint: '#F5B942' },
];
for (const r of RUNES) {
  const id = r.id + '_rune';
  item({ id, name: r.name + ' Rune', category: 'rune', tab: 'materials', tier: Math.min(8, 1 + Math.floor(r.level / 12)), value: r.value, icon: 'rune', tint: r.tint, desc: `${r.kind} rune. Spent by Arcana spells and bound into Ward Scrolls.` });
  action({ id: 'imbue_' + r.id, skill: 'runecrafting', group: 'Altars', name: r.name + ' Altar', mode: 'imbue', level: r.level, xp: r.xp, ticks: 4,
    inputs: [one('blank_runestone')], outputs: [one(id)], multi: RUNE_MULTI, icon: 'altar', tint: r.tint });
}

// Runic Pouches (toolbelt): each size lets you imbue more stones per action.
const POUCHES: [string, string, number, number, ItemStack[], number, string][] = [
  ['small_runic_pouch', 'Small Runic Pouch', 10, 1, [one('rough_hide', 2), one('ember_rune', 10)], 60, '#B08968'],
  ['medium_runic_pouch', 'Medium Runic Pouch', 30, 2, [one('lurker_hide', 2), one('terra_rune', 15)], 180, '#7FB069'],
  ['large_runic_pouch', 'Large Runic Pouch', 50, 3, [one('stalker_pelt', 2), one('astral_rune', 20)], 420, '#B48EAD'],
  ['giant_runic_pouch', 'Giant Runic Pouch', 75, 4, [one('prowler_hide', 2), one('void_rune', 20)], 900, '#9D8DF1'],
];
POUCHES.forEach(([id, name, level, batch, inputs, xp, tint], i) =>
  crafted({ id, name, category: 'tool', tab: 'gear', tier: [1, 3, 5, 7][i], icon: 'pouch', tint, tool: { slot: 'pouch', skill: 'runecrafting', level, batch },
    desc: `Toolbelt. Imbue ${batch} more Blank Runestone${batch > 1 ? 's' : ''} with every action.` },
    { skill: 'artificing', group: 'Tackle', level, xp, ticks: 6, inputs }));

item({ id: 'parchment', name: 'Blank Parchment', category: 'misc', tab: 'materials', tier: 1, value: 5, icon: 'scroll', tint: '#E6DDC6', buyable: true, desc: 'Sold by the Arcanist. Runes are bound onto it to make Ward Scrolls.' });
const WARDS: { id: string; name: string; ward: 'shield' | 'absorb' | 'featherStep'; level: number; xp: number; inputs: ItemStack[]; tier: number; tint: string; desc: string }[] = [
  { id: 'scroll_shielding', name: 'Scroll of Shielding', ward: 'shield', level: 32, xp: 40, inputs: [one('terra_rune', 4), one('gale_rune', 2), one('parchment')], tier: 3, tint: '#7FB069',
    desc: 'Ward Scroll. While armed, an enemy hit that beats your AC by less than 5 is turned into a miss. One use; a new one can trigger 8 turns later.' },
  { id: 'scroll_absorb_elements', name: 'Scroll of Absorb Elements', ward: 'absorb', level: 44, xp: 70, inputs: [one('ember_rune', 3), one('tide_rune', 3), one('rime_rune', 3), one('parchment')], tier: 4, tint: '#A8E4F5',
    desc: 'Ward Scroll. While armed, halves the next boss special that is not physical damage. One use.' },
  { id: 'scroll_feather_step', name: 'Scroll of Feather Step', ward: 'featherStep', level: 55, xp: 75, inputs: [one('gale_rune', 4), one('astral_rune', 2), one('parchment')], tier: 5, tint: '#BFE3FF',
    desc: 'Ward Scroll. While armed, a killing blow instead carries you out of the fight at 1 HP, with no fee to the Gravewarden. One use.' },
];
for (const w of WARDS) crafted({ id: w.id, name: w.name, category: 'scroll', tab: 'supplies', tier: w.tier, icon: 'wardscroll', tint: w.tint, ward: w.ward, desc: w.desc },
  { skill: 'runecrafting', group: 'Ward Scrolls', level: w.level, xp: w.xp, ticks: 5, inputs: w.inputs });

buff({ id: 'chained', name: 'Void Chains', kind: 'debuff', mods: {}, enemyAttacks: -1, icon: 'rune', tint: '#8E7CC3', desc: 'The enemy makes one fewer attack each turn' });
buff({ id: 'bull_guard', name: 'Bulwark Charge', kind: 'ability', mods: { ac: 3 }, icon: 'shield', tint: '#8E9AAF', desc: '+3 AC' });

// ------------------------------------------------------------ Soulbinding
/** Runic Catalysts fuelled a training mode that no longer exists. The item is gone; a save that held any is paid this much for each on load. */
export const CATALYST_REFUND = 14;

export const CHARMS: [string, string, number, number, string][] = [
  ['verdant_charm', 'Verdant Soul Charm', 5, 1, '#6FCF97'], ['crimson_charm', 'Crimson Soul Charm', 20, 3, '#E5484D'],
  ['azure_charm', 'Azure Soul Charm', 60, 5, '#38BDF8'], ['abyssal_charm', 'Abyssal Soul Charm', 150, 8, '#8E7CC3'],
];
for (const [id, name, value, tier, tint] of CHARMS) item({ id, name, category: 'charm', tab: 'materials', tier, value, icon: 'charm', tint, desc: 'Dropped by slain creatures. Bound into Familiar Pouches at the Soul Obelisk.' });
item({ id: 'spirit_shard', name: 'Spirit Shard', category: 'misc', tab: 'materials', tier: 2, value: 10, icon: 'shard', tint: '#56CFE1', buyable: true, desc: 'Sold by the Arcanist. Every Familiar Pouch needs them.' });

interface FamiliarRow extends Omit<FamiliarDefinition, 'pouch' | 'scroll'> { xp: number; charm: string; shards: number; secondary: ItemStack; tier: number;
  scroll?: Omit<NonNullable<FamiliarDefinition['scroll']>, 'item'> & { desc: string } }
const FAMILIAR_ROWS: FamiliarRow[] = [
  { id: 'glade_wisp', name: 'Glade Wisp', level: 1, kind: 'skilling', minutes: 60, xp: 42, charm: 'verdant_charm', shards: 5, secondary: one('ash_log', 2), tier: 1, icon: 'wisp', tint: '#6FCF97',
    mods: { forestrySpeedPct: 6 }, desc: '+6% Forestry speed.' },
  { id: 'forge_imp', name: 'Forge Imp', level: 12, kind: 'skilling', minutes: 60, xp: 65, charm: 'verdant_charm', shards: 8, secondary: one('iron_ore', 2), tier: 2, icon: 'imp', tint: '#F28C38',
    mods: { quarryingSpeedPct: 6, forgingSpeedPct: 8 }, desc: '+6% Quarrying speed and +8% Forging speed.' },
  { id: 'dreadfang_wolf', name: 'Dreadfang Wolf', level: 22, kind: 'combat', minutes: 45, xp: 110, charm: 'crimson_charm', shards: 14, secondary: one('salmon', 2), tier: 3, icon: 'wolf', tint: '#E5484D',
    mods: {}, bite: d(1, 8), desc: 'Bites for 1d8 (2d8 from Soulbinding 50) with your Bonus Action whenever no bonus ability fires.',
    scroll: { name: 'Howl', every: 20, effects: [{ kind: 'buff', buff: 'sundered', turns: 3, target: 'enemy' }], desc: 'Dreadfang Wolf special: the enemy loses 2 AC for 3 turns.' } },
  { id: 'tide_sprite', name: 'Tide Sprite', level: 34, kind: 'skilling', minutes: 60, xp: 160, charm: 'crimson_charm', shards: 20, secondary: one('lobster', 2), tier: 4, icon: 'sprite', tint: '#5FA8D3',
    mods: { doubleCatchPct: 10, anglingSpeedPct: 5 }, desc: '+10% double-catch chance and +5% catch speed when Angling.' },
  { id: 'relic_hound', name: 'Relic Hound', level: 45, kind: 'skilling', minutes: 60, xp: 230, charm: 'azure_charm', shards: 28, secondary: one('sunpetal', 2), tier: 5, icon: 'hound', tint: '#D4AF37',
    mods: { relicFindPct: 15 }, desc: 'Excavation precision: relic materials and damaged relics turn up 15% more often.' },
  { id: 'ironclad_bull', name: 'Ironclad Bull', level: 56, kind: 'combat', minutes: 45, xp: 290, charm: 'azure_charm', shards: 38, secondary: one('adamantite_ore', 2), tier: 6, icon: 'bull', tint: '#8E9AAF',
    mods: { foodHealPct: 20, foodSavePct: 15 }, desc: 'Beast of burden: rations heal 20% more and 15% of them are not used up, stretching long and offline trips.',
    scroll: { name: 'Bulwark Charge', every: 20, effects: [{ kind: 'buff', buff: 'bull_guard', turns: 3, target: 'self' }], desc: 'Ironclad Bull special: +3 AC for 3 turns.' } },
  { id: 'runic_homunculus', name: 'Runic Homunculus', level: 68, kind: 'skilling', minutes: 60, xp: 360, charm: 'azure_charm', shards: 50, secondary: one('astral_rune', 20), tier: 7, icon: 'homunculus', tint: '#38BDF8',
    mods: { runecraftingXpPct: 8 }, desc: '+8% Runecrafting XP at the altars.' },
  { id: 'aether_phoenix', name: 'Aether Phoenix', level: 85, kind: 'combat', minutes: 45, xp: 500, charm: 'abyssal_charm', shards: 70, secondary: one('starwood_log', 2), tier: 8, icon: 'phoenix', tint: '#F5B942',
    mods: { regenPct: 1.5, secondLife: 1 }, desc: 'Restores 1.5% of your maximum HP every turn, and once per trip a killing blow leaves you at 30% HP instead.',
    scroll: { name: 'Rekindle', every: 20, hpBelowPct: 70, effects: [{ kind: 'heal', pctMaxHp: 15, dice: d(2, 10) }], desc: 'Aether Phoenix special: below 70% HP, heal 2d10 + 15% of your maximum HP.' } },
];
for (const f of FAMILIAR_ROWS) {
  const pouch = f.id + '_pouch';
  const inputs = [one(f.charm), one('spirit_shard', f.shards), f.secondary];
  // Pouches resell for half their ingredients: Spirit Shards are a one-way Gold Crown sink.
  crafted({ id: pouch, name: f.name + ' Pouch', category: 'pouch', tab: 'supplies', tier: f.tier, icon: f.icon, tint: f.tint, summons: f.id, value: Math.floor(worth(inputs) / 2),
    desc: `Familiar Pouch. Summons a ${f.name} for ${f.minutes} minutes. ${f.desc}` },
    { skill: 'soulbinding', group: 'Pouches', level: f.level, xp: f.xp, ticks: 20, inputs, desc: f.desc });
  let scroll: FamiliarDefinition['scroll'];
  if (f.scroll) {
    const sid = f.id + '_scroll';
    crafted({ id: sid, name: `${f.scroll.name} Scroll`, category: 'scroll', tab: 'supplies', tier: f.tier, icon: 'scroll', tint: f.tint, desc: `Familiar Scroll. ${f.scroll.desc} While armed, it fires about every ${f.scroll.every} turns.` },
      { skill: 'soulbinding', group: 'Scrolls', level: f.level, xp: Math.round(f.xp / 5), ticks: 4, inputs: [one(pouch)], qty: 25, desc: f.scroll.desc });
    scroll = { item: sid, name: f.scroll.name, every: f.scroll.every, hpBelowPct: f.scroll.hpBelowPct, effects: f.scroll.effects };
  }
  FAMILIARS[f.id] = { id: f.id, name: f.name, level: f.level, kind: f.kind, pouch, minutes: f.minutes, mods: f.mods, bite: f.bite, scroll, desc: f.desc, icon: f.icon, tint: f.tint };
}
export const FAMILIAR_LIST = Object.values(FAMILIARS);

item({ id: 'runecrafting_cape', name: 'Skillcape of Runecrafting', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#9D8DF1', desc: 'Awarded at Runecrafting 99. Its perk is always active.' });
item({ id: 'soulbinding_cape', name: 'Skillcape of Soulbinding', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#56CFE1', desc: 'Awarded at Soulbinding 99. Its perk is always active.' });
MILESTONES.push(
  { id: 'runecrafting_25', skill: 'runecrafting', level: 25, name: 'Altar Sense', desc: '+6% Runecrafting XP.', mods: { runecraftingXpPct: 6 } },
  { id: 'runecrafting_50', skill: 'runecrafting', level: 50, name: 'Scrollwright', desc: 'A Ward Scroll has a 25% chance to survive being triggered.', mods: { scrollSavePct: 25 } },
  { id: 'runecrafting_75', skill: 'runecrafting', level: 75, name: 'Warded Mind', desc: '+2 to all saving throws.', mods: { saveBonus: 2 } },
  { id: 'runecrafting_99', skill: 'runecrafting', level: 99, name: 'Skillcape of Runecrafting', desc: '15% chance that a spell does not use up its runes.', mods: { runeSavePct: 15 }, cape: 'runecrafting_cape' },
  { id: 'soulbinding_25', skill: 'soulbinding', level: 25, name: 'Kindred Spirit', desc: 'Familiars last 10% longer.', mods: { familiarDurationPct: 10 } },
  { id: 'soulbinding_50', skill: 'soulbinding', level: 50, name: 'Charmwise', desc: '40% chance to keep the Soul Charm when binding a pouch.', mods: { charmSavePct: 40 } },
  { id: 'soulbinding_75', skill: 'soulbinding', level: 75, name: 'Pack Tactics', desc: '+1 to your attack rolls while a familiar is summoned.', mods: { familiarToHit: 1 } },
  { id: 'soulbinding_99', skill: 'soulbinding', level: 99, name: 'Skillcape of Soulbinding', desc: '20% chance to keep the Soul Charm when binding a pouch, and familiars last 25% longer.', mods: { charmSavePct: 20, familiarDurationPct: 25 }, cape: 'soulbinding_cape' },
);

/** Given once to every character: new games, and older saves on their first load. */
export const PHASE3_STARTER: ItemStack[] = [one('blank_runestone', 150), one('verdant_charm', 10), one('spirit_shard', 60)];

// ============================================================ Bounty rewards
export const REWARDS: RewardDefinition[] = [
  { id: 'r_stones', item: 'teleport_stone', qty: 3, marks: 12 },
  { id: 'r_herbs', item: 'sunpetal', qty: 10, marks: 20 },
  { id: 'r_stew', item: 'spiced_stew', qty: 15, marks: 25 },
  { id: 'r_sigil', item: 'hunters_sigil', qty: 1, marks: 150 },
];

/* ============================================================================
 * Phase 4 — Aethertech (elite skill).
 * Every Aetheric component is worth 1 GC, so disassembly is a sink that feeds
 * augmentation and can never be used to print Gold Crowns.
 * ========================================================================== */
export const SALVAGE: Record<SalvageProfile, { common: ItemId; uncommon: ItemId; rare: ItemId }> = {
  fortunate: { common: 'fortunate_component', uncommon: 'fortunate_component', rare: 'fortunate_component' },
  metal:   { common: 'plated_parts',   uncommon: 'clockwork_gears', rare: 'dragonforged_shard' },
  supple:  { common: 'flexible_parts', uncommon: 'clockwork_gears', rare: 'dragonforged_shard' },
  organic: { common: 'organic_parts',  uncommon: 'runic_filaments', rare: 'void_core' },
  arcane:  { common: 'arcane_parts',   uncommon: 'runic_filaments', rare: 'void_core' },
};
const COMPONENTS: [string, string, string, number, string, string][] = [
  ['plated_parts', 'Plated Parts', 'Common part from metalwork.', 2, 'parts', '#C7D0D9'], ['flexible_parts', 'Flexible Parts', 'Common part from timber, hide and cloth.', 2, 'parts', '#D9A566'],
  ['organic_parts', 'Organic Parts', 'Common part from fish, herbs, food and draughts.', 2, 'parts', '#6FCF97'], ['arcane_parts', 'Arcane Parts', 'Common part from runes, relics, scrolls and jewellery.', 2, 'parts', '#9D8DF1'],
  ['clockwork_gears', 'Clockwork Gears', 'Uncommon component from metal and timber.', 5, 'cog', '#D4AF37'], ['runic_filaments', 'Runic Filaments', 'Uncommon component from organic and arcane goods.', 5, 'filament', '#38BDF8'],
  ['dragonforged_shard', 'Dragonforged Shard', 'Rare essence, found only in tier 5 and better metal, timber and hide goods.', 8, 'shard', '#F2683C'], ['void_core', 'Void Core', 'Rare essence, found only in tier 5 and better organic and arcane goods.', 8, 'core', '#B48EF7'],
];
for (const [id, name, desc, tier, ic, tint] of COMPONENTS) item({ id, name, category: 'component', tab: 'materials', tier, value: 1, icon: ic, tint, desc: desc + ' Aetheric components are spent at the Aethertech Workbench.' });
item({ id: 'aetheric_junk', name: 'Aetheric Junk', category: 'component', tab: 'materials', tier: 1, value: 1, icon: 'junk', tint: '#8B8F98', desc: 'What is left when a disassembly yields nothing useful. The Condenser presses 8 of it into a common part.' });

/** Junk chance falls with item tier; uncommon and rare shares rise with it. */
export const SALVAGE_ODDS = {
  junk: [0, 0.60, 0.54, 0.48, 0.42, 0.34, 0.26, 0.18, 0.10],
  uncommon: [0, 0.10, 0.14, 0.18, 0.22, 0.26, 0.30, 0.34, 0.38],
  rare: [0, 0, 0, 0, 0, 0.02, 0.04, 0.07, 0.10],
};
/** How an item breaks down: family, how many are fed in per action, and rolls made. */
function salvageOf(it: ItemDefinition): { profile: SalvageProfile; qty: number; rolls: number } | null {
  const e = it.equip, c = it.category;
  if (it.id.startsWith('fortunate_') && it.id !== 'fortunate_component') return { profile: 'fortunate', qty: 1, rolls: 4 + it.tier };
  if (c === 'weapon') return { profile: e?.weapon?.style === 'magic' ? 'arcane' : e?.weapon?.style === 'ranged' ? 'supple' : 'metal', qty: 1, rolls: e?.weapon?.twoHanded ? 8 : 6 };
  if (c === 'armor') return { profile: e?.armorStyle === 'magic' ? 'arcane' : e?.armorStyle === 'ranged' ? 'supple' : 'metal', qty: 1, rolls: e?.slot === 'body' ? 8 : 6 };
  if (c === 'tool') return { profile: it.tool?.slot === 'rod' ? 'supple' : it.tool?.slot === 'pouch' ? 'arcane' : 'metal', qty: 1, rolls: 6 };
  if (c === 'jewelry') return { profile: 'arcane', qty: 1, rolls: 6 };
  if (c === 'bar') return { profile: 'metal', qty: 2, rolls: 4 };
  if (c === 'ore' || c === 'ammo') return { profile: 'metal', qty: 5, rolls: 5 };
  if (c === 'log' || c === 'hide' || c === 'cloth') return { profile: 'supple', qty: 5, rolls: 5 };
  if (c === 'fish' || c === 'herb' || c === 'reagent' || c === 'bait' || c === 'pantry') return { profile: 'organic', qty: 5, rolls: 5 };
  if (c === 'food' || c === 'potion') return { profile: 'organic', qty: 1, rolls: it.food?.buff ? 4 : it.value >= 60 ? 2 : 1 };
  if (c === 'rune' || c === 'charm' || c === 'soil') return { profile: 'arcane', qty: 5, rolls: 5 };
  if (c === 'scroll') return { profile: 'arcane', qty: 5, rolls: 5 };
  if (c === 'gem') return { profile: 'arcane', qty: 1, rolls: 3 };
  if (c === 'pouch') return { profile: 'arcane', qty: 1, rolls: 4 };
  if (c === 'relic') return { profile: 'arcane', qty: 1, rolls: it.value >= 150 ? 10 : it.value >= 15 ? 4 : 1 };
  return null; // misc, trophies, components and devices cannot be disassembled
}

// Workbench devices.
export const CHARGE_CAP = 50000;
crafted({ id: 'charge_cell', name: 'Charge Cell', category: 'device', tab: 'supplies', tier: 5, icon: 'cell', tint: '#38BDF8', charge: 2000,
  desc: 'Adds 2,000 Aetheric Charge. Cells in the vault are loaded automatically when the pack runs dry.' },
  { skill: 'aethertech', group: 'Workbench', level: 1, xp: 4, ticks: 3, inputs: [one('astral_rune', 25), one('coal', 5)], desc: 'Upkeep for augmented gear' });
crafted({ id: 'aetheric_augmentor', name: 'Aetheric Augmentor', category: 'device', tab: 'supplies', tier: 6, icon: 'augmentor', tint: '#D4AF37',
  desc: 'Augments one type of tier 5+ weapon, cuirass, leg armour or tool so it gains Item XP and can hold two gizmo perks.' },
  { skill: 'aethertech', group: 'Workbench', level: 1, xp: 60, ticks: 10, inputs: [one('plated_parts', 60), one('flexible_parts', 60), one('clockwork_gears', 30), one('runic_filaments', 20), one('dragonforged_shard', 5)] });
crafted({ id: 'aetheric_siphon', name: 'Aetheric Siphon', category: 'device', tab: 'supplies', tier: 6, icon: 'siphon', tint: '#7FE3C4',
  desc: 'Draws the experience out of an Item Level 12 augmented item as Aethertech XP. The item and its perks are kept.' },
  { skill: 'aethertech', group: 'Workbench', level: 10, xp: 25, ticks: 6, inputs: [one('plated_parts', 20), one('arcane_parts', 20), one('clockwork_gears', 8), one('runic_filaments', 4)] });

/** Cumulative Item XP for item levels 1–12. An item earns 1 Item XP per tick in use: about 3 hours to level 12. */
export const ITEM_LEVEL_XP = Array.from({ length: 12 }, (_, i) => Math.round(18000 * Math.pow(i / 11, 1.5)));
/** Aethertech XP from siphoning a level-12 item, and charge drained per tick, by item tier. */
export const SIPHON_XP: Record<number, number> = { 5: 12000, 6: 17000, 7: 24000, 8: 34000 };
export const CHARGE_DRAIN: Record<number, number> = { 5: 1, 6: 1.5, 7: 2, 8: 3 };

export const PERKS: Record<PerkId, PerkDefinition> = {};
const perk = (p: PerkDefinition) => { PERKS[p.id] = p; };
const pctRanks = (n: number, step: number, text: (v: number) => string) => Array.from({ length: n }, (_, i) => text((i + 1) * step));
perk({ id: 'honed', name: 'Honed', kind: 'skilling', fits: 'tool', level: 1, icon: 'axe', cost: [one('flexible_parts', 60), one('clockwork_gears', 25)],
  ranks: pctRanks(5, 1.5, v => `+${v}% speed with this tool`) });
perk({ id: 'precise', name: 'Precise', kind: 'combat', fits: 'weapon', level: 10, icon: 'target', cost: [one('plated_parts', 80), one('clockwork_gears', 30), one('dragonforged_shard', 8)],
  ranks: ['+1 to d20 attack rolls', '+2 to d20 attack rolls'], mods: { toHit: 1 } });
perk({ id: 'furnace', name: 'Furnace', kind: 'skilling', fits: 'tool', level: 20, icon: 'flame', cost: [one('organic_parts', 60), one('plated_parts', 40), one('runic_filaments', 20)],
  ranks: pctRanks(5, 1.5, v => `${v}% chance to burn up what you gather for double XP`) });
perk({ id: 'crystalline_ward', name: 'Crystalline Ward', kind: 'combat', fits: 'armor', level: 30, icon: 'shield', cost: [one('arcane_parts', 80), one('runic_filaments', 30), one('void_core', 8)],
  ranks: pctRanks(5, 10, v => `${v}% chance to halve a boss special`) });
perk({ id: 'prosper', name: 'Prosper', kind: 'skilling', fits: 'tool', level: 40, icon: 'casket', cost: [one('arcane_parts', 60), one('clockwork_gears', 30), one('void_core', 6)],
  ranks: pctRanks(5, 1, v => `1 in ${Math.round(1250 / v)} chance per action to find a Sunken Casket or Runic Nest`) });
perk({ id: 'ruthless', name: 'Ruthless', kind: 'combat', fits: 'weapon', level: 55, icon: 'skull', cost: [one('plated_parts', 80), one('clockwork_gears', 40), one('dragonforged_shard', 12)],
  ranks: ['Reroll 1s on weapon damage dice', 'Reroll 1s and 2s on weapon damage dice'] });
perk({ id: 'vampiric_edge', name: 'Vampiric Edge', kind: 'combat', fits: 'weapon', level: 70, icon: 'heart', cost: [one('organic_parts', 80), one('runic_filaments', 30), one('void_core', 12)],
  ranks: pctRanks(5, 5, v => `Heal ${v}% of the damage dealt by a natural 20`) });
export const PERK_LIST = Object.values(PERKS);
export const GIZMO_XP = 90;
export const AUGMENT_XP = 30;

item({ id: 'aethertech_cape', name: 'Skillcape of Aethertech', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#F4D35E', desc: 'Awarded at Aethertech 99. Its perk is always active.' });
// Codex: realm keepsakes, Superior Elite drops, the new boss trophies and the two Completionist capes. None are sold by the Exchange.
REALMS.forEach((r, i) => {
  item({ id: r.keepsake[0], name: r.keepsake[1], category: 'trophy', tab: 'relics', tier: i + 1, value: 150 * (i + 1), icon: 'gem', tint: r.tint, desc: `Realm keepsake. A rare find on any creature of the ${r.short}.` });
  item({ id: r.superior[0], name: r.superior[1], category: 'trophy', tab: 'relics', tier: i + 1, value: 600 * (i + 1), icon: 'trophy', tint: r.tint, desc: `Superior drop. Carried only by Superior Elites of the ${r.short}, which appear on Bounty contracts.` });
});
for (const b of BOSS_ROWS) item({ id: b.trophy[0], name: b.trophy[1], category: 'trophy', tab: 'relics', tier: Math.min(8, 1 + Math.floor(b.level / 14)), value: 250 * b.level, icon: 'trophy', tint: b.tint, desc: `Boss Trophy. Proof you ended ${b.name}, ${b.title}.` });
item({ id: 'completionist_cape', name: 'Completionist Cape', category: 'trophy', tab: 'relics', tier: 8, value: 250000, icon: 'cape', tint: '#6FCF97', desc: 'Every skill at 99, every boss defeated, every relic restored and half the Collection Log. Its Blessing is permanent.' });
item({ id: 'trimmed_completionist_cape', name: 'Trimmed Completionist Cape', category: 'trophy', tab: 'relics', tier: 8, value: 990000, icon: 'cape', tint: '#D4AF37', desc: 'Every skill at virtual 120, every Bestiary entry Mastered and the whole Collection Log.' });
item({ id: 'completionist_banner', name: 'Max Guild Banner', category: 'trophy', tab: 'relics', tier: 8, value: 99000, icon: 'banner', tint: '#D4AF37', desc: 'Every skill at level 99. There is nothing left to prove.' });
MILESTONES.push(
  { id: 'aethertech_25', skill: 'aethertech', level: 25, name: 'Clean Cuts', desc: 'Junk chance when disassembling reduced by 10%.', mods: { junkReducePct: 10 } },
  { id: 'aethertech_50', skill: 'aethertech', level: 50, name: 'Overclocked Workshop', desc: 'The Auto-Alchemist and Condenser work 50% faster.', mods: { machineSpeedPct: 50 } },
  { id: 'aethertech_75', skill: 'aethertech', level: 75, name: 'Master Tinkerer', desc: 'Augmented items gain Item XP 10% faster.', mods: { itemXpPct: 10 } },
  { id: 'aethertech_99', skill: 'aethertech', level: 99, name: 'Skillcape of Aethertech', desc: 'Aetheric Charge drains 20% slower, and rare components turn up 10% more often.', mods: { chargeSavePct: 20, rareComponentPct: 10 }, cape: 'aethertech_cape' },
);
/** Handed out once, the moment the Aethertech requirements are met (or on load, if they already are). */
export const AETHER_CACHE: ItemStack[] = [one('plated_parts', 80), one('flexible_parts', 80), one('arcane_parts', 40), one('clockwork_gears', 30), one('runic_filaments', 20), one('aetheric_augmentor', 1), one('charge_cell', 5)];

// One disassembly action per breakable item, generated last so it sees every item above.
for (const it of Object.values(ITEMS)) {
  const sv = salvageOf(it);
  if (!sv) continue;
  action({ id: 'disasm_' + it.id, skill: 'aethertech', group: 'Disassembler', name: it.name, mode: 'disassemble', level: 1, xp: Math.round(sv.rolls * disassemblyXpPerRoll(it.tier) * 10) / 10, ticks: 4,
    inputs: [one(it.id, sv.qty)], salvage: { profile: sv.profile, rolls: sv.rolls }, icon: it.icon, tint: it.tint });
}

/* ============================================================================
 * Pacing pass (see pace.ts). Base XP per action for every Gathering and Artisan
 * method is set from its family's curve at the method's own requirement level;
 * tick timers are left exactly as the tier tables declare them.
 * ========================================================================== */
const toolTierAt = (slot: ToolSlot | undefined, level: number) => (slot ? Object.values(ITEMS).reduce((t, i) => (i.tool?.slot === slot && i.tool.level <= level ? Math.max(t, i.tier) : t), 0) : 0);
const pouchBatchAt = (level: number) => Object.values(ITEMS).reduce((b, i) => (i.tool?.slot === 'pouch' && i.tool.level <= level ? Math.max(b, i.tool.batch ?? 0) : b), 0);
/** XP-earning completions per hour at the requirement level with an on-level tool (stones per hour at an altar). */
export function paceActionsPerHour(a: ActionDefinition): number {
  if (a.chop) return 6000 / FORESTRY.attemptTicks * a.chop.pi;   // chop model: attempts an hour × chance at the requirement
  const sp = SPEED[a.mode];
  const each = a.ticks / (sp ? Math.min(sp.max, sp.base + sp.perTier * toolTierAt(a.toolSlot, a.level)) : 1);
  let n = 6000 / each;
  if (a.mode === 'imbue') n *= 2 + pouchBatchAt(a.level);
  if (a.burn) n *= 1 - a.burn.atReq / 2;      // rations are paced for a cook halfway out of the burn range
  return n;
}
const tenth = (x: number) => Math.max(0.1, Math.round(x * 10) / 10);
// Quarrying: every mining method gets its damage-model row (data/quarrying.ts): a swing every QUARRY.swingTicks, durability set from the own-level hit.
export const METAL_LEVELS: Record<string, number> = Object.fromEntries(METALS.map(m => [m.id, m.level]));
for (const a of Object.values(ACTIONS)) {
  const spec = MINE_SPECS[a.id];
  if (!spec) continue;
  const legacyTicks = a.ticks;
  a.ticks = QUARRY.swingTicks;
  a.mine = { hard: spec.hard, share: spec.share * QUARRY.shareScale, kind: spec.kind, dur: 1, swings: spec.swings, legacyTicks };
  a.mine.dur = durabilityOf(a, METAL_LEVELS);
}
for (const a of Object.values(ACTIONS)) {
  if (a.mine) { a.xp = tenth(mineXp(a, METAL_LEVELS)); continue; }   // priced on the damage model, not the tick-timer family
  const fam = FAMILY[familyKey(a)];
  if (!fam || a.mode === 'restore') continue;
  const bonus = a.inputs?.some(i => BOSS_PARTS.includes(i.item)) ? BOSS_RECIPE_BONUS : 1;
  a.xp = tenth(targetRate(fam[0], a.level) * fam[1] * bonus * (a.chop?.share ?? 1) / paceActionsPerHour(a));
}
// Angling: every fish action is a fishing spot on the cast → bite → land model (data/angling.ts). A cast every CAST_TICKS ticks; XP per fish priced so the spot
// sits on the gathering curve at its own level (the calculator prices it the same way).
export const SPOTS: Spot[] = buildSpots(FISH, TIMBERS.map(t => t.level), METALS.map(m => m.level));
export const SPOT: Record<string, Spot> = Object.fromEntries(SPOTS.map(s => [s.id, s]));
for (const sp of SPOTS) { const a = ACTIONS[sp.id]; a.ticks = CAST_TICKS; a.xp = sp.xp; }
// A restoration pays for the digging behind it: together they sit on the gathering curve.
for (const a of Object.values(ACTIONS)) {
  if (a.mode !== 'restore') continue;
  const dig = Object.values(ACTIONS).find(d => d.mode === 'excavate' && d.drops?.some(x => x.item === a.inputs![0].item))!;
  const relicsPerDig = dig.drops!.filter(x => x.item.startsWith('damaged_')).reduce((t, x) => t + x.chance, 0);
  a.xp = tenth(dig.xp * RELIC_RESTORE_SHARE / (1 - RELIC_RESTORE_SHARE) / relicsPerDig);
}

item({ id: 'forestry_cape', name: 'Skillcape of Forestry', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#7FB069', desc: 'Awarded at Forestry 99. Its perk is always active.' });
item({ id: 'quarrying_cape', name: 'Skillcape of Quarrying', category: 'trophy', tab: 'relics', tier: 8, value: 9900, icon: 'cape', tint: '#B9C0C7', desc: 'Awarded at Quarrying 99. Its perk is always active.' });
MILESTONES.push(
  // Angling likewise: the Tidekeeper's Guild replaces the 25/50/75 milestones; the cape stays, with new perks (bait is no longer free).
  { id: 'angling_99', skill: 'angling', level: 99, name: 'Skillcape of Angling', desc: 'Feeding Frenzies start 50% more often, and a 5% chance of an extra fish.', mods: { frenzyMult: 0.5, doubleCatchPct: 5 }, cape: 'angling_cape' },
  // Quarrying likewise: no automatic 25/50/75 milestones (the Stonewright's Hall replaces them); the cape stays.
  { id: 'quarrying_99', skill: 'quarrying', level: 99, name: 'Skillcape of Quarrying', desc: 'Vein Surges start 50% more often, and a 5% chance of an extra ore.', mods: { veinMult: 0.5, extraOrePct: 5 }, cape: 'quarrying_cape' },
  // Forestry has no automatic 25/50/75 milestones: its permanent upgrades are bought in the Forester's Lodge (data/shops.ts). The cape stays.
  { id: 'forestry_99', skill: 'forestry', level: 99, name: 'Skillcape of Forestry', desc: 'Felling Focus starts 50% more often, and a 5% chance of an extra log.', mods: { fellingMult: 0.5, extraLogPct: 5 }, cape: 'forestry_cape' },
);
// Every skill's 25 / 50 / 75 milestone also adds XP in that skill.
for (const sk of SKILL_LIST) if (!SHOPS.some(x => x.skill === sk.id)) [25, 50, 75].forEach((level, i) => {
  const line = `+${MILESTONE_XP_PCT}% ${sk.name} XP.`;
  const m = MILESTONES.find(x => x.skill === sk.id && x.level === level);
  if (m) m.desc += ' ' + line;
  else MILESTONES.push({ id: `${sk.id}_${level}`, skill: sk.id, level, name: `${['Journeyman', 'Adept', 'Master'][i]} of ${sk.name}`, desc: line, mods: {} });
});
MILESTONES.sort((a, b) => a.level - b.level);

// Ranch: seeds, unchecked young, produce, Botanical Essence, compost and the Sundrop Potion.
for (const sd of SEEDS) item({ id: sd.id, name: sd.name, category: 'misc', tab: 'materials', tier: Math.min(8, 1 + Math.floor(sd.level / 12)), value: 5 + sd.level * 2, icon: 'leaf', tint: sd.tint, desc: `Plant it in a Farming plot (Farming ${sd.level}). Ripens in ${sd.minutes >= 60 ? sd.minutes / 60 + ' hours' : sd.minutes + ' minutes'}.` });
for (const sp of SPECIES) {
  item({ id: unchecked(sp.id), name: sp.baby, category: 'misc', tab: 'materials', tier: 2 + sp.size * 3, value: 100, icon: sp.icon, tint: sp.tint, noSell: true, desc: `An unchecked creature. House it in a ${['Small', 'Medium', 'Large'][sp.size]} Pen on the Ranch.` });
  item({ id: sp.produce[0], name: sp.produce[1], category: 'reagent', tab: 'materials', tier: 2 + sp.size * 3, value: 40 * (1 + sp.size * 2) * (sp.hours / 2), icon: 'reagent', tint: sp.tint, desc: `Ranch produce from a grown ${sp.name}.` });
}
item({ id: 'botanical_essence', name: 'Botanical Essence', category: 'reagent', tab: 'materials', tier: 6, value: 300, icon: 'reagent', tint: '#6FCF97', desc: 'Pressed from ripe crops. Asked for by the Terraces, and mixed into Greenfinger Tonic.' });
item({ id: RANCH_SHOP.find(x => x.item)!.item!, name: 'Sundrop Potion', category: 'misc', tab: 'supplies', tier: 5, value: 1, icon: 'potion', tint: '#F5B942', noSell: true, desc: 'Ripens every planted plot at once. Bought with Ranch Beans.' });
crafted({ id: 'ash_compost', name: 'Standard Compost', category: 'misc', tab: 'supplies', tier: 1, icon: 'soil', tint: '#9AA3AD', desc: 'Spread on a planted plot: +25% harvest and no blight.' },
  { skill: 'pyromancy', group: 'Compost', level: 5, xp: 1.5, ticks: 4, inputs: [one('fine_ash', 10)] });
crafted({ id: 'supercompost', name: 'Ash Supercompost', category: 'misc', tab: 'supplies', tier: 3, icon: 'soil', tint: '#6FCF97', desc: 'Spread on a planted plot: +50% harvest, +5% Farming XP from it and no blight.' },
  { skill: 'pyromancy', group: 'Compost', level: 30, xp: 3.5, ticks: 4, inputs: [one('ash_compost', 2), one('minnow', 5)] });
crafted({ id: 'ultracompost', name: 'Aetheric Ultracompost', category: 'misc', tab: 'supplies', tier: 6, icon: 'soil', tint: '#38BDF8', desc: 'Spread on a planted plot: +75% harvest, +10% Farming XP from it and no blight.' },
  { skill: 'pyromancy', group: 'Compost', level: 60, xp: 6.5, ticks: 4, inputs: [one('supercompost', 2), one('botanical_essence', 1), one('arcane_parts', 3)] });
for (const id of ['runic_nest', 'sunken_casket']) ITEMS[id].open!.push(drop('amberroot_seed', 0.15, 1, 2), drop('gloomcap_spore', 0.1), drop('tidekelp_frond', 0.08), drop('wyrmgrass_seed', 0.06), drop('starlight_lotus_seed', 0.03), drop('abyssal_nightshade_spore', 0.02));

// Treasure Trails: sealed clues, Reward Caskets, Fortunate items and their component, sigils, the skip ticket and the mega-rares. None can be sold.
TRAIL_TIERS.forEach((t, i) => {
  item({ id: clueId(t.id), name: `Sealed Clue (${t.name})`, category: 'misc', tab: 'supplies', tier: Math.min(8, 1 + i * 2), value: 1, icon: 'scroll', tint: t.tint, noSell: true, desc: `A ${t.name} Treasure Trail of ${t.steps[0]}–${t.steps[1]} steps. Open it from the Trails tab of the Codex.` });
  item({ id: casketId(t.id), name: `Reward Casket (${t.name})`, category: 'misc', tab: 'supplies', tier: Math.min(8, 1 + i * 2), value: 1, icon: 'casket', tint: t.tint, noSell: true, desc: `The prize of a finished ${t.name} trail. Open it from the Trails tab.` });
});
item({ id: 'fortunate_component', name: 'Fortunate Component', category: 'component', tab: 'materials', tier: 6, value: 1, icon: 'core', tint: '#D4AF37', desc: 'Broken out of Fortunate items with Aethertech. Made into the Sigils of Fortune and Grace.' });
for (const f of FORTUNATE) item({ id: f.id, name: f.name, category: 'trophy', tab: 'relics', tier: 2 + f.tier, value: 10 + 5 * f.tier, icon: 'trophy', tint: '#D4AF37', noSell: true, desc: `Fortunate item from ${TRAIL_TIERS[f.tier].name} Reward Caskets. Keep it for the Collection Log, or disassemble it for Fortunate Components.` });
for (const f of FORTUNATE) action({ id: 'disasm_' + f.id, skill: 'aethertech', group: 'Disassembler', name: f.name, mode: 'disassemble', level: 1, xp: Math.round((4 + f.tier) * disassemblyXpPerRoll(2 + f.tier) * 10) / 10, ticks: 4,
  inputs: [one(f.id)], salvage: { profile: 'fortunate', rolls: 4 + f.tier }, icon: 'trophy', tint: '#D4AF37' });
for (const m of MEGA) item({ id: m.id, name: m.name, category: 'trophy', tab: 'relics', tier: 8, value: 1, icon: m.id.endsWith('_dye') ? 'potion' : 'relic', tint: '#F4D35E', noSell: true, desc: m.desc });
for (const g of SIGILS) crafted({ id: g.id, name: g.name, category: 'device', tab: 'relics', tier: 8, icon: 'rune', tint: '#D4AF37', noSell: true, value: 1, desc: g.desc },
  { skill: 'aethertech', group: 'Workbench', level: 50, xp: 60, ticks: 10, inputs: [one('fortunate_component', g.parts), one('void_core', 5)] });
crafted({ id: 'puzzle_skip_ticket', name: 'Puzzle Skip Ticket', category: 'misc', tab: 'supplies', tier: 5, icon: 'scroll', tint: '#38BDF8', noSell: true, value: 1, desc: 'Solves a Rune Sequence Lock on a Treasure Trail.' },
  { skill: 'runecrafting', group: 'Ward Scrolls', level: 60, xp: 13, ticks: 5, inputs: [one('parchment'), one('astral_rune', 30), one('veil_rune', 10)] });   // on the Ward Scroll pace for level 60
ITEMS.runic_nest.open!.push(drop(clueId('easy'), CLUE_DROP.nest));
ITEMS.sunken_casket.open!.push(drop(clueId('medium'), CLUE_DROP.casket));
// Gathering and excavation drop the clue whose level band they sit in (Relic Lore gives Hard clues from level 40).
for (const a of Object.values(ACTIONS)) if (a.mode === 'gather' || a.mode === 'excavate') {
  const t = a.mode === 'excavate' && a.level >= 40 ? TRAIL_TIERS[2] : TRAIL_TIERS.slice(0, 4).find(x => a.level >= x.band[0] && a.level < x.band[1]) ?? TRAIL_TIERS[3];
  (a.drops ??= []).push(drop(clueId(t.id), CLUE_DROP.gather));
}

// Astral Skyport: Ancient Trade Goods (never sold by the Exchange), the Celestial Horizon trophy, and the Superior fleet sets.
for (const g of GOODS) item({ id: g.id, name: g.name, category: 'reagent', tab: 'materials', tier: 3 + g.sector, value: 150 * (g.sector + 1), icon: 'reagent', tint: '#BFE3FF', desc: `Ancient Trade Good from Astral Sector ${g.sector + 1}. Spent in the Skyport Workshop.` });
item({ id: SKY_TROPHY, name: 'Celestial Astrolabe', category: 'trophy', tab: 'relics', tier: 8, value: 1, icon: 'target', tint: '#F5B942', noSell: true, desc: 'A rare trophy from the Celestial Horizon.' });
for (const set of SUPERIOR_SETS) for (const slot of SET_SLOTS) {
  const base = ITEMS[set.base[slot]], e = base.equip!;
  item({ ...base, id: `superior_${set.id}_${slot}`, name: `${set.name} ${base.name.split(' ').slice(1).join(' ')}`, tier: 8, value: base.value * 2, tint: '#BFE3FF', buyable: false, noSell: true, desc: `Superior fleet gear, remade in the Skyport Workshop from a ${base.name}. Can be augmented and dyed.`,
    equip: { ...e, reqs: { ...e.reqs, [set.skill]: set.req }, ac: e.ac !== undefined ? e.ac + set.plus : e.ac, weapon: e.weapon ? { ...e.weapon, bonus: e.weapon.bonus + set.plus } : e.weapon } });
}

// Made to be used, not traded: the Exchange does not buy runes, Ward Scrolls or Charge Cells.
for (const it of Object.values(ITEMS)) if ((it.category === 'rune' && it.id !== 'blank_runestone') || it.ward || it.id === 'charge_cell') it.noSell = true;

// ============================================================ Apothecary: the 20-recipe matrix
// Registered here because the secondaries from the Ranch, the Skyport and the skills are; XP is set on the Mix curve by hand.
export interface PotionDef { id: string; name: string; level: number; herb: string; with: ItemStack[]; tier: number; tint: string; minutes?: number; mods?: StatMods; desc: string;
  healPct?: number; restore?: { hpPct?: number; chargePct?: number }; tonic?: boolean; skillXpOnly?: boolean; source: string }
export const POTIONS: PotionDef[] = [
  { id: 'minor_vigor', name: 'Minor Vigor Draught', level: 1, herb: 'bitterleaf', with: [one('beetle_shell')], tier: 1, tint: '#EB8A90', healPct: 25, desc: 'Restores 25% of maximum HP', source: 'Wilds creatures, or the Exchange' },
  { id: 'warriors_edge', name: "Warrior's Edge Potion", level: 5, herb: 'bitterleaf', with: [one('copper_sliver')], tier: 1, tint: '#F2994A', minutes: 10, mods: { toHitMelee: 1, damagePctMelee: 8 }, desc: '+1 to melee attack rolls and +8% to melee damage dice', source: 'Quarrying copper' },
  { id: 'ironbark_ward', name: 'Ironbark Ward Potion', level: 12, herb: 'silvermint', with: [one('boar_tusk')], tier: 2, tint: '#5B8DEF', minutes: 10, mods: { ac: 1, saveFortitude: 1 }, desc: '+1 AC and +1 to Fortitude saves', source: 'Boars and wolves of the Wilds' },
  { id: 'artisans_haste', name: "Artisan's Haste Tonic", level: 16, herb: 'silvermint', with: [one('pine_resin')], tier: 2, tint: '#D9A441', minutes: 12, mods: { skillSpeedPct: 6 }, desc: '+6% action speed in gathering and artisan skills', tonic: true, source: 'Forestry: felling any tree' },
  { id: 'deadeye_precision', name: 'Deadeye Precision Potion', level: 22, herb: 'amberroot', with: [one('hawk_feather')], tier: 3, tint: '#6FCF97', minutes: 10, mods: { toHitRanged: 1, damagePctRanged: 8 }, desc: '+1 to ranged attack rolls and +8% to ranged damage dice', source: 'Poachers, rangers, harpies and thunderbirds' },
  { id: 'prospectors_focus', name: "Prospector's Focus Brew", level: 27, herb: 'amberroot', with: [one('quartz_dust')], tier: 3, tint: '#B08968', minutes: 12, mods: { doubleGatherPct: 8 }, desc: '+8% chance of a double haul when quarrying and felling', tonic: true, source: 'Quarrying any seam' },
  { id: 'arcane_conduit', name: 'Arcane Conduit Draught', level: 33, herb: 'gloomcap', with: [one('cave_moss')], tier: 3, tint: '#38BDF8', minutes: 10, mods: { toHitMagic: 1, spellDc: 1, damagePctMagic: 8 }, desc: '+1 to spell attack rolls and save DC, and +8% to magic damage dice', source: 'Ironcrag cave creatures' },
  { id: 'spirit_channeling', name: 'Spirit Channeling Tonic', level: 38, herb: 'gloomcap', with: [one('ground_bone')], tier: 4, tint: '#B48EF7', minutes: 10, mods: { chargeSavePct: 10 }, restore: { chargePct: 35 }, desc: 'Restores 35% of the Aetheric Charge pack and slows its drain by 10%', source: 'The undead, and Ironcrag creatures' },
  { id: 'grand_combat_bastion', name: 'Grand Combat Bastion', level: 44, herb: 'sunpetal', with: [one('ember_ash')], tier: 4, tint: '#E5484D', minutes: 12, mods: { toHit: 2, ac: 2, damagePct: 12 }, desc: '+2 to attack rolls, +2 AC and +12% to damage dice in every style', source: 'Wisps and fen creatures' },
  { id: 'antivenom_ward', name: 'Antivenom & Ward Elixir', level: 49, herb: 'sunpetal', with: [one('venom_sac')], tier: 5, tint: '#7FB069', minutes: 12, mods: { resistPoison: 0.75, saveWill: 1 }, desc: 'Poison damage down 75% and +1 to Will saves', source: 'Venomous creatures of the Fen and the Vale' },
  { id: 'leviathans_bounty', name: "Leviathan's Bounty Brew", level: 54, herb: 'tidekelp', with: [one('deep_sea_fish_oil')], tier: 5, tint: '#5FA8D3', minutes: 15, mods: { anglingSpeedPct: 12, rareCatchPct: 10 }, desc: '+12% Angling catch speed and +10% Sunken Casket luck', tonic: true, source: 'Angling: fish of level 40 and up' },
  { id: 'dragonfire_shield', name: 'Dragonfire & Rift Shield', level: 60, herb: 'tidekelp', with: [one('wyvern_scale')], tier: 6, tint: '#F2683C', minutes: 15, mods: { specialResist: 0.35, saveReflex: 2 }, desc: 'Boss elemental and breath damage down 35%, and +2 to Reflex saves', source: 'Drakes and wyverns of the Ashen Wastes and the Coast' },
  { id: 'executioners_fury', name: "Executioner's Fury Potion", level: 65, herb: 'bloodthorn', with: [one('crimson_golem_core')], tier: 6, tint: '#C2363C', minutes: 12, mods: { critRange: 1 }, desc: 'Critical hits on a natural 19–20', source: 'Golems, gargoyles and other constructs' },
  { id: 'bounty_hunters_draught', name: "Bounty Hunter's Draught", level: 71, herb: 'bloodthorn', with: [one('soul_charm_dust')], tier: 6, tint: '#B48EAD', minutes: 15, mods: { bountyXpPct: 12, clueDropPct: 10 }, desc: '+12% Bounty Hunting XP on standard contracts and +10% Sealed Clue and Unchecked creature drops', source: 'Finished Bounty contracts; binding familiar pouches' },
  { id: 'supreme_warlord', name: 'Supreme Warlord Flask', level: 76, herb: 'wyrmgrass', with: [one('grand_combat_bastion'), one('drake_scale')], tier: 7, tint: '#F5B942', minutes: 15, mods: { toHit: 3, ac: 3, damagePct: 18 }, desc: '+3 to attack rolls, +3 AC and +18% to damage dice in every style', source: 'A dose of Grand Combat Bastion, and Ranch drakes' },
  { id: 'grandmaster_crafter', name: 'Grandmaster Crafter Flask', level: 82, herb: 'wyrmgrass', with: [one('starlight_sawdust')], tier: 7, tint: '#BFE3FF', minutes: 20, mods: { artisanXpPct: 12, doubleCraftPct: 10 }, desc: '+12% XP and +10% double-craft chance in the artisan skills', tonic: true, source: 'Forestry: trees of level 54 and up' },
  { id: 'astral_surge', name: 'Astral Surge Flask', level: 87, herb: 'starlight_lotus', with: [one('void_crystal')], tier: 8, tint: '#A855F7', minutes: 15, mods: { toHit: 3, ac: 3, damagePct: 18, chargeSavePct: 10, saveBonus: 2 }, restore: { chargePct: 35 }, desc: 'Supreme Warlord and Spirit Channeling in one, with +2 to every save', source: 'Astral Skyport voyages; creatures of the Astral Plane' },
  { id: 'aether_surge', name: 'Aether-Surge Rejuvenation', level: 93, herb: 'starlight_lotus', with: [one('phoenix_plume')], tier: 8, tint: '#F472B6', minutes: 15, mods: { surgeRatePct: 15 }, restore: { hpPct: 50, chargePct: 50 }, desc: 'Restores 50% of maximum HP and 50% of the Aetheric Charge pack; Focus Surges come 15% sooner', source: 'Ranch phoenixes' },
  { id: 'elder_sovereign', name: 'Elder Sovereign Flask', level: 96, herb: 'abyssal_nightshade', with: [one('ancient_bones')], tier: 8, tint: '#D4AF37', minutes: 15, mods: { toHit: 4, ac: 3, critRange: 1, damagePct: 22 }, desc: '+4 to attack rolls, +3 AC, critical hits on 19–20 and +22% to damage dice', source: 'Astral Skyport, Sector 6' },
  { id: 'apex_runestone', name: 'Apex Runestone Elixir', level: 99, herb: 'abyssal_nightshade', with: [one('astral_surge'), one('prismatic_essence')], tier: 8, tint: '#F0ABFC', minutes: 20, mods: { toHit: 4, ac: 3, critRange: 1, damagePct: 22, saveBonus: 2, chargeSavePct: 10, xpPct: 5 }, desc: 'Elder Sovereign and Astral Surge in one, with +5% XP in every gathering and artisan skill', skillXpOnly: true, source: 'A dose of Astral Surge, and any boss' },
];
for (const p of POTIONS) {
  const v = vesselOf(p.herb), ticks = (p.minutes ?? 0) * 100, time = p.minutes ? ` for ${p.minutes} minutes` : '';
  if (ticks) buff({ id: p.id, name: p.name, kind: 'potion', mods: p.mods ?? {}, icon: 'flask', tint: p.tint, desc: p.desc, tonic: p.tonic, skillXpOnly: p.skillXpOnly });
  crafted({ id: p.id, name: p.name, category: 'potion', tab: 'supplies', tier: p.tier, icon: 'flask', tint: p.tint, doses: v.doses,
    ...(p.healPct ? { food: { heal: 0, healPct: p.healPct } } : { potion: { buff: p.id, ticks, restore: p.restore } }),
    desc: `${p.desc}${time}.${p.skillXpOnly ? ' The XP is for gathering and artisan skills, not combat.' : ''} One mix in a ${v.short} makes ${v.doses} doses.` },
    { skill: 'apothecary', group: 'Mix', level: p.level, xp: 1, ticks: 3, qty: v.doses, inputs: mix([one(p.herb), ...p.with]) });
  const a = ACTIONS['make_' + p.id]; a.xp = tenth(targetRate('artisan', a.level) * FAMILY['apothecary:Mix'][1] / paceActionsPerHour(a));
}
// Glassblowing (Artificing): the three water vessels. XP sits under the Artificing curve, so it is never the fastest way to train.
const blow = (id: string, level: number, inputs: ItemStack[], qty: number, desc: string) => {
  action({ id: 'blow_' + id, skill: 'artificing', group: 'Glassblowing', name: ITEMS[id].name, mode: 'craft', level, xp: 1, ticks: 3, inputs, outputs: [one(id, qty)], icon: 'flask', tint: ITEMS[id].tint, desc });
  const a = ACTIONS['blow_' + id]; a.xp = tenth(targetRate('artisan', level) * 0.7 / paceActionsPerHour(a));
};
blow('vial_of_water', 1, [one('fine_ash', 2)], 3, 'Fine Ash, melted to glass and filled: 3 vials');
blow('crystal_vial_of_water', 45, [one('vial_of_water', 4), one('topaz')], 4, 'Four glass vials faced with ground Topaz: 4 runic crystal vials');
blow('aether_flask_of_water', 75, [one('runic_ore'), one('aether_silk')], 4, 'Runic Ore glass sealed with Aether-Silk: 4 flasks');
// Angling finds and Tackle Rigging (data/angling.ts). Tide Pearls come with Angling XP and are never bought or sold; rigs are crafted with Artificing, fit one rig slot
// and are reusable: crafting a tier consumes the rig below it. A rig's effect is capped by the rod or harpoon in use (RIG_TOOL_LEVEL).
item({ id: 'tide_pearl', name: 'Tide Pearl', category: 'gem', tab: 'materials', tier: 6, value: 5 * 60, icon: 'pearl', tint: '#7FD6E6', noSell: true,
  desc: 'A rare pearl that comes with Angling XP at coastal spots and deeper. Artificers set it into Tackle Rigs. It can never be bought or sold.' });
buff({ id: 'fair_winds', name: 'Fair Winds', kind: 'potion', mods: { anglingBitePct: BOTTLE.bitePct }, icon: 'flask', tint: '#BFE3FF', desc: `+${BOTTLE.bitePct}% bite chance while Angling` });
item({ id: 'message_bottle', name: 'Message in a Bottle', category: 'misc', tab: 'supplies', tier: 3, value: 1, icon: 'flask', tint: '#BFE3FF', noSell: true, potion: { buff: 'fair_winds', ticks: BOTTLE.ticks },
  desc: `A sealed bottle washed up in the nets. Open it for ${BOTTLE.ticks / 100} minutes of +${BOTTLE.bitePct}% bite chance while Angling.` });
const RIG_ART: Record<string, [string, string]> = { steady: ['Landing reliability', '#7FB069'], trolling: ['Bite behaviour', '#5FA8D3'], baitkeeper: ['Bait efficiency', '#B08968'], glimmer: ['Rare catches', '#F5B942'] };
const rigLines = (id: string, tier: number) => { const r = RIGS[id as keyof typeof RIGS].tiers[tier].mods, x = RIGS[id as keyof typeof RIGS].tiers[tier];
  return id === 'steady' ? `a lost fish gets a second landing roll ${r.steadyPct}% of the time`
    : id === 'trolling' ? `${r.bitePct}% more bites, and ${r.trollPct} points of bycatch go to the spot's own fish`
    : id === 'baitkeeper' ? `bait works ${r.baitPotencyPct}% harder and is used ${x.baitUsePct}% less often`
    : `rare finds (not Tide Pearls) are ${Math.round((x.findMult - 1) * 100)}% more likely`; };
for (const id of RIG_IDS) for (let tier = 0; tier < 3; tier++) {
  const rc = RIG_RECIPE[tier], inputs = [one('tide_pearl', RIG_COST[tier]), ...(tier ? [one(rigItemId(id, tier - 1))] : []), ...rc.mats.map(([m, q]) => one(m, q))];
  crafted({ id: rigItemId(id, tier), name: `${RIGS[id].name} ${ROMAN[tier]}`, category: 'tool', tab: 'gear', tier: 4 + tier * 2, icon: 'rod', tint: RIG_ART[id][1], noSell: true,
    tool: { slot: 'rig', skill: 'angling', level: 1, rig: { id, tier } },
    desc: `${RIG_ART[id][0]}: ${rigLines(id, tier)}. Fits the rig slot and works on any rod or harpoon of level ${[30, 54, 72][tier]} or better (an older tool uses the best tier it allows). Never bought or sold; crafting the next tier consumes this one.` },
    { skill: 'artificing', group: 'Rigging', level: rc.level, xp: 1, ticks: 4, inputs });
  const a = ACTIONS['make_' + rigItemId(id, tier)]; a.xp = tenth(targetRate('artisan', a.level) * 0.7 / paceActionsPerHour(a));   // after the pacing pass: on the artisan curve, under it like Glassblowing
}
action({ id: 'grind_tide_pearl', skill: 'artificing', group: 'Rigging', name: 'Grind a Tide Pearl', mode: 'craft', level: PEARL_CONVERT.level, xp: 1, ticks: 4, inputs: [one('tide_pearl')], outputs: [one('pearl_fragment', PEARL_CONVERT.fragments)],
  icon: 'pearl', tint: '#F4EDE4', desc: `One Tide Pearl ground into ${PEARL_CONVERT.fragments} Pearl Fragments (one way)` });
{ const a = ACTIONS.grind_tide_pearl; a.xp = tenth(targetRate('artisan', a.level) * 0.7 / paceActionsPerHour(a)); }
// Where the skilling secondaries come from: by-products of ordinary work, banked as you work.
ACTIONS.mine_copper_ore.drops = [...(ACTIONS.mine_copper_ore.drops ?? []), drop('copper_sliver', 0.3)];
for (const a of Object.values(ACTIONS)) {
  const add = (id: string, chance: number) => { a.drops = [...(a.drops ?? []), drop(id, chance)]; };
  if (a.skill === 'forestry' && a.mode === 'gather') { add('pine_resin', 0.06 * (a.chop?.vine ? FORESTRY.vine.resinMult : 1)); if (a.level >= 54) add('starlight_sawdust', 0.04); }
  if (a.skill === 'quarrying' && a.mode === 'gather') add('quartz_dust', 0.06);
  if (a.skill === 'angling' && a.mode === 'gather' && a.level >= 40) add('deep_sea_fish_oil', 0.06);
  if (a.skill === 'soulbinding' && a.group === 'Pouches') add('soul_charm_dust', 0.08);
}
// Wire the workflow: a Mix can infuse what it lacks (and brew a potion it needs a dose of), and an infusion can wash what it lacks.
for (const a of Object.values(ACTIONS)) {
  if (a.skill !== 'apothecary' || a.group === 'Wash') continue;
  for (const i of a.inputs ?? []) { const pre = Object.values(ACTIONS).filter(p => p.skill === 'apothecary' && p !== a && p.outputs?.[0].item === i.item).sort((x, y) => y.outputs![0].qty - x.outputs![0].qty).map(p => p.id); if (pre.length) (a.chain ??= {})[i.item] = pre; }
}

export const ITEM_LIST = Object.values(ITEMS);
export const ACTION_LIST = Object.values(ACTIONS);
export const actionsFor = (skill: string) => ACTION_LIST.filter(a => a.skill === skill).sort((a, b) => a.level - b.level);
