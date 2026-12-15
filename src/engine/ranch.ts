import type { ItemId, PlayerState } from '../types';
import { ITEMS } from '../data/content';
import { BEANS, BLIGHT, BREED_CHANCE, COMPOST, GREENFINGER, grimy, HERB_IDS, PEN_ROOM, plotsAt, PRODUCE_HOURS, RANCH_SHOP, RANCH_STARTER, SEED, SPEC, totemOn, TROUGH_CAP, unchecked, PLOTS } from '../data/ranch';
import type { Diet } from '../data/ranch';
import { fx } from '../data/sanctum';
import { addItem, addXp, count, hasBuff, lvl, rand, randInt, removeItem, toast } from './core';

/* Ranch engine. Everything is advanced by ranchPeriod(), one call per six minutes of the Sanctum clock, with the seeded RNG. */
const PERIOD = 600;
type Animal = PlayerState['ranch']['pens'][number]['animals'][number];
export const growTicks = (seedId: string) => SEED[seedId].minutes * 100;
export const stageTicks = (a: Animal) => SPEC[a.sp].hours * 6000 * (a.traits.includes('sturdy') ? 0.8 : 1);
export const ripe = (p: PlayerState['ranch']['plots'][number]) => !!p && p.t >= growTicks(p.seed);
/** Chance that an uncomposted crop in plot `i` blights. */
export const blightChance = (i: number) => (PLOTS[i]?.immune ? 0 : Math.max(0, BLIGHT - (PLOTS[i]?.blight ?? 0)));
/** Keep the plot list as long as the Farming level allows and the pen list as long as the Menagerie allows. Nothing already planted or housed is ever dropped, and a plot once opened stays open. */
export function sizeRanch(s: PlayerState) {
  const r = s.ranch;
  while (r.plots.length < plotsAt(lvl(s, 'farming'))) r.plots.push(null);
  while (r.pens.length < fx(s, 'pens')) r.pens.push({ animals: [], trough: 0, out: 0, born: 0 });
}
export function grantRanchStarter(s: PlayerState): boolean {
  if (s.ranch.starter) return false;
  s.ranch.starter = true;
  for (const [id, n] of RANCH_STARTER) addItem(s, id, n);
  return true;
}
const eats = (a: Animal) => (1 + SPEC[a.sp].size) * (a.traits.includes('gluttonous') ? 1.5 : 1);     // trough units an hour
export function ranchPeriod(s: PlayerState) {
  const r = s.ranch;
  const grow = PERIOD * (1 + (fx(s, 'growth') + (lvl(s, 'farming') >= GREENFINGER ? 10 : 0)) / 100);   // the Terraces and a level-90 gardener hurry crops along
  if (r.plots.length < plotsAt(lvl(s, 'farming'))) sizeRanch(s);
  for (const p of r.plots) if (p && p.t < growTicks(p.seed)) p.t = Math.min(growTicks(p.seed), p.t + grow);
  const thrift = r.perks.auto_feeder ? 0.5 : 1;
  for (const pen of r.pens) {
    for (const a of pen.animals) {
      const need = eats(a) * thrift / 10;
      if (pen.trough < need) continue;                         // an empty trough: no growth, no produce, no harm
      pen.trough -= need;
      if (a.stage < 3) { a.t += PERIOD; if (a.t >= stageTicks(a)) { a.t = 0; a.stage++; } }
      if (a.stage >= 2) pen.out += (a.traits.includes('gluttonous') ? 1.25 : 1) / (PRODUCE_HOURS * 10);
    }
    // Two grown creatures of a kind, fed, with room in the pen: a chance of young.
    const grown = pen.animals.filter(a => a.stage >= 2);
    if (pen.animals.length >= PEN_ROOM || grown.length < 2 || pen.trough <= 0) continue;
    const pair = grown.find(a => grown.some(b => b !== a && b.sp === a.sp));
    if (!pair) continue;
    const mate = grown.find(b => b !== pair && b.sp === pair.sp)!;
    const chance = BREED_CHANCE * (r.perks.breeding_charm ? 2 : 1) * (pair.traits.includes('radiant') || mate.traits.includes('radiant') ? 2 : 1);
    if (rand(s) >= chance) continue;
    const traits: string[] = [];
    for (const t of ['gluttonous', 'radiant', 'sturdy']) if (rand(s) < (pair.traits.includes(t) || mate.traits.includes(t) ? 0.5 : 0.08)) traits.push(t);
    if (rand(s) < (pair.traits.includes('chromatic') || mate.traits.includes('chromatic') ? 0.25 : 0.03)) { traits.push('chromatic'); s.log['chroma:' + pair.sp] = 1; toast('gold', `A Chromatic ${SPEC[pair.sp].name} has been born on the Ranch`, SPEC[pair.sp].icon); }
    pen.animals.push({ sp: pair.sp, stage: 0, t: 0, traits });
    pen.born++;
  }
}
/** Produce or young waiting in the pens. Ripe crops are announced on the Farming skill instead. */
export const ranchReady = (s: PlayerState) => s.ranch.pens.some(p => p.out >= 1 || p.born > 0);

// ------------------------------------------------------------ commands
export function plant(s: PlayerState, i: number, seedId: string): string | null {
  const sd = SEED[seedId];
  if (!sd || i < 0 || i >= s.ranch.plots.length) return 'No such plot';
  if (s.ranch.plots[i]) return 'That plot is already planted';
  if (lvl(s, 'farming') < sd.level) return `Needs Farming ${sd.level}`;
  if (!removeItem(s, seedId, 1)) return `No ${sd.name} in the vault`;
  s.ranch.plots[i] = { seed: seedId, t: 0, compost: 0 };
  return null;
}
export function compost(s: PlayerState, i: number, kind: number): string | null {
  const p = s.ranch.plots[i], c = COMPOST[kind];
  if (!p || !c?.id) return 'Plant something first';
  if (p.compost >= kind) return 'That plot is already composted';
  if (!removeItem(s, c.id, 1)) return `No ${c.name} in the vault`;
  p.compost = kind;
  return null;
}
export function harvest(s: PlayerState, i: number): boolean {
  const p = s.ranch.plots[i];
  if (!ripe(p)) return false;
  const sd = SEED[p!.seed];
  const plot = PLOTS[i] ?? PLOTS[0], dung = COMPOST[p!.compost];
  let n = randInt(s, sd.qty[0], sd.qty[1]) * plot.yield * (1 + dung.yield) * (totemOn(s, 'beetle') ? 1.1 : 1) * (1 + fx(s, 'cropYield') / 100);
  // Blight takes half an uncomposted crop. Later plots resist it, the last is immune, and so is a level-90 gardener.
  if (!p!.compost && !plot.immune && lvl(s, 'farming') < GREENFINGER && rand(s) < blightChance(i)) n /= 2;
  addItem(s, HERB_IDS.includes(sd.crop) ? grimy(sd.crop) : sd.crop, Math.max(1, Math.round(n)));   // herbs come up grimy
  if (rand(s) < sd.essence) addItem(s, 'botanical_essence', 1);
  if (sd.spice) addItem(s, 'ember_spice', sd.spice);
  if (s.ranch.perks.seed_saver && rand(s) < 0.35) addItem(s, sd.id, 1);
  if (plot.seedReturn && rand(s) < plot.seedReturn) addItem(s, sd.id, 1);
  addXp(s, 'farming', sd.xp * (1 + dung.xp));
  s.ranch.plots[i] = null;
  return true;
}
export const harvestAll = (s: PlayerState) => s.ranch.plots.reduce((n, _p, i) => n + (harvest(s, i) ? 1 : 0), 0);
export function house(s: PlayerState, pen: number, sp: string): string | null {
  const p = s.ranch.pens[pen], def = SPEC[sp];
  if (!p || !def) return 'No such pen';
  if (def.size > pen) return `A ${def.name} needs a ${['Small', 'Medium', 'Large'][def.size]} Pen`;
  if (p.animals.length >= PEN_ROOM) return 'That pen is full';
  if (!removeItem(s, unchecked(sp), 1)) return `No ${def.baby} in the vault`;
  p.animals.push({ sp, stage: 0, t: 0, traits: rand(s) < 0.15 ? ['sturdy'] : [] });
  return null;
}
const FOOD: Record<Diet, (id: ItemId) => boolean> = { herb: id => ITEMS[id].category === 'herb', fish: id => ITEMS[id].category === 'fish', ore: id => ITEMS[id].category === 'ore' || id === 'blank_runestone' };
/** Top up a trough from the vault, cheapest fitting food first. A pen eats what its first creature eats. Pays a little Provisioning XP. */
export function fill(s: PlayerState, pen: number): number {
  const p = s.ranch.pens[pen];
  if (!p || !p.animals.length) return 0;
  const fits = FOOD[SPEC[p.animals[0].sp].diet];
  let room = Math.floor(TROUGH_CAP - p.trough), put = 0;
  for (const id of Object.keys(s.vault).filter(fits).sort((a, b) => ITEMS[a].value - ITEMS[b].value)) {
    const n = Math.min(room, count(s, id)); if (n <= 0) continue;
    removeItem(s, id, n); room -= n; put += n;
  }
  p.trough += put;
  if (put) addXp(s, 'provisioning', put * 2);
  return put;
}
/** Take the pen's produce (a share per grown creature) and acknowledge any young. Pays Soulbinding XP. */
export function collect(s: PlayerState, pen: number): number {
  const p = s.ranch.pens[pen];
  if (!p) return 0;
  const grown = p.animals.filter(a => a.stage >= 2), n = Math.floor(p.out);
  p.born = 0;
  if (n <= 0 || !grown.length) return 0;
  for (let i = 0; i < n; i++) addItem(s, SPEC[grown[i % grown.length].sp].produce[0], 1);
  p.out -= n;
  addXp(s, 'soulbinding', n * 150);
  return n;
}
export function sellAnimal(s: PlayerState, pen: number, i: number): number {
  const a = s.ranch.pens[pen]?.animals[i];
  if (!a) return 0;
  const beans = BEANS[a.stage] * (a.traits.includes('chromatic') ? 3 : 1);
  s.ranch.pens[pen].animals.splice(i, 1); s.ranch.beans += beans;
  return beans;
}
export function setTotem(s: PlayerState, slot: number, pen: number, i: number): string | null {
  const a = s.ranch.pens[pen]?.animals[i];
  if (!a || (slot !== 0 && slot !== 1)) return 'No such creature';
  if (a.stage < 3) return 'Only an Elder can stand on a Totem Pedestal';
  if (s.ranch.totems[1 - slot] === a.sp) return 'That totem is already raised on the other pedestal';
  s.ranch.pens[pen].animals.splice(i, 1); s.ranch.totems[slot] = a.sp;
  return null;
}
export function buyRanch(s: PlayerState, id: string): string | null {
  const it = RANCH_SHOP.find(x => x.id === id);
  if (!it) return 'Unknown ware';
  if (!it.item && s.ranch.perks[id]) return 'Already owned';
  if (s.ranch.beans < it.beans) return `Needs ${it.beans} Ranch Beans`;
  s.ranch.beans -= it.beans;
  if (it.item) addItem(s, it.item, 1); else s.ranch.perks[id] = true;
  return null;
}
export function sundrop(s: PlayerState): string | null {
  if (!s.ranch.plots.some(p => p && !ripe(p))) return 'Nothing is growing';
  if (!removeItem(s, 'sundrop_potion', 1)) return 'No Sundrop Potion';
  for (const p of s.ranch.plots) if (p) p.t = growTicks(p.seed);
  return null;
}
