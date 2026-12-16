// Gathering balance calculator. Reads /content and calls the engine's own gatherAction (through engine/rates), so it
// cannot disagree with the game. Run: bun tools/balance/gathering.ts            full tables
//                                       bun tools/balance/gathering.ts --quiet    checks only (part of `bun run test`)
// It reports; it never changes a number. Checks cover structure only (ladders improve, playable skills can reach 99):
// pace targets for each skill are set when that skill's numbers are approved.
import { buildRegistry } from '../../src/content/registry';
import { shippedPack } from '../../src/content/shipped';
import { climbHours, gatherRates, statsOf } from '../../src/engine/rates';

const quiet = process.argv.includes('--quiet');
const C = buildRegistry(shippedPack());
let fails = 0;
const check = (c: boolean, m: string) => { if (!c) fails++; if (!c || !quiet) console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
const out = (s: string) => { if (!quiet) console.log(s); };
const pad = (s: string | number, n: number) => String(s).padEnd(n);

const ladders = new Map<string, typeof C.pack.tools.tools>();
for (const t of Object.values(C.tools)) if (t.tier) { const k = `${t.skill}:${t.type}`; ladders.set(k, [...(ladders.get(k) ?? []), t]); }
for (const [k, tools] of ladders) {
  tools.sort((a, b) => a.tier! - b.tier!);
  const res = Object.values(C.resources).filter(r => r.toolType === tools[0].type && !r.disabled).sort((a, b) => a.level - b.level);
  out(`\n== ${k}: actions per unit / units per hour / XP per hour (base stats, no bonuses) ==`);
  out(pad('tool', 28) + res.map(r => pad(`${r.name} (${r.level})`, 30)).join(''));
  for (const t of tools) out(pad(`${C.items[t.id].name} [${t.requiredLevel}]`, 28) + res.map(r => { const g = gatherRates(C, statsOf(t), r); return pad(`${g.actionsPerUnit.toFixed(2)} / ${g.unitsPerHour.toFixed(0)} / ${(g.xpPerHour / 1000).toFixed(1)}k`, 30); }).join(''));
  for (const r of res) {
    const rates = tools.map(t => gatherRates(C, statsOf(t), r).unitsPerHour);
    check(rates.every((v, i) => i === 0 || v >= rates[i - 1] - 1e-9), `${k} on ${r.name}: every tier gathers at least as fast as the tier below`);
  }
}
out('\n== estimated hours 1→99 (best resource and tool each level allows, base stats) ==');
for (const skill of [...new Set(Object.values(C.resources).map(r => r.skill))]) {
  const cl = climbHours(C, skill);
  out(`  ${pad(C.skills[skill].name, 14)} ${Number.isFinite(cl.hours) ? `${cl.hours.toFixed(1)} h (${(cl.hours / 24).toFixed(1)} days)` : `stuck at level ${cl.stuckAt}`}  [${C.skills[skill].status}]`);
  check(Number.isFinite(cl.hours) || !C.playable(skill), `${C.skills[skill].name}: a playable skill can be trained from 1 to 99`);
}
console.log(fails ? `\n${fails} GATHERING BALANCE CHECK(S) FAILED` : '\nall gathering balance checks passed');
if (fails) process.exit(1);
