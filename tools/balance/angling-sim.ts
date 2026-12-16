// Angling design: tick-by-tick simulation of the PROPOSED rules (design phase: nothing here changes the game).
// It rolls every cast, bite, landing, bycatch, extra fish, double action, Feeding Frenzy, bait use and rare find on a seeded
// mulberry32 stream, the way the engine would, and checks tools/balance/angling.ts's expected-value formulas against it.
// Run: bun tools/balance/angling-sim.ts            full report
//      bun tools/balance/angling-sim.ts --quiet    checks only
import { XP_TABLE } from '../../src/engine/core';
import { FISH } from '../../src/data/content';
import { ITEMS } from '../../src/data/content';
import * as A from './angling';

const quiet = process.argv.includes('--quiet'), log = (...a: unknown[]) => { if (!quiet) console.log(...a); };
let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) failures++; if (!ok || !quiet) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
const pad = (s: unknown, n: number) => String(s).padEnd(n), pc = (x: number, d = 1) => (x * 100).toFixed(d) + '%', k = (x: number) => (x / 1000).toFixed(1) + 'k';

/** Proposed finds: today's per-catch chances × RARE_SCALE (Pearl Lure ×2, Treasure/Pearl Diver relative). */
export const RARE_SCALE = 1.6, OIL = 0.06, LURES_PER_PEARL = 12;
/** Pearl Fragments keep today's per-catch chance (×1): with ×1.6 Pearl Lures would pay for themselves and Bait Saver would do nothing (section 4). */
export const PEARL_SCALE = 1.0;
let pearlOverride: number | null = null;
const rareScale = () => RARE_SCALE, pearlScale = () => pearlOverride ?? PEARL_SCALE;
/** The same run with the Pearl Fragment chance scaled (×1 = today's per-catch chance, ×1.6 = the first draft). */
export function runScaled(scale: number, o: RunOpts) { pearlOverride = scale; try { return run(o); } finally { pearlOverride = null; } }
export interface Bait { id: 'none' | 'grubs' | 'spinner' | 'lure'; bitePct: number; extraPct: number; rareMult: number }
export const BAITS: Record<Bait['id'], Bait> = { none: { id: 'none', bitePct: 0, extraPct: 0, rareMult: 1 }, grubs: { id: 'grubs', bitePct: 8, extraPct: 0, rareMult: 1 },
  spinner: { id: 'spinner', bitePct: 0, extraPct: 6, rareMult: 1 }, lure: { id: 'lure', bitePct: 10, extraPct: 0, rareMult: 2 } };
export interface Extra { baitSavePct: number; casketPct: number; pearlPct: number; oilPct: number }
export const NO_EXTRA: Extra = { baitSavePct: 0, casketPct: 0, pearlPct: 0, oilPct: 0 };

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const fishRow = (id: string) => FISH.find(f => f.id === id)!;

/** Tide Pearls (proposed): a landed fish at a spot of level 35 or more yields one with chance (its base XP) / TIDE_XP, so pearls
 *  come with XP, not with time: every build earns about the same number on the way to 99. No bonus changes the chance. */
export const TIDE_XP = 130000, TIDE_MIN_SPOT = 35;
/** Rig costs in Tide Pearls (each tier consumes the one before) and the order a player builds them in the climb. */
export const RIG_COST = [3, 6, 12];
export interface RigPlan { order: A.RigId[] }
export interface RunOpts { level?: number; spot?: A.Spot; mods: A.Mods | ((L: number) => A.Mods); active: boolean; bait?: Bait['id']; lureStock?: 'infinite' | 'self'; extra?: Extra;
  ticks?: number; toXp?: number; startLevel?: number; seed?: number; tool?: (L: number, s: A.Spot) => A.Tool; capeAt99?: boolean;
  /** A fixed rig and tier (tier still limited by the tool), or a plan: build rigs from Tide Pearls as they come and use the best XP rig owned. */
  rig?: { id: A.RigId; tier: number } | RigPlan }
export interface RunOut { ticks: number; xp: number; casts: number; bites: number; landed: number; fish: number; frenzies: number; seized: number; blocked: number;
  empowered: number; caskets: number; pearls: number; oil: number; baitUsed: number; lureTicks: number; levelTicks: Record<number, number>; gc: number;
  bottles: number; prizes: number; tide: number; rigsAt: string[] }

/** Simulates tick by tick. Fixed level and spot (level/spot/ticks), or a 1→toXp climb that picks the best spot by the calculator's preview each level. */
export function run(o: RunOpts): RunOut {
  const r = rng(o.seed ?? 12345), ex = o.extra ?? NO_EXTRA;
  const climbing = o.toXp !== undefined;
  let L = o.level ?? o.startLevel ?? 1, xp = climbing ? XP_TABLE[L] : 0;
  const out: RunOut = { ticks: 0, xp: 0, casts: 0, bites: 0, landed: 0, fish: 0, frenzies: 0, seized: 0, blocked: 0, empowered: 0, caskets: 0, pearls: 0, oil: 0, baitUsed: 0, lureTicks: 0, levelTicks: {}, gc: 0,
    bottles: 0, prizes: 0, tide: 0, rigsAt: [] };
  // rigs: a fixed one, or built from Tide Pearls in plan order (owned tier per family, -1 = none)
  const owned: Record<string, number> = { steady: -1, trolling: -1, baitkeeper: -1, glimmer: -1 };
  let tideBank = 0;
  const plan = o.rig && 'order' in o.rig ? o.rig : null;
  if (o.rig && !plan) owned[(o.rig as any).id] = (o.rig as any).tier;
  const build = () => { if (!plan) return; for (;;) { const fam = plan.order.find(f => owned[f] < 2); if (!fam) return; const next = owned[fam] + 1;
      if (tideBank < RIG_COST[next]) return; tideBank -= RIG_COST[next]; owned[fam] = next; out.rigsAt.push(`${A.RIGS[fam].name} ${['I', 'II', 'III'][next]} at ${L}`); } };
  let rig: { id: A.RigId; tier: number } | null = null;
  const chooseRig = () => { const cands = (Object.keys(owned) as A.RigId[]).filter(f => owned[f] >= 0 && f !== 'glimmer').map(f => ({ id: f, tier: Math.min(owned[f], A.rigTierFor(tool.level, 2)) })).filter(r => r.tier >= 0);
    if (!plan && o.rig) { const r = o.rig as { id: A.RigId; tier: number }; const tier = Math.min(r.tier, A.rigTierFor(tool.level, 2)); rig = tier >= 0 ? { id: r.id, tier } : null; return; }
    rig = cands.sort((a, b) => A.rate(L, spot, A.add(m, A.RIGS[b.id].tiers[b.tier].mods), o.active).xp - A.rate(L, spot, A.add(m, A.RIGS[a.id].tiers[a.tier].mods), o.active).xp)[0] ?? null; };
  let lures = o.lureStock === 'self' ? 0 : Infinity;
  let prog = 0, window = 0, empowered = 0;
  const modsAt = (lv: number) => { const m = typeof o.mods === 'function' ? o.mods(lv) : o.mods; return o.capeAt99 && lv >= 99 ? A.add(m, { frenzyFreqPct: 50, extraPct: 5 }) : m; };
  let m = modsAt(L), spot = o.spot ?? A.best(L, m, o.active).s, tool = (o.tool ?? ((lv, s) => A.toolAt(s.slot, lv)))(L, spot);
  const spotFor = (lv: number) => o.spot ?? A.best(lv, modsAt(lv), o.active).s;
  const T = o.ticks ?? Infinity;
  let mr = m;   // the mods with the rig in
  const applyRig = () => { chooseRig(); mr = rig ? A.add(m, A.RIGS[rig.id].tiers[rig.tier].mods) : m; };
  applyRig();
  while (out.ticks < T && (!climbing || xp < o.toXp!)) {
    out.ticks++;
    if (window > 0 && --window === 0) { /* an unseized Frenzy closes */ }
    const baitOn = (o.bait ?? 'none') !== 'none' && lures > 0, bait = baitOn ? BAITS[o.bait!] : BAITS.none;
    if (bait.id === 'lure') out.lureTicks++;
    prog += Math.min(A.TUNE.CAST_CAP, 1 + A.TUNE.SPEED_CONV * mr.speedPct / 100);
    if (prog < 4) continue;
    prog -= 4; out.casts++;
    const free = window === 0 && empowered === 0;
    let bit: boolean;
    if (empowered > 0) { empowered--; out.empowered++; bit = true; }
    else bit = r() < A.bite(spot, tool, A.add(mr, { baitBitePct: bait.bitePct }));
    if (bit) {
      out.bites++;
      const by = spot.bycatch && r() < Math.max(0, A.BYCATCH_SHARE - (mr.trollPct ?? 0) / 100), fishId = by ? spot.bycatch! : spot.fish;
      if (r() < A.land(L, fishId, tool, mr)) {
        out.landed++;
        const proc = r() < mr.xpMult - 1 ? 2 : 1;   // a double action: double XP and, for gathering, double fish
        const baseXp = A.xpPer(A.SPOTS.find(s => s.fish === fishId)!), gain = baseXp * (1 + mr.xpPct / 100) * proc;
        xp += gain; out.xp += gain;
        const n = proc + (r() < (mr.extraPct + bait.extraPct * (1 + (mr.baitPotencyPct ?? 0) / 100)) / 100 ? 1 : 0);
        out.fish += n; out.gc += n * fishRow(fishId).value;
        const rigTier = rig ? A.RIGS[rig.id].tiers[rig.tier] : null, useCut = rigTier?.baitUsePct ?? 0, fm = rigTier?.findMult ?? 1;
        if (baitOn && !(r() < 1 - (1 - ex.baitSavePct / 100) * (1 - useCut / 100))) { out.baitUsed++; lures--; }
        const f = fishRow(fishId);
        if (r() < f.casket * rareScale() * bait.rareMult * fm * (1 + ex.casketPct / 100)) out.caskets++;
        if (f.pearl && r() < f.pearl * pearlScale() * bait.rareMult * fm * (1 + ex.pearlPct / 100)) { out.pearls++; if (o.lureStock === 'self') lures += LURES_PER_PEARL; }
        if (f.level >= 40 && r() < OIL * rareScale() * fm * (1 + ex.oilPct / 100)) out.oil++;
        if (r() < (1 / 600) * bait.rareMult * fm) out.bottles++;
        if (r() < (1 / 2000) * bait.rareMult * fm) out.prizes++;
        if (spot.level >= TIDE_MIN_SPOT && r() < baseXp / TIDE_XP) { out.tide++; tideBank++; build(); applyRig(); }
      }
    }
    // Feeding Frenzy: rolled only on a free cast; one at a time
    if (free) {
      if (r() < A.FRENZY.chance * (1 + mr.frenzyFreqPct / 100)) {
        out.frenzies++;
        if (o.active) { out.seized++; empowered = A.FRENZY.casts + mr.frenzyCasts; } else window = A.FRENZY.ticks;
      }
    } else out.blocked++;
    if (climbing) {
      while (L < 99 && xp >= XP_TABLE[L + 1]) {
        out.levelTicks[L] = out.ticks; L++;
        m = modsAt(L); spot = spotFor(L); tool = (o.tool ?? ((lv, s) => A.toolAt(s.slot, lv)))(L, spot); applyRig();
      }
    }
  }
  return out;
}
const hrs = (t: number) => t / 6000;

if (import.meta.main) {
  const P = { bare: A.NONE, opt: A.add(A.profile('full', { sanctum: 5, draught: 'artisans_haste' }), A.guildMods()) };
  const lure = { baitBitePct: 10 };
  const optAt = new Map<number, A.Mods>();
  const optL = (L: number) => { if (!optAt.has(L)) optAt.set(L, A.add(A.profile('full', { sanctum: 5, draught: 'artisans_haste' }, L), A.guildMods())); return optAt.get(L)!; };

  // ================================================================ 1. Feeding Frenzy in real ticks
  log('== 1. Feeding Frenzy, real ticks against the calculator (200 h at a fixed spot and level each) ==');
  log('   Frenzies roll only on free casts: never while a window is open or seized casts are running. Seized at once.');
  log(pad('case', 58) + pad('frenzies/h', 12) + pad('blocked casts', 15) + pad('ticks ×', 10) + pad('calc ×', 10) + pad('first draft ×', 15) + 'diff');
  const top = A.SPOTS[A.SPOTS.length - 1], mid = A.SPOTS.find(s => s.fish === 'shark')!;
  const cases: [string, number, A.Spot, A.Mods, Bait['id']][] = [
    ['Shark at 70, bare', 70, mid, A.NONE, 'none'],
    ['Kraken at 99, bare + cape', 99, top, A.add(A.NONE, { frenzyFreqPct: 50 }), 'none'],
    ['Kraken at 99, full Guild + cape', 99, top, A.add(A.add(A.NONE, A.guildMods()), { frenzyFreqPct: 50 }), 'none'],
    ['Kraken at 99, strongest + cape + lures', 99, top, A.add(A.add(P.opt, { frenzyFreqPct: 50 }), lure), 'none'],
    ['Kraken at 99, strongest + cape + lures + Brass Astrolabe', 99, top, A.add(A.add(P.opt, { frenzyFreqPct: 150 }), lure), 'none'],
  ];
  let worst = 0;
  for (const [name, L, s, mods, bait] of cases) {
    const T = 1200000, a = run({ level: L, spot: s, mods, active: true, ticks: T, seed: 7, bait }), i = run({ level: L, spot: s, mods, active: false, ticks: T, seed: 7, bait });
    const g = a.xp / i.xp, c = A.rate(L, s, mods, true).xp / A.rate(L, s, mods).xp;
    A.setRenewal(false); const d = A.rate(L, s, mods, true).xp / A.rate(L, s, mods).xp; A.setRenewal(true);
    worst = Math.max(worst, Math.abs(g / c - 1));
    log(pad(name, 58) + pad((a.frenzies / hrs(T)).toFixed(1), 12) + pad(pc(a.blocked / a.casts), 15) + pad(g.toFixed(3), 10) + pad(c.toFixed(3), 10) + pad(d.toFixed(3), 15) + ((g / c - 1) * 100).toFixed(2) + '%');
  }
  check(worst < 0.012, `the corrected calculator matches real ticks within 1.2% on every Frenzy case (worst ${pc(worst, 2)})`);
  { // an idle player: windows open and close, nothing changes
    const T = 120000, i = run({ level: 99, spot: top, mods: A.NONE, active: false, ticks: T, seed: 9 }), e = A.rate(99, top, A.NONE).xp * hrs(T);
    check(Math.abs(i.xp / e - 1) < 0.015 && i.seized === 0, `idle: unseized Frenzies change nothing (${k(i.xp / hrs(T))} XP/h in ticks, ${k(e / hrs(T))} expected)`);
  }

  // ================================================================ 2. full climbs, 1→99 in ticks
  log('\n== 2. 1→99 in real ticks against the calculator (best spot by preview each level, own-tier tool; cape from 99 only) ==');
  const climbs: [string, (L: number) => A.Mods, boolean, Bait['id'], A.Mods, boolean][] = [
    ['casual idle', () => A.NONE, false, 'none', A.NONE, false],
    ['strongest idle (tier-5 Sanctum, Haste, full Guild)', optL, false, 'none', P.opt, false],
    ['strongest idle + Pearl Lures', L => A.add(optL(L), lure), false, 'none', A.add(P.opt, lure), false],
    ['strongest active (every Frenzy, lures)', L => A.add(optL(L), lure), true, 'none', A.add(P.opt, lure), true],
    ['strongest active + Brass Astrolabe', L => A.add(optL(L), A.add(lure, { frenzyFreqPct: 100 })), true, 'none', A.add(P.opt, A.add(lure, { frenzyFreqPct: 100 })), true],
  ];
  log(pad('playstyle', 54) + pad('ticks', 10) + pad('calculator', 12) + 'diff');
  const climbResult: Record<string, number> = {};
  for (const [name, mods, active, bait, calcMods] of climbs) {
    const out = run({ mods, active, bait, toXp: XP_TABLE[99], startLevel: 1, seed: 21, capeAt99: true });
    let calc = 0; for (let L = 1; L < 99; L++) calc += (XP_TABLE[L + 1] - XP_TABLE[L]) / A.best(L, typeof mods === 'function' ? mods(L) : calcMods, active).x;
    climbResult[name] = hrs(out.ticks);
    log(pad(name, 54) + pad(hrs(out.ticks).toFixed(1) + 'h', 10) + pad(calc.toFixed(1) + 'h', 12) + ((hrs(out.ticks) / calc - 1) * 100).toFixed(2) + '%');
    check(Math.abs(hrs(out.ticks) / calc - 1) < 0.02, `${name}: the climb in ticks agrees with the calculator within 2%`);
  }

  // ================================================================ 3. the Guild, upgrade by upgrade, in ticks
  log('\n== 3. Tidekeeper\'s Guild in real ticks: each upgrade at full rank against none (strongest idle at 99, Kraken, Pearl Lures, everything else in place) ==');
  const base = A.add(P.opt, { frenzyFreqPct: 50 });   // the cape is worn at 99; Pearl Lures come in as real bait (bait: 'lure'), not as a modifier
  const fullEx: Extra = { baitSavePct: 20, casketPct: 20, pearlPct: 20, oilPct: 30 };
  const T3 = 600000;
  const ref = { idle: run({ level: 99, spot: top, mods: base, active: false, ticks: T3, seed: 31, bait: 'lure', lureStock: 'self', extra: fullEx }),
    active: run({ level: 99, spot: top, mods: base, active: true, ticks: T3, seed: 31, bait: 'lure', lureStock: 'self', extra: fullEx }) };
  log(pad('upgrade', 18) + pad('needs', 14) + pad('measure', 26) + pad('with', 12) + pad('without', 12) + 'gain');
  for (const u of A.GUILD) {
    const activeOnly = u.key === 'frenzyFreqPct' || u.key === 'frenzyCasts';
    const without = { ...base } as any, ex = { ...fullEx } as any;
    if (u.key in A.NONE) without[u.key] -= u.max * u.per;
    else ex[({ baitSave: 'baitSavePct', rare: 'casketPct', pearl: 'pearlPct', oil: 'oilPct' } as any)[u.key]] = 0;
    const w = run({ level: 99, spot: top, mods: without, active: activeOnly, ticks: T3, seed: 31, bait: 'lure', lureStock: 'self', extra: ex }), r0 = activeOnly ? ref.active : ref.idle;
    const pick: [string, (x: RunOut) => number] = u.key === 'extraPct' ? ['fish/h', x => x.fish] : u.key === 'baitSave' ? ['Pearl Lure uptime', x => x.lureTicks / x.ticks]
      : u.key === 'rare' ? ['Sunken Caskets/h', x => x.caskets] : u.key === 'pearl' ? ['Pearl Fragments/h', x => x.pearls] : u.key === 'oil' ? ['Deep-Sea Fish Oil/h', x => x.oil] : ['XP/h', x => x.xp];
    const per = (x: RunOut) => pick[0].includes('uptime') ? pick[1](x) : pick[1](x) / hrs(x.ticks), a = per(r0), b = per(w), g = a / b - 1;
    log(pad(u.name, 18) + pad(activeOnly ? 'interaction' : 'nothing', 14) + pad(pick[0], 26) + pad(pick[0].includes('uptime') ? pc(a) : a < 100 ? a.toFixed(2) : k(a), 12) + pad(pick[0].includes('uptime') ? pc(b) : b < 100 ? b.toFixed(2) : k(b), 12) + '+' + pc(g, 2));
    check(g > 0.004, `${u.name}: a measurable gain in real ticks (${'+' + pc(g, 2)} ${pick[0]})`);
  }

  // ================================================================ 4. bait: what Bait Saver is for
  log('\n== 4. Pearl Lures made only from the pearls you catch (12 lures a fragment), Kraken at 99, strongest idle, Pearl Diver 5 ==');
  log(pad('pearl chance', 13) + pad('Bait Saver', 12) + pad('lure uptime', 13) + pad('pearls/h', 10) + pad('lures used/h', 14) + 'XP/h');
  for (const scale of [1, 1.6]) for (const save of [0, 20]) {
    const out = runScaled(scale, { level: 99, spot: top, mods: base, active: false, ticks: T3, seed: 41, bait: 'lure', lureStock: 'self', extra: { ...fullEx, baitSavePct: save } });
    log(pad('×' + scale, 13) + pad(save + '%', 12) + pad(pc(out.lureTicks / out.ticks), 13) + pad((out.pearls / hrs(out.ticks)).toFixed(1), 10) + pad((out.baitUsed / hrs(out.ticks)).toFixed(0), 14) + k(out.xp / hrs(out.ticks)));
  }
  const g0 = runScaled(1.6, { level: 99, spot: top, mods: base, active: false, ticks: T3, seed: 41, bait: 'grubs', extra: fullEx });
  log(`  Marsh Grubs instead (bought, 2 GC, then 3 GC from the Exchange): ${(g0.baitUsed / hrs(g0.ticks)).toFixed(0)} a hour, about ${((g0.baitUsed / hrs(g0.ticks)) * Math.ceil(2 * 1.3)).toFixed(0)} GC an hour`);

  // ================================================================ 5. tools and line strength
  log('\n== 5. Tools at each spot\'s own level: landing chance with the own-tier tool, one tier older, and the starting tool ==');
  log(pad('spot', 22) + pad('lvl', 5) + pad('weight', 8) + pad('own tier', 22) + pad('one older', 22) + pad('starting', 22) + 'XP vs own (older / starting)');
  let worstOlder = 1;
  for (const s of A.SPOTS) {
    const list = (s.slot === 'rod' ? A.RODS : A.HARPOONS).filter(t => t.level <= s.level), own = list[list.length - 1], older = list[Math.max(0, list.length - 2)], first = list[0];
    const l = (t: A.Tool) => A.land(s.level, s.fish, t, A.NONE), xo = (t: A.Tool) => A.rate(s.level, s, A.NONE, false, t).xp / A.rate(s.level, s, A.NONE, false, own).xp;
    if (older !== own) worstOlder = Math.min(worstOlder, xo(older));
    log(pad(s.name, 22) + pad(s.level, 5) + pad(A.weight(s.fish), 8) + pad(`${own.name.split(' ')[0]} ${pc(l(own), 0)}`, 22) + pad(`${older.name.split(' ')[0]} ${pc(l(older), 0)}`, 22) + pad(`${first.name.split(' ')[0]} ${pc(l(first), 0)}`, 22) + `${pc(xo(older), 0)} / ${pc(xo(first), 0)}`);
  }
  log(`  one tier behind costs at most ${pc(1 - worstOlder, 0)} of the XP at a spot's own level`);
  { const s = top, best = A.HARPOONS[A.HARPOONS.length - 1];
    log(`  Kraken at 99: weight ${A.weight(s.fish)} against the best harpoon's ${best.strength}: ${pc(A.land(99, s.fish, best, A.NONE))} landed; with Heavy Line 5 (+10) ${pc(A.land(99, s.fish, best, A.add(A.NONE, { strength: 10 })))}; with 16 more it would be ${pc(A.land(99, s.fish, best, A.add(A.NONE, { strength: 16 })))}`); }

  // ================================================================ 7. Tackle Rigging: each rig at tier III, real ticks
  log('\n== 7. Tackle Rigging in real ticks: each rig at tier III, strongest idle, Pearl Lures made from caught pearls, Bait Saver 5, divers 5, cape ==');
  const rigCases: [string, number, A.Spot][] = [['Saltmarsh Shallows', 45, A.SPOTS.find(s => s.fish === 'lobster')!], ['The Lightless Shelf', 80, mid], ['The Sunless Deep', 99, top]];
  const T7 = 300000, perH = (x: number, o: RunOut) => x / hrs(o.ticks);
  const rigRuns: Record<string, Record<string, RunOut>> = {};
  for (const [name, L, s] of rigCases) {
    log(`  ${name} at ${L}`);
    log('  ' + pad('rig', 18) + pad('XP/h', 9) + pad('fish/h', 8) + pad('caskets/h', 11) + pad('pearls/h', 10) + pad('oil/h', 8) + pad('bottles/h', 11) + pad('lure uptime', 13) + pad('bait used/h', 13) + 'Tide Pearls/h');
    const mods = A.add(optL(L), { frenzyFreqPct: L >= 99 ? 50 : 0 }); rigRuns[name] = {};
    for (const rg of [null, 'steady', 'trolling', 'baitkeeper', 'glimmer'] as (A.RigId | null)[]) {
      const o = run({ level: L, spot: s, mods, active: false, ticks: T7, seed: 51, bait: 'lure', lureStock: 'self', extra: fullEx, rig: rg ? { id: rg, tier: 2 } : undefined });
      rigRuns[name][rg ?? 'none'] = o;
      log('  ' + pad(rg ? A.RIGS[rg].name : 'no rig', 18) + pad(k(perH(o.xp, o)), 9) + pad(perH(o.fish, o).toFixed(0), 8) + pad(perH(o.caskets, o).toFixed(1), 11) + pad(perH(o.pearls, o).toFixed(1), 10) + pad(perH(o.oil, o).toFixed(1), 8)
        + pad(perH(o.bottles, o).toFixed(2), 11) + pad(pc(o.lureTicks / o.ticks), 13) + pad(perH(o.baitUsed, o).toFixed(0), 13) + perH(o.tide, o).toFixed(2));
    }
  }
  { const k99 = rigRuns['The Sunless Deep'], none = k99.none;
    const xpGain = (r: string) => k99[r].xp / none.xp - 1, cask = (r: string) => k99[r].caskets / none.caskets - 1;
    check(xpGain('steady') > 0.06 && xpGain('trolling') > 0.03 && xpGain('baitkeeper') > 0 && Math.abs(xpGain('glimmer')) < 0.015, `each rig does its own job at the top spot: Steady +${pc(xpGain('steady'))}, Trolling +${pc(xpGain('trolling'))}, Baitkeeper +${pc(xpGain('baitkeeper'))} XP; Glimmer ${pc(xpGain('glimmer'))} XP but +${pc(cask('glimmer'))} caskets`);
    check(Math.abs(k99.none.tide / k99.none.ticks - k99.glimmer.tide / k99.glimmer.ticks) / (k99.none.tide / k99.none.ticks) < 0.25, 'no rig raises the Tide Pearl rate per fish (Glimmer excludes it): no crafting loop'); }

  // ================================================================ 8. rigs never make a Guild upgrade worthless
  log('\n== 8. Each Guild upgrade\'s own value with each rig III equipped (calculator for XP upgrades, real ticks for bait) — strongest idle + lures, Kraken at 99 ==');
  { const full = A.add(A.add(P.opt, lure), { frenzyFreqPct: 50 }), rigsXp: (A.RigId | null)[] = [null, 'steady', 'trolling', 'baitkeeper'];
    log('  ' + pad('upgrade', 18) + rigsXp.map(r => pad(r ? A.RIGS[r].name : 'no rig', 16)).join(''));
    let lowest = Infinity, lowName = '';
    for (const u of A.GUILD.filter(u => u.key in A.NONE)) {
      const act = u.key === 'frenzyFreqPct' || u.key === 'frenzyCasts', cells = rigsXp.map(r => {
        const withRig = r ? A.add(full, A.RIGS[r].tiers[2].mods) : full, without = { ...withRig, [u.key]: (withRig as any)[u.key] - u.max * u.per } as A.Mods;
        const f = (x: A.Mods) => u.key === 'extraPct' ? A.rate(99, top, x, act).items : A.rate(99, top, x, act).xp, g = f(withRig) / f(without) - 1;
        if (g < lowest) { lowest = g; lowName = `${u.name} with ${r ? A.RIGS[r].name : 'no rig'}`; } return g; });
      log('  ' + pad(u.name, 18) + cells.map(g => pad('+' + pc(g, 2), 16)).join(''));
    }
    check(lowest > 0.005, `with any rig, every XP-moving Guild upgrade is still worth at least 0.5% (lowest +${pc(lowest, 2)}: ${lowName})`);
    // Bait Saver and the Baitkeeper Rig: both cut bait use, and they multiply
    const bk = (save: number, rig: boolean) => run({ level: 99, spot: top, mods: base, active: false, ticks: T7, seed: 61, bait: 'lure', lureStock: 'self', extra: { ...fullEx, baitSavePct: save }, rig: rig ? { id: 'baitkeeper', tier: 2 } : undefined });
    const a = bk(0, false), b = bk(20, false), c = bk(0, true), d = bk(20, true);
    log(`  Pearl Lure uptime: nothing ${pc(a.lureTicks / a.ticks)} · Bait Saver 5 ${pc(b.lureTicks / b.ticks)} · Baitkeeper III ${pc(c.lureTicks / c.ticks)} · both ${pc(d.lureTicks / d.ticks)}`);
    const grubs = (save: number, rig: boolean) => run({ level: 99, spot: top, mods: base, active: false, ticks: T7, seed: 62, bait: 'grubs', extra: { ...fullEx, baitSavePct: save }, rig: rig ? { id: 'baitkeeper', tier: 2 } : undefined });
    const g0 = grubs(0, false), g1 = grubs(20, true);
    log(`  Marsh Grubs used an hour: ${(g0.baitUsed / hrs(g0.ticks)).toFixed(0)} with nothing, ${(g1.baitUsed / hrs(g1.ticks)).toFixed(0)} with Bait Saver 5 and Baitkeeper III (each still cuts its own share)`);
    check(b.lureTicks > a.lureTicks * 1.2 && c.lureTicks > a.lureTicks * 1.15 && d.lureTicks >= Math.max(b.lureTicks, c.lureTicks) * 0.99, 'Bait Saver and the Baitkeeper Rig each raise Pearl Lure uptime on their own, and together keep it highest'); }

  // ================================================================ 9. cape and Brass Astrolabe with rigs: active play in real ticks
  log('\n== 9. Active play with rigs, the cape and the Brass Astrolabe (Kraken at 99, 200 h each) ==');
  for (const [name, mods] of [['strongest + cape', A.add(A.add(P.opt, lure), { frenzyFreqPct: 50 })], ['strongest + cape + Astrolabe', A.add(A.add(P.opt, lure), { frenzyFreqPct: 150 })]] as [string, A.Mods][]) for (const rg of [null, 'steady', 'trolling'] as (A.RigId | null)[]) {
    const T = 1200000, a = run({ level: 99, spot: top, mods, active: true, ticks: T, seed: 71, rig: rg ? { id: rg, tier: 2 } : undefined }), i = run({ level: 99, spot: top, mods, active: false, ticks: T, seed: 71, rig: rg ? { id: rg, tier: 2 } : undefined });
    const mm = rg ? A.add(mods, A.RIGS[rg].tiers[2].mods) : mods, c = A.rate(99, top, mm, true).xp / A.rate(99, top, mm).xp, g = a.xp / i.xp;
    log(`  ${pad(name, 32)} ${pad(rg ? A.RIGS[rg].name : 'no rig', 14)} active ×${g.toFixed(3)} (calculator ×${c.toFixed(3)}), ${k(a.xp / hrs(T))} XP/h active, ${k(i.xp / hrs(T))} idle`);
    check(Math.abs(g / c - 1) < 0.012, `${name}, ${rg ?? 'no rig'}: active gain in ticks matches the calculator within 1.2%`);
  }

  // ================================================================ 10. climbs with rigs built from Tide Pearls as they come
  log('\n== 10. 1→99 in real ticks with rigs built from Tide Pearls as they come (Steady, then Trolling, then Baitkeeper; best owned XP rig each level; tier limited by the tool) ==');
  const climbs2: [string, (L: number) => A.Mods, boolean, Bait['id']][] = [
    ['casual idle', () => A.NONE, false, 'none'],
    ['strongest idle + Pearl Lures', L => A.add(optL(L), lure), false, 'none'],
    ['strongest active (every Frenzy, lures)', L => A.add(optL(L), lure), true, 'none'],
    ['strongest active + Brass Astrolabe', L => A.add(optL(L), A.add(lure, { frenzyFreqPct: 100 })), true, 'none'],
  ];
  log(pad('playstyle', 44) + pad('no rig', 10) + pad('with rigs', 11) + pad('change', 9) + pad('Tide Pearls', 13) + 'rigs built (level)');
  for (const [name, mods, active, bait] of climbs2) {
    const a = run({ mods, active, bait, toXp: XP_TABLE[99], startLevel: 1, seed: 21, capeAt99: true }), b = run({ mods, active, bait, toXp: XP_TABLE[99], startLevel: 1, seed: 21, capeAt99: true, rig: { order: ['steady', 'trolling', 'baitkeeper'] } });
    log(pad(name, 44) + pad(hrs(a.ticks).toFixed(1) + 'h', 10) + pad(hrs(b.ticks).toFixed(1) + 'h', 11) + pad(((hrs(b.ticks) / hrs(a.ticks) - 1) * 100).toFixed(1) + '%', 9) + pad(b.tide, 13) + b.rigsAt.map(x => x.replace(' Rig', '')).join(', '));
    if (name === 'casual idle') check(hrs(a.ticks) > 480 && hrs(a.ticks) < 500, `casual idle without rigs stays at ${hrs(a.ticks).toFixed(0)}h`);
  }

  // ================================================================ 6. economy
  log('\n== 6. Economy: fish against Provisioning, healing and other gathering (today\'s game data; Angling proposed, bare) ==');
  {
    const { ACTIONS, ITEM_LIST } = await import('../../src/data/content');
    const { newPlayer } = await import('../../src/engine/core');
    const { ratesFor } = await import('../../src/engine/skilling');
    const at = (skill: 'provisioning' | 'forestry' | 'quarrying', L: number) => { const s = newPlayer(1); s.skills[skill].xp = XP_TABLE[L];
      for (const slot of ['hatchet', 'pickaxe'] as const) s.toolbelt[slot] = ITEM_LIST.filter(i => i.tool?.slot === slot && i.tool.level <= L && !i.tool.temperDmgPct && !i.tool.chancePct).sort((a, b) => b.tool!.level - a.tool!.level)[0]?.id ?? s.toolbelt[slot]; return s; };
    log(pad('fish', 22) + pad('raw GC', 8) + pad('heals', 7) + pad('HP per GC', 11) + pad('caught/h at its spot', 22) + pad('caught/h at 99', 16) + pad('cooked/h at its level', 23) + pad('cooked/h at 99', 16) + 'Angling hours per Provisioning hour (own level)');
    for (const f of FISH) {
      const s = A.SPOTS.find(x => x.fish === f.id)!, c0 = A.rate(f.level, s, A.NONE), c99 = A.rate(99, s, A.NONE), own0 = c0.own * 1, own99 = c99.own;
      const cook = ACTIONS['cook_' + f.id] ?? Object.values(ACTIONS).find(a => a.outputs?.[0]?.item === 'cooked_' + f.id)!;
      const p0 = ratesFor(at('provisioning', f.level), cook).perHour, p99 = ratesFor(at('provisioning', 99), cook).perHour;
      log(pad(f.name, 22) + pad(f.value, 8) + pad(f.heal, 7) + pad((f.heal / f.value).toFixed(2), 11) + pad(own0.toFixed(0), 22) + pad(own99.toFixed(0), 16) + pad(p0.toFixed(0), 23) + pad(p99.toFixed(0), 16) + (p0 / own0).toFixed(1));
    }
    const topRate = (skill: 'forestry' | 'quarrying') => { const s = at(skill, 99); return Object.values(ACTIONS).filter(a => a.skill === skill && a.mode === 'gather').map(a => ({ a, r: ratesFor(s, a) })).sort((x, y) => y.r.xpHr - x.r.xpHr)[0]; };
    const fo = topRate('forestry'), qu = topRate('quarrying'), an = A.rate(99, top, A.NONE);
    log(`  GC an hour at 99, bare, best-XP method: Forestry ${fo.a.name} ${k(fo.r.gcHr)} · Quarrying ${qu.a.name} ${k(qu.r.gcHr)} · Angling today ${'620.6k'} → proposed ${A.SPOTS[A.SPOTS.length - 1].name} ${k(an.gc)}`);
    const today = ratesFor(Object.assign(newPlayer(1), {}), ACTIONS.fish_abyssal_kraken); void today;
  }

  console.log(failures ? `\n${failures} ANGLING SIMULATION CHECK(S) FAILED` : 'all angling simulation checks passed');
  if (failures) process.exit(1);
}

