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

export interface RunOpts { level?: number; spot?: A.Spot; mods: A.Mods | ((L: number) => A.Mods); active: boolean; bait?: Bait['id']; lureStock?: 'infinite' | 'self'; extra?: Extra;
  ticks?: number; toXp?: number; startLevel?: number; seed?: number; tool?: (L: number, s: A.Spot) => A.Tool; capeAt99?: boolean }
export interface RunOut { ticks: number; xp: number; casts: number; bites: number; landed: number; fish: number; frenzies: number; seized: number; blocked: number;
  empowered: number; caskets: number; pearls: number; oil: number; baitUsed: number; lureTicks: number; levelTicks: Record<number, number>; gc: number }

/** Simulates tick by tick. Fixed level and spot (level/spot/ticks), or a 1→toXp climb that picks the best spot by the calculator's preview each level. */
export function run(o: RunOpts): RunOut {
  const r = rng(o.seed ?? 12345), ex = o.extra ?? NO_EXTRA;
  const climbing = o.toXp !== undefined;
  let L = o.level ?? o.startLevel ?? 1, xp = climbing ? XP_TABLE[L] : 0;
  const out: RunOut = { ticks: 0, xp: 0, casts: 0, bites: 0, landed: 0, fish: 0, frenzies: 0, seized: 0, blocked: 0, empowered: 0, caskets: 0, pearls: 0, oil: 0, baitUsed: 0, lureTicks: 0, levelTicks: {}, gc: 0 };
  let lures = o.lureStock === 'self' ? 0 : Infinity;
  let prog = 0, window = 0, empowered = 0;
  const modsAt = (lv: number) => { const m = typeof o.mods === 'function' ? o.mods(lv) : o.mods; return o.capeAt99 && lv >= 99 ? A.add(m, { frenzyFreqPct: 50, extraPct: 5 }) : m; };
  let m = modsAt(L), spot = o.spot ?? A.best(L, m, o.active).s, tool = (o.tool ?? ((lv, s) => A.toolAt(s.slot, lv)))(L, spot);
  const spotFor = (lv: number) => o.spot ?? A.best(lv, modsAt(lv), o.active).s;
  const T = o.ticks ?? Infinity;
  while (out.ticks < T && (!climbing || xp < o.toXp!)) {
    out.ticks++;
    if (window > 0 && --window === 0) { /* an unseized Frenzy closes */ }
    const baitOn = (o.bait ?? 'none') !== 'none' && lures > 0, bait = baitOn ? BAITS[o.bait!] : BAITS.none;
    if (bait.id === 'lure') out.lureTicks++;
    prog += Math.min(A.TUNE.CAST_CAP, 1 + A.TUNE.SPEED_CONV * m.speedPct / 100);
    if (prog < 4) continue;
    prog -= 4; out.casts++;
    const free = window === 0 && empowered === 0;
    let bit: boolean;
    if (empowered > 0) { empowered--; out.empowered++; bit = true; }
    else bit = r() < A.bite(spot, tool, A.add(m, { bitePct: bait.bitePct }));
    if (bit) {
      out.bites++;
      const by = spot.bycatch && r() < A.BYCATCH_SHARE, fishId = by ? spot.bycatch! : spot.fish;
      if (r() < A.land(L, fishId, tool, m)) {
        out.landed++;
        const proc = r() < m.xpMult - 1 ? 2 : 1;   // a double action: double XP and, for gathering, double fish
        const gain = A.xpPer(A.SPOTS.find(s => s.fish === fishId)!) * (1 + m.xpPct / 100) * proc;
        xp += gain; out.xp += gain;
        const n = proc + (r() < (m.extraPct + bait.extraPct) / 100 ? 1 : 0);
        out.fish += n; out.gc += n * fishRow(fishId).value;
        if (baitOn && !(r() < ex.baitSavePct / 100)) { out.baitUsed++; lures--; }
        const f = fishRow(fishId);
        if (r() < f.casket * rareScale() * bait.rareMult * (1 + ex.casketPct / 100)) out.caskets++;
        if (f.pearl && r() < f.pearl * pearlScale() * bait.rareMult * (1 + ex.pearlPct / 100)) { out.pearls++; if (o.lureStock === 'self') lures += LURES_PER_PEARL; }
        if (f.level >= 40 && r() < OIL * rareScale() * (1 + ex.oilPct / 100)) out.oil++;
      }
    }
    // Feeding Frenzy: rolled only on a free cast; one at a time
    if (free) {
      if (r() < A.FRENZY.chance * (1 + m.frenzyFreqPct / 100)) {
        out.frenzies++;
        if (o.active) { out.seized++; empowered = A.FRENZY.casts + m.frenzyCasts; } else window = A.FRENZY.ticks;
      }
    } else out.blocked++;
    if (climbing) {
      while (L < 99 && xp >= XP_TABLE[L + 1]) {
        out.levelTicks[L] = out.ticks; L++;
        m = modsAt(L); spot = spotFor(L); tool = (o.tool ?? ((lv, s) => A.toolAt(s.slot, lv)))(L, spot);
      }
    }
  }
  return out;
}
const hrs = (t: number) => t / 6000;

if (import.meta.main) {
  const P = { bare: A.NONE, opt: A.add(A.profile('full', { sanctum: 5, draught: 'artisans_haste' }), A.guildMods()) };
  const lure = { bitePct: 10 };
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
  const base = A.add(A.add(P.opt, lure), { frenzyFreqPct: 50 });   // the cape is worn at 99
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

