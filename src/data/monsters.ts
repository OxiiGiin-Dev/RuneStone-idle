import { bountyXpPerHp, combatXpPerHp } from './pace';
import { BOSS_ROWS, curve, FAMILIES, KEEPSAKE_CHANCE, LEGACY, REALM, REALMS, ROSTER, STYLE } from './realms';
import type { LootKind, Realm } from './realms';
import { grimy, HERB_IDS, REALM_SEEDS, SPECIES, unchecked, UNCHECKED_CHANCE } from './ranch';
import { CLUE_DROP, clueId, TRAIL_TIERS } from './trails';
import type { CombatEntity, CombatStyle, DamageType, DiceBonus, DropEntry, MonsterId, SaveId } from '../types';

const drop = (item: string, chance: number, min = 1, max = min): DropEntry => ({ item, chance, min, max });
const dmg = (n: number, d: number, bonus = 0): DiceBonus => ({ n, d, bonus });

/** Saving throws scale with level; each style has one strong save. */
function saves(level: number, style: CombatStyle): Record<SaveId, number> {
  const base = Math.floor(level / 8);
  return { fortitude: base + (style === 'melee' ? 3 : 0), reflex: base + (style === 'ranged' ? 3 : 0), will: base + (style === 'magic' ? 3 : 0) };
}

/** Combat XP per point of damage (pace.ts): about 2k XP/hr on Barrow Rats, 40k+ on the Starfall Crater giants. */
const xpPerHp = combatXpPerHp;
const BOSS_XP = 1.5;

interface Row {
  id: string; name: string; zone: string; desc: string; level: number; style: CombatStyle; ac: number; hp: number; toHit: number;
  damage: DiceBonus; type?: DamageType; bounty?: number; gc: [number, number]; drops: DropEntry[]; icon: string; tint: string;
}

/** Balance targets: an on-level player in on-tier gear hits about 65% of the time,
 *  is hit about 50% of the time, and needs a steady trickle of food. */
const ROWS: Row[] = [
  { id: 'barrow_rat', name: 'Barrow Rat', zone: 'Greenmeadow', desc: 'Fat on grave offerings. A fair first fight.', level: 1, style: 'melee', ac: 9, hp: 16, toHit: 1, damage: dmg(1, 4), gc: [2, 8], icon: 'rat', tint: '#C9A28B',
    drops: [drop('beetle_shell', 0.4), drop('rough_hide', 0.15), drop('bitterleaf', 0.2)] },
  { id: 'thicket_boar', name: 'Thicket Boar', zone: 'Greenmeadow', desc: 'Charges first, never asks questions.', level: 5, style: 'melee', ac: 10, hp: 40, toHit: 2, damage: dmg(1, 8), gc: [5, 20], icon: 'boar', tint: '#B08968',
    drops: [drop('boar_tusk', 0.35), drop('rough_hide', 0.6), drop('hearth_bread', 0.2), drop('bitterleaf', 0.25)] },
  { id: 'hollow_poacher', name: 'Hollow Poacher', zone: 'Thistle Fen', desc: 'An outlaw archer. Close the distance with steel.', level: 10, style: 'ranged', ac: 12, hp: 70, toHit: 4, damage: dmg(1, 10, 1), gc: [15, 50], icon: 'hood', tint: '#7FB069',
    drops: [drop('bronze_arrows', 0.5, 5, 15), drop('hawk_feather', 0.35), drop('linen_bolt', 0.35, 1, 2), drop('ash_shortbow', 0.05), drop('silvermint', 0.25), drop('smoked_trout', 0.15)] },
  { id: 'bog_lurker', name: 'Bog Lurker', zone: 'Thistle Fen', desc: 'Waits under the peat with its mouth open.', level: 18, style: 'melee', ac: 13, hp: 110, toHit: 5, damage: dmg(2, 6, 2), gc: [25, 80], icon: 'lurker', tint: '#6A994E',
    drops: [drop('venom_sac', 0.5), drop('lurker_hide', 0.4), drop('silvermint', 0.35), drop('iron_ore', 0.2, 2, 5), drop('topaz', 0.04)] },
  { id: 'ember_wisp', name: 'Ember Wisp', zone: 'Cinder Slopes', desc: 'A drifting coal with opinions. Arrows put it out.', level: 25, style: 'magic', ac: 16, hp: 140, toHit: 7, damage: dmg(2, 8, 2), type: 'fire', gc: [40, 110], icon: 'wisp', tint: '#F28C38',
    drops: [drop('ember_ash', 0.5), drop('wispcloth', 0.4), drop('fine_ash', 0.6, 2, 6), drop('amberroot', 0.35), drop('topaz', 0.06)] },
  { id: 'stonehide_brute', name: 'Stonehide Brute', zone: 'Cinder Slopes', desc: 'Slow, heavy, and easily confused by spells.', level: 32, style: 'melee', ac: 18, hp: 180, toHit: 9, damage: dmg(3, 8, 2), gc: [70, 200], icon: 'brute', tint: '#B9C0C7',
    drops: [drop('cave_moss', 0.45), drop('iron_bar', 0.25, 1, 3), drop('coal', 0.4, 3, 8), drop('steel_bar', 0.15, 1, 2), drop('amberroot', 0.25), drop('venison_pie', 0.15), drop('moonstone', 0.03)] },
  { id: 'rift_stalker', name: 'Rift Stalker', zone: 'Dusk Hollow', desc: 'Spits bone needles from the dark. Only a practised hunter can pin one.', level: 40, style: 'ranged', ac: 21, hp: 250, toHit: 12, damage: dmg(3, 10, 2), bounty: 20, gc: [120, 320], icon: 'stalker', tint: '#B48EAD',
    drops: [drop('venom_sac', 0.45), drop('stalker_pelt', 0.4), drop('steel_arrows', 0.35, 10, 25), drop('sunpetal', 0.35), drop('moonstone', 0.05)] },
  { id: 'hollow_acolyte', name: 'Hollow Acolyte', zone: 'Dusk Hollow', desc: 'Chants at the broken monolith. Robes are no defence against arrows.', level: 48, style: 'magic', ac: 22, hp: 300, toHit: 12, damage: dmg(4, 8, 3), type: 'arcane', gc: [150, 400], icon: 'hood', tint: '#6F7FA8',
    drops: [drop('gloomweave', 0.4), drop('sunpetal', 0.4), drop('mithryl_bar', 0.2, 1, 2), drop('moonstone', 0.06)] },
  { id: 'ironclad_gargoyle', name: 'Ironclad Gargoyle', zone: 'Ember Foundry', desc: 'Foundry sentries that never got the order to stand down.', level: 58, style: 'melee', ac: 24, hp: 460, toHit: 13, damage: dmg(4, 10, 5), bounty: 45, gc: [300, 800], icon: 'gargoyle', tint: '#8E9AAF',
    drops: [drop('crimson_golem_core', 0.5), drop('adamantite_ore', 0.4, 2, 6), drop('adamantite_bar', 0.15, 1, 2), drop('runic_ore', 0.2, 1, 3), drop('bloodthorn', 0.3), drop('spiced_stew', 0.15), drop('ruby', 0.04)] },
  { id: 'rimebound_sentinel', name: 'Rimebound Sentinel', zone: 'Rime Shelf', desc: 'Armour full of frost and nothing else.', level: 66, style: 'magic', ac: 27, hp: 560, toHit: 17, damage: dmg(5, 8, 8), type: 'frost', gc: [400, 1000], icon: 'sentinel', tint: '#A8E4F5',
    drops: [drop('wyvern_scale', 0.45), drop('rimesilk', 0.4), drop('bloodthorn', 0.45), drop('cobalt_bar', 0.15, 1, 2), drop('ruby', 0.05)] },
  { id: 'veil_prowler', name: 'Veil Prowler', zone: 'Veilglass Observatory', desc: 'Hunts from the other side of the glass.', level: 74, style: 'ranged', ac: 29, hp: 700, toHit: 18, damage: dmg(5, 10, 8), bounty: 60, gc: [600, 1500], icon: 'stalker', tint: '#9D8DF1',
    drops: [drop('ground_bone', 0.45, 1, 2), drop('prowler_hide', 0.4), drop('cobalt_arrows', 0.3, 15, 30), drop('wyrmgrass', 0.3), drop('ruby', 0.06), drop('starlight_opal', 0.02)] },
  { id: 'abyssal_wyvern', name: 'Abyssal Wyvern', zone: 'Starfall Crater', desc: 'Its breath is cold enough to burn.', level: 84, style: 'magic', ac: 32, hp: 1000, toHit: 19, damage: dmg(6, 10, 8), type: 'frost', bounty: 75, gc: [1000, 2600], icon: 'wyvern', tint: '#56CFE1',
    drops: [drop('wyvern_scale', 0.5), drop('aether_ore', 0.35, 2, 5), drop('aetherium_bar', 0.12, 1, 2), drop('wyrmgrass', 0.4), drop('starlight_opal', 0.04), drop('wyrmfeast_platter', 0.1)] },
  { id: 'sunscar_colossus', name: 'Sunscar Colossus', zone: 'Starfall Crater', desc: 'A walking seam of sunforged_ore. Spells crack it open.', level: 92, style: 'melee', ac: 33, hp: 1400, toHit: 20, damage: dmg(6, 12, 9), bounty: 85, gc: [1800, 4200], icon: 'brute', tint: '#F5B942',
    drops: [drop('void_crystal', 0.5), drop('sunforged_ore', 0.35, 2, 5), drop('sunforged_bar', 0.1), drop('wyrmgrass', 0.35), drop('starlight_opal', 0.06)] },
];

export const MONSTERS: Record<MonsterId, CombatEntity> = {};
for (const r of ROWS) {
  MONSTERS[r.id] = { id: r.id, name: r.name, zone: r.zone, desc: r.desc, level: r.level, style: r.style, ac: r.ac, maxHp: r.hp, toHit: r.toHit,
    damage: r.damage, damageType: r.type ?? 'physical', attacks: 1, saves: saves(r.level, r.style), xp: Math.round(r.hp * xpPerHp(r.level)), bountyLevel: r.bounty ?? 1,
    bountyXp: Math.round(r.hp * bountyXpPerHp(r.level)), gc: r.gc, drops: r.drops, icon: r.icon, tint: r.tint, realm: LEGACY[r.id][0], family: LEGACY[r.id][1] };
}

// ------------------------------------------------------------------ bosses
MONSTERS.old_mossjaw = {
  realm: LEGACY.old_mossjaw[0], family: LEGACY.old_mossjaw[1],
  id: 'old_mossjaw', name: 'Old Mossjaw', zone: 'Thistle Fen', desc: 'The fen has one apex predator, and it has been eating adventurers since before the monoliths cracked.',
  level: 45, style: 'melee', ac: 21, maxHp: 2400, toHit: 12, damage: dmg(4, 8, 6), damageType: 'physical', attacks: 1,
  saves: { fortitude: 10, reflex: 4, will: 5 }, xp: Math.round(2400 * xpPerHp(45) * BOSS_XP), bountyLevel: 1, bountyXp: 0, gc: [2000, 4000], icon: 'lurker', tint: '#6A994E',
  drops: [drop('mossjaw_tusk', 0.15), drop('trophy_mossjaw', 1 / 40), drop('sunpetal', 1, 3, 8), drop('venom_sac', 1, 4, 10), drop('mithryl_bar', 0.5, 2, 5), drop('moonstone', 0.25), drop('venison_pie', 0.6, 2, 5)],
  boss: { title: 'the Bog Tyrant', trophy: 'trophy_mossjaw', recommended: 'Combat 45+, Antivenom & Ward Elixir, magic for advantage',
    phases: [
      { name: 'Wallowing', atHpPct: 100, text: 'Old Mossjaw heaves out of the peat.', style: 'melee', ac: 21, toHit: 12, damage: dmg(4, 8, 6), damageType: 'physical', attacks: 1,
        specials: [{ id: 'miasma', name: 'Miasma Belch', every: 5, telegraphTurns: 1, telegraph: 'Old Mossjaw swallows a lungful of marsh gas…', damage: dmg(12, 10, 140), damageType: 'poison', save: 'fortitude', dc: 18, halfOnSave: true }] },
      { name: 'Enraged', atHpPct: 50, text: 'Old Mossjaw bellows and thrashes — it attacks twice a turn!', style: 'melee', ac: 20, toHit: 13, damage: dmg(3, 8, 4), damageType: 'physical', attacks: 2,
        specials: [{ id: 'miasma2', name: 'Choking Miasma', every: 4, telegraphTurns: 1, telegraph: 'Green vapour boils between its teeth…', damage: dmg(14, 10, 220), damageType: 'poison', save: 'fortitude', dc: 19, halfOnSave: true }] },
    ] },
};

MONSTERS.korvax = {
  realm: LEGACY.korvax[0], family: LEGACY.korvax[1],
  id: 'korvax', name: 'Korvax', zone: 'Ember Foundry', desc: 'The foundry’s last warden, still stoking a furnace that melted its makers.',
  level: 75, style: 'melee', ac: 28, maxHp: 7000, toHit: 18, damage: dmg(6, 10, 10), damageType: 'physical', attacks: 1,
  saves: { fortitude: 15, reflex: 9, will: 11 }, xp: Math.round(7000 * xpPerHp(75) * BOSS_XP), bountyLevel: 1, bountyXp: 0, gc: [8000, 15000], icon: 'gargoyle', tint: '#F2683C',
  drops: [drop('molten_heart', 0.12), drop('trophy_korvax', 1 / 50), drop('aetherium_bar', 1, 2, 5), drop('sunforged_ore', 0.5, 3, 8), drop('bloodthorn', 1, 4, 10), drop('ruby', 0.3), drop('spiced_stew', 0.6, 3, 6)],
  boss: { title: 'the Molten Warden', trophy: 'trophy_korvax', recommended: 'Combat 85+, Dragonfire & Rift Shield, an Adamantite shield or better',
    phases: [
      { name: "Warden's Vigil", atHpPct: 100, text: 'Korvax raises a halberd of cooling slag.', style: 'melee', ac: 28, toHit: 18, damage: dmg(6, 10, 10), damageType: 'physical', attacks: 1,
        specials: [{ id: 'magma_wave', name: 'Magma Wave', every: 5, telegraphTurns: 1, telegraph: 'The floor glows white beneath Korvax…', damage: dmg(12, 12, 320), damageType: 'fire', save: 'reflex', dc: 25, halfOnSave: true,
          mitigations: [{ kind: 'shieldTier', min: 5, mult: 0.7, label: 'Adamantite+ shield' }] }] },
      { name: 'Molten Core', atHpPct: 66, text: 'Korvax’s chestplate splits. It starts throwing fire.', style: 'magic', ac: 27, toHit: 18, damage: dmg(4, 10, 8), damageType: 'fire', attacks: 2,
        specials: [{ id: 'slag_rain', name: 'Slag Rain', every: 4, telegraphTurns: 1, telegraph: 'Slag arcs high overhead…', damage: dmg(10, 12, 300), damageType: 'fire', save: 'reflex', dc: 26, halfOnSave: true,
          mitigations: [{ kind: 'shieldTier', min: 5, mult: 0.7, label: 'Adamantite+ shield' }] }] },
      { name: 'Meltdown', atHpPct: 25, text: 'The furnace inside Korvax runs away.', style: 'melee', ac: 25, toHit: 20, damage: dmg(8, 10, 12), damageType: 'physical', attacks: 1,
        specials: [{ id: 'cataclysm', name: 'Cataclysm', every: 6, telegraphTurns: 2, telegraph: 'Korvax draws every flame in the foundry into its core!', damage: dmg(20, 12, 700), damageType: 'fire', save: 'fortitude', dc: 28, halfOnSave: true,
          mitigations: [{ kind: 'shieldTier', min: 5, mult: 0.7, label: 'Adamantite+ shield' }] }] },
    ] },
};

MONSTERS.vespera = {
  realm: LEGACY.vespera[0], family: LEGACY.vespera[1],
  id: 'vespera', name: 'Vespera', zone: 'Veilglass Observatory', desc: 'She is not hostile. She is finishing a tapestry, and you are a loose thread.',
  level: 95, style: 'magic', ac: 33, maxHp: 14000, toHit: 21, damage: dmg(7, 10, 12), damageType: 'veil', attacks: 1,
  saves: { fortitude: 13, reflex: 15, will: 19 }, xp: Math.round(14000 * xpPerHp(95) * BOSS_XP), bountyLevel: 1, bountyXp: 0, gc: [20000, 40000], icon: 'weaver', tint: '#B48EF7',
  drops: [drop('veilsilk', 0.12), drop('trophy_vespera', 1 / 60), drop('sunforged_bar', 1, 2, 4), drop('wyrmgrass', 1, 5, 12), drop('starlight_opal', 0.4), drop('wyrmfeast_platter', 0.6, 3, 6)],
  boss: { title: 'Weaver of the Veil', trophy: 'trophy_vespera', recommended: 'Combat 100+, Dragonfire & Rift Shield, full Sunforged plate or ranged for advantage',
    phases: [
      { name: 'The Loom', atHpPct: 100, text: 'Threads of light pull taut around you.', style: 'magic', ac: 33, toHit: 21, damage: dmg(7, 10, 12), damageType: 'veil', attacks: 1,
        specials: [{ id: 'severing', name: 'Severing Thread', every: 5, telegraphTurns: 1, telegraph: 'Vespera plucks a single bright thread…', damage: dmg(14, 12, 450), damageType: 'veil', save: 'will', dc: 28, halfOnSave: true,
          mitigations: [{ kind: 'armorTier', min: 8, mult: 0.8, label: 'Full tier-8 armour' }] }] },
      { name: 'Unravelling', atHpPct: 60, text: 'The tapestry comes apart into a storm of needles.', style: 'ranged', ac: 32, toHit: 22, damage: dmg(5, 10, 8), damageType: 'physical', attacks: 2,
        specials: [{ id: 'web_hours', name: 'Web of Hours', every: 5, telegraphTurns: 1, telegraph: 'The air thickens with silk…', damage: dmg(10, 10, 380), damageType: 'veil', save: 'reflex', dc: 29, halfOnSave: true,
          inflicts: { buff: 'entangled', turns: 2 }, mitigations: [{ kind: 'armorTier', min: 8, mult: 0.8, label: 'Full tier-8 armour' }] }] },
      { name: 'Veil Torn', atHpPct: 25, text: 'Vespera stops weaving and looks straight at you.', style: 'magic', ac: 31, toHit: 23, damage: dmg(9, 10, 14), damageType: 'veil', attacks: 1,
        specials: [{ id: 'oblivion', name: 'Oblivion Weave', every: 6, telegraphTurns: 2, telegraph: 'Every thread in the room turns black!', damage: dmg(24, 12, 900), damageType: 'veil', save: 'will', dc: 31, halfOnSave: true,
          mitigations: [{ kind: 'armorTier', min: 8, mult: 0.8, label: 'Full tier-8 armour' }] }] },
    ] },
};

/* ============================================================================
 * The wider roster: every row of ROSTER and BOSS_ROWS (realms.ts) becomes a
 * CombatEntity from the level curve, its family and its realm.
 * ========================================================================== */
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
/** Dice whose average is as close as whole dice get to `avg`. */
function diceFor(avg: number, die: number): DiceBonus {
  const n = Math.max(1, Math.min(9, Math.round(avg * 0.72 / ((die + 1) / 2))));
  return dmg(n, die, Math.max(0, Math.round(avg - n * (die + 1) / 2)));
}
/** What each family carries, drawn from its realm's pool. Chances are the weights the kill roll uses. */
function lootFor(kind: LootKind, r: Realm, level: number, style: CombatStyle): DropEntry[] {
  const p = r.pool, q = 1 + Math.floor(level / 30);
  const stones = drop('blank_runestone', 0.4, 3 + Math.floor(level / 8), 8 + Math.floor(level / 5));
  switch (kind) {
    case 'beast': return [drop(p.reagent[0], 0.45), drop(p.hide, 0.4), drop(p.herb, 0.25), drop(p.food, 0.1)];
    case 'folk': return [drop(p.bar, 0.2, 1, q), drop(style === 'ranged' ? p.arrows : p.hide, 0.35, style === 'ranged' ? 8 : 1, style === 'ranged' ? 20 : 1), drop(p.cloth, 0.25), drop(p.food, 0.15), drop(p.gem, 0.04)];
    case 'caster': return [drop(p.cloth, 0.4), drop(p.herb, 0.35), stones, drop(p.rune, 0.25, 4, 10), drop(p.gem, 0.05)];
    case 'undead': return [drop(p.reagent[1], 0.4), drop(p.cloth, 0.3), drop(p.bar, 0.15, 1, q), drop(p.gem, 0.05)];
    case 'earth': return [drop(p.reagent[1], 0.4), drop(p.ore, 0.4, 2, 3 + q), drop(p.bar, 0.15, 1, q), drop(p.gem, 0.05)];
    case 'plant': return [drop(p.herb, 0.5, 1, 3), drop(p.log, 0.4, 2, 5), drop(p.reagent[0], 0.25)];
    default: return [drop(p.reagent[0], 0.45), drop(p.reagent[1], 0.2), drop(p.hide, 0.35), drop(p.ore, 0.25, 2, 3 + q), drop(p.gem, 0.06)];
  }
}
for (const realm of REALMS) for (const [name, level, st, fam, gate, type] of ROSTER[realm.id]) {
  const f = FAMILIES[fam], c = curve(level), style = STYLE[st], hp = Math.round(c[1] * f.hp / 5) * 5 || Math.round(c[1] * f.hp);
  const id = slug(name);
  MONSTERS[id] = { id, name, zone: realm.short, desc: `${f.blurb} the ${realm.short}.`, level, style, ac: Math.round(c[2]) + f.ac, maxHp: hp, toHit: Math.round(c[3]),
    damage: diceFor(c[4] * f.dmg, f.die), damageType: type ?? (f.elemental ? realm.element : 'physical'), attacks: 1,
    saves: { ...saves(level, style), [f.save]: Math.floor(level / 8) + 3 }, xp: Math.round(hp * xpPerHp(level)), bountyLevel: gate || 1, bountyXp: Math.round(hp * bountyXpPerHp(level)),
    gc: [Math.round(c[5]), Math.round(c[6])], drops: lootFor(f.loot, realm, level, style), icon: f.icon, tint: f.tint, realm: realm.id, family: fam };
}
for (const b of BOSS_ROWS) {
  const c = curve(level99(b.level)), realm = REALM[b.realm], playerHp = 10 * Math.min(99, b.level + 3), p = realm.pool;
  const phases = b.phases.map((ph, i) => {
    const sp = ph.special, avg = playerHp * sp.share, n = 10 + i * 2;
    const mitigations = sp.shieldTier ? [{ kind: 'shieldTier' as const, min: sp.shieldTier, mult: 0.7, label: `Tier ${sp.shieldTier}+ shield` }]
      : sp.armorTier ? [{ kind: 'armorTier' as const, min: sp.armorTier, mult: 0.8, label: `Full tier-${sp.armorTier} armour` }] : undefined;
    return { name: ph.name, atHpPct: ph.at, text: ph.text, style: STYLE[ph.style], ac: Math.round(c[2]) - Math.min(i, 2), toHit: Math.round(c[3]) + i, attacks: ph.attacks,
      damage: diceFor(c[4] * (ph.attacks === 2 ? 0.8 : 1.15), 10), damageType: ph.attacks === 2 || sp.type === 'physical' ? 'physical' as const : sp.type,
      specials: [{ id: slug(sp.name), name: sp.name, every: sp.every, telegraphTurns: sp.warn, telegraph: sp.telegraph, damage: dmg(n, 12, Math.max(0, Math.round(avg - n * 6.5))), damageType: sp.type, save: sp.save,
        dc: 12 + Math.floor(b.level / 6) + i, halfOnSave: true, mitigations, inflicts: sp.entangle ? { buff: 'entangled', turns: 2 } : undefined }] };
  });
  const first = phases[0];
  MONSTERS[b.id] = { id: b.id, name: b.name, zone: realm.short, desc: b.desc, level: b.level, style: first.style, ac: first.ac, maxHp: b.hp, toHit: first.toHit, damage: first.damage, damageType: first.damageType, attacks: 1,
    saves: { fortitude: 1 + Math.floor(b.level / 8), reflex: 1 + Math.floor(b.level / 9), will: 1 + Math.floor(b.level / 8), [FAMILIES[b.family].save]: 4 + Math.floor(b.level / 7) },
    xp: Math.round(b.hp * xpPerHp(b.level) * BOSS_XP), bountyLevel: 1, bountyXp: 0, gc: [Math.round(b.hp * 1.1), Math.round(b.hp * 2.3)], icon: b.icon, tint: b.tint, realm: b.realm, family: b.family,
    drops: [drop(b.trophy[0], 1 / 50), drop(p.bar, 1, 2, 5), drop(p.herb, 1, 4, 10), drop(p.reagent[0], 1, 3, 8), drop(p.ore, 0.5, 3, 8), drop(p.gem, 0.3), drop(p.food, 0.6, 2, 5)],
    boss: { title: b.title, trophy: b.trophy[0], recommended: b.recommended, phases, legendary: b.legendary } };
}
function level99(level: number) { return level; }
// Ranch: a seed of the realm's tier (3%), the two rarest seeds in the last three realms (1%), and unchecked young on the right creatures.
for (const m of Object.values(MONSTERS)) if (!m.boss) for (const [seed, chance] of REALM_SEEDS[REALMS.findIndex(r => r.id === m.realm)] ?? []) m.drops.push(drop(seed, chance));
for (const sp of SPECIES) for (const id of sp.from) MONSTERS[id]?.drops.push(drop(unchecked(sp.id), UNCHECKED_CHANCE));
// Treasure Trails: a creature drops the clue of its level band; bosses drop Elite clues, the two pinnacle bosses Master clues as well.
for (const m of Object.values(MONSTERS)) {
  if (m.boss) { m.drops.push(drop(clueId('elite'), CLUE_DROP.boss)); if (m.level >= 100) m.drops.push(drop(clueId('master'), CLUE_DROP.pinnacle)); }
  else m.drops.push(drop(clueId((TRAIL_TIERS.slice(0, 4).find(t => m.level >= t.band[0] && m.level < t.band[1]) ?? TRAIL_TIERS[3]).id), CLUE_DROP.creature));
}
// Every creature of a realm can carry its keepsake.
for (const m of Object.values(MONSTERS)) if (!m.boss) m.drops.push(drop(REALM[m.realm].keepsake[0], KEEPSAKE_CHANCE));

// ------------------------------------------------------------------ Phase 3 loot
/** Soul Charms by creature level; bosses drop a guaranteed handful. */
function charmDrops(level: number, boss: boolean): DropEntry[] {
  const tiers: [string, number][] = level < 20 ? [['verdant_charm', 0.6]]
    : level < 40 ? [['verdant_charm', 0.35], ['crimson_charm', 0.4]]
    : level < 60 ? [['crimson_charm', 0.4], ['azure_charm', 0.3]]
    : level < 80 ? [['crimson_charm', 0.2], ['azure_charm', 0.45], ['abyssal_charm', 0.1]]
    : [['azure_charm', 0.3], ['abyssal_charm', 0.4]];
  return tiers.map(([item, chance]) => (boss ? drop(item, 1, 14, 30) : drop(item, chance, 2, 5)));
}
/** Magical creatures shed Blank Runestones and a few finished runes. */
const RUNE_LOOT: Record<string, DropEntry[]> = {
  ember_wisp: [drop('blank_runestone', 0.4, 4, 10), drop('ember_rune', 0.3, 5, 15)],
  hollow_acolyte: [drop('blank_runestone', 0.4, 8, 16), drop('astral_rune', 0.25, 4, 10)],
  rimebound_sentinel: [drop('blank_runestone', 0.4, 10, 20), drop('rime_rune', 0.3, 8, 16), drop('veil_rune', 0.15, 3, 6)],
  abyssal_wyvern: [drop('blank_runestone', 0.4, 12, 25), drop('void_rune', 0.25, 4, 8)],
  korvax: [drop('ember_rune', 1, 30, 60), drop('sunfire_rune', 0.2, 3, 6)],
  vespera: [drop('void_rune', 1, 20, 40), drop('sunfire_rune', 0.5, 5, 10)],
};
for (const m of Object.values(MONSTERS)) m.drops.push(...charmDrops(m.level, !!m.boss), ...(RUNE_LOOT[m.id] ?? []));
// Apothecary secondaries that particular creatures carry: fletchers' feathers on archers and raptors, bone on the dead, and Prismatic Essence on every boss.
const CARRIED: Record<string, DropEntry[]> = {
  poacher_scout: [drop('hawk_feather', 0.4)], duskwood_ranger: [drop('hawk_feather', 0.45)], outlaw_cutpurse: [drop('hawk_feather', 0.2)], harpy_windcaller: [drop('hawk_feather', 0.5, 1, 2)], thunderbird: [drop('hawk_feather', 0.5, 2, 3)],
  grave_ghoul: [drop('ground_bone', 0.4)], barrow_wight: [drop('ground_bone', 0.4)], skeletal_centurion: [drop('ground_bone', 0.45, 1, 2)], flesh_golem: [drop('ground_bone', 0.3)],
  obsidian_drake: [drop('wyvern_scale', 0.3)], volcanic_wyvern: [drop('wyvern_scale', 0.4)],
};
for (const m of Object.values(MONSTERS)) { m.drops.push(...(CARRIED[m.id] ?? [])); if (m.boss) m.drops.push(drop('prismatic_essence', 0.25)); }
// Creatures carry herbs as they were picked: grimy, for the Apothecary to wash.
for (const m of Object.values(MONSTERS)) for (const d of m.drops) if (HERB_IDS.includes(d.item)) d.item = grimy(d.item);

export const MONSTER_LIST = Object.values(MONSTERS).sort((a, b) => a.level - b.level);
export const CREATURES = MONSTER_LIST.filter(m => !m.boss);
export const BOSSES = MONSTER_LIST.filter(m => m.boss);
export const REALM_CREATURES = (realm: string) => CREATURES.filter(m => m.realm === realm);
