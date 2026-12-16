import type { ActionDefinition, SkillId, StatMods } from '../types';
import { FORESTRY } from './forestry';
import { QUARRY } from './quarrying';

/* ============================================================================
 * Optional active opportunities: short windows that start by themselves while a
 * skill is trained and can be seized for a stronger effect (button or F). Ignored,
 * each still helps a little, so idle and offline play are never worse off.
 * What a row does while it runs and when seized stays in each skill's own code
 * (engine/skilling.ts): this table only says when one starts and how long it lasts.
 * One opportunity runs at a time (PlayerState.surge).
 * ========================================================================== */
export type OpportunityId = 'felling' | 'vein';
export interface Opportunity {
  id: OpportunityId;
  skill: SkillId;
  /** Only these action modes can start it (all modes of the skill when absent). */
  modes?: ActionDefinition['mode'][];
  /** Chance per completed action (per swing when `perSwing`), before multipliers. */
  chance: number;
  /** Rolled on every swing of a chop action, hit or miss, instead of once per finished action. */
  perSwing?: boolean;
  /** Length of the window in ticks. */
  ticks: number;
  /** A StatMods key added to the shared surge multiplier for this opportunity only. */
  multKey?: keyof StatMods;
  name: string;
}
export const OPPORTUNITIES: Record<OpportunityId, Opportunity> = {
  felling: { id: 'felling', skill: 'forestry', modes: ['gather'], chance: FORESTRY.focus.chance, perSwing: true, ticks: FORESTRY.focus.ticks, multKey: 'fellingMult', name: 'Felling Focus' },
  vein: { id: 'vein', skill: 'quarrying', modes: ['gather'], chance: QUARRY.surge.chance, perSwing: true, ticks: QUARRY.surge.ticks, multKey: 'veinMult', name: 'Vein Surge' },
};
export const OPPORTUNITY_LIST = Object.values(OPPORTUNITIES);
/** The opportunity an action of this skill and mode can start, if any. */
export const opportunityFor = (def: ActionDefinition) => (def.mine?.kind === 'shaft' ? null : OPPORTUNITY_LIST.find(o => o.skill === def.skill && (!o.modes || o.modes.includes(def.mode))) ?? null);   // shafts have no surges
