/* ============================================================================
 * RuneStone — core schemas.
 * Everything the engine touches is described here; all content (skills, items,
 * recipes, monsters, bosses, abilities, relic powers) lives in declarative
 * registries under src/data and is interpreted by the engine in src/engine.
 * ========================================================================== */

// ---------------------------------------------------------------- identifiers
export type SkillId =
  // Gathering
  | 'forestry' | 'quarrying' | 'angling' | 'farming'
  // Artisan
  | 'pyromancy' | 'forging' | 'artificing' | 'apothecary' | 'provisioning' | 'runecrafting'
  // Lore
  | 'relicLore' | 'soulbinding' | 'aethertech'
  // Combat
  | 'vanguard' | 'might' | 'bulwark' | 'vitality' | 'marksmanship' | 'arcana' | 'bounty';

export type SkillCategory = 'gathering' | 'artisan' | 'lore' | 'combat';
export type ItemId = string;
export type ActionId = string;
export type MonsterId = string;
export type AbilityId = string;
export type BuffId = string;
export type RelicPowerId = string;
export type FamiliarId = string;
export type PerkId = string;
export type IconId = string;

export type CombatStyle = 'melee' | 'ranged' | 'magic';
export type DamageType = 'physical' | 'fire' | 'poison' | 'frost' | 'arcane' | 'veil' | 'radiant';
export type SaveId = 'fortitude' | 'reflex' | 'will';
export type EquipSlot = 'weapon' | 'offhand' | 'head' | 'body' | 'legs' | 'amulet' | 'ring' | 'ammo';
export type ToolSlot = 'hatchet' | 'pickaxe' | 'mattock' | 'rod' | 'harpoon' | 'pouch' | 'rig';
/** Ward Scrolls: one-use reactions that fire on their own while armed. */
export type WardKind = 'shield' | 'absorb' | 'featherStep';
export type VaultTab = 'materials' | 'gear' | 'supplies' | 'relics';

// ------------------------------------------------------------------- skills
export interface SkillDefinition {
  id: SkillId;
  name: string;
  /** The RS3 skill this one mirrors — shown as a tooltip for returning players. */
  mirrors: string;
  category: SkillCategory;
  icon: IconId;
  color: string;
  blurb: string;
  /** false = schema slot reserved for a future content phase. */
  implemented: boolean;
  /** Elite skills stay locked until these levels are reached. */
  unlock?: Partial<Record<SkillId, number>>;
  startLevel?: number;
}

// --------------------------------------------------------------------- dice
export interface Dice { n: number; d: number; }
export interface DiceBonus extends Dice { bonus?: number; }

/** One additive bag of modifiers shared by gear, buffs and relic powers. */
export interface StatMods {
  toHit?: number; toHitMelee?: number; toHitRanged?: number; toHitMagic?: number;
  damage?: number; damageMelee?: number; damageRanged?: number; damageMagic?: number;
  /** Percent added to every hit (draughts): all styles, or one. */
  damagePct?: number; damagePctMelee?: number; damagePctRanged?: number; damagePctMagic?: number;
  ac?: number;
  maxHpPct?: number;
  /** Flat bonus hit points (feasts). */
  maxHp?: number;
  saveBonus?: number;
  /** One saving throw only, and the DC of your own spells. */
  saveFortitude?: number; saveReflex?: number; saveWill?: number; spellDc?: number;
  /** Fraction taken off a boss special's elemental or breath damage (after the save). */
  specialResist?: number;
  /** Fractional damage reduction per type (0.5 = half). Summed, capped at 0.75. */
  resistFire?: number; resistPoison?: number; resistFrost?: number; resistVeil?: number; resistArcane?: number;
  /** Lowers the natural roll needed to crit (1 = crit on 19–20). */
  critRange?: number;
  /** +1 grants advantage on your attack rolls, -1 imposes disadvantage. */
  advantage?: number;
  /** +1 grants the enemy advantage against you. */
  enemyAdvantage?: number;
  focusPerTurn?: number;
  xpPct?: number;
  gatherSpeedPct?: number;
  doubleGatherPct?: number;
  surgeMult?: number;
  warmthMult?: number;
  sellPct?: number;
  secondLife?: number;
  // Angling
  anglingSpeedPct?: number;
  doubleCatchPct?: number;
  /** +50 = Sunken Caskets and Pearl Fragments are 50% more likely. */
  rareCatchPct?: number;
  /** Chance (0–100) that a landed fish does not use up bait (Bait Saver). */
  baitSavePct?: number;
  /** Angling: bite points (Patient Lure, the Message in a Bottle). */
  anglingBitePct?: number;
  /** Angling: landing power percent (Firm Grip). */
  anglingPowerPct?: number;
  /** Angling: Angling XP percent (Tidal Wisdom). */
  anglingXpPct?: number;
  /** Angling: added to the Feeding Frenzy frequency multiplier (Shoal Sense, the cape). */
  frenzyMult?: number;
  /** Angling: extra bites guaranteed in a seized Feeding Frenzy (Frenzy Mastery). */
  frenzyCasts?: number;
  /** Angling: line strength points (Heavy Line). */
  lineStrength?: number;
  /** Angling: relative Sunken Casket, Pearl Fragment and Deep-Sea Fish Oil chance, percent (Treasure Diver, Pearl Diver, Oil Renderer). */
  treasurePct?: number;
  pearlPct?: number;
  oilPct?: number;
  // Provisioning
  /** Percentage points taken off every burn chance. */
  burnReducePct?: number;
  noBurn?: number;
  doubleCookPct?: number;
  foodHealPct?: number;
  feastDurationPct?: number;
  // Runecrafting
  /** Extra Blank Runestones imbued per action. */
  runeBatch?: number;
  runecraftingXpPct?: number;
  /** Chance (0–100) that a spell does not use up its runes. */
  runeSavePct?: number;
  /** Chance (0–100) that a Ward Scroll survives being triggered. */
  scrollSavePct?: number;
  // Soulbinding and familiars
  charmSavePct?: number;
  familiarDurationPct?: number;
  /** Attack-roll bonus while any familiar is summoned. */
  familiarToHit?: number;
  forestrySpeedPct?: number;
  /** Forestry: added to the summed chop-chance bonus (percent). */
  forestryChancePct?: number;
  /** Forestry: Runic Nests turn up this much more often (percent). */
  nestPct?: number;
  /** Forestry: ancient grove trees regrow this much faster (percent). */
  groveRegrowPct?: number;
  /** Forestry: Felling Focus starts this much more often (added to the surge multiplier, Forestry only). */
  fellingMult?: number;
  /** Forestry: chance (percent) of an extra log. */
  extraLogPct?: number;
  /** Forestry: added to the XP multiplier of Forestry (percent; the Forester's Lodge's Timber Wisdom). */
  forestryXpPct?: number;
  /** Forestry: more XP from vine methods (percent). */
  vineXpPct?: number;
  /** Forestry: chance points of an extra log, ancient grove trees only (added to the extra-log chance, under the same cap). */
  groveExtraLogPct?: number;
  /** Forestry: XP percent from ancient grove trees only (added to the skill's other XP percentages, not multiplied). */
  groveXpPct?: number;
  /** Quarrying: mining damage percent (Stonebreaker; added to the damage pool after resilience). */
  mineDmgPct?: number;
  /** Quarrying: penetration points added to the pickaxe's (Deep Penetration). */
  minePen?: number;
  /** Quarrying: critical chance points (Critical Insight; added before the cap). */
  mineCritPts?: number;
  /** Quarrying: critical damage points of the swing (Shattering Force; added to the +50%). */
  mineCritDmgPct?: number;
  /** Quarrying: stamina cost reduction percent (Iron Endurance). */
  staminaCostPct?: number;
  /** Quarrying: stamina regeneration percent, fresh and Winded (Second Wind). */
  staminaRegenPct?: number;
  /** Quarrying: added to the Vein Surge frequency multiplier (Vein Awareness, the cape). */
  veinMult?: number;
  /** Quarrying: added to the Surge Strike damage multiplier (Surge Mastery). Separate from surgeMult, which is a frequency. */
  surgeStrikeMult?: number;
  /** Quarrying: extra-ore chance points (Ore Fortune, the cape); shares the extra-gather roll and its cap. */
  extraOrePct?: number;
  /** Quarrying: Quarrying XP percent (Mineral Wisdom). */
  quarryingXpPct?: number;
  /** Quarrying: extra Blank Runestones from Runestone Deposits, percent (Runestone Affinity). */
  runestoneYieldPct?: number;
  /** Quarrying: relative gem-find chance and geode rare weights, percent (Gem Seeker). */
  gemFindPct?: number;
  /** Forestry: a seized Felling Focus gives this much more XP (percent, relative). */
  focusXpPct?: number;
  /** Forestry: vines turn up Runic Nests this much more often (percent, relative, added to `nestPct`). */
  vineNestPct?: number;
  /** Forestry: each ancient grove tree lasts this much longer (percent). */
  groveWindowPct?: number;
  /** Forestry: Heartwood turns up this much more often (percent, relative). */
  heartwoodPct?: number;
  quarryingSpeedPct?: number;
  forgingSpeedPct?: number;
  /** +40 = relic materials and damaged relics are found 40% more often. */
  relicFindPct?: number;
  /** Chance (0–100) that a ration is not used up when eaten. */
  foodSavePct?: number;
  /** Percent of maximum HP restored at the start of each combat turn. */
  regenPct?: number;
  // Aethertech
  /** Percent taken off the junk chance when disassembling. */
  junkReducePct?: number;
  rareComponentPct?: number;
  machineSpeedPct?: number;
  itemXpPct?: number;
  /** Percent taken off Aetheric Charge drain. */
  chargeSavePct?: number;
  /** +% XP in every non-combat skill (Completionist Blessing). */
  skillingXpPct?: number;
  /** +% XP in the seven combat skills (War Room), and +% potion duration (Kitchen). */
  combatXpPct?: number;
  draughtDurationPct?: number;
  // Apothecary draughts (Phase 18)
  /** +% action speed in every gathering and artisan skill. */
  skillSpeedPct?: number;
  /** +% XP in the artisan skills. */
  artisanXpPct?: number;
  /** Chance (0–100) that an artisan craft makes a second copy. */
  doubleCraftPct?: number;
  /** +% Bounty Hunting XP on standard contracts, and +% to Sealed Clue and Unchecked creature drops. */
  bountyXpPct?: number;
  clueDropPct?: number;
  /** +15 = Focus Surges come 15% sooner. */
  surgeRatePct?: number;
}

// -------------------------------------------------------------------- items
export interface DnDWeaponStats {
  style: CombatStyle;
  /** Polyhedral damage dice, e.g. {n:2,d:12} for a greatsword. */
  dice: Dice;
  /** Enhancement bonus: added to both the d20 attack roll and the damage. */
  bonus: number;
  twoHanded: boolean;
  damageType: DamageType;
  usesAmmo?: boolean;
  verb: string;
}

export interface EquipStats {
  slot: EquipSlot;
  reqs: Partial<Record<SkillId, number>>;
  ac?: number;
  /** Armour family — decides how the combat triangle treats attacks against you. */
  armorStyle?: CombatStyle;
  weapon?: DnDWeaponStats;
  ammoDamage?: number;
  mods?: StatMods;
}

export interface DropEntry {
  item: ItemId;
  /** Independent chance per roll, 0–1. */
  chance: number;
  min: number;
  max: number;
}

export interface ItemStack { item: ItemId; qty: number; }

export interface ItemDefinition {
  /** The Exchange will not buy it (runes, Ward Scrolls and Charge Cells: they are made to be used). */
  noSell?: boolean;
  id: ItemId;
  name: string;
  category: 'log' | 'ore' | 'bar' | 'gem' | 'herb' | 'reagent' | 'hide' | 'cloth' | 'fish' | 'pantry' | 'bait' | 'rune' | 'charm' | 'pouch' | 'scroll' | 'component' | 'device' | 'food' | 'potion'
    | 'weapon' | 'armor' | 'ammo' | 'tool' | 'jewelry' | 'soil' | 'relic' | 'trophy' | 'misc';
  tab: VaultTab;
  /** 1–8 progression tier; drives tint and gear checks. */
  tier: number;
  /** Base Astral Exchange value in Gold Crowns. */
  value: number;
  icon: IconId;
  tint: string;
  desc?: string;
  equip?: EquipStats;
  /** `rig`: a Tackle Rig's family and tier (0–2); it fits the rig slot and works on whichever rod or harpoon is in use. */
  /** batch: extra Blank Runestones imbued per action (Runic Pouches). */
  /** `power`: a hatchet's cutting power (Forestry). `chancePct`: a tempered tool's chop-chance bonus. */
  tool?: { slot: ToolSlot; skill: SkillId; level: number; rig?: { id: 'steady' | 'trolling' | 'baitkeeper' | 'glimmer'; tier: number }; batch?: number; power?: number; chancePct?: number; mineDmg?: number; minePen?: number; temperDmgPct?: number };
  ward?: WardKind;
  /** A Charge Cell: Aetheric Charge added when loaded into the pack. */
  charge?: number;
  /** A Familiar Pouch: summons this familiar when used. */
  summons?: FamiliarId;
  /** Anything with `food` heals when eaten. A `buff` makes it a Feast: it is never
   *  chewed by auto-eat, only eaten on request or from the auto-consume list. */
  /** `healPct`: percent of maximum HP restored on top of `heal`. */
  food?: { heal: number; healPct?: number; buff?: { id: BuffId; ticks: number } };
  /** Angling bait: one is used per landed fish while it is selected. `bitePct`: bite points; `extraPct`: chance of an extra fish; `rareMult`: caskets, pearls, bottles and prizes. */
  bait?: { bitePct?: number; extraPct?: number; rareMult?: number };
  /** `restore`: paid at once when drunk, in percent of maximum HP and of the charge pack. `doses`: how many one mix makes. */
  potion?: { buff: BuffId; ticks: number; restore?: { hpPct?: number; chargePct?: number } };
  doses?: number;
  /** Openable container (Runic Nest, Sunken Casket). */
  open?: DropEntry[];
  /** Opening gives exactly one entry of `open`, picked by its `chance` as a weight (the weights sum to 1), instead of rolling each. */
  openOne?: boolean;
  /** Gold Crowns found inside an openable container. */
  openGc?: [number, number];
  /** Sold by the Astral Exchange (at a markup). */
  buyable?: boolean;
}

// ----------------------------------------------------------- skilling actions
export type ActionMode = 'gather' | 'burn' | 'craft' | 'cook' | 'imbue' | 'disassemble' | 'forage' | 'excavate' | 'restore';
/** Which family of Aetheric components an item breaks down into. */
export type SalvageProfile = 'metal' | 'supple' | 'organic' | 'arcane' | 'fortunate';

export interface ActionDefinition {
  id: ActionId;
  skill: SkillId;
  /** Tab inside the skill's station. */
  group: string;
  name: string;
  mode: ActionMode;
  level: number;
  xp: number;
  /** Base duration in 600 ms game ticks. */
  ticks: number;
  inputs?: ItemStack[];
  outputs?: ItemStack[];
  /** Bonus rolls on completion. */
  drops?: DropEntry[];
  toolSlot?: ToolSlot;
  /** Disassembler: component rolls made per action, and the family they come from. */
  salvage?: { profile: SalvageProfile; rolls: number };
  /** Runecrafting altars: one more rune per Blank Runestone for every `every`
   *  levels above the requirement, up to `max` (the RS3 multi-rune thresholds). */
  multi?: { every: number; max: number };
  /** Provisioning: burn chance at the requirement level, falling linearly to zero
   *  `safeOver` levels above it (the RS3 stop-burn threshold). */
  burn?: { atReq: number; safeOver: number };
  /** Pyromancy: global XP boost granted while warm. */
  warmth?: { pct: number; ticks: number };
  /** Relic Lore: first completion unlocks this power. */
  unlocksRelic?: RelicPowerId;
  /** Forestry chop model (data/forestry.ts): `pi` chance per attempt at the requirement with that level's best hatchet, `c` the tree constant,
   *  `share` the method's share of the pace curve, `vine` banks no logs, `grove` is an ancient grove cut in a circuit, falling back to `understory`. */
  chop?: { pi: number; c: number; share?: number; vine?: true; grove?: { understory: ActionId } };
  /** Quarrying damage model (data/quarrying.ts): a swing every QUARRY.swingTicks deals damage; an ore breaks at `dur`. `share` is the full share of the
   *  gathering pace curve; `swings` overrides the own-level swings-per-ore target; `legacyTicks` converts a pre-rework save's progress. */
  mine?: { hard: number; share: number; kind: 'seam' | 'runestone' | 'geode' | 'shaft'; dur: number; swings?: number; legacyTicks: number };
  /** Workflow: for an input that can be made by an earlier step (Apothecary: wash → infuse → mix), the actions that make it. A running batch works through them itself. */
  chain?: Record<ItemId, ActionId[]>;
  icon: IconId;
  tint: string;
  desc?: string;
}

// ------------------------------------------------------------------- combat
export interface BossSpecial {
  id: string;
  name: string;
  /** Fires every N boss turns. */
  every: number;
  /** Warning shown this many turns before it lands. */
  telegraphTurns: number;
  telegraph: string;
  damage: DiceBonus;
  damageType: DamageType;
  save: SaveId;
  dc: number;
  /** true: half damage on a successful save. false: no damage. */
  halfOnSave: boolean;
  /** Gear checks that blunt the special. Potions work through resist* mods. */
  mitigations?: { kind: 'shieldTier' | 'armorTier'; min: number; mult: number; label: string }[];
  /** Debuff applied if the save fails. */
  inflicts?: { buff: BuffId; turns: number };
}

export interface BossPhase {
  name: string;
  /** Phase begins when boss HP falls to this percentage. First phase = 100. */
  atHpPct: number;
  text: string;
  style: CombatStyle;
  ac: number;
  toHit: number;
  damage: DiceBonus;
  damageType: DamageType;
  attacks: number;
  specials: BossSpecial[];
}

export interface CombatEntity {
  id: MonsterId;
  name: string;
  zone: string;
  desc: string;
  level: number;
  style: CombatStyle;
  ac: number;
  maxHp: number;
  toHit: number;
  damage: DiceBonus;
  damageType: DamageType;
  attacks: number;
  saves: Record<SaveId, number>;
  /** Combat XP for a full kill, paid out per point of damage dealt. */
  xp: number;
  /** Bounty Hunting level needed to harm it (Slayer-style gate). */
  bountyLevel: number;
  bountyXp: number;
  gc: [number, number];
  drops: DropEntry[];
  icon: IconId;
  tint: string;
  boss?: { title: string; phases: BossPhase[]; trophy: ItemId; recommended: string; /** Legendary Resistance: failed saves it may turn into successes each fight. */ legendary?: number };
  /** Realm (biome) and creature family ids from data/realms.ts. */
  realm: string;
  family: string;
}

export type AbilityEffect =
  | { kind: 'weaponAttack'; attacks: 'all' | number; extraAttacks?: number; toHit?: number;
      extraWeaponDice?: number; extraDice?: Dice; scalePer?: number; advantage?: boolean; critOn?: number }
  | { kind: 'autoHit'; missiles: number; missilePer?: number; dice: DiceBonus; damageType: DamageType }
  | { kind: 'save'; save: SaveId; dice: Dice; scalePer?: number; scaleDice?: number; halfOnSave: boolean; damageType: DamageType }
  | { kind: 'spellAttack'; dice: Dice; scalePer?: number; advantage?: boolean; damageType: DamageType }
  | { kind: 'heal'; pctMaxHp: number; dice: Dice }
  | { kind: 'buff'; buff: BuffId; turns: number; target: 'self' | 'enemy'; diceScalePer?: number }
  | { kind: 'extraAction' }
  | { kind: 'focus'; amount: number };

export interface AbilityDefinition {
  id: AbilityId;
  name: string;
  style: CombatStyle | 'any';
  /** D&D action economy: one Action and one Bonus Action per 2.4 s turn. */
  slot: 'action' | 'bonus';
  reqSkill: SkillId;
  level: number;
  /** Cooldown in combat turns. */
  cooldown: number;
  focusCost: number;
  requires?: 'shield';
  /** Runes spent per use. Without them the ability simply waits; cantrips cost none. */
  runes?: ItemStack[];
  /** Revolution only fires it when the condition holds. */
  useWhen?: { hpBelowPct?: number; focusBelow?: number };
  effects: AbilityEffect[];
  desc: string;
  icon: IconId;
}

export interface BuffDefinition {
  id: BuffId;
  name: string;
  kind: 'potion' | 'feast' | 'ability' | 'debuff';
  mods: StatMods;
  /** `tonic`: a skilling draught with no combat use. `skillXpOnly`: its `xpPct` is for gathering and artisan skills and adds nothing to combat XP. */
  tonic?: boolean;
  skillXpOnly?: boolean;
  /** Extra damage dice added to each hit (Hunter's Mark). */
  extraDice?: Dice;
  /** Enemy-side effect: armour class shift. */
  enemyAc?: number;
  /** Enemy-side effect: change to its attacks per turn (Void Chains = -1). */
  enemyAttacks?: number;
  icon: IconId;
  tint: string;
  desc: string;
}

export interface ActiveBuff { id: BuffId; ticks: number; dice?: Dice; }

export interface RelicPower {
  id: RelicPowerId;
  name: string;
  desc: string;
  mods: StatMods;
  icon: IconId;
  /** The restored relic that awakens it. */
  relic: ItemId;
}

// ---------------------------------------------------------------- familiars
/** A spirit familiar. One can be out at a time; its `mods` join the shared modifier bag. */
export interface FamiliarDefinition {
  id: FamiliarId;
  name: string;
  level: number;
  kind: 'skilling' | 'combat';
  pouch: ItemId;
  /** Minutes one pouch lasts before it must be renewed. */
  minutes: number;
  mods: StatMods;
  /** Bite made with the player's Bonus Action when no bonus ability fires. */
  bite?: Dice;
  /** Special move, fired from armed Familiar Scrolls every `every` turns. */
  scroll?: { item: ItemId; name: string; every: number; hpBelowPct?: number; effects: AbilityEffect[] };
  desc: string;
  icon: IconId;
  tint: string;
}

// --------------------------------------------------------------- aethertech
/** A gizmo perk. `ranks` holds the effect text for each rank; `mods` are applied once per rank. */
export interface PerkDefinition {
  id: PerkId;
  name: string;
  kind: 'combat' | 'skilling';
  /** What it can be slotted into. */
  fits: 'weapon' | 'armor' | 'tool';
  level: number;
  cost: ItemStack[];
  ranks: string[];
  mods?: StatMods;
  icon: IconId;
}
/** Per-item-type augment: Item XP (level 1–12) and up to two gizmo perks. */
export interface AugmentState { xp: number; gizmos: ({ perk: PerkId; rank: number } | null)[]; }
export interface MachineState { mode: 'off' | 'alchemy' | 'condense'; item: ItemId | null; progress: number; }

// --------------------------------------------------------------- milestones
/** A passive perk earned at a skill level (25 / 50 / 75 / 99 skillcape). */
export interface MilestoneDefinition {
  id: string;
  skill: SkillId;
  level: number;
  name: string;
  desc: string;
  mods: StatMods;
  /** Keepsake item granted when the level is reached. */
  cape?: ItemId;
}

// -------------------------------------------------------------- bounty shop
export interface RewardDefinition { id: string; item: ItemId; qty: number; marks: number; }

// -------------------------------------------------------------- player state
/** `resting`: Quarrying is Winded (mining continues at reduced damage until stamina is full). `dmg`: damage dealt to the current rock (mining actions only). */
export interface SkillActivity { kind: 'skill'; actionId: ActionId; progress: number; resting: boolean; done: number; dmg?: number; }

export interface CombatActivity {
  kind: 'combat';
  monsterId: MonsterId;
  enemyHp: number;
  /** Ticks until the next combat turn (4 ticks = 2.4 s). */
  turnTimer: number;
  turn: number;
  respawn: number;
  phase: number;
  cooldowns: Record<AbilityId, number>;
  specialClock: Record<string, number>;
  telegraph: { id: string; turns: number } | null;
  enemyBuffs: ActiveBuff[];
  /** Lethal blows already survived this trip (Second Dawn, Aether Phoenix). */
  revivesUsed: number;
  kills: number;
  /** The creature in front of you is a Superior Elite (bounty tasks only): 3× HP, +2 AC, 4× XP and loot. */
  superior?: boolean;
  /** Legendary Resistances the boss has spent this fight. */
  legendaryUsed?: number;
}

export type Activity = SkillActivity | CombatActivity;

export interface CombatSettings {
  /** Revolution bar: abilities fire in priority order, left to right. */
  bar: AbilityId[];
  autoEatPct: number;
  useTeleport: boolean;
  teleportPct: number;
  autoPotions: ItemId[];
  trainMelee: 'vanguard' | 'might' | 'bulwark' | 'balanced' | 'vitality';
  trainRanged: 'marksmanship' | 'bulwark' | 'split' | 'vitality';
  trainMagic: 'arcana' | 'bulwark' | 'split' | 'vitality';
  /** Take a new bounty contract (and move the fight to it) the moment one is finished. */
  bountyAuto: boolean;
}

/** One step of a Treasure Trail. `id` is a monster, action or item id; a puzzle carries its rune sequence and how far in you are. */
export interface TrailStep { kind: 'kill' | 'skill' | 'gear' | 'puzzle'; id: string; need: number; have: number; seq?: number[] }

export interface SkyCrew { id: number; role: string; name: string; rank: number; xp: number; hurt: number; trait?: string }
export interface SkyVoyage { kind: 'chime' | 'goods' | 'scroll' | 'story'; sector: number; need: number[]; hours: number; good?: string; trait?: string }

export interface PlayerState {
  version: 1;
  createdAt: number;
  /** Wall-clock ms of the last simulated tick — the anchor for offline progress. */
  lastSeen: number;
  tick: number;
  /** mulberry32 state. Every random outcome flows through it, so runs replay exactly. */
  rng: number;
  skills: Record<SkillId, { xp: number }>;
  gc: number;
  bountyMarks: number;
  vault: Record<ItemId, number>;
  equipment: Record<EquipSlot, ItemId | null>;
  toolbelt: Record<ToolSlot, ItemId | null>;
  /** Selected Angling bait, drawn from the vault like ammo. */
  bait: ItemId | null;
  /** The summoned familiar and the ticks it has left. */
  familiar: { id: FamiliarId; ticks: number } | null;
  /** Renew the familiar from stocked pouches when it runs out (also offline). */
  familiarAuto: boolean;
  /** Highest content phase whose starter kit this save has received. */
  contentPhase: number;
  /** Augments by item type. They follow the item between vault and worn slots. */
  augments: Record<ItemId, AugmentState>;
  /** Aetheric Charge in the pack; augmented gear in use drains it every tick. */
  charge: number;
  /** Astral Skyport: crew, tavern offers, ships (part levels and the voyage under way), the voyage board, chimes, progress and scrimshaws. */
  sky: { crew: SkyCrew[]; tavern: SkyCrew[]; ships: { parts: number[]; voyage: (SkyVoyage & { left: number; crew: number[] }) | null }[]; board: SkyVoyage[]; boardAt: number; nextId: number; chimes: number; distance: number;
    fragments: Record<string, number>; blueprints: Record<string, boolean>; stories: Record<string, boolean>; lifeboat: boolean; started: boolean; pocket: { id: string | null; on: boolean }; charge: Record<string, number> };
  /** Treasure Trails: the active trail, trails finished per tier, Trail Points, shop perks, Globetrotter pieces, dyed items. */
  trails: { active: { tier: string; i: number; rerolled: boolean; steps: TrailStep[] } | null; done: Record<string, number>; points: number; perks: Record<string, boolean>; outfit: number; dye: Record<string, string>; starter: boolean; steppedAway?: number };
  /** Ranch: plots (seed, ticks grown, compost 0–2), pens (animals, trough units, uncollected produce), totems, beans and bean-shop perks. */
  ranch: { plots: ({ seed: string; t: number; compost: number } | null)[]; pens: { animals: { sp: string; stage: number; t: number; traits: string[] }[]; trough: number; out: number; born: number }[];
    totems: (string | null)[]; beans: number; perks: Record<string, boolean>; starter: boolean };
  /** Runic Sanctum: workshop tiers (missing = 0), hired workers, production clock, Rested ticks, Grand Architect. */
  sanctum: { tiers: Record<string, number>; workers: Record<string, boolean>; clock: number; rested: number; architect: boolean };
  /** Character name and chosen title (see data/titles.ts), and interface settings. */
  playerName: string;
  selectedTitleId: string | null;
  settings: { mute: boolean; sfx: number; tickChime: boolean; milestoneChime: boolean; tierBorders: boolean; density: 'comfortable' | 'compact'; rolls: 'full' | 'brief'; welcome: boolean; named: boolean; catSkilling: boolean; catCombat: boolean; catFanfare: boolean; juice: boolean; /** Art Style: true shows custom pictures over the built-in icons, false the icons alone. */ art: boolean; /** Single-key keyboard shortcuts on desktop. Escape works either way. */ hotkeys: boolean };
  /** Collection Log: keys of every logged item or perk ever obtained. */
  log: Record<string, 1>;
  /** Completionist capes earned. The first grants the permanent Completionist Blessing. */
  capes: { completionist: boolean; trimmed: boolean };
  autoSiphon: boolean;
  /** Auto-siphons made while away in the current 12-hour offline window (they taper: 100% / 60% / 25%). */
  offSiphon: { ticks: number; n: number };
  /** Runic Tokens: the account-wide upgrade currency. `tokens` is the balance, `earned` the lifetime total, `ticks` the partial roll block (eligible ticks, saved so time is neither lost nor repeated), `rng` the token stream. */
  runic: { tokens: number; earned: number; ticks: number; rng: number };
  /** Skill shop upgrades bought: upgrade id → rank. */
  shop: Record<string, number>;
  machine: MachineState;
  /** The Aethertech starter cache has been handed out. */
  aetherCache: boolean;
  completionist: boolean;
  hp: number;
  focus: number;
  stamina: number;
  /** Ticks until Catch Breath can be used again. */
  breathCd: number;
  activity: Activity | null;
  buffs: ActiveBuff[];
  warmth: { ticks: number; pct: number };
  /** `casts`: a seized Feeding Frenzy's guaranteed bites still to come. Never saved. */
  surge: { kind: 'felling' | 'vein' | 'frenzy'; ticks: number; empowered: boolean; casts?: number } | null;
  /** Gathering state that must survive a save. Forestry: each ancient grove's circuit — per tree, ticks cut in its current window and ticks left to regrow — and the tree being worked. */
  gather: { forestry: { groves: Record<ActionId, { at: number; trees: { cut: number; regrow: number }[] }> } };
  combat: CombatSettings;
  bountyTask: { monsterId: MonsterId; remaining: number; total: number } | null;
  relics: { unlocked: RelicPowerId[]; slotted: (RelicPowerId | null)[] };
  stats: { kills: Record<MonsterId, number>; deaths: number; teleports: number; tasksDone: number; actions: number; burnt: number };
  view: string;
}

// ---------------------------------------------------------------- engine I/O
export type GameEvent =
  | { type: 'log'; cls: string; html: string }
  /** Feedback cues for the interface. Never raised during offline catch-up. */
  | { type: 'xp'; skill: SkillId; amount: number; boosted: boolean }
  | { type: 'fx'; kind: 'hit' | 'crit' | 'miss' | 'fumble' | 'phase' | 'action' | 'rare' | 'surge'; amount?: number; skill?: SkillId }
  | { type: 'toast'; cls: string; text: string; icon?: IconId }
  | { type: 'levelup'; skill: SkillId; level: number }
  | { type: 'stopped'; reason: string }
  | { type: 'death' } | { type: 'teleport'; by: string } | { type: 'completionist' };

export interface OfflineSummary {
  awayMs: number;
  simulatedTicks: number;
  capped: boolean;
  activityLabel: string;
  xp: Partial<Record<SkillId, number>>;
  levels: Partial<Record<SkillId, [number, number]>>;
  items: Record<ItemId, number>;
  gc: number;
  kills: number;
  died: boolean;
  teleported: boolean;
  stoppedReason: string | null;
  /** Runic Tokens earned while away. */
  tokens?: number;
  /** Auto-siphons made while away (these taper). */
  siphons?: number;
  /** Trail steps finished while away. */
  trailSteps?: number;
}
