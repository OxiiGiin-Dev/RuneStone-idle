import type { PlayerState } from '../types';
import { BESTIARY, intelRank, LOG_KEYS, LOG_REQUIRED, LOG_TABS, LOG_TOTAL } from '../data/codex';
import { OUTFIT } from '../data/trails';
import { SCRIMS, SECTORS, SKY_TROPHY, TRAITS3 } from '../data/skyport';
import type { LogTab } from '../data/codex';
import { FAMILIARS, RELIC_POWERS } from '../data/content';
import { BOSSES } from '../data/monsters';
import { LIVE_SKILLS } from '../data/skills';
import { BUILDINGS, tierOf } from '../data/sanctum';
import { addItem, emit, lvl, MAX_LEVEL, MAX_VIRTUAL, toast, vlvl } from './core';

/* Collection Log and Completionist trackers. The log itself is filled by addItem() in core.ts. */
export const logged = (s: PlayerState, key: string) => s.log[key] === 1;
export const tabCount = (s: PlayerState, tab: LogTab) => tab.entries.reduce((n, e) => n + (logged(s, e.key) ? 1 : 0), 0);
export const logCount = (s: PlayerState) => LOG_TABS.reduce((n, t) => n + tabCount(s, t), 0);
export const kills = (s: PlayerState, id: string) => s.stats.kills[id] ?? 0;

/** Log everything a save already holds: vault, worn gear, toolbelt, restored relics, fitted gizmos, the familiar at heel. */
export function backfillLog(s: PlayerState): number {
  const before = Object.keys(s.log).length;
  const mark = (key: string | null | undefined) => { if (key && LOG_KEYS.has(key)) s.log[key] = 1; };
  for (const id in s.vault) mark(id);
  for (const id of Object.values(s.equipment)) mark(id);
  for (const id of Object.values(s.toolbelt)) mark(id);
  for (const id of s.relics.unlocked) mark(RELIC_POWERS[id]?.relic);
  for (const id in s.augments) { mark('aetheric_augmentor'); for (const g of s.augments[id].gizmos) if (g) mark('perk:' + g.perk); }
  if (s.familiar) mark(FAMILIARS[s.familiar.id]?.pouch);
  if (s.completionist) mark('completionist_banner');
  return Object.keys(s.log).length - before;
}

export interface Requirement { label: string; have: number; need: number }
export function capeProgress(s: PlayerState): { completionist: Requirement[]; trimmed: Requirement[] } {
  const n = logCount(s), relics = Object.keys(RELIC_POWERS);
  return {
    completionist: [
      { label: `All ${LIVE_SKILLS.length} skills at level 99`, have: LIVE_SKILLS.filter(id => lvl(s, id) >= MAX_LEVEL).length, need: LIVE_SKILLS.length },
      { label: `All ${BOSSES.length} bosses defeated`, have: BOSSES.filter(b => kills(s, b.id) > 0).length, need: BOSSES.length },
      { label: 'Every Relic Lore site completed (all relics restored)', have: relics.filter(r => s.relics.unlocked.includes(r)).length, need: relics.length },
      { label: `All ${BUILDINGS.length} Sanctum workshops at tier 3`, have: BUILDINGS.filter(b => tierOf(s, b.id) >= 3).length, need: BUILDINGS.length },
      { label: '100 Treasure Trails completed', have: Math.min(100, Object.values(s.trails.done).reduce((a, b) => a + b, 0)), need: 100 },
      { label: 'The full Globetrotter outfit', have: s.trails.outfit, need: OUTFIT.length },
      { label: 'Skyport: the Celestial Horizon reached', have: SECTORS.filter(x => s.sky.distance >= x.distance).length, need: SECTORS.length },
      { label: 'Skyport: all six Scrimshaw blueprints', have: SCRIMS.filter(x => s.sky.blueprints[x.id]).length, need: SCRIMS.length },
      { label: 'Collection Log at 50%', have: Math.min(n, Math.ceil(LOG_TOTAL / 2)), need: Math.ceil(LOG_TOTAL / 2) },
    ],
    trimmed: [
      { label: `All ${LIVE_SKILLS.length} skills at virtual level 120`, have: LIVE_SKILLS.filter(id => vlvl(s, id) >= MAX_VIRTUAL).length, need: LIVE_SKILLS.length },
      { label: `Mastered rank (100 kills) on all ${BESTIARY.length} Bestiary entries`, have: BESTIARY.filter(m => intelRank(kills(s, m.id)) >= 3).length, need: BESTIARY.length },
      { label: `All ${BUILDINGS.length} Sanctum workshops at tier 5 (Grand Architect)`, have: BUILDINGS.filter(b => tierOf(s, b.id) >= 5).length, need: BUILDINGS.length },
      { label: 'Skyport: every Captain Story Voyage told', have: Object.keys(TRAITS3).filter(k => s.sky.stories[k]).length, need: Object.keys(TRAITS3).length },
      { label: 'Skyport: the Celestial Astrolabe logged', have: s.log[SKY_TROPHY] === 1 ? 1 : 0, need: 1 },
      { label: 'Collection Log complete (mega-rares not required)', have: LOG_REQUIRED.filter(k => s.log[k] === 1).length, need: LOG_REQUIRED.length },
    ],
  };
}
const met = (reqs: Requirement[]) => reqs.every(r => r.have >= r.need);
/** Award the capes the moment their requirements are met. Called on a slow timer and after loading. */
export function checkCapes(s: PlayerState) {
  if (s.capes.completionist && s.capes.trimmed) return;
  const p = capeProgress(s);
  if (!s.capes.completionist && met(p.completionist)) {
    s.capes.completionist = true;
    addItem(s, 'completionist_cape', 1);
    toast('gold', 'Completionist Cape earned. The Completionist Blessing is yours for good.', 'cape');
    emit({ type: 'completionist' });
  }
  if (!s.capes.trimmed && s.capes.completionist && met(p.trimmed)) {
    s.capes.trimmed = true;
    addItem(s, 'trimmed_completionist_cape', 1);
    toast('gold', 'Trimmed Completionist Cape earned. There is nothing left in the Codex.', 'cape');
    emit({ type: 'completionist' });
  }
}
