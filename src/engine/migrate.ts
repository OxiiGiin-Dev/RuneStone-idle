/* ============================================================================
 * Save migration for renamed and merged content. Saves stay `version: 1`:
 * an old id never exists in the new registry, so mapping it is always safe
 * and running the migration twice changes nothing.
 *
 * Phase 18 (the Apothecary matrix): six herbs became the ten-herb ladder,
 * the creature reagents were renamed or merged into the new secondaries,
 * the old Flask of Water became three Glass Vials, and the 21 old potions
 * were converted to the nearest of the 20 new ones.
 *
 * Phase 19 (gathering and the metal ladder): Birch, Elderwood, Duskwillow, Ironbark
 * and Starlight Timber became Oak, Willow, Yew, Ironwood and Elder Starwood; Obsidian
 * became Adamantite and Astral became Runesteel (Cobalt, Aetherium and Sunforged keep
 * their ids); ores, gems and fish took their new names; three potions were renamed.
 * ========================================================================== */

/** Old id stems → new, applied inside any id (so `grimy_meadowmint`, `wash_meadowmint`, `disasm_rat_tail`… all follow). Longer stems first. */
const STEMS: [RegExp, string][] = ([
  ['duskpetal_spore', 'sunpetal_seed'], ['frostcap_spore', 'bloodthorn_seed'],
  ['meadowmint', 'bitterleaf'], ['thistlewort', 'silvermint'], ['emberleaf', 'amberroot'], ['duskpetal', 'sunpetal'], ['frostcap', 'bloodthorn'], ['starbloom', 'wyrmgrass'],
  ['rat_tail', 'beetle_shell'], ['wisp_ember', 'ember_ash'], ['stone_marrow', 'cave_moss'], ['gargoyle_dust', 'crimson_golem_core'], ['bog_slime', 'venom_sac'],
  ['stalker_gland', 'venom_sac'], ['rime_core', 'wyvern_scale'], ['veil_ichor', 'ground_bone'], ['sunscar_fragment', 'void_crystal'],
  // Phase 19: the ten trees, the metal ladder, the gem and fish names, and three potion names.
  ['duskwillow', 'yew'], ['elderwood', 'willow'], ['birch', 'oak'], ['ironbark(?!_ward)', 'ironwood'], ['starlight_(log|shortbow|rod|staff)', 'starwood_$1'], ['(chop|burn)_starlight$', '$1_starwood'],
  ['charstone', 'coal'], ['obsidian_shard', 'adamantite_ore'], ['astralite', 'runic_ore'], ['solarite', 'sunforged_ore'],
  ['obsidian_(bar|shortsword|greatsword|helm|shield|greaves|cuirass|hatchet|pickaxe|mattock|harpoon|arrows)', 'adamantite_$1'],
  ['astral_(bar|shortsword|greatsword|helm|shield|greaves|cuirass|hatchet|pickaxe|mattock|harpoon|arrows)', 'runesteel_$1'],
  ['amberglass', 'topaz'], ['bloodgarnet', 'ruby'], ['voidopal', 'starlight_opal'],
  ['mudskipper', 'minnow'], ['silverfin_trout', 'trout'], ['ironscale_pike', 'salmon'], ['brinecrest_bass', 'lobster'], ['glimmer_eel', 'swordfish'], ['stormfin_marlin', 'monkfish'],
  ['abyssal_ray', 'shark'], ['riftglass_koi', 'manta_ray'], ['suncrest_leviathan', 'starlight_leviathan'],
  ['super_combat_bastion', 'grand_combat_bastion'], ['extreme_warlord', 'supreme_warlord'], ['astral_overload', 'astral_surge'],
] as [string, string][]).map(([a, b]) => [new RegExp(a, 'g'), b]);

/** Old potion → [new potion, doses each old one becomes]. The old triads (to-hit, damage, AC) needed all three drunk; one new flask covers them, so each counts half. */
const POTIONS: Record<string, [string, number]> = {
  minor_healing: ['minor_vigor', 1], healing: ['minor_vigor', 1], greater_healing: ['minor_vigor', 2], superior_healing: ['minor_vigor', 2],
  keen_tonic: ['warriors_edge', 0.5], might_elixir: ['warriors_edge', 0.5], bulwark_brew: ['ironbark_ward', 1], antivenom: ['antivenom_ward', 1],
  greater_keen_tonic: ['grand_combat_bastion', 0.5], greater_might_elixir: ['grand_combat_bastion', 0.5], greater_bulwark_brew: ['grand_combat_bastion', 0.5],
  emberward: ['dragonfire_shield', 1], veilward: ['dragonfire_shield', 1],
  supreme_keen_tonic: ['supreme_warlord', 0.5], supreme_might_elixir: ['supreme_warlord', 0.5], supreme_bulwark_brew: ['supreme_warlord', 0.5],
  silkbinder_tonic: ['artisans_haste', 1], greenfinger_tonic: ['artisans_haste', 1], tidewatch_tonic: ['leviathans_bounty', 1], prospectors_draught: ['prospectors_focus', 1],
  phoenix_draught: ['aether_surge', 1],
};
const ID = /^[a-z0-9_]+$/;

/** The new id for an old one, and how many of the new thing one old thing is worth. Unknown ids come back unchanged. */
export function mapId(id: string): [string, number] {
  if (!ID.test(id)) return [id, 1];
  if (id === 'flask_of_water') return ['vial_of_water', 3];
  for (const pre of ['', 'make_', 'disasm_']) {
    const p = id.startsWith(pre) ? POTIONS[id.slice(pre.length)] : undefined;
    if (p) return [pre + p[0], pre === '' ? p[1] : 1];
  }
  let out = id;
  if (/^flask_(?!of_water)/.test(out)) out = out.replace(/^flask_/, 'make_unf_');   // the old three-at-once flask infusion
  for (const [re, to] of STEMS) out = out.replace(re, to);
  return [out, 1];
}

/** Rewrites every old id in a parsed save and returns the new object. `changed` reports whether anything was mapped. */
export function migrateIds(raw: any): { raw: any; changed: boolean } {
  let changed = false;
  const walk = (v: any): any => {
    if (typeof v === 'string') { const [n] = mapId(v); if (n !== v) changed = true; return n; }
    if (Array.isArray(v)) { const a = v.map(walk); return a.every(x => typeof x === 'string') ? [...new Set(a)] : a; }
    if (v && typeof v === 'object') {
      const o: Record<string, any> = {};
      for (const k of Object.keys(v)) {
        const [nk] = mapId(k), nv = walk(v[k]);
        if (nk !== k) changed = true;
        if (!(nk in o)) o[nk] = nv;
        else if (typeof o[nk] === 'number' && typeof nv === 'number') o[nk] += nv;     // merged ids: counts add up
        else if (nv === true) o[nk] = true;
      }
      return o;
    }
    return v;
  };
  if (!raw || typeof raw !== 'object') return { raw, changed };
  const out: Record<string, any> = {};
  for (const k of Object.keys(raw)) {
    if (k === 'name' || k === 'settings') out[k] = raw[k];       // the player's own text and switches are never ids
    else if (k === 'vault' && raw.vault && typeof raw.vault === 'object') {
      const vault: Record<string, number> = {}, part: Record<string, number> = {};
      for (const id of Object.keys(raw.vault)) {
        const q = raw.vault[id]; if (typeof q !== 'number' || !isFinite(q) || q <= 0) continue;
        const [nid, each] = mapId(id);
        if (nid !== id) changed = true;
        if (each === 1) vault[nid] = (vault[nid] ?? 0) + q; else part[nid] = (part[nid] ?? 0) + q * each;
      }
      for (const id in part) vault[id] = (vault[id] ?? 0) + Math.max(1, Math.round(part[id]));
      out.vault = vault;
    } else out[k] = walk(raw[k]);
  }
  return { raw: out, changed };
}
