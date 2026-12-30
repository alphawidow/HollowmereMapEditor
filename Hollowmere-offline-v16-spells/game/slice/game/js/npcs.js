// People: townsfolk from the map (banker, shopkeepers, villagers, the Trading Post clerk) and NPC players
// from the Exchange simulation, drawn when they're doing something in this area. The miner you see here
// is the same simulated player who sells ore on the Exchange, with the same levels, bank and log.
import { H, ri, rnd, pick, cheb } from './hub.js';
import { G, DATA } from './data.js';
import * as V from './view.js';
import { W, P, mover, moveTo, faceTile, stepToward, adjacent, gatherSuccess, isMoving, drawPos, staff, unstaff } from './game.js';
import { stations } from './craft.js';
import { SKILLS } from './state.js';
import { skillsOf } from './players.js';
import { findPath, buildingAt } from './view.js';
import { wear } from './worn.js';

export const N = { town: [], players: new Map(), want: 10 };
const LINES = {
  talk: ['Lovely evening for it.', 'The goblins have been raiding the old farm again.', 'Mind the skeletons past the east fields.', 'They say the Exchange clerk never sleeps.', 'Copper and tin make bronze, if you can find a furnace.', 'The Gilded Eel does a fine stew.'],
  bank: ['Welcome to the bank.'], shop: ['Have a look at my wares.'], exchange: ['Buying or selling? Every offer goes on the board.'],
};

// ---------- townsfolk
// a piece of land arrives with its townsfolk (stream.js); they get a body when you come near
export function addPiece(piece) {
  for (const s of piece.spawns) {
    if (s.kind !== 'npc') continue; const role = s.role || 'talk', B = buildingAt(null, s.x, s.z);
    const n = { s, piece, role, name: s.name || cap(role), e: mover(s.x, s.z), counter: role === 'bank' || role === 'shop' || role === 'exchange', wanders: role === 'talk' && s.wander !== 0, home: [s.x, s.z], says: s.says, wanderT: ri(4, 12), shop: s.shopId || s.shop || (role === 'shop' ? shopFor(s) : null), actor: V.FAR, kind: 'npc', body: townModel(s, role), place: B && B.name };
    n.e.face = s.facing || 0; N.town.push(n);
  }
}
export function removePiece(piece) { for (const n of N.town) if (n.piece === piece) { unstaff(n); V.dropOverlays(n); } N.town = N.town.filter((n) => n.piece !== piece); }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// slice model for a townsperson: by the map's look, then by shop, then by role
const LOOK_MODEL = { banker: 'npc_banker', shopkeeper: 'npc_mira', smith: 'npc_hm_smithy', exchange_clerk: 'npc_exchange_clerk', farmer: 'npc_villager_farmer', guard: 'npc_town_guard', innkeeper: 'npc_innkeeper', fisher: 'npc_fisher', villager: 'npc_villager_woman', child: 'npc_villager_child' };
function townModel(s, role) { const npcs = (V.V.SM && V.V.SM.manifest.npcs) || {}, has = (id) => id && V.V.SM && V.V.SM.manifest.models[id]; if (npcs[s.look]) return npcs[s.look]; const l = V.V.SM && s.look && V.V.SM.modelForLook(s); if (l && has(l.model)) return l.model; return (has(LOOK_MODEL[s.look]) && LOOK_MODEL[s.look]) || npcs[s.shopId] || { bank: 'npc_banker', shop: 'npc_mira', exchange: 'npc_exchange_clerk' }[role] || 'body_man_long'; }
function shopFor(s) {
  const nm = String(s.name || '').toLowerCase();
  const sh = G.raw.shops.find((x) => x.keeper && nm && x.keeper.toLowerCase().includes(nm.split(/[ ,]/)[0]));
  return sh ? sh.id : (s.role === 'shop' ? 'mira' : null);
}
export const TRADE = 'Make Exchange offers at', COLLECT = 'Collect Exchange items from', CHEST = 'Get your lost gear from'; // what a banker can hand you besides the bank
export function interact(n, verb) {
  faceTile(n.e, P.e.tx, P.e.tz);
  if (n.sim) return H.ui.examinePlayer(n);
  if (verb === 'Talk-to' || n.role === 'talk') { V.say(n, n.says || pick(LINES[n.role] || LINES.talk)); return H.ui.openTalk(n); }
  if (verb === CHEST && n.role === 'bank') return H.ui.openChest(n);
  if (verb === COLLECT && n.role === 'bank') return H.eco.openCollect(n);
  if (n.role === 'bank') return verb === 'Exchange' ? H.eco.open(n) : H.ui.openBank(n);
  if (n.role === 'shop') return H.ui.openShop(n.shop || 'mira', n);
  if (n.role === 'exchange') return H.eco.open(n);
}
export function verbsFor(n) {
  if (n.sim) return ['Examine'];
  if (n.role === 'bank') return H.S.chest && H.S.chest.length ? ['Bank', COLLECT, CHEST, 'Talk-to'] : ['Bank', COLLECT, 'Talk-to'];
  if (n.role === 'shop') return ['Trade', 'Talk-to'];
  if (n.role === 'exchange') return ['Exchange', 'Talk-to'];
  return ['Talk-to'];
}

// ---------- NPC players from the simulation
// What an agent's current activity becomes here, if this area has it. Returns { kind, spots | mons } or null.
const NEAR = 52; // tiles from you: NPC players work at whatever is around you, wherever you are in the world
const near = { spots: [], mons: [], stations: [], desks: [] };
function lookAround() {
  const [x, z] = [P.e.tx, P.e.tz], ok = (a, b) => cheb(a, b, x, z) <= NEAR;
  near.spots = W.spots.filter((s) => ok(s.o.x, s.o.z)); near.mons = W.near.filter((m) => ok(m.s.x, m.s.z)); near.stations = stations().filter((o) => ok(o.x, o.z));
  near.desks = [...N.town.filter((n) => (n.role === 'bank' || n.role === 'exchange') && ok(n.e.tx, n.e.tz)), ...near.stations.filter((o) => /^(bank_chest|deposit_box)$/.test(o.station)).map((o) => ({ e: { tx: Math.floor(o.x), tz: Math.floor(o.z) }, role: 'bank' }))];
}
function localJob(a) {
  const act = a.act; if (!act) return null;
  if (act.kind === 'gather' && act.act) {
    const out = H.eco.sim.IT[act.act.outI[0][0]].id; const sp = near.spots.filter((s) => s.node.gives === out);
    if (sp.length) return { kind: 'gather', skill: sp[0].node.skill, spots: sp };
  }
  if (act.kind === 'fight' && act.mon) { const ms = near.mons.filter((m) => m.md.id === act.mon.id); if (ms.length) return { kind: 'fight', mons: ms }; }
  if (act.kind === 'make' && act.act) { // crafters work at a station here if the place has one (furnace, anvil, range)
    const st = { smithing: ['furnace', 'anvil'], cooking: ['range'] }[act.act.sk] || [], spots = near.stations.filter((o) => st.includes(o.station));
    if (spots.length) return { kind: 'make', skill: act.act.sk, stations: spots };
  }
  if ((act.kind === 'flip' || act.kind === 'run' || act.kind === 'make') && near.desks.some((d) => d.role === 'exchange')) return { kind: 'trade' }; // traders and other crafters come to town to bank and trade
  return null;
}
function chooseWanted() {
  const sim = H.eco.sim, S = sim.state(); const out = [];
  for (const a of S.agents) { if (a.quit >= 0 || a.join > S.t || !a.online) continue; const j = localJob(a); if (j) out.push([a, j]); }
  out.sort((x, y) => (N.players.has(y[0].id) ? 1 : 0) - (N.players.has(x[0].id) ? 1 : 0) || x[0].id - y[0].id);
  return out.slice(0, N.want);
}
// NPC players arrive from somewhere out of sight (16-26 tiles away) and walk in
function edgeTile() {
  const w = V.V.world;
  for (let k = 0; k < 120; k++) {
    const a = Math.random() * 6.283, r = 16 + Math.random() * 10, x = Math.round(P.e.tx + Math.cos(a) * r), z = Math.round(P.e.tz + Math.sin(a) * r);
    if (x > 0 && z > 0 && x < w.W - 1 && z < w.D - 1 && w.reach[z * w.W + x] && !w.grid.isBlocked(x, z) && w.isReady(x, z) && !buildingAt(null, x, z)) return [x, z];
  }
  return null;
}
function spawnPlayer(a, job) {
  const t = edgeTile(); if (!t) return;
  const SM = V.V.SM, bodies = SM.manifest.npcPlayerBodies; let seed = a.id * 9973; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tool = job.kind === 'gather' ? { woodcutting: 'bronze_hatchet', mining: 'bronze_pickaxe', fishing: 'small_net' }[job.skill] : job.kind === 'fight' ? 'bronze_sword' : job.kind === 'make' && job.skill === 'smithing' ? 'hammer' : null;
  const n = { sim: a, name: a.name, e: mover(t[0], t[1]), job, state: 'go', target: null, carry: 0, timer: 0, path: [], role: 'player', kind: 'npc', actor: V.FAR, body: bodies[a.id % bodies.length], look: SM.randomLook(rng), dress: (actor) => { const own = a.gear && a.gear.hand; V.setHeld(actor, job.kind === 'fight' && own && !/_(bow|staff)$/.test(own) ? own : tool); wear(actor, a.gear || {}, true); } };
  N.players.set(a.id, n);
}
function despawn(n) { n.state = 'leave'; n.path = []; }
function removePlayer(n) { unstaff(n); V.dropOverlays(n); N.players.delete(n.sim.id); if (n.target && n.target.users) n.target.users.delete(n); }

export function clearPlayers() { for (const n of [...N.players.values()]) removePlayer(n); } // the server started over: these people are gone
function walk(n, goal, max = 9000) { const p = findPath(V.grid(), [n.e.tx, n.e.tz], goal, max); n.path = p || []; return !!p; }
function wander(n) { const t = edgeTile(); despawn(n); if (t) walk(n, (x, z) => x === t[0] && z === t[1], 4000); } // off they go, out of sight
function bankNpc(n) { let best = null, bd = 1e9; for (const x of near.desks) if (x.role === 'bank') { const d = cheb(x.e.tx, x.e.tz, n.e.tx, n.e.tz); if (d < bd) { bd = d; best = x; } } return best; }

function playerTick(n) {
  const a = n.sim;
  if (n.path.length) { moveTo(n.e, n.path.splice(0, 1)); return; }
  if (n.state === 'leave') { removePlayer(n); return; }
  if (n.job.kind === 'trade') {
    // traders go back and forth between the bank and the Trading Post, and call out offers now and then
    if (n.state === 'go') {
      const targets = near.desks; const c = targets[ri(0, Math.max(0, targets.length - 1))];
      if (c) walk(n, (x, z) => cheb(x, z, c.e.tx, c.e.tz) <= 2 && cheb(x, z, c.e.tx, c.e.tz) >= 1 && buildingAt(null, x, z) === buildingAt(null, c.e.tx, c.e.tz));
      n.state = 'stand'; n.timer = ri(8, 24); n.faceNpc = c; return;
    }
    if (n.faceNpc) faceTile(n.e, n.faceNpc.e.tx, n.faceNpc.e.tz);
    if (--n.timer <= 0) { n.state = 'go'; if (rnd() < 0.35) V.say(n, pick(['Buying iron ore!', 'Selling oak logs, cheap.', 'Anyone need bronze bars?', 'Prices are up again.', 'Trading copper for tin.'])); }
    return;
  }
  if (n.job.kind === 'make') {
    // smelting, smithing or cooking at a station, then a trip to the bank
    if (n.state === 'go') {
      const o = n.job.stations[ri(0, n.job.stations.length - 1)], tx = Math.floor(o.x), tz = Math.floor(o.z);
      walk(n, (x, z) => cheb(x, z, tx, tz) <= 1 && !(x === tx && z === tz)); n.station = [tx, tz]; n.state = 'work'; n.timer = 0; return;
    }
    if (n.station) faceTile(n.e, n.station[0], n.station[1]);
    n.actor.play(n.job.skill === 'cooking' ? 'Fish' : 'Mine', false, 0.8);
    if (++n.timer >= 6) { n.timer = 0; n.carry++; if (n.carry >= 14) { n.state = 'bank'; n.carry = 0; } }
    return;
  }
  if (n.state === 'bank') {
    const b = bankNpc(n); if (!b) { n.carry = 0; n.state = 'go'; return; }
    if (cheb(n.e.tx, n.e.tz, b.e.tx, b.e.tz) <= 2) { if (--n.timer <= 0) { n.carry = 0; n.state = 'go'; } return; }
    if (!walk(n, (x, z) => cheb(x, z, b.e.tx, b.e.tz) <= 2 && buildingAt(null, x, z) === buildingAt(null, b.e.tx, b.e.tz))) { n.carry = 0; n.state = 'go'; }
    n.timer = ri(3, 7); return;
  }
  if (n.job.kind === 'gather') {
    if (n.state === 'go' || !n.target || n.target.depleted) {
      // pick a free spot, nearest first; everyone races for the same rocks
      const skip = n.skip || (n.skip = new Map()), open = n.job.spots.filter((s) => !s.depleted), fresh = open.filter((s) => !(skip.get(s) > W.tick)), far = !fresh.length;
      const sp = (far ? open : fresh).sort((x, y) => (x.users.size - y.users.size) || (cheb(n.e.tx, n.e.tz, x.tiles[0][0], x.tiles[0][1]) - cheb(n.e.tx, n.e.tz, y.tiles[0][0], y.tiles[0][1])))[0];
      if (n.target && n.target.users) n.target.users.delete(n);
      if (!sp) { n.state = 'wait'; n.timer = 4; return; }
      n.target = sp; const T = sp.tiles;
      // the way there can be a long one, round a river or a wall: try the other spots first, then look much further for the nearest one, and
      // if that fails too, go away. Someone who can't reach anything doesn't stand there all day.
      if (!walk(n, (x, z) => T.some(([tx, tz]) => cheb(x, z, tx, tz) === 1), far ? 60000 : 9000)) { n.target = null; if (far) return wander(n); skip.set(sp, W.tick + 600); n.state = 'wait'; n.timer = 2; return; }
      n.state = 'work'; n.timer = 0; sp.users.add(n); return;
    }
    if (n.state === 'wait') { if (--n.timer <= 0) n.state = 'go'; return; }
    // working: same speed rules as you (AFK pace for NPCs, a little faster for keen ones)
    const sp = n.target, nd = sp.node, t = sp.tiles[0]; faceTile(n.e, t[0], t[1]);
    n.actor.play(nd.skill === 'woodcutting' ? 'Chop' : nd.skill === 'mining' ? 'Mine' : 'Fish', false, 0.9);
    if (n.timer <= 0) n.timer = Math.round((nd.afkTicks || nd.ticks * 1.7) * (1.15 - a.eff * 0.3));
    if (--n.timer > 0) return;
    n.carry++; gatherSuccess(sp);
    if (n.carry >= 26) { n.state = 'bank'; sp.users.delete(n); n.target = null; }
    return;
  }
  if (n.job.kind === 'fight') {
    const m = n.target;
    if (!m || m.dead || (m.target === P)) {
      const free = n.job.mons.filter((x) => !x.dead && x.target !== P && !x.simFoe).sort((x, y) => cheb(n.e.tx, n.e.tz, x.e.tx, x.e.tz) - cheb(n.e.tx, n.e.tz, y.e.tx, y.e.tz))[0];
      if (m && m.simFoe === n) m.simFoe = null;
      n.target = free || null; if (free) free.simFoe = n; else { n.state = 'wait'; return; }
    }
    const t = n.target;
    if (!adjacent(n.e.tx, n.e.tz, t.e.tx, t.e.tz)) { if (!n.path.length) walk(n, (x, z) => adjacent(x, z, t.e.tx, t.e.tz), 800); return; }
    faceTile(n.e, t.e.tx, t.e.tz); faceTile(t.e, n.e.tx, n.e.tz);
    if (--n.timer > 0) return; n.timer = 5;
    n.actor.play('Attack', true, 1.2); if (rnd() < 0.5) t.actor.play('Attack', true, 1.2);
    const dmg = rnd() < 0.6 ? ri(0, Math.max(1, Math.floor(1 + a.lv[8] / 6))) : 0; t.hp -= Math.min(t.hp, dmg); V.splat(t, dmg); V.hpBar(t);
    if (t.hp <= 0) { H.game.npcKill(t); t.simFoe = null; n.target = null; n.carry += 2; if (n.carry >= 26) n.state = 'bank'; }
  }
}

// ---------- tick + frame
let wantT = 0;
export function tick(tk) {
  for (const n of N.town) {
    if (!n.wanders || n.e.busy || n.actor.far) continue;
    if (n.walk && n.walk.length) { moveTo(n.e, [n.walk.shift()]); continue; }
    if (--n.wanderT <= 0) { n.wanderT = ri(8, 24); const [hx, hz] = n.home, t = [hx + ri(-4, 4), hz + ri(-4, 4)]; if (!V.grid().isBlocked(t[0], t[1])) { const p = findPath(V.grid(), [n.e.tx, n.e.tz], (a, b) => a === t[0] && b === t[1], 400); if (p) n.walk = p.slice(0, 8); } }
  }
  if (!H.eco.ready) return;
  if (tk - wantT >= 20 || !wantT) {
    wantT = tk; lookAround(); const want = chooseWanted(), ids = new Set(want.map(([a]) => a.id));
    for (const n of N.players.values()) if (!ids.has(n.sim.id) && n.state !== 'leave') { const j = localJob(n.sim); if (!j || n.job.kind !== j.kind) despawn(n); }
    for (const [a, j] of want) if (!N.players.has(a.id)) spawnPlayer(a, j); else { const n = N.players.get(a.id); if (n.job.kind === j.kind) n.job = { ...n.job, ...j }; }
  }
  if (tk % 20 === 7) for (const n of N.players.values()) if (!n.actor.far) n.dress(n.actor);
  for (const n of [...N.players.values()]) playerTick(n);
}
export function place(now) {
  const pos = (e, a) => { const [x, z] = drawPos(e, now); a.root.position.set(x, V.yAt(x, z), z); let d = e.face - a.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); a.root.rotation.y += d * 0.3; };
  const [px, pz] = [P.e.tx, P.e.tz]; if (!staff(N.town, px, pz)) staff([...N.players.values()], px, pz);
  for (const n of N.town) { if (n.actor.far) continue; pos(n.e, n.actor); if (n.wanders && n.actor.lock <= 0) n.actor.play(isMoving(n.e, now, !!(n.walk && n.walk.length)) ? 'Walk' : 'Idle', false, 1, 2); }
  for (const n of N.players.values()) { if (n.actor.far) continue; pos(n.e, n.actor); const mv = isMoving(n.e, now, n.path.length > 0); if (n.actor.lock <= 0 && (mv || n.state !== 'work')) n.actor.play(mv ? 'Walk' : 'Idle', false, 1, 2); }
}
export const everyone = () => [...N.town, ...N.players.values()];
export function describePlayer(n) {
  const a = n.sim, sim = H.eco.sim, k = skillsOf(a, sim.SK), top = SKILLS.reduce((m, s) => (k.lv[s] > k.lv[m] ? s : m));
  return { name: a.name, doing: a.act ? a.act.text : 'Taking a break', combat: k.combat, top: top[0].toUpperCase() + top.slice(1) + ' ' + k.lv[top], worth: sim.worth(a), log: a.log.slice(0, 4).map((x) => x[1]) };
}
