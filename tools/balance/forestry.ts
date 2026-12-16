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
import { FORESTRY, averageChance, bonusTotal, effectiveChance, focusChance, focusShare, groveRegrow, groveTrees, groveUptime, rawChance } from '../../src/data/forestry';
import { fx } from '../../src/data/sanctum';
import { ranchProc } from '../../src/data/ranch';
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
    L: lvlOf(s), power: h.tool!.power!, tool: h.tool!.chancePct ?? 0,
    B: m.gatherSpeedPct + m.forestrySpeedPct + m.skillSpeedPct + fx(s, 'speed', 'forestry') + 1.5 * toolPerk(s, a, 'honed') + m.forestryChancePct + (h.tool!.chancePct ?? 0),
    d: Math.min(FORESTRY.extraLogCap, m.doubleGatherPct + m.extraLogPct), focusM: m.surgeMult + m.fellingMult,
    proc: (fx(s, 'proc', 'forestry') + ranchProc(s, 'forestry')) / 100, xpMult: xpFactor(s, 'forestry', m), regrowPct: m.groveRegrowPct,
  };
}
/** How the chop-chance bonus is combined. 'current' is the game's split cap (the same `effectiveChance` the runtime calls); 'legacy' is the single
 *  60-point cap the game had before it, kept so the study in section 5 can show what changed; the others are the alternatives that were studied. */
type CapRule = 'current' | 'legacy' | 'toolOutside' | 'toolMultiplies' | 'capRaised';
let RULE: CapRule = 'current';
const withBonus = (q: number, x: ReturnType<typeof inputs>) => {
  const cap = FORESTRY.chanceBonusCap, pool = x.B - x.tool, c = (v: number) => Math.max(0, Math.min(cap, v));
  switch (RULE) {
    case 'current': return effectiveChance(q, pool, x.tool);
    case 'legacy': return Math.min(FORESTRY.maxChance, q * (1 + c(x.B) / 100));
    case 'toolOutside': return Math.min(FORESTRY.maxChance, q * (1 + (c(pool) + x.tool) / 100));            // the pool is capped at 60, the tool's points are added after it
    case 'toolMultiplies': return Math.min(FORESTRY.maxChance, q * (1 + c(pool) / 100) * (1 + x.tool / 100));   // the tool is a separate multiplier
    case 'capRaised': return Math.min(FORESTRY.maxChance, q * (1 + Math.max(0, Math.min(cap + x.tool, x.B)) / 100));  // the cap grows by the tool's points
  }
};
/** Hourly rates of one method (not blended). */
function single(a: ActionDefinition, x: ReturnType<typeof inputs>) {
  const p = withBonus(rawChance(a.chop!.c, a.chop!.pi, x.power, x.L), x);
  const pAvg = averageChance(p, x.focusM), succHr = 6000 / FORESTRY.attemptTicks * pAvg;
  const xpHr = succHr * a.xp * (1 + x.proc) * x.xpMult, logsHr = a.outputs?.length ? succHr * (1 + x.d / 100) * (1 + x.proc) : 0;
  // Seizing every Focus doubles logs and XP for the rest of its window: the optional active gain.
  const f = focusShare(p, x.focusM), active = f * focusChance(p) / pAvg;
  return { p, pAvg, xpHr, logsHr, succHr, active };
}
/** A method as the player sees it: a grove blends its trees with its understory by uptime. */
function model(s: PlayerState, a: ActionDefinition) {
  const x = inputs(s, a), r = single(a, x);
  if (!a.chop!.grove) return { ...r, heartHr: 0, uptime: 1 };
  const u = groveUptime(groveTrees(x.L), groveRegrow(x.regrowPct)), b = single(ACTIONS[a.chop!.grove.understory], x);
  return { ...r, xpHr: u * r.xpHr + (1 - u) * b.xpHr, logsHr: u * r.logsHr + (1 - u) * b.logsHr, heartHr: u * r.succHr * FORESTRY.grove.heartwoodChance, uptime: u };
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
  const profiles: [Profile, BenchOpts][] = [['bare', {}], ['geared', {}], ['full', {}], ['full', { draught: 'artisans_haste', tempered: true }], ['bare', { sanctum: 5 }], ['full', { sanctum: 5, draught: 'prospectors_focus', tempered: true }]];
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
const PROFILES: { name: string; profile: Profile; o: BenchOpts; approved?: number; target?: number }[] = [
  { name: 'unbuffed (milestones only)', profile: 'bare', o: {}, approved: 410, target: 396 },
  { name: 'geared (relics, familiar, gizmos)', profile: 'geared', o: {}, approved: 316, target: 305 },
  { name: 'fully buffed (+ hearth, Feast)', profile: 'full', o: {}, approved: 287, target: 276 },
  { name: 'fully buffed + tempered hatchets', profile: 'full', o: { tempered: true } },
  { name: "fully buffed + Artisan's Haste", profile: 'full', o: { draught: 'artisans_haste' } },
  { name: 'strongest: full + Haste + tempered', profile: 'full', o: { draught: 'artisans_haste', tempered: true }, target: 263 },
  { name: "full + Prospector's Focus + tempered", profile: 'full', o: { draught: 'prospectors_focus', tempered: true } },
  { name: 'tier-5 Sanctum, unbuffed', profile: 'bare', o: { sanctum: 5 } },
  { name: 'tier-5 Sanctum, everything + tempered', profile: 'full', o: { sanctum: 5, draught: 'artisans_haste', tempered: true } },
];
const H: Record<string, number> = {};
log(pad('profile', 40) + pad('1→40', 8) + pad('1→99', 16) + pad('target*', 9) + pad('approved calc (1.15)', 22) + 'XP/h @99');
for (const P of PROFILES) {
  const h = hours(P.profile, P.o), e = hours(P.profile, P.o, 1, 40); H[P.name] = h;
  log(pad(P.name, 40) + pad(e.toFixed(1) + 'h', 8) + pad(`${h.toFixed(0)}h (${(h / 24).toFixed(1)}d)`, 16) + pad(P.target ? P.target + 'h' : '', 9) + pad(P.approved ? P.approved + 'h' : '', 22) + k(best(99, P.profile, P.o).xpHr));
}
log('  * the targets were computed with a 1.20 grove share; the approved share is 1.15 (approved-calculator column).');
check(H['unbuffed (milestones only)'] <= 504 && H['unbuffed (milestones only)'] >= 240, `unbuffed 1→99 inside 240–504h (${H['unbuffed (milestones only)'].toFixed(0)}h)`);
for (const P of PROFILES) if (!P.o.sanctum) check(H[P.name] >= 240, `${P.name}: at least 240h (${H[P.name].toFixed(0)}h)`);
check(H['tier-5 Sanctum, unbuffed'] >= 168 && H['tier-5 Sanctum, unbuffed'] <= 288, `tier-5 Sanctum, unbuffed: 168–288h, as tools/pacing.ts and the approval define it (${H['tier-5 Sanctum, unbuffed'].toFixed(0)}h)`);
log(`  note: tier-5 Sanctum with every buff, a draught and tempered hatchets stacked is ${H['tier-5 Sanctum, everything + tempered'].toFixed(0)}h; no pacing rule covers that stack (Angling gives 171h and Quarrying 192h for the same stack without tempering).`);
for (const P of PROFILES) if (P.approved) check(Math.abs(H[P.name] / P.approved - 1) <= 0.03, `${P.name}: within 3% of the approved calculator at share 1.15 (${H[P.name].toFixed(0)} vs ${P.approved}h)`);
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
  check(Math.abs(r - (1 + (5 + 4) / 100) / (1 + 5 / 100)) < 1e-12, `a tempered hatchet adds 4 points to the chop bonus (Elder Starwood at 99: ×${r.toFixed(4)} chance)`);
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
  ];
  // contributors at level 99 on the top tree
  const a99 = ACTIONS.chop_starwood, s0 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true }), m0 = collectMods(s0);
  const parts: [string, number][] = [['gathering speed (Lodestone relic, Grace sigil)', m0.gatherSpeedPct], ['Forestry speed (familiar)', m0.forestrySpeedPct], ['skilling speed (Artisan\'s Haste)', m0.skillSpeedPct], ['Sanctum workshops (Timber Lodge)', fx(s0, 'speed', 'forestry')], ['Honed IV gizmo (1.5 a rank)', 1.5 * toolPerk(s0, a99, 'honed')], ['Sure Grip milestone', m0.forestryChancePct], ['tempered hatchet', ITEMS[s0.toolbelt.hatchet!].tool!.chancePct ?? 0]];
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
  const s1 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true }), s2 = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste' });
  const dead = Math.abs(single(a99, inputs(s1, a99)).xpHr / single(a99, inputs(s2, a99)).xpHr - 1);
  log(`  with the legacy rule, tempering added ${(dead * 100).toFixed(2)}% XP/h on the strongest Sanctum stack`);
  check(dead < 1e-9, 'STUDY FINDING: under the legacy single cap a tempered hatchet added nothing once the pool was full (the gap the split cap closes)');
  RULE = 'current';
  for (const r of ['toolOutside', 'toolMultiplies', 'capRaised', 'current'] as CapRule[]) { RULE = r; const g = single(a99, inputs(s1, a99)).xpHr / single(a99, inputs(s2, a99)).xpHr - 1; RULE = 'current'; log(`  ${pad(r, 16)} tempering adds ${(g * 100).toFixed(2)}% on that stack`); }
}

console.log(failures ? `\n${failures} FORESTRY BALANCE CHECK(S) FAILED` : '\nall forestry balance checks passed');
process.exit(failures ? 1 : 0);
