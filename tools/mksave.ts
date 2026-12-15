// Prints a mid-game test save to stdout. Run: bun tools/mksave.ts [boss|away] > my_save.json
// Do NOT overwrite tools/fixtures/*.json with it: those are frozen saves from an early build, kept old on purpose so every
// later feature's migration (Ranch, Trails, Skyport, Farming, …) is exercised by the test suites.
import { ITEM_LIST, RELIC_POWERS } from '../src/data/content';
import { startCombat } from '../src/engine/combat';
import { addItem, maxHp, newPlayer, XP_TABLE } from '../src/engine/core';
import { equip, serialize } from '../src/engine/game';
import type { SkillId } from '../src/types';

const s = newPlayer();
const L: Partial<Record<SkillId, number>> = { forestry: 71, quarrying: 64, pyromancy: 58, forging: 62, artificing: 61, aethertech: 44, apothecary: 61, relicLore: 63, vanguard: 80, might: 82, bulwark: 80, vitality: 81, marksmanship: 44, arcana: 78, bounty: 52, angling: 41, provisioning: 38, runecrafting: 63, soulbinding: 58 };
for (const k in L) s.skills[k as SkillId].xp = XP_TABLE[L[k as SkillId]!] + 1234;
s.skills.forestry.xp = XP_TABLE[104] + 50000;
s.gc = 1843250; s.bountyMarks = 61;
for (const it of ITEM_LIST) if (['log', 'ore', 'bar', 'herb', 'gem', 'reagent', 'hide', 'cloth', 'soil'].includes(it.category) && it.tier <= 7) addItem(s, it.id, 20 + (it.value * 7) % 900);
for (const id of ['spiced_stew', 'venison_pie']) addItem(s, id, 260);
for (const id of ['dragonfire_shield', 'grand_combat_bastion', 'supreme_warlord', 'minor_vigor']) addItem(s, id, 14);
for (const id of ['ember_rune', 'tide_rune', 'astral_rune', 'void_rune']) addItem(s, id, 900);
for (const id of ['dreadfang_wolf_pouch', 'glade_wisp_pouch', 'forge_imp_pouch', 'ironclad_bull_pouch']) addItem(s, id, 4);
for (const id of ['dreadfang_wolf_scroll', 'scroll_shielding', 'scroll_feather_step', 'scroll_absorb_elements']) addItem(s, id, 30);
addItem(s, 'verdant_charm', 80); addItem(s, 'crimson_charm', 60); addItem(s, 'azure_charm', 25); addItem(s, 'spirit_shard', 900); addItem(s, 'medium_runic_pouch', 1); addItem(s, 'ironwood_staff', 1); addItem(s, 'parchment', 40);
addItem(s, 'teleport_stone', 4); addItem(s, 'runic_nest', 3); addItem(s, 'damaged_forge_censer', 2); addItem(s, 'warden_idol', 1); addItem(s, 'trophy_mossjaw', 1);
for (const id of ['aetherium_cuirass', 'aetherium_greaves', 'aetherium_helm', 'sunforged_greatsword', 'ruby_ring', 'tyrant_fang', 'aetherium_shield', 'aetherium_shortsword', 'yew_shortbow', 'cobalt_arrows', 'aetherium_hatchet', 'runesteel_pickaxe', 'runesteel_mattock']) { addItem(s, id, id.endsWith('arrows') ? 840 : 1); }
for (const id of ['aetherium_cuirass', 'aetherium_greaves', 'aetherium_helm', 'sunforged_greatsword', 'ruby_ring', 'tyrant_fang', 'aetherium_hatchet', 'runesteel_pickaxe', 'runesteel_mattock']) { const e = equip(s, id); if (e) throw new Error(id + ': ' + e); }
s.relics.unlocked = Object.keys(RELIC_POWERS).slice(0, 6); s.relics.slotted = ['warden_idol', 'lectors_tome', 'duelist_signet'];
s.combat.bar = ['second_wind', 'executioners_arc', 'sundering_blow', 'action_surge', 'reckless_strike', 'cleave'];
s.combat.autoPotions = ['dragonfire_shield', 'supreme_warlord'];
s.bountyTask = { monsterId: 'ironclad_gargoyle', remaining: 9, total: 31 };
s.stats.kills = { ironclad_gargoyle: 412, old_mossjaw: 7, barrow_rat: 55 };
s.warmth = { ticks: 2400, pct: 6 };
s.aetherCache = true; s.charge = 23400;
for (const [id, n] of [['plated_parts', 640], ['flexible_parts', 410], ['organic_parts', 220], ['arcane_parts', 380], ['clockwork_gears', 190], ['runic_filaments', 120], ['dragonforged_shard', 31], ['void_core', 17], ['aetheric_junk', 950], ['aetheric_augmentor', 2], ['aetheric_siphon', 3], ['charge_cell', 40], ['adamantite_greatsword', 3], ['runesteel_cuirass', 2]] as [string, number][]) addItem(s, id, n);
s.augments = { sunforged_greatsword: { xp: 18000, gizmos: [{ perk: 'precise', rank: 2 }, null] }, aetherium_cuirass: { xp: 7400, gizmos: [{ perk: 'crystalline_ward', rank: 3 }, null] }, aetherium_hatchet: { xp: 2100, gizmos: [{ perk: 'honed', rank: 4 }, { perk: 'furnace', rank: 1 }] } };
s.autoSiphon = false;
s.hp = maxHp(s);
const which = process.argv[2] ?? 'boss';
startCombat(s, which === 'boss' ? 'korvax' : 'ironclad_gargoyle');
s.lastSeen = Date.now() - (which === 'away' ? 14.2 * 3600 * 1000 : 0);
console.log(serialize(s));
