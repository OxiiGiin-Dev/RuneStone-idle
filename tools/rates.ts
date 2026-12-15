// Dumps bank-standing XP/hr for every method, grouped by skill and recipe family. Run: bun tools/rates.ts
import { ACTION_LIST, ITEM_LIST } from '../src/data/content';
import { ctx, newPlayer, XP_TABLE } from '../src/engine/core';
import { ratesFor } from '../src/engine/skilling';
import type { SkillId } from '../src/types';
ctx.silent = true;
const k = (n: number) => (n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
const at = (a: (typeof ACTION_LIST)[number], L: number) => {
  const s = newPlayer(1); s.aetherCache = true;
  for (const id in s.skills) s.skills[id as SkillId].xp = XP_TABLE[40]; // past the early boost, so base rates show
  s.skills[a.skill].xp = XP_TABLE[Math.max(40, L)];
  for (const slot of ['hatchet', 'pickaxe', 'mattock', 'rod', 'harpoon', 'pouch'] as const) {
    const t = ITEM_LIST.filter(i => i.tool?.slot === slot && i.tool.level <= L).sort((x, y) => y.tier - x.tier)[0];
    s.toolbelt[slot] = t?.id ?? null;
  }
  return ratesFor(s, a);
};
const skills = [...new Set(ACTION_LIST.map(a => a.skill))];
for (const skill of skills) {
  const groups = [...new Set(ACTION_LIST.filter(a => a.skill === skill).map(a => a.group))];
  for (const g of groups) {
    if (g === 'Disassembler') continue;
    const acts = ACTION_LIST.filter(a => a.skill === skill && a.group === g).sort((a, b) => a.level - b.level);
    const pick = acts.length > 9 ? acts.filter((_, i) => i % Math.ceil(acts.length / 9) === 0 || i === acts.length - 1) : acts;
    console.log(`${skill}/${g}: ` + pick.map(a => `L${a.level} ${k(at(a, a.level).xpHr)}${a.mode === 'gather' || a.mode === 'excavate' || a.mode === 'forage' || a.mode === 'imbue' ? '→' + k(at(a, 99).xpHr) : ''}`).join(' | '));
  }
}
