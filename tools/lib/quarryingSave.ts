// Prints the saves tools/quarrying.mjs loads, with the numbers the engine gives for them, so the browser check compares the screen with the engine.
// Run with bun.
import { collectMods, newPlayer, XP_TABLE } from '../../src/engine/core';
import { mineEff, mineHit, ratesFor, startAction } from '../../src/engine/skilling';
import { serialize } from '../../src/engine/game';
import { ACTIONS } from '../../src/data/content';
const make = (winded: boolean) => {
  const s = newPlayer(1); s.aetherCache = true; s.skills.quarrying.xp = XP_TABLE[70]; s.toolbelt.pickaxe = 'runesteel_pickaxe'; s.runic = { tokens: 4, earned: 9, ticks: 0, rng: 5 }; (s as any).lastSeen = Date.now();
  const a = ACTIONS.mine_runic_ore, m = collectMods(s);
  if (winded) { startAction(s, a.id); s.stamina = 0; (s.activity as any).resting = true; (s.activity as any).dmg = Math.round(a.mine!.dur / 2); }
  return { save: serialize(s), swings: (a.mine!.dur / (mineHit(s, a, m) * mineEff(a, m))).toFixed(1), xpHr: ratesFor(s, a).xpHr, dur: a.mine!.dur };
};
console.log(JSON.stringify({ fresh: make(false), winded: make(true) }));
