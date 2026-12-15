import type { ItemStack, PlayerState, SkillId, StatMods } from '../types';

/* ============================================================================
 * The Runic Sanctum: eight workshops, five tiers each.
 * Everything a workshop asks for and gives back is declared here: skill gates,
 * the bill of materials, StatMods, and the effects (`fx`) the engine reads
 * through fx(). No engine code names a building.
 * ========================================================================== */
export const TIERS = 5;
/** Skill level asked of a gated skill at each tier, and the Total / Combat level gates. */
export const TIER_LEVEL = [15, 35, 55, 72, 88];
const TOTAL = [150, 500, 900, 1300, 1650], COMBAT = [15, 40, 65, 85, 105];
const M = [1, 3, 8, 20, 50], S = [1, 2, 4, 8, 15];           // bulk and scarce material multipliers by tier
const GC = [2000, 20000, 120000, 600000, 2500000];
/** XP paid to every gated skill when a tier is built. */
export const BUILD_XP = [400, 3000, 15000, 50000, 120000];
const BAR = ['bronze_bar', 'steel_bar', 'adamantite_bar', 'aetherium_bar', 'sunforged_bar'];
const LOG = ['ash_log', 'willow_log', 'ironwood_log', 'wyrmwood_log', 'starwood_log'];
const STONE = ['copper_ore', 'coal', 'adamantite_ore', 'aether_ore', 'sunforged_ore'];
const step = (per: number) => [1, 2, 3, 4, 5].map(t => per * t);
const all = TIER_LEVEL, late = (from: number) => TIER_LEVEL.map((l, i) => (i >= from ? TIER_LEVEL[i - from] + 5 : 0));
const st = (item: string | undefined, qty: number): ItemStack[] => (item && qty > 0 ? [{ item, qty: Math.round(qty) }] : []);

export type Gate = SkillId | 'total' | 'combat';
export type FxKey = 'ships' | 'growth' | 'cropYield' | 'pens' | 'speed' | 'proc' | 'runeExtra' | 'stoneSave' | 'shardSave' | 'familiarPower' | 'relicSlots' | 'marks' | 'superior' | 'rested' | 'offlineHours' | 'autosmelt';
export interface Building {
  id: string; name: string; short: string; icon: string; tint: string; blurb: string;
  /** Skills that feel this workshop's speed and double-action effects. */
  skills: SkillId[];
  /** [what, level needed at tiers 1–5]; 0 means that tier does not ask for it. */
  gates: [Gate, number[]][];
  mats: (t: number) => ItemStack[];           // t = 0 for tier 1
  mods?: Partial<Record<keyof StatMods, number[]>>;
  fx?: Partial<Record<FxKey, number[]>>;
  /** Goods delivered to the vault every hour. */
  produce?: (t: number) => ItemStack[];
  /** One line per effect, given a tier 1–5. */
  lines: (t: number) => string[];
}
const v = (a: number[] | undefined, t: number) => (a && t > 0 ? a[t - 1] : 0);

export const BUILDINGS: Building[] = [
  { id: 'hall', name: 'Command Hall', short: 'Hall', icon: 'landmark', tint: '#D4AF37', skills: [], blurb: 'The Sanctum core. No workshop can rise above it.',
    gates: [['total', TOTAL], ['forestry', all], ['forging', all], ['relicLore', all]],
    mats: t => [...st(LOG[t], 60 * M[t]), ...st(BAR[t], 30 * M[t]), ...st(STONE[t], 60 * M[t]), ...st(['warden_idol', 'lectors_tome', 'forge_censer', 'prospector_lodestone', 'monolith_keystone'][t], 1)],
    mods: { xpPct: step(3) }, fx: { rested: [15, 22, 30, 40, 50], offlineHours: [14, 16, 18, 21, 24] },
    lines: t => [`+${3 * t}% XP in every skill`, `Offline progress for ${[14, 16, 18, 21, 24][t - 1]} hours (was 12)`, `Rested: +${[15, 22, 30, 40, 50][t - 1]}% XP after time away, up to two hours`, `Workshops may be built to tier ${t}`] },
  { id: 'smithy', name: 'Grand Smithy & Foundry', short: 'Smithy', icon: 'bar', tint: '#F2994A', skills: ['forging', 'quarrying', 'pyromancy'], blurb: 'Forges, crushers and a furnace that never cools.',
    gates: [['quarrying', all], ['forging', all], ['pyromancy', all], ['aethertech', late(2)]],
    mats: t => [...st(BAR[t], 50 * M[t]), ...st(STONE[t], 80 * M[t]), ...st('fine_ash', 40 * M[t]), ...st('clockwork_gears', t >= 2 ? 10 * S[t] : 0), ...st('dragonforged_shard', t >= 3 ? 3 * S[t - 2] : 0)],
    fx: { speed: step(6), proc: step(5), autosmelt: [40, 80, 120, 180, 250] },
    lines: t => [`+${6 * t}% Forging, Quarrying and Pyromancy speed`, `${5 * t}% double action: double XP (double ore when quarrying), on commissions too`, `Auto-smelts ${[40, 80, 120, 180, 250][t - 1]} banked ores an hour into ingots`] },
  { id: 'timber', name: "Timberyard & Artificer's Guildhall", short: 'Timberyard', icon: 'log', tint: '#A47C48', skills: ['forestry', 'artificing'], blurb: 'Seasoning sheds, fletching benches and a jeweller’s loft.',
    gates: [['forestry', all], ['artificing', all], ['angling', all]],
    mats: t => [...st(LOG[t], 100 * M[t]), ...st(['ash_shortbow', 'willow_shortbow', 'ironwood_shortbow', 'wyrmwood_shortbow', 'starwood_shortbow'][t], 2 + 2 * t),
      ...st(['topaz_ring', 'topaz_amulet', 'moonstone_ring', 'ruby_ring', 'starlight_opal_ring'][t], 1 + (t > 2 ? 1 : 0)), ...st('pearl_fragment', [0, 5, 15, 30, 60][t])],
    fx: { speed: step(6), proc: step(5) }, produce: t => [...st(LOG[t - 1], 10 * t), ...st('linen_bolt', 5 * t), ...st(['bronze_arrows', 'steel_arrows', 'adamantite_arrows', 'aetherium_arrows', 'sunforged_arrows'][t - 1], 20 * t)],
    lines: t => [`+${6 * t}% Forestry and Artificing speed`, `${5 * t}% double action: double XP (double logs when felling)`, `Delivers ${10 * t} seasoned logs, ${5 * t} bolts of cloth and ${20 * t} arrows an hour`] },
  { id: 'observatory', name: 'Arcane Observatory & Scriptorium', short: 'Observatory', icon: 'altar', tint: '#9D8DF1', skills: ['runecrafting', 'relicLore'], blurb: 'Star charts, rune presses and a reading room for broken tablets.',
    gates: [['runecrafting', all], ['arcana', all], ['relicLore', all]],
    mats: t => [...st('blank_runestone', 200 * M[t]), ...st(['ember_rune', 'gale_rune', 'rime_rune', 'astral_rune', 'sunfire_rune'][t], 100 * M[t]),
      ...st(['', 'scroll_shielding', 'scroll_absorb_elements', 'scroll_feather_step', 'scroll_feather_step'][t], [0, 5, 10, 20, 40][t]), ...st(['barrow_material', 'scriptorium_material', 'foundry_material', 'observatory_material', 'crater_material'][t], 10 * (t + 1))],
    mods: { relicFindPct: step(20) }, fx: { speed: step(6), runeExtra: [1, 1, 2, 2, 3], stoneSave: [10, 16, 22, 28, 35] },
    lines: t => [`+${6 * t}% Runecrafting and Relic Lore speed`, `+${[1, 1, 2, 2, 3][t - 1]} rune from every Blank Runestone`, `${[10, 16, 22, 28, 35][t - 1]}% chance to keep the Blank Runestones`, `Relic materials and damaged relics turn up ${20 * t}% more often`] },
  { id: 'kitchen', name: 'Alchemical Kitchen & Conservatory', short: 'Kitchen', icon: 'feast', tint: '#6FCF97', skills: ['angling', 'provisioning', 'apothecary'], blurb: 'Smokehouse, stillroom and a glasshouse of rare herbs.',
    gates: [['angling', all], ['provisioning', all], ['apothecary', all], ['forestry', all]],
    mats: t => [...st(['cooked_trout', 'cooked_lobster', 'cooked_monkfish', 'cooked_shark', 'cooked_starlight_leviathan'][t], 40 * M[t]), ...st(['', 'fenlander_chowder', 'saltcrust_bass', 'stormfin_platter', 'leviathan_sunfeast'][t], [0, 5, 10, 20, 30][t]),
      ...st(['minor_vigor', 'ironbark_ward', 'grand_combat_bastion', 'dragonfire_shield', 'supreme_warlord'][t], 5 * (t + 1)), ...st(['bitterleaf', 'amberroot', 'sunpetal', 'bloodthorn', 'wyrmgrass'][t], 30 * M[t]), ...st(LOG[t], 40 * M[t])],
    mods: { feastDurationPct: step(20), draughtDurationPct: step(20) }, fx: { speed: step(6), proc: [10, 15, 20, 25, 30] }, produce: t => st('grimy_' + ['silvermint', 'amberroot', 'sunpetal', 'bloodthorn', 'wyrmgrass'][t - 1], 8 * t),
    lines: t => [`+${6 * t}% Angling, Provisioning and Apothecary speed`, `Feasts and draughts last ${20 * t}% longer`, `${[10, 15, 20, 25, 30][t - 1]}% double action: double XP (a double catch when Angling)`, `The conservatory grows ${8 * t} grimy herbs an hour`] },
  { id: 'war', name: "Tactician's War Room", short: 'War Room', icon: 'd20', tint: '#E5484D', skills: [], blurb: 'Maps, trophies and a sparring floor.',
    gates: [['combat', COMBAT], ['bounty', [10, 25, 45, 60, 80]], ['forging', [15, 35, 0, 72, 0]], ['artificing', [0, 0, 55, 0, 88]], ['vanguard', [15, 0, 0, 0, 88]], ['might', [0, 35, 0, 0, 0]], ['bulwark', [0, 0, 55, 0, 0]], ['marksmanship', [0, 0, 0, 72, 0]], ['vitality', [0, 0, 0, 72, 88]]],
    mats: t => [...st(['boar_tusk', 'cave_moss', 'crimson_golem_core', 'wyvern_scale', 'void_crystal'][t], 20 * S[t]), ...st(['', '', 'mossjaw_tusk', 'molten_heart', 'veilsilk'][t], 1),
      ...st(['bronze_greatsword', 'steel_cuirass', 'adamantite_shield', 'aetherium_greatsword', 'sunforged_cuirass'][t], 2 + t), ...st(['bronze_arrows', 'steel_arrows', 'adamantite_arrows', 'aetherium_arrows', 'sunforged_arrows'][t], 100 * M[t])],
    mods: { toHit: [1, 1, 2, 2, 3], ac: [1, 2, 2, 3, 4], combatXpPct: step(5) }, fx: { marks: [15, 24, 32, 41, 50], superior: step(20) },
    lines: t => [`+${[1, 1, 2, 2, 3][t - 1]} to d20 attack rolls and +${[1, 2, 2, 3, 4][t - 1]} Armour Class`, `+${5 * t}% XP in every combat skill and Bounty Hunting`, `+${[15, 24, 32, 41, 50][t - 1]}% Bounty Marks`, `Superior Elites ${20 * t}% more often${t === 5 ? ' (twice as often)' : ''}`] },
  { id: 'soul', name: 'Soul Sanctum & Binding Obelisk', short: 'Obelisk', icon: 'wisp', tint: '#56CFE1', skills: ['soulbinding'], blurb: 'A quiet court where familiars answer more readily.',
    gates: [['soulbinding', all], ['runecrafting', all], ['angling', [15, 0, 55, 0, 88]], ['apothecary', [0, 35, 0, 72, 0]]],
    mats: t => [...st(['verdant_charm', 'crimson_charm', 'azure_charm', 'azure_charm', 'abyssal_charm'][t], 10 * S[t]), ...st('spirit_shard', 100 * M[t]), ...st(['glade_wisp_pouch', 'dreadfang_wolf_pouch', 'relic_hound_pouch', 'runic_homunculus_pouch', 'aether_phoenix_pouch'][t], 2 + 2 * t),
      ...st(['', 'dreadfang_wolf_scroll', 'dreadfang_wolf_scroll', 'ironclad_bull_scroll', 'aether_phoenix_scroll'][t], 25 * t), ...st(t >= 3 ? 'void_rune' : 'astral_rune', t >= 1 ? 50 * M[t - 1] : 0)],
    mods: { familiarDurationPct: [20, 34, 48, 61, 75], charmSavePct: [5, 8, 12, 16, 20] }, fx: { speed: step(6), shardSave: [10, 15, 20, 25, 30], familiarPower: [25, 31, 38, 44, 50] },
    lines: t => [`+${6 * t}% Soulbinding speed`, `Familiars last ${[20, 34, 48, 61, 75][t - 1]}% longer and their passive bonuses are ${[25, 31, 38, 44, 50][t - 1]}% stronger`, `${[10, 15, 20, 25, 30][t - 1]}% chance to keep the Spirit Shards, +${[5, 8, 12, 16, 20][t - 1]} points to keep the Soul Charm`] },
  { id: 'vault', name: 'Aethertech Vault & Reliquary', short: 'Reliquary', icon: 'cog', tint: '#F4D35E', skills: [], blurb: 'Charge banks, containment plinths and room for more relics.',
    gates: [['aethertech', [10, 25, 45, 60, 80]], ['relicLore', all], ['runecrafting', all], ['forging', all]],
    mats: t => [...st('charge_cell', 5 * (t + 1)), ...st('runic_filaments', 20 * S[t]), ...st('void_core', [0, 2, 6, 15, 30][t]), ...st('dragonforged_shard', [0, 2, 6, 15, 30][t]), ...st(['tally_stones', 'brass_astrolabe', 'duelist_signet', 'merchant_seal', 'phoenix_reliquary'][t], 1)],
    mods: { chargeSavePct: [10, 18, 25, 33, 40], itemXpPct: [10, 18, 25, 33, 40] }, fx: { relicSlots: [0, 0, 1, 1, 2] },
    lines: t => [`Aetheric Charge drains ${[10, 18, 25, 33, 40][t - 1]}% slower`, `Augmented items gain Item XP ${[10, 18, 25, 33, 40][t - 1]}% faster`, t >= 5 ? 'Five Relic Power slots' : t >= 3 ? 'A fourth Relic Power slot' : 'A fourth Relic Power slot at tier 3, a fifth at tier 5'] },
];
BUILDINGS.push(
  { id: 'terraces', name: 'Botanical Terraces', short: 'Terraces', icon: 'leaf', tint: '#6FCF97', skills: ['farming'], blurb: 'Glasshouses, irrigation and fungal shelves for your Farming plots.',
    gates: [['farming', all], ['forestry', all], ['pyromancy', all]],
    mats: t => [...st(LOG[t], 50 * M[t]), ...st(['bitterleaf', 'silvermint', 'sunpetal', 'bloodthorn', 'wyrmgrass'][t], 20 * M[t]), ...st('fine_ash', 30 * M[t]), ...st('botanical_essence', [0, 2, 6, 15, 30][t])],
    fx: { speed: step(6), proc: step(5), growth: step(8), cropYield: step(5) }, lines: t => [`+${6 * t}% Farming speed in the herb beds`, `${5 * t}% double action: double XP and a double pick`, `Crops in your Farming plots grow ${8 * t}% faster`, `+${5 * t}% crop harvests`] },
  { id: 'menagerie', name: 'Menagerie & Breeding Pens', short: 'Menagerie', icon: 'boar', tint: '#D9A566', skills: [], blurb: 'Pens, troughs and a patient stockman.',
    gates: [['soulbinding', all], ['bounty', [10, 25, 45, 60, 80]], ['forestry', all]],
    mats: t => [...st(LOG[t], 60 * M[t]), ...st(BAR[t], 20 * M[t]), ...st(['verdant_charm', 'crimson_charm', 'azure_charm', 'azure_charm', 'abyssal_charm'][t], 5 * S[t]), ...st('silk_thread', [0, 4, 10, 25, 50][t])],
    fx: { pens: [1, 1, 2, 2, 3] }, lines: t => [`${['A Small Pen', 'A Small Pen', 'Small and Medium Pens', 'Small and Medium Pens', 'Small, Medium and Large Pens'][t - 1]} for captured creatures`, 'Creatures grow, breed and give produce while fed'] },
);
BUILDINGS.push({ id: 'dockyard', name: 'Skyport Dockyard', short: 'Dockyard', icon: 'landmark', tint: '#BFE3FF', skills: [], blurb: 'Slips, mooring masts and a tavern for sky-sailors.',
  gates: [['total', [900, 1100, 1300, 1500, 1650]], ['forging', [70, 75, 80, 85, 90]], ['forestry', [70, 75, 80, 85, 90]], ['artificing', [0, 75, 80, 85, 90]]],
  mats: t => [...st('starwood_log', 60 * (t + 1)), ...st('sunforged_bar', 30 * (t + 1)), ...st('astral_rune', 200 * (t + 1)), ...st('clockwork_gears', 15 * (t + 1))],
  fx: { ships: [1, 2, 3, 4, 4] }, lines: t => [`${[1, 2, 3, 4, 4][t - 1]} skyship${t > 1 ? 's' : ''} in the fleet`, t >= 5 ? 'Voyages are 10% shorter' : 'Opens the Astral Skyport'] });
export const BUILDING: Record<string, Building> = Object.fromEntries(BUILDINGS.map(b => [b.id, b]));
export const SANCTUM_MAX = BUILDINGS.length * TIERS;
export const buildGc = (t: number) => GC[t];

export const tierOf = (s: PlayerState, id: string) => s.sanctum.tiers[id] ?? 0;
export const sanctumLevel = (s: PlayerState) => BUILDINGS.reduce((n, b) => n + tierOf(s, b.id), 0);
/** Sum of one effect across the workshops; `skill` limits speed and double-action to the workshops that serve it. */
export function fx(s: PlayerState, key: FxKey, skill?: SkillId): number {
  let n = 0;
  for (const b of BUILDINGS) if (b.fx?.[key] && (!skill || b.skills.includes(skill))) n += v(b.fx[key], tierOf(s, b.id));
  return n;
}
export function sanctumMods(s: PlayerState): StatMods {
  const out: StatMods = {};
  for (const b of BUILDINGS) for (const k in b.mods) { const add = v(b.mods[k as keyof StatMods], tierOf(s, b.id)); if (add) out[k as keyof StatMods] = (out[k as keyof StatMods] ?? 0) + add; }
  return out;
}

/** Hired specialists. Output is per hour; upkeep is set above what the goods would sell for, so a worker buys time, never profit. */
export interface Worker { id: string; name: string; needs: string; desc: string; upkeep: number; out: ItemStack[]; marks?: number; cooks?: number }
export const WORKERS: Worker[] = [
  { id: 'quartermaster', name: 'Master Quartermaster', needs: 'kitchen', desc: 'Cooks 300 banked raw fish an hour, best first, without burning any. No XP.', upkeep: 2500, out: [], cooks: 300 },
  { id: 'quarry', name: 'Excavation & Quarry Crew', needs: 'smithy', desc: 'Sends 150 Blank Runestones, 40 Coal and 30 loads of Barrow Soil to the vault each hour.', upkeep: 3200, out: [{ item: 'blank_runestone', qty: 150 }, { item: 'coal', qty: 40 }, { item: 'barrow_soil', qty: 30 }] },
  { id: 'bounty', name: 'Bounty Quartermaster', needs: 'war', desc: 'Brings in 2 Bounty Marks, 6 Verdant and 4 Crimson Soul Charms an hour.', upkeep: 3000, out: [{ item: 'verdant_charm', qty: 6 }, { item: 'crimson_charm', qty: 4 }], marks: 2 },
];
