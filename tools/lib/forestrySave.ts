// Prints the saves tools/forestry.mjs loads: the strongest Forestry stack (Sanctum tier 5, everything, Haste) with and without a tempered hatchet,
// and the bonus the game applies to each. Run with bun.
import { bench } from '../balance/bench';
import { collectMods } from '../../src/engine/core';
import { chopBonusApplied } from '../../src/engine/skilling';
import { serialize } from '../../src/engine/game';
import { ACTIONS } from '../../src/data/content';
const make = (tempered: boolean) => { const s = bench('forestry', 99, 'full', { sanctum: 5, draught: 'artisans_haste', tempered }); s.aetherCache = true; s.activity = null; (s as any).lastSeen = Date.now();
  return { save: serialize(s), applied: chopBonusApplied(s, ACTIONS.chop_ash, collectMods(s)) }; };
console.log(JSON.stringify({ plain: make(false), tempered: make(true) }));
