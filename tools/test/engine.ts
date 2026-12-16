// Engine and content tests. Run: bun tools/test/engine.ts   (part of `bun run test`)
// Each check states what must hold; a failure prints the expectation and the value found.
import { buildRegistry, ContentError, type Registry } from '../../src/content/registry';
import type { ContentPack } from '../../src/content/schema';
import { shippedPack } from '../../src/content/shipped';
import { errorsOf, formatIssue, validate } from '../../src/content/validate';
import { addItem, count, levelForXp, newPlayer, removeItem, sink, xpTable, type PlayerState } from '../../src/engine/core';
import { buy, buyUpgrade, equipTool, exchangeStock, sell, startCraft, startGather, stop, tick, unequipTool, buyPrice, sellPrice } from '../../src/engine/game';
import { actionInterval, gatherAction } from '../../src/engine/gathering';
import { plain, toolStats, xpMultiplier } from '../../src/engine/modifiers';
import { owedTicks, simulateOffline } from '../../src/engine/offline';
import { climbHours, gatherRates, statsOf } from '../../src/engine/rates';
import { deserialize, SaveError, serialize, fromCode, toCode } from '../../src/engine/save';

let failures = 0, checks = 0;
const ok = (cond: boolean, msg: string, detail = '') => { checks++; if (!cond) { failures++; console.log(`  FAIL ${msg}${detail ? ' — ' + detail : ''}`); } };
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), msg, `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const near = (a: number, b: number, tol: number, msg: string) => ok(Math.abs(a - b) <= tol, msg, `expected ${b} ± ${tol}, got ${a}`);
const section = (name: string) => console.log(`== ${name}`);
const NOW = 1_800_000_000_000;

/** The shipped content plus extra rows for tests: a second resource, a recipe chain, a buff, a shop upgrade, an Exchange item. */
function testPack(): ContentPack {
  const p = shippedPack();
  p.skills.skills.find(s => s.id === 'forging')!.status = 'preview';
  p.recipes.recipes = p.recipes.recipes.filter(r => r.id === 'forge_bronze_hatchet');   // the other bars have no source in this test pack
  p.items.items.push({ id: 'test_ore', name: 'Test Ore', category: 'ore', icon: 'ore', tier: 1, value: 6, stackable: true, buyable: true, sellable: true });
  p.resources.resources.push({ id: 'rock_test', name: 'Test Rock', skill: 'forestry', group: 'Trees', level: 1, toolType: 'hatchet', durability: 300, hardness: 50, xp: 10, baseTicks: 4, drops: [{ item: 'test_ore', qty: 1 }], icon: 'ore' });
  p.recipes.recipes.push({ id: 'smelt_test', skill: 'forging', group: 'Smelt', level: 1, inputs: [{ item: 'test_ore', qty: 2 }], outputs: [{ item: 'bronze_bar', qty: 1 }], xp: 6, ticks: 3 });
  p.buffs.buffs.push({ id: 'test_haste', name: 'Test Haste', durationTicks: 100, modifiers: [{ key: 'speed', value: 30, skill: 'forestry' }, { key: 'xpPct', value: 10 }] });
  p.shops.shops[0].upgrades.push({ id: 'test_edge', name: 'Test Edge', desc: 'x', maxRank: 3, costs: [1, 2, 3], modifiers: [{ key: 'power', value: 10, skill: 'forestry' }] });
  p.shops.exchange.stock.push('test_ore');
  return p;
}
const fresh = (c: Registry, seed = 42) => newPlayer(c, seed, NOW);
const run = (c: Registry, s: PlayerState, n: number) => { const ev = sink(); for (let i = 0; i < n; i++) tick(c, s, ev); return ev; };

// ---------------------------------------------------------------- content
section('content validation');
{
  const issues = validate(shippedPack());
  const errs = errorsOf(issues);
  ok(errs.length === 0, 'shipped content has no errors', errs.map(formatIssue).join('\n'));
  ok(buildRegistry(shippedPack()).skillList.length === 29, 'the skill registry has 29 skills');
  const cats = buildRegistry(shippedPack()).skillList.reduce<Record<string, number>>((m, s) => (m[s.category] = (m[s.category] ?? 0) + 1, m), {});
  eq(cats, { combat: 9, gathering: 7, artisan: 8, support: 4, elite: 1 }, 'categories hold 9 / 7 / 8 / 4 / 1 skills');
  const hatchets = shippedPack().tools.tools.filter(t => t.type === 'hatchet');
  eq(hatchets.map(t => t.requiredLevel), [1, 10, 20, 30, 40, 50, 60, 70, 80, 90], 'ten hatchet tiers at the provisional levels 1, 10 … 90');
  // each broken pack must be refused with a message naming the field
  const broken: [string, (p: ContentPack) => void, RegExp][] = [
    ['duplicate item id', p => p.items.items.push({ ...p.items.items[0] }), /used twice/],
    ['bad id characters', p => { p.items.items[0].id = 'Ash Log'; }, /lower-case/],
    ['missing name', p => { p.items.items[0].name = ''; }, /name: is required/],
    ['negative value', p => { p.items.items[0].value = -5; }, /value: must be between/],
    ['unknown skill on a resource', p => { p.resources.resources[0].skill = 'woodcutting'; }, /"woodcutting" is not a skill/],
    ['unknown drop item', p => { p.resources.resources[0].drops[0].item = 'gold_log'; }, /"gold_log" is not an item/],
    ['drop chance above 1', p => { p.resources.resources[0].drops[0].chance = 1.5; }, /chance: must be between/],
    ['durability zero', p => { p.resources.resources[0].durability = 0; }, /durability: must be between/],
    ['tool stat out of range', p => { p.tools.tools[0].stats.critChance = 140; }, /critChance: must be between 0 and 100/],
    ['unknown tool stat', p => { (p.tools.tools[0].stats as Record<string, number>).luck = 5; }, /"luck" is not a tool stat/],
    ['ladder gap', p => { p.tools.tools[3].tier = 9; }, /expected tier/],
    ['ladder power falls', p => { p.tools.tools[4].stats.power = 1; }, /Power must rise/],
    ['level above max', p => { p.resources.resources[0].level = 150; }, /level: must be between 1 and 99/],
    ['recipe with unknown ingredient', p => { p.recipes.recipes[0].inputs[0].item = 'mystery_bar'; }, /"mystery_bar" is not an item/],
    ['recipe quantity zero', p => { p.recipes.recipes[0].inputs[0].qty = 0; }, /qty: must be between/],
    ['self-feeding recipe', p => { p.recipes.recipes.push({ id: 'dup_bar', skill: 'forging', group: 'x', level: 1, inputs: [{ item: 'bronze_bar', qty: 1 }], outputs: [{ item: 'bronze_bar', qty: 2 }], xp: 1, ticks: 1 }); }, /endless loop/],
    ['circular crafting', p => { p.recipes.recipes.push({ id: 'log_to_bar', skill: 'forging', group: 'x', level: 1, inputs: [{ item: 'bronze_hatchet', qty: 1 }], outputs: [{ item: 'bronze_bar', qty: 1 }], xp: 1, ticks: 1 }); }, /circular crafting: .*bronze_bar.*bronze_hatchet.*bronze_bar|circular crafting: .*bronze_hatchet.*bronze_bar.*bronze_hatchet/],
    ['playable recipe with no source', p => { p.skills.skills.find(s => s.id === 'forging')!.status = 'preview'; p.shops.exchange.stock = []; }, /nothing produces "bronze_bar"/],
    ['tool sold by the Exchange', p => { p.items.items.find(i => i.id === 'bronze_hatchet')!.buyable = true; p.shops.exchange.stock.push('bronze_hatchet'); }, /never sold by the Exchange/],
    ['shop costs per rank', p => { p.shops.shops[0].upgrades.push({ id: 'u1', name: 'U', desc: '', maxRank: 3, costs: [1, 2], modifiers: [{ key: 'power', value: 1 }] }); }, /needs exactly 3 costs/],
    ['unknown modifier key', p => { p.buffs.buffs.push({ id: 'b1', name: 'B', durationTicks: 10, modifiers: [{ key: 'luck' as never, value: 1 }] }); }, /"luck" is not a modifier key/],
    ['monster drop max below min', p => { p.monsters.monsters.push({ id: 'm1', name: 'M', level: 1, hp: 10, attack: 1, defence: 1, maxHit: 1, attackTicks: 4, xp: 4, drops: [{ item: 'ash_log', min: 5, max: 2, chance: 0.5 }], icon: 'skull' }); }, /max is below min/],
    ['missing list', p => { (p.recipes as unknown as Record<string, unknown>).recipes = undefined; }, /must be a list/],
  ];
  for (const [name, breakIt, want] of broken) {
    const p = shippedPack(); breakIt(p);
    const errs = errorsOf(validate(p)).map(formatIssue);
    ok(errs.some(e => want.test(e)), `refuses: ${name}`, errs.join(' | ') || 'no error reported');
  }
  let threw = false; try { const p = shippedPack(); p.items.items[0].value = -1; buildRegistry(p); } catch (e) { threw = e instanceof ContentError; }
  ok(threw, 'buildRegistry throws a ContentError (not a crash) on broken content');
}

const C = buildRegistry(testPack());

// ---------------------------------------------------------------- XP
section('XP and levels');
{
  const t = xpTable(120);
  eq([t[2], t[10], t[50], t[92], t[99], t[120]], [83, 1154, 101333, 6517253, 13034431, 104273167], 'XP table matches RuneScape at 2, 10, 50, 92, 99, 120');
  eq([levelForXp(C, 0), levelForXp(C, 82), levelForXp(C, 83), levelForXp(C, 13034431), levelForXp(C, 2e8), levelForXp(C, 2e8, true)], [1, 1, 2, 99, 99, 120], 'levels from XP (99 cap, virtual 120)');
  const s = fresh(C);
  eq(levelForXp(C, s.skills.vitality), 10, 'Vitality starts at 10');
  eq(levelForXp(C, s.skills.forestry), 1, 'other skills start at 1');
}

// ---------------------------------------------------------------- gathering
section('gathering durability');
{
  const ash = C.resources.tree_ash, g = C.gatheringRules('forestry');
  const bronze = { power: 100, speed: 0, critChance: 0, penetration: 0, efficiency: 0, handling: 50 };
  let p = 0, units = 0, actions = 0;
  while (units < 3) { const r = gatherAction(bronze, ash, g, p, () => 0.5); p = r.progress; units += r.units; actions++; }
  eq(actions, 15, 'Bronze Hatchet (Power 100) on Ash (500): five chops per log, exactly');
  // penetration and hardness
  const rock = C.resources.rock_test;
  near(gatherAction({ ...bronze, penetration: 0 }, rock, g, 0, () => 0.9).progress, 100 * 100 / 150, 1e-9, 'hardness 50 cuts Power 100 to 66.7');
  near(gatherAction({ ...bronze, penetration: 50 }, rock, g, 0, () => 0.9).progress, 100, 1e-9, 'penetration 50 cancels hardness 50');
  near(gatherAction({ ...bronze, penetration: 80 }, rock, g, 0, () => 0.9).progress, 100, 1e-9, 'penetration beyond hardness gives no bonus');
  // crits
  near(gatherAction({ ...bronze, critChance: 100 }, ash, g, 0, () => 0.5).progress, 200, 1e-9, 'a crit doubles progress (critMultiplier 2)');
  near(gatherAction({ ...bronze, critChance: 100 }, ash, { ...g, chanceCapPct: 95 }, 0, () => 0.97).progress, 100, 1e-9, 'crit chance is capped at 95%: a 0.97 roll never crits');
  // carryover modes
  const big = { ...bronze, power: 640, handling: 50 };
  near(gatherAction(big, ash, { ...g, carryover: 'handling' }, 0, () => 0.9).progress, 70, 1e-9, 'handling carryover keeps 50% of the 140 excess');
  near(gatherAction(big, ash, { ...g, carryover: 'none' }, 0, () => 0.9).progress, 0, 1e-9, 'no carryover loses the excess');
  near(gatherAction(big, ash, { ...g, carryover: 'full' }, 0, () => 0.9).progress, 140, 1e-9, 'full carryover keeps all the excess');
  const huge = { ...bronze, power: 2600, handling: 100 };
  eq(gatherAction(huge, ash, { ...g, carryover: 'full', maxUnitsPerAction: 1 }, 0, () => 0.9).units, 1, 'maxUnitsPerAction 1: one log per action however strong the tool');
  ok(gatherAction(huge, ash, { ...g, carryover: 'full', maxUnitsPerAction: 1 }, 0, () => 0.9).progress < 500, 'leftover progress at the cap stays below one unit (no backlog)');
  eq(gatherAction(huge, ash, { ...g, carryover: 'full', maxUnitsPerAction: 10 }, 0, () => 0.9).units, 5, 'maxUnitsPerAction 10: 2,600 progress makes 5 logs');
  // option B: every whole unit the progress covers, remainder kept × Handling
  const rem = { ...g, carryover: 'remainder' as const, maxUnitsPerAction: 25 };
  const top = { ...bronze, power: 730, handling: 88 };
  const r1 = gatherAction(top, ash, rem, 0, () => 0.9);
  eq(r1.units, 1, 'remainder rule: Power 730 on Ash (500) completes one log');
  near(r1.progress, 230 * 0.88, 1e-9, '…and keeps 88% of the 230 left over');
  eq(gatherAction({ ...top, critChance: 100 }, ash, rem, 0, () => 0.5).units, 2, 'a crit (1,460 progress) completes two Ash logs in one chop');
  eq(gatherAction({ ...bronze, power: 2600 }, ash, rem, 0, () => 0.9).units, 5, 'Power 2,600 completes five logs in one chop');
  eq(gatherAction({ ...bronze, power: 2600 }, ash, { ...rem, maxUnitsPerAction: 3 }, 0, () => 0.9).units, 3, 'the per-chop safety cap still applies when set lower');
  near(gatherAction({ ...bronze, power: 300 }, ash, rem, 0, () => 0.9).progress, 300, 1e-9, 'no completion: progress accumulates in full, Handling not applied');
  // efficiency
  eq(gatherAction({ ...big, efficiency: 100 }, ash, { ...g, chanceCapPct: 100 }, 0, () => 0.5).extra, 1, 'Efficiency 100% gives one extra unit per unit');
  // speed
  near(actionInterval({ ...bronze, speed: 0 }, ash, g), 4, 1e-9, 'Speed 0: an action every 4 ticks');
  near(actionInterval({ ...bronze, speed: 100 }, ash, g), 2, 1e-9, 'Speed 100%: every 2 ticks');
  near(actionInterval({ ...bronze, speed: 400 }, ash, g), 2, 1e-9, 'Speed above the cap is ignored');
  // the tick: a bronze hatchet makes a log every 20 ticks; XP and the log land in the vault
  const s = fresh(C);
  ok(startGather(C, s, 'tree_ash').ok, 'starting Ash with the starter hatchet works');
  run(C, s, 200);
  const logs = count(s, 'ash_log');
  ok(logs >= 10 && logs <= 11, '200 ticks with Bronze: 50 chops, 10 logs (11 if a 2% crit landed)', String(logs));
  ok(s.skills.forestry === logs * C.resources.tree_ash.xp, 'each log pays the resource\'s XP', String(s.skills.forestry));
}

// ---------------------------------------------------------------- modifiers
section('modifiers and skill shops');
{
  const s = fresh(C);
  const tool = C.tools.bronze_hatchet;
  eq(plain(toolStats(C, s, tool)).power, 100, 'no bonuses: base Power');
  s.buffs.push({ id: 'test_haste', ticks: 50 });
  eq(plain(toolStats(C, s, tool)).speed, 30, 'a buff adds Speed to its skill');
  eq(plain(toolStats(C, s, tool, 'quarrying')).speed, 0, '…and not to another skill');
  near(xpMultiplier(C, s, 'forestry'), 1.1, 1e-9, 'xpPct 10 → ×1.1');
  s.runic.tokens = 10;
  ok(buyUpgrade(C, s, 'test_edge').ok && buyUpgrade(C, s, 'test_edge').ok, 'two ranks bought');
  eq(s.runic.tokens, 7, 'ranks cost 1 then 2 tokens');
  eq(plain(toolStats(C, s, tool)).power, 120, 'shop ranks add Power (10 per rank)');
  ok(!buyUpgrade(C, s, 'test_edge').ok || s.runic.tokens === 4, 'third rank costs 3');
  ok(!buyUpgrade(C, s, 'test_edge').ok, 'cannot go past max rank');
  // percentage Power multiplies the flat total
  const pcC = buildRegistry((() => { const p = testPack(); p.buffs.buffs.push({ id: 'pct', name: 'Pct', durationTicks: 10, modifiers: [{ key: 'powerPct', value: 10 }] }); return p; })());
  const sP = fresh(pcC); sP.buffs.push({ id: 'pct', ticks: 5 }); sP.shop.test_edge = 1;
  near(plain(toolStats(pcC, sP, tool)).power, 121, 1e-9, 'powerPct 10 on Power 100 + 10 flat = 121');
  // pool and safety limits
  const pc = buildRegistry((() => { const p = testPack(); p.rules.modifiers.pools = { speed: 20 }; return p; })());
  const s2 = fresh(pc); s2.buffs.push({ id: 'test_haste', ticks: 50 });
  eq(plain(toolStats(pc, s2, tool)).speed, 20, 'a pool limit caps additive bonuses (30 → 20)');
  const t2 = { ...tool, stats: { ...tool.stats, critChance: 99 } };
  const s3 = fresh(C); s3.shop.test_edge = 3; s3.buffs.push({ id: 'test_haste', ticks: 5 });
  eq(plain(toolStats(C, s3, t2)).critChance, 99, 'stats stay inside their safety range');
  // buffs expire
  run(C, s, 60);
  eq(s.buffs.length, 0, 'a 50-tick buff is gone after 60 ticks');
}

// ---------------------------------------------------------------- crafting, inventory, equipment, economy
section('crafting, inventory, equipment, economy');
{
  const s = fresh(C);
  addItem(C, s, 'test_ore', 7);
  ok(startCraft(C, s, 'smelt_test').ok, 'craft starts with materials');
  const ev = run(C, s, 30);
  eq([count(s, 'bronze_bar'), count(s, 'test_ore')], [3, 1], '7 ore → 3 bars, 1 ore left (2 per bar)');
  ok(s.activity === null && ev.events.some(e => e.type === 'stopped'), 'crafting stops when materials run out');
  ok(!removeItem(s, 'test_ore', 5) && count(s, 'test_ore') === 1, 'removing more than you have changes nothing');
  ok(!addItem(C, s, 'test_ore', -3) && !addItem(C, s, 'test_ore', 1.5) && !addItem(C, s, 'nope', 1), 'negative, fractional and unknown additions are refused');
  ok(Object.values(s.inventory).every(q => Number.isInteger(q) && q > 0), 'the vault holds only positive whole counts');
  // equipment
  addItem(C, s, 'iron_hatchet', 1);
  ok(!equipTool(C, s, 'iron_hatchet').ok, 'Iron Hatchet needs Forestry 10');
  s.skills.forestry = xpTable(120)[10];
  ok(equipTool(C, s, 'iron_hatchet').ok, 'equips at level 10');
  eq([s.toolbelt.hatchet, count(s, 'iron_hatchet'), count(s, 'bronze_hatchet')], ['iron_hatchet', 0, 1], 'the old hatchet goes back to the vault; nothing duplicated');
  ok(!sell(C, s, 'iron_hatchet', 1).ok, 'an equipped tool cannot be sold');
  ok(sell(C, s, 'bronze_hatchet', 1).ok && s.gc === 25 + 12, 'a spare tool sells at its value');
  ok(unequipTool(C, s, 'hatchet').ok && count(s, 'iron_hatchet') === 1 && s.toolbelt.hatchet === null, 'unequip returns the tool');
  // exchange
  ok(!exchangeStock(C).some(id => C.tools[id]), 'the Exchange never stocks a gathering tool');
  ok(!buy(C, s, 'bronze_hatchet', 1).ok, 'buying a tool is refused');
  const before = s.gc; ok(buy(C, s, 'test_ore', 2).ok && s.gc === before - 2 * buyPrice(C, 'test_ore'), 'stocked goods can be bought');
  ok(!buy(C, s, 'test_ore', 1e9).ok, 'cannot buy without the Gold Crowns');
  // no Exchange flip: buy every input, craft, sell every output — never a profit
  let worst = 0, worstId = '';
  for (const r of Object.values(C.recipes)) {
    if (!r.inputs.every(i => exchangeStock(C).includes(i.item))) continue;
    const cost = r.inputs.reduce((t, i) => t + buyPrice(C, i.item) * i.qty, 0), back = r.outputs.reduce((t, o) => t + (C.items[o.item].sellable ? sellPrice(C, o.item) : 0) * o.qty, 0);
    if (cost && back / cost > worst) { worst = back / cost; worstId = r.id; }
  }
  ok(worst <= 1, 'no recipe made from Exchange goods sells for more than its inputs cost', `${worstId} returns ×${worst.toFixed(3)}`);
}

// ---------------------------------------------------------------- tokens
section('Runic Tokens');
{
  const s = fresh(C); s.toolbelt.hatchet = 'bronze_hatchet';
  startGather(C, s, 'tree_ash');
  const hours = 200; run(C, s, hours * 6000);
  near(s.runic.tokens / hours, 0.5, 0.08, 'about one token per two hours of training');
  const idle = fresh(C); run(C, idle, 6000 * 10);
  eq(idle.runic.tokens, 0, 'no tokens while idle');
}

// ---------------------------------------------------------------- determinism, offline, saves
section('determinism and offline');
{
  const a = fresh(C, 7), b = fresh(C, 7);
  startGather(C, a, 'tree_ash'); startGather(C, b, 'tree_ash');
  run(C, a, 5000); run(C, b, 5000);
  eq(serialize(a), serialize(b), 'same seed and ticks: identical saves');
  const on = fresh(C, 9), off = fresh(C, 9);
  on.buffs.push({ id: 'test_haste', ticks: 300 }); off.buffs.push({ id: 'test_haste', ticks: 300 });
  startGather(C, on, 'tree_ash'); startGather(C, off, 'tree_ash');
  run(C, on, 4321);
  const sum = simulateOffline(C, off, 4321);
  eq(serialize(off), serialize(on), 'offline catch-up equals the same ticks online');
  ok(sum.items.ash_log === count(off, 'ash_log') && sum.xp.forestry > 0, 'the offline summary reports the logs and XP');
  const s = fresh(C); s.lastSeen = NOW;
  eq(owedTicks(C, s, NOW + 60_000).ticks, 100, 'one minute away = 100 ticks');
  eq(owedTicks(C, s, NOW + 40 * 3600_000), { ticks: 72000, awayMs: 40 * 3600_000, capped: true }, 'capped at 12 hours');
  eq(owedTicks(C, s, NOW - 3600_000).ticks, 0, 'a clock that went backwards gives nothing');
}

section('save and load');
{
  const s = fresh(C, 11); startGather(C, s, 'tree_ash'); run(C, s, 777); s.shop.test_edge = 2;
  const txt = serialize(s);
  const back = deserialize(C, txt);
  eq(serialize(back.state), txt, 'save → load → save is byte-identical');
  eq(back.notes, [], 'a clean save loads without notes');
  eq(serialize(deserialize(C, fromCode(toCode(s))).state), txt, 'the Quick Save Code round-trips');
  // damaged saves are repaired, not fatal
  const bad = JSON.parse(txt); bad.inventory.ash_log = -40; bad.inventory.ghost_item = 5; bad.gc = 'lots'; bad.skills.forestry = 9e12; bad.toolbelt.hatchet = 'ghost_axe'; bad.shop.test_edge = 99; bad.activity = { kind: 'gather', id: 'tree_ash', progress: 1e9, timer: -4 };
  const fixed = deserialize(C, JSON.stringify(bad)).state;
  ok(!('ash_log' in fixed.inventory) && !('ghost_item' in fixed.inventory), 'negative and unknown vault entries are removed');
  eq([fixed.gc, fixed.skills.forestry, fixed.toolbelt.hatchet, fixed.shop.test_edge], [0, 2e8, null, 3], 'bad numbers are clamped, unknown tools removed, ranks capped');
  ok(fixed.activity!.kind === 'gather' && (fixed.activity as { progress: number }).progress < 500 && (fixed.activity as { timer: number }).timer === 0, 'activity progress is clamped into range');
  const refuse = (t: string, want: RegExp, msg: string) => { try { deserialize(C, t); ok(false, msg, 'no error'); } catch (e) { ok(e instanceof SaveError && want.test((e as Error).message), msg, String(e)); } };
  refuse('not json', /not valid JSON/, 'garbage is refused with a message');
  refuse(JSON.stringify({ version: 1, skills: {}, vault: {} }), /V1 save/, 'a V1 save is recognised and refused, not loaded');
  refuse(JSON.stringify({ ...JSON.parse(txt), version: 99 }), /newer version/, 'a save from a newer format is refused');
  // reload exploits: loading the same save twice gives the same future
  const x = deserialize(C, txt).state, y = deserialize(C, txt).state;
  run(C, x, 2000); run(C, y, 2000);
  eq(serialize(x), serialize(y), 'reloading a save cannot re-roll outcomes');
}

// ---------------------------------------------------------------- rates
section('rates and calculators');
{
  const ash = C.resources.tree_ash;
  const noCrit = gatherRates(C, { ...statsOf(C.tools.bronze_hatchet), critChance: 0 }, ash);
  near(noCrit.actionsPerUnit, 5, 1e-9, 'preview without crits: Bronze on Ash, 5 chops per log');
  near(noCrit.unitsPerHour, 300, 1e-6, 'preview without crits: 300 Ash Logs an hour (1,500 chops ÷ 5)');
  const r = gatherRates(C, statsOf(C.tools.bronze_hatchet), ash);
  ok(r.actionsPerUnit < 5 && r.actionsPerUnit > 4.85, 'with its 2% crit chance Bronze averages a little under 5 chops', r.actionsPerUnit.toFixed(3));
  const s = fresh(C); startGather(C, s, 'tree_ash'); run(C, s, 60000);
  near(count(s, 'ash_log') / 10, r.unitsPerHour, 1, 'ten hours of real ticks agree with the preview');
  const cl = climbHours(buildRegistry(shippedPack()), 'forestry', 3);
  ok(Number.isFinite(cl.hours) && cl.hours > 0, 'the 1→99 calculator runs on the shipped Forestry content');
}

console.log(failures ? `\n${failures} of ${checks} ENGINE CHECK(S) FAILED` : `\nall ${checks} engine checks passed`);
if (failures) process.exit(1);
