import type { PlayerState } from '../types';
import { BESTIARY } from '../data/codex';
import { BOSSES } from '../data/monsters';
import { BUILDINGS, tierOf } from '../data/sanctum';
import { LIVE_SKILLS } from '../data/skills';
import { lvl, MAX_LEVEL } from './core';
import { logCount } from './codex';
import { LOG_TOTAL } from '../data/codex';

/** Titles are earned by real milestones and worn after the name: "Aria, the Bossbane". */
export interface Title { id: string; name: string; how: string; has: (s: PlayerState) => boolean }
const k = (s: PlayerState, id: string) => s.stats.kills[id] ?? 0;
export const TITLES: Title[] = [
  { id: 'wanderer', name: 'the Wanderer', how: 'Yours from the start', has: () => true },
  { id: 'journeyman', name: 'the Journeyman', how: 'Reach level 50 in any skill', has: s => LIVE_SKILLS.some(id => lvl(s, id) >= 50) },
  { id: 'master', name: 'the Master', how: 'Reach level 99 in any skill', has: s => LIVE_SKILLS.some(id => lvl(s, id) >= MAX_LEVEL) },
  { id: 'maxed', name: 'of the Max Guild', how: 'Every skill at level 99', has: s => s.completionist },
  { id: 'hunter', name: 'the Bounty Hunter', how: 'Complete 50 bounty contracts', has: s => s.stats.tasksDone >= 50 },
  { id: 'bossbane', name: 'the Bossbane', how: `Defeat all ${BOSSES.length} bosses`, has: s => BOSSES.every(b => k(s, b.id) > 0) },
  { id: 'nemesis', name: 'the Nemesis', how: 'Reach Mastered rank (100 kills) on any boss', has: s => BOSSES.some(b => k(s, b.id) >= 100) },
  { id: 'bestiarist', name: 'the Bestiarist', how: `Engage all ${BESTIARY.length} Bestiary entries`, has: s => BESTIARY.every(m => k(s, m.id) > 0) },
  { id: 'collector', name: 'the Collector', how: 'Fill half the Collection Log', has: s => logCount(s) * 2 >= LOG_TOTAL },
  { id: 'castellan', name: 'the Castellan', how: 'Raise all 8 Sanctum workshops to tier 3', has: s => BUILDINGS.every(b => tierOf(s, b.id) >= 3) },
  { id: 'architect', name: 'the Grand Architect', how: 'Raise all 8 Sanctum workshops to tier 5', has: s => s.sanctum.architect },
  { id: 'completionist', name: 'the Completionist', how: 'Earn the Completionist Cape', has: s => s.capes.completionist },
  { id: 'trimmed', name: 'the Trimmed Completionist', how: 'Earn the Trimmed Completionist Cape', has: s => s.capes.trimmed },
];
export const titleOf = (s: PlayerState) => TITLES.find(t => t.id === s.selectedTitleId && t.has(s)) ?? null;
export const displayName = (s: PlayerState) => { const t = titleOf(s); return t ? `${s.playerName} ${t.name.startsWith('of ') ? t.name : ', ' + t.name}`.replace(' ,', ',') : s.playerName; };
