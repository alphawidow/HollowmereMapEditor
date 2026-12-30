// Start-up and input: load data and the map, build the world, then run the 0.5 s tick and the frame loop.
import * as Clock from './clock.js';
import { H, TICK_MS } from './hub.js';
import { loadData, DATA } from './data.js';
import { newCharacter, load, save, newerRules } from './state.js';
import { openPacks } from './packs.js';
import * as V from './view.js';
import * as Gm from './game.js';
import * as Npc from './npcs.js';
import * as Eco from './economy.js';
import { api as UI, initUI, openMenu, usingId, stopUsing } from './ui.js';
import * as WM from './worldmap.js';
import * as Outline from './outline.js';
import * as Craft from './craft.js';
import { setupWorn } from './worn.js';
import { fixSave } from './fixes.js';
import * as Ways from './waystones.js';
import { mountEconomyView } from './economy-view.js';
import * as Beams from './beams.js';
import * as Fx from './spellfx.js';
import { mountWiki } from '../../../wiki/game-wiki.js';
import { mount as mountDungeons, resume as resumeDungeon } from '../../../world/dungeons/js/dungeons.js';

const $ = (id) => document.getElementById(id);
const bar = (f, text) => { $('loadbar').style.width = Math.round(f * 100) + '%'; if (text) $('loadtext').textContent = text; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WORLD = '../../world/full/index.json';

function nearestFree(w, pos) { // a saved spot that is no longer walkable: the closest tile that is
  if (!pos) return null; for (let r = 1; r < 30; r++) for (let i = -r; i <= r; i++) for (const [x, z] of [[pos[0] + i, pos[1] - r], [pos[0] + i, pos[1] + r], [pos[0] - r, pos[1] + i], [pos[0] + r, pos[1] + i]]) if (x >= 0 && z >= 0 && x < w.W && z < w.D && w.reach[z * w.W + x]) return [x, z]; return null;
}
async function boot() {
  await openPacks();
  bar(0.02, 'Reading the item list…');
  await loadData('../../items/items.json');
  H.ui = UI; H.game = Gm; H.npcs = Npc; H.eco = Eco.E; H.ways = Ways; H.craft = Craft; H.beams = Beams; Object.assign(Eco.E, { open: Eco.open, priceOf: Eco.priceOf, tradeable: Eco.tradeable, pickFromPack: Eco.pickFromPack, reset: Eco.resetServer, menuFor: Eco.menuFor, openCollect: Eco.openCollect, collectLabel: Eco.collectLabel });
  bar(0.06, 'Loading models…');
  await V.initView($('game'), (d, t) => bar(0.06 + 0.4 * d / t));
  setupWorn(); bar(0.46, 'Reading the world map…');
  const map = await V.openWorld(WORLD), w = V.V.world; H.map = map;
  const old = load(map.index.slice && map.index.slice.origin);
  if (old && ((old.exList || 1) > (window.SIM.NEWEST || 1) || newerRules(old))) throw Object.assign(new Error('newer save'), { newer: true }); // its server has items, prices or rules this copy doesn't know: stop before anything is saved
  H.S = fixSave(old) || newCharacter(map.start);
  if (!H.S.pos || !w.reach[H.S.pos[1] * w.W + H.S.pos[0]]) H.S.pos = nearestFree(w, H.S.pos) || map.start.slice();
  // each piece of land brings its own people, monsters, gathering spots and stations into the game, and takes them away again
  w.on.add = function* (p) { yield* Gm.addPiece(p); Npc.addPiece(p); yield; Craft.addPiece(p); };
  w.on.remove = (p) => { Gm.removePiece(p); Npc.removePiece(p); Craft.removePiece(p); };
  H.veil = (t) => { let v = $('veil'); if (!v) { v = document.createElement('div'); v.id = 'veil'; document.body.appendChild(v); } v.textContent = t; v.classList.toggle('on', !!t); };
  const at = { x: H.S.pos[0] + 0.5, z: H.S.pos[1] + 0.5 };
  bar(0.48, 'Laying out the land…');
  V.setZoom(H.S.zoom); w.onProgress = null; await w.settle(at, (f) => bar(0.48 + 0.26 * f));
  Gm.setupPlayer(H.S); V.jumpCamera(at.x, at.z); WM.buildFeatures();
  N_QUALITY(); V.V.roofsOff = !!H.S.roofsOff;
  await initUI();
  bar(0.75, 'Starting the server…');
  await Eco.init(H.S, (f) => bar(0.75 + 0.24 * f, 'Catching up the server…'));
  Beams.warm(); mountEconomyView(); mountWiki(); mountDungeons(); await resumeDungeon();
  bar(1); $('loading').remove();
  UI.say('Welcome to Hollowmere.', 'game', 'sys');
  if (!H.S.saved) UI.say('Click the ground to walk. Click a tree, rock or fishing spot to gather. Right-click anything for more.', 'game', 'sys');
  Outline.prepare(); input(); run();
  window.__hm = { H, Gm, Npc, Eco, V, Craft, WM, save: () => save(H.S) }; // for testing
}
function N_QUALITY() {
  const S = H.S; const q = S.quality || 'auto';
  if (q !== 'auto') { V.V.qualityLock = true; V.setQuality(q); }
  Npc.N.want = { high: 15, medium: 10, low: 7, lowest: 5 }[V.V.quality] || 10;
  V.V.onQuality = (nq, back) => { Npc.N.want = { high: 15, medium: 10, low: 7, lowest: 5 }[nq]; UI.say(back ? 'Graphics are back to ' + nq + '.' : 'Graphics set to ' + nq + ' to keep things smooth.', 'game', 'sys'); };
}

// ---------- what's under the mouse
function describe(h) {
  if (!h) return null;
  if (h.kind === 'monster') { const m = h.ref; if (m.dead) return null; const wants = H.dungeons && H.dungeons.foe && H.dungeons.foe(m); return { verb: 'Attack', name: m.name + ' (level ' + m.level + ')', go: () => Gm.attack(m), ...wants, more: [['Examine', () => UI.say(m.md.examine || 'A ' + m.name.toLowerCase() + '.', 'game')], ...(H.wiki ? [['Look up in <em>Wiki</em>', () => H.wiki.monster(m.md.id)]] : [])] }; }
  if (h.kind === 'npc') {
    const n = h.ref; const verbs = Npc.verbsFor(n);
    const name = n.sim ? n.name + ' (NPC player: ' + (n.sim.act ? n.sim.act.text : 'trading') + ')' : n.name;
    const go = (v) => () => (n.sim ? UI.examinePlayer(n) : Gm.setAction({ type: 'npc', npc: n, verb: v, tile: [n.e.tx, n.e.tz] })); // looking at another player doesn't take you away from what you're doing
    return { verb: verbs[0], name, go: go(verbs[0]), more: verbs.slice(1).map((v) => [v, go(v)]).concat(n.sim ? [] : [['Examine', () => UI.say(n.role === 'bank' ? 'Keeps the coins of half the vale.' : n.role === 'shop' ? 'Knows the price of everything.' : n.role === 'exchange' ? 'Every trade in the land passes her desk.' : 'One of the townsfolk.', 'game')]]) };
  }
   if (h.kind === 'loot') {
    const L = h.ref;
    return {
      verb: 'Take',
      name: L.items.length
        ? L.items.map(([id, qty]) => Gm.lootName(id, qty)).join(', ')
        : 'Items',
      go: () => Gm.setAction({
        type: 'loot',
        pile: L,
        tile: [L.tx, L.tz]
      })
    };
  }
  if (h.kind === 'object') {
    const sp = Gm.spotByObject(h.ref);
    if (sp) {
      const n = sp.node, name = sp.name + (n.level > 1 ? ' (level ' + n.level + ')' : '');
      if (sp.depleted) return { verb: 'Examine', name, go: () => UI.say(n.skill === 'woodcutting' ? 'Just a stump. It will grow back soon.' : 'There\'s no ore left right now.', 'game') };
      return { verb: Gm.verbOf(n), name, go: () => Gm.setAction({ type: 'gather', spot: sp, tile: sp.tiles[0] }), more: [...Craft.alsoFish(sp), ['Examine', () => UI.say((n.depletes && n.depletes.text) || 'A good spot.', 'game')]] };
    }
    const o = h.ref, dd = H.dungeons && H.dungeons.describe(o); if (dd) return dd;
    if (Craft.stationKind(o)) {
      const name = Craft.stationName(o), use = usingId(), go = (u) => () => Gm.setAction({ type: 'station', o, use: u, tile: Craft.stationTiles(o)[0] });
      if (use) return { verb: 'Use', name: (use.startsWith('slip:') ? 'Banker\'s slip' : DATA.items[use] ? DATA.items[use].n : use) + ' on ' + name, go: go(use) };
      return { verb: Craft.stationVerb(o), name, go: go(null), more: [...(Craft.stationKind(o) === 'bank_chest' ? [[Npc.TRADE, go('@offers')], [Npc.COLLECT, go('@exchange')]] : []), ['Examine', () => UI.say(o.examine || Craft.stationName(o) + '.', 'game')]] };
    }
    if (H.economy && H.economy.board(o)) return H.economy.board(o);
    if (o.name) return { verb: 'Examine', name: o.name, go: () => walkTo(h), more: [['Examine', () => UI.say(o.examine || o.name + '.', 'game')]] };
  }
  if (h.tile) return { verb: 'Walk here', name: '', go: () => walkTo(h) };
  return null;
}
function walkTo(h) { if (h.tile) Gm.setAction({ type: 'walk', tx: h.tile[0], tz: h.tile[1] }); }

function input() {
  const cv = V.V.renderer.domElement; V.cameraInput(cv);
  let hoverQ = null, last = null, wait = 0; const menu = $('menu');
  cv.addEventListener('pointermove', (e) => { hoverQ = last = [e.clientX, e.clientY]; });
  cv.addEventListener('pointerleave', () => { hoverQ = last = null; });
  setInterval(() => {
    if (menu.classList.contains('on')) return; // the line stays on what the menu is about
    if (!last) { if (Outline.target()) Outline.clear(); V.hoverAt(null); $('hover').innerHTML = '&nbsp;'; return; } // over a window or a panel
    if (!hoverQ && ++wait >= 3) hoverQ = last; if (!hoverQ) return; wait = 0; // the pointer may rest while things walk by
    const h = V.pickAt(hoverQ[0], hoverQ[1]); const d = describe(h);
    $('hover').innerHTML = d ? esc(d.verb) + (d.name ? ' <em>' + esc(d.name) + '</em>' : '') + (d.more || h.people.length ? ' / ' + ((d.more ? d.more.length : 0) + 1 + h.people.length) + ' more options' : '') : '&nbsp;';
    V.hoverAt(h && h.tile && h.kind === 'ground' ? h.tile[0] : null, h && h.tile ? h.tile[1] : null);
    if (d && !H.S.outlineOff && d.verb !== 'Walk here' && d.verb !== 'Examine') { Outline.size(); Outline.show(h); } else Outline.clear();
    hoverQ = null;
  }, 80);
  cv.addEventListener('click', (e) => { document.getElementById('menu').classList.remove('on'); const d = describe(V.pickAt(e.clientX, e.clientY)); if (d) d.go(); stopUsing(); });
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault(); const h = V.pickAt(e.clientX, e.clientY); const d = describe(h); const items = [];
    if (d) { items.push([esc(d.verb) + (d.name ? ' <em>' + esc(d.name) + '</em>' : ''), d.go]); for (const [v, f] of d.more || []) items.push([esc(v) + (d.name ? ' <em>' + esc(d.name) + '</em>' : ''), f]); }
    for (const n of (h && h.people || []).slice(0, 6)) { const q = describe({ kind: 'npc', ref: n }); items.push([esc(q.verb) + ' <em>' + esc(q.name) + '</em>', q.go]); }
    if (h && h.tile && (!d || d.verb !== 'Walk here')) items.push(['Walk here', () => walkTo(h)]);
    if (items.length) openMenu(e, 'Choose', items);
  });
  // mouse wheel on the minimap zooms it in and out (kept with your save)
  V.V.mmZoom = H.S.mmZoom || 1.6;
  H.openWorldMap = WM.openWorldMap;
  $('worldbtn').addEventListener('click', (e) => { e.stopPropagation(); WM.openWorldMap(); });
  addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { if (H.ui.openWin === 'worldmap') H.ui.closeWin(); else WM.openWorldMap(); } });
  $('mini').addEventListener('wheel', (e) => { e.preventDefault(); V.V.mmZoom = H.S.mmZoom = Math.min(5, Math.max(0.5, (V.V.mmZoom || 1.6) * (e.deltaY > 0 ? 0.85 : 1.18))); }, { passive: false });
  $('mini').addEventListener('click', (e) => { const t = V.minimapToTile($('mini'), e.clientX, e.clientY, [Gm.P.e.tx + 0.5, Gm.P.e.tz + 0.5]); Gm.setAction({ type: 'walk', tx: t[0], tz: t[1] }); });
  for (const n of ['beforeunload', 'pagehide']) addEventListener(n, () => { if (!H.noSave) { H.S.hp = Gm.P.hp; save(H.S); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && !H.noSave) { H.S.hp = Gm.P.hp; save(H.S); } });
}

// ---------- loops
function run() {
  // The game goes by real time, half a second a tick, whether you see it or not (clock.js). A gap of more than ASLEEP means the
  // computer slept or the browser froze the page: that counts as time away, so nothing happens to you, as when the game is closed.
  const ASLEEP = 120000, MOST = 3600000; let acc = 0, lastT = performance.now(), savedAt = lastT, behind = false; // behind: still catching up on what ran slowly while hidden
  const beat = () => {
    const now = performance.now(), gap = now - lastT; lastT = now; behind = behind || document.hidden;
    acc = gap > ASLEEP ? 0 : Math.min(MOST, acc + gap);
    const end = now + (document.hidden ? 250 : 12); while (acc >= TICK_MS) { acc -= TICK_MS; Gm.tick(); if (performance.now() > end) break; }
    if (!behind && acc > TICK_MS * 6) acc = 0; // the page itself hung while you were looking: don't rush through what you missed
    if (!document.hidden && acc < TICK_MS) behind = false;
    Eco.tick();
    if (now - savedAt > 10000) { savedAt = now; if (!H.noSave) { H.S.hp = Gm.P.hp; save(H.S); } }
    if (document.hidden) { const t = performance.now(); Gm.place(t); Npc.place(t); V.unseen(Gm.P.actor.root.position); }
  };
  Clock.start(beat);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { beat(); const p = Gm.P.actor.root.position; Gm.place(performance.now()); if (V.farFrom(p)) V.jumpCamera(p.x, p.z); } });
  let mmT = 0;
  const loop = () => {
    requestAnimationFrame(loop);
    const now = performance.now();
    Gm.place(now); Npc.place(now);
    const p = Gm.P.actor.root.position;
    Beams.time(performance.now() / 1000); Fx.frame(); V.frame(p, [Gm.P, ...Gm.W.near, ...Npc.everyone()]);
    if (now - mmT > 250) {
      mmT = now; const dots = [];
      for (const m of Gm.W.near) if (!m.dead) dots.push([m.e.tx + 0.5, m.e.tz + 0.5, '#e8d84a']);
      for (const n of Npc.everyone()) dots.push([n.e.tx + 0.5, n.e.tz + 0.5, n.sim ? '#f0f0f0' : '#e8d84a']);
      for (const L of Gm.W.loot) dots.push([L.tx + 0.5, L.tz + 0.5, '#d04040']);
      V.drawMinimap($('mini'), [p.x, p.z], dots, WM.minimapOverlay);
      UI.showFps(); H.S.zoom = Math.round(V.CAM.zoom * 10) / 10;
    }
  };
  loop();
}
boot().catch((e) => { console.error(e); $('loadtext').textContent = e.newer ? 'Your saved game comes from a newer version of the game. Update this copy first. Nothing in your save was changed.' : 'Something went wrong while loading: ' + e.message; });
