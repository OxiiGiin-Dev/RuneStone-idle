// Farming plots, the Apothecary matrix (ten herbs, three water vessels, twenty recipes, doses), the save migration from the
// old herbs and potions, and the removal of the Training methods section. Three viewports.
// Run: bun run test:browser apothecary
import { fixture, launch, URL_UNDER_TEST } from './lib/browser.mjs';
const browser = await launch();
let failures = 0; const out = {};
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL ' + msg); } };
const SKILLS = ['forestry', 'quarrying', 'angling', 'farming', 'pyromancy', 'forging', 'artificing', 'apothecary', 'provisioning', 'runecrafting', 'relicLore', 'soulbinding', 'aethertech'];
const COMBAT = ['vanguard', 'might', 'bulwark', 'vitality', 'marksmanship', 'arcana'];
for (const [name, width, height] of [['desktop', 1920, 1080], ['tablet', 820, 1180], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } }), errors = [], r = {}; let clicks = 0;
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto(URL_UNDER_TEST); await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(500);
  const click = async q => { const ok = await page.evaluate(q => { const el = document.querySelector(q); if (el && !el.disabled) { el.click(); return true; } return false; }, q); if (ok) { clicks++; await page.waitForTimeout(60); } return ok; };
  const load = async s => { await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(s)); await click('[data-act="load-go"]'); await page.waitForTimeout(300); await click('#modal [data-act="modal-close"]'); };
  const save = () => page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('runestone_save_v1')); });
  const view = v => page.evaluate(v => document.querySelector(`[data-act="view"][data-view="${v}"]`).click(), v).then(() => page.waitForTimeout(80));
  const overflow = async where => { const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); check(o <= 0, `${name}: ${where} overflows sideways by ${o}px`); return o; };
  const text = q => page.$eval(q, e => e.textContent.replace(/\s+/g, ' ').trim());
  await click('#modal [data-act="modal-close"]');

  // ---- 1. A new game: Farming has two plots and says where the rest open.
  await view('skill:farming'); await click('[data-act="group"][data-id="Crop Plots"]');
  r.fresh = { open: await page.$$eval('#r-body .plot:not(.locked)', e => e.length), locked: await page.$$eval('#r-body .plot.locked', e => e.map(x => x.textContent.match(/Farming (\d+)/)[1]).join('/')) };
  check(r.fresh.open === 2 && r.fresh.locked === '18/40/65/88', `${name}: a new game shows 2 open plots and locked ones at 18/40/65/88 (saw ${JSON.stringify(r.fresh)})`); await overflow('Farming plots, new game');
  r.perks = await page.$$eval('#r-body .plot.locked p', e => e.map(x => x.textContent)); check(/\+10% harvest/.test(r.perks[0]) && /blight chance down 10/.test(r.perks[1]) && /seed comes back/.test(r.perks[2]) && /never blights/.test(r.perks[3]), `${name}: each locked plot says what it adds (${r.perks.join(' | ')})`);
  // No Fresh Start anywhere on a level-1 character, and the estimates are there from level 1
  await view('skill:forestry'); r.noFresh = await page.evaluate(() => ({ badge: /fresh start/i.test(document.body.textContent), eta: document.querySelector('#r-head .eta')?.textContent ?? '' }));
  check(!r.noFresh.badge, `${name}: a level-1 character still sees a Fresh Start badge`);
  await click('#r-body [data-act="start"]'); await page.waitForTimeout(700); r.eta1 = await page.evaluate(() => document.querySelector('#r-head .eta')?.textContent ?? ''); await click('[data-act="stop"]');
  check(/Next level in/.test(r.eta1) && /to 99/.test(r.eta1) && !/fresh/i.test(r.eta1), `${name}: at level 1 the header shows next-level and to-99 estimates with no bonus (${r.eta1})`);
  await view('combat'); await click('[data-act="ctab"][data-id="arena"]'); check(!(await page.evaluate(() => /fresh start/i.test(document.body.textContent))), `${name}: the Arena still mentions Fresh Start`);

  // ---- 2. An old save from before Farming existed.
  const old = JSON.parse(fixture('save_boss')); old.lastSeen = Date.now(); old.activity = null;
  old.ranch = { plots: [{ seed: 'meadowmint_seed', t: 4500, compost: 0 }, { seed: 'thistlewort_seed', t: 0, compost: 0 }], pens: [], totems: [null, null], beans: 0, perks: {}, starter: true };
  Object.assign(old.vault, { meadowmint_seed: 5, emberleaf_seed: 3, ash_compost: 4, ultracompost: 2, grimy_emberleaf: 60, wisp_ember: 40, fine_ash: 50, flask_of_water: 5, hawk_feather: 60 }); old.freshStart = 3.25; old.tick = 5;
  old.method = { forestry: 'heartwood' }; old.combat.drill = 'duelist'; old.combat.autoPotions = ['emberward', 'supreme_might_elixir'];   // ids and fields from earlier builds
  const herbsBefore = ['meadowmint', 'thistlewort', 'emberleaf', 'duskpetal', 'frostcap', 'starbloom'].map(h => old.vault[h] ?? 0), potsBefore = ['emberward', 'greater_keen_tonic', 'greater_might_elixir', 'supreme_might_elixir', 'greater_healing'].map(p => old.vault[p] ?? 0);
  await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', JSON.stringify(old)); await click('[data-act="load-go"]'); await page.waitForTimeout(300);
  r.note = await page.evaluate(() => /carries new names/.test(document.querySelector('#modal')?.textContent ?? '') || /carries new names/.test(document.body.textContent)); await click('#modal [data-act="modal-close"]'); let s = await save();
  r.migrated = { farming: s.skills.farming.xp === s.skills.apothecary.xp, plots: s.ranch.plots.length, vials: s.vault.vial_of_water, potions: Object.fromEntries(Object.entries(s.vault).filter(([k]) => ['minor_vigor', 'dragonfire_shield', 'grand_combat_bastion', 'supreme_warlord'].includes(k))), auto: s.combat.autoPotions.join() };
  check(r.note, `${name}: loading an old save says the Apothecary was rebuilt`);
  check(r.migrated.farming && s.freshStart === undefined && s.method === undefined && s.combat.drill === undefined && s.ranch.plots.length === 4 && s.ranch.plots[0]?.seed === 'bitterleaf_seed' && s.vault.vial_of_water === 100 + 15 && !s.vault.flask_of_water && potsBefore.every(n => n > 0)
    && ['bitterleaf', 'silvermint', 'amberroot', 'sunpetal', 'bloodthorn', 'wyrmgrass'].every((h, i) => (s.vault[h] ?? 0) === herbsBefore[i]) && s.vault.grimy_amberroot === 60 && s.vault.ember_ash === 40 && s.vault.bitterleaf_seed >= 5
    && s.vault.dragonfire_shield === potsBefore[0] && s.vault.grand_combat_bastion === Math.round((potsBefore[1] + potsBefore[2]) / 2) && s.vault.supreme_warlord === Math.round(potsBefore[3] / 2) && s.vault.minor_vigor === potsBefore[4] * 2 && Object.keys(s.vault).every(k => !/meadowmint|emberleaf|wisp_ember|keen_tonic|emberward|_healing/.test(k)) && r.migrated.auto === 'dragonfire_shield,supreme_warlord',
    `${name}: the old save keeps every herb under its new name, turns its potions into the new ones and each flask into three glass vials, gets Farming at its Apothecary level and 4 plots, and drops the Fresh Start, method and drill fields (${JSON.stringify(r.migrated)})`);
  // the Sanctum's Ranch tab now points at Farming
  await view('sanctum'); await click('[data-act="sxtab"][data-id="ranch"]'); check(await page.evaluate(() => document.querySelectorAll('#r-body .plot').length === 0 && /Crop plots are part of Farming now/.test(document.querySelector('#r-body').textContent)), `${name}: the Ranch no longer holds plots`);
  check(await click('#r-body [data-act="open-group"][data-skill="farming"]') && await page.evaluate(() => document.querySelectorAll('#r-body .plot').length === 6), `${name}: the Ranch links to the Farming plots (six cards: four open, two locked)`);
  check(await page.evaluate(() => !!document.querySelector('[data-view="skill:farming"] .pulse.ranch')), `${name}: Farming shows a ripe-crop badge in the sidebar`);
  r.plots = { open: await page.$$eval('#r-body .plot:not(.locked)', e => e.length), ripe: await page.$$eval('#r-body .plot.ready', e => e.length), locked: await text('#r-body .plot.locked') };
  check(r.plots.open === 4 && r.plots.ripe === 1 && /Farming 65/.test(r.plots.locked), `${name}: plots ${JSON.stringify(r.plots)}`);
  check(await page.evaluate(() => /Plot 3.*\+10% harvest/.test(document.querySelectorAll('#r-body .plot')[2].textContent) && /Plot 4.*blight chance down/.test(document.querySelectorAll('#r-body .plot')[3].textContent)), `${name}: open plots 3 and 4 show their bonuses`);
  check(await click('[data-act="harvest"][data-plot="0"]') && await page.evaluate(() => [...document.querySelectorAll('[data-act="compost"][data-plot="1"]')].map(b => b.textContent).join('|') === 'Standard Compost|Aetheric Ultracompost') && await click('[data-act="compost"][data-plot="1"][data-id="3"]') && await click('[data-act="plant"][data-plot="0"][data-id="amberroot_seed"]') && await click('[data-act="plant"][data-plot="2"][data-id="bitterleaf_seed"]'), `${name}: harvest, compost and plant`);
  s = await save(); check(s.vault.grimy_bitterleaf >= 3 && s.ranch.plots[0]?.seed === 'amberroot_seed' && s.ranch.plots[1].compost === 3 && s.vault.ultracompost === 1 && s.ranch.plots[2]?.seed === 'bitterleaf_seed', `${name}: the harvest came up grimy and the plots were replanted`);
  // growth across a reload with time away (offline catch-up), then live
  const t0 = s.ranch.plots[2].t; s.lastSeen = Date.now() - 30 * 60 * 1000; delete s.vault.amberroot;   // (no washed Amberroot, so the batch in step 3 has to wash)
  await page.addInitScript(() => { const f = sessionStorage.getItem('frozen'); if (f) { localStorage.setItem('runestone_save_v1', f); sessionStorage.removeItem('frozen'); } });
  await page.evaluate(j => sessionStorage.setItem('frozen', j), JSON.stringify(s)); await page.reload(); await page.waitForTimeout(600); await click('#modal [data-act="modal-close"]'); s = await save(); r.offlineGrowth = s.ranch.plots[2].t - t0;
  check(r.offlineGrowth >= 2400 && r.offlineGrowth <= 3600, `${name}: 30 minutes away grew the crop by ${r.offlineGrowth} ticks`);
  await view('skill:farming'); await click('[data-act="group"][data-id="Herb Beds"]'); check(await click('#r-body [data-act="start"]'), `${name}: start a herb bed`); await page.waitForTimeout(1500);
  r.bed = await text('#r-banner .ban b'); await overflow('Farming herb beds, running');
  await click('[data-act="stop"]');

  // ---- 3. Apothecary: three steps, three vessels, twenty recipes.
  await view('skill:apothecary');
  r.apoTabs = await page.$$eval('#r-tabs .tabs button', e => e.map(x => x.textContent)); check(['Wash', 'Infuse', 'Mix'].every(t => r.apoTabs.includes(t)) && !r.apoTabs.includes('Forage'), `${name}: Apothecary tabs ${r.apoTabs}`);
  r.flow = await page.$$eval('#r-live .wf-step', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim())); check(r.flow.length === 3 && /Wash/.test(r.flow[0]) && /Infuse/.test(r.flow[1]) && /its water vessel/.test(r.flow[1]) && /glass/.test(r.flow[1]) && /runic crystal/.test(r.flow[1]) && /aether-sealed/.test(r.flow[1]) && /3, 4 or 6 doses/.test(r.flow[2]), `${name}: the workflow strip shows three steps and three vessels (${r.flow.join(' | ')})`);
  r.buy = await page.$$eval('#r-live [data-act="buy"]', e => e.map(x => x.dataset.id)); check(r.buy.join() === 'vial_of_water,crystal_vial_of_water,aether_flask_of_water', `${name}: the strip sells all three vessels (${r.buy})`);
  await click('[data-act="group"][data-id="Wash"]'); r.washes = await page.$$eval('#r-body .act', e => e.length);
  await click('[data-act="group"][data-id="Infuse"]'); r.infusions = await page.$$eval('#r-body .act', e => e.length); await overflow('Apothecary Infuse');
  await click('[data-act="group"][data-id="Mix"]'); r.potions = await page.$$eval('#r-body .act', e => e.length); r.names = await page.$$eval('#r-body .act .act-n', e => e.map(x => x.textContent.trim()));
  check(r.washes === 10 && r.infusions === 10 && r.potions === 20, `${name}: 10 washes, 10 infusions and 20 potions (saw ${r.washes}/${r.infusions}/${r.potions})`);
  check(['Minor Vigor Draught', "Warrior's Edge Potion", 'Grand Combat Bastion', 'Antivenom & Ward Elixir', "Leviathan's Bounty Brew", 'Supreme Warlord Flask', 'Astral Surge Flask', 'Elder Sovereign Flask', 'Apex Runestone Elixir'].every(n => r.names.some(x => x.includes(n))), `${name}: the Mix tab lists the matrix by name (${r.names.slice(0, 4)}…)`);
  await overflow('Apothecary Mix');
  // a batch from grimy herbs: washes, infuses in glass, mixes, and banks 3 doses a mix
  const before = await save();
  check(await click('[data-act="start"][data-id="make_deadeye_precision"]'), `${name}: start a Deadeye Precision batch from grimy herbs`); await page.waitForTimeout(700);
  r.step1 = await text('#r-banner .ban b'); check(/Wash Amberroot|Amberroot Infusion/.test(r.step1), `${name}: the top bar names the step in hand (${r.step1})`);
  await page.waitForTimeout(4800); s = await save();
  r.batch = { doses: (s.vault.deadeye_precision ?? 0) - (before.vault.deadeye_precision ?? 0), grimy: before.vault.grimy_amberroot - s.vault.grimy_amberroot, vials: before.vault.vial_of_water - s.vault.vial_of_water, feathers: before.vault.hawk_feather - s.vault.hawk_feather };
  check(r.batch.doses >= 3 && r.batch.doses === r.batch.feathers * 3 && r.batch.grimy >= r.batch.feathers && r.batch.vials >= r.batch.feathers, `${name}: one grimy herb, one glass vial and one feather became three doses (${JSON.stringify(r.batch)})`);
  await click('[data-act="stop"]');
  // the right vessel is enforced, and the card says which one is missing
  r.wrong = await page.$eval('[data-act="start"][data-id="make_grand_combat_bastion"]', e => [e.disabled, e.title]); check(r.wrong[0] === true && /Runic Crystal Vial of Water/.test(r.wrong[1]), `${name}: Sunpetal will not steep in glass: the Bastion asks for a Runic Crystal Vial (${r.wrong})`);
  check(await click('#r-live [data-act="buy"][data-id="crystal_vial_of_water"]'), `${name}: buy runic crystal vials from the strip`); s = await save(); check(s.vault.crystal_vial_of_water === 100, `${name}: 100 crystal vials bought`);
  check(await click('[data-act="start"][data-id="make_grand_combat_bastion"]'), `${name}: now the Bastion starts`); await page.waitForTimeout(5200); await click('[data-act="stop"]'); s = await save();
  check((s.vault.grand_combat_bastion ?? 0) >= 4 + 14 && (s.vault.grand_combat_bastion - 14) % 4 === 0 && s.vault.crystal_vial_of_water < 100, `${name}: a crystal vial gives four doses a mix (${s.vault.grand_combat_bastion} with the 14 the old save's potions became)`);
  // a recipe with no water is refused, and says why
  s = await save(); delete s.vault.vial_of_water; for (const k of Object.keys(s.vault)) if (k.startsWith('unf_')) delete s.vault[k]; s.lastSeen = Date.now(); s.activity = null; await load(s);
  await view('skill:apothecary'); await click('[data-act="group"][data-id="Mix"]');
  r.refused = await page.$eval('[data-act="start"][data-id="make_deadeye_precision"]', e => [e.disabled, e.title]); check(r.refused[0] === true && /Glass Vial of Water/.test(r.refused[1]), `${name}: without water the potion cannot be started (${r.refused})`);
  // offline: half an hour away on a batch gives the same three doses a mix
  s = await save(); s.vault.vial_of_water = 1000; s.vault.grimy_amberroot = 1000; s.vault.hawk_feather = 1000; delete s.vault.deadeye_precision; s.activity = { kind: 'skill', actionId: 'make_deadeye_precision', progress: 0, resting: false, done: 0 }; s.lastSeen = Date.now() - 30 * 60 * 1000;
  await page.evaluate(j => sessionStorage.setItem('frozen', j), JSON.stringify(s)); await page.reload(); await page.waitForTimeout(700); await click('#modal [data-act="modal-close"]'); s = await save(); await click('[data-act="stop"]');
  r.away = { doses: s.vault.deadeye_precision, mixes: 1000 - s.vault.hawk_feather }; check(r.away.mixes >= 480 && r.away.mixes <= 540 && r.away.doses === r.away.mixes * 3, `${name}: 30 minutes away mixed ${r.away.mixes} times for ${r.away.doses} doses (about 500 mixes in half an hour, 3 doses each)`);
  // drinking: the buff appears, and a draught on the same line replaces it
  await view('combat'); await click('[data-act="ctab"][data-id="arena"]');
  for (const id of ['grand_combat_bastion', 'supreme_warlord']) { await page.evaluate(id => { const b = document.createElement('button'); b.dataset.act = 'use'; b.dataset.id = id; b.hidden = true; document.querySelector('#r-body').appendChild(b); b.click(); b.remove(); }, id); await page.waitForTimeout(150); }
  s = await save();
  r.buffs = s.buffs.map(b => b.id).filter(id => /bastion|warlord/.test(id)); check(r.buffs.join() === 'supreme_warlord', `${name}: combat draughts on the same line replace one another (${JSON.stringify(s.buffs.map(b => b.id))})`);

  // ---- 4. Glassblowing in Artificing makes the vessels.
  await view('skill:artificing'); check(await click('[data-act="group"][data-id="Glassblowing"]'), `${name}: Artificing has a Glassblowing tab`);
  r.glass = await page.$$eval('#r-body .act .act-n', e => e.map(x => x.textContent.trim())); check(r.glass.length === 3 && /Glass Vial of Water/.test(r.glass[0]) && /Runic Crystal Vial of Water/.test(r.glass[1]) && /Aether-Sealed Flask of Water/.test(r.glass[2]), `${name}: three vessels to blow (${r.glass})`); await overflow('Artificing Glassblowing');

  // ---- 4b. The ten trees, the eleven metals and the ten fish; an old save pasted as Base64 keeps Cobalt and Aetherium as they were.
  const legacy = JSON.parse(fixture('save_boss')); legacy.lastSeen = Date.now(); legacy.activity = null; legacy.tick = 7; legacy.skills.apothecary.xp = 13034431;
  Object.assign(legacy.vault, { cobalt_bar: 5, cobalt_cuirass: 1, aetherium_bar: 4, aetherium_greatsword: 1, obsidian_bar: 3, astral_shield: 2, birch_log: 7, starlight_log: 4, charstone: 9, astralite: 2, amberglass: 3, mudskipper: 6, cooked_stormfin_marlin: 5, super_combat_bastion: 3 });
  legacy.equipment.offhand = 'astral_shield'; legacy.toolbelt.hatchet = 'obsidian_hatchet';
  Object.assign(legacy, { trainingMode: 'sink', flow: { zone: 40, surge: 3 }, inTheZone: true }); legacy.vault.runic_catalyst = 50; legacy.stats = { ...legacy.stats, sunkGc: 9000, sunkActions: 12 }; const gc0 = legacy.gc ?? 0;
  const b64 = await page.evaluate(j => btoa(unescape(encodeURIComponent(j))), JSON.stringify(legacy));
  await click('#menu-btn'); await click('#modal [data-act="menu"][data-id="save"]'); await page.fill('#load-text', b64); await click('[data-act="load-go"]'); await page.waitForTimeout(300);
  r.note19 = await page.evaluate(() => /Cobalt, Aetherium and Sunforged are unchanged/.test(document.body.textContent)); r.note20 = await page.evaluate(() => /Training Modes have been removed/.test(document.body.textContent)); await click('#modal [data-act="modal-close"]'); s = await save();
  r.modesGone = { mode: s.trainingMode, flow: s.flow, zone: s.inTheZone, sunk: s.stats.sunkGc, catalyst: s.vault.runic_catalyst, refund: s.gc - gc0 };
  check(r.note20 && s.trainingMode === undefined && s.flow === undefined && s.inTheZone === undefined && s.stats.sunkGc === undefined && s.vault.runic_catalyst === undefined && r.modesGone.refund === 700, `${name}: the old save loses its Training Mode fields and its 50 Runic Catalysts come back as 700 GC (${JSON.stringify(r.modesGone)})`);
  await overflow('after loading the Training Mode save');
  r.ladder = { cobalt: [s.vault.cobalt_bar, s.vault.cobalt_cuirass], aetherium: [s.vault.aetherium_bar, s.vault.aetherium_greatsword], adamantite: s.vault.adamantite_bar, worn: s.equipment.offhand, hatchet: s.toolbelt.hatchet, oak: s.vault.oak_log, starwood: s.vault.starwood_log, coal: s.vault.coal, runic: s.vault.runic_ore, topaz: s.vault.topaz, minnow: s.vault.minnow, monkfish: s.vault.cooked_monkfish, bastion: s.vault.grand_combat_bastion };
  check(r.note19 && r.ladder.cobalt.join() === '5,1' && r.ladder.aetherium[0] >= 4 && r.ladder.aetherium[1] === 1 && r.ladder.adamantite >= 3 && r.ladder.worn === 'runesteel_shield' && r.ladder.hatchet === 'adamantite_hatchet' && r.ladder.oak >= 7 && r.ladder.starwood >= 4 && r.ladder.coal >= 9 && r.ladder.runic >= 2 && r.ladder.topaz >= 3 && r.ladder.minnow >= 6 && r.ladder.monkfish >= 5 && r.ladder.bastion >= 3
    && Object.keys(s.vault).every(k => !/birch|starlight_log|charstone|astralite|amberglass|mudskipper|stormfin|obsidian_|astral_(bar|shield)|super_combat/.test(k)), `${name}: a Base64 save from an older build keeps Cobalt and Aetherium and renames the rest (${JSON.stringify(r.ladder)})`);
  const rows = async (sk, group) => { await view('skill:' + sk); if (group) await click(`[data-act="group"][data-id="${group}"]`); await overflow(`${sk} ${group ?? ''}`); return page.$$eval('#r-body .act .act-n', e => e.map(x => x.textContent.trim())); };
  r.trees = await rows('forestry'); check(r.trees.length === 10 && ['Ash', 'Oak', 'Willow', 'Maple', 'Yew', 'Ironwood', 'Spiritwood', 'Wyrmwood', 'Elder Starwood', 'Abyssal Worldroot'].every((n, i) => r.trees[i].startsWith(n)), `${name}: Forestry lists the ten trees in order (${r.trees})`);
  r.seams = await rows('quarrying'); check(['Copper Ore', 'Iron Ore', 'Coal', 'Mithryl Ore', 'Adamantite Ore', 'Cobalt Ore', 'Runic Ore', 'Aetherium Ore', 'Sunforged Ore', 'Abyssal Aetherite Ore'].every(n => r.seams.some(x => x.startsWith(n))) && !r.seams.some(x => /Charstone|Obsidian|Astralite|Solarite/.test(x)), `${name}: Quarrying lists the new ore ladder (${r.seams})`);
  r.bars = await rows('forging', 'Smelt'); check(r.bars.length === 11 && ['Bronze', 'Iron', 'Steel', 'Mithryl', 'Adamantite', 'Cobalt', 'Runesteel', 'Drakeforged', 'Aetherium', 'Sunforged', 'Abyssal Aetherite'].every((n, i) => r.bars[i].startsWith(n)), `${name}: Forging smelts the eleven metals in order (${r.bars})`);
  for (const g of ['Blades', 'Armour', 'Tools']) { const n = (await rows('forging', g)).length; check(n >= (g === 'Blades' ? 22 : 44), `${name}: Forging ${g} has ${n} recipes`); }
  let fish = []; for (const g of ['Freshwater', 'Coastal', 'Deep Sea', 'Planar Rift']) fish = fish.concat(await rows('angling', g));
  r.fish = fish; check(fish.length === 11 && ['Minnow', 'Crayfish', 'Trout', 'Salmon', 'Lobster', 'Swordfish', 'Monkfish', 'Shark', 'Manta Ray', 'Starlight Leviathan', 'Abyssal Kraken'].every(n => fish.some(x => x.startsWith(n))), `${name}: Angling lists the ten tiers, Minnow and Crayfish together at level 1 (${fish})`);
  r.rations = (await rows('provisioning', 'Rations')).length; r.fires = (await rows('pyromancy', 'Hearth')).length; check(r.rations === 11 && r.fires === 10, `${name}: Provisioning cooks all 11 fish and Pyromancy burns all 10 logs (${r.rations}, ${r.fires})`);
  await view('skill:apothecary'); await click('[data-act="group"][data-id="Mix"]'); r.renamed = await page.$$eval('#r-body .act .act-n', e => e.map(x => x.textContent.trim()).filter(x => /Grand Combat Bastion|Supreme Warlord Flask|Astral Surge Flask|Super Combat|Extreme Warlord|Astral Overload/.test(x)));
  check(r.renamed.length === 3 && !r.renamed.some(x => /Super Combat|Extreme|Overload/.test(x)) && /Astral Surge/.test(await page.evaluate(() => [...document.querySelectorAll('#r-body .act')].find(c => /Apex Runestone Elixir/.test(c.textContent))?.textContent ?? '')), `${name}: the three potions carry their new names and the Apex recipe asks for an Astral Surge dose (${r.renamed})`);

  // ---- 5. The Training methods section and the Training Modes are gone everywhere (the one-off load note is a toast and a screen-reader announcement, so those two are skipped).
  r.gone = {};
  for (const sk of SKILLS) { await view('skill:' + sk); r.gone[sk] = await page.evaluate(() => ({ strip: !!document.querySelector('.methods, .methods-h, [data-act="methods-toggle"], [data-act="method"], [data-alt]'), words: /Training methods|method type/i.test(document.querySelector('#r-live')?.textContent ?? ''), modes: document.querySelectorAll('.modes, .mode, [data-act="mode"]').length , said: ([...document.body.children].filter(e => e.id !== 'toasts' && e.id !== 'live' && !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(e.tagName)).map(e => e.innerText).join(' ').match(/.{0,60}(Training Mode|High-Focus|Overdrive).{0,60}/i) ?? [''])[0] }));
    check(!r.gone[sk].strip && !r.gone[sk].words, `${name}: ${sk} still shows a Training methods section`); check(r.gone[sk].modes === 0 && !r.gone[sk].said, `${name}: ${sk} still shows Training Mode controls or words (${r.gone[sk].modes} ${r.gone[sk].said})`); await overflow(sk + ' tab'); }
  await view('combat'); await click('[data-act="ctab"][data-id="arena"]');
  check(await page.evaluate(() => !document.querySelector('.methods-c, [data-act="drill"], [data-alt]') && !/Training methods|Sparring Drill|Reckless Assault/i.test(document.querySelector('#r-body').textContent)), `${name}: the Arena still lists Combat Drills`); await overflow('Arena');
  await click('[data-act="ctab"][data-id="bounties"]');
  check(await page.evaluate(() => !document.querySelector('[data-act="bounty-marked"], [data-alt]') && !/Marked Quarry/i.test(document.querySelector('#r-body').textContent) && !!document.querySelector('[data-act="bounty-get"], [data-act="bounty-drop"]')), `${name}: the Bounty Board still offers Marked Quarry contracts`); await overflow('Bounty Board');
  s = await save(); check(!('method' in s) && !('drill' in s.combat) && (!s.bountyTask || !('marked' in s.bountyTask)), `${name}: the save no longer carries a method type, a drill or a Marked Quarry`);
  await page.waitForTimeout(700); r.clicks = clicks; r.errors = errors; check(errors.length === 0, `${name}: console errors: ${errors.join(' | ')}`);
  await view('skill:apothecary'); await page.screenshot({ path: `dist/v_apothecary_${name}.png` }); await view('skill:farming'); await click('[data-act="group"][data-id="Crop Plots"]'); await page.screenshot({ path: `dist/v_farming_${name}.png` });
  out[name] = r; await page.close();
}
console.log(JSON.stringify({ ...out.desktop, names: undefined, gone: undefined, trees: undefined, seams: undefined, bars: undefined, fish: undefined })); console.log(`tablet: ${out.tablet.clicks} clicks, ${out.tablet.errors.length} errors · mobile: ${out.mobile.clicks} clicks, ${out.mobile.errors.length} errors`);
console.log(failures ? `${failures} apothecary check(s) failed` : 'all apothecary checks passed (desktop 1920×1080, tablet 820×1180, mobile 390×844)');
await browser.close();
process.exit(failures ? 1 : 0);
