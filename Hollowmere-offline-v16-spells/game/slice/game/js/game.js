// World rules on the 0.5 s game tick: the player, walking, gathering, combat, monsters, loot, shops' stock.
// Drawing lives in view.js; panels in ui.js. Numbers come from items.json (nodes, monsters, combatRules).
import * as Fx from './spellfx.js';
import { wear } from './worn.js';
import { H, TICK_MS, ri, rnd, cheb } from './hub.js';
import { G, DATA, PRICE_SCALE, lvOf, storeBuyPrice } from './data.js';
import { hpMax, lv } from './state.js';
import * as V from './view.js';
import { atStation, openStation, makeTick, endMake, stationTiles, gatherRoll, tick as craftTick } from './craft.js';
import { findPath, findLongPath, buildingAt } from './view.js';
import { areaAt, objectTiles } from '../../../editor/mapdata.js';
import { BY_MODEL } from '../../../editor/catalog.js';

export const W = { tick: 0, player: null, monsters: [], near: [], loot: [], spots: [], npcs: [], stock: {}, dead: false };

// ---------- movers: anything that walks tile to tile, drawn smoothly between ticks
export function mover(tx, tz) { return { tx, tz, pts: [[tx, tz]], t0: 0, face: 0 }; }
export function moveTo(e, steps) { // steps: list of [x, z] taken this tick (1 walking, 2 running)
  const from = [e.tx, e.tz]; e.pts = [from, ...steps]; const [lx, lz] = steps[steps.length - 1];
  const [px, pz] = steps.length > 1 ? steps[steps.length - 2] : from;
  e.face = Math.atan2(lx - px, lz - pz); e.tx = lx; e.tz = lz; e.t0 = performance.now();
}
export function drawPos(e, now) {
  const n = e.pts.length - 1; if (n <= 0) return [e.tx + 0.5, e.tz + 0.5];
  const k = Math.max(0, Math.min(1, (now - e.t0) / TICK_MS)) * n, i = Math.min(n - 1, Math.floor(k)), f = k - i;
  const a = e.pts[i], b = e.pts[i + 1]; return [a[0] + (b[0] - a[0]) * f + 0.5, a[1] + (b[1] - a[1]) * f + 0.5];
}
// still counts as moving for a moment after a step, so the walk cycle doesn't stop and restart between ticks
export const isMoving = (e, now, pending = false) => e.pts.length > 1 && (now - e.t0 < TICK_MS * 1.35 || (pending && now - e.t0 < TICK_MS * 2.5));
export function faceWater(e, t) { // turn to the nearest open water next to you, so the rod points out over it
  const g = V.grid(); let best = null, bd = 1e9;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const x = e.tx + dx, z = e.tz + dz; if (!g.isWater(x, z)) continue; const d = Math.hypot(x - t[0], z - t[1]) + (dx && dz ? 0.3 : 0); if (d < bd) { bd = d; best = [x, z]; } }
  if (best) faceTile(e, best[0], best[1]);
}
export function faceTile(e, tx, tz) { if (tx !== e.tx || tz !== e.tz) e.face = Math.atan2(tx - e.tx, tz - e.tz); }

// one step toward a goal (for monsters and NPCs), short search
export function stepToward(e, goal, maxNodes = 600) {
  const p = findPath(V.grid(), [e.tx, e.tz], goal, maxNodes); if (!p || !p.length) return false; moveTo(e, [p[0]]); return true;
}
const diagOK = (x, z, nx, nz) => { const g = V.grid(); return !(nx !== x && nz !== z && (g.isBlocked(nx, z) || g.isBlocked(x, nz))); };
export const adjacent = (ax, az, bx, bz) => cheb(ax, az, bx, bz) === 1 && diagOK(ax, az, bx, bz);

// ---------- xp and messages
export function addXp(skill, amount) {
  const S = H.S, before = lvOf(S.xp[skill]); S.xp[skill] += amount;
  H.ui.xpDrop(skill, amount);
  const after = lvOf(S.xp[skill]); if (after > before) H.ui.levelUp(skill, after);
}
const say = (t, k = 'game', c = '') => H.ui.say(t, k, c);

// ---------- inventory helpers (the UI uses these too)
export const isStack = (id) => (DATA.items[id] && DATA.items[id].st) || id === 'coins' || id.startsWith('slip:') || /^noted:/.test(id);
export function freeSlots() { return H.S.inv.filter((x) => !x).length; }
export function invCount(id) { return H.S.inv.reduce((a, x) => a + (x && x[0] === id ? x[1] : 0), 0); }
export function canAdd(id, n = 1) { const S = H.S; if (isStack(id)) return S.inv.some((x) => x && x[0] === id) || freeSlots() > 0; return freeSlots() >= n; }
export function addItem(id, n = 1) {
  const S = H.S;
  if (isStack(id)) { const j = S.inv.findIndex((x) => x && x[0] === id); if (j >= 0) { S.inv[j][1] += n; return n; } const f = S.inv.findIndex((x) => !x); if (f < 0) return 0; S.inv[f] = [id, n]; return n; }
  let got = 0; while (got < n) { const f = S.inv.findIndex((x) => !x); if (f < 0) break; S.inv[f] = [id, 1]; got++; } return got;
}
export function removeItem(id, n = 1) {
  const S = H.S; let left = n;
  for (let i = 0; i < 28 && left > 0; i++) { const x = S.inv[i]; if (!x || x[0] !== id) continue; const t = Math.min(left, x[1]); x[1] -= t; left -= t; if (x[1] <= 0) S.inv[i] = null; }
  return n - left;
}
export const coinsHeld = () => invCount('coins');
export function takeCoins(n) { if (coinsHeld() < n) return false; removeItem('coins', n); return true; }

// ---------- player
export const P = { e: null, path: [], act: null, atkT: 0, delay: 0, lastClick: -99, hp: 10, actor: null };
export function setupPlayer(S) {
  P.e = mover(S.pos[0], S.pos[1]);
  P.actor = V.makePerson('body_man_shirt'); P.hp = S.hp > 0 ? Math.min(S.hp, hpMax(S)) : hpMax(S); P.hpMax = hpMax(S);
  W.player = P; refreshHeld();
}
export function refreshHeld() { const h = H.S.eq.hand; V.setHeld(P.actor, h ? h[0] : null); P.hpMax = hpMax(H.S); }

// click handlers set an action, then the tick walks there and does it
export function setAction(act) {
  if (W.dead) return;
  P.act = act; P.path = []; act.pathed = false; act.started = false; P.lastClick = W.tick;
  if (act.type !== 'attack' && P.target) P.target = null;
  if (H.ui.openWin && act.type !== 'npc') H.ui.closeWin(true);
  if (act.type === 'walk') { reachable(act); if (pathTo(act)) V.markTile(act.tx, act.tz); }
  else if (act.tile) V.markTile(act.tile[0], act.tile[1], 'act');
}
// A click on water, a wall or a peak walks you to the nearest tile you can stand on.
function reachable(act) {
  const w = V.V.world, W0 = w.W, D0 = w.D, ok = (x, z) => x >= 0 && z >= 0 && x < W0 && z < D0 && w.reach[z * W0 + x] === 1 && !w.grid.blocked[z * W0 + x]; if (ok(act.tx, act.tz)) return;
  for (let r = 1; r < 60; r++) { let best = null, bd = 1e9; for (let i = -r; i <= r; i++) for (const [x, z] of [[act.tx + i, act.tz - r], [act.tx + i, act.tz + r], [act.tx - r, act.tz + i], [act.tx + r, act.tz + i]]) if (ok(x, z)) { const d = Math.hypot(x - act.tx, z - act.tz); if (d < bd) { bd = d; best = [x, z]; } } if (best) { act.tx = best[0]; act.tz = best[1]; return; } }
}
function goalFor(act) {
  const g = V.grid();
  if (act.type === 'walk') { const [x, z] = [act.tx, act.tz]; if (g.isBlocked(x, z)) return (a, b) => cheb(a, b, x, z) <= 1; return (a, b) => a === x && b === z; }
  if (act.type === 'gather') { const T = act.spot.tiles; return (a, b) => T.some(([x, z]) => adjacent(a, b, x, z) || (act.spot.node.skill === 'fishing' && cheb(a, b, x, z) <= 1)); }
  if (act.type === 'attack') { const m = act.mon, r = attackRange(); return (a, b) => (r > 1 ? cheb(a, b, m.e.tx, m.e.tz) <= r && cheb(a, b, m.e.tx, m.e.tz) >= 1 && (!H.dungeons || H.dungeons.sees(a, b, m.e.tx, m.e.tz)) : adjacent(a, b, m.e.tx, m.e.tz)); }
  if (act.type === 'npc') { const n = act.npc, B = buildingAt(null, n.e.tx, n.e.tz); const r = n.counter ? 2 : 1; return (a, b) => cheb(a, b, n.e.tx, n.e.tz) <= r && !(a === n.e.tx && b === n.e.tz) && buildingAt(null, a, b) === B; }
  if (act.type === 'station' || act.type === 'make') return atStation(act.o);
  if (act.type === 'use') return act.reach;
  if (act.type === 'loot') { const L = act.pile; return (a, b) => a === L.tx && b === L.tz; }
  return () => true;
}
function inReach(act) { return goalFor(act)(P.e.tx, P.e.tz); }
function pathTo(act) {
  act.pathed = true;
  const far = act.type === 'walk' && cheb(P.e.tx, P.e.tz, act.tx, act.tz) > 40 && !V.grid().isBlocked(act.tx, act.tz);
  const p = far ? findLongPath(V.grid(), [P.e.tx, P.e.tz], [act.tx, act.tz]) : findPath(V.grid(), [P.e.tx, P.e.tz], goalFor(act), 60000);
  if (p === null) { say("I can't reach that.", 'game'); P.act = null; P.path = []; return false; }
  P.path = p; return true;
}

// out of energy you walk until there's a little back, or you'd switch between running and walking every few steps
function canRun() { const S = H.S; if (S.run < 1) P.tired = true; else if (S.run >= 10) P.tired = false; return S.running && !P.tired; }
function playerTick() {
  const S = H.S, a = P.act;
  if (P.delay > 0) P.delay--;
  if (P.borrowed) endMake();
  // targets that moved: re-path now and then
  if (a && a.type === 'attack') { if (a.mon.dead) { P.act = null; P.target = null; } else if (inReach(a)) P.path = []; else if (!P.path.length || W.tick % 3 === 0) pathTo(a); } // close enough: stop walking, or you and it keep swapping places
  if (a && a.type === 'npc' && a.npc.wanders && !inReach(a) && W.tick % 4 === 0) pathTo(a);
  // move
  const next = P.path.length && P.path[Math.min(1, P.path.length - 1)];
  if (next && !V.V.world.isReady(next[0], next[1])) { P.moved = false; P.waiting = (P.waiting || 0) + 1; } // the land ahead is still loading: stand still for a moment
  else if (P.path.length) {
    const run = canRun() && P.path.length > 1;
    const steps = P.path.splice(0, run ? 2 : 1);
    moveTo(P.e, steps); P.moved = true;
    if (run) { S.run = Math.max(0, S.run - 0.6); if (S.run < 1) { P.tired = true; say('You\'re out of breath, so you walk until you have some energy back.', 'game'); } } else S.run = Math.min(100, S.run + 0.2); // walking gives some back, standing still more
    if (H.ui.openWin && ['bank', 'shop', 'exchange', 'excollect', 'talk'].includes(H.ui.openWin)) { const n = H.ui.winNpc; if (n && cheb(P.e.tx, P.e.tz, n.e.tx, n.e.tz) > 3) H.ui.closeWin(); }
  } else { P.moved = false; S.run = Math.min(100, S.run + (P.act && P.act.type === 'gather' ? 0.25 : 0.45)); }
  if (!(H.dungeons && H.dungeons.step(P.e.tx, P.e.tz))) S.pos = [P.e.tx, P.e.tz]; // in a dungeon the saved spot stays at its door
  // act
  const b = P.act;
  if (b && b.type !== 'walk' && !P.path.length) {
    if (inReach(b)) doAct(b);
    else if (!b.pathed || b.type === 'attack') pathTo(b);
    else { say("I can't reach that.", 'game'); P.act = null; }
  }
  if (b && b.type === 'walk' && !P.path.length) P.act = null;
  // health comes back slowly
  if (W.tick % 12 === 0 && P.hp < P.hpMax && !P.target) P.hp++;
  if (W.tick % 2 === 0) H.ui.renderStatus();
  if (W.tick % 4 === 1) H.ui.taskWatch();
}

function doAct(a) {
  if (a.type === 'gather') return gatherTick(a);
  if (a.type === 'attack') return attackTick(a);
  if (a.type === 'npc') { P.act = null; faceTile(P.e, a.npc.e.tx, a.npc.e.tz); return H.npcs.interact(a.npc, a.verb); }
  if (a.type === 'station') { P.act = null; const t = stationTiles(a.o)[0]; faceTile(P.e, t[0], t[1]); return openStation(a.o, a.use); }
  if (a.type === 'make') return makeTick(a);
  if (a.type === 'use') { P.act = null; return a.then(); }
  if (a.type === 'cast') return a.step(a); // teleport spells (waystones.js)
  if (a.type === 'loot') { P.act = null; return takeLoot(a.pile); }
}

// ---------- gathering spots (any map object with a skill field, or a catalog model that has one)
const RES_ALIAS = { shrimp: 'minnows', oak_tree: 'oak', copper_rock: 'copper', tin_rock: 'tin', clay_rock: 'clay' };
export function resolveNode(sk) {
  if (!sk) return null; const r = String(sk.resource || '').toLowerCase();
  return G.node[sk.node] || G.node[r] || G.node[RES_ALIAS[r]] || G.nodeByItem[r] || G.node[r.replace(/_(tree|rock|ore|logs?)$/, '')] ||
    Object.values(G.node).filter((n) => n.skill === sk.type).sort((x, y) => x.level - y.level)[0] || null;
}
// The world hands over one piece of land at a time (stream.js): its gathering spots and monsters join the game here,
// and leave again when that land is dropped. Spots that were empty stay empty until their time is up.
const emptyUntil = new Map();
export function* addPiece(piece) {
  let k = 0; const w = V.V.world;
  for (const o of piece.objects) {
    if (!o.skill) continue; const node = resolveNode(o.skill); if (!node) continue;
    let tiles = objectTiles({ ...o, scale: o._scale0 }, o._cat, w.sizes[o._model0]); if (!tiles.length) tiles = [[Math.floor(o.x), Math.floor(o.z)]];
    const spot = { o, node, tiles, depleted: false, got: 0, users: new Set(), home: [o.x, o.z], respawnAt: 0, name: o.name || nodeName(node), piece };
    W.spots.push(spot); o._spot = spot; const until = emptyUntil.get(o.id); emptyUntil.delete(o.id); if (until > W.tick) empty(spot, until);
    if (++k % 20 === 0) yield;
  }
  for (const s of piece.spawns) if (s.kind === 'monster') { addMonster(s, piece); if (++k % 10 === 0) yield; }
}
export function removePiece(piece) {
  for (const sp of W.spots) if (sp.piece === piece && sp.depleted && sp.respawnAt) emptyUntil.set(sp.o.id, sp.respawnAt);
  W.spots = W.spots.filter((s) => s.piece !== piece);
  for (const m of W.monsters) if (m.piece === piece) { unstaff(m); V.dropOverlays(m); }
  W.monsters = W.monsters.filter((m) => m.piece !== piece); W.near = W.near.filter((m) => m.piece !== piece);
}
export function nodeName(n) { return { woodcutting: n.id === 'oak' ? 'Oak tree' : cap(n.id) + ' tree', mining: cap(n.id) + ' rock', fishing: 'Fishing spot' }[n.skill] || cap(n.id); }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
export function spotByObject(o) { return o._spot || null; }
export const verbOf = (n) => ({ woodcutting: 'Chop down', mining: 'Mine', fishing: n.tool === 'small_net' ? 'Net' : 'Bait' }[n.skill] || 'Use');

function toolFor(node) {
  const S = H.S, kind = node.tool, wl = (id) => !G.item[id].wear || lv(S, G.item[id].wear.skill) >= G.item[id].wear.level;
  const fits = (id) => id && DATA.items[id] && DATA.items[id].tool === kind && wl(id);
  if (S.eq.hand && fits(S.eq.hand[0])) return 'held';
  const i = S.inv.findIndex((x) => x && fits(x[0]));
  if (i < 0) return null;
  // one hand slot: swap the tool into the hand, the weapon goes in its place in the pack
  const old = S.eq.hand; S.eq.hand = [S.inv[i][0], 1]; S.inv[i] = old ? [old[0], old[1]] : null;
  refreshHeld(); H.ui.renderPage();
  say('You take out your ' + DATA.items[S.eq.hand[0]].n.toLowerCase() + (old ? ' and put away your ' + DATA.items[old[0]].n.toLowerCase() : '') + '.', 'game');
  return 'swapped';
}
const actionOf = (node) => G.actions.find((x) => x.station === 'node:' + node.id);
function gatherTick(a) {
  const S = H.S, sp = a.spot, n = a.node || sp.node, t = sp.tiles[0];
  faceTile(P.e, t[0], t[1]); if (sp && sp.node && sp.node.skill === 'fishing') faceWater(P.e, t);
  if (sp.depleted) { P.act = null; idle(); return; }
  if (!a.started) {
    if (lv(S, n.skill) < n.level) { say('You need ' + cap(n.skill) + ' level ' + n.level + ' to ' + verbOf(n).toLowerCase().replace(' down', '') + ' this.', 'game', 'bad'); P.act = null; return; }
    if (!toolFor(n)) { say('You need a ' + toolName(n.tool) + ' for that.', 'game', 'bad'); P.act = null; return; }
    const act = actionOf(n); const need = act && act.inputs[0];
    if (need && invCount(need.item) < need.qty) { say('You need ' + DATA.items[need.item].n.toLowerCase() + ' to fish here.', 'game', 'bad'); P.act = null; return; }
    if (!canAdd(n.gives)) { say('Your pack is full.', 'game', 'bad'); P.act = null; return; }
    a.started = true; a.next = gatherDelay(n); sp.users.add(P);
    say({ woodcutting: 'You swing your hatchet at the tree.', mining: 'You swing your pickaxe at the rock.', fishing: 'You cast out and wait.' }[n.skill] || 'You start.', 'skill');
  }
  P.actor.play(n.skill === 'woodcutting' ? 'Chop' : n.skill === 'mining' ? 'Mine' : 'Fish', false, n.skill === 'fishing' ? 1 : 0.9);
  if (--a.next > 0) return;
  a.next = gatherDelay(n);
  const act = actionOf(n); const need = act && act.inputs[0];
  if (need && removeItem(need.item, need.qty) < need.qty) { say('You have run out of ' + DATA.items[need.item].n.toLowerCase() + '.', 'game', 'bad'); P.act = null; idle(); return; }
  const [got, ...rare] = gatherRoll(n); addItem(got, 1);
  const kind = { woodcutting: 'logs', mining: 'ores', fishing: 'fish' }[n.skill]; if (kind) S.stats[kind]++;
  say('You get ' + aName(got) + '.', 'skill');
  for (const id of rare) { if (!addItem(id, 1)) addLoot(P.e.tx, P.e.tz, [[id, 1]]); say('You find something extra: ' + DATA.items[id].n.toLowerCase() + '!', 'loot', 'loot'); }
  addXp(n.skill, n.xp);
  if (n.skill === 'mining' && rnd() < 1 / 256) { const gem = ['uncut_agate', 'uncut_garnet', 'uncut_amethyst'][ri(0, 2)]; if (DATA.items[gem] && addItem(gem, 1)) say('You find a gem: ' + DATA.items[gem].n.toLowerCase() + '!', 'loot', 'loot'); }
  H.ui.renderPage(); H.ui.taskCheck();
  gatherSuccess(sp);
  if (sp.depleted) { P.act = null; idle(); return; }
  if (!canAdd(n.gives)) { say('Your pack is full.', 'game', 'bad'); P.act = null; idle(); }
}
// a success by anyone (you or an NPC player): the tree may fall, the rock may empty, the fish may move
export function gatherSuccess(sp) {
  const d = sp.node.depletes || {}; if (d.kind === 'never') return; sp.got++;
  const chance = (d.stepPerItem || 0.03) * (sp.got - 1);
  if (rnd() < chance) deplete(sp);
}
function toolName(t) { return { hatchet: 'hatchet', pickaxe: 'pickaxe', small_net: 'small net', fishing_rod: 'fishing rod', big_net: 'big net', harpoon: 'harpoon', crab_pot: 'crab pot' }[t] || t; }
export function aName(id) { const n = DATA.items[id] ? DATA.items[id].n.toLowerCase() : id; return (/s$/.test(n) ? 'some ' : /^[aeiou]/.test(n) ? 'an ' : 'a ') + n; }
function gatherDelay(n) {
  const S = H.S, active = W.tick - P.lastClick <= 6;
  const tool = S.eq.hand && G.item[S.eq.hand[0]]; const sp = (tool && tool.toolSpeed) || 1;
  const lvBonus = 1 + Math.max(0, lv(S, n.skill) - n.level) * 0.006;
  return Math.max(2, Math.round((active ? n.activeTicks || n.ticks : n.afkTicks || n.ticks * 1.75) / (sp * lvBonus)));
}
export function deplete(sp) {
  const n = sp.node; if (n.skill === 'fishing') { sp.got = 0; sp.users.clear(); moveFishingSpot(sp); return; }
  empty(sp, W.tick + Math.max(4, n.respawnTicks || 20));
  if (n.skill === 'woodcutting') say_near(sp, 'The tree falls.');
  else say_near(sp, 'The rock is empty.');
}
function empty(sp, until) { // swap the look: trees become stumps, rocks shrink to rubble
  const n = sp.node, w = V.V.world, tree = n.skill === 'woodcutting'; sp.depleted = true; sp.got = 0; sp.users.clear(); sp.respawnAt = until;
  w.removeObject(sp.o);
  const dm = sp.o._depleted, at = { id: sp.o.id + '_d', x: sp.o.x, z: sp.o.z, rot: sp.o.rot || 0, _spot: sp };
  sp.stand = dm ? { ...at, model: dm, scale: 1 } : { ...at, model: tree ? 'TreeStump' : sp.o.model, scale: tree ? BY_MODEL.TreeStump.scale : scaleOf(sp.o, 0.45) };
  w.addObject(sp.stand);
}
const scaleOf = (o, k) => (Array.isArray(o.scale) ? o.scale.map((v) => v * k) : (o.scale ?? 1) * k);
function say_near(sp, text) { const t = sp.tiles[0]; if (cheb(P.e.tx, P.e.tz, t[0], t[1]) <= 6) say(text, 'skill'); }
function respawnSpots() {
  for (const sp of W.spots) if (sp.depleted && sp.respawnAt && W.tick >= sp.respawnAt) {
    const w = V.V.world; if (sp.stand) { w.removeObject(sp.stand); sp.stand = null; } w.addObject(sp.o); sp.depleted = false; sp.respawnAt = 0;
  }
}
// fishing spots move to another water edge tile nearby
function moveFishingSpot(sp) {
  const g = V.grid(), [hx, hz] = sp.home, cands = [];
  for (let z = Math.floor(hz) - 7; z <= hz + 7; z++) for (let x = Math.floor(hx) - 7; x <= hx + 7; x++) {
    if (!g.isWater(x, z)) continue;
    if (W.spots.some((s) => s !== sp && Math.floor(s.o.x) === x && Math.floor(s.o.z) === z)) continue;
    let shore = false; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!g.isBlocked(x + dx, z + dz)) shore = true;
    if (shore) cands.push([x, z]);
  }
  sp.depleted = false;
  if (!cands.length) return;
  const [x, z] = cands[ri(0, cands.length - 1)]; sp.o.x = x + 0.5; sp.o.z = z + 0.5; sp.tiles = [[x, z]];
  V.V.world.updateObject(sp.o);
  say_near(sp, 'The fish swim off to a new spot.');
  if (P.act && P.act.spot === sp) { P.act = null; idle(); }
}
export function idle() { P.actor.play('Idle'); }

// ---------- combat (items.json combatRules)
export function gearStats() {
  const S = H.S, s = { aM: 0, aR: 0, aG: 0, pM: 0, pR: 0, pG: 0, dM: 0, dR: 0, dG: 0 };
  for (const k in S.eq) { const it = S.eq[k] && G.item[S.eq[k][0]]; const st = it && it.combat && it.combat.stats; if (st) for (const q in s) s[q] += st[q] || 0; }
  return s;
}
export function weapon() { const h = H.S.eq.hand; const c = h && G.item[h[0]] && G.item[h[0]].combat; return c && c.weapon && c.weapon.kind !== 'arrow' ? { id: h[0], ...c.weapon } : null; }
export function attackMode() { const w = weapon(); if (H.S.spell && G.spell[H.S.spell]) return 'magic'; if (w && w.kind === 'bow') return 'ranged'; return 'melee'; }
export function stances(mode = attackMode()) { return (G.rules.formulas && G.rules.formulas.stances[mode]) || [{ id: 'strike', name: 'Strike', atk: 3, def: 0, xp: { melee: 1 } }]; }
export function stance() { const st = stances(); return st[Math.min(st.length - 1, H.S.stance || 0)]; }
const rating = (eff, bonus) => (eff + 6) * Math.max(0.2, 1 + (bonus || 0) / 50);
const hitChance = (A, D) => Math.min(0.95, Math.max(0.05, A / (A + 0.6 * D)));
const attackRange = () => (attackMode() === 'melee' ? 1 : 7);
export function attackInfo() { // for the Combat tab
  const S = H.S, mode = attackMode(), st = stance(), b = gearStats(), w = weapon(); let max = 0, spd = w ? w.attackSeconds || 2.5 : 2.5;
  if (mode === 'melee') max = Math.floor(2 + (lv(S, 'melee') + st.atk) * (b.pM + 22) / 116);
  else if (mode === 'ranged') max = Math.floor((2 + (lv(S, 'ranged') + st.atk) * (b.pR + 22) / 116) * (G.rules.tuning ? G.rules.tuning.rangedMaxMultiplier || 0.9 : 0.9));
  else { const sp = G.spell[S.spell]; max = Math.floor(sp.maxHit * (1 + b.pG / 100) + (lv(S, 'magic') + st.atk) / ((G.rules.tuning && G.rules.tuning.magicLevelDivisor) || 14)); spd = 2.5; }
  return { mode, max, spd, st, b, w };
}

export function attack(mon) { if (mon.dead || (H.dungeons && H.dungeons.holdsBack && H.dungeons.holdsBack(mon))) return; P.target = mon; setAction({ type: 'attack', mon, tile: [mon.e.tx, mon.e.tz] }); }
function attackTick(a) {
  const S = H.S, m = a.mon; faceTile(P.e, m.e.tx, m.e.tz);
  if (!a.started) { a.started = true; m.target = P; if (P.atkT < 1) P.atkT = 1; }
  if (--P.atkT > 0) return;
  const info = attackInfo(), md = m.md, c = md.combat || {}, def = c.defenceRating || { melee: 5, ranged: 5, magic: 5 };
  let A, D, max = info.max;
  if (info.mode === 'melee') { A = rating(lv(S, 'melee') + info.st.atk, info.b.aM); const ty = info.w ? info.w.type : 'blunt'; if (c.weakTo === ty) A *= 1.2; else if (c.resists === ty) A *= 0.8; D = def.melee; }
  else if (info.mode === 'ranged') {
    const am = S.eq.ammo; const ai = am && G.item[am[0]]; if (!ai || !ai.combat || !ai.combat.weapon || ai.combat.weapon.kind !== 'arrow') { say('You have no arrows in your ammo slot.', 'game', 'bad'); P.act = null; return; }
    if (rnd() < ((G.rules.tuning && G.rules.tuning.arrowBreakChance) || 0.25)) { am[1]--; if (am[1] <= 0) { S.eq.ammo = null; say('That was your last arrow.', 'game', 'bad'); } H.ui.renderPage(); }
    A = rating(lv(S, 'ranged') + info.st.atk, info.b.aR); D = def.ranged;
  } else {
    const sp = G.spell[S.spell]; if (lv(S, 'magic') < sp.lv) { say('You need Magic level ' + sp.lv + ' for ' + sp.name + '.', 'game', 'bad'); P.act = null; return; }
    const save = info.w && info.w.saveGlyphPercent ? info.w.saveGlyphPercent / 100 : 0;
    if (!sp.cost.every(([id, q]) => invCount(id) >= q)) { say('You don\'t have the glyphs for ' + sp.name + '.', 'game', 'bad'); P.act = null; return; }
    if (rnd() >= save) for (const [id, q] of sp.cost) removeItem(id, q);
    A = rating(lv(S, 'magic') + info.st.atk, info.b.aG); D = def.magic;
    if (c.elementWeak === sp.element) max = Math.floor(max * 1.25); else if (c.elementResist === sp.element) max = Math.floor(max * 0.75);
    addXp('magic', sp.xp || 0); H.ui.renderPage();
  }
  const hit = rnd() < hitChance(A, D), dmg = hit ? Math.min(m.hp, ri(0, max)) : 0;
  P.atkT = Math.round(info.spd / 0.5); blow(m);
  const sp = info.mode === 'magic' ? G.spell[S.spell] : null;
  P.actor.play(info.mode === 'melee' ? (weapon() ? 'Attack' : 'Punch') : 'Punch', true, 1.3);
  m.hp -= dmg;
  const show = () => { V.splat(m, dmg); if (!m.dead) V.hpBar(m); };
  if (sp) { Fx.cast(P, m, sp, hit, show); spellEffects(sp, m, dmg); } else show();
  if (dmg > 0) { const per = G.raw.combat.xpPerDamage || 5.25; for (const k in info.st.xp) addXp(k, dmg * per * info.st.xp[k]); addXp('vitality', dmg * (G.raw.combat.vitalityPerDamage || 1.75)); P.hpMax = hpMax(S); }
  if (!m.target) m.target = P;
  if (m.hp <= 0) killMonster(m);
}

// what the high level spells do besides damage
export const isFrozen = (m) => !m.dead && W.tick < (m.frozenUntil || 0);
function spellEffects(sp, m, dmg) {
  if (dmg <= 0) return;
  if (sp.leech) {
    const heal = Math.min(hpMax(H.S) - P.hp, Math.ceil(dmg * sp.leech));
    if (heal > 0) { P.hp += heal; Fx.leech(m, P); V.splat(P, '+' + heal, 'heal'); V.hpBar(P); H.ui.renderStatus(); }
  }
  // no refreezing for as long again after the thaw, or one caster could hold a boss still for the whole fight
  if (sp.freezeSeconds && m.hp > 0 && W.tick >= (m.freezeAgainAt || 0)) {
    const ticks = Math.round(sp.freezeSeconds / 0.5); m.frozenUntil = W.tick + ticks; m.freezeAgainAt = m.frozenUntil + ticks; m.walk = null;
    Fx.freeze(m, () => isFrozen(m) && W.monsters.includes(m));
    say((m.s.proper ? m.name : 'The ' + m.name.toLowerCase()) + ' is frozen solid for ' + sp.freezeSeconds + ' seconds.', 'game');
  }
}

// ---------- monsters
const findMonsterData = (s) => G.monster[s.monsterId] || G.monster[s.monster] || Object.values(G.monster).find((m) => m.name.toLowerCase().includes(String(s.name || '').toLowerCase().split(' ')[0]) && Math.abs(m.level - (s.level || m.level)) <= 4) || G.monster.restless_skeletons;
function addMonster(s, piece) {
  const md = findMonsterData(s);
  for (let k = 0; k < (s.count || 1); k++) {
    const m = { s, md, piece, name: s.name || md.name.replace(/s$/, ''), level: md.level, hpMax: md.hp, hp: md.hp, e: mover(s.x, s.z), target: null, atkT: 0, dead: false, respawnAt: 0, wanderT: ri(2, 10), actor: V.FAR };
    if (k) { const t = freeNear(s.x, s.z, s.wander || 2); if (t) m.e = mover(t[0], t[1]); }
    const mm = V.V.SM.manifest.monsters; m.body = mm[md.id] || mm[s.look] || mm.restless_skeletons; m.kind = 'monster';
    W.monsters.push(m);
  }
}
// ---------- people and monsters get a body when they come near and lose it when they're far away
const IN = 44, OUT = 60;
export function staff(list, x, z) { // at most one new body per call (called every frame), so arriving somewhere busy doesn't stutter
  let made = false;
  for (const n of list) {
    const d = Math.max(Math.abs(n.e.tx - x), Math.abs(n.e.tz - z));
    if (n.actor.far) {
      if (made || d > IN || n.hidden || n.dead) continue; const ok = V.bodyReady(n.body); if (ok === false) continue;
      n.actor = V.makePerson(n.body, n.look); n.actor.root.rotation.y = n.e.face; V.pickables.set(n.actor.hit, { kind: n.kind, ref: n }); n.dress && n.dress(n.actor); made = true;
    } else if (d > OUT || n.hidden) unstaff(n);
  }
  return made;
}
export function unstaff(n) { if (n.actor.far) return; V.pickables.delete(n.actor.hit); V.removePerson(n.actor); n.actor = V.FAR; }
function freeNear(x, z, r) { const g = V.grid(); for (let k = 0; k < 20; k++) { const a = x + ri(-r, r), b = z + ri(-r, r); if (!g.isBlocked(a, b)) return [a, b]; } return null; }
function monsterTick(m) {
  if (m.dead || isFrozen(m) || (m.ai && m.ai(m))) return;
  const s = m.s, c = m.md.combat || {};
  if (m.target === P) {
    if (W.dead || cheb(m.e.tx, m.e.tz, s.x, s.z) > (s.wander || 2) + 9 || cheb(m.e.tx, m.e.tz, P.e.tx, P.e.tz) > 14) { m.target = null; m.home = true; }
    else if (adjacent(m.e.tx, m.e.tz, P.e.tx, P.e.tz)) {
      faceTile(m.e, P.e.tx, P.e.tz);
      if (--m.atkT <= 0) { m.atkT = Math.round((c.attackSeconds || 3) / 0.5); monsterHits(m); }
    } else if (W.tick % 1 === 0) { stepToward(m.e, (a, b) => adjacent(a, b, P.e.tx, P.e.tz), 400); if (m.atkT < 2) m.atkT = 2; }
    return;
  }
  if (m.home) { if (cheb(m.e.tx, m.e.tz, s.x, s.z) <= 1 || !stepToward(m.e, (a, b) => cheb(a, b, s.x, s.z) <= 1, 800)) { m.home = false; m.hp = m.hpMax; m.fight = null; } return; }
  if (--m.wanderT <= 0) {
    m.wanderT = ri(6, 16); const r = s.wander || 2; const t = [s.x + ri(-r, r), s.z + ri(-r, r)];
    if (!V.grid().isBlocked(t[0], t[1])) { const p = findPath(V.grid(), [m.e.tx, m.e.tz], (a, b) => a === t[0] && b === t[1], 300); if (p && p.length) m.walk = p.slice(0, 6); }
  }
  if (m.walk && m.walk.length) moveTo(m.e, [m.walk.shift()]);
}
function monsterHits(m) {
  const S = H.S, md = m.md, c = md.combat || {}, st = stance(), b = gearStats();
  const key = { melee: 'M', ranged: 'R', magic: 'G' }[md.style] || 'M';
  const eff = md.style === 'magic' ? Math.round((lv(S, 'defence') + lv(S, 'magic')) / 2) + st.def : lv(S, 'defence') + st.def;
  const hit = rnd() < hitChance(c.accuracyRating || 1, rating(eff, b['d' + key]));
  const dmg = hit ? Math.min(P.hp, softened(ri(0, md.maxHit), m)) : 0;
  m.actor.play('Attack', true, 1.2); blow(m);
  P.hp -= dmg; V.splat(P, dmg); V.hpBar(P); H.ui.renderStatus();
  // fight back
  if (H.S.retaliate && (!P.act || P.act.type === 'walk' && !P.path.length) && !W.dead) attack(m);
  if (P.hp <= 0) playerDies(m);
}
// damage that isn't an ordinary hit (a boss's slam)
export function hurt(n, by) { blow(by); const d = Math.min(P.hp, softened(n, by)); P.hp -= d; V.splat(P, d); V.hpBar(P); H.ui.renderStatus(); if (P.hp <= 0) playerDies(by); }
// the Barrow Warden's crown: undead hit you 10% less while you wear it
function softened(n, m) { const h = H.S.eq.head; return h && h[0] === 'warden_crown' && /undead/i.test((m.md.combat || {}).kind || '') ? Math.floor(n * 0.9 + rnd()) : n; }
// The boss log: S.bosses = { monster id: [kills, fastest kill in ticks (0 = none timed)] }. The clock starts at the first blow either way and stops
// when it falls; it starts again whenever the boss goes back to full health. A fight that began with the boss already hurt counts, but isn't timed.
function blow(m) { if (m && m.md && m.md.boss && !m.dead && !m.fight) m.fight = { at: W.tick, full: m.hp >= m.hpMax }; }
export const fightTime = (t) => Math.floor(t / 120) + ':' + String(Math.floor(t / 2) % 60).padStart(2, '0') + (t % 2 ? '.5' : '.0');
function logBoss(m) {
  const all = H.S.bosses = H.S.bosses || {}, r = all[m.md.id] = all[m.md.id] || [0, 0], f = m.fight; r[0]++; m.fight = null;
  const t = f && f.full ? Math.max(1, W.tick - f.at) : 0, best = t && (!r[1] || t < r[1]); if (best) r[1] = t;
  say(m.name + ' kills: ' + r[0].toLocaleString() + '.' + (t ? ' Time: ' + fightTime(t) + (best ? r[0] > 1 ? ', your fastest yet!' : '' : ', fastest ' + fightTime(r[1])) + '.' : ''), 'game', best && r[0] > 1 ? 'lv' : undefined);
}
function killMonster(m) {
  m.dead = true; m.target = null; m.respawnAt = W.tick + (m.s.respawnTicks || 30); H.S.stats.kills++;
  m.actor.play('Death', true); setTimeout(() => { if (m.dead) m.hidden = true; }, 1400);
  P.target = null; if (P.act && P.act.mon === m) P.act = null;
  say('You defeat ' + (m.s.proper ? m.name : 'the ' + m.name.toLowerCase()) + '.', 'game');
  if (m.md.boss) logBoss(m); dropLoot(m); if (m.md.boss) H.ui.refreshBossLog(); H.ui.taskCheck();
  if (m.bar) m.bar.style.display = 'none';
}
// a monster killed by an NPC player: no loot pile for you
export function npcKill(m) {
  m.dead = true; m.target = null; m.respawnAt = W.tick + (m.s.respawnTicks || 30);
  m.actor.play('Death', true); setTimeout(() => { if (m.dead) m.hidden = true; }, 1400);
  if (P.act && P.act.mon === m) { P.act = null; P.target = null; }
  if (m.bar) m.bar.style.display = 'none';
}
function respawn(m) {
  const s = m.s; m.frozenUntil = m.freezeAgainAt = 0; m.dead = false; m.hidden = false; m.hp = m.hpMax; m.fight = null; m.e = mover(s.x, s.z); m.actor.play('Idle');
}
const qtyOf = (q) => (typeof q === 'string' && q.includes('-') ? ri(+q.split('-')[0], +q.split('-')[1]) : Math.floor(+q || 1) + (rnd() < (+q || 1) % 1 ? 1 : 0));
export function dropLoot(m) {
  const d = m.md.drops || {}, items = [];
  for (const x of d.always || []) items.push([x.item, qtyOf(x.qty)]);
  let r = rnd(); for (const x of d.table || []) { r -= x.chance; if (r < 0) { items.push([x.item, qtyOf(x.qty)]); break; } }
  for (const u of d.uniques || []) if (rnd() < u.chance) { items.push([u.item, 1]); unique(u.item); }
  if (d.slips && rnd() < d.slips.chance) { const l = d.slips.lines[ri(0, d.slips.lines.length - 1)], id = 'slip:' + l.any[ri(0, l.any.length - 1)]; items.push([id, l.qty]); say(m.name + ' drops ' + lootName(id, l.qty) + '!', 'loot', 'lv'); } // resources on a banker's slip (bosses)
  if (d.gemChance && rnd() < d.gemChance) items.push([['uncut_agate', 'uncut_garnet', 'uncut_amethyst'][ri(0, 2)], 1]);
  if (d.coins) items.push(['coins', ri(d.coins[0], d.coins[1]) * PRICE_SCALE]);
  const valid = items.filter(([id]) => id === 'coins' || DATA.items[id.replace(/^slip:/, '')]);
  if (valid.length) addLoot(m.e.tx, m.e.tz, valid);
}
function unique(id) { const S = H.S; say('A rare drop: ' + DATA.items[id].n + '!', 'loot', 'lv'); if (!S.found.includes(id)) S.found.push(id); }
export function addLoot(tx, tz, items, ownerOnly = true) {
  let L = W.loot.find((l) => l.tx === tx && l.tz === tz);
  if (!L) { L = { tx, tz, items: [], mesh: V.makeLoot(tx, tz, (items.find(([i]) => i !== 'coins') || items[0])[0]), until: W.tick + 240 }; W.loot.push(L); V.pickables.set(L.mesh.userData.hit, { kind: 'loot', ref: L }); }
  for (const [id, n] of items) { const e = L.items.find((x) => x[0] === id && isStack(id)); if (e) e[1] += n; else L.items.push([id, n]); }
  L.until = W.tick + 240; if (H.beams) H.beams.light(L);
}
export function lootName(id, n) { // '25 iron ore', 'a banker\'s slip for 25 steel bars'
  if (id.startsWith('slip:')) { const s = DATA.items[id.slice(5)].n.toLowerCase(); return 'a banker\'s slip for ' + n.toLocaleString() + ' ' + s + (n > 1 && /(bar|agate|garnet|amethyst|starglass)$/.test(s) ? 's' : ''); }
  return n > 1 ? n.toLocaleString() + ' ' + (id === 'coins' ? 'coins' : DATA.items[id].n.toLowerCase()) : aName(id);
}
function takeLoot(L) {
  let took = 0;
  for (const it of [...L.items]) { const got = addItem(it[0], it[1]); if (got) { took++; say('You pick up ' + lootName(it[0], it[1]) + '.', 'loot', 'loot'); it[1] -= got; if (it[1] <= 0) L.items.splice(L.items.indexOf(it), 1); } else { say('Your pack is full.', 'game', 'bad'); break; } }
  if (!L.items.length) removeLoot(L); else if (took && H.beams) H.beams.light(L); H.ui.renderPage();
}
function removeLoot(L) { V.V.scene.remove(L.mesh); V.pickables.delete(L.mesh.userData.hit); W.loot.splice(W.loot.indexOf(L), 1); }

// ---------- dying: your gear waits in a chest at the respawn point (economy.deathChest: 5%, capped)
function playerDies(by) {
  const S = H.S; W.dead = true; P.act = null; P.path = []; P.target = null;
  for (const m of W.monsters) if (m.target === P) { m.target = null; m.home = true; }
  P.actor.play('Death', true); say('Oh dear, you are dead!', 'game', 'bad');
  const chest = S.chest || [];
  S.inv.forEach((x, i) => { if (x && x[0] !== 'coins') { chest.push(x); S.inv[i] = null; } });
  for (const k in S.eq) if (S.eq[k]) { chest.push(S.eq[k]); S.eq[k] = null; }
  S.chest = chest;
  setTimeout(async () => {
    if (H.dungeons) H.dungeons.out(); const st = H.map.start; P.e = mover(st[0], st[1]); S.pos = [st[0], st[1]];
    if (!V.V.world.settled({ x: st[0] + 0.5, z: st[1] + 0.5 })) { H.veil && H.veil('You wake up in Hollowmere…'); await V.V.world.settle({ x: st[0] + 0.5, z: st[1] + 0.5 }); H.veil && H.veil(''); }
    V.jumpCamera(st[0] + 0.5, st[1] + 0.5);
    W.dead = false; P.hp = hpMax(S); P.actor.play('Idle'); refreshHeld();
    if (chest.length) say('Your gear is in the death chest. Talk to the banker to get it back for ' + chestFee().toLocaleString() + ' coins.', 'game', 'lv');
    H.ui.renderPage(); H.ui.renderStatus();
  }, 2600);
}
// a jump across the world (waystones, teleport spells): `to` is a tile, or a function that finds one once you're out of any dungeon. The screen is covered until the land there is ready
export async function travelTo(to, text) {
  const S = H.S; W.dead = true; P.act = null; P.path = []; P.target = null; // nothing can touch you on the way
  for (const m of W.monsters) if (m.target === P) { m.target = null; m.home = true; }
  H.veil && H.veil(text);
  try { await new Promise((r) => setTimeout(r, 300)); if (H.dungeons) H.dungeons.out(); if (typeof to === 'function') to = to(); if (!to) throw new Error('nowhere to stand'); const at = { x: to[0] + 0.5, z: to[1] + 0.5 }; P.e = mover(to[0], to[1]); S.pos = [to[0], to[1]]; await V.V.world.settle(at); V.jumpCamera(at.x, at.z); } finally { W.dead = false; H.veil && H.veil(''); }
  P.actor.play('Idle'); refreshHeld(); H.ui.renderPage(); H.ui.renderStatus();
}
export function chestFee() {
  const S = H.S, dc = (G.raw.economy && G.raw.economy.deathChest) || { rate: 0.05, capShown: 1000000 };
  const v = (S.chest || []).map(([id, n]) => [id.replace(/^slip:/, ''), n]).reduce((a, [id, n]) => a + (H.eco ? H.eco.priceOf(id) : (DATA.items[id] ? DATA.items[id].p : 0)) * n, 0);
  return Math.min(dc.capShown || 1000000, Math.ceil(v * (dc.rate || 0.05)));
}

// ---------- shop stock (shared with NPC shop runners later)
export function stockOf(shopId, id) {
  const sh = DATA.shops.find((s) => s.id === shopId), row = sh && sh.sells.find((x) => x[0] === id); if (!row) return 0;
  const k = shopId + ':' + id; if (W.stock[k] === undefined) W.stock[k] = row[2]; return W.stock[k];
}
export function takeStock(shopId, id, n) { const k = shopId + ':' + id; stockOf(shopId, id); W.stock[k] -= n; }
function restock() {
  for (const sh of DATA.shops) for (const [id, , base, secs] of sh.sells) { const k = sh.id + ':' + id; if (W.stock[k] !== undefined && W.stock[k] < base && W.tick % Math.max(1, Math.round(secs * 2 / Math.max(1, base))) === 0) W.stock[k]++; }
}
export { storeBuyPrice };

// ---------- the tick
export function tick() {
  W.tick++; H.S.ticks = (H.S.ticks || 0) + 1;
  if (!W.dead) playerTick();
  if (W.tick % 4 === 0) { // monsters far from you rest; only their return after a kill is timed
    W.near = W.monsters.filter((m) => cheb(m.e.tx, m.e.tz, P.e.tx, P.e.tz) < 50 || m.target === P);
    for (const m of W.monsters) if (m.dead && W.tick >= m.respawnAt) respawn(m);
  }
  for (const m of W.near) monsterTick(m);
  H.npcs.tick(W.tick);
  respawnSpots(); craftTick(W.tick);
  for (const L of [...W.loot]) if (W.tick > L.until) removeLoot(L);
  if (W.tick % 4 === 0) restock();
}

// ---------- each frame: place people
export function place(now) {
  const pos = (e, a) => { const [x, z] = drawPos(e, now); a.root.position.set(x, V.yAt(x, z), z); let d = e.face - a.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); a.root.rotation.y += d * 0.35; };
  pos(P.e, P.actor); if (!W.dead) wear(P.actor, H.S.eq);
  if (!W.dead && P.actor.lock <= 0) { const mv = isMoving(P.e, now, P.path.length > 0); const run = P.e.pts.length > 2 || (P.path.length > 1 && canRun()); /* what you see is how fast you go */ if (mv) P.actor.play(run ? 'Run' : 'Walk', false, 1, run ? 4 : 2); else if (!P.act || P.act.type === 'walk' || (P.act.type === 'attack' && !P.act.started)) P.actor.play('Idle'); else if (P.act.type === 'attack') P.actor.play('Idle'); }
  staff(W.monsters, P.e.tx, P.e.tz);
  for (const m of W.near) { if (m.actor.far) continue; pos(m.e, m.actor); if (!m.dead && !isFrozen(m) && m.actor.lock <= 0) m.actor.play(isMoving(m.e, now, !!(m.walk && m.walk.length) || !!m.target) ? 'Walk' : 'Idle', false, 1, 2); }
}
export function describeArea() { const a = areaAt(H.map, P.e.tx, P.e.tz); return a ? a.name : ''; }
