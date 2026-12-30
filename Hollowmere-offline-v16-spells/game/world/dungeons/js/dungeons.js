// Dungeons: going in, moving between floors, coming out, what lives there and how bosses fight.
// Nothing here is about one dungeon. A dungeon is a file, world/dungeons/<id>.json; list its id in OPEN and it can be
// entered from the map object that carries dungeon: '<id>'. See README.md for adding the next one.
//
// While you're inside, the floor stands in for the big world (V.V.world, V.V.map, H.map). The big world stays in memory
// with its people sent home, so walking out is instant. Your saved position stays at the door outside and the spot
// inside is saved next to it (S.delve), so a save made in here also opens in a copy of the game that has no dungeons.
import { H, TICK_MS, ri, rnd, cheb } from '../../../slice/game/js/hub.js';
import { G, DATA } from '../../../slice/game/js/data.js';
import * as V from '../../../slice/game/js/view.js';
import * as Gm from '../../../slice/game/js/game.js';
import * as Npc from '../../../slice/game/js/npcs.js';
import * as WM from '../../../slice/game/js/worldmap.js';
import { DungeonFloor } from './floor.js';
import { sliceMaterial } from '../../../slice/models/js/slice-models.js';
import { held } from '../../../slice/models/dungeons/kit.js';

export const OPEN = ['old-barrow', 'smugglers-grotto'];
const BASE = '../../world/dungeons/', { W, P } = Gm;
const files = new Map(), floors = new Map(); // id -> its file, id/floor -> DungeonFloor
const back = new Map(); // monster -> tick it returns, so leaving a floor doesn't bring it back early
let over = null, cur = null, busy = false; // the big world as it was, and where you are: { d, i, floor, piece }
const say = (t, c = '') => H.ui.say(t, 'game', c);

// ---------- files and floors
async function file(id) { if (!files.has(id)) { const r = await fetch(BASE + id + '.json'); if (!r.ok) throw new Error('dungeon ' + id + ' ' + r.status); files.set(id, await r.json()); } return files.get(id); }
const making = new Map(); // floors on their way, so walking down before one is done waits for it instead of starting over
function floorOf(d, i, calm = false) {
  const k = d.id + '/' + i; if (floors.has(k)) return Promise.resolve(floors.get(k)); let q = making.get(k);
  if (!q) { const f = new DungeonFloor(d, d.floors[i], over ? over.world : V.V.world); q = { f, p: makeFloor(d, i, k, f).finally(() => making.delete(k)) }; making.set(k, q); } if (!calm) q.f.hurry(); return q.p;
}
async function makeFloor(d, i, k, f) {
  bodies(); await V.V.SM.load([...new Set(d.floors[i].spawns.map((s) => BODY[s.body] || V.V.SM.manifest.monsters[s.monsterId]))].filter((m) => V.V.SM.manifest.models[m])); bodies(); await f.build(); floors.set(k, f);
  for (const [q, o] of floors) if (floors.size > 3 && o !== f && !(cur && cur.floor === o)) { o.dispose(); floors.delete(q); break; } return f; // one dungeon's worth stays ready
}
// monsters that share a rule card but look different: their own copy of a model, so sizes never leak into the big world
const BODY = { barrow_rat: 'field_rats', old_crawler: 'smugglers_grotto_sea_caves_and_crawlers' }, SIZE = { barrow_rat: 2.6, old_crawler: 1.35 }, HIT = { barrow_rat: { height: 0.7, radius: 0.5 }, old_crawler: { height: 0.95, radius: 1.0 } }, GAIT = { barrow_rat: { Walk: 1.4 }, old_crawler: { Walk: 1.4 } };
function bodies() { const M = V.V.SM; for (const id in BODY) { const src = M.src.get(BODY[id]); if (!src || M.src.has(id)) continue; const m = M.manifest.models[BODY[id]]; M.src.set(id, src); M.manifest.models[id] = { ...m, height: m.height * SIZE[id], hit: HIT[id], gaitSpeed: GAIT[id] }; } }

// ---------- swapping worlds
function park() { // the big world: everyone goes home, nothing is thrown away
  const w = V.V.world; over = { world: w, map: H.map, vmap: V.V.map, pic: V.V.overview, marks: WM.F.list, loot: W.loot, want: Npc.N.want };
  for (const s of W.spots) if (s.depleted && s.stand) { w.removeObject(s.stand); w.addObject(s.o); s.stand = null; }
  Npc.clearPlayers(); for (const p of w.pieces.values()) if (p.state === 3) w.on.remove(p); for (const L of W.loot) L.mesh.visible = false; w.root.visible = false;
}
function unpark() {
  const o = over, w = o.world; over = null; Object.assign(V.V, { world: w, map: o.vmap, overview: o.pic }); H.map = o.map; WM.F.list = o.marks; W.loot = o.loot; for (const L of W.loot) L.mesh.visible = true; w.root.visible = true; Npc.clearPlayers(); Npc.N.want = o.want;
  for (const p of w.pieces.values()) if (p.state === 3) for (const _ of w.on.add(p) || []); farAgain();
}
function farAgain() { // view.js only works out how far you see when the zoom or the graphics level changes: nudge it, so the big world gets its own fog back
  const C = V.CAM, z = C.zoom, d = C.dist; if (V.setZoom) { V.setZoom(z > 30 ? z - 1 : z + 1); C.zoom = z; C.dist = d; } V.setQuality(V.V.quality);
}
function leaveFloor() {
  if (!cur) return; const { floor, piece } = cur; for (const m of W.monsters) if (m.piece === piece && m.dead) back.set(m.s.id, m.respawnAt); Npc.clearPlayers(); Gm.removePiece(piece); W.near = []; slams.length = 0; shutPaid();
  floor.loot = W.loot; for (const L of W.loot) L.mesh.visible = false; W.loot = []; for (const [h] of floor.hits) V.pickables.delete(h); floor.hide(V.V); cur = null;
}
function stand(d, i, floor, at) {
  if (!cur) park(); else leaveFloor(); const F = d.floors[i]; Object.assign(V.V, { world: floor, map: floor.map, overview: floor.picture }); H.map = floor.map; floor.show(V.V);
  const piece = { id: d.id + '/' + F.id, objects: [], spawns: F.spawns }; cur = { d, i, floor, piece }; W.loot = floor.loot || []; for (const L of W.loot) L.mesh.visible = true;
  for (const _ of Gm.addPiece(piece)); for (const m of W.monsters) if (m.piece === piece) wake(m); for (const [h, o] of floor.hits) V.pickables.set(h, { kind: 'object', ref: o });
  Npc.N.want = F.spawns.some((s) => s.boss) ? 0 : Math.min(2, over.want); WM.F.list = marks(d, F); put(at);
}
function put(at) { P.e = Gm.mover(at[0], at[1]); P.path = []; P.act = null; P.target = null; V.hideMarker(); V.jumpCamera(at[0] + 0.5, at[1] + 0.5); P.actor.play('Idle'); H.ui.renderPage(); H.ui.renderStatus(); }
function marks(d, F) { // what the map shows in here
  const out = F.objects.filter((o) => o.use).map((o) => ({ kind: 'service', x: o.x, z: o.z, icon: 'travel_glyph', label: o.name + (o.use === 'out' ? ' (way out)' : '') })), by = new Map();
  for (const s of F.spawns) { const r = F.rooms.find((q) => s.x >= q.x0 && s.x < q.x1 && s.z >= q.z0 && s.z < q.z1), k = s.monsterId + '|' + s.name + '|' + (r ? r.id : ''); (by.get(k) || by.set(k, []).get(k)).push(s); }
  for (const g of by.values()) { const md = G.monster[g[0].monsterId], lvs = g.map((s) => s.lv || md.level), lo = Math.min(...lvs), hi = Math.max(...lvs); out.push({ kind: 'monster', x: g.reduce((a, s) => a + s.x + 0.5, 0) / g.length, z: g.reduce((a, s) => a + s.z + 0.5, 0) / g.length, face: 'monsters:' + g[0].monsterId, label: g[0].name + ' (level ' + (lo < hi ? lo + ' to ' + hi : lo) + (md.boss ? ', boss)' : ')'), n: g.length, lv: hi }); } return out;
}

// ---------- the doors
export const inside = () => !!cur;
async function cover(text, work) { // the screen is covered while the next place is made ready
  if (busy) return; busy = true; W.dead = true; P.act = null; P.path = []; P.target = null; H.ui.closeWin(); for (const m of W.monsters) if (m.target === P) { m.target = null; m.home = true; } H.veil && H.veil(text);
  try { await new Promise((r) => setTimeout(r, 260)); await work(); } catch (e) { console.error('dungeon', e); say('The way is blocked. Try again in a moment.', 'bad'); } finally { W.dead = false; busy = false; H.veil && H.veil(''); }
}
export async function enter(id) { await cover('Climbing down…', async () => { const d = await file(id), f = await floorOf(d, 0), l = d.floors[0].links[0]; stand(d, 0, f, [l.x, l.z]); say(d.enter || 'You go inside.', 'sys'); }); if (cur) ahead(); }
function ahead() { const { d, i } = cur; if (d.floors[i + 1]) setTimeout(() => cur && cur.d === d && file(d.id).then(() => floorOf(d, i + 1, true)).catch(() => {}), 4000); } // the next floor gets ready while you fight
async function go(use) {
  const { d, i } = cur; if (use === 'out') return cover('Back to the open air…', async () => { out(); await settle(); });
  const j = i + (use === 'down' ? 1 : -1); await cover(use === 'down' ? 'Climbing down…' : 'Climbing up…', async () => { const f = await floorOf(d, j), l = d.floors[j].links.find((x) => x.use === (use === 'down' ? (j ? 'up' : 'out') : 'down')); stand(d, j, f, [l.x, l.z]); say(d.name + ': ' + d.floors[j].name + '.', 'sys'); }); ahead();
}
// Straight back to the big world, at the door you came in by. Dying and long-distance travel call this too, then move you on.
export function out() { if (!cur) return; leaveFloor(); unpark(); delete H.S.delve; put(H.S.pos); }
async function settle() { const w = V.V.world, at = { x: P.e.tx + 0.5, z: P.e.tz + 0.5 }; if (!w.settled(at)) await w.settle(at); }

// ---------- called by the game
// Each game tick, with the tile you're on. True means "you're in a dungeon", and the saved position outside stays put.
export function step(tx, tz) {
  if (!cur) return false; H.S.delve = { id: cur.d.id, floor: cur.i, x: tx, z: tz }; shutPaid(); for (const m of W.monsters) if (m.on && m.dead) { m.on = false; if (m.s.boss.volley) calm(m); }
  for (let k = slams.length - 1; k >= 0; k--) { const s = slams[k]; if (s.m.dead || !W.monsters.includes(s.m)) { slams.splice(k, 1); cur.floor.mark(null); } } return true;
}
export const sees = (ax, az, bx, bz) => !cur || cur.floor.sees(ax, az, bx, bz);
// What a click on something does here, or null if it's nothing of ours.
export function describe(o) {
  if (!cur) { const id = o.dungeon, d = id && OPEN.includes(id) && (H.map.index.dungeons || []).find((x) => x.id === id); if (!d) return null; const tx = Math.floor(o.x), tz = Math.floor(o.z), act = use((a, b) => cheb(a, b, tx, tz) <= 1, [tx, tz + 1], () => enter(id)); return { verb: 'Enter', name: d.name + ' (levels ' + d.level[0] + ' to ' + d.level[1] + ')', go: act, more: [['Examine', () => say(o.examine || d.name + '.')]] }; }
  if (!o.tiles) return null; const look = ['Examine', () => say(o.examine || o.name + '.')]; if (o.stake) { const m = W.monsters.find((q) => q.s.boss && q.s.boss.fee); if (m && !m.dead && !paid(m)) return { verb: 'Put down a stake', name: o.name, go: () => askFee(m), more: [look] }; } const act = o.use && use((a, b) => o.tiles.some(([x, z]) => Gm.adjacent(a, b, x, z)), o.tiles[0], () => { Gm.faceTile(P.e, Math.floor(o.x), Math.floor(o.z)); go(o.use); });
  return act ? { verb: o.verb || (o.use === 'down' ? 'Climb down' : 'Climb up'), name: o.name, go: act, more: [look] } : { verb: 'Examine', name: o.name, go: look[1], more: [] };
}
const use = (reach, tile, then) => () => Gm.setAction({ type: 'use', tile, reach, then });
// Back where you were when the game was closed. Anything odd in the save and you simply wake at the door outside.
export async function resume() {
  const s = H.S.delve; if (!s) return; delete H.S.delve; if (!OPEN.includes(s.id)) return;
  try { const d = await file(s.id), i = Number.isInteger(s.floor) && d.floors[s.floor] ? s.floor : 0, F = d.floors[i], boss = F.spawns.some((q) => q.boss), f = await floorOf(d, i), l = F.links[0], ok = !boss && Number.isInteger(s.x) && Number.isInteger(s.z) && s.x >= 0 && s.z >= 0 && s.x < f.W && s.z < f.D && f.reach[s.z * f.W + s.x]; stand(d, i, f, ok ? [s.x, s.z] : [l.x, l.z]); H.S.delve = { id: d.id, floor: i, x: P.e.tx, z: P.e.tz }; ahead(); } catch (e) { console.warn('could not go back into the dungeon', e); if (cur) out(); }
}
export function mount() {
  H.dungeons = { inside, step, sees, describe, foe, holdsBack, out, enter, resume, get cur() { return cur; } };
  const ix = H.map.index; for (const d of ix.dungeons || []) if (OPEN.includes(d.id)) d.open = true; WM.buildFeatures();
}

// ---------- what lives here
function wake(m) {
  const s = m.s; if (s.lv) grade(m, s.lv); if (s.body && V.V.SM.src.has(s.body)) { m.body = s.body; m.dress = (a) => { a.root.children[0].scale.setScalar(SIZE[s.body] || 1); }; } if (s.examine) m.md = { ...m.md, examine: s.examine };
  if (s.boss && s.boss.holds) { const h = s.boss.holds; m.dress = (a) => { const bone = a.root.getObjectByName(h.bone); if (!bone || bone.getObjectByName('held')) return; const w = held(h.kind, sliceMaterial('vc')); w.position.set(...h.at); w.rotation.set(...h.turn); w.scale.setScalar(h.scale); bone.add(w); }; }
  m.ai = s.boss ? boss : s.aggro ? hunts : null; if (s.boss) m.simFoe = m; const t = back.get(s.id); back.delete(s.id); if (t > W.tick) Object.assign(m, { dead: true, hidden: true, hp: 0, respawnAt: t });
}
// One rule card covers a whole floor; lv on a spawn makes this one a little weaker or stronger, with its XP to match.
function grade(m, lv) { const k = 1 + (lv - m.md.level) * 0.035, md = m.md, c = md.combat || {}, d = c.defenceRating || {}; m.md = { ...md, level: lv, hp: Math.round(md.hp * k), combat: { ...c, accuracyRating: (c.accuracyRating || 1) * k, defenceRating: { melee: d.melee * k, ranged: d.ranged * k, magic: d.magic * k } } }; m.level = lv; m.hp = m.hpMax = m.md.hp; }
// Comes for you when you're close and in sight, but only one at a time: the next one waits until you're free.
const fighting = (but) => W.near.some((o) => o !== but && !o.dead && o.target === P);
function hunts(m) { if (!m.target && !m.home && !(m.simFoe && !m.simFoe.gone) && !W.dead && cheb(m.e.tx, m.e.tz, P.e.tx, P.e.tz) <= m.s.aggro && !fighting(m) && sees(m.e.tx, m.e.tz, P.e.tx, P.e.tz)) { m.target = P; m.atkT = 2; } return false; }

// ---------- bosses. spawn.boss = { zone: [x, z, radius] or [x0, z0, x1, z1], fee, and how it fights: slam: {...} or volley: {...} with keg: {...} }
const slams = [];
const inZone = ([a, b, c, d]) => (d === undefined ? Math.hypot(P.e.tx + 0.5 - a, P.e.tz + 0.5 - b) <= c : P.e.tx >= a && P.e.tx <= c && P.e.tz >= b && P.e.tz <= d);
function boss(m) { // true = the boss is busy this tick, the usual walking and hitting is skipped
  const b = m.s.boss, here = !W.dead && inZone(b.zone), first = (b.slam || b.volley).every;
  if (!here) { calm(m); if (m.target) { m.target = null; m.home = true; } m.on = false; return false; }
  if (b.fee && !paid(m)) { if (m.target) { calm(m); m.target = null; m.home = true; } if (!m.asked) { m.asked = true; V.say(m, b.ask, 4200); say(b.askLine.replace('{fee}', b.fee.toLocaleString()), 'lv'); } return false; }
  if (!m.target) { if (cheb(m.e.tx, m.e.tz, P.e.tx, P.e.tz) > m.s.aggro) return false; m.target = P; m.home = false; m.atkT = 4; }
  if (!m.on) { m.on = true; m.next = first; if (b.greet) V.say(m, b.greet, 2600); } // you may have started it, from across the room
  if (b.volley) return captain(m);
  if (m.slam) { if (--m.slam.t <= 0) land(m); return true; }
  if (--m.next <= 0) { slam(m, false); return true; } return false;
}
function calm(m) { if (m.slam) endSlam(m); if (m.volley || m.kegs && m.kegs.length) { m.volley = null; m.kegs = []; if (cur) { cur.floor.mark(null); cur.floor.clearFx(); } } m.dazed = 0; }

// ---------- a boss who fights for money. You pay for one fight and it stays paid until you win it: dying, leaving and closing
// the game don't cost you a second stake. S.stakes = { dungeon id: 1 }.
const paid = (m) => !m.s.boss.fee || !!(cur && H.S.stakes && H.S.stakes[cur.d.id]);
function shutPaid() { if (!cur || !H.S.stakes || !H.S.stakes[cur.d.id]) return; const m = W.monsters.find((q) => q.piece === cur.piece && q.s.boss && q.s.boss.fee); if (!m || !m.dead) return; m.asked = false; delete H.S.stakes[cur.d.id]; if (!Object.keys(H.S.stakes).length) delete H.S.stakes; } // she's beaten: the stake is used up
export function holdsBack(m) { if (!cur || !m.s.boss || paid(m)) return false; askFee(m); return true; }
export function foe(m) { return cur && m.s.boss && !m.dead && !paid(m) ? { verb: 'Challenge', name: m.name + ' (level ' + m.level + '), ' + m.s.boss.fee.toLocaleString() + ' coins a fight', go: () => askFee(m) } : null; }
function askFee(m) {
  if (m.dead) return; const b = m.s.boss, n = b.fee, have = Gm.coinsHeld(), ok = have >= n, c = (id, t, lines, off) => '<button class="choice" id="' + id + '"' + (off ? ' disabled style="opacity:.5;cursor:default"' : '') + '><b>' + t + '</b>' + lines.map((l) => '<span>' + l + '</span>').join('') + '</button>';
  H.ui.win('confirm', 'Fight ' + m.name + '?', '<p>' + b.terms + '</p><p>One fight costs <b>' + n.toLocaleString() + ' coins</b>. It stays paid until you beat her, even if you leave or die.</p><div class="choices">' + c('stakeyes', 'Put down ' + n.toLocaleString() + ' coins', [ok ? 'You have ' + have.toLocaleString() + ' coins in your pack.' : 'You only have ' + have.toLocaleString() + ' coins in your pack. The bank has the rest, if you have it.'], !ok) + c('stakeno', 'Not now', ['Nothing is paid.']) + '</div>', { label: 'Fight ' + m.name });
  const yes = document.getElementById('stakeyes'), no = document.getElementById('stakeno'); if (no) no.onclick = () => H.ui.closeWin(); if (yes && ok) yes.onclick = () => { H.ui.closeWin(); pay(m); };
}
function pay(m) { if (!cur || m.dead || paid(m) || !W.monsters.includes(m)) return; if (!Gm.takeCoins(m.s.boss.fee)) return say('You need ' + m.s.boss.fee.toLocaleString() + ' coins in your pack.', 'bad'); H.S.stakes = { ...H.S.stakes, [cur.d.id]: 1 }; H.ui.renderPage(); say('You put ' + m.s.boss.fee.toLocaleString() + ' coins on the barrel.', 'sys'); if (H.game && inZone(m.s.boss.zone)) Gm.attack(m); }

// ---------- Captain Vessa. She fights blade to blade, and in between she uses her ship: a lit powder keg at your feet, or the guns
// along the wall. The guns fire down every other lane; below half health the rest fire right after, so you step out and back.
function captain(m) {
  const b = m.s.boss, k = b.keg; m.kegs = m.kegs || []; for (const g of [...m.kegs]) if (--g.t <= 0) blast(m, g);
  if (m.dead) return true; if (m.volley) { if (--m.volley.t <= 0) fire(m); return true; }
  if (m.dazed > 0) { m.dazed--; m.atkT = Math.max(m.atkT, 2); return true; }
  if (!m.kegs.length && --m.next <= 0) { m.turn = !m.turn; if (m.turn) { throwKegs(m, k); return true; } volley(m, laneOf(b.volley, P.e.tz) % 2, false); return true; }
  return false;
}
const told = (m, key, text) => { m.told = m.told || {}; if (!m.told[key]) { m.told[key] = true; say(text, 'lv'); } }, low = (m) => m.hp < m.hpMax * m.s.boss.twiceBelow;
const laneOf = (v, z) => Math.max(0, Math.min(v.lanes - 1, Math.floor((z - v.z0) / v.deep)));
const open = (x, z) => { const F = cur.floor; return x >= 0 && z >= 0 && x < F.W && z < F.D && !F.dark[z * F.W + x] && F.kind[z * F.W + x] !== '~'; };
function throwKegs(m, k) {
  const at = [[P.e.tx, P.e.tz]]; if (low(m)) { const c = [[4, 0], [-4, 0], [0, 4], [0, -4]].map(([a, b]) => [P.e.tx + a, P.e.tz + b]).filter(([x, z]) => open(x, z)); if (c.length) at.push(c[ri(0, c.length - 1)]); }
  m.walk = null; Gm.faceTile(m.e, P.e.tx, P.e.tz); m.actor.play('Attack', true, 1.1); V.say(m, k.says[ri(0, k.says.length - 1)], 1800); told(m, 'keg', k.tell); const F = cur.floor, from = [m.e.tx + 0.5, m.e.tz + 0.5];
  for (const [x, z] of at) { const tiles = []; for (let j = -k.size; j <= k.size; j++) for (let i = -k.size; i <= k.size; i++) if (open(x + i, z + j) && F.sees(x, z, x + i, z + j)) tiles.push([x + i, z + j]);
    const y = F.heightAt(x + 0.5, z + 0.5), mesh = F.thing('keg', from[0], 1, from[1]), g = { x, z, tiles, t: k.fuse, mark: F.addMark(tiles, k.fuse * TICK_MS / 1000, { R: k.size + 0.5, at: [x + 0.5, z + 0.5] }) }; const glow = F.spark(0.1, 0.96, 0.04, 0.12, '#ffc060'); mesh.add(glow);
    g.fx = F.play(mesh, (o, t) => { const q = Math.min(1, t / 0.55); o.position.set(from[0] + (x + 0.5 - from[0]) * q, y + (1 - q) * 1.1 + Math.sin(q * 3.1416) * 1.3, from[1] + (z + 0.5 - from[1]) * q); o.rotation.set((1 - q) * 5, 0, (1 - q) * 3); glow.scale.setScalar(0.1 + 0.05 * Math.sin(t * 40) + 0.03 * t); return false; }); m.kegs.push(g); }
}
function blast(m, g) {
  const k = m.s.boss.keg, F = cur.floor, on = (e) => g.tiles.some(([x, z]) => x === e.tx && z === e.tz); m.kegs.splice(m.kegs.indexOf(g), 1); F.stop(g.fx); F.burst(g.mark); F.boom(g.x + 0.5, g.z + 0.5, k.size + 0.6); if (!m.kegs.length) m.next = low(m) ? m.s.boss.volley.everyLow : m.s.boss.volley.every;
  if (on(m.e) && m.hp > 1) { const d = Math.min(m.hp - 1, k.self); m.hp -= d; V.splat(m, d); V.hpBar(m); m.dazed = k.daze; m.actor.play('Hit', true); V.say(m, k.ouch, 1600); told(m, 'self', k.tellSelf); m.burnt = (m.burnt || 0) + 1; }
  if (on(P.e) && !W.dead) { m.caught = (m.caught || 0) + 1; Gm.hurt(ri(k.dmg[0], k.dmg[1]), m); } else m.dodged = (m.dodged || 0) + 1;
}
function volley(m, odd, again) {
  const v = m.s.boss.volley, F = cur.floor, warn = again ? v.warnAgain : v.warn, tiles = [], lanes = []; for (let l = 0; l < v.lanes; l++) if (l % 2 === odd) { lanes.push(l); for (let z = v.z0 + l * v.deep; z < v.z0 + (l + 1) * v.deep; z++) for (let x = v.x0; x <= v.x1; x++) if (open(x, z)) tiles.push([x, z]); }
  m.volley = { t: warn, odd, again, tiles, lanes }; m.walk = null; m.actor.play('Attack', true, 0.6); V.say(m, (again ? v.saysAgain : v.says)[ri(0, (again ? v.saysAgain : v.says).length - 1)], 2000); told(m, again ? 'again' : 'volley', again ? v.tellAgain : v.tell);
  F.addMark(tiles, warn * TICK_MS / 1000, { ring: false, sweep: [v.x0, v.x1 + 1] }); for (const l of lanes) { const z = v.z0 + (l + 0.5) * v.deep; F.play(F.spark(v.gun - 0.1, 0.98, z, 0.1, '#ffc060'), (o, t) => { o.scale.setScalar(0.09 + 0.05 * Math.sin(t * 37 + l) + 0.05 * t); return t > warn * TICK_MS / 1000; }); }
}
function fire(m) {
  const v = m.s.boss.volley, q = m.volley, F = cur.floor; m.volley = null; F.burst(); for (const l of q.lanes) { const z = v.z0 + (l + 0.5) * v.deep, x0 = v.gun + 1, far = v.x1 + 1 - x0; F.play(F.spark(x0, 0.68, z, 0.6, '#ffb45a'), (o, t) => { o.scale.setScalar(0.4 + t * 3.4); o.material.opacity = 0.9 * (1 - t / 0.28); return t > 0.28; }); F.play(F.ball(x0, 0.66, z, 0.17), (o, t) => { o.position.x = x0 + far * t / 0.4; return t > 0.4; }); }
  if (q.tiles.some(([x, z]) => x === P.e.tx && z === P.e.tz)) { m.caught = (m.caught || 0) + 1; Gm.hurt(ri(v.dmg[0], v.dmg[1]), m); } else m.dodged = (m.dodged || 0) + 1;
  m.next = low(m) ? v.everyLow : v.every; m.atkT = Math.max(m.atkT, 2); if (!q.again && !W.dead && low(m)) volley(m, 1 - q.odd, true);
}

// ---------- the Barrow Warden's slam: the boss stops, the ground under you lights up, and a ring closes in. Step off before it lands and it misses.
function slam(m, again) {
  const s = m.s.boss.slam, tiles = [], F = cur.floor; for (let z = -s.size; z <= s.size; z++) for (let x = -s.size; x <= s.size; x++) if (!F.dark[(P.e.tz + z) * F.W + P.e.tx + x]) tiles.push([P.e.tx + x, P.e.tz + z]);
  m.slam = { t: again ? s.warnAgain : s.warn, tiles, again }; if (!slams.includes(m.slam)) slams.push({ m }); m.walk = null; Gm.faceTile(m.e, P.e.tx, P.e.tz); F.mark(tiles, m.slam.t * TICK_MS / 1000); const swing = m.actor.acts && m.actor.acts.Attack; m.actor.play('Attack', true, swing ? swing.getClip().duration / (m.slam.t * TICK_MS / 1000) : 0.4); V.say(m, s.says[ri(0, s.says.length - 1)], 1800); if (!m.warned) { m.warned = true; say(s.tell, 'lv'); }
}
function land(m) {
  const s = m.s.boss.slam, q = m.slam; m.slam = null; slams.length = 0; cur.floor.burst(); m.next = s.every; m.atkT = Math.max(m.atkT, 2);
  if (q.tiles.some(([x, z]) => x === P.e.tx && z === P.e.tz)) { Gm.hurt(ri(s.dmg[0], s.dmg[1]), m); m.caught = (m.caught || 0) + 1; } else m.dodged = (m.dodged || 0) + 1;
  if (!q.again && !W.dead && m.hp < m.hpMax * s.twiceBelow) slam(m, true); // below half health he does it twice
}
function endSlam(m) { m.slam = null; slams.length = 0; if (cur) cur.floor.mark(null); }
