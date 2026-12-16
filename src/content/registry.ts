/* ============================================================================
 * Registry: lookup maps built once from a validated ContentPack.
 *
 * The engine, the UI, the calculators and the editor's previews all take a
 * Registry as their first argument, so the same code runs on the shipped
 * content and on an editor draft.
 * ========================================================================== */
import type { CategoryDef, ContentPack, EnhancementDef, GatheringRules, Id, ItemDef, MonsterDef, RecipeDef, ResourceDef, Rules, ShopDef, SkillDef, ToolDef, UpgradeDef, BuffDef } from './schema';
import { errorsOf, validate, type Issue } from './validate';

export interface Registry {
  pack: ContentPack;
  rules: Rules;
  categories: CategoryDef[];
  skillList: SkillDef[];
  skills: Record<Id, SkillDef>;
  items: Record<Id, ItemDef>;
  tools: Record<Id, ToolDef>;
  resources: Record<Id, ResourceDef>;
  recipes: Record<Id, RecipeDef>;
  monsters: Record<Id, MonsterDef>;
  buffs: Record<Id, BuffDef>;
  shops: Record<Id, ShopDef>;
  upgrades: Record<Id, UpgradeDef & { shop: Id }>;
  enhancements: Record<Id, EnhancementDef>;
  /** Tool types in toolbelt order (first appearance in tools.json). */
  toolTypes: string[];
  /** Gathering rules for one skill: defaults overlaid with the skill's own. */
  gatheringRules(skill: Id): GatheringRules;
  /** True when a skill can be trained (live or preview). */
  playable(skill: Id): boolean;
  issues: Issue[];
}

const byId = <T extends { id: Id }>(rows: T[]) => Object.fromEntries(rows.map(r => [r.id, r])) as Record<Id, T>;

export class ContentError extends Error {
  constructor(public issues: Issue[]) { super(`content has ${errorsOf(issues).length} error(s)`); }
}

/** Build a registry. Throws ContentError if the pack has errors (warnings are kept on `issues`). */
export function buildRegistry(pack: ContentPack): Registry {
  const issues = validate(pack);
  if (errorsOf(issues).length) throw new ContentError(issues);
  const skills = byId(pack.skills.skills);
  const rules = pack.rules;
  const upgrades: Registry['upgrades'] = {};
  for (const s of pack.shops.shops) for (const u of s.upgrades) upgrades[u.id] = { ...u, shop: s.id };
  return {
    pack, rules, issues,
    categories: pack.skills.categories,
    skillList: pack.skills.skills,
    skills,
    items: byId(pack.items.items),
    tools: byId(pack.tools.tools),
    resources: byId(pack.resources.resources),
    recipes: byId(pack.recipes.recipes),
    monsters: byId(pack.monsters.monsters),
    buffs: byId(pack.buffs.buffs),
    shops: byId(pack.shops.shops),
    upgrades,
    enhancements: byId(pack.enhancements.enhancements),
    toolTypes: [...new Set(pack.tools.tools.map(t => t.type))],
    gatheringRules: (skill: Id) => ({ ...rules.gathering.defaults, ...(rules.gathering.skills[skill] ?? {}) }),
    playable: (skill: Id) => skills[skill]?.status === 'live' || skills[skill]?.status === 'preview',
  };
}
