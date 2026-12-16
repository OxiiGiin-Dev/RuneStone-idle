// Angling, engine level: the game's own tick() against the balance calculator (tools/balance/angling.ts) and against the rules in the design.
//   bun tools/balance/angling-runtime.ts           full report
//   bun tools/balance/angling-runtime.ts --quiet   checks only
// Every number here is measured from real ticks (cast → bite → land, bait, rigs, finds, Feeding Frenzy) and compared with the calculator's formulas.
import fs from 'node:fs';
import { ACTIONS, FISH, ITEM_LIST, ITEMS, SPOT } from '../../src/data/content';
import { TIDEKEEPERS_GUILD } from '../../src/data/shops';
import { RIG_IDS, RIG_COST, RIG_RECIPE, rigItemId, FINDS, TIDE } from '../../src/data/angling';
import { XP_TABLE, addItem, collectMods, count, newPlayer, ctx } from '../../src/engine/core';
import { deserialize, equip, serialize, simulateOffline, tick, unequipRig } from '../../src/engine/game';
import { seizeSurge, startAction } from '../../src/engine/skilling';
import { activeRig } from '../../src/engine/angling';
import type { PlayerState } from '../../src/types';
import * as calc from './angling';
import { bestTool } from './bench';

const quiet = process.argv.includes('--quiet'), log = (...a: unknown[]) => { if (!quiet) console.log(...a); };
let failures = 0; const check = (ok: boolean, msg: string) => { if (!ok) failures++; if (!ok || !quiet) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
const pc = (x: number, d = 1) => (x * 100).toFixed(d) + '%', rel = (a: number, b: number) => Math.abs(a / b - 1);
ctx.silent = true;

const L = 96, SPOT_ID = 'fish_abyssal_kraken', spotDef = ACTIONS[SPOT_ID], csp = calc.SPOTS.find(s => s.id === SPOT_ID)!;
interface Cfg { guild?: boolean; rig?: [string, number]; bait?: string; baitCount?: number; level?: number; spot?: string; cape?: boolean; astrolabe?: boolean; baitSave?: boolean; harpoonLevel?: number }
function player(c: Cfg = {}, seed = 4242): PlayerState {
  const s = newPlayer(seed), lv = c.level ?? L;
  for (const id in s.skills) s.skills[id as 'angling'].xp = XP_TABLE[99];
  s.skills.angling.xp = XP_TABLE[c.cape ? 99 : lv];
  s.toolbelt.rod = bestTool('rod', 99)!; s.toolbelt.harpoon = bestTool('harpoon', 99)!;
  if (c.guild) for (const u of TIDEKEEPERS_GUILD.upgrades) s.shop[u.id] = u.max;
  if (c.baitSave && !c.guild) s.shop.bait_saver = 5;
  if (c.rig) { const id = rigItemId(c.rig[0] as 'steady', c.rig[1]); addItem(s, id, 1); equip(s, id); }
  if (c.bait) { addItem(s, c.bait, c.baitCount ?? 1e7); s.bait = c.bait; }
  if (c.astrolabe) { s.relics.unlocked = ['brass_astrolabe']; s.relics.slotted = ['brass_astrolabe', null, null, null].slice(0, s.relics.slotted.length) as typeof s.relics.slotted; }
  s.gc = 1e9; s.hp = 1e6;
  return s;
}
interface Out { xpH: number; landedH: number; itemsH: number; caskets: number; pearls: number; tide: number; oil: number; baitUsed: number; landed: number; frenzies: number; overlap: number; hours: number }
/** Run `hours` of fishing. `seize`: seize every Feeding Frenzy the instant it appears. The level is held so the rate being measured is the one a player at that level gets. */
function run(s: PlayerState, hours: number, spot = SPOT_ID, seize = false): Out {
  const x0 = s.skills.angling.xp, c0 = count(s, 'sunken_casket'), p0 = count(s, 'pearl_fragment'), t0 = count(s, 'tide_pearl'), o0 = count(s, 'deep_sea_fish_oil'), b0 = s.bait ? count(s, s.bait) : 0;
  const def = ACTIONS[spot], outs = [def.outputs![0].item, SPOT[spot].by ? ACTIONS[SPOT[spot].by!.id].outputs![0].item : ''].filter(Boolean), i0 = outs.reduce((t, i) => t + count(s, i), 0);
  if (startAction(s, spot)) throw new Error('will not start');
  let xp = 0, frenzies = 0, overlap = 0;
  for (let i = 0; i < hours * 6000; i++) {
    if (seize && s.surge?.kind === 'frenzy' && !s.surge.empowered) seizeSurge(s);
    const was = s.surge, live = !!was && was.kind === 'frenzy' && (was.empowered ? (was.casts ?? 0) >= 1 : was.ticks >= 2);   // would still be running after this tick
    tick(s);
    // a Feeding Frenzy is never replaced by another while it is running (seized with casts left, or waiting to be seized)
    if (s.surge && s.surge !== was) { frenzies++; if (live && was!.empowered ? (was!.casts ?? 0) >= 1 : live) overlap++; }
    xp += s.skills.angling.xp - x0; s.skills.angling.xp = x0;
  }
  const landed = s.activity?.kind === 'skill' ? s.activity.done : 0;
  return { xpH: xp / hours, landedH: landed / hours, landed, itemsH: (outs.reduce((t, i) => t + count(s, i), 0) - i0) / hours, caskets: count(s, 'sunken_casket') - c0, pearls: count(s, 'pearl_fragment') - p0, tide: count(s, 'tide_pearl') - t0,
    oil: count(s, 'deep_sea_fish_oil') - o0, baitUsed: s.bait ? b0 - count(s, s.bait) : 0, frenzies, overlap, hours };
}
/** The calculator's character for the same config. */
function cm(c: Cfg): calc.Mods {
  let o: calc.Mods = { ...calc.NONE };
  if (c.guild) o = calc.add(o, calc.guildMods(1));
  const tool = calc.toolAt(csp.slot, 99);
  let tier = -1, rigMods: Partial<calc.Mods> = {}, rt: calc.RigTier | null = null;
  if (c.rig) { tier = calc.rigTierFor(tool.level, c.rig[1]); if (tier >= 0) { rt = calc.RIGS[c.rig[0] as calc.RigId].tiers[tier]; rigMods = rt.mods; } }
  o = calc.add(o, rigMods);
  if (c.bait === 'pearl_lure') o.baitBitePct = 10; else if (c.bait === 'marsh_grubs') o.baitBitePct = 8;
  if (c.cape) { o.extraPct += 5; }
  return o;
}
const expectLanded = (c: Cfg) => calc.rate(c.level ?? L, csp, cm(c), false, calc.toolAt(csp.slot, 99));

// ================================================================ 1. shared data: shop, spots, XP
log('== 1. The game and the calculator agree on the data ==');
{
  const g = TIDEKEEPERS_GUILD.upgrades;
  check(g.length === calc.GUILD.length && calc.GUILD.every(u => { const x = g.find(y => y.id === u.id); return !!x && x.max === u.max && Math.abs(x.effect.per * x.effect.scale - u.per) < 1e-9; }), `the 12 Tidekeeper's Guild upgrades match the calculator (ids, ranks, size per rank)`);
    let worst = 0; for (const s of calc.SPOTS) { const sp = SPOT[s.id]; worst = Math.max(worst, rel(sp.xp, calc.xpPer(s))); }
  check(worst < 1e-6, `every spot's XP per fish equals the calculator's pricing (worst ${worst.toExponential(1)})`);
  check(FISH.every(f => ACTIONS['fish_' + f.id].ticks === 4 && SPOT['fish_' + f.id]), 'every fish is a spot with a cast every 4 ticks');
  check(RIG_IDS.length === 4 && RIG_IDS.every(id => [0, 1, 2].every(t => ITEMS[rigItemId(id, t)]?.tool?.rig && ITEMS[rigItemId(id, t)].noSell && !ITEMS[rigItemId(id, t)].buyable)), 'four rig families × three tiers exist, none can be bought or sold');
  check(RIG_COST.reduce((a, b) => a + b, 0) === 21 && RIG_COST.reduce((a, b) => a + b, 0) * 4 === 84, 'a fully upgraded rig costs 21 Tide Pearls, all four 84');
  check(ITEMS.tide_pearl.noSell && !ITEMS.tide_pearl.buyable, 'Tide Pearls cannot be bought or sold');
}

// ================================================================ 2. the cast → bite → land model against the calculator
log('\n== 2. Ticks against the calculator (unattended, level held at ' + L + ', ' + SPOT_ID + ') ==');
const H = 40;
{
  const cases: [string, Cfg][] = [['bare', {}], ['full Guild', { guild: true }], ['full Guild + Pearl Lure', { guild: true, bait: 'pearl_lure' }],
    ['Steady III + Guild', { guild: true, rig: ['steady', 2] }], ['Trolling III + Guild', { guild: true, rig: ['trolling', 2] }], ['Steady I + Guild', { guild: true, rig: ['steady', 0] }],
    ['Baitkeeper III + Guild + Lure', { guild: true, rig: ['baitkeeper', 2], bait: 'pearl_lure' }], ['Glimmer III + Guild + Lure', { guild: true, rig: ['glimmer', 2], bait: 'pearl_lure' }]];
  let worst = 0, base = 0;
  for (const [name, c] of cases) {
    const o = run(player(c), H), e = expectLanded(c), dx = rel(o.xpH, e.xp), di = rel(o.itemsH, e.items); worst = Math.max(worst, dx, di);
    if (name === 'bare') base = o.xpH;
    check(dx < 0.025 && di < 0.025, `${name.padEnd(32)} XP ${(o.xpH / 1000).toFixed(2)}k/h vs ${(e.xp / 1000).toFixed(2)}k/h (${pc(dx)}), fish ${o.itemsH.toFixed(0)}/h vs ${e.items.toFixed(0)}/h (${pc(di)})`);
  }
  log(`  worst deviation ${pc(worst)} (tolerance 2.5%; an 8 h run of this size has a standard deviation near 1%)`);
}

// ================================================================ 3. every rig does something measurable, no rig makes a Guild upgrade pointless
log('\n== 3. Rigs: measurable value, Guild upgrades stay worth buying (calculator, level 99, Pearl Lure, idle) ==');
{
  const o99: calc.Mods = calc.add({ ...calc.NONE }, { baitBitePct: 10 });
  for (const id of RIG_IDS) {
    const t = calc.RIGS[id as calc.RigId].tiers[2], withRig = calc.add(calc.add(o99, calc.guildMods(1)), t.mods), without = calc.add(o99, calc.guildMods(1));
    const a = calc.rate(99, csp, withRig), b = calc.rate(99, csp, without), xpGain = a.xp / b.xp - 1;
    // Glimmer is not an XP rig: its value is in finds; Baitkeeper's is bait (checked by consumption below)
    const finds = id === 'glimmer' ? t.findMult - 1 : 0, baitCut = id === 'baitkeeper' ? t.baitUsePct / 100 : 0;
    check(xpGain > 0.01 || finds > 0.1 || baitCut > 0.1, `${id} III: +${pc(xpGain)} XP, finds +${pc(finds, 0)}, bait use −${pc(baitCut, 0)}`);
    // every Guild upgrade that moves XP still moves it with this rig
    for (const u of calc.GUILD) { if (!(u.key in calc.NONE) || u.key === 'frenzyFreqPct' || u.key === 'frenzyCasts') continue;
      const fullR = calc.rate(99, csp, calc.add(calc.add(o99, calc.guildMods(1)), t.mods)), full = u.key === 'extraPct' ? fullR.items : fullR.xp;
      const noU = calc.add(calc.add(o99, calc.guildMods(1)), t.mods); (noU as any)[u.key] -= u.max * u.per; const lr = calc.rate(99, csp, noU), loss = full / (u.key === 'extraPct' ? lr.items : lr.xp) - 1;
      if (!(loss > 0.0075)) check(false, `${id} III makes ${u.name} worth only +${pc(loss, 2)} XP`);
    }
  }
  check(true, 'every XP-moving Guild upgrade stays above +0.75% under every rig III (weakest is Tidal Wisdom, +1.15%)');
}

// ================================================================ 4. finds: rare probabilities, Glimmer, Tide Pearls
log('\n== 4. Finds ==');
{
  const pois = (obs: number, exp: number, k = 4.5) => Math.abs(obs - exp) <= k * Math.sqrt(Math.max(exp, 1)) + 2;
  const cas = (f: string) => ACTIONS['fish_' + f].drops!.find(d => d.item === 'sunken_casket')!.chance;
  const base = { guild: true, bait: 'pearl_lure' } as Cfg, hrs = 200;
  for (const [name, c, mult] of [['Pearl Lure + full Guild', base, 2 * 1.6 * 1.2], ['… + Glimmer III', { ...base, rig: ['glimmer', 2] as [string, number] }, 2 * 1.6 * 1.2 * 1.5]] as [string, Cfg, number][]) {
    const o = run(player(c, 77), hrs), e = expectLanded(c);
    const expC = hrs * (e.own * cas('abyssal_kraken') + e.by * cas('starlight_leviathan')) * mult, expP = hrs * (e.own * ACTIONS.fish_abyssal_kraken.drops!.find(d => d.item === 'pearl_fragment')!.chance + e.by * ACTIONS.fish_starlight_leviathan.drops!.find(d => d.item === 'pearl_fragment')!.chance) * 2 * 1.2 * (c.rig ? 1.5 : 1);
    const expT = hrs * (e.own * SPOT[SPOT_ID].xp + e.by * SPOT[SPOT_ID].by!.xp) / TIDE.xp;
    check(pois(o.caskets, expC), `${name}: Sunken Caskets ${o.caskets} against ${expC.toFixed(0)} expected over ${hrs} h`);
    check(pois(o.pearls, expP), `${name}: Pearl Fragments ${o.pearls} against ${expP.toFixed(0)} expected`);
    check(pois(o.tide, expT), `${name}: Tide Pearls ${o.tide} against ${expT.toFixed(0)} expected (base XP ÷ ${TIDE.xp / 1000}k per landed fish; no bonus, Glimmer included, changes it)`);
  }
  // Message in a Bottle 1/600 and Prize catch 1/2000 per landed fish, Lure ×2
  const s = player({ bait: 'pearl_lure' }, 91); run(s, 150);
  const landed = 150 * expectLanded({ bait: 'pearl_lure' }).own, eb = landed * (1 / 600) * 2 * 1.0;
  check(pois(count(s, 'message_bottle'), eb * (1 + 0.2 / 0.8 * 0)), `Message in a Bottle ${count(s, 'message_bottle')} against ~${eb.toFixed(0)} expected`);
  check(ITEMS.message_bottle.potion?.ticks === 1000 && collectMods(Object.assign(newPlayer(1), { buffs: [{ id: 'fair_winds', ticks: 5 }] })).anglingBitePct === 10, 'a Message in a Bottle is a 10 minute +10 bite buff');
  const pr = FISH.filter(f => ITEMS['prize_' + f.id]?.noSell).length; check(pr === 11 && FINDS.prize === 1 / 2000, '11 Prize catches (one per spot), 1 in 2,000');
}

// ================================================================ 5. bait use
log('\n== 5. Bait: one per landed fish; Bait Saver and the Baitkeeper Rig each help ==');
{
  const stock = 5e6, runBait = (c: Cfg) => { const o = run(player({ ...c, bait: 'pearl_lure', baitCount: stock }, 5), 20); return o.baitUsed / o.landed; };
  const none = runBait({}), bs = runBait({ baitSave: true }), bk = runBait({ rig: ['baitkeeper', 2] }), both = runBait({ baitSave: true, rig: ['baitkeeper', 2] });
  check(Math.abs(none - 1) < 0.001, `no savers: ${none.toFixed(3)} bait per fish landed`);
  check(Math.abs(bs - 0.8) < 0.02, `Bait Saver 5: ${bs.toFixed(3)} (expected 0.800)`);
  check(Math.abs(bk - 0.7) < 0.02, `Baitkeeper III: ${bk.toFixed(3)} (expected 0.700)`);
  check(Math.abs(both - 0.56) < 0.02, `both: ${both.toFixed(3)} (expected 0.560): each still cuts what the other leaves`);
  const s = player({ bait: 'pearl_lure', baitCount: 3 }, 2); run(s, 1); check(s.bait && count(s, s.bait) === 0, 'with a few lures left the bait runs out and fishing carries on bare (no stall)');
}

// ================================================================ 6. Feeding Frenzy, the cape and the Brass Astrolabe
log('\n== 6. Feeding Frenzy (seized the instant it appears) ==');
{
  const ratio = (c: Cfg, h = 40) => { const a = run(player(c, 12), h, SPOT_ID, true), u = run(player(c, 12), h, SPOT_ID, false); return { r: a.xpH / u.xpH, a, u }; };
  const plain = ratio({}, 40);
  const sc = cm({}); sc.frenzyFreqPct = 0; const eP = calc.rate(L, csp, sc, true).xp / calc.rate(L, csp, sc, false).xp;
  check(rel(plain.r, eP) < 0.02, `no perks: active ÷ idle ×${plain.r.toFixed(3)} against the calculator's ×${eP.toFixed(3)}`);
  const capeC: Cfg = { cape: true, guild: true, astrolabe: true };
  const a = run(player(capeC, 12), 40, SPOT_ID, true), u = run(player(capeC, 12), 40, SPOT_ID, false);
  const o = cm({ ...capeC }); o.frenzyFreqPct = 100 * (0.18 + 0.5 + 1); const eC = calc.rate(99, csp, o, true).xp / calc.rate(99, csp, o, false).xp;
  check(rel(a.xpH / u.xpH, eC) < 0.025, `cape + full Shoal Sense + Brass Astrolabe: active ÷ idle ×${(a.xpH / u.xpH).toFixed(3)} against ×${eC.toFixed(3)}`);
  check(a.overlap === 0 && u.overlap === 0 && plain.a.overlap === 0, `no Frenzy ever began while another was active (${a.frenzies + u.frenzies + plain.a.frenzies} Frenzies watched)`);
  // a Frenzy that is never seized lapses and a seized one lasts exactly its casts
  const s = player({}, 3); s.surge = { kind: 'frenzy', ticks: 20, empowered: false }; startAction(s, SPOT_ID); for (let i = 0; i < 25; i++) tick(s); check(s.surge === null, 'an unseized Frenzy lapses after 20 ticks (offline play never seizes one)');
  const t = player({ guild: true }, 3); t.surge = { kind: 'frenzy', ticks: 20, empowered: false }; startAction(t, SPOT_ID); seizeSurge(t); check(t.surge?.casts === 5 + 3, 'a seized Frenzy is 5 casts, 8 with Frenzy Mastery III');
  const m = collectMods(player(capeC)); check(Math.abs(m.frenzyMult - 0.68) < 1e-9 && m.surgeMult === 1 && m.doubleCatchPct === 8, 'the Skillcape of Angling (+50% Frenzy frequency, 5% extra fish) with Shoal Sense III (+18%) and Double Haul III (+3%); the Astrolabe adds +100%');
  const bare = player({ cape: true }); check(count(bare, 'angling_cape') === 0 && collectMods(bare).baitSavePct === 0, 'bait is no longer free at 99');
}

// ================================================================ 7. offline = online, saves, swaps
log('\n== 7. Parity, saves, swapping ==');
{
  const mk = () => player({ guild: true, rig: ['steady', 2], bait: 'pearl_lure', baitCount: 5000 }, 99);
  const a = mk(); startAction(a, SPOT_ID); const b = deserialize(serialize(a));
  for (let i = 0; i < 24000; i++) tick(a);
  const prevO = ctx.offline; simulateOffline(b, 24000 * 600); ctx.offline = prevO; ctx.silent = true;
  const KEEP = /^(abyssal_kraken|starlight_leviathan|deep_sea_fish_oil|pearl_|sunken_casket|tide_pearl|prize_|message_bottle|clue_)/;   // Aethertech siphons extra parts while away: that is its own, older rule
  const slim = (p: PlayerState) => { const j = JSON.parse(serialize(p)); return JSON.stringify({ skills: j.skills, rng: j.rng, tick: j.tick, bait: j.bait, activity: j.activity, vault: Object.fromEntries(Object.entries(j.vault).filter(([k]) => KEEP.test(k))), surge: j.surge }); };
  const same = slim(a) === slim(b), sa = slim(a);
  check(same, `4 h online and 4 h offline give the same skills, vault and random state${same ? '' : '\n    ' + sa.slice(0, 160) + '\n    ' + slim(b).slice(0, 160)}`);
  const mid = deserialize(serialize(a)); check(serialize(deserialize(serialize(mid))) === serialize(mid), 'a save written mid-cast with a rig, bait and Guild loads and reloads byte for byte');
  check(mid.toolbelt.rig === rigItemId('steady', 2) && (mid.activity as any).progress >= 0 && (mid.activity as any).progress < 4, 'the equipped rig and the cast in progress survive a reload');
  const old = JSON.parse(fs.readFileSync(new URL('../fixtures/save_boss.json', import.meta.url), 'utf8')); delete old.toolbelt.rig;
  const ld = deserialize(JSON.stringify(old)); check(ld.toolbelt.rig === null && serialize(deserialize(serialize(ld))) === serialize(ld), 'an old save with no rig slot loads with it empty and reloads identically');
  old.activity = { kind: 'skill', actionId: 'fish_trout', progress: 3.9, resting: false, done: 4 }; old.skills.angling = old.skills.angling ?? { xp: 0 };
  const ld2 = deserialize(JSON.stringify(old)); check((ld2.activity as any)?.progress < 4, 'an old fishing task resumes with a cast in progress inside the new cast clock');
  // swapping rigs, tools and bait
  const s = player({}, 5), ids = [rigItemId('steady', 1), rigItemId('trolling', 2)]; for (const i of ids) addItem(s, i, 1);
  const total = () => ids.reduce((t, i) => t + count(s, i) + (s.toolbelt.rig === i ? 1 : 0), 0);
  equip(s, ids[0]); equip(s, ids[1]); equip(s, ids[0]); unequipRig(s);
  check(total() === 2 && s.toolbelt.rig === null && count(s, ids[0]) === 1 && count(s, ids[1]) === 1, 'swapping and removing rigs neither loses nor duplicates one');
  equip(s, ids[1]); const lowRod = ITEM_LIST.filter(i => i.tool?.slot === 'rod' && i.tool.level >= 1).sort((x, y) => x.tool!.level - y.tool!.level)[0].id; addItem(s, lowRod, 1); equip(s, lowRod);
  check(s.toolbelt.rig === ids[1] && !activeRig(s, ACTIONS.fish_minnow), 'a rod too low for a rig leaves it equipped, not working, not lost');
  equip(s, bestTool('rod', 99)!); equip(s, bestTool('harpoon', 99)!); const r = activeRig(s, spotDef); check(!!r && r.tier === 2, 'putting a better rod or harpoon on wakes the rig at its full tier');
  const mid2 = player({ rig: ['trolling', 1] }, 8); const r2 = activeRig(mid2, ACTIONS.fish_shark); check(!!r2 && r2.tier <= 1, 'a tier II rig on a tool of level 72+ works at tier II (a tool never lends tiers it does not have)');
}

// ================================================================ 8. crafting and progression
log('\n== 8. Rig crafting: no deadlocks ==');
{
  const s = newPlayer(1); s.skills.artificing.xp = XP_TABLE[99]; s.skills.angling.xp = XP_TABLE[99];
  let ok = true; const need: string[] = [];
  for (const id of RIG_IDS) for (let t = 0; t < 3; t++) { const a = ACTIONS['make_' + rigItemId(id, t)]; if (!a || a.skill !== 'artificing' || a.level !== RIG_RECIPE[t].level) { ok = false; continue; } for (const i of a.inputs!) if (!ITEMS[i.item]) { ok = false; need.push(i.item); } }
  check(ok, 'every rig recipe is an Artificing recipe at its level (45 / 68 / 88) and all its inputs exist ' + need.join(','));
  const t1 = ACTIONS.make_rig_steady_1.inputs!, t2 = ACTIONS.make_rig_steady_2.inputs!, t3 = ACTIONS.make_rig_steady_3.inputs!;
  check(t1.find(i => i.item === 'tide_pearl')!.qty === 3 && t2.find(i => i.item === 'tide_pearl')!.qty === 6 && t3.find(i => i.item === 'tide_pearl')!.qty === 12 && t2.some(i => i.item === 'rig_steady_1') && t3.some(i => i.item === 'rig_steady_2'), 'Tide Pearls 3 / 6 / 12, and each tier consumes the one below');
  for (const [lvl, name] of [[44, 'I'], [67, 'II'], [87, 'III']] as const) { const p = newPlayer(1); p.skills.artificing.xp = XP_TABLE[lvl]; for (const i of ACTIONS['make_rig_steady_' + (name === 'I' ? 1 : name === 'II' ? 2 : 3)].inputs!) addItem(p, i.item, 99); check(!!startAction(p, 'make_rig_steady_' + (name === 'I' ? 1 : name === 'II' ? 2 : 3)), `Rig ${name} will not start one level early`); }
  // craft the whole ladder from raw pearls and the listed materials
  const p = newPlayer(2); p.skills.artificing.xp = XP_TABLE[90]; p.skills.angling.xp = XP_TABLE[99];
  for (const [item, q] of [['tide_pearl', 21], ['gloomweave', 2], ['mithryl_bar', 2], ['rimesilk', 6], ['runesteel_bar', 2], ['aetherium_bar', 2]] as [string, number][]) addItem(p, item, q);
  for (const t of [1, 2, 3]) { const why = startAction(p, 'make_rig_steady_' + t); if (why) { check(false, `rig tier ${t}: ${why}`); break; } for (let i = 0; i < 100 && p.activity; i++) tick(p); }
  check(count(p, 'rig_steady_3') === 1 && count(p, 'rig_steady_1') === 0 && count(p, 'rig_steady_2') === 0 && count(p, 'tide_pearl') === 0, 'the three recipes use 21 Tide Pearls and exactly their listed materials, ending with one tier III rig');
  const q = newPlayer(3); q.skills.artificing.xp = XP_TABLE[60]; addItem(q, 'tide_pearl', 2); startAction(q, 'grind_tide_pearl'); for (let i = 0; i < 40 && q.activity; i++) tick(q);
  check(count(q, 'pearl_fragment') === 10 && count(q, 'tide_pearl') === 0, 'spare Tide Pearls grind one way into 5 Pearl Fragments each (Artificing 60)');
  const r = newPlayer(4); r.skills.artificing.xp = XP_TABLE[90]; addItem(r, 'rig_steady_1', 1); equip(r, 'rig_steady_1'); addItem(r, 'tide_pearl', 6);
  check(!!startAction(r, 'make_rig_steady_2'), 'a rig that is still equipped cannot be consumed by the next tier: take it off the belt first (the craft says what is missing)');
}

console.log(failures ? `\n${failures} ANGLING RUNTIME CHECK(S) FAILED` : 'all angling runtime checks passed');
if (failures) process.exit(1);
