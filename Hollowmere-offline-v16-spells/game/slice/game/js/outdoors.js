// Work out in the open: picking wheat and flax, shearing sheep, campfires, the deep-sea boat, and the extra finds that
// some gathering spots have (perch among the minnows, gems, starglass). What each gives, its level, time and XP come from
// items.json; how fast things grow back and how long a fire burns are set here.
import { H, rnd, cheb } from './hub.js';
import { G, DATA } from './data.js';
import * as V from './view.js';
import { P, W, addItem, addXp, canAdd, faceTile, idle, setAction } from './game.js';
import { BY_MODEL } from '../../../editor/catalog.js';
import { start, stations, stationKind, stationTiles, atStation, place, unplace } from './craft.js';

const say = (t, k = 'game', c = '') => H.ui.say(t, k, c);
const world = () => V.V.world;
const low = (id) => DATA.items[id].n.toLowerCase();

// ---------- fields and sheep. bare: chance that a plant is picked clean each time; back: ticks (half seconds) to grow back
export const FIELD = {
  wheat: { gives: 'wheat', bare: 1 / 6, back: 40, begin: 'You start picking the wheat.', none: 'You wait for the wheat to grow back.' },
  flax: { gives: 'flax', bare: 1 / 6, back: 40, begin: 'You start picking the flax.', none: 'You wait for the flax to grow back.' },
  sheep: { gives: 'wool', bare: 1, back: 12, begin: 'You start shearing.', none: 'You wait for the wool to grow back.' },
};
const LOOK = { flax: 'flax', sheep: 'sheep' };
// what a map object with no station of its own is good for. Crops only count where they are drawn as wheat.
export const kindOf = (o) => (LOOK[o.look] || (o.look === 'crop' && o.model === 'wheat_clump' ? 'wheat' : o.travel === 'deep-sea' ? 'boat' : null));
const recipeFor = (kind) => G.actions.find((r) => r.station === 'anywhere' && !r.inputs.length && r.outputs.length && r.outputs[0].item === FIELD[kind].gives);
export function pick(o, kind) { const r = recipeFor(kind); if (!canAdd(FIELD[kind].gives)) return say('Your pack is full.', 'game', 'bad'); start(r, 'All', o); }

const bare = new Map(); // picked plant or shorn sheep -> { at, stand }
function strip(o, back) {
  const w = world(), b = { at: W.tick + back, stand: null }; bare.set(o, b); w.removeObject(o);
  if (o._depleted) { b.stand = { id: o.id + '_d', model: o._depleted, x: o.x, z: o.z, rot: o.rot || 0, scale: o.scale, name: o.name, examine: 'It will grow back soon.', _cat: o._cat }; w.addObject(b.stand); }
}
function regrow(o) { const w = world(), b = bare.get(o); bare.delete(o); if (b.stand) w.removeObject(b.stand); w.addObject(o); }
export const forget = (o) => { bare.delete(o); if (o._fire) fires.delete(o); }; // its piece of land was dropped
// one tick at a plant or a sheep; when it's bare you move on to the nearest one that isn't
export function fieldTick(a, finish) {
  const { r, o } = a, kind = stationKind(o), f = FIELD[kind], id = f.gives;
  if (bare.has(o)) {
    const next = stations().filter((q) => q !== o && stationKind(q) === kind && !bare.has(q) && cheb(q.x, q.z, P.e.tx, P.e.tz) <= 14).sort((p, q) => Math.hypot(p.x - P.e.tx, p.z - P.e.tz) - Math.hypot(q.x - P.e.tx, q.z - P.e.tz))[0];
    if (!next) { if (!a.waits) { a.waits = true; say(f.none, 'skill'); } P.actor.play('Idle'); return; }
    a.o = next; a.pathed = false; a.next = r.ticks; a.waits = false; if (!atStation(next)(P.e.tx, P.e.tz)) return;
  }
  const t = stationTiles(a.o)[0]; faceTile(P.e, t[0], t[1]);
  if (!a.started) { a.started = true; a.next = r.ticks; say(f.begin, 'skill'); V.setHeld(P.actor, r.tool || null); P.borrowed = true; }
  P.actor.play('Fish', false, 1);
  if (--a.next > 0) return;
  a.next = r.ticks;
  if (!canAdd(id)) return finish(a, 'Your pack is full.');
  addItem(id, r.outputs[0].qty); say(kind === 'sheep' ? 'You shear some wool.' : 'You pick some ' + low(id) + '.', 'skill'); a.made++;
  if (r.xp) addXp(r.skill, r.xp);
  H.ui.renderPage(); H.ui.taskCheck();
  if (rnd() < f.bare) strip(a.o, f.back);
  if (!canAdd(id)) finish(a, 'Your pack is full.');
}

// ---------- campfires: a tinderbox and any logs. You can cook on one like a range, though food burns more easily
const FIRE = 'Bonfire_Lit', BURNS = 300, fires = new Map(); let fireNo = 0; // burns for 2 and a half minutes
const clear = (x, z) => { const w = world(); return w.isReady(x, z) && !V.grid().isBlocked(x, z) && !V.buildingAt(null, x, z) && !(V.grid().surfaceY && V.grid().surfaceY[z * w.W + x] > -99); };
export function lightFire(log) {
  const { tx, tz } = P.e, a90 = G.actions.find((r) => r.tool === 'tinderbox' && !r.outputs.length);
  if (V.buildingAt(null, tx, tz) || (H.dungeons && H.dungeons.inside())) return say('You can\'t light a fire in here.', 'game', 'bad');
  if (!clear(tx, tz) || stations().some((o) => cheb(Math.floor(o.x), Math.floor(o.z), tx, tz) < 1)) return say('You can\'t light a fire here.', 'game', 'bad');
  world().ensure(FIRE); // its model, ready by the time the logs catch
  setAction({ type: 'make', r: { ...a90, inputs: [{ item: log, qty: 1 }] }, o: null, fire: log, left: 1, made: 0, burnt: 0 });
}
export function placeFire() {
  const w = world(), { tx, tz } = P.e;
  const o = { id: 'fire' + ++fireNo, model: FIRE, x: tx + 0.5, z: tz + 0.5, rot: rnd() * 6, scale: 2.2, station: 'range', name: 'Campfire', examine: 'Good for cooking, while it lasts.', _fire: true, _tiles: [[tx, tz]], _cat: BY_MODEL[FIRE], _model0: FIRE, _scale0: 2.2 };
  fires.set(o, W.tick + BURNS); say('The fire catches, and the logs begin to burn.', 'skill'); H.ui.renderPage();
  Promise.resolve(w.ensure(FIRE)).then(() => { if (fires.has(o)) { w.addObject(o); place(o); } });
  const to = [[-1, 0], [1, 0], [0, 1], [0, -1]].map(([x, z]) => [tx + x, tz + z]).find(([x, z]) => !V.grid().isBlocked(x, z)); // you step back from it
  if (to) { P.path = [to]; P.e.face = Math.atan2(tx - to[0], tz - to[1]); }
}
function burnOut(o) {
  fires.delete(o); unplace(o); world().removeObject(o);
  if (P.act && P.act.o === o) { P.act = null; idle(); say('The fire has burned out.', 'game'); if (H.ui.openWin === 'make') H.ui.closeWin(); }
}

export function tick(t) {
  if (H.dungeons && H.dungeons.inside()) return; // fields and fires belong to the land above: they catch up when you come out
  for (const [o, b] of bare) if (t >= b.at) regrow(o);
  for (const [o, end] of fires) if (t >= end) burnOut(o);
}

// ---------- the deep-sea boat at Driftwood Harbour: halibut and squid, from the pier beside it
export function boatTiles(o) { const x = Math.floor(o.x), z = Math.floor(o.z), out = []; for (let i = -2; i <= 2; i++) for (let k = -3; k <= 3; k++) out.push([x + i, z + k]); return out; }
export function fishFrom(o, r) {
  const n = G.node[r.station.slice(5)], spots = (o._spots = o._spots || {});
  // boats don't swim off the way a shoal does, so this spot never runs out
  const spot = (spots[n.id] = spots[n.id] || { o, node: { ...n, depletes: { stepPerItem: 1e-12 } }, tiles: stationTiles(o), depleted: false, got: 0, users: new Set(), home: [o.x, o.z], name: o.name });
  setAction({ type: 'gather', spot, tile: null });
}

// ---------- more than one catch at a spot, and more than one thing from a rock
// other fish the map says live at a spot, for its right-click menu: [['Bait (perch)', go], ...]
export function alsoFish(sp) {
  return ((sp.o.skill && sp.o.skill.also) || []).map((k) => G.node[k]).filter((n) => n && !sp.depleted).map((n) => [(n.tool === 'fishing_rod' ? 'Bait' : 'Fish') + ' (' + low(n.gives).replace(/^raw /, '') + (n.level > 1 ? ', level ' + n.level : '') + ')', () => setAction({ type: 'gather', spot: sp, node: n, tile: sp.tiles[0] })]);
}
// what one success gives: the usual item first, then anything rare. A gem rock gives one gem picked by its chances.
export function gatherRoll(n) {
  const outs = (G.actions.find((r) => r.station === 'node:' + n.id) || { outputs: [] }).outputs;
  if (DATA.items[n.gives]) return [n.gives, ...outs.filter((x) => x.chance && x.item !== n.gives && rnd() < x.chance).map((x) => x.item)];
  let k = rnd(); for (const x of outs) { k -= x.chance || 1; if (k < 0) return [x.item]; } return [outs[outs.length - 1].item];
}
