// World map (OSRS style): the whole world, from its index, with icons for resources, services and monsters.
// The same icons are drawn on the minimap, so it reads as a close-up of this map.
import { H } from './hub.js';
import { G } from './data.js';
import * as V from './view.js';
import { P, setAction, nodeName } from './game.js';
import * as Npc from './npcs.js';

const items = new Image(), faces = new Image();
items.src = '../../ui/icons/items.png'; faces.src = '../../ui/icons/portraits.png';
let IA = { icons: {} }, PA = { icons: {} };
const ready = Promise.all([fetch('../../ui/icons/items.json').then((r) => r.json()), fetch('../../ui/icons/portraits.json').then((r) => r.json())]).then(([a, b]) => { IA = a; PA = b; }).catch(() => {});
const loaded = (im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = r; });
const allReady = Promise.all([ready, loaded(items), loaded(faces)]);
const TOOL_ICON = { hatchet: 'bronze_hatchet', pickaxe: 'bronze_pickaxe' };
const iconOf = (f) => (f.icons || [f.icon]).find((i) => i === 'coins' || IA.icons[i]);

// ---------- features: one mark per cluster of the same resource, plus services and monster groups
export const F = { list: [], built: false };
const SERVICE = { bank: ['coins', 'Bank'], exchange: ['lucky_coin', 'Exchange'], furnace: ['bronze_bar', 'Furnace'], anvil: ['hammer', 'Anvil'], range: ['meat_pie', 'Cooking range'], waystone: ['travel_glyph', 'Waystone'], bank_chest: ['coins', 'Bank chest'], deposit_box: ['coins', 'Deposit box'], greatforge: ['cobalt_bar', 'Great Forge'], craft: ['needle', 'Craft hall'], fletching: ['oak_bow', "Bowyer's bench"], potter: ['pie_dish', "Potter's wheel and kiln"], windmill: ['flour', 'Windmill'], smokehouse: ['smoked_eel', 'Smokehouse'], glyphfont: ['spark_glyph', 'Glyph font'], starwatch: ['star_glyph', 'Starwatch circle'], shrine: ['ember_glyph', 'Magic shrine (burn gear)'] };
const SHOP_ICON = { hm_smithy: 'bronze_sword', mira: 'bread', meretower: 'spark_glyph', wf_armoury: 'iron_sword', greatforge: 'iron_chestplate', wf_craft: 'leather_body', wf_fletcher: 'oak_bow', bramble: 'willow_bow', fishmarket: 'trout' };
function cluster(points, gap) { // single-link groups of [x, z, payload]
  const out = [], used = new Set();
  for (let i = 0; i < points.length; i++) {
    if (used.has(i)) continue; const g = [points[i]]; used.add(i);
    for (let k = 0; k < g.length; k++) for (let j = 0; j < points.length; j++) if (!used.has(j) && Math.hypot(points[j][0] - g[k][0], points[j][1] - g[k][1]) <= gap) { used.add(j); g.push(points[j]); }
    out.push(g);
  }
  return out;
}
const mid = (g) => [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
export function buildFeatures() { // everything in the world's index, so far places show before their land is loaded
  const L = [], ix = H.map.index, seen = new Set(), put = (f) => { const k = f.label + Math.round(f.x / 5) + ',' + Math.round(f.z / 5); if (!seen.has(k)) { seen.add(k); L.push(f); } };
  for (const g of ix.groups || []) {
    const n = G.node[g.node]; if (!n) continue; const nm = nodeName(n).replace(/ tree$/, ' trees').replace(/ rock$/, ' rocks').replace(/spot$/, 'spots');
    put({ kind: n.skill, x: g.x + 0.5, z: g.z + 0.5, icons: [n.gives, TOOL_ICON[n.tool] || n.tool], label: (n.skill === 'fishing' ? cap(n.id) + ' fishing' : nm) + ' (' + cap(n.skill) + ' ' + n.level + ')', n: g.count || g.spots || 1, lv: n.level });
  }
  for (const b of ix.banks || []) put({ kind: 'service', x: b.x + 0.5, z: b.z + 0.5, icon: 'coins', label: { chest: 'Bank chest', deposit: 'Deposit box' }[b.kind] || 'Bank' });
  for (const e of ix.exchanges || []) put({ kind: 'service', x: e.x + 0.5, z: e.z + 0.5, icon: 'lucky_coin', label: 'Exchange' });
  for (const t of ix.shops || []) { const sh = G.shop[t.shopId]; put({ kind: 'service', x: t.x + 0.5, z: t.z + 0.5, icon: SHOP_ICON[t.shopId] || 'bread', label: sh ? sh.name : (t.keeper || 'A') + "'s shop" }); }
  for (const o of ix.stations || []) if (SERVICE[o.station] && !/^(bank_chest|deposit_box|waystone)$/.test(o.station)) put({ kind: 'service', x: o.x + 0.5, z: o.z + 0.5, icon: SERVICE[o.station][0], label: SERVICE[o.station][1] });
  for (const w of ix.waystones || []) put({ kind: 'service', x: w.x + 0.5, z: w.z + 0.5, icon: 'travel_glyph', way: w.id, get label() { return w.name + (H.ways.known(w.id) ? '' : ' (not visited yet)'); } });
  for (const d of ix.dungeons || []) put({ kind: 'service', x: d.x + 0.5, z: d.z + 0.5, face: 'monsters:' + String(d.id).replace(/-/g, '_') + '_boss', label: (d.name || 'Dungeon') + ' (dungeon' + (d.open ? ')' : ', not open yet)') });
  const byMon = {}; for (const m of ix.monsters || []) { const id = m.monsterId || m.id; (byMon[id] = byMon[id] || []).push([m.x, m.z, m]); }
  for (const id in byMon) for (const g of cluster(byMon[id], 16)) {
    const [x, z] = mid(g), md = G.monster[id] || {}, l = md.level || g[0][2].level;
    L.push({ kind: 'monster', x, z, face: 'monsters:' + id, label: (md.name || cap(id)) + ' (level ' + (l || '?') + ')', n: g.reduce((a, q) => a + (q[2].count || 1), 0), lv: l });
  }
  F.list = L; F.built = true;
}
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1).replace(/_/g, ' ');

// ---------- drawing icons from the atlases
function coinGlyph(g, x, y, r) {
  for (const [dx, dy, c] of [[-0.25, 0.3, '#d9a63a'], [0.25, 0.15, '#e8b84a'], [0, -0.2, '#f2c95c']]) { g.fillStyle = c; g.strokeStyle = '#3a2408'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(x + dx * r, y + dy * r, r * 0.55, r * 0.33, 0, 0, 7); g.fill(); g.stroke(); }
}
export function drawMark(g, f, x, y, size) {
  const r = size / 2;
  g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 3;
  g.fillStyle = f.kind === 'monster' ? '#5a1a12' : '#efe3c4'; // light parchment disc so the item icons read clearly
  g.strokeStyle = f.kind === 'monster' ? '#e0705e' : f.kind === 'service' ? '#b07818' : { woodcutting: '#3f6e2a', mining: '#6c645a', fishing: '#2f6a96' }[f.kind] || '#5a4020'; g.lineWidth = Math.max(1.2, size / 14);
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.shadowBlur = 0; g.stroke(); g.restore();
  const s = size * 0.86, shut = f.way && !H.ways.known(f.way); // a waystone you haven't touched yet is grey
  const ic = iconOf(f); if (ic === 'coins') return coinGlyph(g, x, y, r * 0.8);
  if (f.face && PA.icons[f.face] && faces.complete) { const p = PA.icons[f.face]; g.save(); g.beginPath(); g.arc(x, y, r - 1, 0, 7); g.clip(); g.drawImage(faces, p[0], p[1], PA.size, PA.size, x - r, y - r, size, size); g.restore(); return; }
  const p = IA.icons[ic]; if (p && items.complete) { if (shut) { g.save(); g.filter = 'grayscale(1)'; g.globalAlpha = 0.55; } g.drawImage(items, p[0], p[1], IA.size, IA.size, x - s / 2, y - s / 2, s, s); if (shut) { g.restore(); g.fillStyle = 'rgba(70,66,60,.45)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
}

// ---------- minimap overlay: the same marks, small
export function minimapOverlay(g, project, scale, S) {
  if (!F.built) return; const size = Math.max(24, Math.min(38, 16 + scale * 2.2));
  for (const f of F.list) { const [x, y] = project(f.x, f.z); if (x < -size || y < -size || x > S + size || y > S + size) continue; drawMark(g, f, x, y, size); }
}

// ---------- world map window
const M = { zoom: 0, cx: 0, cz: 0, drag: null, hover: null, flash: null, timer: 0 };
const KINDS = [['service', 'Town'], ['woodcutting', 'Trees'], ['mining', 'Rocks'], ['fishing', 'Fishing'], ['monster', 'Monsters']];
export function openWorldMap(at) { // at: { x, z } to open at that spot (the wiki's Map buttons) instead of around you
  if (!F.built) buildFeatures();
  const legend = KINDS.map(([k, n]) => { const fs = F.list.filter((f) => f.kind === k).sort((a, b) => (a.lv || 0) - (b.lv || 0) || (k === 'service' ? a.label.localeCompare(b.label) : 0)); if (!fs.length) return ''; const seen = new Set(); return '<h4>' + (k === 'service' && H.map.mapTitle ? 'Ways' : n) + '</h4>' + fs.filter((f) => !seen.has(f.label) && seen.add(f.label)).map((f) => { const all = fs.filter((x) => x.label === f.label).length; return '<button class="wmrow" data-wm="' + F.list.indexOf(f) + '" title="' + (all > 1 ? 'Click again for the next spot' : '') + '"><canvas width="28" height="28"></canvas><span>' + esc(f.label) + (all > 1 ? ' <small>' + all + ' spots</small>' : '') + '</span></button>'; }).join(''); }).join('');
  H.ui.win('worldmap', H.map.mapTitle || 'World map', '<div class="wm"><div class="wmview"><canvas id="wmcan" width="760" height="560"></canvas><p class="hint">Drag to look around, scroll to zoom, click to walk there.</p></div><div class="wmlegend">' + legend + '</div></div>', { cls: 'worldmap', label: 'World map' });
  allReady.then(() => { for (const b of document.querySelectorAll('.wmrow')) { const g = b.querySelector('canvas').getContext('2d'); g.clearRect(0, 0, 28, 28); drawMark(g, F.list[+b.dataset.wm], 14, 14, 26); } draw(); });
  const c = document.getElementById('wmcan'); M.zoom = H.map.mapZoom || 0.75; // opens around you; scroll out for the whole world
  M.cx = P.e.tx + 0.5; M.cz = P.e.tz + 0.5; M.flash = M.pin = null; if (at && !H.map.mapTitle) { M.cx = at.x + 0.5; M.cz = at.z + 0.5; M.zoom = 1.4; M.pin = { x: M.cx, z: M.cz }; M.flash = { ...M.pin, t: performance.now() }; } clampView(c);
  wire(c); draw();
  clearInterval(M.timer); M.timer = setInterval(() => { if (!document.getElementById('wmcan')) return clearInterval(M.timer); draw(); }, 400);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
function toScreen(c, x, z) { const k = M.zoom * 4; return [c.width / 2 + (x - M.cx) * k, c.height / 2 + (z - M.cz) * k]; }
function toTile(c, sx, sy) { const k = M.zoom * 4; return [M.cx + (sx - c.width / 2) / k, M.cz + (sy - c.height / 2) / k]; }
function canvasPt(c, e) { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * c.width, (e.clientY - r.top) / r.height * c.height]; }
function clampView(c) { // keep the map filling the view where it can
  const map = V.V.world.map, k = M.zoom * 4, hw = c.width / 2 / k, hh = c.height / 2 / k;
  M.cx = map.width > hw * 2 ? Math.max(hw, Math.min(map.width - hw, M.cx)) : map.width / 2;
  M.cz = map.depth > hh * 2 ? Math.max(hh, Math.min(map.depth - hh, M.cz)) : map.depth / 2;
}
function markAt(c, sx, sy) { let best = null, bd = 16; for (const f of M.shown || F.list) { const [x, y] = toScreen(c, f.x, f.z), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = f; } } return best; }
function wire(c) {
  c.addEventListener('pointerdown', (e) => { M.drag = { x: e.clientX, y: e.clientY, cx: M.cx, cz: M.cz, moved: false }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => {
    const [sx, sy] = canvasPt(c, e);
    if (M.drag) { const r = c.getBoundingClientRect(), k = M.zoom * 4 * r.width / c.width, dx = e.clientX - M.drag.x, dy = e.clientY - M.drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) M.drag.moved = true; if (M.drag.moved) { M.cx = M.drag.cx - dx / k; M.cz = M.drag.cz - dy / k; clampView(c); } }
    M.hover = markAt(c, sx, sy); c.style.cursor = M.drag && M.drag.moved ? 'grabbing' : 'pointer'; draw();
  });
  c.addEventListener('pointerup', (e) => {
    const d = M.drag; M.drag = null; if (!d || d.moved) return draw();
    const [sx, sy] = canvasPt(c, e), [x, z] = toTile(c, sx, sy); setAction({ type: 'walk', tx: Math.floor(x), tz: Math.floor(z) }); M.flash = { x, z, t: performance.now() }; draw();
  });
  c.addEventListener('pointerleave', () => { M.hover = null; draw(); });
  c.addEventListener('wheel', (e) => { e.preventDefault(); const min = Math.min(c.width / H.map.width, c.height / H.map.depth) / 4; const [sx, sy] = canvasPt(c, e), before = toTile(c, sx, sy); M.zoom = Math.max(min, Math.min(3, M.zoom * (e.deltaY > 0 ? 0.85 : 1.18))); const after = toTile(c, sx, sy); M.cx += before[0] - after[0]; M.cz += before[1] - after[1]; clampView(c); draw(); }, { passive: false });
  for (const b of document.querySelectorAll('.wmrow')) b.addEventListener('click', () => { const first = F.list[+b.dataset.wm], far = (x) => Math.hypot(x.x - P.e.tx, x.z - P.e.tz), same = F.list.filter((x) => x.label === first.label).sort((p, q) => far(p) - far(q)); /* nearest first */ b._i = ((b._i ?? -1) + 1) % same.length; const f = same[b._i]; M.cx = f.x; M.cz = f.z; M.zoom = Math.max(M.zoom, 1.4); clampView(c); M.flash = { x: f.x, z: f.z, t: performance.now(), f }; draw(); });
}
function draw() {
  const c = document.getElementById('wmcan'); if (!c) return; const g = c.getContext('2d'), k = M.zoom * 4;
  g.fillStyle = H.map.mapBack || '#28425a'; g.fillRect(0, 0, c.width, c.height);
  const [ox, oy] = toScreen(c, 0, 0); g.imageSmoothingEnabled = true; if (V.V.overview.complete && V.V.overview.naturalWidth) g.drawImage(V.V.overview, ox, oy, H.map.width * k, H.map.depth * k);
  if (k > 2) { g.save(); g.translate(ox, oy); g.scale(k, k); for (const p of V.V.world.pieces.values()) if (p.buildings) V.drawRoofs(g, p.buildings); g.restore(); }
  const size = k < 1.5 ? 15 : Math.max(18, Math.min(30, 12 + k * 1.2));
  const RANK = { service: 0, monster: 2 }, taken = []; M.shown = []; // zoomed out, marks that would sit on top of each other wait until you zoom in
  for (const f of F.list.slice().sort((p, q) => (RANK[p.kind] ?? 1) - (RANK[q.kind] ?? 1))) {
    const [x, y] = toScreen(c, f.x, f.z); if (x < -20 || y < -20 || x > c.width + 20 || y > c.height + 20) continue;
    if (k < 6 && f !== M.hover && taken.some(([a, b]) => Math.hypot(a - x, b - y) < size * 0.8)) continue; taken.push([x, y]); M.shown.push(f); drawMark(g, f, x, y, f === M.hover ? size * 1.2 : size);
  }

  // place names, on top of the marks; the ones that would overlap wait until you zoom in
  g.textAlign = 'center'; g.textBaseline = 'middle'; const said = [];
  for (const a of (H.map.areas || []).filter((q) => q.points && q.kind !== 'other').sort((p, q) => (q.kind === 'town') - (p.kind === 'town'))) {
    const [x, z] = mid(a.points), [sx, sy0] = toScreen(c, x, z), big = a.kind === 'town'; if (sx < -80 || sy0 < -20 || sx > c.width + 80 || sy0 > c.height + 20 || (!big && k < 2.4)) continue;
    g.font = (big ? '700 ' + Math.round(k < 1.5 ? 13 : 15 + k * 0.6) : '600 ' + Math.round(11 + k * 0.3)) + 'px Cinzel, Georgia, serif';
    const sy = sy0 - (big ? (k < 1.5 ? 14 : 0) : 20), w = g.measureText(a.name).width / 2; if (said.some(([p, q, v]) => Math.abs(p - sx) < v + w + 4 && Math.abs(q - sy) < 15)) continue; said.push([sx, sy, w]);
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(a.name, sx, sy); g.fillStyle = big ? '#f4d98a' : '#e9dcc0'; g.fillText(a.name, sx, sy);
  }
  // people: NPC players white, monsters yellow, you a white arrow
  for (const n of Npc.everyone()) if (n.sim) { const [x, y] = toScreen(c, n.e.tx + 0.5, n.e.tz + 0.5); g.fillStyle = '#f0f0f0'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  const [px, py] = toScreen(c, P.e.tx + 0.5, P.e.tz + 0.5); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); g.stroke();
  if (M.pin) { const [x, y] = toScreen(c, M.pin.x, M.pin.z); for (const [col, w] of [['#1a120a', 5], ['#ffd860', 2.5]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, 15, 0, 7); g.stroke(); } } // the spot the wiki asked for
  if (M.flash && performance.now() - M.flash.t < 2500) { const [x, y] = toScreen(c, M.flash.x, M.flash.z), t = (performance.now() - M.flash.t) / 600; g.strokeStyle = '#ffd860'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 10 + (t % 1) * 16, 0, 7); g.stroke(); }
  const tip = M.hover || (M.flash && M.flash.f && performance.now() - M.flash.t < 2500 ? M.flash.f : null);
  if (tip) {
    const [x, y] = toScreen(c, tip.x, tip.z), txt = tip.label + (tip.n > 1 ? ' x' + tip.n : '');
    g.font = '600 13px system-ui, sans-serif'; const w = g.measureText(txt).width + 14, tx = Math.min(c.width - w - 4, Math.max(4, x - w / 2)), ty = Math.max(4, y - size - 26);
    g.fillStyle = 'rgba(20,12,6,.92)'; g.strokeStyle = '#c9a060'; g.lineWidth = 1; g.fillRect(tx, ty, w, 22); g.strokeRect(tx + 0.5, ty + 0.5, w - 1, 21);
    g.fillStyle = '#f0e2c0'; g.textAlign = 'left'; g.fillText(txt, tx + 7, ty + 11.5);
  }
}
