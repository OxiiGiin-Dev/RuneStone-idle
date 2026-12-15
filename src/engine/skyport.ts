import type { PlayerState, SkyCrew, SkyVoyage } from '../types';
import { ITEMS } from '../data/content';
import { fx, tierOf } from '../data/sanctum';
import { BLUEPRINTS, BOARD_SIZE, BOARD_TICKS, CREW_CAP, crewStat, FRAGMENTS, INJURY_TICKS, LIFEBOAT, NAMES, PART_COST, PARTS, RANK_MAX, rankXp, ROLE, ROLES, SAIL_CUT, SCRIM, SCRIM_TICKS, scrimOn, SECTORS, SET_SLOTS, SHIP_CREW, SKY_GATE, SKY_SKILLS,
  SKY_TROPHY, SUPERIOR_SETS, TAVERN_OFFERS, TAVERN_REFRESH, TRAITS3 } from '../data/skyport';
import type { Stat3, VoyageKind } from '../data/skyport';
import { addItem, count, lvl, rand, randInt, removeItem, toast } from './core';

/* Skyport engine. Clocks only count down here; every roll happens in a player command or on the board's refresh, always with the seeded RNG. */
export const skyGate = (s: PlayerState) => SKY_SKILLS.filter(k => lvl(s, k) >= SKY_GATE).length >= 2;
export const skyOpen = (s: PlayerState) => skyGate(s) && tierOf(s, 'dockyard') > 0;
export const sectorOf = (s: PlayerState) => SECTORS.filter(x => s.sky.distance >= x.distance).length - 1;
const pick = <T>(s: PlayerState, list: T[]): T => list[Math.floor(rand(s) * list.length)];
function recruit(s: PlayerState, role = pick(s, ROLES.filter(r => r.id !== 'captain')).id): SkyCrew {
  const c: SkyCrew = { id: s.sky.nextId++, role, name: pick(s, NAMES), rank: 1, xp: 0, hurt: 0 };
  if (role === 'captain') c.trait = pick(s, Object.keys(TRAITS3));
  return c;
}
export function rollTavern(s: PlayerState) { s.sky.tavern = Array.from({ length: TAVERN_OFFERS }, (_x, i) => recruit(s, i === 0 && rand(s) < 0.25 ? 'captain' : undefined)); }
function rollVoyage(s: PlayerState, kind: VoyageKind, trait?: string): SkyVoyage {
  const sec = SECTORS[sectorOf(s)], w = () => Math.round(sec.base * (0.7 + rand(s) * 0.6));
  const v: SkyVoyage = { kind, sector: sec.id, need: [w(), w(), w()], hours: sec.id === 5 ? randInt(s, 12, 16) : sec.hours };
  if (kind === 'goods') v.good = pick(s, sec.goods)[0];
  if (trait) v.trait = trait;
  return v;
}
export function rollBoard(s: PlayerState) {
  const k = s.sky, kinds: VoyageKind[] = ['chime', 'goods', rand(s) < 0.5 ? 'goods' : 'chime', 'scroll'];
  k.board = kinds.slice(0, BOARD_SIZE).map(x => rollVoyage(s, x));
  const story = k.crew.find(c => c.trait && !k.stories[c.trait]);
  if (story && sectorOf(s) >= 1) k.board[0] = rollVoyage(s, 'story', story.trait);
  k.boardAt = 0;
}
/** Keep the fleet as large as the Dockyard allows, and open the port the first time it is reachable: two recruits, some chimes, a board and a tavern. */
export function sizeFleet(s: PlayerState) {
  const k = s.sky;
  while (k.ships.length < fx(s, 'ships')) k.ships.push({ parts: [0, 0, 0, 0], voyage: null });
  if (!k.started && skyOpen(s)) { k.started = true; k.chimes += 60; k.crew.push(recruit(s, 'marine'), recruit(s, 'navigator'), recruit(s, 'scholar')); rollTavern(s); rollBoard(s); toast('gold', 'The Astral Skyport is open. Three sailors have signed on.', 'landmark'); }
}
/** Advance the clocks: voyages under way, injuries, the board's refresh, and the pocket scrimshaw's charge. */
export function skyRun(s: PlayerState, ticks: number) {
  const k = s.sky;
  if (!k.started) return;
  for (const sh of k.ships) if (sh.voyage && sh.voyage.left > 0) sh.voyage.left = Math.max(0, sh.voyage.left - ticks);
  for (const c of k.crew) if (c.hurt > 0) c.hurt = Math.max(0, c.hurt - ticks);
  if ((k.boardAt += ticks) >= BOARD_TICKS) rollBoard(s);
}
export function scrimTick(s: PlayerState) { const id = scrimOn(s); if (id) s.sky.charge[id] = Math.max(0, s.sky.charge[id] - 1); }
export const shipReady = (s: PlayerState) => s.sky.ships.some(sh => sh.voyage && sh.voyage.left <= 0);
const away = (s: PlayerState) => new Set(s.sky.ships.flatMap(sh => sh.voyage?.crew ?? []));
export const idleCrew = (s: PlayerState) => { const out = away(s); return s.sky.crew.filter(c => !out.has(c.id) && c.hurt <= 0); };
/** Might, Navigation and Arcana of a ship with a crew aboard. */
export function shipStats(s: PlayerState, ship: number, crewIds: number[]): Stat3 {
  const sh = s.sky.ships[ship], crew = s.sky.crew.filter(c => crewIds.includes(c.id)), out: Stat3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) { out[i] = PARTS.reduce((t, p, pi) => t + p.stat[i] * sh.parts[pi], 0) + crew.reduce((t, c) => t + crewStat(c.role, c.rank, i), 0); }
  if (crew.some(c => c.trait === 'tactician')) out[0] = Math.round(out[0] * 1.1);
  return out;
}
export const successPct = (have: Stat3, need: number[]) => Math.max(5, Math.round(100 * (have.reduce((t, h, i) => t + Math.min(1, h / need[i]), 0) / 3) ** 2));
export function voyageTicks(s: PlayerState, ship: number, v: SkyVoyage, crewIds: number[]) {
  const cut = SAIL_CUT[s.sky.ships[ship].parts[1]] + (s.sky.crew.some(c => crewIds.includes(c.id) && c.trait === 'stormborn') ? 0.1 : 0) + (tierOf(s, 'dockyard') >= 5 ? 0.1 : 0);
  return Math.round(v.hours * 6000 * (1 - Math.min(0.45, cut)));
}
/** The best five idle hands for a voyage: whoever closes the largest remaining gap, one at a time. */
export function autoCrew(s: PlayerState, ship: number, v: SkyVoyage): number[] {
  const pool = idleCrew(s).filter(c => v.kind !== 'story' || true), chosen: number[] = [];
  if (v.kind === 'story') { const cap = pool.find(c => c.trait === v.trait); if (cap) chosen.push(cap.id); }
  while (chosen.length < SHIP_CREW) {
    const have = shipStats(s, ship, chosen);
    const best = pool.filter(c => !chosen.includes(c.id)).map(c => ({ c, gain: [0, 1, 2].reduce((t, i) => t + Math.max(0, Math.min(v.need[i] - have[i], crewStat(c.role, c.rank, i))), 0) + 0.01 * c.rank })).sort((a, b) => b.gain - a.gain || a.c.id - b.c.id)[0];
    if (!best) break;
    chosen.push(best.c.id);
  }
  return chosen;
}
export function launch(s: PlayerState, ship: number, vi: number, crewIds: number[]): string | null {
  const sh = s.sky.ships[ship], v = s.sky.board[vi], idle = idleCrew(s).map(c => c.id);
  if (!skyOpen(s) || !sh || !v) return 'No such ship or voyage';
  if (sh.voyage) return 'That ship is already away';
  const crew = [...new Set(crewIds)].filter(id => idle.includes(id)).slice(0, SHIP_CREW);
  if (!crew.length) return 'A ship needs at least one fit crew member';
  if (v.kind === 'story' && !s.sky.crew.some(c => crew.includes(c.id) && c.trait === v.trait)) return `This is ${TRAITS3[v.trait!].name}'s story: that Captain must sail`;
  sh.voyage = { ...v, left: voyageTicks(s, ship, v, crew), crew };
  s.sky.board.splice(vi, 1);
  return null;
}
export interface VoyageResult { ok: boolean; pct: number; chimes: number; goods: [string, number][]; fragment?: string; blueprint?: string; story?: string; injured?: string; ranks: string[]; sector?: number; trophy?: boolean }
/** Bring a returned ship home: one roll against the success chance, then the rewards, crew XP and any injury. */
export function collect(s: PlayerState, ship: number): VoyageResult | null {
  const k = s.sky, sh = k.ships[ship], v = sh?.voyage;
  if (!v || v.left > 0) return null;
  const crew = k.crew.filter(c => v.crew.includes(c.id)), pct = successPct(shipStats(s, ship, v.crew), v.need), before = sectorOf(s);
  const r: VoyageResult = { ok: rand(s) * 100 < pct, pct, chimes: 0, goods: [], ranks: [] };
  const sec = SECTORS[v.sector];
  if (r.ok) {
    r.chimes = Math.round(v.hours * 12 * (v.sector + 1) * (v.kind === 'chime' ? 1 : v.kind === 'story' ? 2 : 0.35));
    if (v.kind === 'goods') { const n = randInt(s, 2, 4) + (sh.parts[3] >= 3 ? 1 : 0) + (crew.some(c => c.trait === 'fortune') ? 1 : 0); r.goods.push([v.good!, Math.round(n * (1 + crew.reduce((t, c) => t + (ROLE[c.role].goods ?? 0), 0)))]); }
    else if (rand(s) < 0.35) r.goods.push([pick(s, sec.goods)[0], 1]);
    if (v.kind === 'scroll') { const open = BLUEPRINTS.filter(b => !k.blueprints[b]); if (open.length) { const b = pick(s, open); k.fragments[b] = (k.fragments[b] ?? 0) + 1; r.fragment = b; if (k.fragments[b] >= FRAGMENTS) { k.blueprints[b] = true; r.blueprint = b; } } else r.chimes += 100; }
    if (v.kind === 'story') { k.stories[v.trait!] = true; r.story = v.trait; s.log['story:' + v.trait] = 1; }
    if (v.sector === 5 && rand(s) < 0.05) { addItem(s, SKY_TROPHY, 1); r.trophy = true; }
    k.chimes += r.chimes; k.distance += v.hours;
    for (const [id, n] of r.goods) addItem(s, id, n);
    const now = sectorOf(s); if (now > before) { r.sector = now; s.log['sector:' + now] = 1; }
  } else if (!k.lifeboat && crew.length && rand(s) < (sh.parts[0] >= 3 ? 0.15 : 0.3)) { const c = pick(s, crew); c.hurt = INJURY_TICKS; r.injured = c.name; }
  for (const c of crew) { c.xp += v.hours * 10 * (r.ok ? 1 : 0.5); while (c.rank < RANK_MAX && c.xp >= rankXp(c.rank)) { c.xp -= rankXp(c.rank); c.rank++; r.ranks.push(c.name); } }
  sh.voyage = null;
  return r;
}
export function hire(s: PlayerState, i: number): string | null {
  const c = s.sky.tavern[i];
  if (!c) return 'Nobody there';
  if (s.sky.crew.length >= CREW_CAP) return `The roster is full (${CREW_CAP})`;
  if (s.sky.chimes < ROLE[c.role].cost) return `Needs ${ROLE[c.role].cost} chimes`;
  s.sky.chimes -= ROLE[c.role].cost; s.sky.crew.push(c); s.sky.tavern.splice(i, 1);
  return null;
}
export function refreshTavern(s: PlayerState): string | null { if (s.sky.chimes < TAVERN_REFRESH) return `Needs ${TAVERN_REFRESH} chimes`; s.sky.chimes -= TAVERN_REFRESH; rollTavern(s); return null; }
export function dismiss(s: PlayerState, id: number) { if (!away(s).has(id)) s.sky.crew = s.sky.crew.filter(c => c.id !== id); }
/** An Apothecary restorative puts an injured sailor back on their feet at once. */
export function treat(s: PlayerState, id: number): string | null {
  const c = s.sky.crew.find(x => x.id === id);
  if (!c || c.hurt <= 0) return 'Nobody to treat';
  const dr = ['minor_vigor', 'aether_surge'].find(p => count(s, p) > 0);
  if (!dr) return 'Needs a Minor Vigor Draught';
  removeItem(s, dr, 1); c.hurt = 0;
  return null;
}
export function upgradePart(s: PlayerState, ship: number, part: number): string | null {
  const sh = s.sky.ships[ship], p = PARTS[part];
  if (!sh || !p) return 'No such part';
  const cost = PART_COST[sh.parts[part]];
  if (!cost) return 'Already at its best';
  if (s.sky.chimes < cost.chimes) return `Needs ${cost.chimes} chimes`;
  if (count(s, p.mat) < cost.mats) return `Needs ${cost.mats} ${ITEMS[p.mat].name}`;
  s.sky.chimes -= cost.chimes; removeItem(s, p.mat, cost.mats); sh.parts[part]++;
  return null;
}
export function buyLifeboat(s: PlayerState): string | null { if (s.sky.lifeboat) return 'Already fitted'; if (s.sky.chimes < LIFEBOAT.chimes) return `Needs ${LIFEBOAT.chimes} chimes`; s.sky.chimes -= LIFEBOAT.chimes; s.sky.lifeboat = true; return null; }
const pay = (s: PlayerState, goods: [string, number][], mult = 1): string | null => { const short = goods.find(g => count(s, g[0]) < Math.ceil(g[1] * mult)); if (short) return `Needs ${Math.ceil(short[1] * mult)} ${ITEMS[short[0]].name}`; for (const g of goods) removeItem(s, g[0], Math.ceil(g[1] * mult)); return null; };
/** Carve a scrimshaw (or recharge one you own, for half the goods). */
export function carve(s: PlayerState, id: string): string | null {
  const sc = SCRIM[id], ownedAlready = s.sky.charge[id] !== undefined;
  if (!sc || !s.sky.blueprints[id]) return 'You have not pieced that blueprint together';
  if (lvl(s, sc.level[0]) < sc.level[1]) return `Needs level ${sc.level[1]} in the craft`;
  if (ownedAlready && s.sky.charge[id] >= SCRIM_TICKS) return 'Fully charged';
  const err = pay(s, sc.goods, ownedAlready ? 0.5 : 1); if (err) return err;
  s.sky.charge[id] = SCRIM_TICKS; s.log['scrim:' + id] = 1;
  if (!s.sky.pocket.id) s.sky.pocket.id = id;
  return null;
}
export function setPocket(s: PlayerState, id: string | null) { if (id === null || s.sky.charge[id] !== undefined) s.sky.pocket.id = id; }
export function makeSuperior(s: PlayerState, setId: string, slot: string): string | null {
  const set = SUPERIOR_SETS.find(x => x.id === setId), out = `superior_${setId}_${slot}`;
  if (!set || !SET_SLOTS.includes(slot) || !ITEMS[out] || !s.sky.blueprints['set_' + setId]) return 'You have not pieced that blueprint together';
  if (lvl(s, set.level[0]) < set.level[1]) return `Needs level ${set.level[1]} in the craft`;
  const base = ITEMS[set.base[slot]];
  if (count(s, base.id) < 1) return `Needs a ${base.name} in the vault`;
  const err = pay(s, set.goods); if (err) return err;
  removeItem(s, base.id, 1); addItem(s, out, 1);
  return null;
}
