// Angling design calculator (design phase: nothing here changes the game).
// Reads the game's fish, rods, harpoons, XP curve and modifier data; the catch models are PROPOSALS from the Angling design specification.
// Run: bun tools/balance/angling.ts            full tables
//      bun tools/balance/angling.ts --quiet    checks only
import { FISH, ITEMS, METALS, TIMBERS } from '../../src/data/content';
import { targetRate } from '../../src/data/pace';
import { fx } from '../../src/data/sanctum';
import { ranchProc } from '../../src/data/ranch';
import { XP_TABLE, collectMods, xpFactor, milestoneXpPct } from '../../src/engine/core';
import { toolPerk } from '../../src/engine/aether';
import { ACTIONS } from '../../src/data/content';
import { bench, type BenchOpts, type Profile } from './bench';

const quiet = process.argv.includes('--quiet'), log = (...a: unknown[]) => { if (!quiet) console.log(...a); };
let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) failures++; if (!ok || !quiet) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
const k = (x: number) => (x / 1000).toFixed(1) + 'k', pc = (x: number, d = 1) => (x * 100).toFixed(d) + '%', pad = (s: unknown, n: number) => String(s).padEnd(n);
export const CASTS_H = 6000 / 4;   // one cast every 4 ticks, like a Forestry or Quarrying swing

// ---------------------------------------------------------------- tools (levels from the game; power and finesse are PROPOSED)
export interface Tool { id: string; name: string; slot: 'rod' | 'harpoon'; level: number; power: number; strength: number; finesse: number }
/** Rods (Artificing, from timber) and harpoons (Forging, from metal): power helps land every fish; strength is the heaviest fish the line or shaft holds
 *  without slipping (a heavier fish is landed less often, as a harder rock is mined slower). finesse (bite %) is kept at 0 in the recommended set. */
/** power = POW0 + tool level; strength = STR0 + STR1 × tool level. The offsets keep an older tool useful (no early dead end). */
export const TOOL = { POW0: 20, STR0: 30, STR1: 1.0 };
const mkTool = (id: string, slot: 'rod' | 'harpoon', level: number): Tool => ({ id, name: ITEMS[id].name, slot, level, power: Math.round(TOOL.POW0 + level), strength: Math.round(TOOL.STR0 + TOOL.STR1 * level), finesse: 0 });
export const RODS: Tool[] = TIMBERS.map(t => mkTool(t.id + '_rod', 'rod', t.level));
export const HARPOONS: Tool[] = METALS.map(m => mkTool(m.id + '_harpoon', 'harpoon', m.level));
export const toolAt = (slot: 'rod' | 'harpoon', L: number) => (slot === 'rod' ? RODS : HARPOONS).filter(t => t.level <= L).pop()!;

// ---------------------------------------------------------------- spots (PROPOSED): one per current fish action (action ids are save keys)
export interface Spot { id: string; name: string; fish: string; level: number; slot: 'rod' | 'harpoon'; beta: number; share: number; bycatch: string | null; value: number; byValue: number }
/** beta: bite chance per cast at the spot (before finesse and bait). share: of the gathering curve, before SHARE_SCALE.
 *  bycatch: a lower fish that takes 20% of bites (rolled first, then the spot's own fish). */
const BYCATCH: Record<string, string | null> = { minnow: null, crayfish: null, trout: 'minnow', salmon: 'trout', lobster: 'crayfish', swordfish: 'lobster', monkfish: 'swordfish',
  shark: 'monkfish', manta_ray: 'shark', starlight_leviathan: 'manta_ray', abyssal_kraken: 'starlight_leviathan' };
const SHARE: Record<string, number> = { starlight_leviathan: 1.08, abyssal_kraken: 1.2 };
/** Weight above the best tool's strength (like Abyssal Aetherite's hardness): the Kraken out-pulls every harpoon, so Heavy Line keeps its value. */
const WEIGHT_OVER: Record<string, number> = { abyssal_kraken: 16 };   // the gathering curve is flat from 88: top spots get a premium, as in Quarrying
export const SPOTS: Spot[] = FISH.map(f => ({ id: 'fish_' + f.id, name: f.spot, fish: f.id, level: f.level, slot: f.tool === 'harpoon' ? 'harpoon' : 'rod', beta: 0.5,
  share: SHARE[f.id] ?? 1.0, bycatch: BYCATCH[f.id], value: f.value, byValue: BYCATCH[f.id] ? FISH.find(x => x.id === BYCATCH[f.id])!.value : 0 }));
export const BYCATCH_SHARE = 0.2;

// ---------------------------------------------------------------- the models
export type Approach = 'A' | 'B' | 'C';
export let APPROACH: Approach = 'A';
export const TUNE = { LAND0: 0.6, GAMMA: 2, SLIP: 0.5, SHARE_SCALE: 1.13, SPEED_CONV: 1.0, CAST_CAP: 2.0 };
export interface Mods { speedPct: number; bitePct: number; baitBitePct: number; powerPct: number; strength: number; steadyPct: number; trollPct: number; baitPotencyPct: number; extraPct: number; xpPct: number; xpMult: number; frenzyFreqPct: number; frenzyCasts: number }
export const NONE: Mods = { speedPct: 0, bitePct: 0, baitBitePct: 0, powerPct: 0, strength: 0, steadyPct: 0, trollPct: 0, baitPotencyPct: 0, extraPct: 0, xpPct: 0, xpMult: 1, frenzyFreqPct: 0, frenzyCasts: 0 };
export const FRENZY = { chance: 1 / 30, ticks: 20, casts: 5 };
/** Count only the casts on which a Frenzy can start (none while one is open or its casts are running). false = the first draft's estimate. */
export let RENEWAL = true;
export const setRenewal = (v: boolean) => { RENEWAL = v; };
const fishLevel = (id: string) => FISH.find(f => f.id === id)!.level;
const fishSlot = (id: string): 'rod' | 'harpoon' => (FISH.find(f => f.id === id)!.tool === 'harpoon' ? 'harpoon' : 'rod');
/** A fish's fight: set so that at its own level with its own-tier tool the landing chance is LAND0. */
export const fight = (id: string) => { const L = fishLevel(id), P = L + toolAt(fishSlot(id), L).power; return P * Math.pow((1 - TUNE.LAND0) / TUNE.LAND0, 1 / TUNE.GAMMA); };
export const weight = (id: string) => toolAt(fishSlot(id), fishLevel(id)).strength + (WEIGHT_OVER[id] ?? 0);
/** Slip: a fish heavier than the tool's strength is landed less often (at most SLIP less). */
export const slip = (W: number, S: number) => 1 - TUNE.SLIP * Math.min(1, Math.max(0, W - S) / W);
/** A: cast → bite → land. Landing chance = 1 / (1 + (F/P)^γ) × slip, P = (level + tool power) × (1 + power%). Never reaches 1: smooth diminishing returns. */
export function land(L: number, fishId: string, tool: Tool, o: Mods) {
  const P = (L + tool.power) * (1 + o.powerPct / 100), F = fight(fishId);
  const l = slip(weight(fishId), tool.strength + o.strength) / (1 + Math.pow(F / P, TUNE.GAMMA));
  return l * (1 + (1 - l) * (o.steadyPct ?? 0) / 100);   // Steady Rig: a lost fish gets a second landing roll steady% of the time
}
/** B: RS3-style interpolated success per cast, low at the fish's level, high at 99 (+ tool finesse/power as %). */
export function rs3(L: number, fishId: string, tool: Tool, o: Mods) {
  const Lf = fishLevel(fishId), lo = 0.3, hi = 0.3 + 0.5 * (99 - Lf) / 98 + 0.15;
  const base = lo + (hi - lo) * Math.max(0, L - Lf) / Math.max(1, 99 - Lf);
  return Math.min(0.95, base * (1 + (tool.power - toolAt(fishSlot(fishId), Lf).power) / 200 + o.powerPct / 100));
}
/** Bite: Patient Lure and rigs add bite points; bait adds its own, scaled by a Baitkeeper Rig's potency. */
export const bite = (s: Spot, tool: Tool, o: Mods) => Math.min(0.95, s.beta * (1 + (tool.finesse + o.bitePct + (o.baitBitePct ?? 0) * (1 + (o.baitPotencyPct ?? 0) / 100)) / 100));
const castsH = (o: Mods) => CASTS_H * Math.min(TUNE.CAST_CAP, 1 + TUNE.SPEED_CONV * o.speedPct / 100);
/** Fish landed per hour at a spot (own fish and bycatch), unattended or with every Feeding Frenzy seized. */
export function catches(L: number, s: Spot, tool: Tool, o: Mods, active = false) {
  const own = APPROACH === 'B' ? rs3(L, s.fish, tool, o) : land(L, s.fish, tool, o);
  const by = s.bycatch ? (APPROACH === 'B' ? rs3(L, s.bycatch, tool, o) : land(L, s.bycatch, tool, o)) : 0;
  const share = s.bycatch ? Math.max(0, BYCATCH_SHARE - (o.trollPct ?? 0) / 100) : 0;   // Trolling Rig moves bites from the bycatch to the spot's own fish
  let b = bite(s, tool, o);
  if (APPROACH === 'C') { const sp = Math.min(1.15, 0.5 + 0.012 * (L - s.level) + 0.045 * Math.max(1, Math.ceil(tool.level / 12))); const ticks = FISH.find(f => f.id === s.fish)!.ticks; return { own: 6000 / (ticks / (sp * (1 + o.speedPct / 100))), by: 0, b: 1, own_l: 1 }; }
  let n = castsH(o);
  let perCast = b * ((1 - share) * own), perBy = b * share * by;
  if (active) {   // Feeding Frenzy: rolled on free casts only (one at a time); seized at once, the next `casts` casts all get a bite and cannot start another
    const c = Math.min(1, FRENZY.chance * (1 + o.frenzyFreqPct / 100)), m = FRENZY.casts + o.frenzyCasts;
    const startsPerCast = RENEWAL ? c / (1 + c * m) : c, extra = m * (1 - b);
    perCast += startsPerCast * extra * (1 - share) * own; perBy += startsPerCast * extra * share * by;
  }
  return { own: n * perCast, by: n * perBy, b, own_l: own };
}
const priceCache = new Map<string, number>();
/** XP per fish of the spot's own fish, priced so the spot sits on the gathering curve at its own level (bycatch paid at the bycatch fish's own price). */
export function xpPer(s: Spot): number {
  const key = APPROACH + s.id + TUNE.LAND0 + TUNE.SHARE_SCALE;
  if (priceCache.has(key)) return priceCache.get(key)!;
  const c = catches(s.level, s, toolAt(s.slot, s.level), NONE), byXp = s.bycatch ? xpPer(SPOTS.find(x => x.fish === s.bycatch)!) : 0;
  const v = Math.max(0.1, (targetRate('gathering', s.level) * s.share * TUNE.SHARE_SCALE - c.by * byXp) / c.own);
  priceCache.set(key, v); return v;
}
export function rate(L: number, s: Spot, o: Mods, active = false, tool = toolAt(s.slot, L)) {
  const c = catches(L, s, tool, o, active), byXp = s.bycatch ? xpPer(SPOTS.find(x => x.fish === s.bycatch)!) : 0;
  const xp = (c.own * xpPer(s) + c.by * byXp) * (1 + o.xpPct / 100) * o.xpMult;
  const items = (c.own + c.by) * (1 + o.extraPct / 100);
  const gc = (c.own * s.value + c.by * s.byValue) * (1 + o.extraPct / 100);
  return { ...c, xp, items, gc };
}
export const best = (L: number, o: Mods, active = false) => SPOTS.filter(s => s.level <= L).map(s => ({ s, x: rate(L, s, o, active).xp })).sort((a, b) => b.x - a.x)[0];
export function hours(o: Mods, active = false, a = 1, b = 99) { let h = 0; for (let L = a; L < b; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / best(L, o, active).x; return h; }

/** Profiles from the game's modifier system: every speed source becomes cast speed at SPEED_CONV; XP % without milestones; procs multiply XP. */
export function profile(p: Profile, o: BenchOpts = {}, L = 99): Mods {
  const s = bench('angling', L, p, o), m = collectMods(s), d = ACTIONS.fish_manta_ray;
  const speed = m.gatherSpeedPct + m.anglingSpeedPct + m.skillSpeedPct + fx(s, 'speed', 'angling') + 1.5 * toolPerk(s, d, 'honed');
  const xp = (xpFactor(s, 'angling', m) - milestoneXpPct(s, 'angling') / 100 - 1) * 100;
  return { ...NONE, speedPct: speed, xpPct: xp, xpMult: 1 + (fx(s, 'proc', 'angling') + ranchProc(s, 'angling')) / 100, extraPct: m.doubleGatherPct + m.doubleCatchPct };
}
/** Sums two partial bags (no defaults added). */
export const plus = (a: Partial<Mods>, b: Partial<Mods>): Partial<Mods> => { const o: any = { ...a }; for (const [kk, v] of Object.entries(b)) o[kk] = (o[kk] ?? 0) + (v as number); return o; };
export const add = (a: Mods, b: Partial<Mods>): Mods => { const o: any = { ...a }; for (const [kk, v] of Object.entries(b)) o[kk] = (o[kk] ?? 0) + (v as number); return o; };

// ---------------------------------------------------------------- Tackle Rigging (PROPOSED): one rig on the active rod or harpoon
export type RigId = 'steady' | 'trolling' | 'baitkeeper' | 'glimmer';
export interface RigTier { mods: Partial<Mods>; baitUsePct: number; findMult: number }
/** Tiers I, II, III. baitUsePct: bait used less often (multiplies with Bait Saver). findMult: finds (not Tide Pearls) × this. */
export const RIGS: Record<RigId, { name: string; what: string; tiers: RigTier[] }> = {
  steady: { name: 'Steady Rig', what: 'landing reliability: a lost fish gets a second landing roll', tiers: [10, 20, 30].map(v => ({ mods: { steadyPct: v }, baitUsePct: 0, findMult: 1 })) },
  trolling: { name: 'Trolling Rig', what: 'bite behaviour: more bites, and fewer of them bycatch', tiers: [[3, 2], [6, 4], [10, 6]].map(([tr, b]) => ({ mods: { trollPct: tr, bitePct: b }, baitUsePct: 0, findMult: 1 })) },
  baitkeeper: { name: 'Baitkeeper Rig', what: 'bait efficiency: bait works harder and is used less', tiers: [[20, 10], [35, 20], [50, 30]].map(([p, u]) => ({ mods: { baitPotencyPct: p }, baitUsePct: u, findMult: 1 })) },
  glimmer: { name: 'Glimmer Rig', what: 'rare catches: every rare find more often (not Tide Pearls)', tiers: [1.15, 1.3, 1.5].map(m => ({ mods: {}, baitUsePct: 0, findMult: m })) },
};
/** Rig tier usable on a tool: I from tool level 30, II from 54, III from 72 (the Drakeforged Harpoon and Wyrmwood Rod onward). */
export const RIG_TOOL_LEVEL = [30, 54, 72];
export const rigTierFor = (toolLevel: number, want: number) => { let t = -1; for (let i = 0; i <= want; i++) if (toolLevel >= RIG_TOOL_LEVEL[i]) t = i; return t; };

// ---------------------------------------------------------------- Tidekeeper's Guild (PROPOSED catalog)
export const GUILD: { id: string; name: string; max: number; per: number; key: keyof Mods | 'rare' | 'pearl' | 'oil' | 'baitSave'; what: string }[] = [
  { id: 'quick_cast', name: 'Quick Cast', max: 3, per: 1, key: 'speedPct', what: '% cast speed' },
  { id: 'patient_lure', name: 'Patient Lure', max: 3, per: 1, key: 'bitePct', what: '% bite chance' },
  { id: 'firm_grip', name: 'Firm Grip', max: 3, per: 1, key: 'powerPct', what: '% landing power' },
  { id: 'double_haul', name: 'Double Haul', max: 3, per: 1, key: 'extraPct', what: '% chance of an extra fish' },
  { id: 'tidal_wisdom', name: 'Tidal Wisdom', max: 5, per: 0.3, key: 'xpPct', what: '% Angling XP' },
  { id: 'shoal_sense', name: 'Shoal Sense', max: 3, per: 6, key: 'frenzyFreqPct', what: '% Feeding Frenzy frequency' },
  { id: 'frenzy_mastery', name: 'Frenzy Mastery', max: 3, per: 1, key: 'frenzyCasts', what: ' more casts in a seized Frenzy' },
  { id: 'bait_saver', name: 'Bait Saver', max: 5, per: 4, key: 'baitSave', what: '% chance bait is not used' },
  { id: 'treasure_diver', name: 'Treasure Diver', max: 5, per: 4, key: 'rare', what: '% Sunken Casket chance (relative)' },
  { id: 'pearl_diver', name: 'Pearl Diver', max: 5, per: 4, key: 'pearl', what: '% Pearl Fragment chance (relative)' },
  { id: 'oil_renderer', name: 'Oil Renderer', max: 3, per: 10, key: 'oil', what: '% Deep-Sea Fish Oil chance (relative)' },
  { id: 'heavy_line', name: 'Heavy Line', max: 5, per: 2, key: 'strength', what: ' line strength (heavier fish slip less)' },
];
const COST: Record<number, number> = { 3: 10, 5: 35 };
export const guildMods = (frac = 1): Partial<Mods> => { const o: any = {}; for (const u of GUILD) { if (!(u.key in NONE)) continue; const r = frac >= 1 ? u.max : Math.floor(u.max * frac); o[u.key] = (o[u.key] ?? 0) + r * u.per; } return o; };

if (import.meta.main) {
  const ALL: Approach[] = ['A', 'B', 'C'];
  // ================================================================ 1. approaches
  log('== 1. Three catch models (bare, unattended; XP per fish priced at each spot\'s own level; C = today\'s tick timers) ==');
  log('  A: cast every 4 ticks → bite (spot, bait) → land = slip(W, S) / (1 + (F/P)^2), P = level + tool power, F = the fish\'s fight, W/S = weight/strength');
  log('  B: RS3-style chance per cast, interpolated from the fish\'s level to 99, tool as a % bonus');
  log('  C: today: a tick timer per fish, speed from level over the fish and tool tier, capped at 1.15');
  log(pad('', 26) + ALL.map(a => pad(a, 30)).join(''));
  const rows: string[][] = [];
  for (const s of SPOTS) {
    const cells = ALL.map(a => { APPROACH = a; priceCache.clear(); const own = rate(s.level, s, NONE), top = rate(99, s, NONE); return `${k(own.xp)} → ${k(top.xp)} @99`; });
    rows.push([s.name + ' (' + s.level + ')', ...cells]);
  }
  for (const r of rows) log(pad(r[0], 26) + r.slice(1).map(c => pad(c, 30)).join(''));
  const verdict: Record<string, { inv: string[]; h: number; h40: number; topGain: number; lowAt99: number }> = {};
  for (const a of ALL) { APPROACH = a; priceCache.clear();
    const inv: string[] = []; for (let L = 1; L <= 99; L++) { const b = best(L, NONE).s, newest = SPOTS.filter(s => s.level <= L).sort((x, y) => y.level - x.level); if (b.level < newest[0].level && !(newest[0].level === newest[1]?.level && b.level === newest[1].level)) inv.push(`${L}:${b.name}`); }
    const top = SPOTS[SPOTS.length - 1], s95 = toolAt(top.slot, 88);
    const topGain = rate(99, top, NONE).xp / rate(99, top, NONE, false, s95).xp - 1;
    verdict[a] = { inv, h: hours(NONE), h40: hours(NONE, false, 1, 40), topGain, lowAt99: rate(99, SPOTS[2], NONE).xp / rate(99, top, NONE).xp };
  }
  log('\n' + pad('approach', 10) + pad('1→99', 9) + pad('1→40', 8) + pad('best tool vs one tier older (top spot, 99)', 44) + pad('Trout ÷ top spot at 99', 24) + 'levels where an older spot is best');
  for (const a of ALL) { const v = verdict[a]; log(pad(a, 10) + pad(v.h.toFixed(0) + 'h', 9) + pad(v.h40.toFixed(1) + 'h', 8) + pad('+' + pc(v.topGain), 44) + pad(pc(v.lowAt99), 24) + (v.inv.length ? v.inv.length + ' (' + v.inv.slice(0, 4).join(', ') + (v.inv.length > 4 ? ' …' : '') + ')' : 'none')); }
  APPROACH = 'A'; priceCache.clear();
  check(verdict.A.inv.length === 0, 'A: the newest spot is always the best XP (no inversion at the top)');
  check(verdict.C.inv.length > 0, 'C (today): the inversion the audit found is reproduced');

  // ================================================================ 2. the recommended model, spot by spot
  log('\n== 2. Approach A by spot (bare, own-tier tool) ==');
  log(pad('spot', 22) + pad('lvl', 5) + pad('tool', 26) + pad('bite', 7) + pad('land', 7) + pad('fight', 7) + pad('XP/fish', 9) + pad('fish/h', 8) + pad('XP/h own', 10) + pad('XP/h @99', 10) + 'GC/h @99');
  for (const s of SPOTS) { const t = toolAt(s.slot, s.level), r = rate(s.level, s, NONE), r99 = rate(99, s, NONE);
    log(pad(s.name, 22) + pad(s.level, 5) + pad(t.name + ' (' + t.power + (t.finesse ? ', +' + t.finesse + '%' : '') + ')', 26) + pad(pc(r.b, 0), 7) + pad(pc(r.own_l, 0), 7) + pad(fight(s.fish).toFixed(0), 7) + pad(xpPer(s).toFixed(1), 9) + pad((r.own + r.by).toFixed(0), 8) + pad(k(r.xp), 10) + pad(k(r99.xp), 10) + k(r99.gc)); }

  // ================================================================ 3. equipment
  log('\n== 3. Equipment: landing chance by tool on the same fish (level 99, bare) ==');
  for (const id of ['salmon', 'shark', 'abyssal_kraken']) { const s = SPOTS.find(x => x.fish === id)!, tools = (s.slot === 'rod' ? RODS : HARPOONS).filter(t => t.level >= s.level - 30);
    log(`  ${pad(s.name + ' (' + id + ')', 34)} ` + tools.map(t => `${t.name.split(' ')[0]} ${pc(land(99, id, t, NONE), 0)}`).join(' · ')); }

  // ================================================================ 4. active play
  log('\n== 4. Active ÷ unattended (every Feeding Frenzy seized: for 5 casts every cast gets a bite) ==');
  for (const L of [10, 40, 70, 99]) { const b = best(L, NONE).s; log(`  ${pad(L, 4)} ${pad(b.name, 22)} ×${(rate(L, b, NONE, true).xp / rate(L, b, NONE).xp).toFixed(3)}`); }

  // ================================================================ 5. playstyles
  log('\n== 5. Playstyles, 1→99 ==');
  const fullG = guildMods(), T = {};
  const P = { bare: NONE, geared: profile('geared'), full: profile('full'), opt: add(profile('full', { sanctum: 5, draught: 'artisans_haste' }), fullG) };
  // Profiles change with level (familiar, gizmo and relic gates, the cape at 99): hours are summed with each level's own profile.
  const memo = new Map<string, Mods>(), at = (p: Profile, o: BenchOpts, extra: Partial<Mods>, cape: boolean) => (L: number) => {
    const key = p + JSON.stringify(o) + L; if (!memo.has(key)) memo.set(key, profile(p, o, L)); let m = add(memo.get(key)!, extra); if (cape && L >= 99) m = add(m, { frenzyFreqPct: 50, extraPct: 5 }); return m; };
  const hoursBy = (f: (L: number) => Mods, active = false) => { let h = 0; for (let L = 1; L < 99; L++) h += (XP_TABLE[L + 1] - XP_TABLE[L]) / best(L, f(L), active).x; return h; };
  const capeActive = { frenzyFreqPct: 50 };
  const lure = { baitBitePct: 10 };   // Pearl Lure kept up (today +10% speed; proposed +10% bite)
  const S5 = { sanctum: 5, draught: 'artisans_haste' };
  const rows5: [string, (L: number) => Mods, boolean][] = [['casual idle', () => NONE, false], ['geared idle', at('geared', {}, {}, true), false], ['fully buffed idle', at('full', {}, {}, true), false],
    ['fully buffed + full Guild', at('full', {}, fullG, true), false], ['strongest idle (tier-5 Sanctum, Haste, full Guild)', at('full', S5, fullG, true), false],
    ['strongest idle + Pearl Lures', at('full', S5, plus(fullG, lure), true), false], ['strongest active (+ every Frenzy, lures)', at('full', S5, plus(fullG, lure), true), true],
    ['strongest active + Brass Astrolabe', at('full', S5, plus(plus(fullG, lure), { frenzyFreqPct: 100 }), true), true]];
  let prev = Infinity, mono = true;
  for (const [n, f, a] of rows5) { const h = hoursBy(f, a); if (h > prev + 1e-9) mono = false; prev = h; log(`  ${pad(n, 52)} ${pad(h.toFixed(0) + 'h', 7)} speed at 99 ${f(99).speedPct.toFixed(0)}%  XP/h at 99 ${k(best(99, f(99), a).x)}`); }
  check(mono, 'every playstyle step is faster than the one before');
  const hc = hours(NONE); check(hc >= 240 && hc <= 504 - 10, `casual idle 1→99 is ${hc.toFixed(0)}h, inside 240–504h with 10h of margin`);
  log(`  segments, casual: ` + [[1, 10], [10, 25], [25, 40], [40, 60], [60, 80], [80, 99], [1, 40]].map(([a, b]) => `${a}–${b} ${hours(NONE, false, a, b).toFixed(1)}h`).join(' · '));
  log(`  guild alone: casual +${pc(best(99, add(NONE, fullG)).x / best(99, NONE).x - 1)} XP/h at 99; ${GUILD.reduce((t, u) => t + COST[u.max], 0)} tokens, ${GUILD.reduce((t, u) => t + u.max, 0)} ranks`);
  log('\n== 6. Each XP-moving Guild upgrade\'s own value with everything else in place (strongest idle, level 99, top spot) ==');
  { const top = SPOTS[SPOTS.length - 1], full = add(P.opt, lure); let low = Infinity;
    for (const u of GUILD) { if (!(u.key in NONE)) { log(`  ${pad(u.name, 16)} ${u.what.replace(/^%? ?/, '')} — not an XP rate (rare finds, bait or secondaries): valued in GC`); continue; }
      const act = u.key === 'frenzyFreqPct' || u.key === 'frenzyCasts', o = { ...full, ...(act ? capeActive : {}) } as Mods, without = { ...o, [u.key]: (o as any)[u.key] - u.max * u.per } as Mods;
      const m = u.key === 'extraPct' ? (x: Mods) => rate(99, top, x, act).items : (x: Mods) => rate(99, top, x, act).xp, g = m(o) / m(without) - 1; low = Math.min(low, g);
      log(`  ${pad(u.name, 16)} +${pc(g, 2)} ${u.key === 'extraPct' ? 'fish/h' : act ? 'XP/h (active)' : 'XP/h'}`); }
    check(low >= 0.005, `every XP-moving upgrade is worth at least 0.5% with everything else in place (lowest +${pc(low, 2)})`); }
  // ================================================================ 7. Tackle Rigging
  log('\n== 7. Tackle Rigging: XP/h by rig (tier III) at each spot\'s own level and at 99, strongest idle + Pearl Lures, everything else in place ==');
  const strong = (L: number) => add(at('full', S5, plus(fullG, lure), true)(L), {});
  const rigMods = (id: RigId, tier: number): Partial<Mods> => (tier < 0 ? {} : RIGS[id].tiers[tier].mods);
  log(pad('spot', 22) + pad('lvl', 5) + (['steady', 'trolling', 'baitkeeper', 'glimmer'] as RigId[]).map(r => pad(RIGS[r].name, 16)).join('') + 'best XP rig');
  const wins: Record<string, number> = {};
  for (const s of SPOTS.filter(x => x.level >= 30)) for (const L of [s.level, 99]) {
    const base = rate(L, s, strong(L)).xp, row = (['steady', 'trolling', 'baitkeeper', 'glimmer'] as RigId[]).map(r => rate(L, s, add(strong(L), rigMods(r, 2))).xp / base - 1);
    const bestI = row.indexOf(Math.max(...row)); wins[(['steady', 'trolling', 'baitkeeper', 'glimmer'])[bestI]] = (wins[(['steady', 'trolling', 'baitkeeper', 'glimmer'])[bestI]] ?? 0) + 1;
    log(pad(s.name, 22) + pad(L, 5) + row.map(g => pad('+' + pc(g, 1), 16)).join('') + RIGS[(['steady', 'trolling', 'baitkeeper', 'glimmer'] as RigId[])[bestI]].name);
  }
  check(Object.keys(wins).length >= 2, `no single best XP rig: ${Object.entries(wins).map(([r, n]) => `${RIGS[r as RigId].name} best in ${n}`).join(', ')}`);
  // hours with the best rig available at each level (tier gated by the tool)
  const rigHours = (f: (L: number) => Mods, active: boolean, pick: (L: number, s: Spot, m: Mods) => Partial<Mods>) => { let h = 0;
    for (let L = 1; L < 99; L++) { const m = f(L), b = SPOTS.filter(s => s.level <= L).map(s => rate(L, s, add(m, pick(L, s, m)), active).xp); h += (XP_TABLE[L + 1] - XP_TABLE[L]) / Math.max(...b); } return h; };
  const bestRig = (L: number, s: Spot, m: Mods, active = false): Partial<Mods> => { const tier = rigTierFor(toolAt(s.slot, L).level, 2); if (tier < 0) return {};
    return (['steady', 'trolling', 'baitkeeper'] as RigId[]).map(r => rigMods(r, tier)).sort((a, b) => rate(L, s, add(m, b), active).xp - rate(L, s, add(m, a), active).xp)[0]; };
  const rows7: [string, (L: number) => Mods, boolean][] = [['casual idle (no rig)', () => NONE, false], ['casual idle + best rig', () => NONE, false], ['strongest idle + lures, no rig', at('full', S5, plus(fullG, lure), true), false],
    ['strongest idle + lures + best rig', at('full', S5, plus(fullG, lure), true), false], ['strongest active + lures + best rig', at('full', S5, plus(fullG, lure), true), true],
    ['strongest active + lures + best rig + Brass Astrolabe', at('full', S5, plus(plus(fullG, lure), { frenzyFreqPct: 100 }), true), true]];
  log('\n  1→99 with the best XP rig each level (rig tier limited by the tool):');
  for (const [n, f, a] of rows7) { const h = n.includes('no rig') ? hoursBy(f, a) : rigHours(f, a, (L, s, m) => bestRig(L, s, m, a)); log(`  ${pad(n, 58)} ${h.toFixed(1)}h`); }
  console.log(failures ? `\n${failures} ANGLING DESIGN CHECK(S) FAILED` : 'all angling design checks passed');
  if (failures) process.exit(1);
}
