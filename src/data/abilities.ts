import type { AbilityDefinition, AbilityId } from '../types';

/** D&D-flavoured abilities for the Revolution bar. Cantrips and low-level spells are free;
 *  the stronger Arcana spells spend crafted runes (Runecrafting) and wait when you have none.
 *  Each turn the engine fires the first usable Bonus Action and the first usable Action,
 *  left to right; with no Action ready it makes a basic attack, which builds 10 Focus. */
export const ABILITY_LIST: AbilityDefinition[] = [
  // ------------------------------------------------------------- any style
  { id: 'second_wind', name: 'Second Wind', style: 'any', slot: 'bonus', reqSkill: 'vitality', level: 10, cooldown: 20, focusCost: 0, useWhen: { hpBelowPct: 65 },
    effects: [{ kind: 'heal', pctMaxHp: 12, dice: { n: 1, d: 10 } }], desc: 'Below 65% HP: heal 1d10 + 12% of your maximum HP.', icon: 'heart' },

  // ----------------------------------------------------------------- melee
  { id: 'cleave', name: 'Cleave', style: 'melee', slot: 'action', reqSkill: 'vanguard', level: 5, cooldown: 3, focusCost: 15,
    effects: [{ kind: 'weaponAttack', attacks: 'all', extraWeaponDice: 1 }], desc: 'Attack with one extra weapon die on every swing.', icon: 'sword' },
  { id: 'shield_wall', name: 'Shield Wall', style: 'melee', slot: 'bonus', reqSkill: 'bulwark', level: 15, cooldown: 8, focusCost: 10, requires: 'shield',
    effects: [{ kind: 'buff', buff: 'shield_wall', turns: 3, target: 'self' }], desc: '+3 AC for 3 turns. Needs a shield.', icon: 'shield' },
  { id: 'reckless_strike', name: 'Reckless Strike', style: 'melee', slot: 'action', reqSkill: 'might', level: 20, cooldown: 4, focusCost: 10,
    effects: [{ kind: 'weaponAttack', attacks: 'all', advantage: true }, { kind: 'buff', buff: 'reckless', turns: 1, target: 'self' }],
    desc: 'Attack with advantage. The enemy has advantage against you this turn.', icon: 'chevrons' },
  { id: 'action_surge', name: 'Action Surge', style: 'melee', slot: 'bonus', reqSkill: 'vanguard', level: 30, cooldown: 15, focusCost: 30,
    effects: [{ kind: 'extraAction' }], desc: 'Take a second basic attack action this turn.', icon: 'd20' },
  { id: 'sundering_blow', name: 'Sundering Blow', style: 'melee', slot: 'action', reqSkill: 'might', level: 40, cooldown: 5, focusCost: 25,
    effects: [{ kind: 'weaponAttack', attacks: 'all', toHit: -2, extraWeaponDice: 2 }, { kind: 'buff', buff: 'sundered', turns: 3, target: 'enemy' }],
    desc: 'Heavy swings at −2 to hit with 2 extra weapon dice; the enemy loses 2 AC for 3 turns.', icon: 'hammer' },
  { id: 'executioners_arc', name: "Executioner's Arc", style: 'melee', slot: 'action', reqSkill: 'vanguard', level: 60, cooldown: 8, focusCost: 40,
    effects: [{ kind: 'weaponAttack', attacks: 'all', extraWeaponDice: 2, critOn: 17 }], desc: 'Attack with 2 extra weapon dice; these swings crit on 17–20.', icon: 'skull' },

  // ---------------------------------------------------------------- ranged
  { id: 'hunters_mark', name: "Hunter's Mark", style: 'ranged', slot: 'bonus', reqSkill: 'marksmanship', level: 5, cooldown: 8, focusCost: 10,
    effects: [{ kind: 'buff', buff: 'hunters_mark', turns: 5, target: 'self', diceScalePer: 45 }], desc: 'For 5 turns each hit deals +1d6 (another d6 per 45 Marksmanship levels).', icon: 'target' },
  { id: 'volley', name: 'Volley', style: 'ranged', slot: 'action', reqSkill: 'marksmanship', level: 15, cooldown: 3, focusCost: 15,
    effects: [{ kind: 'weaponAttack', attacks: 'all', extraAttacks: 1 }], desc: 'Loose one more arrow than usual this turn.', icon: 'arrow' },
  { id: 'piercing_shot', name: 'Piercing Shot', style: 'ranged', slot: 'action', reqSkill: 'marksmanship', level: 35, cooldown: 5, focusCost: 20,
    effects: [{ kind: 'weaponAttack', attacks: 'all', advantage: true, extraDice: { n: 1, d: 8 }, scalePer: 25 }], desc: 'Shoot with advantage; each hit deals +1d8 (another d8 per 25 Marksmanship levels).', icon: 'bow' },
  { id: 'deadeye', name: 'Deadeye', style: 'ranged', slot: 'bonus', reqSkill: 'marksmanship', level: 60, cooldown: 12, focusCost: 25,
    effects: [{ kind: 'buff', buff: 'deadeye', turns: 3, target: 'self' }], desc: '+2 to hit and crit on 18–20 for 3 turns.', icon: 'target' },

  // ----------------------------------------------------------------- magic
  { id: 'arcane_bolt', name: 'Arcane Bolt', style: 'magic', slot: 'action', reqSkill: 'arcana', level: 5, cooldown: 2, focusCost: 15,
    effects: [{ kind: 'autoHit', missiles: 2, missilePer: 15, dice: { n: 1, d: 4, bonus: 1 }, damageType: 'arcane' }], desc: 'Two unerring darts of 1d4+1 force (+1 dart per 15 Arcana levels). Never misses.', icon: 'sparkles' },
  { id: 'mage_ward', name: 'Mage Ward', style: 'magic', slot: 'bonus', reqSkill: 'arcana', level: 15, cooldown: 10, focusCost: 10,
    effects: [{ kind: 'buff', buff: 'mage_ward', turns: 4, target: 'self' }], desc: '+3 AC for 4 turns.', icon: 'shield' },
  { id: 'emberburst', name: 'Emberburst', style: 'magic', slot: 'action', reqSkill: 'arcana', level: 25, cooldown: 5, focusCost: 25, runes: [{ item: 'ember_rune', qty: 2 }],
    effects: [{ kind: 'save', save: 'reflex', dice: { n: 5, d: 6 }, scalePer: 10, scaleDice: 2, halfOnSave: true, damageType: 'fire' }], desc: 'The enemy makes a Reflex save against your spell DC or takes 5d6+ fire (half on a save).', icon: 'flame' },
  { id: 'tidal_mending', name: 'Tidal Mending', style: 'magic', slot: 'bonus', reqSkill: 'arcana', level: 35, cooldown: 10, focusCost: 15, runes: [{ item: 'tide_rune', qty: 2 }], useWhen: { hpBelowPct: 70 },
    effects: [{ kind: 'heal', pctMaxHp: 8, dice: { n: 2, d: 8 } }], desc: 'Below 70% HP: heal 2d8 + 8% of your maximum HP.', icon: 'heart' },
  { id: 'runic_surge', name: 'Runic Surge', style: 'magic', slot: 'bonus', reqSkill: 'arcana', level: 40, cooldown: 12, focusCost: 0, useWhen: { focusBelow: 60 },
    effects: [{ kind: 'focus', amount: 30 }], desc: 'Below 60 Focus: regain 30 Focus.', icon: 'rune' },
  { id: 'veil_lance', name: 'Veil Lance', style: 'magic', slot: 'action', reqSkill: 'arcana', level: 50, cooldown: 6, focusCost: 30, runes: [{ item: 'astral_rune', qty: 2 }],
    effects: [{ kind: 'spellAttack', dice: { n: 7, d: 8 }, scalePer: 10, advantage: true, damageType: 'veil' }], desc: 'A spell attack with advantage for 7d8+ veil damage.', icon: 'staff' },
  { id: 'void_chains', name: 'Void Chains', style: 'magic', slot: 'action', reqSkill: 'arcana', level: 75, cooldown: 8, focusCost: 30, runes: [{ item: 'void_rune', qty: 2 }],
    effects: [{ kind: 'save', save: 'will', dice: { n: 6, d: 8 }, scalePer: 10, scaleDice: 1, halfOnSave: true, damageType: 'veil' }, { kind: 'buff', buff: 'chained', turns: 2, target: 'enemy' }],
    desc: 'Will save or 6d8+ veil damage (half on a save). Either way the enemy is chained: one fewer attack on each of its next 2 turns.', icon: 'rune' },
  { id: 'sunfire_lance', name: 'Sunfire Lance', style: 'magic', slot: 'action', reqSkill: 'arcana', level: 88, cooldown: 6, focusCost: 35, runes: [{ item: 'sunfire_rune', qty: 1 }, { item: 'ember_rune', qty: 2 }],
    effects: [{ kind: 'spellAttack', dice: { n: 8, d: 10 }, scalePer: 10, advantage: true, damageType: 'radiant' }], desc: 'A spell attack with advantage for 8d10+ radiant damage.', icon: 'sparkles' },
];

export const ABILITIES = Object.fromEntries(ABILITY_LIST.map(a => [a.id, a])) as Record<AbilityId, AbilityDefinition>;
export const BAR_SLOTS = 6;
