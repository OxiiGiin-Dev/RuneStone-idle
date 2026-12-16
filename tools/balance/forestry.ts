// Forestry balance calculator (dev tool; changes nothing in the game).
//
//   bun tools/balance/forestry.ts            tables + checks, exit 1 on a violation
//   bun tools/balance/forestry.ts --quiet    checks only
//
// The calculator is a closed-form model of the approved design. It shares every formula and tunable number with the
// game through src/data/forestry.ts and reads each method's frozen π, c, XP and share from the action registry, but it
// composes them itself (chance bonus, Felling Focus average, grove uptime blend, procs, XP multipliers). Part 1 checks
// that composition against the engine's own preview (ratesFor) for every method, level and profile; tools/sim.ts in
// turn checks ratesFor against real ticks. So: calculator = preview = ticks.
import { ACTIONS, ACTION_LIST, ITEMS, TIMBERS } from '../../src/data/content';
import { FORESTRY, averageChance, bonusTotal, effectiveChance, focusChance, focusShare, groveRegrow, groveTrees, groveUptime, groveWindow, rawChance } from '../../src/data/forestry';
import { fx } from '../../src/data/sanctum';
import { ranchProc } from '../../src/data/ranch';
import { FORESTERS_LODGE, shopTotal } from '../../src/data/shops';
import { tokensPerHour } from '../../src/data/tokens';
import { XP_TABLE, collectMods, xpFactor } from '../../src/engine/core';
import { ratesFor } from '../../src/engine/skilling';
import { toolPerk } from '../../src/engine/aether';
import type { ActionDefinition, PlayerState } from '../../src/types';
import { bench, furnace, type BenchOpts, type Profile } from './bench';

type ProfileSpec = { profile: Profile; o: BenchOpts };
const quiet = process.argv.includes('--quiet');
const log = (...a: unknown[]) => { if (!quiet) console.log(...a); };
let failures = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { failures++; console.log('  FAIL ' + msg); } else if (!quiet) console.log('  ok   ' + msg); };
const k = (n: number) => (n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
const pad = (v: unknown, n: number) => String(v).padEnd(n);
const lvlOf = (s: PlayerState) => { let L = 1; while (L < 120 && XP_TABLE[L + 1] <= s.skills.forestry.xp) L++; return L; };

const METHODS = ACTION_LIST.filter(a => a.skill === 'forestry' && a.chop);

// ---------------------------------------------------------------- the model
/** Everything about a character the model needs, read from its state as plain numbers. */
function inputs(s: PlayerState, a: ActionDefinition) {
  const m = collectMods(s), h = ITEMS[s.toolbelt.hatchet!];
  return {
    L: lvlOf(s), power: h.tool!.power!, tool: h.tool!.chancePct ?? 0, keen: 1.5 * (s.shop.keen_edge ?? 0),
    B: m.gatherSpeedPct + m.forestrySpeedPct + m.skillSpeedPct + fx(s, 'speed', 'forestry') + 1.5 * toolPerk(s, a, 'honed') + m.forestryChancePct + (h.tool!.chancePct ?? 0),
    d: Math.min(FORESTRY.extraLogCap, m.doubleGatherPct + m.extraLogPct), focusM: m.surgeMult + m.fellingMult,
    proc: (fx(s, 'proc', 'forestry') + ranchProc(s, 'forestry')) / 100, xpMult: xpFactor(s, 'forestry', m), regrowPct: m.groveRegrowPct,
    vineXp: m.vineXpPct, focusXp: m.focusXpPct, windowPct: m.groveWindowPct, heartPct: m.heartwoodPct,
  };
}
/** How the chop-chance bonus is combined. 'current' is the game's split cap (the same `effectiveChance` the runtime calls); 'legacy' is the single
 *  60-point cap the game had before it, kept so the study in section 5 can show what changed; the others are the alternatives that were studied. */
type CapRule = 'current' | 'legacy' | 'toolOutside' | 'toolMultiplies' | 'capRaised' | 'keenOutside' | 'keenWithTool' | 'keenMultiplies';
let RULE: CapRule = 'current';
const withBonus = (q: number, x: ReturnType<typeof inputs>) => {
  const cap = FORESTRY.chanceBonusCap, pool = x.B - x.tool, c = (v: number) => Math.max(0, Math.min(cap, v));
  switch (RULE) {
    case 'current': return effectiveChance(q, pool, x.tool);
    case 'legacy': return Math.min(FORESTRY.maxChance, q * (1 + c(x.B) / 100));
    case 'toolOutside': return Math.min(FORESTRY.maxChance, q * (1 + (c(pool) + x.tool) / 100));            // the pool is capped at 60, the tool's points are added after it
    case 'toolMultiplies': return Math.min(FORESTRY.maxChance, q * (1 + c(pool) / 100) * (1 + x.tool / 100));   // the tool is a separate multiplier
    // Alternatives for Keen Edge (section 6): the pool is everything but the tool and Keen Edge.
    case 'keenOutside': return Math.min(FORESTRY.maxChance, q * (1 + (Math.min(cap - FORESTRY.temper.chancePct, Math.max(0, pool - x.keen)) + x.keen + x.tool) / 100));          // Keen Edge adds on top of the 56, like tempering: total up to 64.5
    case 'keenWithTool': return Math.min(FORESTRY.maxChance, q * (1 + (Math.min(cap - FORESTRY.temper.chancePct, Math.max(0, pool - x.keen)) + Math.min(FORESTRY.temper.chancePct + x.keen, x.keen + x.tool)) / 100));   // Keen Edge shares the tool's reserve: that reserve grows to 4 + Keen Edge
    case 'keenMultiplies': return Math.min(FORESTRY.maxChance, q * (1 + Math.min(cap - FORESTRY.temper.chancePct, Math.max(0, pool - x.keen)) / 100) * (1 + (x.keen + x.tool) / 100));     // the permanent points multiply the capped pool
    case 'capRaised': return Math.min(FORESTRY.maxChance, q * (1 + Math.max(0, Math.min(cap + x.tool, x.B)) / 100));  // the cap grows by the tool's points
  }
};
/** Hourly rates of one method (not blended). */
function single(a: ActionDefinition, x: ReturnType<typeof inputs>) {
  const p = withBonus(rawChance(a.chop!.c, a.chop!.pi, x.power, x.L), x);
  const pAvg = averageChance(p, x.focusM), succHr = 6000 / FORESTRY.attemptTicks * pAvg;
  const xpHr = succHr * a.xp * (1 + x.proc) * x.xpMult * (a.chop!.vine ? 1 + x.vineXp / 100 : 1), logsHr = a.outputs?.length ? succHr * (1 + x.d / 100) * (1 + x.proc) : 0;
  // Seizing every Focus doubles logs and XP for the rest of its window: the optional active gain.
  const f = focusShare(p, x.focusM), active = f * focusChance(p) / pAvg, activeXp = active * (1 + x.focusXp / 100);   // Focused Precision lifts only the XP of a seized Focus
  return { p, pAvg, xpHr, logsHr, succHr, active, activeXp };
}
/** A method as the player sees it: a grove blends its trees with its understory by uptime. */
function model(s: PlayerState, a: ActionDefinition) {
  const x = inputs(s, a), r = single(a, x);
  if (!a.chop!.grove) return { ...r, heartHr: 0, uptime: 1 };
  const u = groveUptime(groveTrees(x.L), groveRegrow(x.regrowPct), groveWindow(x.windowPct)), b = single(ACTIONS[a.chop!.grove.understory], x);
  return { ...r, xpHr: u * r.xpHr + (1 - u) * b.xpHr, logsHr: u * r.logsHr + (1 - u) * b.logsHr, heartHr: u * r.succHr * FORESTRY.grove.heartwoodChance * (1 + x.heartPct / 100), uptime: u };
}
function best(L: number, profile: Profile, o: BenchOpts = {}) {
  const s = bench('forestry', L, profile, o);
  let top = { xpHr: 0, a: null as ActionDefinition | null, r: null as ReturnType<typeof model> | null };
  for (const a of METHODS) if (a.level <= L) { const r = model(s, a), xpHr = r.xpHr * furnace(s); if (xpHr > top.xpHr) top = { xpHr, a, r }; }
  return top;
}
const hours = (profile: Profile, o: BenchOpts = {}, from = 1, to = 99) => { let h = 0; for (let L = from; L < to; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / best(L, profile, o).xpHr; return h; };

// ---------------------------------------------------------------- 1. parity: calculator = engine preview
log('== 1. Calculator against the engine preview (ratesFor), every method × level × profile ==');
{
  let worst = 0, n = 0, where = '';
  const profiles: [Profile, BenchOpts][] = [['bare', {}], ['geared', {}], ['full', {}], ['full', { draught: 'artisans_haste', tempered: true }], ['bare', { sanctum: 5 }], ['full', { sanctum: 5, draught: 'prospectors_focus', tempered: true }], ['bare', { lodge: 'half' }], ['full', { lodge: 'full', tempered: true }], ['full', { sanctum: 5, draught: 'artisans_haste', tempered: true, lodge: 'full' }]];
  for (const [p, o] of profiles) for (let L = 1; L <= 99; L++) {
    const s = bench('forestry', L, p, o);
    for (const a of METHODS) if (a.level <= L) {
      const m = model(s, a), r = ratesFor(s, a);
      for (const [mine, theirs] of [[m.xpHr, r.xpHr], [m.logsHr, r.itemsHr]] as const) {
        const d = theirs === 0 && mine === 0 ? 0 : Math.abs(mine / theirs - 1); n++;
        if (d > worst) { worst = d; where = `${a.name} at ${L}, ${p} ${JSON.stringify(o)}`; }
      }
    }
  }
  check(worst < 1e-9, `${n} comparisons; largest difference ${(worst * 100).toExponential(2)}% (${where || 'none'})`);
}

// ---------------------------------------------------------------- 2. hours 1 → 99
log('\n== 2. Hours 1 → 99, training the best method at every level ==');
const PROFILES: { name: string; profile: Profile; o: BenchOpts; previous?: number }[] = [
  // `previous`: the hours the same setup took under the old automatic milestones (Sure Grip, Keen Eye, Grove Keeper and +4% XP at 25/50/75), for comparison only.
  { name: 'unbuffed, no Lodge ranks', profile: 'bare', o: {}, previous: 413 },
  { name: 'unbuffed, half the Lodge', profile: 'bare', o: { lodge: 'half' } },
  { name: 'unbuffed, full Lodge', profile: 'bare', o: { lodge: 'full' } },
  { name: 'geared, no Lodge ranks', profile: 'geared', o: {}, previous: 323 },
  { name: 'geared, full Lodge', profile: 'geared', o: { lodge: 'full' } },
  { name: 'fully buffed, no Lodge ranks', profile: 'full', o: {}, previous: 293 },
  { name: 'fully buffed, full Lodge', profile: 'full', o: { lodge: 'full' } },
  { name: 'fully buffed + tempered, full Lodge', profile: 'full', o: { tempered: true, lodge: 'full' } },
  { name: "full + Haste, full Lodge", profile: 'full', o: { draught: 'artisans_haste', lodge: 'full' } },
  { name: 'strongest: full + Haste + tempered, no Lodge', profile: 'full', o: { draught: 'artisans_haste', tempered: true }, previous: 273 },
  { name: 'strongest: full + Haste + tempered, full Lodge', profile: 'full', o: { draught: 'artisans_haste', tempered: true, lodge: 'full' } },
  { name: 'tier-5 Sanctum, unbuffed, no Lodge ranks', profile: 'bare', o: { sanctum: 5 }, previous: 229 },
  { name: 'tier-5 Sanctum, unbuffed, full Lodge', profile: 'bare', o: { sanctum: 5, lodge: 'full' } },
  { name: 'tier-5 Sanctum, everything, untempered, full Lodge', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste', lodge: 'full' } },
  { name: 'tier-5 Sanctum, everything + tempered, full Lodge', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste', tempered: true, lodge: 'full' }, previous: 168 },
];
const H: Record<string, number> = {};
log(pad('profile', 52) + pad('1→40', 8) + pad('1→99', 16) + pad('was*', 8) + 'XP/h @99');
for (const P of PROFILES) {
  const h = hours(P.profile, P.o), e = hours(P.profile, P.o, 1, 40); H[P.name] = h;
  log(pad(P.name, 52) + pad(e.toFixed(1) + 'h', 8) + pad(`${h.toFixed(0)}h (${(h / 24).toFixed(1)}d)`, 16) + pad(P.previous ? P.previous + 'h' : '', 8) + k(best(99, P.profile, P.o).xpHr));
}
log("  * 'was' = the same setup under the old automatic milestones (hours measured before the Forester's Lodge replaced them).");
const bare = H['unbuffed, no Lodge ranks'];
check(bare <= 504 && bare >= 240, `unbuffed with no Lodge ranks: 1→99 inside 240–504h (${bare.toFixed(0)}h)`);
for (const P of PROFILES) if (!P.o.sanctum) check(H[P.name] >= 240, `${P.name}: at least 240h (${H[P.name].toFixed(0)}h)`);
check(H['tier-5 Sanctum, unbuffed, no Lodge ranks'] >= 168 && H['tier-5 Sanctum, unbuffed, no Lodge ranks'] <= 288 && H['tier-5 Sanctum, unbuffed, full Lodge'] >= 168, `tier-5 Sanctum, unbuffed: 168–288h with or without the Lodge (${H['tier-5 Sanctum, unbuffed, no Lodge ranks'].toFixed(0)}h, ${H['tier-5 Sanctum, unbuffed, full Lodge'].toFixed(0)}h)`);
log(`  note: tier-5 Sanctum with every buff, a draught, a full Lodge and tempered hatchets stacked is ${H['tier-5 Sanctum, everything + tempered, full Lodge'].toFixed(0)}h (untempered ${H['tier-5 Sanctum, everything, untempered, full Lodge'].toFixed(0)}h). The documented floor for the Sanctum is 168h (docs/FORESTRY.md, the split cap); the Lodge's effect on it is in section 6.`);
{ const e = hours('bare', {}, 1, 40); check(e >= 1.5 && e <= 5.5, `levels 1–40 unbuffed take ${e.toFixed(1)}h`); }

// ---------------------------------------------------------------- 3. best method by level
log('\n== 3. Best method by level (unbuffed) ==');
for (const L of [1, 10, 20, 28, 30, 42, 45, 54, 60, 66, 68, 70, 75, 76, 80, 86, 90, 95, 99]) {
  const b = best(L, 'bare');
  log(`  ${pad(L, 4)}${pad(b.a!.name, 30)}${pad(k(b.xpHr) + ' XP/h', 14)}${pad(Math.round(b.r!.logsHr) + ' logs/h', 14)}chance ${(b.r!.p * 100).toFixed(1)}%${b.r!.uptime < 1 ? `, grove trees up ${(b.r!.uptime * 100).toFixed(0)}%` : ''}`);
}

// ---------------------------------------------------------------- 4. the approved rules, measured
log('\n== 4. Rules ==');
{ // smooth diminishing returns: more level or hatchet always helps, by less and less; no hard stop
  const a = ACTIONS.chop_yew, q = (L: number, pw: number) => rawChance(a.chop!.c, a.chop!.pi, pw, L);
  let mono = true, conc = true; for (let L = 61; L <= 98; L++) { const d1 = q(L, 700) - q(L - 1, 700), d2 = q(L + 1, 700) - q(L, 700); if (!(d2 > 0)) mono = false; if (d2 > d1 + 1e-12) conc = false; }
  check(mono && conc && q(99, 1040) < a.chop!.pi * (1 + FORESTRY.ceilingK), `Yew: every level past the ceiling still adds chance, each a little less; ${(q(99, 1040) / a.chop!.pi).toFixed(3)}× π at 99 with the top hatchet (approaches ${(1 + FORESTRY.ceilingK).toFixed(2)}×)`);
}
{ // Felling Focus, rolled on every swing. Gain = extra successes if every Focus is seized the moment it starts.
  const gain = (L: number, id: string, p: ProfileSpec = { profile: 'bare', o: {} }) => { const s = bench('forestry', L, p.profile, p.o), a = ACTIONS[id]; return single(a, inputs(s, a)).active; };
  // (a) the constant is solved, not guessed: the per-swing chance that makes a seized Focus worth 20.0% with no relic or cape
  const w = FORESTRY.focus.mult, win = Math.floor((FORESTRY.focus.ticks - 1) / FORESTRY.attemptTicks);
  const gainAt = (sw: number) => { const f = win / (win + 1 / sw); return f * w / (1 + (w - 1) * f); };
  let lo = 1e-4, hi = 0.5; for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (gainAt(mid) < 0.2) lo = mid; else hi = mid; }
  log(`  window = ${win} swings of ${FORESTRY.attemptTicks} ticks; chance per swing for a 20.0% gain: ${(lo * 100).toFixed(3)}% (1 in ${(1 / lo).toFixed(2)}); configured ${(FORESTRY.focus.chance * 100).toFixed(3)}%`);
  check(Math.abs(lo - FORESTRY.focus.chance) < 1e-4, `the per-swing chance (${(FORESTRY.focus.chance * 100).toFixed(2)}%) is the one that gives a 20.0% seized gain, not a rounded guess (solved ${(lo * 100).toFixed(2)}%)`);
  // (b) the same gain on every method, because the roll no longer depends on how often a swing lands
  const every = ACTION_LIST.filter(a => a.chop && a.level <= 98).map(a => [a, gain(Math.max(a.level, 1), a.id)] as const);
  const lows = every.map(([, g]) => g), spread = Math.max(...lows) - Math.min(...lows);
  log(`  every method at its own level, unbuffed, below the cape: ${(Math.min(...lows) * 100).toFixed(2)}–${(Math.max(...lows) * 100).toFixed(2)}% (${every.length} methods)`);
  check(spread < 0.005 && Math.min(...lows) >= 0.19 && Math.max(...lows) <= 0.21, 'a seized Focus adds 19–21% on every tree, vine and grove, and the spread between methods is under half a point');
  // (c) representative levels and gear: where the bonus climbs above 21% and why
  const reps: [string, ProfileSpec][] = [['unbuffed', { profile: 'bare', o: {} }], ['geared', { profile: 'geared', o: {} }], ['fully buffed', { profile: 'full', o: {} }], ['full + Haste + tempered', { profile: 'full', o: { draught: 'artisans_haste', tempered: true } }]];
  log('  seized gain on the best method (hit chance capped at 95% while Focus runs; the 99 cape makes Focus 50% more frequent):');
  log('  ' + pad('profile', 26) + [28, 45, 60, 75, 90, 98, 99].map(L => pad('L' + L, 8)).join(''));
  const table: Record<string, number[]> = {};
  for (const [name, spec] of reps) { table[name] = [28, 45, 60, 75, 90, 98, 99].map(L => { const b = best(L, spec.profile, spec.o); return gain(L, b.a!.chop!.grove ? b.a!.chop!.grove.understory : b.a!.id, spec); }); log('  ' + pad(name, 26) + table[name].map(g => pad((g * 100).toFixed(1) + '%', 8)).join('')); }
  check(table['unbuffed'].slice(0, 6).every(g => g >= 0.19 && g <= 0.21), 'unbuffed, levels 28–98: 19–21% on the best method');
  check(table['unbuffed'][6] > 0.21 && table['unbuffed'][6] < 0.29, `level 99 unbuffed: ${(table['unbuffed'][6] * 100).toFixed(1)}%: the cape's 50% more frequent Focus is the deliberate exception (without it ${(gain(98, 'grove_starwood') * 100).toFixed(1)}%)`);
  const geared = table['geared'].slice(0, 6), fullb = table['fully buffed'].slice(0, 6);
  log(`  geared ${(Math.min(...geared) * 100).toFixed(1)}–${(Math.max(...geared) * 100).toFixed(1)}%, fully buffed ${(Math.min(...fullb) * 100).toFixed(1)}–${(Math.max(...fullb) * 100).toFixed(1)}% below 99, ${(Math.min(...table['full + Haste + tempered'].slice(0, 6)) * 100).toFixed(1)}% at the lowest with everything stacked: only where a Focus would push the chop chance past the 95% cap (hit chance above 76%), so it is worth a little less exactly where the player is already strongest`);
  check(Math.min(...table['geared'].slice(0, 6), ...table['fully buffed'].slice(0, 6), ...table['full + Haste + tempered'].slice(0, 6)) >= 0.17, 'with any gear, a seized Focus is never worth less than 17% below level 99');
  // (d) what the change did to idle: against the per-log roll it replaces (5% of logs), same code and data otherwise
  const legacy = (p: number, m: number) => { const between = FORESTRY.attemptTicks / (p * 0.05 * (1 + m)), f = FORESTRY.focus.ticks / (FORESTRY.focus.ticks + between); return (1 - f) * p + f * Math.min(FORESTRY.maxChance, p * FORESTRY.focus.mult); };
  let worstIdle = 0, where2 = ''; for (const a of METHODS) for (const L of [a.level, Math.min(99, a.level + 20)]) { const s = bench('forestry', L, 'bare'), x = inputs(s, a), p = withBonus(rawChance(a.chop!.c, a.chop!.pi, x.power, x.L), x), d = averageChance(p, x.focusM) / legacy(p, x.focusM) - 1; if (Math.abs(d) > Math.abs(worstIdle)) { worstIdle = d; where2 = `${a.name} at ${L}`; } }
  log(`  idle and offline rate against the per-log roll it replaces: worst change ${(worstIdle * 100).toFixed(2)}% (${where2}); the idle average still includes an ignored Focus`);
  check(Math.abs(worstIdle) < 0.03, 'idle and offline rates move by less than 3% on any method');
}
{ // tempered: +4% chop chance
  const s0 = bench('forestry', 99, 'bare'), s1 = bench('forestry', 99, 'bare', { tempered: true }), a = ACTIONS.chop_starwood;
  const r = single(a, inputs(s1, a)).p / single(a, inputs(s0, a)).p;
  const pool = inputs(s0, a).B; check(Math.abs(r - (1 + bonusTotal(pool, 4) / 100) / (1 + bonusTotal(pool, 0) / 100)) < 1e-12, `a tempered hatchet adds 4 points to the chop bonus (Elder Starwood at 99: ×${r.toFixed(4)} chance)`);
}
{ // no dead hatchet upgrade
  const hatchets = ACTION_LIST.filter(a => a.skill === 'forging' && ITEMS[a.outputs?.[0]?.item ?? '']?.tool?.slot === 'hatchet' && !ITEMS[a.outputs![0].item].tool!.chancePct).map(a => ITEMS[a.outputs![0].item]).sort((x, y) => x.tool!.level - y.tool!.level);
  const gains: string[] = []; let dead = 0;
  for (let i = 1; i < hatchets.length; i++) {
    const L = hatchets[i].tool!.level, s = bench('forestry', L, 'bare'); s.toolbelt.hatchet = hatchets[i - 1].id;
    const before = Math.max(...METHODS.filter(a => a.level <= L).map(a => model(s, a).xpHr)); s.toolbelt.hatchet = hatchets[i].id;
    const after = Math.max(...METHODS.filter(a => a.level <= L).map(a => model(s, a).xpHr)), g = after / before - 1;
    gains.push(`${hatchets[i].name.replace(' Hatchet', '')} +${(g * 100).toFixed(1)}%`); if (g < 0.02) dead++;
  }
  log('  hatchet upgrade gains at their own level: ' + gains.join(', '));
  check(dead === 0, 'every hatchet upgrade is worth at least 2% XP/h at its level');
}
{ // Heartwood: 1 per 200 grove logs, and what that means for each tempering recipe
  check(FORESTRY.grove.heartwoodChance === 1 / 200, 'Heartwood is 1 per 200 eligible grove logs (0.5%)');
  const groves = METHODS.filter(a => a.chop!.grove);
  const hw = (L: number, profile: Profile, o: BenchOpts = {}) => { const s = bench('forestry', L, profile, o); let top = { h: 0, a: null as ActionDefinition | null }; for (const g of groves) if (g.level <= L) { const h = model(s, g).heartHr; if (h > top.h) top = { h, a: g }; } return top; };
  let run = 0; for (let L = 45; L < 99; L++) { const b = best(L, 'bare'); run += b.r!.heartHr * (XP_TABLE[L + 1] - XP_TABLE[L]) / b.xpHr; }
  let allGrove = 0; for (let L = 45; L < 99; L++) { const t = hw(L, 'bare'); allGrove += t.h * (XP_TABLE[L + 1] - XP_TABLE[L]) / model(bench('forestry', L, 'bare'), t.a!).xpHr; }
  const ladder = Object.values(FORESTRY.temper.costs).reduce((a, b) => a + b, 0);
  log(`  Heartwood over a 1→99 run: ${run.toFixed(0)} training the best method at every level (the old 1 per 100 gave ${(run * 2).toFixed(0)}); ${allGrove.toFixed(0)} if grove-training from 45 to 99; the whole ladder costs ${ladder}`);
  log('  time to gather each tempering recipe in the best grove open when the hatchet comes into use (hours of grove work):');
  log('  ' + pad('hatchet', 26) + pad('Forestry', 10) + pad('Forging', 9) + pad('Heartwood', 11) + pad('grove', 22) + pad('per hour', 10) + pad('unbuffed', 10) + pad('geared', 9) + 'in the XP-best grove');
  let worstH = 0; const rows: string[] = [];
  for (const [m, cost] of Object.entries(FORESTRY.temper.costs)) {
    const t = ITEMS[m + '_hatchet_tempered'], r = ACTIONS['make_' + m + '_hatchet_tempered'], L = ITEMS[m + '_hatchet'].tool!.level, bare = hw(L, 'bare'), ge = hw(L, 'geared');
    const xs = bench('forestry', L, 'bare'), xg = groves.filter(g => g.level <= L).map(g => ({ a: g, h: model(xs, g).heartHr, x: model(xs, g).xpHr })).sort((p, q) => q.x - p.x)[0], hb = cost / bare.h, hg = cost / ge.h; worstH = Math.max(worstH, hb);
    log('  ' + pad(t.name.replace(' Hatchet', ''), 26) + pad(L, 10) + pad(r.level, 9) + pad(cost, 11) + pad(bare.a!.name, 22) + pad(bare.h.toFixed(2), 10) + pad(hb.toFixed(1) + 'h', 10) + pad(hg.toFixed(1) + 'h', 9) + `${(cost / xg.h).toFixed(1)}h (${xg.a!.name.replace('Ancient ', '')})`); rows.push(m);
  }
  check(worstH <= 24, `no single tempering takes more than a day of grove work unbuffed (longest ${worstH.toFixed(1)}h)`);
  log('  "best grove" maximises Heartwood per hour (the Yew grove fells the most logs); the last column is the grove with the best XP/h, which a player training for XP would be working.');
  check(run >= ladder * 6 && run <= ladder * 10, `a full run yields ${(run / ladder).toFixed(1)}× the ladder's cost: enough for every hatchet with a margin left for later sinks, not a flood`);
}
{ const e = METHODS.filter(a => a.chop!.grove || a.chop!.vine).every(a => a.chop!.share === FORESTRY.grove.share || a.chop!.share === FORESTRY.vine.share);
  check(e && FORESTRY.grove.share === 1.15, 'groves and vines are paced at the 1.15 share'); }
{ const s = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true }), a = ACTIONS.chop_starwood, x = inputs(s, a), r = single(a, x);
  log(`  everything at once on Elder Starwood at 99: summed bonus ${x.B.toFixed(1)} (cap ${FORESTRY.chanceBonusCap}), chance ${(r.p * 100).toFixed(1)}% (cap ${FORESTRY.maxChance * 100}), extra log ${x.d}% (cap ${FORESTRY.extraLogCap})`);
  check(r.p <= FORESTRY.maxChance && x.d <= FORESTRY.extraLogCap, 'caps hold with every bonus at once'); }
log(`  trees: ${TIMBERS.map(t => `${t.name} π ${t.pi}`).join(', ')}`);

// ---------------------------------------------------------------- 5. the 60-point chop-bonus cap: does a permanent tool upgrade survive it?
log('\n== 5. Modifier-cap study: tempered hatchets against the 60-point pool ==');
{
  const stacks: { name: string; profile: Profile; o: BenchOpts }[] = [
    { name: 'full (hearth, Feast)', profile: 'full', o: {} },
    { name: 'full + Artisan\'s Haste', profile: 'full', o: { draught: 'artisans_haste' } },
    { name: 'tier-5 Sanctum, bare', profile: 'bare', o: { sanctum: 5 } },
    { name: 'tier-5 Sanctum + full', profile: 'full', o: { sanctum: 5 } },
    { name: 'tier-5 Sanctum + full + Haste', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste' } },
    { name: '... + full Forester\'s Lodge', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste', lodge: 'full' } },
  ];
  // contributors at level 99 on the top tree
  const a99 = ACTIONS.chop_starwood, s0 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true, lodge: 'full' }), m0 = collectMods(s0);
  const parts: [string, number][] = [['gathering speed (Lodestone relic, Grace sigil)', m0.gatherSpeedPct], ['Forestry speed (familiar)', m0.forestrySpeedPct], ['skilling speed (Artisan\'s Haste)', m0.skillSpeedPct], ['Sanctum workshops (Timber Lodge)', fx(s0, 'speed', 'forestry')], ['Honed IV gizmo (1.5 a rank)', 1.5 * toolPerk(s0, a99, 'honed')], ['Keen Edge (Lodge)', m0.forestryChancePct], ['tempered hatchet', ITEMS[s0.toolbelt.hatchet!].tool!.chancePct ?? 0]];
  log('  what feeds the pool at level 99 with everything stacked: ' + parts.map(([n, v]) => `${n} ${v.toFixed(1)}`).join(', ') + ` = ${parts.reduce((t, [, v]) => t + v, 0).toFixed(1)} (cap ${FORESTRY.chanceBonusCap})`);
  const rules: CapRule[] = ['legacy', 'toolOutside', 'toolMultiplies', 'capRaised', 'current'];
  const hrs = (st: typeof stacks[0], tempered: boolean, rule: CapRule) => { RULE = rule; const h = hours(st.profile, { ...st.o, tempered }); RULE = 'current'; return h; };
  const top = (st: typeof stacks[0], tempered: boolean, rule: CapRule) => { RULE = rule; const x = best(99, st.profile, { ...st.o, tempered }).xpHr; RULE = 'current'; return x; };
  log('  ' + pad('stack', 34) + pad('pool at 99', 12) + rules.map(r => pad(r + ' (tempering gain, 1→99 h)', 33)).join(''));
  const gains: Record<string, number[]> = {};
  for (const st of stacks) {
    const s = bench('forestry', 99, st.profile, st.o), x = inputs(s, ACTIONS.chop_starwood), pool = x.B - x.tool;
    const row = rules.map(r => { const un = hrs(st, false, r), te = hrs(st, true, r), gx = top(st, true, r) / top(st, false, r) - 1; (gains[r] ??= []).push(gx); return pad(`${(gx * 100).toFixed(1)}% (${un.toFixed(0)}→${te.toFixed(0)}h)`, 33); });
    log('  ' + pad(st.name, 34) + pad(pool.toFixed(1) + (pool > FORESTRY.chanceBonusCap ? ' over' : ''), 12) + row.join(''));
  }
  // what each rule does to the pacing rules the project enforces
  log('  pacing rules at the strongest stack (everything + tempered): 1→99 with the Sanctum fully built must stay at 168 h or more only without tempering (tools/pacing.ts) and every non-Sanctum profile at 240 h or more');
  const strongest = { name: 'strongest', profile: 'full' as Profile, o: { draught: 'artisans_haste', tempered: true } as BenchOpts };
  const sanct = { name: 'Sanctum strongest', profile: 'full' as Profile, o: { sanctum: 5, draught: 'artisans_haste', tempered: true } as BenchOpts };
  for (const r of rules) { RULE = r; const a = hours(strongest.profile, strongest.o), b = hours(sanct.profile, sanct.o); RULE = 'current'; log(`  ${pad(r, 16)} strongest non-Sanctum stack ${a.toFixed(0)}h, strongest Sanctum stack ${b.toFixed(0)}h`); }
  // The rules agree wherever the pool (everything but the tool) is at most 56: only the very top stack is affected by any choice.
  { const allEqual = ['toolOutside', 'capRaised', 'current'].every(r => { let ok = true; for (const st of stacks.slice(0, 4)) for (const L of [40, 70, 99]) { const s = bench('forestry', L, st.profile, { ...st.o, tempered: true }), a = best(L, st.profile, { ...st.o, tempered: true }).a!; RULE = r as CapRule; const x1 = single(a, inputs(s, a)).xpHr; RULE = 'legacy'; const x0 = single(a, inputs(s, a)).xpHr; if (Math.abs(x1 / x0 - 1) > 1e-9) ok = false; } return ok; });
    check(allEqual, 'every alternative, and the game split cap, gives identical results to the legacy single cap on the four weaker stacks: the choice only matters on the top one (pool above 56)'); }
  // Regression: how the legacy rule behaved, then the game's split cap
  RULE = 'legacy';
  const s1 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true, lodge: 'full' }), s2 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', lodge: 'full' });
  const dead = Math.abs(single(a99, inputs(s1, a99)).xpHr / single(a99, inputs(s2, a99)).xpHr - 1);
  log(`  with the legacy rule, tempering added ${(dead * 100).toFixed(2)}% XP/h on the strongest Sanctum stack`);
  check(dead < 1e-9, 'STUDY FINDING: under the legacy single cap a tempered hatchet added nothing once the pool was full (the gap the split cap closes)');
  RULE = 'current';
  for (const r of ['toolOutside', 'toolMultiplies', 'capRaised', 'current'] as CapRule[]) { RULE = r; const g = single(a99, inputs(s1, a99)).xpHr / single(a99, inputs(s2, a99)).xpHr - 1; RULE = 'current'; log(`  ${pad(r, 16)} tempering adds ${(g * 100).toFixed(2)}% on that stack`); }
}

// ---------------------------------------------------------------- 6. The Forester's Lodge
log("\n== 6. The Forester's Lodge: what 245 tokens buy ==");
{
  const sh = FORESTERS_LODGE, total = shopTotal(sh);
  check(sh.upgrades.length === 12 && total === 245, `12 upgrades, ${total} tokens in all; at one token per two hours that is about ${(total / tokensPerHour()).toFixed(0)} h of eligible training`);
  // effect of each upgrade at full rank on the best method, at representative stacks (XP/h change at level 99 unless noted)
  const stacksL: { name: string; profile: Profile; o: BenchOpts }[] = [
    { name: 'bare', profile: 'bare', o: {} }, { name: 'geared', profile: 'geared', o: {} }, { name: 'full', profile: 'full', o: {} },
    { name: 'full + Haste + tempered', profile: 'full', o: { draught: 'artisans_haste', tempered: true } },
    { name: 'Sanctum 5 + full', profile: 'full', o: { sanctum: 5 } },
    { name: 'Sanctum 5 + everything + tempered', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste', tempered: true } },
  ];
  const withRanks = (st: typeof stacksL[0], r: Record<string, number>, L = 99) => { const s = bench('forestry', L, st.profile, st.o); s.shop = r; return s; };
  const rateOf = (st: typeof stacksL[0], r: Record<string, number>, id: string, L = 99) => { const s = withRanks(st, r, L), a = ACTIONS[id], x = inputs(s, a), m = model(s, a), one = single(a, x); return { xp: m.xpHr, logs: m.logsHr, heart: m.heartHr, activeXp: one.activeXp }; };
  // the number each upgrade is judged by: Keen Edge, Swift Felling, Timber Wisdom, Felling Awareness and Vine Specialist by XP/h; Bountiful Harvest by logs/h;
  // Focused Precision by the XP a seized Focus adds; the grove upgrades by grove XP/h at level 75 (two trees: the circuit has gaps) and at 99 (three trees); Heartwood Instinct by Heartwood/h.
  const metric: Record<string, { id: string; L?: number; of: (r: ReturnType<typeof rateOf>) => number; note?: string }> = {
    keen_edge: { id: 'chop_starwood', of: r => r.xp }, swift_felling: { id: 'chop_starwood', of: r => r.xp }, bountiful_harvest: { id: 'chop_starwood', of: r => r.logs }, timber_wisdom: { id: 'chop_starwood', of: r => r.xp },
    felling_awareness: { id: 'chop_starwood', of: r => r.xp }, focused_precision: { id: 'chop_starwood', of: r => 1 + r.activeXp, note: 'seized Focus' }, vine_specialist: { id: 'vine_strangle', of: r => r.xp },
    ancient_endurance: { id: 'grove_spiritwood', L: 75, of: r => r.xp, note: 'level 75' }, grove_renewal: { id: 'grove_spiritwood', L: 75, of: r => r.xp, note: 'level 75' }, heartwood_instinct: { id: 'grove_starwood', of: r => r.heart },
  };
  log(pad('each upgrade at full rank, on its own (gain in the number it is judged by)', 70) + stacksL.map(s => pad(s.name, 20)).join(''));
  const worthless: string[] = [];
  for (const u of sh.upgrades) {
    const mt = metric[u.id]; if (!mt) { log(pad(`${u.name}: a straight multiplier on a drop chance (+${u.effect.per * u.max * u.effect.scale}%), never capped, never gated`, 70)); continue; }
    const cells = stacksL.map(st => rateOf(st, { [u.id]: u.max }, mt.id, mt.L ?? 99)).map((g, i) => mt.of(g) / mt.of(rateOf(stacksL[i], {}, mt.id, mt.L ?? 99)) - 1);
    log(pad(`${u.name} (${mt.id.replace('chop_', '').replace('grove_', 'grove ').replace('vine_', 'vine ')}${mt.note ? ', ' + mt.note : ''})`, 70) + cells.map(c => pad((c * 100).toFixed(2) + '%', 20)).join(''));
    if (cells.every(c => Math.abs(c) < 1e-9)) worthless.push(u.name);
    else if (Math.abs(cells[cells.length - 1]) < 1e-9) worthless.push(u.name + ' (at the strongest stack)');
  }
  { const g99 = ['ancient_endurance', 'grove_renewal'].map(id => rateOf(stacksL[0], { [id]: 3 }, 'grove_starwood').xp / rateOf(stacksL[0], {}, 'grove_starwood').xp - 1);
    log(`  at Forestry 80 and above the circuit has three trees, which already cover the whole 1,500-tick cycle (3 × 500 = 500 + 1,000): grove uptime is 100% and Ancient Endurance / Grove Renewal add ${g99.map(g => (g * 100).toFixed(2) + '%').join(' / ')} to grove XP/h`); }
  log(`  upgrades that do nothing on some stack: ${worthless.join('; ') || 'none'}`);
  // Focus gains, Heartwood per hour, tempering time, active vs idle, the cape
  const hw = (st: typeof stacksL[0], r: Record<string, number>) => { const s = withRanks(st, r); let top = { h: 0, id: '' }; for (const a of METHODS) if (a.chop!.grove && a.level <= 99) { const m = model(s, a); if (m.heartHr > top.h) top = { h: m.heartHr, id: a.name }; } return top; };
  const fullR = Object.fromEntries(sh.upgrades.map(u => [u.id, u.max]));
  const h0 = hw(stacksL[0], {}), h1 = hw(stacksL[0], fullR), h2 = hw(stacksL[3], fullR);
  log(`  Heartwood per hour (best grove at 99): bare ${h0.h.toFixed(2)} (${h0.id}) → full Lodge ${h1.h.toFixed(2)}; strongest stack with a full Lodge ${h2.h.toFixed(2)}`);
  { const g = (r: Record<string, number>) => rateOf(stacksL[0], r, 'grove_starwood').heart; check(Math.abs(g({ heartwood_instinct: 5 }) / g({}) - 1.2) < 1e-9, `Heartwood Instinct V: +20% Heartwood discovery on the same grove`); }
  log(`  the 210-Heartwood ladder takes about ${(210 / h0.h).toFixed(0)} h of best-grove work unbuffed, ${(210 / h1.h).toFixed(0)} h with a full Lodge`);
  const aS = ACTIONS.chop_starwood; for (const [nm, st] of [['bare', stacksL[0]], ['full + Haste + tempered', stacksL[3]]] as const) {
    const s0 = withRanks(st, {}), s1 = withRanks(st, fullR), m0 = single(aS, inputs(s0, aS)), m1 = single(aS, inputs(s1, aS));
    log(`  ${nm}, level 99 Starwood: idle ${k(m0.xpHr)} → ${k(m1.xpHr)} XP/h with a full Lodge; seizing every Focus adds ${(m0.activeXp * 100).toFixed(1)}% XP (${(m0.active * 100).toFixed(1)}% logs) → ${(m1.activeXp * 100).toFixed(1)}% XP (${(m1.active * 100).toFixed(1)}% logs)`);
  }
  { const s = withRanks(stacksL[0], fullR), a = aS, i0 = inputs(s, a), i1 = { ...i0, focusM: i0.focusM - 0.5 }; // m includes the cape at 99: the same character at 98
    const c99 = single(a, i0).active, c98 = single(a, i1).active;
    check(c99 > c98 && Math.abs(i0.focusM - i1.focusM - 0.5) < 1e-12, `the cape's +50% Focus frequency still stacks with Felling Awareness: seized gain ${(c98 * 100).toFixed(1)}% → ${(c99 * 100).toFixed(1)}% at 99`); }
  { const m98 = collectMods(bench('forestry', 98, 'bare', { lodge: 'full' })), m99 = collectMods(bench('forestry', 99, 'bare', { lodge: 'full' }));
    check(Math.abs(m99.fellingMult - m98.fellingMult - 0.5) < 1e-12 && Math.abs(m99.extraLogPct - m98.extraLogPct - 5) < 1e-12 && Math.abs(m98.fellingMult - 0.12) < 1e-12 && Math.abs(m98.extraLogPct - 3) < 1e-12, 'level 99 adds the cape (Focus +50%, extra logs +5%) on top of Felling Awareness (+12%) and Bountiful Harvest (+3%): they stack additively'); }
  // the integration question: Keen Edge against the split cap
  log("\n  Keen Edge against the 56 + 4 split cap (hours 1→99 on the strongest Sanctum stack, tempered, full Lodge; and Keen Edge's own worth there):");
  const topStack = { profile: 'full' as Profile, o: { sanctum: 5, draught: 'artisans_haste', tempered: true, lodge: 'full' } as BenchOpts };
  const noKeen = (r: CapRule) => { RULE = r; const s = bench('forestry', 99, topStack.profile, topStack.o); const x1 = single(aS, inputs(s, aS)).xpHr; s.shop = { ...s.shop, keen_edge: 0 }; const x0 = single(aS, inputs(s, aS)).xpHr; RULE = 'current'; return x1 / x0 - 1; };
  const rowsK: [CapRule, string][] = [['current', 'current: pool incl. Keen Edge ≤ 56, tempering +4'], ['keenOutside', 'Keen Edge outside the pool, like tempering (total ≤ 64.5)'], ['keenWithTool', "Keen Edge shares tempering's reserve (4 + Keen Edge)"], ['keenMultiplies', 'permanent points multiply the capped pool']];
  const hk: Record<string, number> = {};
  for (const [r, label] of rowsK) { RULE = r; const hh = hours(topStack.profile, topStack.o), hu = hours(topStack.profile, { ...topStack.o, tempered: false }), hn = hours(topStack.profile, topStack.o, 1, 99); RULE = 'current'; hk[r] = hh;
    log(`    ${pad(label, 66)} tempered ${hh.toFixed(0)}h · untempered ${hu.toFixed(0)}h · Keen Edge III is worth ${(noKeen(r) * 100).toFixed(2)}% XP/h there`); }
  log('    the other stacks: a Keen Edge rank is worth its full 1.5 points wherever the pool is under 56, so every rule agrees with the current one there.');
  check(hk['current'] >= 168, `with the current rule the strongest Sanctum stack stays at or above the 168h floor (${hk['current'].toFixed(0)}h)`);
  check(Math.abs(noKeen('current')) < 1e-9, 'FINDING: under the current rule Keen Edge adds nothing at the strongest Sanctum stack (pool 64.5 against a cap of 56); the alternatives above are for approval');
}

console.log(failures ? `\n${failures} FORESTRY BALANCE CHECK(S) FAILED` : '\nall forestry balance checks passed');
process.exit(failures ? 1 : 0);
