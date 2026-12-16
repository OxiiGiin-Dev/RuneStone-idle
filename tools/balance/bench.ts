// Benchmark characters for the balance calculators: the same profiles tools/pacing.ts uses
// (bare = milestones only; geared = relics, the skill's familiar, a Honed + Furnace tool; full = geared plus hearth and Feast),
// with options for a kept-up draught, a built Sanctum and a tempered hatchet.
import { FAMILIAR_LIST, ITEM_LIST, ITEMS } from '../../src/data/content';
import { BUILDINGS } from '../../src/data/sanctum';
import { XP_TABLE, newPlayer } from '../../src/engine/core';
import type { PlayerState, SkillId } from '../../src/types';

import { FORESTERS_LODGE } from '../../src/data/shops';
export type Profile = 'bare' | 'geared' | 'full';
/** `lodge`: ranks bought in the Forester's Lodge: 'half' = half of every upgrade's ranks (rounded down), 'full' = all of them. */
export interface BenchOpts { sanctum?: number; draught?: string | null; tempered?: boolean; lodge?: 'half' | 'full' }
const FEAST = 'feast_leviathan_sunfeast';

/** Best hatchet (or other tool) usable at `level`: on a tier tie the later metal, which has more power. */
export function bestTool(slot: 'hatchet' | 'pickaxe' | 'mattock' | 'rod' | 'harpoon' | 'pouch', level: number, tempered = false) {
  const base = ITEM_LIST.filter(i => i.tool?.slot === slot && i.tool.level <= level && !i.tool.chancePct && !i.tool.temperDmgPct).sort((a, b) => b.tier - a.tier || b.tool!.level - a.tool!.level)[0]?.id ?? null;
  return tempered && base && ITEMS[base + '_tempered'] ? base + '_tempered' : base;
}

export function bench(skill: SkillId, level: number, profile: Profile, o: BenchOpts = {}): PlayerState {
  const s = newPlayer(1);
  if (o.sanctum) for (const b of BUILDINGS) s.sanctum.tiers[b.id] = o.sanctum;
  if (profile !== 'bare') for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[99];
  s.skills[skill].xp = XP_TABLE[level];
  if (o.lodge) for (const u of FORESTERS_LODGE.upgrades) s.shop[u.id] = o.lodge === 'full' ? u.max : Math.floor(u.max / 2);
  if (o.draught) s.buffs.push({ id: o.draught, ticks: 1e9 });
  for (const slot of ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon', 'pouch'] as const) s.toolbelt[slot] = bestTool(slot, level, (slot === 'hatchet' || slot === 'pickaxe') && !!o.tempered);
  if (profile !== 'bare' && level >= 40) {
    s.relics.unlocked = ['lectors_tome', 'prospector_lodestone', 'tally_stones'];
    s.relics.slotted = [...s.relics.unlocked];
    const fam = FAMILIAR_LIST.filter(f => f.kind === 'skilling' && Object.keys(f.mods ?? {}).some(m => m.toLowerCase().startsWith(skill.toLowerCase().slice(0, 5)))).pop();
    if (fam) s.familiar = { id: fam.id, ticks: 1e9 };
    s.charge = 50000;
    for (const slot in s.toolbelt) { const id = s.toolbelt[slot as 'hatchet']; if (id && ITEMS[id].tier >= 5) s.augments[id] = { xp: 0, gizmos: [{ perk: 'honed', rank: 4 }, { perk: 'furnace', rank: 4 }] }; }
  }
  if (profile === 'full' && level >= 40) { s.warmth = { ticks: 1e9, pct: 6 }; s.buffs.push({ id: FEAST, ticks: 1e9 }); }
  return s;
}
/** Furnace doubles XP on 1.5% of gathering actions per rank; ratesFor leaves procs out, so hour totals multiply it in. */
export function furnace(s: PlayerState, slot: 'hatchet' | 'pickaxe' = 'hatchet') {
  const id = s.toolbelt[slot], g = id ? s.augments[id]?.gizmos.find(z => z?.perk === 'furnace') : null;
  return g ? 1 + 0.015 * g.rank : 1;
}
