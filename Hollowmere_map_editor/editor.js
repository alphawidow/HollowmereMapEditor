// Hollowmere map editor. Edits a map (solo-rpg/world/map-format.md) and draws it with world.js.
import { World, eveningLights, THREE } from './world.js';
import * as MD from './mapdata.js';
import { MODELS, CATEGORIES, CHARACTERS, BY_MODEL, CHAR_BY_MODEL } from './catalog.js';

const $ = (id) => document.getElementById(id);
const AUTOSAVE = 'hollowmere-editor-map-v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r3 = (v) => Math.round(v * 1000) / 1000;
const deg = (r) => Math.round(((r * 180 / Math.PI) % 360 + 360) % 360);

// ---------- renderer and scene
const view = $('view');
const GPU = (() => { try { const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); return { name, soft: /swiftshader|basic render|llvmpipe|software/i.test(name) }; } catch (e) { return { name: '?', soft: false }; } })();
const renderer = new THREE.WebGLRenderer({ antialias: !GPU.soft, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, GPU.soft ? 0.75 : 1.25));
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
const lights = eveningLights(scene, renderer);
const world = new World({ scene, renderer, assetBase: './', onProgress: (d, t) => { $('loadbar').style.width = Math.round(d / t * 100) + '%'; $('loadtext').textContent = 'Loading models and textures… ' + d + ' of ' + t; } });
const cam = { target: new THREE.Vector3(37, 0, 38), yaw: 0.35, pitch: 0.95, dist: 34 };
let map = null, dirty = true, overlayDirty = true;
const need = () => { dirty = true; };

// ---------- edit state
const S = {
  tool: 'select', sel: [], selType: null, // selType: object | building | spawn | area
  brush: { size: 3, strength: 0.5 }, paintLayer: 'cobble', heightMode: 'raise', waterMode: 'dig', walkMode: 1,
  placeModel: null, placeCat: 'Trees & plants', vary: true, snap: 0.25, placeRot: 0, placeSearch: '',
  buildPreset: { w: 6, d: 6, style: 'stone', floors: 1, upper: 'timber' },
  spawnModel: 'skeleton', areaDraft: null, settingStart: false,
  view: { grid: false, tiles: false, areas: true, top: false, bright: false, shadows: !GPU.soft, roofs: false },
  hover: null, flash: null, problems: []
};
const undoStack = [], redoStack = [];
let idCounter = 1;
const newId = (p) => { const used = new Set([...map.objects, ...map.spawns, ...map.areas, ...map.buildings].map((x) => x.id)); while (used.has(p + idCounter)) idCounter++; return p + idCounter++; };

// ---------- tools
const ICON = {
  select: '<path d="M5 3l12 8-5 1 3 6-2 1-3-6-4 4z" fill="currentColor"/>',
  paint: '<path d="M4 16c3 0 3 4 7 3 3-1 2-5-1-6l8-9 2 2-8 9c3 1 4 5 1 7-4 2-10-1-9-6z" fill="currentColor"/>',
  height: '<path d="M2 19l6-9 4 5 3-4 7 8z" fill="currentColor"/>',
  water: '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z" fill="currentColor"/>',
  build: '<path d="M3 11l9-7 9 7v9h-6v-6h-6v6H3z" fill="currentColor"/>',
  place: '<path d="M12 2l5 8h-3l4 6h-5v5h-2v-5H6l4-6H7z" fill="currentColor"/>',
  spawn: '<circle cx="12" cy="6" r="3.5" fill="currentColor"/><path d="M5 21c0-6 3-9 7-9s7 3 7 9z" fill="currentColor"/>',
  area: '<path d="M4 6l7-3 9 4-2 11-9 3-5-6z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="3 2"/>',
  walk: '<path d="M3 3h8v8H3zM13 13h8v8h-8z" fill="currentColor"/><path d="M13 3h8v8h-8zM3 13h8v8H3z" fill="none" stroke="currentColor" stroke-width="2"/>'
};
const TOOLS = [['select', 'Select', '1'], ['paint', 'Ground', '2'], ['height', 'Height', '3'], ['water', 'Water', '4'], ['build', 'Houses', '5'], ['place', 'Objects', '6'], ['spawn', 'People', '7'], ['area', 'Areas', '8'], ['walk', 'Walkable', '9']];
$('rail').innerHTML = TOOLS.map(([id, name, k]) => '<button class="tool" data-tool="' + id + '" title="' + name + ' (' + k + ')" aria-pressed="false"><svg viewBox="0 0 24 24">' + ICON[id] + '</svg>' + name + '</button>').join('');
function setTool(t) {
  if (S.areaDraft && t !== 'area') S.areaDraft = null;
  S.tool = t; S.settingStart = false;
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
  if (t !== 'select') clearSel(false);
  if (t !== 'place') hideGhost();
  if (t === 'walk' && !S.view.tiles) toggleView('tiles', true);
  renderSide(); overlayDirty = true; need();
}

// ---------- undo / redo
const strip = (k, v) => (k.startsWith('_') ? undefined : v);
function snapshot() { return { h: map.heights.slice(), p: map.paint.slice(), t: map.tiles.slice(), j: JSON.stringify({ buildings: map.buildings, objects: map.objects, spawns: map.spawns, areas: map.areas, start: map.start, name: map.name, waterLevel: map.waterLevel, notes: map.notes }, strip) }; }
function pushUndo() { store.edited = true; undoStack.push(snapshot()); if (undoStack.length > 80) undoStack.shift(); redoStack.length = 0; changed(); }
function restore(s) {
  map.heights.set(s.h); map.paint.set(s.p); map.tiles.set(s.t); Object.assign(map, JSON.parse(s.j));
  clearSel(false); world.setMap(map); applyRoofView(); overlayDirty = true; need(); renderSide(); changed();
}
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); toast('Undone'); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); toast('Redone'); }
let saveTimer = 0;
const cap = (n) => (window.claude && window.claude.use ? Promise.resolve(window.claude.use(n)).catch(() => null) : Promise.resolve(null));
const store = { db: null, ready: false, writing: false, again: false, edited: false };
function changed() {
  $('undo').disabled = !undoStack.length; $('redo').disabled = !redoStack.length;
  clearTimeout(saveTimer); $('stSave').textContent = 'Saving…';
  saveTimer = setTimeout(saveNow, 1500);
}
function saveNow() {
  let local = false;
  const json = JSON.stringify(MD.encodeMap(map));
  try { localStorage.setItem(AUTOSAVE, json); localStorage.setItem(AUTOSAVE + '-at', String(Date.now())); local = true; } catch (e) { /* storage off */ }
  if (store.ready && store.edited) saveToAccount(json, local); else $('stSave').textContent = local ? 'Saved in this browser' : 'Use Save file to keep your map';
}
// Your map is also kept with this page in your Claude account, so it is there on any device (and Claude can read it).
async function saveToAccount(json, local) {
  if (store.writing) { store.again = json; return; }
  store.writing = true;
  try { await store.db.doc('maps/current').set({ savedAt: Date.now(), name: map.name, map: json }); $('stSave').textContent = 'Saved'; }
  catch (e) { $('stSave').textContent = local ? 'Saved in this browser only' : 'Not saved: use Save file'; }
  store.writing = false;
  if (store.again) { const j = store.again; store.again = false; saveToAccount(j, local); }
}
async function connectAccount() {
  const db = await cap('db'); if (!db) return;
  let timer; const timeout = new Promise((r) => { timer = setTimeout(() => r('timeout'), 10000); });
  let snap;
  try { snap = await Promise.race([db.doc('maps/current').get(), timeout]); } catch (e) { snap = 'error'; }
  clearTimeout(timer);
  if (snap === 'timeout' || snap === 'error') return; // never write over a save we could not read
  store.db = db; store.ready = true;
  if (snap.exists) {
    const d = snap.data(), localAt = +(localStorage.getItem(AUTOSAVE + '-at') || 0);
    if (d && d.map && d.savedAt > localAt + 2000 && !store.edited) {
      try { const m = MD.decodeMap(d.map); loadMap(m); undoStack.length = 0; changed(); toast('Opened your latest saved map: ' + m.name, 'ok', 3500); } catch (e) { /* keep what is open */ }
    }
  }
  $('stSave').textContent = store.edited ? 'Saving…' : 'Your map saves as you work';
  if (store.edited) saveNow();
}

// ---------- camera
function placeCamera() {
  const p = S.view.top ? 1.5 : cam.pitch;
  camera.position.set(cam.target.x + Math.sin(cam.yaw) * Math.cos(p) * cam.dist, cam.target.y + Math.sin(p) * cam.dist, cam.target.z + Math.cos(cam.yaw) * Math.cos(p) * cam.dist);
  camera.lookAt(cam.target);
  camera.far = cam.dist * 4 + 200; camera.updateProjectionMatrix();
  scene.fog.near = cam.dist * 1.1 + 12; scene.fog.far = cam.dist * 2.6 + 50;
  lights.follow(cam.target, clamp(cam.dist * 0.9, 18, 70));
}
function resize() { const r = view.getBoundingClientRect(); renderer.setSize(r.width, r.height); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix(); need(); }
window.addEventListener('resize', resize);
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function setRay(ev) { const r = renderer.domElement.getBoundingClientRect(); mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera); }
function groundPoint(ev) { setRay(ev); const h = ray.intersectObject(world.ground, false)[0]; if (h) return h.point; const t = (0 - ray.ray.origin.y) / ray.ray.direction.y; return t > 0 ? ray.ray.origin.clone().addScaledVector(ray.ray.direction, t) : null; }
function toScreen(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera), r = renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, v.z < 1 && v.z > -1]; }

// ---------- overlay drawn on the ground (grid, walkable tiles, areas, warnings, selection)
let ovCanvas, ovCtx, ovTex, ovMesh, PX = 16;
function buildOverlay() {
  if (ovMesh) { scene.remove(ovMesh); ovTex.dispose(); }
  PX = clamp(Math.floor(2048 / Math.max(map.width, map.depth)), 4, 16);
  ovCanvas = document.createElement('canvas'); ovCanvas.width = map.width * PX; ovCanvas.height = map.depth * PX; ovCtx = ovCanvas.getContext('2d');
  ovTex = new THREE.CanvasTexture(ovCanvas); ovTex.colorSpace = THREE.SRGBColorSpace; ovTex.anisotropy = 4;
  const g = new THREE.BufferGeometry(), gg = world.ground.geometry;
  g.setIndex(gg.index); g.setAttribute('position', gg.attributes.position); g.setAttribute('uv', world.overlayUV);
  ovMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: ovTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false, toneMapped: false }));
  ovMesh.frustumCulled = false; ovMesh.renderOrder = 2; scene.add(ovMesh);
  overlayDirty = true;
}
function tileRect(g, tx, tz, inset = 0) { g.fillRect(tx * PX + inset, tz * PX + inset, PX - inset * 2, PX - inset * 2); }
function drawOverlay() {
  overlayDirty = false;
  const g = ovCtx, W = map.width, D = map.depth, grid = world.grid;
  g.clearRect(0, 0, ovCanvas.width, ovCanvas.height);
  if (S.view.areas || S.tool === 'area') for (const a of map.areas) {
    if (!a.points || a.points.length < 2) continue;
    g.beginPath(); a.points.forEach(([x, z], i) => (i ? g.lineTo(x * PX, z * PX) : g.moveTo(x * PX, z * PX))); g.closePath();
    const sel = S.selType === 'area' && S.sel.includes(a);
    g.fillStyle = (a.color || '#e0b050') + (sel ? '44' : '24'); g.fill();
    g.lineWidth = Math.max(2, PX / 5); g.setLineDash([PX * 0.6, PX * 0.4]); g.strokeStyle = (a.color || '#e0b050') + (sel ? 'ff' : 'b0'); g.stroke(); g.setLineDash([]);
  }
  if (S.view.tiles || S.tool === 'walk') {
    for (let tz = 0; tz < D; tz++) for (let tx = 0; tx < W; tx++) {
      const i = tz * W + tx, man = map.tiles[i];
      if (man === 1) { g.fillStyle = '#ff2a1ab0'; tileRect(g, tx, tz, 1); }
      else if (man === 2) { g.fillStyle = '#3cff5a90'; tileRect(g, tx, tz, 1); }
      else if (grid.blocked[i]) { const w = grid.owner[i] && grid.owner[i].kind === 'water'; g.fillStyle = w ? '#2050ff40' : '#ff3a2a66'; tileRect(g, tx, tz, 1); }
    }
    g.strokeStyle = '#7ac8ff'; g.lineWidth = Math.max(1.5, PX / 8);
    for (const B of map.buildings) for (const [tx, tz] of MD.doorApron(B)) g.strokeRect(tx * PX + 2, tz * PX + 2, PX - 4, PX - 4);
  }
  if (S.view.grid || S.tool === 'walk' || S.tool === 'build') {
    g.strokeStyle = '#00000038'; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x++) { g.moveTo(x * PX + 0.5, 0); g.lineTo(x * PX + 0.5, D * PX); }
    for (let z = 0; z <= D; z++) { g.moveTo(0, z * PX + 0.5); g.lineTo(W * PX, z * PX + 0.5); }
    g.stroke();
  }
  // start tile
  g.fillStyle = '#ffd76a'; g.strokeStyle = '#000'; g.lineWidth = 2;
  { const [sx, sz] = map.start, c = PX / 2; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? c * 0.4 : c * 0.9, a = k / 10 * Math.PI * 2 - Math.PI / 2; g.lineTo(sx * PX + c + Math.cos(a) * r, sz * PX + c + Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke(); }
  // monster wander ranges
  for (const s of map.spawns) if (s.kind === 'monster' && s.wander) { g.strokeStyle = '#ff6a5a99'; g.lineWidth = 2; g.strokeRect((s.x - s.wander) * PX, (s.z - s.wander) * PX, (s.wander * 2 + 1) * PX, (s.wander * 2 + 1) * PX); }
  // selection
  g.lineWidth = Math.max(2, PX / 6); g.strokeStyle = '#ffd76a';
  if (S.selType === 'building') for (const B of S.sel) { g.strokeRect(B.a * PX, B.b * PX, (B.w + 1) * PX, (B.d + 1) * PX); g.fillStyle = '#7ac8ff99'; for (const [tx, tz] of MD.doorApron(B)) tileRect(g, tx, tz, 3); }
  if (S.selType === 'object') for (const o of S.sel) { g.fillStyle = '#ffd76a55'; for (const [tx, tz] of MD.objectTiles(o, BY_MODEL[o.model], world.sizes[o.model])) tileRect(g, tx, tz, 1); const [cx, cz] = [o.x * PX, o.z * PX]; g.beginPath(); g.arc(cx, cz, PX * 0.25, 0, 7); g.stroke(); }
  if (S.selType === 'spawn') for (const s of S.sel) g.strokeRect(s.x * PX + 1, s.z * PX + 1, PX - 2, PX - 2);
  // ghost footprint (placing a building or object)
  if (S.ghostTiles) { g.fillStyle = S.ghostBad ? '#ff4a3a88' : '#8aff6a66'; for (const [tx, tz] of S.ghostTiles) tileRect(g, tx, tz, 1); }
  // area being drawn
  if (S.areaDraft && S.areaDraft.length) {
    g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, PX / 5); g.beginPath();
    S.areaDraft.forEach(([x, z], i) => (i ? g.lineTo(x * PX, z * PX) : g.moveTo(x * PX, z * PX)));
    if (S.hover && S.hover.snapPt) g.lineTo(S.hover.snapPt[0] * PX, S.hover.snapPt[1] * PX);
    g.stroke(); g.fillStyle = '#fff'; for (const [x, z] of S.areaDraft) { g.beginPath(); g.arc(x * PX, z * PX, PX * 0.25, 0, 7); g.fill(); }
  }
  // warnings
  const fl = S.flash && performance.now() < S.flash.until ? S.flash.tiles : [];
  for (const [tx, tz] of fl) { g.fillStyle = '#ff3a1acc'; tileRect(g, tx, tz, 1); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(tx * PX + 1, tz * PX + 1, PX - 2, PX - 2); }
  ovTex.needsUpdate = true;
}

// ---------- brush ring
const ringGeo = new THREE.BufferGeometry(); ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(65 * 3), 3));
const ring = new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: '#ffe9a8', depthTest: false, transparent: true, opacity: 0.9, fog: false, toneMapped: false }));
ring.renderOrder = 5; ring.frustumCulled = false; ring.visible = false; scene.add(ring);
function placeRing(x, z, r, square) {
  const p = ringGeo.attributes.position;
  for (let i = 0; i <= 64; i++) {
    let px, pz;
    if (square) { const t = i / 64 * 4, s = Math.floor(t) % 4, f = t - Math.floor(t); const c = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]; px = x + r * lerp(c[s][0], c[s + 1][0], f); pz = z + r * lerp(c[s][1], c[s + 1][1], f); }
    else { const a = i / 64 * Math.PI * 2; px = x + Math.cos(a) * r; pz = z + Math.sin(a) * r; }
    p.setXYZ(i, px, MD.heightAt(map, px, pz) + 0.08, pz);
  }
  p.needsUpdate = true; ring.visible = true;
}

// ---------- ghost (object being placed)
let ghost = null, ghostModel = null;
function showGhost(model) {
  if (ghostModel === model && ghost) return;
  hideGhost(); ghostModel = model;
  const src = world.M[model]; if (!src) return;
  ghost = src.clone(true); ghost.traverse((o) => { if (o.isMesh) { o.material = world.lambertOf(o.material); o.castShadow = false; } });
  scene.add(ghost);
}
function hideGhost() { if (ghost) scene.remove(ghost); ghost = null; ghostModel = null; S.ghostTiles = null; overlayDirty = true; need(); }
const snapV = (v, s) => (s ? Math.round(v / s) * s : v);
function snapFor(model) { const c = BY_MODEL[model]; return c && c.snap ? c.snap : S.snap; }
function snapPos(p, model, ev) {
  const s = ev && ev.altKey ? 0 : snapFor(model);
  if (s === 1) return [Math.floor(p.x) + 0.5, Math.floor(p.z) + 0.5];
  return [r3(snapV(p.x, s)), r3(snapV(p.z, s))];
}

// ---------- selection
function clearSel(render = true) { S.sel = []; S.selType = null; overlayDirty = true; need(); if (render) renderSide(); syncHandles(); }
function select(items, type, add = false) {
  if (add && S.selType === type) { for (const it of items) { const i = S.sel.indexOf(it); if (i >= 0) S.sel.splice(i, 1); else S.sel.push(it); } }
  else { S.sel = [...items]; S.selType = items.length ? type : null; }
  if (!S.sel.length) S.selType = null;
  overlayDirty = true; need(); renderSide(); syncHandles();
}

// ---------- after a change: recompute walkable tiles, warnings, glow
function afterEdit({ objects = [], glow = true } = {}) {
  world.recomputeBlocked();
  if (objects.some((o) => BY_MODEL[o.model] && BY_MODEL[o.model].surface)) world.refreshAllObjects();
  if (glow) world.refreshGlow();
  overlayDirty = true; need(); updateWarnCount();
}
function warnFor(objs) {
  const out = [];
  for (const o of objs) for (const p of MD.checkObject(map, world.grid, o, world)) out.push(p);
  for (const B of map.buildings) for (const p of doorwayProblems(B)) if (objs.includes(p.ref) && !out.some((q) => q.text.includes('doorway of ' + B.name))) out.push(p);
  if (out.length) { toast(out[0].text + (out.length > 1 ? ' (+' + (out.length - 1) + ' more)' : ''), 'warn', 5000); flash(out.flatMap((p) => p.tiles)); }
  return out;
}
function flash(tiles, ms = 4000) { S.flash = { tiles, until: performance.now() + ms }; overlayDirty = true; need(); setTimeout(() => { overlayDirty = true; need(); }, ms + 50); }
let warnTimer = 0;
function updateWarnCount() {
  clearTimeout(warnTimer);
  warnTimer = setTimeout(() => { let n = 0; for (const o of map.objects) n += MD.checkObject(map, world.grid, o, world).length; for (const B of map.buildings) n += doorwayProblems(B).length; S.problemCount = n; $('stWarn').innerHTML = n ? '<span class="warn">' + n + ' path warning' + (n > 1 ? 's' : '') + '</span> (Check map)' : 'No path warnings'; }, 400);
}

// ---------- toasts
function toast(text, cls = '', ms = 2200) { const el = document.createElement('div'); el.className = 'toast ' + cls; el.textContent = text; $('toasts').appendChild(el); setTimeout(() => el.remove(), ms); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); }

// ---------- terrain brushes
function brushVerts(p, r, fn) {
  const W1 = map.width + 1, x0 = Math.max(0, Math.floor(p.x - r)), x1 = Math.min(map.width, Math.ceil(p.x + r)), z0 = Math.max(0, Math.floor(p.z - r)), z1 = Math.min(map.depth, Math.ceil(p.z + r));
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - p.x, z - p.z); if (d > r) continue;
    const f = 1 - Math.pow(d / r, 2.2); // soft falloff
    fn(z * W1 + x, Math.max(0, f), x, z);
  }
  return [x0, z0, x1, z1];
}
const LAYERS = { grass: -1, sand: 2, dirt: 0, cobble: 1 };
const ABOVE = { [-1]: [2, 0, 1], 2: [0, 1], 0: [1], 1: [] };
function paintAt(p, dt) {
  const L = LAYERS[S.paintLayer], r = S.brush.size, amt = S.brush.strength * dt * 600, P = map.paint;
  const box = brushVerts(p, r, (i, f) => {
    const a = amt * f;
    if (L >= 0) P[i * 3 + L] = Math.min(255, P[i * 3 + L] + a);
    for (const k of ABOVE[L]) P[i * 3 + k] = Math.max(0, P[i * 3 + k] - a);
  });
  world.updateGround(box[0], box[1], box[2], box[3]);
}
function heightAtBrush(p, dt, mode) {
  const r = S.brush.size, H = map.heights, W1 = map.width + 1, k = S.brush.strength * dt;
  const src = mode === 'smooth' ? H.slice() : null;
  const box = brushVerts(p, r, (i, f, x, z) => {
    if (mode === 'raise') H[i] += k * 2.2 * f;
    else if (mode === 'lower') H[i] -= k * 2.2 * f;
    else if (mode === 'flatten') H[i] = lerp(H[i], S.flatTo, clamp(k * 8 * f, 0, 1));
    else if (mode === 'smooth') { let s = 0, n = 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx > map.width || zz > map.depth) continue; s += src[zz * W1 + xx]; n++; } H[i] = lerp(H[i], s / n, clamp(k * 10 * f, 0, 1)); }
    else if (mode === 'dig') H[i] = lerp(H[i], Math.min(H[i], map.waterLevel - 0.75), clamp(k * 6 * f, 0, 1));
    else if (mode === 'fill') H[i] = lerp(H[i], Math.max(H[i], map.waterLevel + 0.22), clamp(k * 6 * f, 0, 1));
    H[i] = clamp(H[i], -300, 300);
  });
  world.updateGround(box[0], box[1], box[2], box[3]);
  // things standing on changed ground follow it
  for (const o of map.objects) if (o.x >= box[0] - 1 && o.x <= box[2] + 1 && o.z >= box[1] - 1 && o.z <= box[3] + 1) world.updateObject(o);
  for (const s of map.spawns) if (s.x >= box[0] - 1 && s.x <= box[2] + 1 && s.z >= box[1] - 1 && s.z <= box[3] + 1) world.updateSpawn(s);
}
function walkPaint(p) {
  const n = Math.max(0, Math.round(S.brush.size) - 1), cx = Math.floor(p.x), cz = Math.floor(p.z); let ch = false;
  for (let z = cz - n; z <= cz + n; z++) for (let x = cx - n; x <= cx + n; x++) { if (x < 0 || z < 0 || x >= map.width || z >= map.depth) continue; const i = z * map.width + x; if (map.tiles[i] !== S.walkMode) { map.tiles[i] = S.walkMode; ch = true; } }
  if (ch) { world.recomputeBlocked(); overlayDirty = true; need(); }
}
// Flatten the ground under a building (and blend a ring around it)
function flattenFor(B) {
  const fy = MD.floorY(B) - 0.03, W1 = map.width + 1, H = map.heights;
  const x0 = B.a - 1, x1 = B.a + B.w + 2, z0 = B.b - 1, z1 = B.b + B.d + 2;
  for (let z = z0 - 3; z <= z1 + 3; z++) for (let x = x0 - 3; x <= x1 + 3; x++) {
    if (x < 0 || z < 0 || x > map.width || z > map.depth) continue;
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), d = Math.hypot(dx, dz);
    const t = d <= 0 ? 1 : d >= 3.5 ? 0 : 1 - d / 3.5;
    H[z * W1 + x] = lerp(H[z * W1 + x], fy, t * t * (3 - 2 * t));
  }
  world.updateGround(x0 - 4, z0 - 4, x1 + 4, z1 + 4);
  for (const o of map.objects) if (o.x > x0 - 5 && o.x < x1 + 5 && o.z > z0 - 5 && o.z < z1 + 5) world.updateObject(o);
}

// ---------- buildings
function buildingObjects(B) { return map.objects.filter((o) => { const tx = Math.floor(o.x), tz = Math.floor(o.z); return tx >= B.a && tx <= B.a + B.w && tz >= B.b && tz <= B.b + B.d; }); }
function buildingSpawns(B) { return map.spawns.filter((s) => s.x >= B.a && s.x <= B.a + B.w && s.z >= B.b && s.z <= B.b + B.d); }
function moveBuilding(B, dx, dz, carry) {
  carry = carry || { objs: buildingObjects(B), sps: buildingSpawns(B) };
  for (const o of carry.objs) { o.x = r3(o.x + dx); o.z = r3(o.z + dz); }
  for (const s of carry.sps) { s.x += dx; s.z += dz; }
  B.a += dx; B.b += dz;
}
// Trees, plants and rocks under a building (or in its doorway) are cleared away. Returns how many.
function clearNatureUnder(B, keep = []) {
  const apron = MD.doorApron(B);
  const gone = map.objects.filter((o) => {
    if (keep.includes(o)) return false;
    const c = BY_MODEL[o.model]; if (!c || !(c.cat === 'Trees & plants' || c.cat === 'Rocks') || /PropVine/.test(o.model)) return false;
    const tx = Math.floor(o.x), tz = Math.floor(o.z);
    return (tx >= B.a - 1 && tx <= B.a + B.w + 1 && tz >= B.b - 1 && tz <= B.b + B.d + 1) || apron.some(([x, z]) => x === tx && z === tz);
  });
  for (const o of gone) { world.removeObject(o); map.objects.splice(map.objects.indexOf(o), 1); }
  return gone.length;
}
function rotateBuilding(B) {
  const cx = B.a + 0.5 + B.w / 2, cz = B.b + 0.5 + B.d / 2;
  const inObjs = buildingObjects(B), inSp = buildingSpawns(B);
  const turn = (side, k) => { const n = MD.modulesOn(B, side); return side === 'N' ? ['E', k] : side === 'E' ? ['S', n - 1 - k] : side === 'S' ? ['W', k] : ['N', n - 1 - k]; };
  B.door = turn(...B.door); B.windows = (B.windows || []).map(([s, k]) => turn(s, k));
  if (B.chimney) B.chimney = [-B.chimney[1], B.chimney[0]];
  const w = B.w; B.w = B.d; B.d = w; B.a = Math.round(cx - 0.5 - B.w / 2); B.b = Math.round(cz - 0.5 - B.d / 2);
  // (x, z) around the centre turns to (-z, x): clockwise seen from above
  for (const o of inObjs) { const dx = o.x - cx, dz = o.z - cz; o.x = r3(cx - dz); o.z = r3(cz + dx); o.rot = (o.rot || 0) - Math.PI / 2; }
  for (const s of inSp) { const dx = s.x + 0.5 - cx, dz = s.z + 0.5 - cz; s.x = Math.floor(cx - dz); s.z = Math.floor(cz + dx); s.facing = (s.facing || 0) - Math.PI / 2; }
}
function rebuildBuilding(B, { flatten = false } = {}) {
  if (flatten) flattenFor(B);
  world.addBuilding(B);
  for (const o of buildingObjects(B)) world.updateObject(o);
  for (const s of buildingSpawns(B)) world.updateSpawn(s);
  applyRoofView();
}
function applyRoofView() {
  const inB = testState && testState.inB;
  for (const [B, rec] of world.bmeshes) for (const m of rec.upper) m.visible = !S.view.roofs && B !== inB;
  need();
}
function newBuilding(a, b) {
  const p = S.buildPreset, n = map.buildings.length + 1;
  return { id: newId('b'), name: (p.style === 'stone' ? 'Stone house ' : 'House ') + n, a, b, w: p.w, d: p.d, style: p.style, floors: p.floors, upper: p.floors > 1 ? p.upper : undefined, jetty: p.floors > 1 && p.upper === 'timber', quoins: p.style === 'stone', door: ['S', Math.max(0, Math.floor(p.w / 4))], windows: [['N', 0], ['E', 0], ['W', 0]].filter(([s, k]) => k < MD.modulesOn(p, s)), floor: p.style === 'stone' ? 'FloorBrick' : 'FloorWoodDark', chimney: [1, -1], floorY: 0.06 };
}
const PIECE_WORDS = (n) => (/PropSupport/.test(n) ? 'A wooden brace' : /WallBottomCover/.test(n) ? 'A timber beam' : /Corner/.test(n) ? 'A corner post' : /Roof/.test(n) ? 'Part of the roof' : /Chimney/.test(n) ? 'The chimney' : /Window|Shutter/.test(n) ? 'A window' : /Wall/.test(n) ? 'A wall' : 'Part of the building');
// Anything inside a door opening: the door's width and head height, 1 m deep on both sides of the wall.
function doorwayProblems(B) {
  const out = [], rec = world.bmeshes.get(B); if (!rec) return out;
  const tiles = (() => { const t = MD.doorTile(B), [dx, dz] = MD.OUT[B.door[0]]; return [t, [t[0] + dx, t[1] + dz], [t[0] - dx, t[1] - dz]]; })();
  for (const n of rec.doorHits || []) out.push({ text: PIECE_WORDS(n) + ' sticks into the doorway of ' + (B.name || 'a building') + '.', tiles, kind: 'building', ref: B });
  for (const o of world.doorObjectHits(B)) out.push({ text: (o.name || BY_MODEL[o.model]?.label || o.model) + ' sticks into the doorway of ' + (B.name || 'a building') + '.', tiles, kind: 'object', ref: o });
  return out;
}
function buildingProblems(B) {
  const out = map.buildings.includes(B) ? doorwayProblems(B) : [];
  for (const O of map.buildings) if (O !== B && B.a <= O.a + O.w && O.a <= B.a + B.w && B.b <= O.b + O.d && O.b <= B.b + B.d) out.push({ text: 'Overlaps ' + (O.name || 'another building') + '.', tiles: [] });
  for (const o of map.objects) { const c = BY_MODEL[o.model]; if (c && (c.cat === 'Trees & plants' || c.cat === 'Rocks')) continue; const tx = Math.floor(o.x), tz = Math.floor(o.z); if (MD.onWallRing(B, tx, tz) && MD.objectTiles(o, c, world.sizes[o.model]).length) out.push({ text: (c?.label || o.model) + ' is in the way of a wall of ' + B.name + '.', tiles: [[tx, tz]] }); }
  const ap = MD.doorApron(B), apron = [ap[1], ap[4]];
  for (const o of map.objects) { if (MD.objectTiles(o, BY_MODEL[o.model], world.sizes[o.model]).some(([x, z]) => apron.some(([ax, az]) => ax === x && az === z))) out.push({ text: (BY_MODEL[o.model]?.label || o.model) + ' blocks the doorway of ' + B.name + '.', tiles: apron }); }
  if (map.buildings.includes(B)) for (const o of map.objects) for (const p of MD.checkObject(map, world.grid, o, world)) if (/crowds the doorway/.test(p.text) && p.text.includes(B.name)) out.push(p);
  if (B.a < 0 || B.b < 0 || B.a + B.w >= map.width || B.b + B.d >= map.depth) out.push({ text: 'Part of the building is off the map.', tiles: [] });
  return out;
}

// ---------- input
const cvs = renderer.domElement;
cvs.addEventListener('contextmenu', (e) => e.preventDefault());
let drag = null, painting = null, spaceDown = false;
cvs.addEventListener('pointerdown', (e) => {
  cvs.focus(); cvs.setPointerCapture?.(e.pointerId);
  if (e.button === 2 || (e.button === 0 && e.ctrlKey && !testState)) { drag = { kind: 'orbit', x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch }; return; }
  if (e.button === 1 || (e.button === 0 && spaceDown)) { drag = { kind: 'pan', x: e.clientX, y: e.clientY, start: cam.target.clone() }; return; }
  if (e.button !== 0) return;
  if (testState) { testClick(e); return; }
  toolDown(e);
});
cvs.addEventListener('pointermove', (e) => {
  if (drag && drag.kind === 'orbit') { cam.yaw = drag.yaw - (e.clientX - drag.x) * 0.008; cam.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.005, 0.3, 1.5); need(); return; }
  if (drag && drag.kind === 'pan') {
    const k = cam.dist * 0.0016, dx = (e.clientX - drag.x) * k, dz = (e.clientY - drag.y) * k, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    cam.target.set(clamp(drag.start.x - dx * c - dz * s, -10, map.width + 10), drag.start.y, clamp(drag.start.z + dx * s - dz * c, -10, map.depth + 10)); need(); return;
  }
  if (testState) return;
  toolMove(e);
});
cvs.addEventListener('pointerup', (e) => { if (drag && (drag.kind === 'orbit' || drag.kind === 'pan')) { drag = null; return; } toolUp(e); });
cvs.addEventListener('pointerleave', () => { ring.visible = false; if (ghost) ghost.visible = false; need(); });
cvs.addEventListener('wheel', (e) => { e.preventDefault(); if (S.tool === 'place' && e.shiftKey && !testState) { S.placeRot += Math.sign(e.deltaY) * Math.PI / 12; toolMove(e); return; } cam.dist = clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.12), 4, Math.max(120, Math.max(map.width, map.depth) * 1.6)); need(); }, { passive: false });
cvs.addEventListener('dblclick', () => { if (S.tool === 'area' && S.areaDraft) finishArea(); });
cvs.tabIndex = 0;

function toolDown(e) {
  const p = groundPoint(e);
  if (S.settingStart && p) { pushUndo(); map.start = [clamp(Math.floor(p.x), 0, map.width - 1), clamp(Math.floor(p.z), 0, map.depth - 1)]; S.settingStart = false; toast('Start tile set'); overlayDirty = true; renderSide(); return; }
  const t = S.tool;
  if (t === 'select') {
    setRay(e); const hit = world.pick(ray, { roofsAsGround: false });
    if (hit && (hit.object || hit.building || hit.spawn)) {
      const type = hit.object ? 'object' : hit.building ? 'building' : 'spawn', item = hit.object || hit.building || hit.spawn;
      if (e.shiftKey) { select([item], type, true); return; }
      if (!(S.selType === type && S.sel.includes(item))) select([item], type);
      const gp = p || hit.point;
      drag = { kind: 'move', type, start: gp.clone(), moved: false, orig: S.sel.map((it) => (type === 'object' ? [it.x, it.z] : type === 'building' ? [it.a, it.b] : [it.x, it.z])) };
      if (type === 'building') drag.carry = { objs: buildingObjects(item), sps: buildingSpawns(item) };
      return;
    }
    drag = { kind: 'box', x: e.clientX, y: e.clientY, add: e.shiftKey };
    return;
  }
  if (!p) return;
  if (t === 'paint' || t === 'height' || t === 'water') {
    pushUndo(); S.flatTo = MD.heightAt(map, p.x, p.z);
    painting = { tool: t, p, last: performance.now() }; return;
  }
  if (t === 'walk') { pushUndo(); painting = { tool: t, p }; walkPaint(p); return; }
  if (t === 'place' && S.placeModel) {
    const cat = BY_MODEL[S.placeModel], [x, z] = snapPos(p, S.placeModel, e);
    pushUndo();
    const o = { id: newId('o'), model: S.placeModel, x, z, rot: r3(S.placeRot), scale: Array.isArray(cat.scale) ? [...cat.scale] : cat.scale };
    if (S.vary && cat.vary) { o.rot = r3(Math.random() * Math.PI * 2); if (!Array.isArray(o.scale)) o.scale = r3(cat.scale * (0.88 + Math.random() * 0.26)); }
    if (cat.skill) o.skill = { ...cat.skill };
    map.objects.push(o); world.addObject(o); afterEdit({ objects: [o] }); warnFor([o]);
    return;
  }
  if (t === 'build') {
    const B = newBuilding(Math.floor(p.x - S.buildPreset.w / 2), Math.floor(p.z - S.buildPreset.d / 2));
    const probs = buildingProblems(B);
    if (probs.some((q) => /Overlaps|off the map/.test(q.text))) { toast(probs[0].text + ' Pick another spot.', 'warn', 3500); return; }
    pushUndo(); map.buildings.push(B); const cleared = clearNatureUnder(B); rebuildBuilding(B, { flatten: true }); afterEdit(); if (cleared) toast('Cleared ' + cleared + ' tree' + (cleared > 1 ? 's, plants or rocks' : ', plant or rock') + ' out of the way.', 'ok', 4000);
    S.tool = 'select'; for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === 'select'));
    S.ghostTiles = null; select([B], 'building'); toast(B.name + ' placed. Set its door and windows on the right.', 'ok', 3500);
    for (const q of probs) { toast(q.text, 'warn', 5000); flash(q.tiles); }
    return;
  }
  if (t === 'spawn') {
    const info = CHAR_BY_MODEL[S.spawnModel], tx = Math.floor(p.x), tz = Math.floor(p.z);
    pushUndo();
    const s = info.kind === 'monster' ? { id: newId('s'), kind: 'monster', model: info.model, name: info.label, level: info.level || 1, x: tx, z: tz, count: 1, wander: 3, respawnTicks: 30 }
      : { id: newId('s'), kind: 'npc', model: info.model, name: info.label, role: info.role, x: tx, z: tz, facing: 0, says: '' };
    map.spawns.push(s); afterEdit(); world.addSpawn(s); select([s], 'spawn'); setToolKeep('spawn');
    return;
  }
  if (t === 'area') {
    const pt = e.altKey ? [r3(p.x), r3(p.z)] : [Math.round(p.x), Math.round(p.z)];
    if (!S.areaDraft) S.areaDraft = [];
    const f = S.areaDraft[0];
    if (f && S.areaDraft.length >= 3 && Math.hypot(pt[0] - f[0], pt[1] - f[1]) < 1.2) { finishArea(); return; }
    S.areaDraft.push(pt); overlayDirty = true; need(); renderSide();
  }
}
function setToolKeep(t) { S.tool = t; for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === t)); renderSide(); }
function toolMove(e) {
  const p = groundPoint(e); need();
  if (drag && drag.kind === 'box') { const bs = $('boxsel'); Object.assign(bs.style, { display: 'block', left: Math.min(e.clientX, drag.x) + 'px', top: Math.min(e.clientY, drag.y) + 'px', width: Math.abs(e.clientX - drag.x) + 'px', height: Math.abs(e.clientY - drag.y) + 'px' }); return; }
  if (drag && drag.kind === 'move' && p) {
    let dx = p.x - drag.start.x, dz = p.z - drag.start.z;
    if (!drag.moved && Math.hypot(dx, dz) < 0.15) return;
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    if (drag.type === 'object') {
      const s = e.altKey ? 0 : (S.sel.length === 1 ? snapFor(S.sel[0].model) : S.snap);
      if (s === 1) { dx = Math.floor(drag.orig[0][0] + dx) + 0.5 - drag.orig[0][0]; dz = Math.floor(drag.orig[0][1] + dz) + 0.5 - drag.orig[0][1]; } else if (s) { dx = snapV(drag.orig[0][0] + dx, s) - drag.orig[0][0]; dz = snapV(drag.orig[0][1] + dz, s) - drag.orig[0][1]; }
      S.sel.forEach((o, i) => { o.x = r3(clamp(drag.orig[i][0] + dx, 0, map.width - 0.01)); o.z = r3(clamp(drag.orig[i][1] + dz, 0, map.depth - 0.01)); world.updateObject(o); });
      S.ghostTiles = null; overlayDirty = true;
    } else if (drag.type === 'building') {
      const B = S.sel[0], nx = drag.orig[0][0] + Math.round(dx), nz = drag.orig[0][1] + Math.round(dz);
      if (nx !== B.a || nz !== B.b) { moveBuilding(B, nx - B.a, nz - B.b, drag.carry); world.addBuilding(B); for (const o of drag.carry.objs) world.updateObject(o); for (const s of drag.carry.sps) world.updateSpawn(s); applyRoofView(); overlayDirty = true; }
    } else if (drag.type === 'spawn') {
      S.sel.forEach((s, i) => { s.x = clamp(drag.orig[i][0] + Math.round(dx), 0, map.width - 1); s.z = clamp(drag.orig[i][1] + Math.round(dz), 0, map.depth - 1); world.updateSpawn(s); });
      overlayDirty = true;
    }
    return;
  }
  if (!p) { ring.visible = false; return; }
  const tx = Math.floor(p.x), tz = Math.floor(p.z);
  S.hover = { tx, tz, p, snapPt: [Math.round(p.x), Math.round(p.z)] };
  hoverStatus(tx, tz, p);
  const t = S.tool;
  if (t === 'paint' || t === 'height' || t === 'water') placeRing(p.x, p.z, S.brush.size, false);
  else if (t === 'walk') { const n = Math.max(0, Math.round(S.brush.size) - 1); placeRing(tx + 0.5, tz + 0.5, n + 0.5, true); }
  else ring.visible = false;
  if (painting) painting.p = p;
  if (painting && painting.tool === 'walk') walkPaint(p);
  if (t === 'place' && S.placeModel) {
    showGhost(S.placeModel);
    if (ghost) {
      const cat = BY_MODEL[S.placeModel], [x, z] = snapPos(p, S.placeModel, e);
      const o = { model: S.placeModel, x, z, rot: S.placeRot, scale: cat.scale };
      ghost.visible = true; world.objMatrix(o).decompose(ghost.position, ghost.quaternion, ghost.scale);
      if (!S._gt || performance.now() - S._gt > 90) {
        S._gt = performance.now(); S.ghostTiles = MD.objectTiles(o, cat, world.sizes[o.model]);
        map.objects.push(o); const g2 = MD.computeBlocked(map, world); const probs = MD.checkObject(map, g2, o, world); map.objects.pop();
        S.ghostBad = probs.length > 0; $('stInfo').innerHTML = probs.length ? '<span class="warn">' + esc(probs[0].text) + '</span>' : esc(cat.label) + (cat.walkAround ? ' (fine in open space)' : '');
        overlayDirty = true;
      }
    }
  }
  if (t === 'build') {
    const B = newBuilding(Math.floor(p.x - S.buildPreset.w / 2), Math.floor(p.z - S.buildPreset.d / 2)), tiles = [];
    for (let z = B.b; z <= B.b + B.d; z++) for (let x = B.a; x <= B.a + B.w; x++) tiles.push([x, z]);
    const probs = buildingProblems(B);
    S.ghostTiles = [...tiles, ...MD.doorApron(B)]; S.ghostBad = probs.length > 0; overlayDirty = true;
    $('stInfo').innerHTML = probs.length ? '<span class="warn">' + esc(probs[0].text) + '</span>' : 'Click to build here. Door faces south; change it after.';
  }
  if (t === 'area' && S.areaDraft) overlayDirty = true;
}
function toolUp(e) {
  if (painting) {
    const t = painting.tool; painting = null;
    if (t === 'height' || t === 'water') { afterEdit({ glow: true }); for (const B of map.buildings) world.addBuilding(B); applyRoofView(); }
    else if (t === 'walk') afterEdit({ glow: false });
    else { world.recomputeBlocked(); updateWarnCount(); }
    changed(); return;
  }
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'box') {
    $('boxsel').style.display = 'none';
    const x0 = Math.min(e.clientX, d.x), x1 = Math.max(e.clientX, d.x), y0 = Math.min(e.clientY, d.y), y1 = Math.max(e.clientY, d.y);
    if (x1 - x0 < 5 && y1 - y0 < 5) { if (!d.add) clearSel(); return; }
    const inside = map.objects.filter((o) => { const [sx, sy, vis] = toScreen(o.x, MD.heightAt(map, o.x, o.z), o.z); return vis && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1; });
    if (inside.length) select(inside, 'object', d.add); else if (!d.add) clearSel();
    return;
  }
  if (d.kind === 'move' && d.moved) {
    if (d.type === 'building') { const B = S.sel[0]; const n = clearNatureUnder(B, d.carry.objs); rebuildBuilding(B, { flatten: true }); afterEdit(); if (n) toast('Cleared ' + n + ' tree' + (n > 1 ? 's, plants or rocks' : ', plant or rock') + ' out of the way. Ctrl+Z puts them back.', 'ok', 4000); for (const q of buildingProblems(B)) { toast(q.text, 'warn', 5000); flash(q.tiles); } }
    else if (d.type === 'object') { afterEdit({ objects: S.sel }); warnFor(S.sel); }
    else afterEdit();
    renderSide();
  }
}
function finishArea() {
  const pts = S.areaDraft; S.areaDraft = null;
  if (!pts || pts.length < 3) { toast('An area needs at least 3 points.', 'warn'); overlayDirty = true; renderSide(); return; }
  pushUndo();
  const colors = ['#e0b050', '#c0504a', '#5aa04a', '#4f8fb0', '#a070c0', '#d08040'];
  const a = { id: newId('a'), name: 'New area', kind: 'other', minLevel: 0, maxLevel: 0, color: colors[map.areas.length % colors.length], points: pts, notes: '' };
  map.areas.push(a); S.tool = 'select'; for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === 'select'));
  select([a], 'area'); toast('Area made. Give it a name on the right.', 'ok'); setTimeout(() => $('f_name')?.select(), 50);
}

// keyboard
const held = new Set();
window.addEventListener('keydown', (e) => {
  const inField = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveFile(); return; }
  if (inField) return;
  if ($('dlg').open) return;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
  if (k === ' ') { spaceDown = true; e.preventDefault(); return; }
  if (k === 'Escape') { if (testState) return stopTest(); if (S.areaDraft) { S.areaDraft = null; overlayDirty = true; renderSide(); return; } if (S.tool === 'place' && S.placeModel) { S.placeModel = null; hideGhost(); renderSide(); return; } clearSel(); return; }
  if (testState) { if (k.toLowerCase() === 't') stopTest(); return; }
  if (k === 'Enter' && S.areaDraft) { finishArea(); return; }
  if (k === 'Delete' || k === 'Backspace') { deleteSel(); e.preventDefault(); return; }
  if (k.toLowerCase() === 'r' && !e.ctrlKey) { rotateSel(e.shiftKey ? -1 : 1); return; }
  if (k.toLowerCase() === 'f') { focusSel(); return; }
  if (k.toLowerCase() === 'g') { toggleView('grid'); return; }
  if (k.toLowerCase() === 't') { startTest(); return; }
  if (k === '[') { S.brush.size = Math.max(1, S.brush.size - 1); renderSide(); return; }
  if (k === ']') { S.brush.size = Math.min(16, S.brush.size + 1); renderSide(); return; }
  const tool = TOOLS.find((t) => t[2] === k); if (tool && !e.ctrlKey) { setTool(tool[0]); return; }
  held.add(k.toLowerCase());
});
window.addEventListener('keyup', (e) => { held.delete(e.key.toLowerCase()); if (e.key === ' ') spaceDown = false; });
window.addEventListener('blur', () => { held.clear(); spaceDown = false; });

function rotateSel(dir) {
  if (S.tool === 'place' && S.placeModel) { S.placeRot += dir * Math.PI / 4; need(); return; }
  if (!S.sel.length) return;
  pushUndo();
  if (S.selType === 'object') {
    if (S.sel.length === 1) { const o = S.sel[0]; o.rot = r3((o.rot || 0) + dir * Math.PI / 4); world.updateObject(o); }
    else { const cx = S.sel.reduce((a, o) => a + o.x, 0) / S.sel.length, cz = S.sel.reduce((a, o) => a + o.z, 0) / S.sel.length, a = -dir * Math.PI / 2; for (const o of S.sel) { const dx = o.x - cx, dz = o.z - cz; o.x = r3(cx + dx * Math.cos(a) - dz * Math.sin(a)); o.z = r3(cz + dx * Math.sin(a) + dz * Math.cos(a)); o.rot = r3((o.rot || 0) - a); world.updateObject(o); } }
    afterEdit({ objects: S.sel }); warnFor(S.sel);
  } else if (S.selType === 'building') { for (const B of S.sel) { const keep = buildingObjects(B); rotateBuilding(B); clearNatureUnder(B, keep); rebuildBuilding(B, { flatten: true }); } afterEdit(); }
  else if (S.selType === 'spawn') { for (const s of S.sel) { s.facing = r3((s.facing || 0) + dir * Math.PI / 4); world.updateSpawn(s); } }
  renderSide();
}
function deleteSel() {
  if (!S.sel.length) return;
  pushUndo();
  if (S.selType === 'object') { for (const o of S.sel) { world.removeObject(o); map.objects.splice(map.objects.indexOf(o), 1); } }
  if (S.selType === 'building') for (const B of S.sel) { world.removeBuilding(B); map.buildings.splice(map.buildings.indexOf(B), 1); }
  if (S.selType === 'spawn') for (const s of S.sel) { world.removeSpawn(s); map.spawns.splice(map.spawns.indexOf(s), 1); }
  if (S.selType === 'area') for (const a of S.sel) map.areas.splice(map.areas.indexOf(a), 1);
  toast('Deleted ' + (S.sel.length > 1 ? S.sel.length + ' items' : 'it') + '. Ctrl+Z brings it back.');
  clearSel(); afterEdit();
}
function duplicateSel() {
  if (S.selType !== 'object' || !S.sel.length) return;
  pushUndo();
  const copies = S.sel.map((o) => { const c = JSON.parse(JSON.stringify(o, strip)); c.id = newId('o'); c.x = r3(Math.min(map.width - 0.01, o.x + 1)); c.z = r3(Math.min(map.depth - 0.01, o.z + 1)); map.objects.push(c); world.addObject(c); return c; });
  afterEdit({ objects: copies }); select(copies, 'object'); toast('Copied. Drag the copy where you want it.');
}
function focusSel() {
  const it = S.sel[0]; if (!it) return;
  const [x, z] = S.selType === 'building' ? [it.a + it.w / 2, it.b + it.d / 2] : S.selType === 'area' ? [it.points.reduce((a, p) => a + p[0], 0) / it.points.length, it.points.reduce((a, p) => a + p[1], 0) / it.points.length] : [it.x + (S.selType === 'spawn' ? 0.5 : 0), it.z + (S.selType === 'spawn' ? 0.5 : 0)];
  goTo(x, z);
}
function goTo(x, z, dist) { cam.target.set(x, MD.heightAt(map, x, z), z); if (dist) cam.dist = dist; need(); }

// ---------- view toggles
function toggleView(k, v) {
  S.view[k] = v ?? !S.view[k];
  const id = { grid: 'vGrid', tiles: 'vTiles', areas: 'vAreas', top: 'vTop', bright: 'vBright', shadows: 'vShadows', roofs: 'vRoofs' }[k];
  $(id).setAttribute('aria-pressed', String(S.view[k]));
  if (k === 'bright') lights.setBright(S.view.bright);
  if (k === 'shadows') { lights.sun.castShadow = S.view.shadows; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
  if (k === 'roofs') applyRoofView();
  overlayDirty = true; need();
}
for (const [id, k] of [['vGrid', 'grid'], ['vTiles', 'tiles'], ['vAreas', 'areas'], ['vTop', 'top'], ['vBright', 'bright'], ['vShadows', 'shadows'], ['vRoofs', 'roofs']]) $(id).addEventListener('click', () => toggleView(k));

// ---------- status line
function hoverStatus(tx, tz, p) {
  if (tx < 0 || tz < 0 || tx >= map.width || tz >= map.depth) { $('stTile').textContent = 'Off the map'; return; }
  const i = tz * map.width + tx, a = MD.areaAt(map, tx, tz), own = world.grid.owner[i];
  const ground = MD.heightAt(map, p.x, p.z) < map.waterLevel ? 'water' : MD.tilePaint(map, tx, tz, 1) > 0.5 ? 'cobblestone' : MD.tilePaint(map, tx, tz, 0) > 0.5 ? 'dirt' : MD.tilePaint(map, tx, tz, 2) > 0.5 ? 'sand' : 'grass';
  const why = map.tiles[i] === 1 ? 'blocked by hand' : map.tiles[i] === 2 ? 'walkable by hand' : world.grid.blocked[i] ? 'blocked (' + (own ? (own.kind === 'object' ? (BY_MODEL[own.ref.model]?.label || own.ref.model).toLowerCase() : own.kind === 'building' ? 'wall' : own.kind === 'spawn' ? 'person' : own.kind) : '?') + ')' : 'walkable';
  $('stTile').innerHTML = 'Tile <b>' + tx + ', ' + tz + '</b> · height ' + MD.heightAt(map, p.x, p.z).toFixed(2) + ' m · ' + ground + ' · ' + why + (a ? ' · <b>' + esc(a.name) + '</b>' + (a.maxLevel ? ' (levels ' + a.minLevel + '-' + a.maxLevel + ')' : '') : '');
  if (S.tool !== 'place' && S.tool !== 'build') $('stInfo').textContent = '';
}

// ---------- side panel
const field = (id, label, input) => '<div class="field"><label for="' + id + '">' + label + '</label>' + input + '</div>';
const txt = (id, v, ph = '') => '<input type="text" id="' + id + '" value="' + esc(v) + '" placeholder="' + esc(ph) + '">';
const num = (id, v, step = 1, min = '', max = '') => '<input type="number" id="' + id + '" value="' + esc(v) + '" step="' + step + '" min="' + min + '" max="' + max + '">';
const sel = (id, v, opts) => '<select id="' + id + '">' + opts.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return '<option value="' + esc(val) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(lab) + '</option>'; }).join('') + '</select>';
const rng = (id, v, min, max, step) => '<input type="range" id="' + id + '" value="' + v + '" min="' + min + '" max="' + max + '" step="' + step + '">';
const segBtns = (name, cur, opts) => '<div class="seg">' + opts.map(([v, l]) => '<button class="btn sm" data-' + name + '="' + v + '" aria-pressed="' + (v === cur) + '">' + l + '</button>').join('') + '</div>';
function brushHTML(square) { return field('f_bsize', square ? 'Brush tiles' : 'Brush size', rng('f_bsize', S.brush.size, 1, square ? 6 : 16, 1)) + (square ? '' : field('f_bstr', 'Strength', rng('f_bstr', S.brush.strength, 0.05, 1, 0.05))) + '<p class="hint">Keys <kbd>[</kbd> and <kbd>]</kbd> change the brush size.</p>'; }

function renderSide() {
  const t = S.tool, el = $('side');
  let h = '';
  if (t === 'select') h = selectPanel();
  else if (t === 'paint') h = '<h2>Paint the ground</h2><p class="hint">Hold the left button and drag. Edges blend softly; nothing looks like tiles.</p>' + segBtns('layer', S.paintLayer, [['grass', 'Grass'], ['dirt', 'Dirt'], ['cobble', 'Cobblestone'], ['sand', 'Sand']]) + brushHTML() + '<p class="hint">Dirt, cobblestone and sand count as roads for the path checks.</p>';
  else if (t === 'height') h = '<h2>Shape the land</h2><p class="hint">Hold the left button and drag.</p>' + segBtns('hmode', S.heightMode, [['raise', 'Raise'], ['lower', 'Lower'], ['smooth', 'Smooth'], ['flatten', 'Flatten']]) + brushHTML() + '<p class="hint">Flatten levels the land to the height where you first press.</p>';
  else if (t === 'water') h = '<h2>Water</h2><p class="hint">Water shows wherever the land is below the water line (' + map.waterLevel.toFixed(2) + ' m). Dig to make lakes and rivers; fill to make land again.</p>' + segBtns('wmode', S.waterMode, [['dig', 'Dig water'], ['fill', 'Fill with land']]) + brushHTML() + '<p class="hint">Water tiles are blocked. Use dock planks (Objects, Water and docks) to make walkways and bridges over water.</p>';
  else if (t === 'walk') h = '<h2>Walkable tiles</h2><p class="hint">Red tiles are blocked, blue ones are water. Most blocking is automatic: walls, water and solid objects. Paint here only to change that by hand.</p>' + segBtns('walk', String(S.walkMode), [['1', 'Always blocked'], ['2', 'Always walkable'], ['0', 'Automatic']]) + brushHTML(true) + '<p class="hint">Blue squares in front of doors are the doorway spaces that must stay clear.</p>';
  else if (t === 'build') h = buildPanel();
  else if (t === 'place') h = placePanel();
  else if (t === 'spawn') h = '<h2>People and monsters</h2><p class="hint">Pick one, then click a tile to place it. Click it later with Select to set its name, level and what it does.</p>' + '<div class="seg">' + CHARACTERS.map((c) => '<button class="btn sm" data-spawnm="' + c.model + '" aria-pressed="' + (c.model === S.spawnModel) + '">' + esc(c.label) + '</button>').join('') + '</div>' + '<p class="hint">Monsters wander inside the red square. Bankers and shopkeepers stand still and block their tile.</p>';
  else if (t === 'area') h = areaPanel();
  el.innerHTML = h;
  bindSide();
  if (t === 'place') queueThumbs();
}
function mapPanel() {
  const n = map.objects.length;
  return '<h2>Map</h2>' + field('f_mname', 'Name', txt('f_mname', map.name)) +
    '<p>' + map.width + ' x ' + map.depth + ' tiles (1 tile = 1 metre). ' + map.buildings.length + ' buildings, ' + n + ' objects, ' + map.spawns.length + ' people, ' + map.areas.length + ' areas.</p>' +
    field('f_water', 'Water line', num('f_water', map.waterLevel, 0.05)) +
    '<div class="row"><button class="btn sm" id="f_start">' + (S.settingStart ? 'Click a tile…' : 'Set start tile') + '</button><span style="align-self:center;color:var(--dim)">Start: ' + map.start.join(', ') + '</span></div>' +
    field('f_notes', 'Notes', '<textarea id="f_notes">' + esc(map.notes) + '</textarea>') +
    '<h3>Selecting</h3><p class="hint">Click a building, object or person to select it, then drag to move. <kbd>Shift</kbd>-click adds to the selection; drag on empty ground to box-select objects.</p>' +
    '<h3>Areas</h3>' + areaList() +
    '<h3>Camera</h3><p class="hint">Right-drag (or <kbd>Ctrl</kbd>-drag) turns. Middle-drag or <kbd>Space</kbd>-drag moves. Wheel zooms. <kbd>W A S D</kbd> or arrows move, <kbd>Q</kbd> <kbd>E</kbd> turn.</p>';
}
function areaList() { return map.areas.length ? '<div class="lst">' + map.areas.map((a, i) => '<button data-area="' + i + '" aria-pressed="' + (S.selType === 'area' && S.sel.includes(a)) + '"><span class="swatch" style="background:' + esc(a.color) + '"></span>' + esc(a.name) + (a.maxLevel ? ' · ' + a.minLevel + '-' + a.maxLevel : '') + '</button>').join('') + '</div>' : '<p class="hint">No areas yet. Use the Areas tool to draw one.</p>'; }
function selectPanel() {
  if (!S.sel.length) return mapPanel();
  const it = S.sel[0];
  if (S.selType === 'object' && S.sel.length > 1) return '<h2>' + S.sel.length + ' objects</h2><p class="hint">Drag any of them to move them all. <kbd>R</kbd> turns the group, <kbd>Ctrl+D</kbd> copies, <kbd>Delete</kbd> removes.</p><div class="row"><button class="btn sm" id="f_rotl">Turn left</button><button class="btn sm" id="f_rotr">Turn right</button><button class="btn sm" id="f_dup">Copy</button><button class="btn sm red" id="f_del">Delete</button></div>';
  if (S.selType === 'object') {
    const cat = BY_MODEL[it.model] || {}, arr = Array.isArray(it.scale);
    const sk = it.skill;
    return '<h2>' + esc(it.name || cat.label || it.model) + '</h2><p class="hint">' + esc(cat.label || it.model) + ' · ' + esc(cat.cat || '') + '. Drag to move, <kbd>R</kbd> to turn, <kbd>Alt</kbd> while dragging for no snapping.</p>' +
      field('f_rot', 'Turn', rng('f_rot', deg(it.rot || 0), 0, 359, 1)) +
      (arr ? field('f_sx', 'Size X', num('f_sx', it.scale[0], 0.05)) + field('f_sy', 'Size Y', num('f_sy', it.scale[1], 0.05)) + field('f_sz', 'Size Z', num('f_sz', it.scale[2], 0.05))
        : field('f_scale', 'Size', rng('f_scale', Math.round((it.scale ?? 1) / (cat.scale || 1) * 100), 30, 250, 1))) +
      field('f_yoff', 'Lift (m)', num('f_yoff', it.yOffset ?? 0, 0.05)) +
      field('f_block', 'Blocks', sel('f_block', it.block || 'auto', [['auto', 'Normal (' + (cat.block === 'box' ? 'its footprint' : cat.block === 'tile' ? 'one tile' : 'nothing') + ')'], ['box', 'Its footprint'], ['tile', 'One tile'], ['none', 'Nothing']])) +
      field('f_walk', 'Walk around', sel('f_walk', it.walkAround === undefined ? 'auto' : String(it.walkAround), [['auto', 'Normal (' + (cat.walkAround ? 'yes' : 'no') + ')'], ['true', 'Yes, fine in open space'], ['false', 'No, keep near walls']])) +
      field('f_oname', 'Name', txt('f_oname', it.name || '', cat.label)) + field('f_exam', 'Examine', txt('f_exam', it.examine || '', 'Text when looked at')) +
      '<h3>Skill spot</h3>' + field('f_skon', 'Skill spot', '<input type="checkbox" id="f_skon"' + (sk ? ' checked' : '') + '>') +
      (sk ? field('f_sktype', 'Skill', sel('f_sktype', sk.type, ['woodcutting', 'mining', 'fishing', 'cooking', 'smithing', 'crafting', 'fletching', 'thieving', 'agility', 'other'])) + field('f_skres', 'Gives', txt('f_skres', sk.resource || '')) + field('f_sklv', 'Level needed', num('f_sklv', sk.level ?? 1, 1, 1, 99)) + field('f_skxp', 'XP each', num('f_skxp', sk.xp ?? 10, 1, 0)) + field('f_skre', 'Respawn ticks', num('f_skre', sk.respawnTicks ?? 0, 1, 0)) : '') +
      '<div class="row"><button class="btn sm" id="f_dup">Copy</button><button class="btn sm red" id="f_del">Delete</button></div>' + problemsHTML(MD.checkObject(map, world.grid, it, world));
  }
  if (S.selType === 'building') return buildingProps(it);
  if (S.selType === 'spawn') {
    const isM = it.kind === 'monster';
    return '<h2>' + esc(it.name || it.model) + '</h2><p class="hint">Tile ' + it.x + ', ' + it.z + '. Drag to move, <kbd>R</kbd> to turn.</p>' +
      field('f_sname', 'Name', txt('f_sname', it.name || '')) + field('f_smodel', 'Looks like', sel('f_smodel', it.model, CHARACTERS.map((c) => [c.model, c.label]))) + field('f_skind', 'Kind', sel('f_skind', it.kind, [['monster', 'Monster'], ['npc', 'Person (NPC)']])) +
      (isM ? field('f_slv', 'Level', num('f_slv', it.level ?? 1, 1, 1, 99)) + field('f_scount', 'How many', num('f_scount', it.count ?? 1, 1, 1, 20)) + field('f_swander', 'Wander tiles', num('f_swander', it.wander ?? 2, 1, 0, 20)) + field('f_sresp', 'Respawn ticks', num('f_sresp', it.respawnTicks ?? 30, 1, 0))
        : field('f_srole', 'Job', sel('f_srole', it.role || 'talk', [['bank', 'Banker'], ['shop', 'Shopkeeper'], ['talk', 'Talks'], ['quest', 'Quest giver'], ['other', 'Other']])) + field('f_ssays', 'Says', txt('f_ssays', it.says || ''))) +
      field('f_sface', 'Facing', rng('f_sface', deg(it.facing || 0), 0, 359, 1)) +
      '<div class="row"><button class="btn sm red" id="f_del">Delete</button></div>';
  }
  if (S.selType === 'area') return areaProps(it);
  return '';
}
function problemsHTML(list) { return list.length ? '<h3>Path warnings</h3>' + list.map((p) => '<p class="warn" style="color:#ffb4a0">' + esc(p.text) + '</p>').join('') : ''; }
function wallGrid(B) {
  const cw = B.w / 2, cd = B.d / 2, cells = [];
  const kind = (side, k) => (B.door[0] === side && B.door[1] === k ? 'door' : (B.windows || []).some(([s, kk]) => s === side && kk === k) ? 'win' : 'w');
  const lab = { w: 'wall', win: 'win', door: 'door' };
  for (let r = 0; r < cd + 2; r++) for (let c = 0; c < cw + 2; c++) {
    let side = null, k = 0;
    if (r === 0 && c > 0 && c <= cw) { side = 'N'; k = c - 1; } else if (r === cd + 1 && c > 0 && c <= cw) { side = 'S'; k = c - 1; } else if (c === 0 && r > 0 && r <= cd) { side = 'W'; k = r - 1; } else if (c === cw + 1 && r > 0 && r <= cd) { side = 'E'; k = r - 1; }
    if (side) { const kd = kind(side, k); cells.push('<button class="' + kd + '" data-wall="' + side + k + '" title="' + side + ' side, part ' + (k + 1) + '">' + lab[kd] + '</button>'); }
    else cells.push('<span class="' + ((r === 0 || r === cd + 1) && (c === 0 || c === cw + 1) ? 'cn' : 'in') + '" style="width:34px;height:26px;display:block;border-radius:4px"></span>');
  }
  return '<div id="walls" style="grid-template-columns:repeat(' + (cw + 2) + ',34px)">' + cells.join('') + '</div>';
}
const SIZES = [[4, 4], [4, 6], [6, 4], [6, 6], [6, 8], [8, 6], [8, 8]];
function buildingProps(B) {
  return '<h2>' + esc(B.name) + '</h2><p class="hint">Drag to move (things inside move with it). <kbd>R</kbd> turns it. North is at the top of the plan below.</p>' +
    field('f_bname', 'Name', txt('f_bname', B.name)) +
    field('f_bsz', 'Size (m)', sel('f_bsz', B.w + 'x' + B.d, SIZES.map(([w, d]) => [w + 'x' + d, w + ' x ' + d]))) +
    field('f_bstyle', 'Walls', sel('f_bstyle', B.style, [['stone', 'Stone'], ['plaster', 'Plaster'], ['timber', 'Timber frame']])) +
    field('f_bfloors', 'Storeys', sel('f_bfloors', B.floors || 1, [[1, '1'], [2, '2'], [3, '3']])) +
    ((B.floors || 1) > 1 ? field('f_bupper', 'Upper walls', sel('f_bupper', B.upper || B.style, [['stone', 'Stone'], ['plaster', 'Plaster'], ['timber', 'Timber frame']])) + field('f_bjetty', 'Upper juts out', '<input type="checkbox" id="f_bjetty"' + (B.jetty ? ' checked' : '') + '>') : '') +
    field('f_bquoin', 'Stone corners', '<input type="checkbox" id="f_bquoin"' + (B.quoins ? ' checked' : '') + '>') +
    field('f_bchim', 'Chimney', sel('f_bchim', B.chimney ? B.chimney.join(',') : 'none', [['none', 'None'], ['-1,-1', 'North-west'], ['1,-1', 'North-east'], ['-1,1', 'South-west'], ['1,1', 'South-east']])) +
    field('f_bfloor', 'Floor', sel('f_bfloor', B.floor, [['FloorWoodDark', 'Dark wood'], ['FloorWoodLight', 'Light wood'], ['FloorBrick', 'Brick'], ['FloorUnevenBrick', 'Old stone']])) +
    '<h3>Door and windows</h3><p class="hint">Click a wall part to switch it between wall and window. <kbd>Shift</kbd>-click puts the door there.</p>' + wallGrid(B) +
    '<div class="row"><button class="btn sm" id="f_brot">Turn</button><button class="btn sm red" id="f_del">Delete</button></div>' + problemsHTML(buildingProblems(B));
}
function buildPanel() {
  const p = S.buildPreset;
  return '<h2>Houses</h2><p class="hint">Choose a size and look, then click on the map. The ground under it is levelled for you. Afterwards, click it with Select to set the door, windows and name.</p>' +
    '<div class="seg">' + SIZES.map(([w, d]) => '<button class="btn sm" data-bsize="' + w + 'x' + d + '" aria-pressed="' + (p.w === w && p.d === d) + '">' + w + ' x ' + d + '</button>').join('') + '</div>' +
    field('f_pstyle', 'Walls', sel('f_pstyle', p.style, [['stone', 'Stone'], ['plaster', 'Plaster'], ['timber', 'Timber frame']])) +
    field('f_pfloors', 'Storeys', sel('f_pfloors', p.floors, [[1, '1'], [2, '2'], [3, '3']])) +
    (p.floors > 1 ? field('f_pupper', 'Upper walls', sel('f_pupper', p.upper, [['timber', 'Timber frame'], ['stone', 'Stone'], ['plaster', 'Plaster']])) : '') +
    '<p class="hint">Green shows the walls and the doorway space in front of the door. Red means it overlaps something.</p>';
}
const KINDS = [['town', 'Town'], ['forest', 'Forest'], ['wilderness', 'Wilderness'], ['dungeon-entrance', 'Dungeon entrance'], ['dungeon', 'Dungeon'], ['boss', 'Boss'], ['skilling', 'Skilling spot'], ['water', 'Water'], ['other', 'Other']];
function areaPanel() {
  return '<h2>Areas</h2><p class="hint">Click points on the map to outline an area (towns, forests, dungeon entrances, level ranges). Finish by clicking the first point, double-clicking, or pressing <kbd>Enter</kbd>. <kbd>Esc</kbd> cancels. Points snap to whole metres; hold <kbd>Alt</kbd> for free points.</p>' +
    (S.areaDraft ? '<p><b>' + S.areaDraft.length + ' points so far.</b></p><div class="row"><button class="btn sm gold" id="f_afin">Finish area</button><button class="btn sm" id="f_acan">Cancel</button></div>' : '') +
    '<h3>All areas</h3>' + areaList();
}
function areaProps(a) {
  return '<h2>' + esc(a.name) + '</h2><p class="hint">Drag the white dots on the map to reshape it. Right-click a dot to remove it; <kbd>Shift</kbd>-click a dot to add one after it.</p>' +
    field('f_name', 'Name', txt('f_name', a.name)) + field('f_akind', 'Kind', sel('f_akind', a.kind, KINDS)) +
    field('f_amin', 'Lowest level', num('f_amin', a.minLevel ?? 0, 1, 0, 99)) + field('f_amax', 'Highest level', num('f_amax', a.maxLevel ?? 0, 1, 0, 99)) +
    field('f_acol', 'Colour', '<input type="color" id="f_acol" value="' + esc(a.color || '#e0b050') + '">') +
    field('f_anotes', 'Notes', '<textarea id="f_anotes">' + esc(a.notes || '') + '</textarea>') +
    '<div class="row"><button class="btn sm" id="f_afocus">Show on map</button><button class="btn sm red" id="f_del">Delete</button></div><h3>All areas</h3>' + areaList();
}
function placePanel() {
  const q = S.placeSearch.trim().toLowerCase();
  const list = MODELS.filter((m) => (q ? (m.label + ' ' + m.cat).toLowerCase().includes(q) : m.cat === S.placeCat));
  return '<h2>Objects</h2><p class="hint">Pick something, then click to place it (it stays picked so you can place more). <kbd>R</kbd> or <kbd>Shift</kbd>+wheel turns it. <kbd>Esc</kbd> stops.</p>' +
    '<input id="search" type="search" placeholder="Search: tree, barrel, bed…" value="' + esc(S.placeSearch) + '">' +
    (q ? '' : '<div id="cats">' + CATEGORIES.map((c) => '<button data-cat="' + esc(c) + '" aria-pressed="' + (c === S.placeCat) + '">' + esc(c) + '</button>').join('') + '</div>') +
    '<div class="row" style="align-items:center"><label style="color:var(--dim)"><input type="checkbox" id="f_vary"' + (S.vary ? ' checked' : '') + '> Vary turn and size</label></div>' +
    field('f_snap', 'Snap to', sel('f_snap', S.snap, [[0, 'Free'], [0.25, 'Quarter metre'], [0.5, 'Half metre'], [1, 'Whole tiles']])) +
    '<div id="models">' + list.map((m) => '<button class="mcard" data-model="' + m.model + '" aria-pressed="' + (m.model === S.placeModel) + '" title="' + esc(m.label) + '">' + (thumbs[m.model] ? '<img alt="" src="' + thumbs[m.model] + '">' : '<span class="ph" data-ph="' + m.model + '"></span>') + esc(m.label) + '</button>').join('') + (list.length ? '' : '<p class="hint">Nothing matches.</p>') + '</div>';
}
function bindSide() {
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
  for (const b of document.querySelectorAll('[data-layer]')) b.onclick = () => { S.paintLayer = b.dataset.layer; renderSide(); };
  for (const b of document.querySelectorAll('[data-hmode]')) b.onclick = () => { S.heightMode = b.dataset.hmode; renderSide(); };
  for (const b of document.querySelectorAll('[data-wmode]')) b.onclick = () => { S.waterMode = b.dataset.wmode; renderSide(); };
  for (const b of document.querySelectorAll('[data-walk]')) b.onclick = () => { S.walkMode = +b.dataset.walk; renderSide(); };
  for (const b of document.querySelectorAll('[data-spawnm]')) b.onclick = () => { S.spawnModel = b.dataset.spawnm; renderSide(); };
  for (const b of document.querySelectorAll('[data-bsize]')) b.onclick = () => { const [w, d] = b.dataset.bsize.split('x').map(Number); S.buildPreset.w = w; S.buildPreset.d = d; renderSide(); };
  for (const b of document.querySelectorAll('[data-cat]')) b.onclick = () => { S.placeCat = b.dataset.cat; renderSide(); queueThumbs(); };
  for (const b of document.querySelectorAll('[data-model]')) b.onclick = () => { S.placeModel = S.placeModel === b.dataset.model ? null : b.dataset.model; S.placeRot = 0; if (!S.placeModel) hideGhost(); renderSide(); };
  for (const b of document.querySelectorAll('[data-area]')) b.onclick = () => { const a = map.areas[+b.dataset.area]; if (S.tool !== 'select') setToolKeep('select'); select([a], 'area'); focusSel(); };
  on('f_bsize', 'input', (e) => { S.brush.size = +e.target.value; need(); });
  on('f_bstr', 'input', (e) => { S.brush.strength = +e.target.value; });
  on('search', 'input', (e) => { S.placeSearch = e.target.value; const pos = e.target.selectionStart; renderSide(); const s = $('search'); s.focus(); s.setSelectionRange(pos, pos); queueThumbs(); });
  on('f_vary', 'change', (e) => { S.vary = e.target.checked; });
  on('f_snap', 'change', (e) => { S.snap = +e.target.value; });
  on('f_pstyle', 'change', (e) => { S.buildPreset.style = e.target.value; });
  on('f_pfloors', 'change', (e) => { S.buildPreset.floors = +e.target.value; renderSide(); });
  on('f_pupper', 'change', (e) => { S.buildPreset.upper = e.target.value; });
  on('f_afin', 'click', finishArea);
  on('f_acan', 'click', () => { S.areaDraft = null; overlayDirty = true; need(); renderSide(); });
  // map
  on('f_mname', 'change', (e) => { pushUndo(); map.name = e.target.value || 'Untitled'; $('mapname').value = map.name; });
  on('f_water', 'change', (e) => { pushUndo(); map.waterLevel = clamp(+e.target.value || 0, -50, 50); world.water.position.y = map.waterLevel; afterEdit(); world.refreshAllObjects(); renderSide(); });
  on('f_start', 'click', () => { S.settingStart = !S.settingStart; renderSide(); });
  on('f_notes', 'change', (e) => { pushUndo(); map.notes = e.target.value; });
  on('f_del', 'click', deleteSel); on('f_dup', 'click', duplicateSel);
  on('f_rotl', 'click', () => rotateSel(-1)); on('f_rotr', 'click', () => rotateSel(1));
  const it = S.sel[0];
  // shared helpers for property edits: one undo step per field focus
  let editing = false; const begin = () => { if (!editing) { pushUndo(); editing = true; } };
  for (const el of $('side').querySelectorAll('input,select,textarea')) el.addEventListener('blur', () => { editing = false; });
  if (S.selType === 'object' && it && S.sel.length === 1) {
    const cat = BY_MODEL[it.model] || {}; const upd = (warn) => { world.updateObject(it); afterEdit({ objects: [it] }); if (warn) warnFor([it]); };
    on('f_rot', 'input', (e) => { begin(); it.rot = r3(+e.target.value * Math.PI / 180); upd(); });
    on('f_scale', 'input', (e) => { begin(); it.scale = r3((cat.scale || 1) * +e.target.value / 100); upd(); });
    for (const [id, i] of [['f_sx', 0], ['f_sy', 1], ['f_sz', 2]]) on(id, 'change', (e) => { begin(); it.scale[i] = r3(+e.target.value || 1); upd(true); });
    on('f_yoff', 'change', (e) => { begin(); const v = +e.target.value || 0; if (v) it.yOffset = r3(v); else delete it.yOffset; upd(); });
    on('f_block', 'change', (e) => { begin(); if (e.target.value === 'auto') delete it.block; else it.block = e.target.value; upd(true); renderSide(); });
    on('f_walk', 'change', (e) => { begin(); if (e.target.value === 'auto') delete it.walkAround; else it.walkAround = e.target.value === 'true'; upd(true); renderSide(); });
    on('f_oname', 'change', (e) => { begin(); if (e.target.value) it.name = e.target.value; else delete it.name; renderSide(); });
    on('f_exam', 'change', (e) => { begin(); if (e.target.value) it.examine = e.target.value; else delete it.examine; });
    on('f_skon', 'change', (e) => { begin(); if (e.target.checked) it.skill = { ...(cat.skill || { type: 'woodcutting', resource: '', level: 1, xp: 10, respawnTicks: 10 }) }; else delete it.skill; renderSide(); });
    on('f_sktype', 'change', (e) => { begin(); it.skill.type = e.target.value; });
    on('f_skres', 'change', (e) => { begin(); it.skill.resource = e.target.value; });
    on('f_sklv', 'change', (e) => { begin(); it.skill.level = +e.target.value || 1; });
    on('f_skxp', 'change', (e) => { begin(); it.skill.xp = +e.target.value || 0; });
    on('f_skre', 'change', (e) => { begin(); it.skill.respawnTicks = +e.target.value || 0; });
  }
  if (S.selType === 'building' && it) {
    const B = it, rb = (flatten) => { rebuildBuilding(B, { flatten }); afterEdit(); };
    on('f_bname', 'change', (e) => { pushUndo(); B.name = e.target.value || 'Building'; renderSide(); });
    on('f_bsz', 'change', (e) => {
      pushUndo(); const [w, d] = e.target.value.split('x').map(Number); B.w = w; B.d = d;
      const fix = ([s, k]) => [s, Math.min(k, MD.modulesOn(B, s) - 1)];
      B.door = fix(B.door); B.windows = (B.windows || []).map(fix).filter((wnd, i, arr) => arr.findIndex((x) => x[0] === wnd[0] && x[1] === wnd[1]) === i && !(wnd[0] === B.door[0] && wnd[1] === B.door[1]));
      rb(true); renderSide(); for (const q of buildingProblems(B)) toast(q.text, 'warn', 4000);
    });
    on('f_bstyle', 'change', (e) => { pushUndo(); B.style = e.target.value; rb(); });
    on('f_bfloors', 'change', (e) => { pushUndo(); B.floors = +e.target.value; if (B.floors > 1 && !B.upper) B.upper = 'timber'; rb(); renderSide(); });
    on('f_bupper', 'change', (e) => { pushUndo(); B.upper = e.target.value; rb(); });
    on('f_bjetty', 'change', (e) => { pushUndo(); B.jetty = e.target.checked; rb(); });
    on('f_bquoin', 'change', (e) => { pushUndo(); B.quoins = e.target.checked; rb(); });
    on('f_bchim', 'change', (e) => { pushUndo(); B.chimney = e.target.value === 'none' ? null : e.target.value.split(',').map(Number); rb(); });
    on('f_bfloor', 'change', (e) => { pushUndo(); B.floor = e.target.value; rb(); });
    on('f_brot', 'click', () => rotateSel(1));
    for (const b of document.querySelectorAll('[data-wall]')) b.onclick = (e) => {
      const side = b.dataset.wall[0], k = +b.dataset.wall.slice(1); pushUndo();
      const isWin = (B.windows || []).findIndex(([s, kk]) => s === side && kk === k);
      if (e.shiftKey) { if (isWin >= 0) B.windows.splice(isWin, 1); B.door = [side, k]; }
      else if (B.door[0] === side && B.door[1] === k) { toast('Every building needs a door. Shift-click another wall part to move it.', 'warn'); return; }
      else if (isWin >= 0) B.windows.splice(isWin, 1); else (B.windows = B.windows || []).push([side, k]);
      rb(); renderSide(); for (const q of buildingProblems(B)) { toast(q.text, 'warn', 4000); flash(q.tiles); }
    };
  }
  if (S.selType === 'spawn' && it) {
    const s = it, up = () => { world.addSpawn(s); afterEdit({ glow: false }); };
    on('f_sname', 'change', (e) => { pushUndo(); s.name = e.target.value; renderSide(); });
    on('f_smodel', 'change', (e) => { pushUndo(); s.model = e.target.value; up(); });
    on('f_skind', 'change', (e) => { pushUndo(); s.kind = e.target.value; if (s.kind === 'monster') { s.level = s.level || 1; s.count = s.count || 1; s.wander = s.wander ?? 2; s.respawnTicks = s.respawnTicks ?? 30; delete s.role; } else { s.role = s.role || 'talk'; } up(); renderSide(); });
    on('f_slv', 'change', (e) => { pushUndo(); s.level = +e.target.value || 1; });
    on('f_scount', 'change', (e) => { pushUndo(); s.count = +e.target.value || 1; });
    on('f_swander', 'change', (e) => { pushUndo(); s.wander = +e.target.value || 0; overlayDirty = true; need(); });
    on('f_sresp', 'change', (e) => { pushUndo(); s.respawnTicks = +e.target.value || 0; });
    on('f_srole', 'change', (e) => { pushUndo(); s.role = e.target.value; });
    on('f_ssays', 'change', (e) => { pushUndo(); s.says = e.target.value; });
    on('f_sface', 'input', (e) => { begin(); s.facing = r3(+e.target.value * Math.PI / 180); world.updateSpawn(s); need(); });
  }
  if (S.selType === 'area' && it) {
    const a = it;
    on('f_name', 'change', (e) => { pushUndo(); a.name = e.target.value || 'Area'; renderSide(); syncHandles(); });
    on('f_akind', 'change', (e) => { pushUndo(); a.kind = e.target.value; });
    on('f_amin', 'change', (e) => { pushUndo(); a.minLevel = +e.target.value || 0; renderSide(); });
    on('f_amax', 'change', (e) => { pushUndo(); a.maxLevel = +e.target.value || 0; renderSide(); });
    on('f_acol', 'input', (e) => { begin(); a.color = e.target.value; overlayDirty = true; need(); });
    on('f_anotes', 'change', (e) => { pushUndo(); a.notes = e.target.value; });
    on('f_afocus', 'click', focusSel);
  }
}

// ---------- area labels and reshaping handles
const labelEls = new Map();
let handles = [];
function syncHandles() {
  for (const h of handles) h.remove(); handles = [];
  if (S.selType !== 'area' || S.sel.length !== 1 || testState) return;
  const a = S.sel[0];
  a.points.forEach((pt, i) => {
    const el = document.createElement('div'); el.className = 'handle'; el.title = 'Drag to move. Right-click to remove. Shift-click to add a point after.';
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.button === 2) { if (a.points.length > 3) { pushUndo(); a.points.splice(i, 1); syncHandles(); overlayDirty = true; need(); } return; }
      if (e.shiftKey) { pushUndo(); const q = a.points[(i + 1) % a.points.length]; a.points.splice(i + 1, 0, [Math.round((pt[0] + q[0]) / 2), Math.round((pt[1] + q[1]) / 2)]); syncHandles(); overlayDirty = true; need(); return; }
      pushUndo(); el.setPointerCapture(e.pointerId);
      const mv = (ev) => { const p = groundPoint(ev); if (!p) return; a.points[i] = ev.altKey ? [r3(p.x), r3(p.z)] : [Math.round(p.x), Math.round(p.z)]; overlayDirty = true; need(); };
      const upf = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', upf); changed(); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', upf);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(el); handles.push(el); el._i = i;
  });
  need();
}
function placeLabels() {
  const want = new Set();
  if (S.view.areas && !testState) for (const a of map.areas) {
    if (!a.points || a.points.length < 3) continue;
    const cx = a.points.reduce((s, p) => s + p[0], 0) / a.points.length, cz = a.points.reduce((s, p) => s + p[1], 0) / a.points.length;
    let el = labelEls.get(a); if (!el) { el = document.createElement('div'); el.className = 'label3d'; document.body.appendChild(el); labelEls.set(a, el); }
    const html = esc(a.name) + (a.maxLevel ? '<small>levels ' + a.minLevel + '-' + a.maxLevel + '</small>' : '');
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
    el.style.color = a.color || '#e0b050';
    const [x, y, vis] = toScreen(cx, MD.heightAt(map, cx, cz) + 4, cz), r = view.getBoundingClientRect();
    el.style.display = vis && x > r.left && x < r.right && y > r.top && y < r.bottom ? '' : 'none'; el.style.left = x + 'px'; el.style.top = y + 'px';
    want.add(a);
  }
  for (const [a, el] of labelEls) if (!want.has(a)) { el.remove(); labelEls.delete(a); }
  if (handles.length && S.sel[0]) { const a = S.sel[0]; for (const el of handles) { const pt = a.points[el._i]; if (!pt) continue; const [x, y, vis] = toScreen(pt[0], MD.heightAt(map, pt[0], pt[1]) + 0.1, pt[1]); el.style.display = vis ? '' : 'none'; el.style.left = x + 'px'; el.style.top = y + 'px'; } }
}

// ---------- thumbnails for the object list (a small second renderer)
const thumbs = {};
let thumbQ = [], thumbR = null, thumbScene = null, thumbCam = null;
function queueThumbs() {
  const want = [...document.querySelectorAll('[data-ph]')].map((e) => e.dataset.ph);
  thumbQ = want.filter((m) => !thumbs[m]);
}
function makeThumb(model) {
  if (!thumbR) {
    thumbR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); thumbR.setSize(84, 84); thumbR.setPixelRatio(1);
    thumbR.toneMapping = THREE.ACESFilmicToneMapping; thumbR.toneMappingExposure = 1.1;
    thumbScene = new THREE.Scene(); thumbScene.add(new THREE.HemisphereLight('#fff3e0', '#5a4a3a', 2.0)); const d = new THREE.DirectionalLight('#ffe0c0', 2.2); d.position.set(-3, 5, 4); thumbScene.add(d);
    thumbCam = new THREE.PerspectiveCamera(30, 1, 0.01, 500);
  }
  const src = world.M[model]; if (!src) return;
  const o = src.clone(true); o.traverse((m) => { if (m.isMesh) m.material = world.lambertOf(m.material); });
  const cat = BY_MODEL[model]; const s = Array.isArray(cat.scale) ? cat.scale : [cat.scale, cat.scale, cat.scale]; o.scale.set(...s);
  thumbScene.add(o); o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), r = Math.max(0.2, box.getSize(new THREE.Vector3()).length() / 2);
  thumbCam.position.set(c.x + r * 1.6, c.y + r * 1.25, c.z + r * 2.4); thumbCam.lookAt(c); thumbCam.near = r * 0.05; thumbCam.far = r * 20; thumbCam.updateProjectionMatrix();
  thumbR.render(thumbScene, thumbCam); thumbs[model] = thumbR.domElement.toDataURL(); thumbScene.remove(o);
  const ph = document.querySelector('[data-ph="' + model + '"]'); if (ph) { const img = document.createElement('img'); img.alt = ''; img.src = thumbs[model]; ph.replaceWith(img); }
}

// ---------- check map
$('check').addEventListener('click', () => {
  world.recomputeBlocked();
  const probs = [...map.buildings.flatMap(doorwayProblems), ...MD.checkMap(map, world.grid, world)]; S.problems = probs;
  const d = $('dlg');
  d.innerHTML = '<h2>Check map</h2>' + (probs.length ? '<p>' + probs.length + ' thing' + (probs.length > 1 ? 's' : '') + ' to look at. These follow your rules: never block a doorway or a main path, keep every door opening clear (nothing poking into it, inside or out), and every door, person and skill spot should be reachable from the start tile.</p><div>' + probs.map((p, i) => '<div class="prob"><span>' + esc(p.text) + '</span><button class="btn sm" data-prob="' + i + '">Show</button></div>').join('') + '</div>' : '<p>No problems found. Every door, person and skill spot can be reached from the start, and nothing blocks a doorway or a road.</p>') + '<div class="row" style="justify-content:flex-end"><button class="btn" id="dlgclose">Close</button></div>';
  d.showModal(); $('dlgclose').onclick = () => d.close();
  for (const b of d.querySelectorAll('[data-prob]')) b.onclick = () => {
    const p = probs[+b.dataset.prob]; d.close();
    const [tx, tz] = p.tiles[0] || map.start; goTo(tx + 0.5, tz + 0.5, Math.min(cam.dist, 22)); flash(p.tiles, 6000);
    if (p.ref) { setToolKeep('select'); select([p.ref], p.kind === 'building' ? 'building' : p.kind === 'spawn' ? 'spawn' : 'object'); }
  };
});

// ---------- walk test
let testState = null;
function startTest(at) {
  if (testState) return;
  world.recomputeBlocked();
  let tile = at || map.start;
  if (world.grid.isBlocked(tile[0], tile[1])) { const r = MD.findPath(world.grid, tile, (x, z) => !world.grid.isBlocked(x, z)); tile = map.start; }
  if (world.grid.isBlocked(tile[0], tile[1])) { toast('The start tile is blocked. Set the start tile on open ground (Select tool, nothing selected).', 'warn', 5000); return; }
  clearSel(false); hideGhost(); ring.visible = false;
  const a = world.makeActor('hero', { animate: true }); if (!a) return;
  scene.add(a.root);
  testState = { a, tile: [...tile], path: [], pos: new THREE.Vector3(tile[0] + 0.5, MD.walkY(map, world.grid, tile[0] + 0.5, tile[1] + 0.5), tile[1] + 0.5), face: 0, saved: { dist: cam.dist, pitch: cam.pitch, top: S.view.top }, inB: null };
  cam.dist = 16; cam.pitch = 0.98; S.view.top = false;
  $('banner').innerHTML = 'Walk test: click to walk. Right-drag turns the camera. <button class="btn sm" id="stoptest">Stop (Esc)</button>'; $('banner').classList.add('show');
  $('stoptest').onclick = stopTest; $('walktest').textContent = 'Stop test';
  for (const el of labelEls.values()) el.style.display = 'none';
  syncHandles();
}
function stopTest() {
  if (!testState) return;
  scene.remove(testState.a.root);
  Object.assign(cam, { dist: testState.saved.dist, pitch: testState.saved.pitch }); S.view.top = testState.saved.top;
  testState = null; applyRoofView(); $('banner').classList.remove('show'); $('walktest').textContent = 'Walk test'; need();
}
$('walktest').addEventListener('click', () => (testState ? stopTest() : startTest()));
function testClick(e) {
  setRay(e); const hit = world.pick(ray, { roofsAsGround: true });
  let p = hit && (hit.ground || hit.point); if (!p) return;
  const tx = Math.floor(p.x), tz = Math.floor(p.z), g = world.grid, cur = testState.path.length ? testState.path[0] : testState.tile;
  const goal = g.isBlocked(tx, tz) ? (x, z) => Math.max(Math.abs(x - tx), Math.abs(z - tz)) === 1 : (x, z) => x === tx && z === tz;
  const path = MD.findPath(g, cur, goal);
  if (path === null) { toast("You can't reach that spot.", 'warn'); return; }
  testState.path = testState.path.length ? [testState.path[0], ...path] : path;
}
function updateTest(dt) {
  const T = testState; if (!T) return;
  let moving = false;
  if (T.path.length) {
    const [nx, nz] = T.path[0], tx = nx + 0.5, tz = nz + 0.5, dx = tx - T.pos.x, dz = tz - T.pos.z, d = Math.hypot(dx, dz), step = 2.7 * dt;
    T.face = Math.atan2(dx, dz); moving = true;
    if (d <= step) { T.pos.x = tx; T.pos.z = tz; T.tile = [nx, nz]; T.path.shift(); } else { T.pos.x += dx / d * step; T.pos.z += dz / d * step; }
    T.pos.y = MD.walkY(map, world.grid, T.pos.x, T.pos.z);
  }
  T.a.root.position.copy(T.pos);
  let dr = T.face - T.a.root.rotation.y; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; T.a.root.rotation.y += dr * 0.22;
  T.a.play(moving ? 'Walk' : 'Idle', 1.25); T.a.mixer.update(dt);
  const inB = MD.buildingAt(map, Math.floor(T.pos.x), Math.floor(T.pos.z));
  if (inB !== T.inB) { T.inB = inB; applyRoofView(); }
  cam.target.lerp(new THREE.Vector3(T.pos.x, T.pos.y + 0.9, T.pos.z), 0.12);
  need();
}

// ---------- files
async function saveFile() {
  const json = JSON.stringify(MD.encodeMap(map), null, 1);
  const name = ((map.name || 'map').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'map') + '.map.json';
  const dl = await cap('downloads');
  if (dl) {
    try { await dl.save({ filename: name, data: json }); toast('Map file saved: ' + name, 'ok', 3500); }
    catch (e) { const c = e && e.code; toast(c === 'declined' ? 'Download cancelled.' : c === 'rate_limited' ? 'A save is already waiting for you to confirm.' : 'This view can\'t save files. Open the page in a web browser on a computer to save the file.', 'warn', 5000); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Map file downloaded: ' + name, 'ok', 3500);
}
$('savebtn').addEventListener('click', saveFile);
$('openbtn').addEventListener('click', () => $('openfile').click());
$('openfile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const m = MD.decodeMap(await f.text()); pushUndo(); loadMap(m); toast('Opened ' + f.name, 'ok'); }
  catch (err) { toast('Could not open that file: ' + err.message, 'warn', 6000); }
});
$('newmap').addEventListener('click', () => {
  const d = $('dlg');
  d.innerHTML = '<h2>New map</h2><p>Start a blank grassy map, or go back to the Hollowmere town. Your current map stays in Undo, but save it to a file first if you want to keep it.</p>' +
    '<div class="field"><label for="nm_size">Size</label><select id="nm_size"><option value="48">48 x 48 m (a village)</option><option value="72" selected>72 x 72 m (the town demo size)</option><option value="96">96 x 96 m</option><option value="128">128 x 128 m (a region)</option><option value="192">192 x 192 m</option><option value="256">256 x 256 m (big; slower)</option></select></div>' +
    '<div class="field"><label for="nm_name">Name</label><input type="text" id="nm_name" value="New map"></div>' +
    '<div class="row" style="justify-content:flex-end"><button class="btn" id="nm_town">Load Hollowmere town</button><button class="btn gold" id="nm_go">Make blank map</button><button class="btn" id="nm_x">Cancel</button></div>';
  d.showModal();
  $('nm_x').onclick = () => d.close();
  $('nm_go').onclick = () => { const s = +$('nm_size').value; const m = MD.newMap({ width: s, depth: s, name: $('nm_name').value || 'New map' }); for (let i = 0; i < m.tiles.length; i++) { const x = i % s, z = Math.floor(i / s); if (x === 0 || z === 0 || x === s - 1 || z === s - 1) m.tiles[i] = 1; } d.close(); pushUndo(); loadMap(m); toast('Blank map made. The outer ring of tiles is blocked so nobody walks off the edge.', 'ok', 4500); };
  $('nm_town').onclick = async () => { d.close(); try { const m = MD.decodeMap(await (await fetch('./maps/hollowmere-town.map.json')).json()); pushUndo(); loadMap(m); toast('Hollowmere town loaded', 'ok'); } catch (err) { toast('Could not load the town: ' + err.message, 'warn'); } };
});
$('mapname').addEventListener('change', (e) => { pushUndo(); map.name = e.target.value || 'Untitled'; renderSide(); });
$('undo').addEventListener('click', undo); $('redo').addEventListener('click', redo);
$('helpbtn').addEventListener('click', () => {
  const d = $('dlg');
  d.innerHTML = '<h2>How to use the map editor</h2><div class="keys">' +
    [['1 to 9', 'Tools: Select, Ground, Height, Water, Houses, Objects, People, Areas, Walkable'], ['Right-drag', 'Turn the camera (or Ctrl-drag)'], ['Middle-drag', 'Move the camera (or Space-drag, or W A S D / arrows)'], ['Wheel', 'Zoom'], ['Q / E', 'Turn the camera'],
      ['Click, drag', 'Select and move (Select tool). Shift-click adds; drag on empty ground box-selects objects'], ['R', 'Turn what is selected (Shift+R the other way)'], ['Alt', 'While dragging or placing: no snapping'], ['Ctrl+D', 'Copy the selected objects'], ['Delete', 'Delete what is selected'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['[ and ]', 'Brush size'], ['F', 'Look at the selection'], ['G', 'Show the tile grid'], ['T', 'Walk test (Esc stops)'], ['Ctrl+S', 'Save the map file']].map(([k, v]) => '<kbd>' + k + '</kbd><span>' + v + '</span>').join('') +
    '</div><p>Your map saves as you work, with this page in your Claude account (and in this browser), so it is still here next time. <b>Save file</b> downloads it as a .map.json file the game can load, and <b>Open</b> loads one back. <b>Check map</b> lists anything that blocks a doorway or a road, and anything you can\'t walk to from the start tile.</p><div class="row" style="justify-content:flex-end"><button class="btn" id="dlgclose">Close</button></div>';
  d.showModal(); $('dlgclose').onclick = () => d.close();
});

// Fixes to the starter town made after people had already saved a copy of it.
const TOWN_FIXES = [['shelf_B_large_decorated', 45.5, 43.25, 45, 43.25], ['weaponrack', 53.5, 40.4, 55.2, 40.4]];
function fixStarterTown(m) {
  if (!/Converted from the warm evening town demo/.test(m.notes || '')) return 0;
  let n = 0;
  for (const [model, x, z, nx, nz] of TOWN_FIXES) { const o = m.objects.find((q) => q.model === model && Math.abs(q.x - x) < 0.01 && Math.abs(q.z - z) < 0.01); if (o) { o.x = nx; o.z = nz; n++; } }
  return n;
}
function loadMap(m) {
  const fixed = fixStarterTown(m);
  map = m; clearSel(false); S.areaDraft = null;
  world.setMap(map); buildOverlay(); applyRoofView();
  $('mapname').value = map.name;
  goTo(map.start[0] + 0.5, map.start[1] + 0.5); cam.dist = Math.min(40, Math.max(map.width, map.depth) * 0.55);
  renderSide(); updateWarnCount(); changed();
  if (fixed) { store.edited = true; toast('Moved ' + (fixed > 1 ? 'the townhouse shelves and the watchtower weapon rack' : 'one item') + ' out of the doorways.', 'ok', 4500); }
}

// ---------- main loop
let last = performance.now(), frames = 0, fpsT = 0, lastFrameMs = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // keyboard camera
  if (!testState || true) {
    const sp = cam.dist * 0.9 * dt, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw); let mx = 0, mz = 0;
    if (held.has('w') || held.has('arrowup')) mz -= 1; if (held.has('s') || held.has('arrowdown')) mz += 1; if (held.has('a') || held.has('arrowleft')) mx -= 1; if (held.has('d') || held.has('arrowright')) mx += 1;
    if ((mx || mz) && !testState) { cam.target.x = clamp(cam.target.x + (mx * c + mz * s) * sp, -10, map.width + 10); cam.target.z = clamp(cam.target.z + (-mx * s + mz * c) * sp, -10, map.depth + 10); cam.target.y = MD.heightAt(map, cam.target.x, cam.target.z); need(); }
    if (held.has('q')) { cam.yaw += dt * 1.5; need(); } if (held.has('e')) { cam.yaw -= dt * 1.5; need(); }
  }
  if (painting && painting.tool !== 'walk' && painting.p) {
    if (painting.tool === 'paint') paintAt(painting.p, dt);
    else heightAtBrush(painting.p, dt, painting.tool === 'water' ? S.waterMode : S.heightMode);
    placeRing(painting.p.x, painting.p.z, S.brush.size, false); need();
  }
  updateTest(dt);
  if (S.flash && now > S.flash.until) { S.flash = null; overlayDirty = true; need(); }
  if (thumbQ.length) { const t0 = performance.now(); while (thumbQ.length && performance.now() - t0 < 12) makeThumb(thumbQ.shift()); }
  if (dirty) {
    dirty = false;
    if (overlayDirty) drawOverlay();
    placeCamera();
    const t0 = performance.now(); renderer.render(scene, camera); lastFrameMs = performance.now() - t0;
    placeLabels(); frames++;
  }
  fpsT += dt; if (fpsT > 0.5) { $('fps').textContent = frames ? 'FPS ' + Math.round(frames / fpsT) : 'FPS idle (draws only when something changes)'; frames = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}

// ---------- start
async function start() {
  try { await world.load(); } catch (e) { $('loadtext').textContent = e.message + '. Try reloading the page.'; return; }
  let m = null;
  try { const saved = localStorage.getItem(AUTOSAVE); if (saved) m = MD.decodeMap(saved); } catch (e) { m = null; }
  if (!m) { try { m = MD.decodeMap(await (await fetch('./maps/hollowmere-town.map.json')).json()); } catch (e) { m = MD.newMap({ name: 'New map' }); } }
  lights.sun.castShadow = S.view.shadows; $('vShadows').setAttribute('aria-pressed', String(S.view.shadows));
  loadMap(m); undoStack.length = 0; changed(); resize();
  setTool('select');
  $('loading').remove();
  connectAccount();
  if (GPU.soft) toast('Your browser is drawing without the graphics card, so shadows are off. Turning on hardware acceleration makes the editor much smoother.', 'warn', 8000);
  requestAnimationFrame(frame);
}
window.__editor = { get map() { return map; }, world, S, setTool, select, startTest, stopTest, undo, redo, cam, need, MD, toolDown, toolMove, toolUp, finishArea, get testState() { return testState; }, renderer, camera, get lastFrameMs() { return lastFrameMs; } };
start();
