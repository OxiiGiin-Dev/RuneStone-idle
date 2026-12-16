// Forestry V2 calculator. Reads the content files (or --content <dir> of exported files) and runs the engine's own
// gathering action through engine/rates, so it can never disagree with play.
//   bun tools/balance/forestry.ts                 every table
//   bun tools/balance/forestry.ts --quiet         checks only (part of `bun run test`)
//   bun tools/balance/forestry.ts --content dir   the same on files exported from the developer editor
// Heartwood Tempering, the Forester's Lodge catalog, Felling Focus and the future-buff allowances are PROPOSALS (below):
// they are modelled here as modifiers through the engine's own modifier resolution, and are not in /content until approved.
import { buildRegistry, type Registry } from '../../src/content/registry';
import type { ContentPack, ModifierDef, ToolDef } from '../../src/content/schema';
import { newPlayer, xpTable } from '../../src/engine/core';
import { plain, toolStats, xpMultiplier } from '../../src/engine/modifiers';
import { bestToolAt, climbHours, climbSpan, gatherRates, statsOf } from '../../src/engine/rates';
import { contentArg, packFrom } from '../lib/content';

const quiet = process.argv.includes('--quiet');
let fails = 0;
const check = (c: boolean, m: string) => { if (!c) fails++; if (!c || !quiet) console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
const out = (s = '') => { if (!quiet) console.log(s); };
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const k = (n: number) => (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : Math.round(n).toLocaleString('en-US'));
const days = (h: number) => (Number.isFinite(h) ? `${h.toFixed(0)} h (${(h / 24).toFixed(1)} d)` : 'never');

// ---------------------------------------------------------------- proposals (not in /content until approved)
export const PROPOSAL = {
  /** Heartwood Tempering on tiers VI–X: stats added to the hatchet. */
  tempering: { fromTier: 6, powerPct: 8, efficiency: 4, handling: 6, heartwood: [10, 20, 30, 40, 50], bars: 2, forgingOffset: 4 },
  /** Forester's Lodge (Runic Tokens). Rank costs follow V1: 3 ranks 1/3/6, 5 ranks 1/3/6/10/15. Upgrades that need systems not yet built are listed with `needs`. */
  lodge: [
    { id: 'keen_edge', name: 'Keen Edge', ranks: 5, mod: { key: 'powerPct', value: 1 } },
    { id: 'swift_felling', name: 'Swift Felling', ranks: 5, mod: { key: 'speed', value: 1 } },
    { id: 'grain_reader', name: 'Grain Reader', ranks: 5, mod: { key: 'penetration', value: 2 } },
    { id: 'timber_wisdom', name: 'Timber Wisdom', ranks: 5, mod: { key: 'xpPct', value: 0.4 } },
    { id: 'clean_cut', name: 'Clean Cut', ranks: 3, mod: { key: 'critChance', value: 0.5 } },
    { id: 'bountiful_harvest', name: 'Bountiful Harvest', ranks: 3, mod: { key: 'efficiency', value: 1 } },
    { id: 'steady_hands', name: 'Steady Hands', ranks: 3, mod: { key: 'handling', value: 2 } },
    { id: 'heartwood_instinct', name: 'Heartwood Instinct', ranks: 5, needs: 'Heartwood drops' },
    { id: 'nest_seeker', name: 'Nest Seeker', ranks: 5, needs: 'Runic Nests' },
    { id: 'felling_awareness', name: 'Felling Awareness', ranks: 3, needs: 'Felling Focus' },
    { id: 'focused_precision', name: 'Focused Precision', ranks: 3, needs: 'Felling Focus' },
    { id: 'forest_lore', name: 'Forest Lore', ranks: 3, needs: 'a 12th effect to choose' },
  ] as { id: string; name: string; ranks: number; mod?: ModifierDef; needs?: string }[],
  /** V1's approved active proc: seizing every Felling Focus was worth +20% logs and XP. Modelled as +20% Power. */
  fellingFocus: { key: 'powerPct', value: 20 } as ModifierDef,
  /** Placeholders for buffs that are not designed yet (potions, familiars, Homesteading), so the calculator can carry them. */
  allowances: {
    S: [{ key: 'powerPct', value: 5 }] as ModifierDef[],
    M: [{ key: 'powerPct', value: 10 }, { key: 'speed', value: 5 }, { key: 'xpPct', value: 5 }] as ModifierDef[],
  },
};
const RANK_COSTS: Record<number, number[]> = { 3: [1, 3, 6], 5: [1, 3, 6, 10, 15] };
export const lodgeTokens = () => PROPOSAL.lodge.reduce((t, u) => t + RANK_COSTS[u.ranks].reduce((a, b) => a + b, 0), 0);

/** A tempered copy of a hatchet (proposal), or the hatchet itself below tier VI. */
export function tempered(t: ToolDef): ToolDef {
  const p = PROPOSAL.tempering;
  if ((t.tier ?? 0) < p.fromTier) return t;
  const s = t.stats;
  return { ...t, stats: { ...s, power: Math.round((s.power ?? 0) * (1 + p.powerPct / 100)), efficiency: (s.efficiency ?? 0) + p.efficiency, handling: Math.min(100, (s.handling ?? 0) + p.handling) } };
}

// ---------------------------------------------------------------- profiles
interface Profile { name: string; toolAt: (C: Registry, L: number) => ToolDef | null; temper?: boolean; lodge?: boolean; mods?: ModifierDef[] }
const best = (C: Registry, L: number) => bestToolAt(C, 'hatchet', L);
const behind = (n: number) => (C: Registry, L: number) => { const b = best(C, L); return b ? Object.values(C.tools).find(t => t.type === 'hatchet' && t.tier === Math.max(1, (b.tier ?? 1) - n)) ?? b : null; };
export const PROFILES: Profile[] = [
  { name: '1. Casual idle, appropriate equipment (best hatchet the level allows)', toolAt: best },
  { name: '2. Minimally equipped idle (two tiers behind)', toolAt: behind(2) },
  { name: '2b. Starter hatchet only (Bronze throughout)', toolAt: C => C.tools.bronze_hatchet ?? null },
  { name: '3. Fully upgraded equipment (best hatchet, tempered from tier VI)', toolAt: best, temper: true },
  { name: '4. Optimized idle (3 + full Lodge + future allowance S)', toolAt: best, temper: true, lodge: true, mods: PROPOSAL.allowances.S },
  { name: '5. Active min/max (4 + Felling Focus + allowance M)', toolAt: best, temper: true, lodge: true, mods: [PROPOSAL.fellingFocus, ...PROPOSAL.allowances.M] },
];

/** A registry and state carrying a profile's Lodge ranks and buffs, so the engine's own modifier resolution applies them. */
function profileWorld(pack: ContentPack, pr: Profile) {
  const p: ContentPack = structuredClone(pack);
  const shop = p.shops.shops.find(s => s.skill === 'forestry');
  if (pr.lodge && shop) for (const u of PROPOSAL.lodge) if (u.mod) shop.upgrades.push({ id: u.id, name: u.name, desc: '', maxRank: u.ranks, costs: RANK_COSTS[u.ranks], modifiers: [{ ...u.mod, skill: 'forestry' }] });
  if (pr.mods?.length) p.buffs.buffs.push({ id: 'calc_allowance', name: 'allowance', durationTicks: 1e9, modifiers: pr.mods.map(m => ({ ...m, skill: 'forestry' })) });
  const C = buildRegistry(p), S = newPlayer(C, 1, 0);
  if (pr.lodge && shop) for (const u of PROPOSAL.lodge) if (u.mod) S.shop[u.id] = u.ranks;
  if (pr.mods?.length) S.buffs.push({ id: 'calc_allowance', ticks: 1e9 });
  return { C, S, statsFor: (t: ToolDef) => plain(toolStats(C, S, pr.temper ? tempered(t) : t, 'forestry')), xpMult: xpMultiplier(C, S, 'forestry') };
}
export function climb(pack: ContentPack, pr: Profile) {
  const w = profileWorld(pack, pr);
  return { w, cl: climbHours(w.C, 'forestry', { toolAt: (L, type) => (type === 'hatchet' ? pr.toolAt(w.C, L) : null), statsFor: w.statsFor, xpMult: w.xpMult }) };
}
/** The same pack with Forestry's gathering rule switched (option A: one log per chop with Handling carryover). */
export function withRule(pack: ContentPack, carryover: 'handling' | 'remainder' | 'full', maxUnits: number): ContentPack {
  const p = structuredClone(pack);
  p.rules.gathering.skills.forestry = { ...(p.rules.gathering.skills.forestry ?? {}), carryover, maxUnitsPerAction: maxUnits };
  return p;
}

// ---------------------------------------------------------------- run
const pack = packFrom(contentArg());
const C = buildRegistry(pack);
const hatchets = Object.values(C.tools).filter(t => t.type === 'hatchet').sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0));
const trees = Object.values(C.resources).filter(r => r.skill === 'forestry' && !r.disabled).sort((a, b) => a.level - b.level);
const g = C.gatheringRules('forestry');
const T = xpTable(C.rules.xp.maxVirtualLevel);
out(`Forestry V2 calculator — rule: carryover "${g.carryover}", up to ${g.maxUnitsPerAction} logs per chop, crits ×${g.critMultiplier}${contentArg() ? ` — content from ${contentArg()}` : ''}`);

out('\n== 1. Hatchets ==');
out(pad('tier', 6) + pad('hatchet', 28) + pad('level', 7) + pad('Power', 7) + pad('Speed', 7) + pad('Crit', 6) + pad('Pen', 6) + pad('Eff', 6) + pad('Hand', 6) + 'Forging recipe');
for (const t of hatchets) {
  const r = Object.values(C.recipes).find(x => x.outputs.some(o => o.item === t.id));
  out(pad(t.tier ?? '', 6) + pad(C.items[t.id].name, 28) + pad(t.requiredLevel, 7) + [t.stats.power, t.stats.speed, t.stats.critChance, t.stats.penetration, t.stats.efficiency, t.stats.handling].map((v, i) => pad(v ?? '—', i ? 6 : 7)).join('') + (r ? `Forging ${r.level}: ${r.inputs.map(i => `${i.qty} ${C.items[i.item].name}`).join(' + ')} → ${r.xp} XP` : 'no recipe'));
}

out('\n== 2. Trees ==');
out(pad('tree', 20) + pad('level', 7) + pad('durability', 12) + pad('hardness', 10) + pad('XP/log', 8) + pad('XP per 1,000 dur.', 19) + pad('log value', 10) + 'GC per 1,000 dur.');
for (const r of trees) { const v = C.items[r.drops[0].item].value; out(pad(r.name, 20) + pad(r.level, 7) + pad(r.durability, 12) + pad(r.hardness, 10) + pad(r.xp, 8) + pad((r.xp / r.durability * 1000).toFixed(2), 19) + pad(v, 10) + (v / r.durability * 1000).toFixed(1)); }

out('\n== 3. Production: chops per log · logs/h · XP/h · GC/h (base stats, no bonuses) ==');
out(pad('hatchet', 24) + trees.map(r => pad(r.name, 30)).join(''));
for (const t of hatchets) out(pad(C.items[t.id].name.replace(' Hatchet', ''), 24) + trees.map(r => { const q = gatherRates(C, statsOf(t), r); return pad(`${q.actionsPerUnit.toFixed(2)} · ${k(q.unitsPerHour)} · ${k(q.xpPerHour)} · ${k(q.unitsPerHour * C.items[r.drops[0].item].value)}`, 30); }).join(''));

out('\n== 4. Option A (one log per chop, Handling carryover) vs option B (every whole log a chop covers, remainder × Handling) ==');
const A = buildRegistry(withRule(pack, 'handling', 1)), B = buildRegistry(withRule(pack, 'remainder', 25));
const low = [trees[0], trees[2], trees[4]];
out(pad('hatchet', 24) + low.map(r => pad(`${r.name}: logs/h A → B`, 26)).join('') + pad('XP/h on Ash A → B', 22) + 'gain vs tier below on Ash A → B');
hatchets.forEach((t, i) => {
  const ash = (C2: Registry, h: ToolDef) => gatherRates(C2, statsOf(h), C2.resources[trees[0].id]);
  const prev = hatchets[i - 1];
  out(pad(C.items[t.id].name.replace(' Hatchet', ''), 24) + low.map(r => pad(`${k(gatherRates(A, statsOf(t), A.resources[r.id]).unitsPerHour)} → ${k(gatherRates(B, statsOf(t), B.resources[r.id]).unitsPerHour)}`, 26)).join('')
    + pad(`${k(ash(A, t).xpPerHour)} → ${k(ash(B, t).xpPerHour)}`, 22) + (prev ? `+${((ash(A, t).unitsPerHour / ash(A, prev).unitsPerHour - 1) * 100).toFixed(0)}% → +${((ash(B, t).unitsPerHour / ash(B, prev).unitsPerHour - 1) * 100).toFixed(0)}%` : ''));
});
const cmp = (Cx: Registry, label: string) => { const cl = climbHours(Cx, 'forestry'); out(`  ${pad(label, 10)} casual 1→40 ${climbSpan(Cx, cl, 1, 40).toFixed(1)} h · 40→99 ${climbSpan(Cx, cl, 40, 99).toFixed(0)} h · 1→99 ${days(cl.hours)}`); return cl.hours; };
const hA = cmp(A, 'option A'), hB = cmp(B, 'option B');
out('  Top-hatchet economy: logs/h and GC/h on each tree with Abyssal Aetherite');
for (const r of trees) { const a = gatherRates(A, statsOf(hatchets[9]), A.resources[r.id]), b = gatherRates(B, statsOf(hatchets[9]), B.resources[r.id]), v = C.items[r.drops[0].item].value; out(`    ${pad(r.name, 20)} A ${pad(k(a.unitsPerHour) + ' logs · ' + k(a.unitsPerHour * v) + ' GC', 26)} B ${k(b.unitsPerHour)} logs · ${k(b.unitsPerHour * v)} GC · ${k(b.xpPerHour)} XP`); }

out('\n== 5. Progression 1→99 (rule above) ==');
out(pad('profile', 72) + pad('1→40', 9) + pad('40→99', 9) + pad('1→99', 18) + 'XP/h at 98');
const prof: Record<string, number> = {};
for (const pr of PROFILES) { const { w, cl } = climb(pack, pr); prof[pr.name] = cl.hours; out(pad(pr.name, 72) + pad(climbSpan(w.C, cl, 1, 40).toFixed(1) + ' h', 9) + pad(climbSpan(w.C, cl, 40, 99).toFixed(0) + ' h', 9) + pad(days(cl.hours), 18) + k(cl.byLevel[cl.byLevel.length - 1]?.xpPerHour ?? 0)); }
out(`  Forester's Lodge proposal: ${PROPOSAL.lodge.length} upgrades, ${lodgeTokens()} Runic Tokens for every rank (about ${lodgeTokens() * 2} hours of training at one token per two hours).`);

out('\n== 6. Forging chain ==');
for (const t of hatchets) {
  const r = Object.values(C.recipes).find(x => x.outputs.some(o => o.item === t.id))!;
  const bar = r.inputs[0].item, stocked = C.pack.shops.exchange.stock.includes(bar);
  out(`  ${pad(C.items[t.id].name, 28)} Forging ${pad(r.level, 4)} use Forestry ${pad(t.requiredLevel, 4)} ${r.level > t.requiredLevel ? `(Forging ${r.level - t.requiredLevel} levels above use)` : ''} ${pad('', 1)}${r.inputs.map(i => `${i.qty} ${C.items[i.item].name}`).join(', ')} ${stocked ? `(Exchange ${Math.ceil(C.items[bar].value * C.rules.economy.buyMarkup)} GC)` : ''} → ${r.xp} XP`);
}

// ---------------------------------------------------------------- checks
out('\n== checks ==');
const bronze = C.tools.bronze_hatchet, ash = trees[0];
if (bronze && ash) check(Math.abs(gatherRates(C, { ...statsOf(bronze), critChance: 0 }, ash).actionsPerUnit - 5) < 1e-9, `the reference holds: Bronze Hatchet (Power ${bronze.stats.power}) on Ash (${ash.durability}) = 5 chops per log without crits`);
hatchets.forEach((t, i) => {
  // the trees this hatchet is the best tool for: unlocked before the next tier's level
  const until = hatchets[i + 1]?.requiredLevel ?? 100;
  const span = trees.filter(r => r.level < until);
  const top = span.map(r => ({ r, xp: gatherRates(C, statsOf(t), r).xpPerHour })).reduce((a, b) => (b.xp > a.xp ? b : a));
  check(top.r.id === span.at(-1)!.id, `${C.items[t.id].name}: of the trees open before tier ${(t.tier ?? 0) + 1}, the highest (${span.at(-1)!.name}) gives the most XP (best: ${top.r.name})`);
  const next = hatchets[i + 1];
  if (next && (t.tier ?? 0) >= PROPOSAL.tempering.fromTier) {
    const r = trees.filter(x => x.level < (hatchets[i + 2]?.requiredLevel ?? 100)).at(-1)!;
    check(gatherRates(C, statsOf(tempered(t)), r).xpPerHour < gatherRates(C, statsOf(next), r).xpPerHour, `tempered ${C.items[t.id].name} stays below an untempered ${C.items[next.id].name} on ${r.name}: tempering never replaces the upgrade`);
  }
});
for (let L = 1; L < 99; L++) {
  const h = bestToolAt(C, 'hatchet', L); if (!h) continue;
  const open = trees.filter(r => r.level <= L); const xs = open.map(r => gatherRates(C, statsOf(h), r).xpPerHour);
  if (xs.indexOf(Math.max(...xs)) !== xs.length - 1) { check(false, `level ${L}: with the best hatchet a lower tree out-earns the highest unlocked tree`); break; }
  if (L === 98) check(true, 'with the best hatchet for the level, the highest unlocked tree always gives the most XP (levels 1–98)');
}
for (const r of trees) { const u = hatchets.map(t => gatherRates(C, statsOf(t), r).unitsPerHour); check(u.every((v, i) => !i || v > u[i - 1]), `every hatchet tier gathers ${r.name} faster than the tier below`); }
const casual = prof[PROFILES[0].name];
check(casual >= 240 && casual <= 504, `casual idle 1→99 is ${casual.toFixed(0)} h, inside the 240–504 h band`);
check(PROFILES.slice(3).every((p, i, a) => !i || prof[p.name] < prof[a[i - 1].name]) && prof[PROFILES[3].name] < casual, 'each investment step (tempering → Lodge → active) is faster than the one before');
for (const t of hatchets) {
  const r = Object.values(C.recipes).find(x => x.outputs.some(o => o.item === t.id));
  check(!!r && r.xp > 0 && r.inputs.every(i => C.pack.shops.exchange.stock.includes(i.item) || Object.values(C.recipes).some(x => x.outputs.some(o => o.item === i.item)) || Object.values(C.resources).some(x => x.drops.some(d => d.item === i.item))) && !C.pack.shops.exchange.stock.includes(t.id), `${C.items[t.id].name}: forged from obtainable materials for XP, never sold by the Exchange`);
}
void hA; void hB; void T;
console.log(fails ? `\n${fails} FORESTRY CHECK(S) FAILED` : '\nall forestry checks passed');
if (fails) process.exit(1);
