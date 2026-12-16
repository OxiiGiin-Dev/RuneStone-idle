/* ============================================================================
 * Content schema: the shape of every game definition.
 *
 * Content is data. It lives in /content/*.json, one file per registry, and is
 * read by the game, the balance calculators, the tests and the developer
 * editor alike. Nothing in /src/engine names a specific item, resource, recipe
 * or tool: adding or rebalancing content never means editing the engine.
 *
 * Ids are stable save keys. Never rename one that has shipped; disable it.
 * ========================================================================== */

export type Id = string;

// ---------------------------------------------------------------- skills
export type SkillCategory = 'gathering' | 'artisan' | 'combat' | 'support' | 'elite';
/** live: playable and balanced. preview: playable for testing, numbers provisional. planned: shown, not playable. */
export type SkillStatus = 'live' | 'preview' | 'planned';
export interface CategoryDef { id: SkillCategory; name: string }
export interface SkillDef {
  id: Id; name: string;
  /** The RS3 skill it is modelled on (shown in tooltips only). */
  mirrors: string;
  category: SkillCategory; icon: string; color: string; blurb: string;
  status: SkillStatus;
  /** Level a new character starts at (Vitality 10). Default 1. */
  startLevel?: number;
  /** Other skill levels needed before this skill can be trained (elite skills). */
  unlock?: Record<Id, number>;
}
export interface SkillsFile { categories: CategoryDef[]; skills: SkillDef[] }

// ---------------------------------------------------------------- items
export type Rarity = 'common' | 'uncommon' | 'rare' | 'pinnacle' | 'mythic' | 'trophy';
export interface ItemDef {
  id: Id; name: string; desc?: string;
  /** Free-form grouping used by the vault filters and sorting (log, ore, bar, tool, weapon, food…). */
  category: string;
  /** Built-in glyph id (src/ui/icons.ts); also the art family. */
  icon: string; tint?: string;
  /** Visual tier 1–8 (art and border frames). A tool's ladder tier is separate (ToolDef.tier). */
  tier: number;
  /** Base value in Gold Crowns: the Exchange buys at value × sellRate and sells at value × buyMarkup. */
  value: number;
  stackable: boolean;
  /** The Astral Exchange stocks it. Gathering tools are never stocked, whatever this says. */
  buyable: boolean;
  /** Players may sell it. */
  sellable: boolean;
  /** Overrides the tier-based frame (rare drops, trophies). */
  rarity?: Rarity;
  /** Disabled items stay in the registry (saves keep their ids) but are not obtainable or shown in lists. */
  disabled?: boolean;
  /** Numbers are first drafts awaiting balance approval. */
  provisional?: boolean;
  /** Using it applies a buff (potions, food buffs). */
  consumable?: { buff: Id };
}

// ---------------------------------------------------------------- tools
/** The six universal tool attributes. Units are documented in content/rules.json → toolStats and docs/TOOLS.md. */
export interface ToolStats { power: number; speed: number; critChance: number; penetration: number; efficiency: number; handling: number }
export type ToolStatKey = keyof ToolStats;
export const TOOL_STAT_KEYS: ToolStatKey[] = ['power', 'speed', 'critChance', 'penetration', 'efficiency', 'handling'];
export interface ToolDef {
  /** The item that is this tool (items.json). */
  id: Id;
  skill: Id;
  /** Toolbelt slot and family: hatchet, pickaxe, mattock, fishingNet, fishingRod, flyRod, crabCage, harpoon, trap types… */
  type: string;
  /** Ladder tier 1–10, only for laddered families. */
  tier?: number;
  requiredLevel: number;
  /** Absent stats are not used by the tool's skill (not zero). */
  stats: Partial<ToolStats>;
  /** Enhancement system this tool accepts (enhancements.json). */
  enhancement?: Id;
  /** Granted to a new character. */
  starter?: boolean;
  provisional?: boolean;
}

// ---------------------------------------------------------------- gathering
export interface Qty { item: Id; qty: number }
export interface ResourceDrop extends Qty {
  /** Chance per completed unit, 0–1. Default 1. */
  chance?: number;
}
export interface ResourceDef {
  id: Id; name: string; skill: Id;
  /** Tab it appears under. */
  group: string;
  level: number;
  /** Tool type needed (a ToolDef.type), or absent for bare-handed resources. */
  toolType?: string;
  /** Progress needed for one unit. */
  durability: number;
  /** Resistance points; a tool's Penetration cancels them point for point. */
  hardness: number;
  /** XP per unit gathered. */
  xp: number;
  /** Ticks per action before Speed. */
  baseTicks: number;
  drops: ResourceDrop[];
  icon: string; tint?: string;
  disabled?: boolean; provisional?: boolean;
}

// ---------------------------------------------------------------- crafting
export interface StationDef { id: Id; name: string; skills: Id[] }
export interface RecipeDef {
  id: Id; name?: string; skill: Id; group: string;
  station?: Id;
  level: number;
  inputs: Qty[]; outputs: Qty[];
  xp: number;
  /** Ticks per craft. */
  ticks: number;
  disabled?: boolean; provisional?: boolean;
}
export interface RecipesFile { recipes: RecipeDef[]; stations: StationDef[] }

// ---------------------------------------------------------------- modifiers, buffs, shops
/** A modifier key: a tool stat ('power', 'speed'…, flat points), 'powerPct' (Power × (1 + Σ/100)), or 'xpPct'. Scoped to one skill when `skill` is set. */
export type ModKey = ToolStatKey | 'powerPct' | 'xpPct';
export const MOD_KEYS: ModKey[] = [...TOOL_STAT_KEYS, 'powerPct', 'xpPct'];
export interface ModifierDef { key: ModKey; value: number; skill?: Id }
export interface BuffDef { id: Id; name: string; durationTicks: number; modifiers: ModifierDef[]; /** buffs in one group do not stack: the newest replaces the old */ group?: Id }
export interface FamiliarDef { id: Id; name: string; level: number; durationTicks: number; modifiers: ModifierDef[] }
export interface AbilityDef { id: Id; name: string; skill: Id; level: number; cooldownTicks: number }
export interface BuffsFile { buffs: BuffDef[]; familiars: FamiliarDef[]; abilities: AbilityDef[] }

export interface UpgradeDef {
  id: Id; name: string; desc: string;
  maxRank: number;
  /** Runic Token cost of each rank, rank 1 first; length must equal maxRank. */
  costs: number[];
  /** Effect of ONE rank; ranks add. */
  modifiers: ModifierDef[];
}
export interface ShopDef { id: Id; name: string; skill: Id; currency: 'runicTokens'; upgrades: UpgradeDef[] }
export interface ShopsFile { shops: ShopDef[]; exchange: { stock: Id[] } }

// ---------------------------------------------------------------- enhancements, capes
export interface EnhancementDef { id: Id; name: string; skills: Id[]; appliesTo: string[]; status: SkillStatus; material?: Id; modifiers?: ModifierDef[] }
export interface SkillcapeDef { id: Id; skill: Id; item: Id; modifiers: ModifierDef[] }
export interface EnhancementsFile { enhancements: EnhancementDef[]; skillcapes: SkillcapeDef[] }

// ---------------------------------------------------------------- combat
export interface DropDef { item: Id; min: number; max: number; /** 0–1 */ chance: number }
export interface MonsterDef {
  id: Id; name: string; level: number;
  hp: number; attack: number; defence: number; maxHit: number;
  /** Ticks between attacks. */
  attackTicks: number;
  /** Combat XP per kill. */
  xp: number;
  drops: DropDef[];
  icon: string; family?: string;
  disabled?: boolean; provisional?: boolean;
}

// ---------------------------------------------------------------- rules
/** See src/engine/gathering.ts and docs/GATHERING.md. */
export type Carryover = 'none' | 'handling' | 'full' | 'remainder';
export interface GatheringRules {
  critMultiplier: number;
  carryover: Carryover;
  maxUnitsPerAction: number;
  /** Speed beyond this (%) is ignored: the action rate is at most (1 + cap/100) × base. */
  speedCapPct: number;
  /** Ceiling for any chance stat, in %. */
  chanceCapPct: number;
  /** Do Efficiency's extra units pay XP? */
  efficiencyPaysXp: boolean;
  /** Power of an action on a resource that needs no tool. */
  bareHandsPower: number;
}
export interface Rules {
  tickMs: number;
  xp: { maxLevel: number; maxVirtualLevel: number; curve: 'rs3' };
  offline: { capHours: number; minAwaySeconds: number };
  toolStats: Record<ToolStatKey, { unit: string; min: number; max: number }>;
  gathering: { defaults: GatheringRules; skills: Record<Id, Partial<GatheringRules> & { toolType?: string }> };
  modifiers: { pools: Partial<Record<ModKey, number>> };
  economy: { currency: 'gc'; sellRate: number; buyMarkup: number; craftMarkup: number; startingGc: number };
  runicTokens: { rollEveryTicks: number; chancePerRoll: number };
  starterKit: { items: Qty[]; toolbelt: Id[] };
}

/** Everything in /content, as loaded. */
export interface ContentPack {
  skills: SkillsFile;
  items: { items: ItemDef[] };
  tools: { tools: ToolDef[] };
  resources: { resources: ResourceDef[] };
  recipes: RecipesFile;
  monsters: { monsters: MonsterDef[] };
  buffs: BuffsFile;
  shops: ShopsFile;
  enhancements: EnhancementsFile;
  rules: Rules;
}
export const CONTENT_FILES: (keyof ContentPack)[] = ['skills', 'items', 'tools', 'resources', 'recipes', 'monsters', 'buffs', 'shops', 'enhancements', 'rules'];
