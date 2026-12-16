/* ============================================================================
 * What the developer editor can edit: one entry per registry, each a list of
 * field descriptions. The form, the list, add / duplicate / disable / delete
 * and the reference checks all work from these descriptions, so a new
 * registry is a new entry here, not new editor code.
 * ========================================================================== */
import type { ContentPack } from '../content/schema';
import { MOD_KEYS, TOOL_STAT_KEYS } from '../content/schema';

export type Row = Record<string, unknown> & { id: string };
export type FieldType = 'text' | 'textarea' | 'num' | 'bool' | 'select' | 'item' | 'skill' | 'qty' | 'drops' | 'mdrops' | 'stats' | 'mods' | 'json' | 'skills';
export interface Field {
  key: string; label: string; type: FieldType;
  /** Options for 'select' (fixed list or computed from the draft). */
  options?: string[] | ((p: ContentPack) => string[]);
  optional?: boolean;
  help?: string;
  min?: number; max?: number; step?: number;
}
export interface Tab {
  id: string; label: string;
  /** The content file it lives in (for export). */
  file: keyof ContentPack;
  rows: (p: ContentPack) => Row[];
  fields: Field[];
  blank: (p: ContentPack) => Row;
  /** Short line under the name in the list. */
  sub: (r: Row, p: ContentPack) => string;
}

const skills = (p: ContentPack) => p.skills.skills.map(s => s.id);
const toolTypes = (p: ContentPack) => [...new Set(p.tools.tools.map(t => t.type))];
const PROVISIONAL: Field = { key: 'provisional', label: 'Provisional numbers', type: 'bool', optional: true, help: 'Marks a row whose numbers await balance approval; the game shows a "Provisional" tag.' };
const DISABLED: Field = { key: 'disabled', label: 'Disabled', type: 'bool', optional: true, help: 'Keeps the id (old saves stay valid) but hides it and stops it being obtained. Safer than deleting.' };

export const TABS: Tab[] = [
  { id: 'items', label: 'Items', file: 'items', rows: p => p.items.items as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text', help: 'Stable save key. Never rename one that has shipped: disable it and add a new one.' },
      { key: 'name', label: 'Name', type: 'text' }, { key: 'desc', label: 'Description', type: 'textarea', optional: true },
      { key: 'category', label: 'Category', type: 'text', help: 'Vault grouping: log, ore, bar, tool, food…' },
      { key: 'icon', label: 'Icon', type: 'text', help: 'Built-in glyph id (src/ui/icons.ts); also picks the art family.' }, { key: 'tint', label: 'Tint', type: 'text', optional: true },
      { key: 'tier', label: 'Visual tier (1–8)', type: 'num', min: 1, max: 8, step: 1 }, { key: 'value', label: 'Value (GC)', type: 'num', min: 0 },
      { key: 'stackable', label: 'Stackable', type: 'bool' }, { key: 'buyable', label: 'Exchange may stock it', type: 'bool' }, { key: 'sellable', label: 'Players may sell it', type: 'bool' },
      { key: 'rarity', label: 'Rarity frame', type: 'select', options: ['', 'common', 'uncommon', 'rare', 'pinnacle', 'mythic', 'trophy'], optional: true },
      DISABLED, PROVISIONAL],
    blank: () => ({ id: 'new_item', name: 'New Item', category: 'misc', icon: 'gem', tier: 1, value: 1, stackable: true, buyable: false, sellable: true }),
    sub: r => `${r.category} · tier ${r.tier} · ${r.value} GC${r.disabled ? ' · disabled' : ''}` },
  { id: 'tools', label: 'Equipment', file: 'tools', rows: p => p.tools.tools as unknown as Row[],
    fields: [
      { key: 'id', label: 'Item id', type: 'item', help: 'The item this tool is (make the item on the Items tab first).' },
      { key: 'skill', label: 'Skill', type: 'skill' }, { key: 'type', label: 'Tool type / toolbelt slot', type: 'text', help: 'hatchet, pickaxe, mattock, fishingNet, fishingRod, flyRod, crabCage, harpoon…' },
      { key: 'tier', label: 'Ladder tier (1–10)', type: 'num', min: 1, max: 10, step: 1, optional: true }, { key: 'requiredLevel', label: 'Level to use', type: 'num', min: 1, max: 120, step: 1 },
      { key: 'stats', label: 'Tool stats', type: 'stats', help: 'Leave a stat empty if this tool\'s skill does not use it.' },
      { key: 'enhancement', label: 'Enhancement', type: 'select', options: p => ['', ...p.enhancements.enhancements.map(e => e.id)], optional: true },
      { key: 'starter', label: 'In the starter kit', type: 'bool', optional: true }, PROVISIONAL],
    blank: p => ({ id: p.items.items[0]?.id ?? 'new_item', skill: 'forestry', type: 'hatchet', requiredLevel: 1, stats: { power: 100 } }),
    sub: r => `${r.type}${r.tier ? ' · tier ' + r.tier : ''} · level ${r.requiredLevel}` },
  { id: 'recipes', label: 'Recipes', file: 'recipes', rows: p => p.recipes.recipes as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name (defaults to the first output)', type: 'text', optional: true },
      { key: 'skill', label: 'Skill', type: 'skill' }, { key: 'group', label: 'Tab', type: 'text' },
      { key: 'station', label: 'Station', type: 'select', options: p => ['', ...p.recipes.stations.map(s => s.id)], optional: true },
      { key: 'level', label: 'Level', type: 'num', min: 1, max: 120, step: 1 }, { key: 'inputs', label: 'Ingredients', type: 'qty' }, { key: 'outputs', label: 'Outputs', type: 'qty' },
      { key: 'xp', label: 'XP per craft', type: 'num', min: 0 }, { key: 'ticks', label: 'Ticks per craft (0.6 s each)', type: 'num', min: 1, step: 1 }, DISABLED, PROVISIONAL],
    blank: () => ({ id: 'new_recipe', skill: 'forging', group: 'New', level: 1, inputs: [], outputs: [], xp: 0, ticks: 4 }),
    sub: r => `${r.skill} ${r.level} · ${r.group}` },
  { id: 'resources', label: 'Gathering', file: 'resources', rows: p => p.resources.resources as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'skill', label: 'Skill', type: 'skill' }, { key: 'group', label: 'Tab', type: 'text' },
      { key: 'level', label: 'Level', type: 'num', min: 1, max: 120, step: 1 },
      { key: 'toolType', label: 'Tool needed', type: 'select', options: p => ['', ...toolTypes(p)], optional: true },
      { key: 'durability', label: 'Durability (progress per unit)', type: 'num', min: 1 }, { key: 'hardness', label: 'Hardness', type: 'num', min: 0 },
      { key: 'xp', label: 'XP per unit', type: 'num', min: 0 }, { key: 'baseTicks', label: 'Ticks per action', type: 'num', min: 1, step: 1 },
      { key: 'drops', label: 'Rewards per unit', type: 'drops' }, { key: 'icon', label: 'Icon', type: 'text' }, { key: 'tint', label: 'Tint', type: 'text', optional: true }, DISABLED, PROVISIONAL],
    blank: () => ({ id: 'new_resource', name: 'New Resource', skill: 'forestry', group: 'Trees', level: 1, toolType: 'hatchet', durability: 500, hardness: 0, xp: 10, baseTicks: 4, drops: [], icon: 'tree' }),
    sub: r => `${r.skill} ${r.level} · durability ${r.durability}` },
  { id: 'monsters', label: 'Monsters', file: 'monsters', rows: p => p.monsters.monsters as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'level', label: 'Combat level', type: 'num', min: 1, step: 1 },
      { key: 'hp', label: 'Life points', type: 'num', min: 1 }, { key: 'attack', label: 'Attack', type: 'num', min: 0 }, { key: 'defence', label: 'Defence', type: 'num', min: 0 },
      { key: 'maxHit', label: 'Max hit', type: 'num', min: 0 }, { key: 'attackTicks', label: 'Ticks between attacks', type: 'num', min: 1, step: 1 }, { key: 'xp', label: 'Combat XP per kill', type: 'num', min: 0 },
      { key: 'drops', label: 'Loot table', type: 'mdrops' }, { key: 'icon', label: 'Icon', type: 'text' }, { key: 'family', label: 'Art family', type: 'text', optional: true }, DISABLED, PROVISIONAL],
    blank: () => ({ id: 'new_monster', name: 'New Monster', level: 1, hp: 10, attack: 1, defence: 1, maxHit: 1, attackTicks: 4, xp: 4, drops: [], icon: 'skull' }),
    sub: r => `level ${r.level} · ${r.hp} LP` },
  { id: 'skills', label: 'Skills', file: 'skills', rows: p => p.skills.skills as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text', help: 'A skill id is a save key: never rename it.' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'mirrors', label: 'RS3 skill it mirrors', type: 'text' },
      { key: 'category', label: 'Category', type: 'select', options: p => p.skills.categories.map(c => c.id) },
      { key: 'status', label: 'Status', type: 'select', options: ['live', 'preview', 'planned'], help: 'planned = shown but not playable; preview = playable with provisional numbers.' },
      { key: 'icon', label: 'Icon', type: 'text' }, { key: 'color', label: 'Colour', type: 'text' }, { key: 'blurb', label: 'Description', type: 'textarea' },
      { key: 'startLevel', label: 'Starting level', type: 'num', min: 1, step: 1, optional: true }, { key: 'unlock', label: 'Needs these skill levels first', type: 'json', optional: true }],
    blank: () => ({ id: 'new_skill', name: 'New Skill', mirrors: '', category: 'gathering', status: 'planned', icon: 'gem', color: '#D4AF37', blurb: '' }),
    sub: r => `${r.category} · ${r.status}` },
  { id: 'shops', label: 'Skill shops', file: 'shops', rows: p => p.shops.shops as unknown as Row[],
    fields: [
      { key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'skill', label: 'Skill', type: 'skill' },
      { key: 'upgrades', label: 'Upgrades', type: 'json', help: 'A list of { id, name, desc, maxRank, costs: [one per rank], modifiers: [{ key, value, skill? }] }. Ranks add; costs are Runic Tokens.' }],
    blank: () => ({ id: 'new_shop', name: 'New Shop', skill: 'forestry', currency: 'runicTokens', upgrades: [] }),
    sub: r => `${r.skill} · ${(r.upgrades as unknown[]).length} upgrades` },
  { id: 'buffs', label: 'Buffs', file: 'buffs', rows: p => p.buffs.buffs as unknown as Row[],
    fields: [{ key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'durationTicks', label: 'Duration (ticks)', type: 'num', min: 1, step: 1 },
      { key: 'modifiers', label: 'Modifiers', type: 'mods' }, { key: 'group', label: 'Does not stack with group', type: 'text', optional: true }],
    blank: () => ({ id: 'new_buff', name: 'New Buff', durationTicks: 1000, modifiers: [] }),
    sub: r => `${Math.round((r.durationTicks as number) * 0.6 / 60)} min` },
  { id: 'enhancements', label: 'Enhancements', file: 'enhancements', rows: p => p.enhancements.enhancements as unknown as Row[],
    fields: [{ key: 'id', label: 'Id', type: 'text' }, { key: 'name', label: 'Name', type: 'text' }, { key: 'skills', label: 'Skills', type: 'skills' },
      { key: 'appliesTo', label: 'Applies to (tool types, patch, trap, player)', type: 'json' }, { key: 'status', label: 'Status', type: 'select', options: ['live', 'preview', 'planned'] },
      { key: 'material', label: 'Rare material', type: 'item', optional: true }, { key: 'modifiers', label: 'Modifiers', type: 'mods', optional: true }],
    blank: () => ({ id: 'new_enhancement', name: 'New Enhancement', skills: [], appliesTo: [], status: 'planned' }),
    sub: r => `${(r.skills as string[]).join(', ')} · ${r.status}` },
];

export const STAT_KEYS = TOOL_STAT_KEYS;
export const MODIFIER_KEYS = MOD_KEYS;
export const skillIds = skills;
