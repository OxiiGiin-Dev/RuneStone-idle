/** V2: the manifest keys art by plain ids, so it depends on no game types. */
type SkillId = string;
type ArtItem = { id: string; icon: string; tier: number };
type ArtEntity = { id: string; family?: string };

/* ============================================================================
 * Art manifest: which picture, if any, each skill, item, creature, boss and
 * Sanctum workshop shows. Paths are relative to ART_ROOT, so the built site
 * works from any sub-path. Anything without an entry (or whose file fails to
 * load) shows its built-in icon.
 *
 * Items resolve in this order:
 *   1. ART.items[item.id]                  a picture of that one item
 *   2. ART.itemTiers[family][item.tier]    the family's picture for that tier (ore, bars, logs, fish, runes, potions, gear…)
 *   3. ART.itemFamilies[family]            the family's general picture
 *   4. the built-in icon
 * An item's family is its built-in glyph (`item.icon`): bar, ore, log, fish, flask, rune, sword…
 * Creatures resolve as ART.entities[id] → ART.entityFamilies[family] → built-in icon.
 *
 * The ART block below is written by `bun run art:sync` from the files under
 * public/assets/art/. To add or replace a picture: put the file there (or run
 * `bun run art:import`), then sync. docs/ART_PROMPTS.md lists every slot.
 * ========================================================================== */
export const ART_ROOT = './assets/art/';
/** Families large enough to get a picture per tier in the starter pack. Any family may have tier pictures. */
export const TIERED_FAMILIES = ['ore', 'bar', 'log', 'fish', 'cooked', 'rune', 'flask', 'leaf', 'gem', 'sword', 'bow', 'staff', 'helm', 'body', 'legs', 'shield', 'arrow'];
/** The wings that are not skills: their view headers and sidebar entries. */
export const WINGS = [
  { id: 'sanctum', icon: 'landmark', tint: '#D4AF37', subject: 'The Runic Sanctum: a fortress-stronghold on a crag, lit from within' },
  { id: 'skyport', icon: 'landmark', tint: '#BFE3FF', subject: 'The Astral Skyport: a skyship moored at a mast among clouds' },
  { id: 'codex', icon: 'scroll', tint: '#6FCF97', subject: 'The Codex: a great bound tome open on a lectern' },
  { id: 'trails', icon: 'casket', tint: '#D4AF37', subject: 'Treasure Trails: a sealed clue scroll beside a reward casket' },
  { id: 'exchange', icon: 'scales', tint: '#D4AF37', subject: 'The Astral Exchange: merchant’s scales heaped with gold crowns' },
];

export interface ArtManifest {
  skills: Partial<Record<SkillId, string>>;
  items: Record<string, string>;
  itemFamilies: Record<string, string>;
  itemTiers: Record<string, Record<number, string>>;
  entities: Record<string, string>;
  entityFamilies: Record<string, string>;
  /** Wide pictures (320×180) for boss cards, by boss id. */
  headers: Record<string, string>;
  /** Wide pictures (320×180) for Sanctum workshop cards, by building id. */
  sanctum: Record<string, string>;
  wings: Record<string, string>;
}

// <art:generated> written by `bun run art:sync`; do not edit by hand
export const ART: ArtManifest = {
  entities: {
    arachne: 'entities/arachne.webp',
    aurelion: 'entities/aurelion.webp',
    kaelen: 'entities/kaelen.webp',
    korvax: 'entities/korvax.webp',
    malakor: 'entities/malakor.webp',
    morgath: 'entities/morgath.webp',
    old_mossjaw: 'entities/old_mossjaw.webp',
    sylvara: 'entities/sylvara.webp',
    vespera: 'entities/vespera.webp',
    xylaroth: 'entities/xylaroth.webp',
  },
  entityFamilies: {
    aberration: 'entities/family/aberration.webp',
    beast: 'entities/family/beast.webp',
    caster: 'entities/family/caster.webp',
    celestial: 'entities/family/celestial.webp',
    construct: 'entities/family/construct.webp',
    demon: 'entities/family/demon.webp',
    dragon: 'entities/family/dragon.webp',
    elemental: 'entities/family/elemental.webp',
    folk: 'entities/family/folk.webp',
    giant: 'entities/family/giant.webp',
    plant: 'entities/family/plant.webp',
    undead: 'entities/family/undead.webp',
    vermin: 'entities/family/vermin.webp',
  },
  headers: {
    arachne: 'headers/arachne.webp',
    aurelion: 'headers/aurelion.webp',
    kaelen: 'headers/kaelen.webp',
    korvax: 'headers/korvax.webp',
    malakor: 'headers/malakor.webp',
    morgath: 'headers/morgath.webp',
    old_mossjaw: 'headers/old_mossjaw.webp',
    sylvara: 'headers/sylvara.webp',
    vespera: 'headers/vespera.webp',
    xylaroth: 'headers/xylaroth.webp',
  },
  itemFamilies: {
    amulet: 'items/family/amulet.webp',
    arrow: 'items/family/arrow.webp',
    augmentor: 'items/family/augmentor.webp',
    axe: 'items/family/axe.webp',
    bait: 'items/family/bait.webp',
    banner: 'items/family/banner.webp',
    bar: 'items/family/bar.webp',
    body: 'items/family/body.webp',
    bow: 'items/family/bow.webp',
    bull: 'items/family/bull.webp',
    cape: 'items/family/cape.webp',
    casket: 'items/family/casket.webp',
    cell: 'items/family/cell.webp',
    charm: 'items/family/charm.webp',
    cloth: 'items/family/cloth.webp',
    cog: 'items/family/cog.webp',
    cooked: 'items/family/cooked.webp',
    core: 'items/family/core.webp',
    feast: 'items/family/feast.webp',
    filament: 'items/family/filament.webp',
    fish: 'items/family/fish.webp',
    flame: 'items/family/flame.webp',
    flask: 'items/family/flask.webp',
    food: 'items/family/food.webp',
    gargoyle: 'items/family/gargoyle.webp',
    gem: 'items/family/gem.webp',
    harpoon: 'items/family/harpoon.webp',
    helm: 'items/family/helm.webp',
    hide: 'items/family/hide.webp',
    homunculus: 'items/family/homunculus.webp',
    hound: 'items/family/hound.webp',
    imp: 'items/family/imp.webp',
    junk: 'items/family/junk.webp',
    leaf: 'items/family/leaf.webp',
    legs: 'items/family/legs.webp',
    log: 'items/family/log.webp',
    mattock: 'items/family/mattock.webp',
    nest: 'items/family/nest.webp',
    ore: 'items/family/ore.webp',
    parts: 'items/family/parts.webp',
    pearl: 'items/family/pearl.webp',
    phoenix: 'items/family/phoenix.webp',
    pickaxe: 'items/family/pickaxe.webp',
    potion: 'items/family/potion.webp',
    pouch: 'items/family/pouch.webp',
    rat: 'items/family/rat.webp',
    reagent: 'items/family/reagent.webp',
    relic: 'items/family/relic.webp',
    ring: 'items/family/ring.webp',
    rod: 'items/family/rod.webp',
    rune: 'items/family/rune.webp',
    runestone: 'items/family/runestone.webp',
    sack: 'items/family/sack.webp',
    scroll: 'items/family/scroll.webp',
    shard: 'items/family/shard.webp',
    shield: 'items/family/shield.webp',
    siphon: 'items/family/siphon.webp',
    soil: 'items/family/soil.webp',
    sprite: 'items/family/sprite.webp',
    staff: 'items/family/staff.webp',
    stalker: 'items/family/stalker.webp',
    stone: 'items/family/stone.webp',
    sword: 'items/family/sword.webp',
    target: 'items/family/target.webp',
    trophy: 'items/family/trophy.webp',
    wardscroll: 'items/family/wardscroll.webp',
    wisp: 'items/family/wisp.webp',
    wolf: 'items/family/wolf.webp',
    wyvern: 'items/family/wyvern.webp',
  },
  items: {},
  itemTiers: {
    arrow: {
      1: 'items/tier/arrow_t1.webp',
      2: 'items/tier/arrow_t2.webp',
      3: 'items/tier/arrow_t3.webp',
      4: 'items/tier/arrow_t4.webp',
      5: 'items/tier/arrow_t5.webp',
      6: 'items/tier/arrow_t6.webp',
      7: 'items/tier/arrow_t7.webp',
      8: 'items/tier/arrow_t8.webp',
    },
    bar: {
      1: 'items/tier/bar_t1.webp',
      2: 'items/tier/bar_t2.webp',
      3: 'items/tier/bar_t3.webp',
      4: 'items/tier/bar_t4.webp',
      5: 'items/tier/bar_t5.webp',
      6: 'items/tier/bar_t6.webp',
      7: 'items/tier/bar_t7.webp',
      8: 'items/tier/bar_t8.webp',
    },
    body: {
      1: 'items/tier/body_t1.webp',
      2: 'items/tier/body_t2.webp',
      3: 'items/tier/body_t3.webp',
      4: 'items/tier/body_t4.webp',
      5: 'items/tier/body_t5.webp',
      6: 'items/tier/body_t6.webp',
      7: 'items/tier/body_t7.webp',
      8: 'items/tier/body_t8.webp',
    },
    bow: {
      1: 'items/tier/bow_t1.webp',
      2: 'items/tier/bow_t2.webp',
      3: 'items/tier/bow_t3.webp',
      4: 'items/tier/bow_t4.webp',
      5: 'items/tier/bow_t5.webp',
      6: 'items/tier/bow_t6.webp',
      7: 'items/tier/bow_t7.webp',
      8: 'items/tier/bow_t8.webp',
    },
    cooked: {
      1: 'items/tier/cooked_t1.webp',
      2: 'items/tier/cooked_t2.webp',
      3: 'items/tier/cooked_t3.webp',
      4: 'items/tier/cooked_t4.webp',
      5: 'items/tier/cooked_t5.webp',
      6: 'items/tier/cooked_t6.webp',
      7: 'items/tier/cooked_t7.webp',
      8: 'items/tier/cooked_t8.webp',
    },
    fish: {
      1: 'items/tier/fish_t1.webp',
      2: 'items/tier/fish_t2.webp',
      3: 'items/tier/fish_t3.webp',
      4: 'items/tier/fish_t4.webp',
      5: 'items/tier/fish_t5.webp',
      6: 'items/tier/fish_t6.webp',
      7: 'items/tier/fish_t7.webp',
      8: 'items/tier/fish_t8.webp',
    },
    flask: {
      1: 'items/tier/flask_t1.webp',
      2: 'items/tier/flask_t2.webp',
      3: 'items/tier/flask_t3.webp',
      5: 'items/tier/flask_t5.webp',
      6: 'items/tier/flask_t6.webp',
      8: 'items/tier/flask_t8.webp',
    },
    gem: {
      1: 'items/tier/gem_t1.webp',
      2: 'items/tier/gem_t2.webp',
      3: 'items/tier/gem_t3.webp',
      4: 'items/tier/gem_t4.webp',
      5: 'items/tier/gem_t5.webp',
      6: 'items/tier/gem_t6.webp',
      7: 'items/tier/gem_t7.webp',
      8: 'items/tier/gem_t8.webp',
    },
    helm: {
      1: 'items/tier/helm_t1.webp',
      2: 'items/tier/helm_t2.webp',
      3: 'items/tier/helm_t3.webp',
      4: 'items/tier/helm_t4.webp',
      5: 'items/tier/helm_t5.webp',
      6: 'items/tier/helm_t6.webp',
      7: 'items/tier/helm_t7.webp',
      8: 'items/tier/helm_t8.webp',
    },
    leaf: {
      1: 'items/tier/leaf_t1.webp',
      2: 'items/tier/leaf_t2.webp',
      3: 'items/tier/leaf_t3.webp',
      4: 'items/tier/leaf_t4.webp',
      5: 'items/tier/leaf_t5.webp',
      6: 'items/tier/leaf_t6.webp',
      7: 'items/tier/leaf_t7.webp',
      8: 'items/tier/leaf_t8.webp',
    },
    legs: {
      1: 'items/tier/legs_t1.webp',
      2: 'items/tier/legs_t2.webp',
      3: 'items/tier/legs_t3.webp',
      4: 'items/tier/legs_t4.webp',
      5: 'items/tier/legs_t5.webp',
      6: 'items/tier/legs_t6.webp',
      7: 'items/tier/legs_t7.webp',
      8: 'items/tier/legs_t8.webp',
    },
    log: {
      1: 'items/tier/log_t1.webp',
      2: 'items/tier/log_t2.webp',
      3: 'items/tier/log_t3.webp',
      4: 'items/tier/log_t4.webp',
      5: 'items/tier/log_t5.webp',
      6: 'items/tier/log_t6.webp',
      7: 'items/tier/log_t7.webp',
    },
    ore: {
      1: 'items/tier/ore_t1.webp',
      2: 'items/tier/ore_t2.webp',
      3: 'items/tier/ore_t3.webp',
      4: 'items/tier/ore_t4.webp',
      5: 'items/tier/ore_t5.webp',
      6: 'items/tier/ore_t6.webp',
      7: 'items/tier/ore_t7.webp',
      8: 'items/tier/ore_t8.webp',
    },
    rune: {
      1: 'items/tier/rune_t1.webp',
      2: 'items/tier/rune_t2.webp',
      3: 'items/tier/rune_t3.webp',
      4: 'items/tier/rune_t4.webp',
      5: 'items/tier/rune_t5.webp',
      6: 'items/tier/rune_t6.webp',
      7: 'items/tier/rune_t7.webp',
      8: 'items/tier/rune_t8.webp',
    },
    shield: {
      1: 'items/tier/shield_t1.webp',
      2: 'items/tier/shield_t2.webp',
      3: 'items/tier/shield_t3.webp',
      4: 'items/tier/shield_t4.webp',
      5: 'items/tier/shield_t5.webp',
      6: 'items/tier/shield_t6.webp',
      7: 'items/tier/shield_t7.webp',
      8: 'items/tier/shield_t8.webp',
    },
    staff: {
      1: 'items/tier/staff_t1.webp',
      2: 'items/tier/staff_t2.webp',
      3: 'items/tier/staff_t3.webp',
      4: 'items/tier/staff_t4.webp',
      5: 'items/tier/staff_t5.webp',
      6: 'items/tier/staff_t6.webp',
      7: 'items/tier/staff_t7.webp',
      8: 'items/tier/staff_t8.webp',
    },
    sword: {
      1: 'items/tier/sword_t1.webp',
      2: 'items/tier/sword_t2.webp',
      3: 'items/tier/sword_t3.webp',
      4: 'items/tier/sword_t4.webp',
      5: 'items/tier/sword_t5.webp',
      6: 'items/tier/sword_t6.webp',
      7: 'items/tier/sword_t7.webp',
      8: 'items/tier/sword_t8.webp',
    },
  },
  sanctum: {
    dockyard: 'sanctum/dockyard.webp',
    hall: 'sanctum/hall.webp',
    kitchen: 'sanctum/kitchen.webp',
    menagerie: 'sanctum/menagerie.webp',
    observatory: 'sanctum/observatory.webp',
    smithy: 'sanctum/smithy.webp',
    soul: 'sanctum/soul.webp',
    terraces: 'sanctum/terraces.webp',
    timber: 'sanctum/timber.webp',
    vault: 'sanctum/vault.webp',
    war: 'sanctum/war.webp',
  },
  skills: {
    aethertech: 'skills/aethertech.webp',
    angling: 'skills/angling.webp',
    apothecary: 'skills/apothecary.webp',
    arcana: 'skills/arcana.webp',
    artificing: 'skills/artificing.webp',
    bounty: 'skills/bounty.webp',
    bulwark: 'skills/bulwark.webp',
    farming: 'skills/farming.webp',
    forestry: 'skills/forestry.webp',
    forging: 'skills/forging.webp',
    marksmanship: 'skills/marksmanship.webp',
    might: 'skills/might.webp',
    provisioning: 'skills/provisioning.webp',
    pyromancy: 'skills/pyromancy.webp',
    quarrying: 'skills/quarrying.webp',
    relicLore: 'skills/relicLore.webp',
    runecrafting: 'skills/runecrafting.webp',
    soulbinding: 'skills/soulbinding.webp',
    vanguard: 'skills/vanguard.webp',
    vitality: 'skills/vitality.webp',
  },
  wings: {
    codex: 'wings/codex.webp',
    exchange: 'wings/exchange.webp',
    sanctum: 'wings/sanctum.webp',
    skyport: 'wings/skyport.webp',
    trails: 'wings/trails.webp',
  },
};
// </art:generated>

const url = (rel: string | undefined | null) => (rel ? ART_ROOT + rel : null);
export const skillArt = (id: SkillId) => url(ART.skills[id]);
export const itemArt = (it: ArtItem) => url(ART.items[it.id] ?? ART.itemTiers[it.icon]?.[it.tier] ?? ART.itemFamilies[it.icon]);
export const entityArt = (m: ArtEntity) => url(ART.entities[m.id] ?? (m.family ? ART.entityFamilies[m.family] : undefined));
export const headerArt = (bossId: string) => url(ART.headers[bossId]);
export const sanctumArt = (buildingId: string) => url(ART.sanctum[buildingId]);
export const wingArt = (id: string) => url(ART.wings[id]);
/** Every path in the manifest, for the checks. */
export const allArt = (): string[] => [...Object.values(ART.skills) as string[], ...Object.values(ART.items), ...Object.values(ART.itemFamilies), ...Object.values(ART.itemTiers).flatMap(t => Object.values(t)),
  ...Object.values(ART.entities), ...Object.values(ART.entityFamilies), ...Object.values(ART.headers), ...Object.values(ART.sanctum), ...Object.values(ART.wings)];
