import type { ActionDefinition, SkillId } from '../types';

/* ============================================================================
 * Long-term pacing.
 * The tier tables in content.ts keep their RS3-proportioned XP per action. This
 * file sets how fast each kind of skill should level at the bank, and content.ts
 * scales every method's base XP per action onto that curve — never its tick time,
 * so item throughput, sustain and fight cadence are untouched.
 *
 * Target: 13,034,431 XP (level 99) in roughly 250–480 hours of a skill's best method.
 * ========================================================================== */

/** Bank-standing XP/hr a method gives at its own requirement level, with an on-level
 *  tool and no buffs or milestones. Piecewise-linear through these [level, XP/hr] knots. */
export const PACE = {
  gathering: [[1, 2500], [40, 11500], [75, 19800], [88, 23000]],   // out-levelling a node adds up to +25%, buffs the rest: ~30–42k at 85+
  artisan:   [[1, 3500], [40, 13000], [75, 24500], [88, 34000]],   // milestones and buffs take it to ~45–55k at the top
} as const;
export type PaceKind = keyof typeof PACE;
export function targetRate(kind: PaceKind, level: number): number {
  const k = PACE[kind];
  if (level <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (level <= k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (level - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
}

/** Which curve each family of methods follows, and at what share of it.
 *  Gathering, burning, cooking and imbuing are keyed `skill:mode`; crafts are keyed `skill:Group`. */
export const FAMILY: Record<string, [PaceKind, number]> = {
  'forestry:gather': ['gathering', 1], 'quarrying:gather': ['gathering', 1.04], 'angling:gather': ['gathering', 0.915],   // angling gains most from out-levelling a shoal (0.9 before the ten-fish ladder, whose wider gaps between shoals cost it about 1%)
  'relicLore:excavate': ['gathering', 0.56],          // restoring the relics you dig up supplies the other half
  'farming:forage': ['gathering', 1.05],              // herb beds have no tool to speed them or to gizmo; crop harvests come on top
  'pyromancy:burn': ['artisan', 1], 'pyromancy:Compost': ['artisan', 0.5],
  'forging:Smelt': ['artisan', 0.6], 'forging:Blades': ['artisan', 0.95], 'forging:Armour': ['artisan', 0.95], 'forging:Tools': ['artisan', 0.95], 'forging:Tempering': ['artisan', 0.8],
  'artificing:Arrows': ['artisan', 1], 'artificing:Bows': ['artisan', 1], 'artificing:Tackle': ['artisan', 1], 'artificing:Staves': ['artisan', 1],
  'artificing:Hide': ['artisan', 1], 'artificing:Robes': ['artisan', 1], 'artificing:Jewellery': ['artisan', 1.2], 'artificing:Glassblowing': ['artisan', 0.7],
  // One potion is a wash (1 tick), an infusion (2) and a mix (3): together they average the artisan curve, with the finished potion paying most.
  'apothecary:Wash': ['artisan', 0.5], 'apothecary:Infuse': ['artisan', 0.8], 'apothecary:Mix': ['artisan', 1.3],
  'provisioning:cook': ['artisan', 0.8], 'provisioning:Feasts': ['artisan', 0.95],   // a seasoned cook no longer burns, and cooks beside a hearth
  'runecrafting:imbue': ['artisan', 0.9], 'runecrafting:Ward Scrolls': ['artisan', 0.8],
  'soulbinding:Pouches': ['artisan', 1], 'soulbinding:Scrolls': ['artisan', 0.4],
};
export const RELIC_RESTORE_SHARE = 0.5;
/** One-off recipes made from a boss drop pay this many times the curve. */
export const BOSS_PARTS = ['mossjaw_tusk', 'molten_heart', 'veilsilk'];
/** Ingredients only a boss carries: recipes that need one are never a skill's reference method. */
export const BOSS_GATED = [...BOSS_PARTS, 'prismatic_essence'];
export const BOSS_RECIPE_BONUS = 5;
export const familyKey = (a: Pick<ActionDefinition, 'skill' | 'mode' | 'group'>) => `${a.skill}:${a.mode === 'craft' || a.mode === 'restore' ? a.group : a.mode}`;

/** Progress per tick for the timed gathering modes (the engine reads these too). */
export const SPEED: Partial<Record<ActionDefinition['mode'], { base: number; perLevel: number; perTier: number; max: number }>> = {
  gather:   { base: 0.5, perLevel: 0.012, perTier: 0.045, max: 1.15 },
  excavate: { base: 0.6, perLevel: 0.01,  perTier: 0.05,  max: 1.2 },
  forage:   { base: 0.7, perLevel: 0.01,  perTier: 0,     max: 1.2 },
};
export const STAMINA = { max: 100, cost: 8, regen: 5 };

/** Combat XP per point of damage, by creature level (bosses pay half as much again). */
export const combatXpPerHp = (level: number) => 0.25 + 0.25 * Math.max(0, 40 - level) / 40;   // tuned with the full 98-creature roster, where every style always has prey it has advantage on
/** Bounty Hunting XP per on-contract kill, as a share of the creature's HP. */
export const bountyXpPerHp = (_level: number) => 0.32;
/** Every skill's 25 / 50 / 75 milestone adds this much XP in that skill. */
export const MILESTONE_XP_PCT = 4;

/** Aethertech: XP per disassembly roll by item tier, and the offline auto-siphon taper. */
export const disassemblyXpPerRoll = (tier: number) => 0.24 + 0.095 * tier;
export const OFFLINE_SIPHON_TAPER = [1, 1, 0.6, 0.6, 0.25];   // siphons 1–2, 3–4, 5+ in one 12-hour offline window
export const OFFLINE_SIPHON_WINDOW = 72000;
export const offlineSiphonShare = (nth: number) => OFFLINE_SIPHON_TAPER[Math.min(nth, OFFLINE_SIPHON_TAPER.length) - 1];

export const COMBAT_SKILL_IDS: SkillId[] = ['vanguard', 'might', 'bulwark', 'vitality', 'marksmanship', 'arcana', 'bounty'];

export const GATHERING_SKILLS: SkillId[] = ['forestry', 'quarrying', 'angling', 'farming', 'relicLore'];
export const ARTISAN_SKILLS: SkillId[] = ['pyromancy', 'forging', 'artificing', 'apothecary', 'provisioning', 'runecrafting', 'soulbinding'];
/** The skills trained by repeating an action, whose XP per action is set from the curves above. There is one way to run an action:
 *  no Training Modes. (Standard, High-Focus and Overdrive were removed; the curve was always tuned on Standard.) */
export const PACED_SKILLS: SkillId[] = [...GATHERING_SKILLS, ...ARTISAN_SKILLS];
/** Action modes that bring in a haul (a Sanctum double action doubles it, not only the XP). */
export const HAUL_MODES: ActionDefinition['mode'][] = ['gather', 'excavate', 'forage'];
