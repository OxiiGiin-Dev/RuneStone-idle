// Quarrying balance calculator: the mathematical source of truth for the approved mining model (docs/QUARRYING.md).
// It reads the game's ores, pickaxes, values, XP curve and modifier data and models mining independently of the engine;
// tools/sim.ts checks the game's data, previews and real ticks against it.
// Run: bun tools/balance/quarrying.ts            full tables
//      bun tools/balance/quarrying.ts --quiet    checks only (part of `bun run test`)
import { ACTIONS, ITEMS } from '../../src/data/content';
import { targetRate } from '../../src/data/pace';
import { fx } from '../../src/data/sanctum';
import { ranchProc } from '../../src/data/ranch';
import { XP_TABLE, collectMods, xpFactor, milestoneXpPct } from '../../src/engine/core';
import { toolPerk } from '../../src/engine/aether';
import { bench, furnace, type BenchOpts, type Profile } from './bench';

const quiet = process.argv.includes('--quiet'), log = (...a: unknown[]) => { if (!quiet) console.log(...a); }, k = (x: number) => (x / 1000).toFixed(1) + 'k', pc = (x: number, d = 1) => (x * 100).toFixed(d) + '%', pad = (s: string, n: number) => s.padEnd(n);
let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) failures++; if (!ok || !quiet) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
export const SWINGS_H = 6000 / 4;                     // one swing every 4 ticks

// ---------------------------------------------------------------- game data
const METAL = ['bronze', 'iron', 'steel', 'mithryl', 'adamantite', 'cobalt', 'runesteel', 'drakeforged', 'aetherium', 'sunforged', 'aetherite'];
/** Proposed pickaxe stats: average damage roll (uniform 0.6–1.4 × avg) and penetration. Levels come from the game's items. */
const PICK_STATS: Record<string, [number, number]> = { bronze: [6, 0], iron: [16, 10], steel: [25, 22], mithryl: [36, 40], adamantite: [45, 58], cobalt: [54, 78],
  runesteel: [63, 100], drakeforged: [70, 116], aetherium: [75, 128], sunforged: [84, 152], aetherite: [90, 172] };
export interface Pick { id: string; name: string; level: number; avg: number; pen: number; value: number; forge: number }
export const PICKS: Pick[] = METAL.map(m => { const it = ITEMS[m + '_pickaxe']; const make = Object.values(ACTIONS).find(a => a.outputs?.[0]?.item === it.id)!;
  return { id: it.id, name: it.name, level: it.tool!.level!, avg: PICK_STATS[m][0], pen: PICK_STATS[m][1], value: it.value, forge: make.level }; });
export const pickAt = (L: number) => PICKS.filter(p => p.level <= L).pop()!;

export interface Rock { id: string; name: string; level: number; dur: number; hard: number; share: number; out: number; value: number; gems: number; kind: 'seam' | 'runestone' | 'geode' | 'shaft' }
const gemValue = (id: string) => (ACTIONS[id]?.drops ?? []).filter(d => ['topaz', 'moonstone', 'ruby', 'starlight_opal', 'quartz_dust', 'copper_sliver'].includes(d.item)).reduce((a, d) => a + d.chance * ITEMS[d.item].value, 0);
const seam = (id: string, dur: number, hard: number, share: number): Rock => { const a = ACTIONS[id]; return { id, name: a.name, level: a.level, dur, hard, share, out: a.outputs[0].qty, value: ITEMS[a.outputs[0].item].value, gems: gemValue(id), kind: 'seam' }; };
/** Proposed rock table. Durability ≈ 5–8 swings at the rock's own level with its own pickaxe; hardness = that pickaxe's penetration
 *  (Abyssal Aetherite is harder than any pickaxe). share = fraction of the gathering pace curve; the top three are raised because the curve is flat from 88. */
export const ROCKS: Rock[] = [
  seam('mine_copper_ore', 30, 0, 1.08), seam('mine_tin_ore', 30, 0, 1.08), seam('mine_iron_ore', 140, 10, 1.08), seam('mine_coal', 260, 22, 1.08),
  seam('mine_mithryl_ore', 420, 40, 1.08), seam('mine_adamantite_ore', 540, 58, 1.08), seam('mine_cobalt_ore', 700, 78, 1.08), seam('mine_runic_ore', 840, 100, 1.08),
  seam('mine_aether_ore', 1080, 128, 1.12), seam('mine_sunforged_ore', 1300, 152, 1.18), seam('mine_aetherite_ore', 1480, 189, 1.36),
];
export const ALT: Rock[] = [
  { ...seam('mine_blank_runestone', 30, 0, 0.75), kind: 'runestone' }, { ...seam('mine_deep_runestone', 500, 50, 0.8), kind: 'runestone' },
  { id: 'geode_bed', name: 'Geode Bed', level: 30, dur: 600, hard: 22, share: 0.8, out: 1, value: 0, gems: 0, kind: 'geode' },
  { id: 'crystal_geode_bed', name: 'Crystal Geode Bed', level: 70, dur: 1100, hard: 100, share: 0.8, out: 1, value: 0, gems: 0, kind: 'geode' },
  { id: 'coal_shaft', name: 'Coal Shaft', level: 65, dur: 1000, hard: 130, share: 0.8, out: 1, value: 3 * 30 + 0.25 * 330, gems: 0, kind: 'shaft' },   // 3 Coal + 25% Runic Ore
  { id: 'abyssal_shaft', name: 'Abyssal Shaft', level: 90, dur: 1600, hard: 210, share: 0.88, out: 1, value: 3 * 30 + 0.25 * 700, gems: 0, kind: 'shaft' },   // 3 Coal + 25% Sunforged Ore
];
/** Durability is set, not typed: a rock takes `swingsAt(level)` fresh swings per ore at its own level with its own-tier pickaxe, unbuffed.
 *  Few swings on low rocks keeps their one-ore-per-swing ceiling low, so an out-levelled Copper rock cannot out-earn a new ore. */
export const swingsAt = (L: number) => 2 + 0.07 * L;
const N_ALT: Record<string, number> = { mine_blank_runestone: swingsAt(1), mine_deep_runestone: 6, geode_bed: 8, crystal_geode_bed: 8, coal_shaft: 9, abyssal_shaft: 10 };
const GEODE = 480;   // expected value of one geode (gem table weighted like today's drops)
for (const r of ALT) if (r.kind === 'geode') r.value = GEODE * (r.level >= 70 ? 1.6 : 1);

// ---------------------------------------------------------------- the model
export type Approach = 'A' | 'B' | 'C' | 'none';
export let APPROACH: Approach = 'B';
export const FRACTURE = 1.25; export let GAMMA = 0.6;
/** Final-pass tuning: existing speed bonuses convert to mining damage at SPEED_CONV; every ore's pace share is multiplied by SHARE_SCALE.
 *  With SPEED_INTO_FORCE the converted speed is added to force (before resilience) instead of after it. */
export const TUNE = { SPEED_CONV: 1.0, SHARE_SCALE: 1.025, SPEED_INTO_FORCE: false };   // approved: speed at 100% (min/max decision, 16 Dec 2026; was 0.8)
export const ST = { max: 100, cost: 6, regen: 1.0, windRegen: 1.5, winded: 0.5, catchCooldown: 300 };
export const CRIT = { base: 0.10, perLevel: 0.001, cap: 0.35, bonus: 0.5 };
export const SURGE = { chance: 1 / 30, mult: 4, maxOres: 3 };
export interface Mods { dmgPct: number; pen: number; critPts: number; critDmgPct: number; costPct: number; regenPct: number; winded: number; xpPct: number; xpMult: number;
  extraOrePct: number; speedPct: number; surgeFreqPct: number; surgeMult: number; temperDmgPct: number; temperRollPct: number; runestonePct: number; gemPct: number }
export const NONE: Mods = { dmgPct: 0, pen: 0, critPts: 0, critDmgPct: 0, costPct: 0, regenPct: 0, winded: ST.winded, xpPct: 0, xpMult: 1, extraOrePct: 0, speedPct: 0, surgeFreqPct: 0, surgeMult: 0, temperDmgPct: 0, temperRollPct: 0, runestonePct: 0, gemPct: 0 };
export const ref = (r: Rock) => r.level + pickAt(r.level).avg;
/** Expected raw force after the rock's response, over the uniform pickaxe roll [0.6, 1.4] × avg. */
export function force(L: number, r: Rock, p: Pick, o: Mods) {
  const sf = TUNE.SPEED_INTO_FORCE ? 1 + TUNE.SPEED_CONV * o.speedPct / 100 : 1;
  const lo = (L + 0.6 * p.avg * (1 + o.temperRollPct / 100)) * sf, hi = (L + 1.4 * p.avg * (1 + o.temperRollPct / 100)) * sf, mid = (lo + hi) / 2;
  if (APPROACH === 'A') { const cap = FRACTURE * ref(r); if (hi <= cap) return mid; if (lo >= cap) return cap; const f = (cap - lo) / (hi - lo); return f * (lo + cap) / 2 + (1 - f) * cap; }
  if (APPROACH === 'B') { const R = ref(r), g = GAMMA; return R * (Math.pow(hi / R, g + 1) - Math.pow(lo / R, g + 1)) / ((g + 1) * (hi - lo) / R); }   // E[R·(F/R)^γ] over the roll
  return mid;
}
export const penFactor = (pen: number, hard: number) => hard <= 0 ? 1 : 1 - 0.75 * Math.min(1, Math.max(0, hard - pen) / hard);
export function stamina(o: Mods, active = false) {
  const d = ST.cost * (1 - o.costPct / 100) / 4, r = ST.regen * (1 + o.regenPct / 100), rw = ST.windRegen * (1 + o.regenPct / 100);
  if (d <= r) return { eff: 1, fresh: Infinity, winded: 0 };
  if (!active) { const T1 = ST.max / (d - r), T2 = ST.max / rw; return { eff: (T1 + o.winded * T2) / (T1 + T2), fresh: T1, winded: T2 }; }
  // active: Catch Breath pressed the moment it is allowed (only while Winded, once per cooldown); simulated tick by tick
  let s = ST.max, w = false, cd = 0, sum = 0; const N = 600000;
  for (let t = 0; t < N; t++) { if (w && cd <= 0) { s = ST.max; w = false; cd = ST.catchCooldown; } cd--; if (w) { s += rw; sum += o.winded; if (s >= ST.max) { s = ST.max; w = false; } } else { s += r - d; sum += 1; if (s <= 0) { s = 0; w = true; } } }
  return { eff: sum / N, fresh: 0, winded: 0 };
}
export const critChance = (L: number, o: Mods) => Math.min(CRIT.cap, CRIT.base + CRIT.perLevel * L + o.critPts / 100);
export function swing(L: number, r: Rock, p: Pick, o: Mods, active = false) {
  const shaft = r.kind === 'shaft', F = force(L, r, p, o), f = penFactor(p.pen + o.pen, r.hard), c = shaft ? 0 : critChance(L, o);
  const hit = F * f * (1 + c * (CRIT.bonus + o.critDmgPct / 100)) * (1 + (o.dmgPct + o.temperDmgPct + (TUNE.SPEED_INTO_FORCE ? 0 : TUNE.SPEED_CONV * o.speedPct)) / 100);   // expected damage of a fresh swing
  const st = shaft ? { eff: 1, fresh: Infinity, winded: 0 } : stamina(o, active), dmg = hit * st.eff;
  const perSwing = APPROACH === 'C' ? Math.min(1, dmg / r.dur) : Math.min(1, dmg / r.dur);
  let oreActs = SWINGS_H * perSwing;
  if (active && !shaft) { const n = SWINGS_H * SURGE.chance * (1 + o.surgeFreqPct / 100); oreActs += n * (Math.min(SURGE.maxOres, (SURGE.mult + o.surgeMult) * hit / r.dur) - perSwing); }
  return { F, f, c, hit, eff: st.eff, dmg, swingsPerOre: r.dur / dmg, oreActs, penShort: Math.max(0, r.hard - p.pen - o.pen) };
}
const priceCache = new Map<string, number>();
export const xpPerOre = (r: Rock) => { const key = APPROACH + r.id + r.dur + r.share + TUNE.SHARE_SCALE; if (!priceCache.has(key)) priceCache.set(key, targetRate('gathering', r.level) * r.share * TUNE.SHARE_SCALE / swing(r.level, r, pickAt(r.level), NONE).oreActs); return priceCache.get(key)!; };
export function rate(L: number, r: Rock, p: Pick, o: Mods, active = false) {
  const s = swing(L, r, p, o, active), x = xpPerOre(r);
  const xp = s.oreActs * x * (1 + o.xpPct / 100) * o.xpMult;
  const extra = 1 + o.extraOrePct / 100, out = r.out * (r.kind === 'runestone' ? 1 + o.runestonePct / 100 : 1);
  const ores = s.oreActs * out * extra, gp = ores * r.value + s.oreActs * r.gems * (1 + o.gemPct / 100);
  return { ...s, xp, ores, gp };
}
export const best = (L: number, o: Mods, active = false, rocks = ROCKS, pick = pickAt) => rocks.filter(r => r.level <= L).map(r => ({ r, x: rate(L, r, pick(L), o, active).xp })).sort((a, b) => b.x - a.x)[0];
export function hours(o: Mods, active = false, a = 1, b = 99, pick = pickAt) { let h = 0; for (let L = a; L < b; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / best(L, o, active, ROCKS, pick).x; return h; }

// ---------------------------------------------------------------- profiles from the game's modifier system
/** Existing speed sources become mining damage %; XP % without the 25/50/75 milestones (the Hall replaces them); furnace and Sanctum procs multiply XP. */
export function profile(p: Profile, o: BenchOpts = {}, L = 99): Mods {
  const s = bench('quarrying', L, p, o), m = collectMods(s), d = ACTIONS.mine_aetherite_ore;
  const dmg = m.gatherSpeedPct + m.quarryingSpeedPct + m.skillSpeedPct + fx(s, 'speed', 'quarrying') + 1.5 * toolPerk(s, d, 'honed');
  const xp = (xpFactor(s, 'quarrying', m) - milestoneXpPct(s, 'quarrying') / 100 - 1) * 100;
  return { ...NONE, speedPct: dmg, xpPct: xp, xpMult: furnace(s, 'pickaxe') * (1 + (fx(s, 'proc', 'quarrying') + ranchProc(s, 'quarrying')) / 100), extraOrePct: m.doubleGatherPct };
}
const add = (a: Mods, b: Partial<Mods>): Mods => { const o: any = { ...a }; for (const [kk, v] of Object.entries(b)) o[kk] = kk === 'winded' ? v : (o[kk] ?? 0) + (v as number); return o; };

// ---------------------------------------------------------------- Stonewright's Hall (proposed catalog)
export const HALL: { id: string; name: string; max: number; per: number; key: keyof Mods; what: string; kind: 'additive' | 'relative' }[] = [
  { id: 'stonebreaker', name: 'Stonebreaker', max: 3, per: 0.5, key: 'dmgPct', what: '% mining damage', kind: 'additive' },
  { id: 'deep_penetration', name: 'Deep Penetration', max: 5, per: 1, key: 'pen', what: ' penetration', kind: 'additive' },
  { id: 'iron_endurance', name: 'Iron Endurance', max: 3, per: 1.5, key: 'costPct', what: '% less stamina per swing', kind: 'relative' },
  { id: 'second_wind', name: 'Second Wind', max: 3, per: 1.5, key: 'regenPct', what: '% stamina regeneration', kind: 'relative' },
  { id: 'critical_insight', name: 'Critical Insight', max: 3, per: 0.5, key: 'critPts', what: ' points critical chance', kind: 'additive' },
  { id: 'shattering_force', name: 'Shattering Force', max: 5, per: 1, key: 'critDmgPct', what: ' points critical damage', kind: 'additive' },
  { id: 'ore_fortune', name: 'Ore Fortune', max: 3, per: 1, key: 'extraOrePct', what: '% extra-ore chance', kind: 'additive' },
  { id: 'mineral_wisdom', name: 'Mineral Wisdom', max: 5, per: 0.2, key: 'xpPct', what: '% Quarrying XP', kind: 'additive' },
  { id: 'vein_awareness', name: 'Vein Awareness', max: 3, per: 6, key: 'surgeFreqPct', what: '% Vein Surge frequency', kind: 'relative' },
  { id: 'surge_mastery', name: 'Surge Mastery', max: 3, per: 0.5, key: 'surgeMult', what: ' Surge Strike multiplier', kind: 'additive' },
  { id: 'runestone_affinity', name: 'Runestone Affinity', max: 5, per: 5, key: 'runestonePct', what: '% Runestone Deposit yield', kind: 'relative' },
  { id: 'gem_seeker', name: 'Gem Seeker', max: 5, per: 4, key: 'gemPct', what: '% gem and geode chance', kind: 'relative' },
];
export const hallMods = (frac = 1): Partial<Mods> => { const o: any = {}; for (const u of HALL) { const r = frac >= 1 ? u.max : Math.floor(u.max * frac); o[u.key] = (o[u.key] ?? 0) + r * u.per; } return o; };
const COST = { 3: 10, 5: 35 } as Record<number, number>;
export const TEMPER = { dmgPct: 3, from: 'cobalt', heartwood: [10, 20, 30, 40, 50, 60] };
const CAPE: Partial<Mods> = { surgeFreqPct: 50, extraOrePct: 5 };   // like Forestry's cape: surges 50% more often, +5% extra ore; no idle XP

function setDurability() {
  const keep = APPROACH; APPROACH = 'none';
  for (const r of [...ROCKS, ...ALT]) { r.dur = 1; const h = swing(r.level, r, pickAt(r.level), NONE).hit; r.dur = Math.max(5, Math.round((N_ALT[r.id] ?? swingsAt(r.level)) * h / 5) * 5); }
  APPROACH = keep; priceCache.clear();
}
setDurability();
if (import.meta.main) {
  const top = ROCKS[ROCKS.length - 1], runic = ROCKS.find(r => r.id === 'mine_runic_ore')!, copper = ROCKS[0], coal = ROCKS.find(r => r.id === 'mine_coal')!;
  const aBest = pickAt(99);
  // ================================================================ 1. the three approaches
  log('== 1. Low ores with high pickaxes: three approaches (bare, unattended; XP per ore priced at each rock\'s own level) ==');
  log('Each approach keeps the same rocks, pickaxes, stamina and crits; only the rock\'s response to raw force (level + pickaxe roll) changes.');
  log('  A: hard fracture limit (force capped at 1.25 × the rock\'s reference force)');
  log('  B: smooth resilience: force F becomes R·(F/R)^0.6, R = the rock\'s reference force (equal at the reference, never flat, never capped)');
  log('  C: no response; one ore per swing at most, durability and rewards scaled by tier only');
  const cmp: Record<string, any> = {};
  for (const A of ['A', 'B', 'C'] as Approach[]) {
    APPROACH = A; priceCache.clear();
    const at = (L: number, r: Rock, p = pickAt(L)) => rate(L, r, p, NONE);
    log(`\n  -- approach ${A} --`);
    log('  ' + pad('case', 54) + pad('dmg/swing', 11) + pad('swings/ore', 12) + pad('ore/h', 9) + pad('XP/h', 9) + 'value/h');
    const show = (label: string, L: number, r: Rock, p = pickAt(L)) => { const x = at(L, r, p); log('  ' + pad(label, 54) + pad(x.dmg.toFixed(1), 11) + pad(x.swingsPerOre.toFixed(2), 12) + pad(x.ores.toFixed(0), 9) + pad(k(x.xp), 9) + k(x.gp)); return x; };
    show('Copper at 1, Bronze', 1, copper); const c99 = show('Copper at 99, Abyssal Aetherite pickaxe', 99, copper);
    show('Coal at 22, Steel', 22, coal); const co99 = show('Coal at 99, Abyssal Aetherite', 99, coal);
    show('Runic at 64, Runesteel', 64, runic); const r99 = show('Runic at 99, Abyssal Aetherite', 99, runic);
    const t95 = show('Abyssal Aetherite at 95, its own pickaxe', 95, top); const t99 = show('Abyssal Aetherite at 99', 99, top);
    // pickaxe upgrades on Runic at 80
    const ups = PICKS.filter(p => p.level >= 54).map(p => at(80, runic, p).xp); const steps = ups.slice(1).map((x, i) => x / ups[i] - 1);
    log(`  pickaxe upgrades on Runic at level 80 (Cobalt → … → Abyssal Aetherite): ${steps.map(s => '+' + pc(s)).join(', ')}`);
    const lowUps = PICKS.filter(p => p.level <= 40).map(p => at(40, coal, p).xp); log(`  Coal at 40, Steel → Mithryl pickaxe: ×${(lowUps[lowUps.length - 1] / lowUps[lowUps.length - 2]).toFixed(2)}; Copper at 40, Bronze → Mithryl: ×${(at(40, copper, PICKS[3]).xp / at(40, copper, PICKS[0]).xp).toFixed(2)}; Copper at 99, Bronze → Abyssal Aetherite: ×${(at(99, copper, aBest).xp / at(99, copper, PICKS[0]).xp).toFixed(2)}; Runic at 99, Runesteel → Abyssal Aetherite: ×${(at(99, runic, aBest).xp / at(99, runic, PICKS[6]).xp).toFixed(2)}`);
    const order: string[] = []; for (const L of [70, 80, 90, 95, 99]) { const b = best(L, NONE); order.push(`${L}: ${b.r.name.replace(' Ore', '')} ${k(b.x)}`); }
    log(`  best seam by level: ${order.join(' · ')}`);
    const h = hours(NONE);
    log(`  hours 1→99 bare: ${h.toFixed(0)}`);
    cmp[A] = { c99: c99.xp, co99: co99.xp, r99: r99.xp, t99: t99.xp, h, steps, lowGain: lowUps[lowUps.length - 1] / lowUps[lowUps.length - 2], topBest: best(99, NONE).r.id === top.id };
  }
  log('\n  summary: ' + (['A', 'B', 'C'] as const).map(A => `${A}: top ore best at 99 ${cmp[A].topBest ? 'yes' : 'NO'}, Copper@99 ${k(cmp[A].c99)}, Runic@99 ${k(cmp[A].r99)} vs top ${k(cmp[A].t99)}, Coal@40 Steel→Mithryl ×${cmp[A].lowGain.toFixed(2)}, ${cmp[A].h.toFixed(0)}h`).join('\n           '));
  check(cmp.B.topBest && cmp.B.steps.every((s: number) => s > 0.015), 'B: the top ore is the best XP at 99 and every pickaxe upgrade from Cobalt is worth more than 1.5% even on Runic at 80');
  check(cmp.A.steps.some((s: number) => s < 0.005) || cmp.A.lowGain < cmp.B.lowGain, 'A: some upgrades do (nearly) nothing once the cap binds, and strong pickaxes speed low ores less than under B');
  APPROACH = 'B'; for (const g of [0.5, 0.6, 0.7]) { GAMMA = g; priceCache.clear(); const b = best(99, NONE); log(`  B with γ = ${g}: best at 99 ${b.r.name} ${k(b.x)}; Copper@99 ${k(rate(99, copper, aBest, NONE).xp)}; Runic@99 ${k(rate(99, runic, aBest, NONE).xp)}; Runic@80 Cobalt→Abyssal Aetherite ×${(rate(80, runic, aBest, NONE).xp / rate(80, runic, PICKS[5], NONE).xp).toFixed(2)}; ${hours(NONE).toFixed(0)}h`); }
  GAMMA = 0.6; APPROACH = 'B'; priceCache.clear();

  // ================================================================ 2. rocks under the chosen model
  log('\n== 2. Proposed rock table (approach B) ==');
  log(pad('rock', 22) + pad('lvl', 5) + pad('dur', 6) + pad('hard', 6) + pad('XP/ore', 8) + pad('swings/ore', 12) + pad('ore/h', 8) + pad('XP/h own', 10) + pad('XP/h @99', 10) + pad('value/h own', 12) + 'value/h @99');
  for (const r of [...ROCKS, ...ALT]) { const a = rate(r.level, r, pickAt(r.level), NONE), b = rate(99, r, aBest, NONE);
    log(pad(r.name, 22) + pad(String(r.level), 5) + pad(String(r.dur), 6) + pad(String(r.hard), 6) + pad(xpPerOre(r).toFixed(1), 8) + pad(a.swingsPerOre.toFixed(2), 12) + pad(a.ores.toFixed(0), 8) + pad(k(a.xp), 10) + pad(k(b.xp), 10) + pad(k(a.gp), 12) + k(b.gp)); }

  log('\n== 3. Snapshots (bare, unattended, best seam, its pickaxe) ==');
  log(pad('L', 4) + pad('best seam', 20) + pad('pickaxe', 20) + pad('force', 7) + pad('hit', 7) + pad('hard/pen', 10) + pad('dur', 6) + pad('crit', 7) + pad('sw/ore', 8) + pad('stam', 7) + pad('XP/h', 8) + pad('ore/h', 7) + 'next unlock');
  const unlocks = [...new Set([...ROCKS, ...ALT].map(r => r.level))].sort((a, b) => a - b);
  for (const L of [1, 10, 25, 40, 50, 60, 75, 90, 99]) { const b = best(L, NONE).r, p = pickAt(L), x = rate(L, b, p, NONE), nx = unlocks.find(u => u > L);
    log(pad(String(L), 4) + pad(b.name.replace(' Ore', ''), 20) + pad(p.name, 20) + pad(x.F.toFixed(0), 7) + pad(x.hit.toFixed(0), 7) + pad(`${b.hard}/${p.pen}`, 10) + pad(String(b.dur), 6) + pad(pc(x.c), 7) + pad(x.swingsPerOre.toFixed(2), 8) + pad(pc(x.eff), 7) + pad(k(x.xp), 8) + pad(x.ores.toFixed(0), 7) + (nx ? `${hours(NONE, false, L, nx).toFixed(1)}h to ${nx}` : '—')); }

  log('\n== 4. Pickaxes ==');
  log(pad('pickaxe', 26) + pad('Quarry', 7) + pad('Forge', 6) + pad('avg', 5) + pad('pen', 5) + pad('value', 7) + pad('Runic@80 hit', 13) + pad('sw/ore', 8) + pad('ore/h', 7) + pad('XP/h', 8) + 'vs previous');
  let prev = 0; for (const p of PICKS) { const x = rate(80, runic, p, NONE); log(pad(p.name, 26) + pad(String(p.level), 7) + pad(String(p.forge), 6) + pad(String(p.avg), 5) + pad(String(p.pen), 5) + pad(String(p.value), 7) + pad(x.hit.toFixed(1) + (x.penShort ? ` (−${x.penShort})` : ''), 13) + pad(x.swingsPerOre.toFixed(2), 8) + pad(x.ores.toFixed(0), 7) + pad(k(x.xp), 8) + (prev ? '+' + pc(x.xp / prev - 1) : '')); prev = x.xp; }
  { const t = rate(99, top, aBest, { ...NONE, temperDmgPct: TEMPER.dmgPct }), u = rate(99, top, aBest, NONE); log(`  Abyssal Aetherite pickaxe, tempered, on Abyssal Aetherite at 99: ${k(u.xp)} → ${k(t.xp)} (+${pc(t.xp / u.xp - 1)})`); }
  log('  own pickaxe vs one tier below, on each ore at its own level:');
  for (let i = 2; i < ROCKS.length; i++) { const r = ROCKS[i], own = pickAt(r.level), below = PICKS[PICKS.indexOf(own) - 1]; log(`    ${pad(r.name, 22)} ${own.name}: +${pc(rate(r.level, r, own, NONE).xp / rate(r.level, r, below, NONE).xp - 1)} over ${below.name}`); }

  log('\n== 5. Stamina, critical strikes, penetration, damage (each separately, Abyssal Aetherite at 99, bare) ==');
  const s0 = stamina(NONE); log(`  stamina: fresh (any stamina above 0) ×1.00, Winded (at 0 until full again) ×${ST.winded}; unattended cycle ${s0.fresh.toFixed(0)} ticks fresh + ${s0.winded.toFixed(0)} winded → ${pc(s0.eff)} average; Catch Breath pressed whenever allowed → ${pc(stamina(NONE, true).eff)}`);
  for (const [n, o] of [['Iron Endurance III', { costPct: 4.5 }], ['Second Wind III', { regenPct: 4.5 }], ['both', { costPct: 4.5, regenPct: 4.5 }]] as const) { const e = stamina(add(NONE, o as any)); log(`    ${pad(n, 22)} ${pc(e.eff)} (+${pc(e.eff / s0.eff - 1)})`); }
  const b0 = rate(99, top, aBest, NONE).xp, g = (o: Partial<Mods>) => rate(99, top, aBest, add(NONE, o)).xp / b0 - 1;
  log(`  without stamina (always fresh): +${pc(1 / s0.eff - 1)} · without crits: −${pc(1 - 1 / (1 + critChance(99, NONE) * CRIT.bonus))} · penetration shortfall on the top ore (189 vs 172): −${pc(1 - penFactor(172, 189))}`);
  log(`  +1 crit point ${pc(g({ critPts: 1 }), 2)} · +1% damage ${pc(g({ dmgPct: 1 }), 2)} · +10 crit damage points ${pc(g({ critDmgPct: 10 }), 2)} · +4 penetration ${pc(g({ pen: 4 }), 2)} · +20 penetration ${pc(g({ pen: 20 }), 2)}`);

  log('\n== 6. Vein Surges and Catch Breath (active play) ==');
  for (const [n, p] of [['bare', profile('bare')], ['Sanctum 5 + everything', profile('full', { sanctum: 5, draught: 'artisans_haste' })]] as const)
    for (const [hn, h] of [['no Hall', {}], ['Vein Awareness III + Surge Mastery III', { surgeFreqPct: 18, surgeMult: 1.5 }]] as const) {
      const o = add(p, h as any), i = rate(99, top, aBest, o).xp, a = rate(99, top, aBest, o, true).xp; log(`  ${pad(n + ', ' + hn, 66)} idle ${k(i)} → active ${k(a)} (+${pc(a / i - 1)}), ${(SWINGS_H * SURGE.chance * (1 + (o.surgeFreqPct) / 100)).toFixed(0)} surges/h`); }

  log('\n== 7. Stonewright\'s Hall: each upgrade at full rank, alone ==');
  const P = { bare: profile('bare'), full: profile('full'), 'S5 all': profile('full', { sanctum: 5, draught: 'artisans_haste' }) } as Record<string, Mods>;
  log(pad('upgrade (ranks, tokens)', 40) + Object.keys(P).map(n => pad(n + ' @99', 14)).join('') + pad('bare @60', 12) + 'measure');
  let zero = 0;
  for (const u of HALL) { const e = { [u.key]: u.per * u.max } as any, act = u.key === 'surgeFreqPct' || u.key === 'surgeMult';
    const rock = u.key === 'runestonePct' ? ALT[1] : top, r60 = u.key === 'runestonePct' ? ALT[1] : best(60, NONE).r, m = (x: ReturnType<typeof rate>, rk: Rock = rock) => (u.key === 'extraOrePct' || u.key === 'runestonePct' ? x.ores : u.key === 'gemPct' ? x.gp - x.ores * rk.value : x.xp);
    const cells = Object.values(P).map(p => m(rate(99, rock, aBest, add(p, e), act)) / m(rate(99, rock, aBest, p, act)) - 1), c60 = m(rate(60, r60, pickAt(60), add(NONE, e), act), r60) / m(rate(60, r60, pickAt(60), NONE, act), r60) - 1;
    if (cells.some(c => c <= 1e-9)) zero++;
    log(pad(`${u.name} (${u.max}, ${COST[u.max]})`, 40) + cells.map(c => pad('+' + pc(c, 2), 14)).join('') + pad('+' + pc(c60, 2), 12) + (u.key === 'extraOrePct' || u.key === 'runestonePct' ? 'ore/h' : u.key === 'gemPct' ? 'gem value/h' : act ? 'XP/h, active' : 'XP/h')); }
  check(zero === 0, 'every Hall upgrade is worth something at 99 on every stack, including the strongest');
  check(HALL.length === 12 && HALL.reduce((a, u) => a + COST[u.max], 0) === 245, `12 upgrades, ${HALL.reduce((a, u) => a + COST[u.max], 0)} tokens in all`);
  const fullH = hallMods(1); log('  full Hall, unattended, XP/h at 99: ' + Object.entries(P).map(([n, p]) => `${n} +${pc(rate(99, top, aBest, add(p, fullH)).xp / rate(99, top, aBest, p).xp - 1)}`).join(' · '));

  log('\n== 8. Tempering options (Abyssal Aetherite pickaxe on Abyssal Aetherite at 99, full Hall) ==');
  for (const [n, o] of [['+3% mining damage (proposed)', { temperDmgPct: 3 }], ['+10 penetration', { pen: 10 }], ['+2 crit points', { critPts: 2 }], ['+8% pickaxe roll (before resilience)', { temperRollPct: 8 }]] as const)
    log(`  ${pad(n, 40)} ` + Object.entries(P).map(([pn, p]) => `${pn} +${pc(rate(99, top, aBest, add(add(p, fullH), o as any)).xp / rate(99, top, aBest, add(p, fullH)).xp - 1, 2)}`).join(' · ') + `; on Sunforged ore: +${pc(rate(99, ROCKS[9], aBest, add(add(P.bare, fullH), o as any)).xp / rate(99, ROCKS[9], aBest, add(P.bare, fullH)).xp - 1, 2)}`);

  log('\n== 9. Hours 1 → 99 ==');
  const T = { temperDmgPct: TEMPER.dmgPct }, tempAt = (L: number) => L >= 59;   // tempered from Forging 59 (Cobalt), like hatchets
  const H = (p: Mods, extra: Partial<Mods> = {}, active = false, a = 1, b = 99) => hours(add(p, extra), active, a, b);
  const rows: [string, Profile, BenchOpts, number][] = [['unbuffed', 'bare', {}, 240], ['geared', 'geared', {}, 240], ['fully buffed', 'full', {}, 240], ['full + Haste', 'full', { draught: 'artisans_haste' }, 240],
    ['tier-5 Sanctum, unbuffed', 'bare', { sanctum: 5 }, 168], ['tier-5 Sanctum + everything', 'full', { sanctum: 5, draught: 'artisans_haste' }, 168]];
  log(pad('profile', 32) + pad('no Hall', 10) + pad('half Hall', 11) + pad('full Hall', 11) + pad('+tempered', 11) + pad('+cape', 9) + 'active');
  for (const [n, pr, o, floor] of rows) { const p = profile(pr, o); const ft = { ...fullH, ...T }, fc = { ...ft, surgeFreqPct: (fullH.surgeFreqPct ?? 0) + 50, extraOrePct: (fullH.extraOrePct ?? 0) + 5 }; const v = [H(p), H(p, hallMods(0.5)), H(p, fullH), H(p, ft), H(p, fc), H(p, fc, true)];
    log(pad(n, 32) + v.map((x, i) => pad(x.toFixed(0) + 'h', i === 0 ? 10 : i < 4 ? 11 : 9)).join(''));
    check((pr !== 'bare' || o.sanctum ? true : v[0] >= 240 && v[0] <= 504 - 10) && v.every((x, i) => i === 0 || x <= v[i - 1] + 1e-9) && (pr !== 'bare' || o.sanctum || v[0] <= 504), `${n}: ${v[0].toFixed(0)}h with no Hall, ${Math.min(...v.slice(0, 5)).toFixed(0)}h unattended with everything (each investment faster than the one before${pr === 'bare' && !o.sanctum ? '; casual idle inside 240–504h with 10h margin' : '; the old ' + floor + 'h floor is a reference only'}); seizing every surge and Catch Breath: ${v[5].toFixed(0)}h`); }
  log('  segments, unbuffed, no Hall: ' + [[1, 10], [10, 25], [25, 50], [50, 75], [75, 90], [90, 99], [1, 40]].map(([a, b]) => `${a}–${b} ${H(P.bare, {}, false, a, b).toFixed(1)}h`).join(' · '));
  log('  segments, unbuffed, full Hall: ' + [[1, 10], [10, 25], [25, 50], [50, 75], [75, 90], [90, 99], [1, 40]].map(([a, b]) => `${a}–${b} ${H(P.bare, fullH, false, a, b).toFixed(1)}h`).join(' · '));
  log(`  today (pacing.ts): 493h bare, 390h geared, 354h full. The cape adds no unattended XP, so the +cape column equals +tempered.`);

  // ================================================================ 10. final tuning pass: options for wider margins
  log('\n== 10. Speed-conversion and share options (unattended hours; casual ceiling 504h; the 168h floor is now a reference, not a limit) ==');
  const sAll = profile('full', { sanctum: 5, draught: 'artisans_haste' }), fullAll = { ...fullH, ...T, extraOrePct: (fullH.extraOrePct ?? 0) + 5 };
  const opts: [string, Partial<typeof TUNE>][] = [['first draft (speed ×1.00, shares ×1.00)', { SPEED_CONV: 1, SHARE_SCALE: 1 }], ['shares ×1.025 only', { SHARE_SCALE: 1.025 }],
    ['speed ×0.85, shares ×1.025', { SPEED_CONV: 0.85, SHARE_SCALE: 1.025 }], ['speed ×0.80, shares ×1.025 (approved before the min/max philosophy, replaced)', { SPEED_CONV: 0.8, SHARE_SCALE: 1.025 }], ['speed ×1.00, shares ×1.025 (approved, in the game)', { SPEED_CONV: 1, SHARE_SCALE: 1.025 }], ['speed ×0.75, shares ×1.03', { SPEED_CONV: 0.75, SHARE_SCALE: 1.03 }],
    ['speed into force (before resilience), shares ×1.025', { SPEED_INTO_FORCE: true, SHARE_SCALE: 1.025 }]];
  log(pad('option', 54) + pad('unbuffed', 10) + pad('geared', 9) + pad('full', 8) + pad('full Hall+temp', 15) + pad('S5 bare', 9) + pad('S5 all', 8) + pad('S5 all+Hall+temp', 18) + pad('XP/h 99 bare', 13) + 'XP/h 99 S5 all');
  const base = { ...TUNE };
  for (const [n, o] of opts) { Object.assign(TUNE, base, o); priceCache.clear();
    const v = [hours(P.bare), hours(profile('geared')), hours(P.full), hours(add(P.full, fullAll)), hours(profile('bare', { sanctum: 5 })), hours(sAll), hours(add(sAll, fullAll))];
    log(pad(n, 54) + v.map((x, i) => pad(x.toFixed(0) + 'h', [10, 9, 8, 15, 9, 8, 18][i])).join('') + pad(k(rate(99, top, aBest, NONE).xp), 13) + k(rate(99, top, aBest, sAll).xp)); }
  Object.assign(TUNE, base); priceCache.clear();

  // ================================================================ 11. active / idle ratio by level and method
  log('\n== 11. Active ÷ unattended (every surge seized, Catch Breath on cooldown; no Hall, no cape) ==');
  const methods: [string, (L: number) => Rock | undefined][] = [['best seam', L => best(L, NONE).r], ['Copper (out-levelled)', () => copper], ['Coal', L => L >= 22 ? coal : undefined],
    ['Deep Runestone Seam', L => L >= 40 ? ALT[1] : undefined], ['Geode / Crystal Geode Bed', L => L >= 70 ? ALT[3] : L >= 30 ? ALT[2] : undefined], ['Coal / Abyssal Shaft', L => L >= 90 ? ALT[5] : L >= 65 ? ALT[4] : undefined]];
  log(pad('method', 28) + [10, 30, 50, 70, 90, 99].map(L => pad('L' + L, 9)).join(''));
  for (const [n, f] of methods) log(pad(n, 28) + [10, 30, 50, 70, 90, 99].map(L => { const r = f(L); if (!r) return pad('—', 9); const i = rate(L, r, pickAt(L), NONE).xp, a = rate(L, r, pickAt(L), NONE, true).xp; return pad('×' + (a / i).toFixed(3), 9); }).join(''));
  for (const [n, o] of [['+ Vein Awareness III, Surge Mastery III', { surgeFreqPct: 18, surgeMult: 1.5 }], ['+ those and the cape', { surgeFreqPct: 68, surgeMult: 1.5 }]] as const)
    log(pad('best seam ' + n, 28) + [10, 30, 50, 70, 90, 99].map(L => { const r = best(L, NONE).r, i = rate(L, r, pickAt(L), add(NONE, o as any)).xp, a = rate(L, r, pickAt(L), add(NONE, o as any), true).xp; return pad('×' + (a / i).toFixed(3), 9); }).join(''));
  { const surgeOnly = (L: number) => { const r = best(L, NONE).r, i = rate(L, r, pickAt(L), NONE).xp; const keep = ST.catchCooldown; ST.catchCooldown = 1e9; const a = rate(L, r, pickAt(L), NONE, true).xp; ST.catchCooldown = keep; return a / i; };
    log(`  of which Vein Surges alone (Catch Breath never pressed): ${[10, 50, 99].map(L => 'L' + L + ' ×' + surgeOnly(L).toFixed(3)).join(', ')}`); }

  // ================================================================ 12. Heartwood demand
  log('\n== 12. Heartwood demand (tempering) ==');
  const ladder = TEMPER.heartwood, tiers = ['Cobalt', 'Runesteel', 'Drakeforged', 'Aetherium', 'Sunforged', 'Abyssal Aetherite'];
  log('  tier: hatchet + pickaxe = per tier; running total');
  let run = 0; tiers.forEach((tn, i) => { run += 2 * ladder[i]; log(`  ${pad(tn, 18)} ${ladder[i]} + ${ladder[i]} = ${2 * ladder[i]}; ${run}`); });
  const hw = [5.61, 7.26, 8.55];   // Heartwood/h at the best grove at 99: unbuffed, full Lodge, strongest (tools/balance/forestry.ts section 6)
  log(`  every tier of both tools: ${run} Heartwood = ${(run / hw[0]).toFixed(0)}h unbuffed, ${(run / hw[1]).toFixed(0)}h with a full Lodge, ${(run / hw[2]).toFixed(0)}h on the strongest Forestry build`);
  log(`  only the final tier of both tools: ${2 * ladder[5]} = ${(2 * ladder[5] / hw[0]).toFixed(0)}h unbuffed`);

  // ================================================================ 13. every Hall upgrade at the true maximum (all other upgrades, tempering, cape, strongest buffs)
  log('\n== 13. Each Hall upgrade\'s own value with everything else already in place (tier-5 Sanctum + everything, full Hall, tempered, cape) ==');
  { const capeM = { surgeFreqPct: 50, extraOrePct: 5 }; let worst = Infinity;
    for (const u of HALL) { const act = u.key === 'surgeFreqPct' || u.key === 'surgeMult', rock = u.key === 'runestonePct' ? ALT[1] : top;
      const withAll = add(add(sAll, { ...fullH, ...T }), capeM), without = add(withAll, { [u.key]: -u.per * u.max } as any);
      const m = (x: ReturnType<typeof rate>) => (u.key === 'extraOrePct' || u.key === 'runestonePct' ? x.ores : u.key === 'gemPct' ? x.gp - x.ores * rock.value : x.xp);
      const g = m(rate(99, rock, aBest, withAll, act)) / m(rate(99, rock, aBest, without, act)) - 1; worst = Math.min(worst, g);
      log(`  ${pad(u.name, 20)} +${pc(g, 2)} ${u.key === 'extraOrePct' || u.key === 'runestonePct' ? 'ore/h' : u.key === 'gemPct' ? 'gem value/h' : act ? 'XP/h (active)' : 'XP/h'}`); }
    check(worst > 0.005, `every upgrade is worth at least 0.5% with everything else in place (lowest +${pc(worst, 2)})`); }

  // ================================================================ 14. the three playstyles (min/max philosophy)
  log('\n== 14. Playstyles: casual idle, geared idle, optimized idle, optimized + hypothetical future buffs, optimized active ==');
  log('  FUTURE scenarios are hypothetical placeholders for Apothecary potions, Soulbinding familiars and Construction perks; none is designed content.');
  const capeIdle = { surgeFreqPct: 50, extraOrePct: 5 }, opt = add(add(sAll, { ...fullH, ...T }), capeIdle);
  const FUT: [string, Partial<Mods>][] = [['future S: +10% mining damage (one potion)', { dmgPct: 10 }], ['future M: +25% damage, +5% XP (potion + familiar)', { dmgPct: 25, xpPct: 5 }],
    ['future L: +50% damage, +10% XP, +5 crit pts (potion + familiar + house)', { dmgPct: 50, xpPct: 10, critPts: 5 }]];
  const rows14: [string, Mods, boolean][] = [['1. casual idle (level pickaxe, no Hall, no buffs)', NONE, false], ['2. geared idle (gear, relic, familiar; no Hall)', profile('geared'), false],
    ['3. optimized idle (tier-5 Sanctum, all buffs, full Hall, tempered, cape)', opt, false], ...FUT.map(([n, o]) => ['4. optimized idle + ' + n, add(opt, o), false] as [string, Mods, boolean]),
    ['5. optimized active (3 + every surge and Catch Breath)', opt, true], ['5. optimized active + Brass Astrolabe (surges twice as often)', add(opt, { surgeFreqPct: 100 }), true], ['5. optimized active + future M', add(opt, FUT[1][1]), true]];
  log(pad('profile', 86) + pad('XP/h @99', 10) + pad('ore/h @99', 11) + pad('stamina', 9) + pad('1→99', 8) + 'vs casual');
  let hCasual = 0, prevH = Infinity, mono = true;
  for (const [n, o, act] of rows14) { const r99 = rate(99, top, aBest, o, act), h = hours(o, act), e = stamina(o, act).eff; if (!hCasual) hCasual = h;
    if (!n.startsWith('5. optimized active +') && !n.startsWith('4.') && h > prevH + 1e-9) mono = false; if (!n.startsWith('4.') && !n.startsWith('5. optimized active +')) prevH = h;
    log(pad(n, 86) + pad(k(r99.xp), 10) + pad(r99.ores.toFixed(0), 11) + pad(pc(e), 9) + pad(h.toFixed(0) + 'h', 8) + '×' + (hCasual / h).toFixed(2)); }
  check(mono, 'each playstyle step (casual → geared → optimized → active) is faster than the one before');
  check(hCasual >= 240 && hCasual <= 494, `casual idle 1→99 is ${hCasual.toFixed(0)}h, inside 240–504h with 10h of margin`);
  { const big = add(opt, { dmgPct: 200, xpPct: 30 }), r = rate(99, top, aBest, big); log(`  stress test (+200% damage, +30% XP on top of optimized): ${k(r.xp)} XP/h, ${r.swingsPerOre.toFixed(2)} swings/ore on the top ore — growth stays linear in the bonus (additive pool), no runaway; the one-ore-per-swing limit is ${(r.swingsPerOre > 1) ? 'not reached' : 'REACHED'} on the top ore`);
    check(r.swingsPerOre > 1, 'even +200% damage on top of everything does not hit the one-ore-per-swing limit on the top ore'); }

  // ================================================================ 15. Hall per-rank sizes: recommended (min/max) vs the earlier floor-limited set
  log('\n== 15. Hall rank sizes: the approved set against the Lodge-strength min/max proposal (not approved), speed at 100% ==');
  { const OLD: Record<string, number> = { stonebreaker: 1, deep_penetration: 2, iron_endurance: 2, second_wind: 2, critical_insight: 1, shattering_force: 1.5, mineral_wisdom: 0.4 };   // the min/max proposal
    const set = (old: boolean) => { const o: any = {}; for (const u of HALL) o[u.key] = (o[u.key] ?? 0) + (old && OLD[u.id] !== undefined ? OLD[u.id] : u.per) * u.max; return o as Partial<Mods>; };
    for (const [n, old] of [['approved ranks', false], ['min/max ranks (proposal)', true]] as const) { const h = set(old); const g = (p: Mods) => rate(99, top, aBest, add(p, h)).xp / rate(99, top, aBest, p).xp - 1;
      log(`  ${pad(n, 24)} full Hall: casual +${pc(g(NONE))}, optimized +${pc(g(sAll))}; casual with full Hall ${hours(add(NONE, h)).toFixed(0)}h; optimized idle ${hours(add(add(sAll, h), { ...T, ...capeIdle })).toFixed(0)}h; active stamina with Catch Breath ${pc(stamina(add(NONE, h), true).eff)}`); }
    log("  Forester's Lodge for comparison: unbuffed 482h → 420h with a full Lodge (+14.8% XP/h).");
    const keep = TUNE.SPEED_CONV; TUNE.SPEED_CONV = 1; priceCache.clear(); const sF = profile('full', { sanctum: 5, draught: 'artisans_haste' }), hP = set(true);
    log(`  speed at 100% (approved) + min/max ranks (proposal): casual ${hours(NONE).toFixed(0)}h, geared ${hours(profile('geared')).toFixed(0)}h, optimized idle ${hours(add(add(sF, hP), { ...T, ...capeIdle })).toFixed(0)}h, optimized active ${hours(add(add(sF, hP), { ...T, ...capeIdle }), true).toFixed(0)}h`);
    TUNE.SPEED_CONV = keep; priceCache.clear();
    check(stamina(add(NONE, set(true)), true).eff < 0.995, 'with the full Hall and Catch Breath the Winded phase still exists, so stamina upgrades keep their value for active players'); }
  console.log(failures ? `\n${failures} QUARRYING DESIGN CHECK(S) FAILED` : 'all quarrying design checks passed');
  if (failures) process.exit(1);
}
