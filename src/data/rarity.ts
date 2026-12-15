/**
 * Tier and rarity framing for item, gear and boss art.
 *
 * Two ladders meet in one set of border frames. Ordinary goods climb by tier; a handful of things are rare whatever
 * their tier (keepsakes, boss parts, Fortunate gear, restored relics), and a few sit at the top (boss trophies,
 * First-Age relics, Prismatic Dyes, Superior fleet gear). Augmented gear is always shown in the top frame.
 *
 * Pure data: no state is read here and nothing is saved. The colours themselves live in the CSS (`.fr-*`).
 */
import type { ItemDefinition } from '../types';
import { BOSSES } from './monsters';
import { BOSS_PARTS } from './pace';
import { REALMS } from './realms';
import { FORTUNATE, MEGA_IDS } from './trails';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'pinnacle' | 'mythic' | 'trophy';
/** Border frames, plainest first. `FRAMES.indexOf` is the rank used when two rules compete. */
export const FRAMES = ['slate', 'verdigris', 'bronze', 'cyan', 'gold', 'pinnacle', 'mythic'] as const;
export type Frame = typeof FRAMES[number];

export const RARITY_NAME: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', pinnacle: 'Pinnacle', mythic: 'Mythic', trophy: 'Boss Trophy' };
/** The palette, for the style guide and the tests. Low-opacity tints are written as the CSS uses them. */
export const FRAME_TINT: Record<Frame, string> = {
  slate: '#334155', verdigris: '#2E6F5E', bronze: '#8C6239', cyan: 'rgba(56, 189, 248, .42)', gold: 'rgba(212, 175, 55, .5)',
  pinnacle: 'rgba(212, 175, 55, .82)', mythic: 'rgba(212, 175, 55, .8) + rgba(168, 85, 247, .38)',
};

const TROPHIES = new Set(BOSSES.map(b => b.boss!.trophy));
const MYTHIC = new Set(MEGA_IDS);
const RARE = new Set<string>([...BOSS_PARTS, ...FORTUNATE.map(f => f.id), ...REALMS.flatMap(r => [r.keepsake[0], r.superior[0]])]);

type Framed = Pick<ItemDefinition, 'id' | 'tier' | 'category' | 'icon' | 'equip'>;

export function rarityOf(it: Framed): Rarity {
  if (TROPHIES.has(it.id)) return 'trophy';
  if (MYTHIC.has(it.id) || (it.id.startsWith('superior_') && !!it.equip)) return 'mythic';
  if (it.tier >= 8) return 'pinnacle';
  if (RARE.has(it.id) || (it.category === 'relic' && it.icon === 'relic' && !it.id.startsWith('damaged_'))) return 'rare';
  return it.tier >= 5 ? 'rare' : it.tier >= 3 ? 'uncommon' : 'common';
}

const TIER_FRAME: Frame[] = ['slate', 'slate', 'slate', 'verdigris', 'bronze', 'cyan', 'cyan', 'gold', 'pinnacle'];
const RARITY_FLOOR: Record<Rarity, Frame> = { common: 'slate', uncommon: 'verdigris', rare: 'cyan', pinnacle: 'pinnacle', mythic: 'mythic', trophy: 'pinnacle' };

/** The frame an item is drawn in. `augmented` lifts any gear to the top frame; a dye never changes the frame, only adds a badge. */
export function frameOf(it: Framed, augmented = false): Frame {
  if (augmented) return 'mythic';
  const byTier = TIER_FRAME[Math.max(0, Math.min(8, Math.floor(it.tier)))], floor = RARITY_FLOOR[rarityOf(it)];
  return FRAMES.indexOf(floor) > FRAMES.indexOf(byTier) ? floor : byTier;
}
/** True for things that are rare in themselves (drops, trophies, trail rewards), not merely high in tier. */
export const isSpecial = (it: Framed) => TROPHIES.has(it.id) || MYTHIC.has(it.id) || RARE.has(it.id) || (it.id.startsWith('superior_') && !!it.equip) || (it.category === 'relic' && it.icon === 'relic' && !it.id.startsWith('damaged_'));
const BAND = ['Low tier', 'Low tier', 'Low tier', 'Mid tier', 'Mid tier', 'High tier', 'High tier', 'High tier', 'Pinnacle'];
/** The word on an inspection card. Ordinary goods are named by tier band (a tier 6 stew is high tier, not "rare");
 *  things that are rare in themselves carry their rarity, and the four First-Age relics their own name. */
export const rarityLabel = (it: Framed) => (it.id.startsWith('first_age_') ? 'First-Age' : isSpecial(it) ? RARITY_NAME[rarityOf(it)] : BAND[Math.max(0, Math.min(8, Math.floor(it.tier)))]);
