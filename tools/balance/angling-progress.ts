// Angling, 1→99, from the implemented engine (anglingRates: the same formulas the tick uses, checked against real ticks by angling-runtime.ts).
//   bun tools/balance/angling-progress.ts           full report
//   bun tools/balance/angling-progress.ts --quiet   checks only
// Six profiles, from a casual idler to a fully optimized active player. No milestones (they are gone), no XP retuning: this reports what the game does.
import { ACTIONS, ACTION_LIST, FISH, ITEMS, SPOT, SPOTS } from '../../src/data/content';
import { TIDEKEEPERS_GUILD } from '../../src/data/shops';
import { TIDE, rigItemId } from '../../src/data/angling';
import { XP_TABLE, addItem, collectMods, newPlayer } from '../../src/engine/core';
import { equip } from '../../src/engine/game';
import { anglingRates } from '../../src/engine/angling';
import type { PlayerState } from '../../src/types';
import { bench, type Profile } from './bench';

const quiet = process.argv.includes('--quiet');
let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) failures++; if (!ok || !quiet) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
const pad = (s: string | number, n: number) => String(s).padEnd(n);

interface Build { profile: Profile; sanctum?: number; draught?: string; guild?: 'none' | 'half' | 'full'; rig?: 'steady' | 'natural' | null; lure?: boolean; baitSave?: boolean; active?: boolean; astrolabe?: boolean }
/** The character at `level` with this build. `rigTier`: the Steady Rig tier owned when the build earns it as Tide Pearls come (natural), or III. */
function make(level: number, b: Build, rigTier = 2): PlayerState {
  const s = bench('angling', level, b.profile, { sanctum: b.sanctum, draught: b.draught ?? null });
  if (b.guild && b.guild !== 'none') for (const u of TIDEKEEPERS_GUILD.upgrades) s.shop[u.id] = b.guild === 'full' ? u.max : Math.floor(u.max / 2);
  if (b.rig && rigTier >= 0) { const id = rigItemId('steady', rigTier); addItem(s, id, 1); equip(s, id); }
  if (b.lure) { addItem(s, 'pearl_lure', 1e9); s.bait = 'pearl_lure'; }
  if (b.astrolabe) s.relics.slotted = ['lectors_tome', 'prospector_lodestone', 'brass_astrolabe'];
  s.gc = 1e9;
  return s;
}
const furnace = (s: PlayerState, id: string) => { const t = s.toolbelt[ACTIONS[id].toolSlot!]; const g = t ? s.augments[t]?.gizmos.find(z => z?.perk === 'furnace') : null; return g ? 1 + 0.015 * g.rank : 1; };
/** Best spot at this level: XP/h and what the spot's rig allows. */
function best(s: PlayerState, active: boolean) {
  const mods = collectMods(s); let top = { xp: 0, id: '', landed: 0, pearls: 0 };
  for (const sp of SPOTS) { if (sp.level > s.skills.angling.xp * 0 + Math.max(1, levelOf(s))) continue;
    const r = anglingRates(s, ACTIONS[sp.id], mods, active), xp = r.xpHr * furnace(s, sp.id);
    if (xp > top.xp) { const share = sp.by ? 0 : 0; void share; top = { xp, id: sp.id, landed: r.perHour, pearls: sp.level >= TIDE.minSpot ? (r.perHour * sp.xp * (r.xpHr / (r.perHour * sp.xp || 1)) / TIDE.xp) : 0 }; } }
  return top;
}
const levelOf = (s: PlayerState) => { let L = 1; while (L < 99 && s.skills.angling.xp >= XP_TABLE[L + 1]) L++; return L; };

/** Hours 1→99 and the hours at which levels 20, 40, 60, 80 are reached. */
function climb(b: Build, active = false) {
  let h = 0, pearls = 0; const marks: Record<number, number> = {};
  for (let L = 1; L < 99; L++) {
    // natural rigs: Steady I at 3 Tide Pearls, II at 9, III at 21 (each tier consumes the one below), crafted the moment the pearls are in
    const tier = b.rig === 'natural' ? (pearls >= 21 ? 2 : pearls >= 9 ? 1 : pearls >= 3 ? 0 : -1) : 2;
    const s = make(L, b, tier), t = best(s, active), dh = (XP_TABLE[L + 1] - XP_TABLE[L]) / t.xp;
    h += dh; const sp = SPOT[t.id]; if (sp.level >= TIDE.minSpot) { const r = anglingRates(s, ACTIONS[t.id], collectMods(s), active); pearls += dh * (r.perHour * (sp.xp * 0.8 + (sp.by?.xp ?? 0) * 0.2)) / TIDE.xp; }
    if (L + 1 === 20 || L + 1 === 40 || L + 1 === 60 || L + 1 === 80) marks[L + 1] = h;
  }
  const top = best(make(99, b, 2), active);
  return { h, marks, pearls, top };
}
const day = (h: number) => `${h.toFixed(0)}h (${(h / 24).toFixed(1)}d)`;

const rows: [string, Build, boolean][] = [
  ['1. casual idle, no rigs (level tools, no buffs)', { profile: 'bare' }, false],
  ['2. casual idle, rigs earned naturally (Steady, I → III as Tide Pearls come)', { profile: 'bare', rig: 'natural' }, false],
  ['3. geared idle (relics, familiar, Honed + Furnace tools; half the Guild; natural Steady Rig)', { profile: 'geared', guild: 'half', rig: 'natural' }, false],
  ['4. fully optimized idle (+hearth, Feast, tier-5 Sanctum, Haste, full Guild, Steady III, Pearl Lure)', { profile: 'full', sanctum: 5, draught: 'artisans_haste', guild: 'full', rig: 'steady', lure: true }, false],
  ['5. fully optimized active (4, every Feeding Frenzy seized)', { profile: 'full', sanctum: 5, draught: 'artisans_haste', guild: 'full', rig: 'steady', lure: true }, true],
  ['6. fully optimized active + Brass Astrolabe (+100% Frenzy frequency)', { profile: 'full', sanctum: 5, draught: 'artisans_haste', guild: 'full', rig: 'steady', lure: true, astrolabe: true }, true],
];
console.log('== Angling 1→99 from the implemented engine (no milestones; XP is not retuned) ==');
console.log(pad('profile', 100) + pad('1→99', 16) + pad('→L40', 9) + pad('→L80', 9) + pad('XP/h @99', 10));
const res: { h: number; marks: Record<number, number>; top: { xp: number; id: string } }[] = [];
for (const [name, b, active] of rows) {
  const r = climb(b, active); res.push(r);
  console.log(pad(name, 100) + pad(day(r.h), 16) + pad(r.marks[40].toFixed(1) + 'h', 9) + pad(r.marks[80].toFixed(0) + 'h', 9) + pad((r.top.xp / 1000).toFixed(1) + 'k', 10) + (b.rig === 'natural' ? `  (${r.pearls.toFixed(0)} Tide Pearls by 99)` : ''));
}
// the cape adds +50% Frenzy frequency and 5% extra fish at 99 only: it changes the last stretch of the active profiles, not the climb
const h = res.map(r => r.h);
check(h[0] >= 240 && h[0] <= 504, `casual idle without rigs is ${h[0].toFixed(0)}h: inside the 240–504h casual band (10–21 days)`);
check(h[1] < h[0] && h[1] / h[0] > 0.85, `natural rigs shorten the casual climb by ${((1 - h[1] / h[0]) * 100).toFixed(1)}% (Tide Pearls only come from level 35 spots, so the first stretch is unchanged)`);
check(h.every((x, i) => i === 0 || x < h[i - 1]), 'each profile is faster than the one before: casual → rigs → geared → optimized idle → active → active + Astrolabe');
check(res[0].marks[40] >= 3 && res[0].marks[40] <= 5.5 && res[0].marks[20] >= 0.5 && res[0].marks[20] <= 1.5, `casual levels 1–20 take ${res[0].marks[20].toFixed(1)}h and 1–40 ${res[0].marks[40].toFixed(1)}h (want 0.5–1.5 and 3–5.5)`);
console.log(failures ? `\n${failures} ANGLING PROGRESSION CHECK(S) FAILED` : '\nall angling progression checks passed');
if (failures) process.exit(1);
