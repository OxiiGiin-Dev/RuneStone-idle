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
import { FORESTRY, averageChance, effectiveChance, focusChance, focusShare, groveRegrow, groveTrees, groveUptime, rawChance } from '../../src/data/forestry';
import { fx } from '../../src/data/sanctum';
import { ranchProc } from '../../src/data/ranch';
import { XP_TABLE, collectMods, xpFactor } from '../../src/engine/core';
import { ratesFor } from '../../src/engine/skilling';
import { toolPerk } from '../../src/engine/aether';
import type { ActionDefinition, PlayerState } from '../../src/types';
import { bench, furnace, type BenchOpts, type Profile } from './bench';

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
    L: lvlOf(s), power: h.tool!.power!,
    B: m.gatherSpeedPct + m.forestrySpeedPct + m.skillSpeedPct + fx(s, 'speed', 'forestry') + 1.5 * toolPerk(s, a, 'honed') + m.forestryChancePct + (h.tool!.chancePct ?? 0),
    d: Math.min(FORESTRY.extraLogCap, m.doubleGatherPct + m.extraLogPct), focusM: m.surgeMult + m.fellingMult,
    proc: (fx(s, 'proc', 'forestry') + ranchProc(s, 'forestry')) / 100, xpMult: xpFactor(s, 'forestry', m), regrowPct: m.groveRegrowPct,
  };
}
/** Hourly rates of one method (not blended). */
function single(a: ActionDefinition, x: ReturnType<typeof inputs>) {
  const p = effectiveChance(rawChance(a.chop!.c, a.chop!.pi, x.power, x.L), x.B);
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
{ // Felling Focus: optional active gain. The approval measured it on the newest tree at 30, 60 and 92 (20.0%, 21.0%, 19.2%).
  const gain = (L: number, id: string) => { const s = bench('forestry', L, 'bare'), a = ACTIONS[id]; return single(a, inputs(s, a)).active; };
  const ref = [[30, 'chop_maple', 0.200], [60, 'chop_ironwood', 0.210], [92, 'chop_starwood', 0.192]] as const;
  check(ref.every(([L, id, want]) => Math.abs(gain(L, id) - want) < 0.0015), `seizing every Felling Focus on the newest tree: ${ref.map(([L, id]) => `${(gain(L, id) * 100).toFixed(1)}% at ${L}`).join(', ')} (approved 20.0, 21.0, 19.2)`);
  const g: string[] = []; let hi = 0; for (const L of [28, 45, 60, 68, 75, 80, 90, 99]) { const b = best(L, 'bare'), x = gain(L, b.a!.chop!.grove ? b.a!.chop!.grove.understory : b.a!.id); hi = Math.max(hi, x); g.push(`${L} ${b.a!.name} ${(x * 100).toFixed(1)}%`); }
  log(`  on the best XP method instead (a higher chop chance brings Focus more often): ${g.join(', ')}`);
  log(`  FINDING: up to ${(hi * 100).toFixed(1)}% on vines and groves, above the approved 19–21%. Idle and offline rates are unaffected.`);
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
{ // Heartwood: 1 per 100 grove logs; the 210 the ladder needs
  let heart = 0; for (let L = 45; L < 99; L++) { const b = best(L, 'bare'); heart += b.r!.heartHr * (XP_TABLE[L + 1] - XP_TABLE[L]) / b.xpHr; }
  const at99 = model(bench('forestry', 99, 'bare'), ACTIONS.grove_starwood).heartHr;
  log(`  Heartwood: ${at99.toFixed(2)}/h at the Ancient Starwood Grove at 99 (${(1 / at99).toFixed(1)}h each); training 1→99 on the best method yields about ${heart.toFixed(0)}; the whole tempering ladder costs ${Object.values(FORESTRY.temper.costs).reduce((a, b) => a + b, 0)}`);
  check(FORESTRY.grove.heartwoodChance === 1 / 100, 'Heartwood is 1 per 100 grove logs');
}
{ const e = METHODS.filter(a => a.chop!.grove || a.chop!.vine).every(a => a.chop!.share === FORESTRY.grove.share || a.chop!.share === FORESTRY.vine.share);
  check(e && FORESTRY.grove.share === 1.15, 'groves and vines are paced at the 1.15 share'); }
{ const s = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered: true }), a = ACTIONS.chop_starwood, x = inputs(s, a), r = single(a, x);
  log(`  everything at once on Elder Starwood at 99: summed bonus ${x.B.toFixed(1)} (cap ${FORESTRY.chanceBonusCap}), chance ${(r.p * 100).toFixed(1)}% (cap ${FORESTRY.maxChance * 100}), extra log ${x.d}% (cap ${FORESTRY.extraLogCap})`);
  check(r.p <= FORESTRY.maxChance && x.d <= FORESTRY.extraLogCap, 'caps hold with every bonus at once'); }
log(`  trees: ${TIMBERS.map(t => `${t.name} π ${t.pi}`).join(', ')}`);

console.log(failures ? `\n${failures} FORESTRY BALANCE CHECK(S) FAILED` : '\nall forestry balance checks passed');
process.exit(failures ? 1 : 0);
