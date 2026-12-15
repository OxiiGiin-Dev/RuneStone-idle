import type { PlayerState, StatMods } from '../types';

/* ============================================================================
 * Treasure Trails: clue tiers, casket tables, Fortunate items, mega-rares and
 * the Trail Point shop. Steps themselves are rolled by engine/trails.ts from
 * the action, item and monster registries, so they always name real targets.
 * ========================================================================== */
export interface TrailTier { id: string; name: string; steps: [number, number]; band: [number, number]; gear: [number, number]; slots: [number, number]; mega: number; points: number; kills: number; actions: number; gc: number; tint: string }
/** `band` is the level range of creatures and methods a tier draws on (and drops from); `mega` is the chance per casket slot. */
export const TRAIL_TIERS: TrailTier[] = [
  { id: 'easy', name: 'Easy', steps: [2, 3], band: [1, 25], gear: [1, 2], slots: [3, 3], mega: 1 / 5000, points: 2, kills: 8, actions: 20, gc: 500, tint: '#8FD694' },
  { id: 'medium', name: 'Medium', steps: [3, 4], band: [25, 55], gear: [3, 4], slots: [3, 4], mega: 1 / 4000, points: 4, kills: 12, actions: 30, gc: 3000, tint: '#5FA8D3' },
  { id: 'hard', name: 'Hard', steps: [4, 5], band: [55, 85], gear: [5, 6], slots: [4, 5], mega: 1 / 3000, points: 7, kills: 15, actions: 40, gc: 15000, tint: '#B48EAD' },
  { id: 'elite', name: 'Elite', steps: [5, 6], band: [85, 115], gear: [7, 8], slots: [5, 6], mega: 1 / 2000, points: 11, kills: 20, actions: 50, gc: 60000, tint: '#F5B942' },
  { id: 'master', name: 'Master', steps: [6, 7], band: [60, 115], gear: [6, 8], slots: [6, 6], mega: 1 / 1000, points: 16, kills: 25, actions: 60, gc: 150000, tint: '#E5484D' },
];
export const TIER_INDEX: Record<string, number> = Object.fromEntries(TRAIL_TIERS.map((t, i) => [t.id, i]));
export const clueId = (tier: string) => 'clue_' + tier, casketId = (tier: string) => 'casket_' + tier;
export const CLUE_CAP = 25, CLUE_CAP_SATCHEL = 50;
/** Drop chances: a creature in the tier's band, a gathering action in it, a boss (Elite), a pinnacle boss (Master), a finished bounty (Hard). */
export const CLUE_DROP = { creature: 1 / 60, gather: 1 / 400, boss: 1 / 5, pinnacle: 1 / 20, bounty: 0.15, nest: 0.1, casket: 0.1 };
export const FORTUNATE_CHANCE = 0.12, SKIP_CHANCE = 0.08, SIGNET_DOUBLE = 0.1;

const METAL = ['Bronze', 'Steel', 'Adamantite', 'Aetherium', 'Sunforged'];
const PIECES = ['Trimmed % Helm', 'Trimmed % Plate', 'Gilded % Helm', 'Gilded % Plate', '% Cavalier Hat', '% Heraldic Banner'];
/** Thirty Fortunate items, six per tier (Master caskets draw on all of them). They cannot be sold: they are logged, kept, or broken down for Fortunate Components. */
export const FORTUNATE: { id: string; name: string; tier: number }[] = TRAIL_TIERS.flatMap((_t, i) => PIECES.map((p, k) => ({ id: `fortunate_${i}_${k}`, name: p.replace('%', i === 4 ? 'Celestial' : METAL[i]), tier: i })));
export const MEGA: { id: string; name: string; desc: string }[] = [
  ...['Helm', 'Platebody', 'Robe', 'Cloak'].map(p => ({ id: 'first_age_' + p.toLowerCase(), name: 'First-Age ' + p, desc: 'First-Age relic. While it is in your vault: +1.25% XP in every skill (5% for all four).' })),
  ...['Shadow', 'Aurora', 'Blood', 'Sunfire'].map(d => ({ id: d.toLowerCase() + '_dye', name: d + ' Dye', desc: 'Prismatic Dye. Apply it to a worn tier 8 weapon for a glowing badge and +1 to its d20 attack rolls, for good.' })),
  { id: 'archon_signet', name: "Archon's Signet Ring", desc: 'While it is in your vault: 10% chance a Reward Casket rolls twice, and +10% rare drops everywhere.' },
];
export const MEGA_IDS = MEGA.map(m => m.id);
export const FIRST_AGE_XP = 1.25;
/** Passive sigils made at the Aethertech Workbench from Fortunate Components. They work from the vault. */
export const SIGILS = [{ id: 'fortune_sigil', name: 'Sigil of Fortune', parts: 40, desc: '+10% rare drops in combat and skilling while it is in your vault.' }, { id: 'grace_sigil', name: 'Sigil of Grace', parts: 60, desc: '+4% gathering speed while it is in your vault.' }];
export const OUTFIT = ['Globetrotter Hat', 'Globetrotter Jacket', 'Globetrotter Trousers', 'Globetrotter Boots', 'Globetrotter Pack'];
export interface TrailWare { id: string; name: string; desc: string; points: number; repeat?: boolean }
export const TRAIL_SHOP: TrailWare[] = [
  { id: 'satchel', name: 'Clue Carrier Satchel', desc: 'Hold 50 sealed clues of each tier, and finished steps are claimed for you (also while away).', points: 40 },
  { id: 'converter', name: 'Tier Converter', desc: 'Turn a sealed clue into one of the tier below, as often as you like.', points: 25 },
  { id: 'outfit', name: 'Globetrotter piece', desc: 'Each of the five pieces adds 5% to skip a step outright (25% for the set). Any piece lets you re-roll one step per clue.', points: 30, repeat: true },
  { id: 'ticket', name: 'Puzzle Skip Ticket', desc: 'Solves a Rune Sequence Lock on the spot.', points: 10, repeat: true },
];
export const RUNE_KEYS = ['Ember', 'Tide', 'Gale', 'Terra', 'Rime'];

const has = (s: PlayerState, id: string) => (s.vault[id] ?? 0) > 0;
export function trailMods(s: PlayerState): StatMods {
  const out: StatMods = {};
  const fa = MEGA_IDS.filter(id => id.startsWith('first_age') && has(s, id)).length;
  if (fa) out.xpPct = fa * FIRST_AGE_XP;
  if (has(s, 'grace_sigil')) out.gatherSpeedPct = 4;
  const w = s.equipment.weapon;
  if (w && s.trails.dye[w]) out.toHit = 1;
  return out;
}
/** Rare-drop luck from the Sigil of Fortune and the Archon's Signet. */
export const trailRare = (s: PlayerState) => (has(s, 'fortune_sigil') ? 1.1 : 1) * (has(s, 'archon_signet') ? 1.1 : 1);
