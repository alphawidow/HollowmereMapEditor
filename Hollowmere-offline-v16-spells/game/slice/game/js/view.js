// Everything drawn: renderer, the world around you (stream.js loads and draws it), people, the camera, picking,
// the tile marker, health bars and hit splats, and the minimap. No game rules in here.
import * as THREE from 'three';
import { eveningLights } from '../../../editor/world.js';
import { SliceModels } from '../../models/js/slice-models.js';
import { GameWorld } from './stream.js';
export { findPath, findLongPath } from './stream.js';

export { THREE };
const EDITOR = '../../editor/';
export const V = { scene: null, camera: null, renderer: null, world: null, map: null, lights: null, actors: new Set(), quality: 'medium', fps: 0 };

// ---------- quality: medium by default, steps down by itself when the frame rate stays low
const QUAL = {
  high: { ratio: 1.25, shadows: true, shadowSize: 1024, far: 70 },
  medium: { ratio: 1, shadows: true, shadowSize: 1024, far: 58 },
  low: { ratio: 0.8, shadows: false, shadowSize: 512, far: 46 },
  lowest: { ratio: 0.6, shadows: false, shadowSize: 512, far: 38 },
};
export function setQuality(q) {
  V.quality = q; const Q = QUAL[q]; const r = V.renderer;
  r.setPixelRatio(Math.min(devicePixelRatio || 1, Q.ratio)); r.setSize(innerWidth, innerHeight, false);
  if (r.shadowMap.enabled !== Q.shadows) { r.shadowMap.enabled = Q.shadows; V.scene.traverse((o) => { if (o.material) { for (const m of [].concat(o.material)) m.needsUpdate = true; } }); }
  V.lights.sun.castShadow = Q.shadows;
  setReach();
}
// How far you see. Up close it's the graphics level's own distance; zoomed out, fog and land move back with the camera.
const drawR = (far, dist) => { const f = far + Math.max(0, dist - 18); return Math.max(far, Math.sqrt(Math.max(0, f * f - 0.8 * dist * dist))); };
let reachKey = '';
function setReach() {
  const far = QUAL[V.quality].far, d = CAM.dist, x = Math.max(0, d - 18), key = V.quality + d.toFixed(2) + CAM.zoom.toFixed(2); if (key === reachKey) return; reachKey = key;
  V.world.far = drawR(far, d); V.world.loadFar = drawR(far, Math.max(d, CAM.zoom)); // land for where you're zooming to is made ready first
  V.world.lodAt = Math.max(0, 32 - Math.max(0, d - 24) * 2.5); // zoomed out, trees switch to their light version sooner
  V.camera.far = far + x + 30; V.camera.updateProjectionMatrix(); V.scene.fog.near = far * 0.4 + x; V.scene.fog.far = far + x; V.world.uFog.value.set(far * 0.4 + x, far * 0.95 + x);
}

const PLAYER_BODY = 'body_man_shirt';
export async function initView(el, onProgress) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, // the outline uses it
     powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.3, 120);
  Object.assign(V, { scene, camera, renderer });
  V.lights = eveningLights(scene, renderer);
  V.SM = new SliceModels({ base: '../models/' }); await V.SM.load(['items', PLAYER_BODY]);
  V.world = new GameWorld({ scene, renderer, assetBase: EDITOR, onProgress });
  await V.world.load(V.SM);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); });
  const gl = renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  V.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
  setQuality(/SwiftShader|llvmpipe|Basic Render|software/i.test(V.gpu) ? 'lowest' : 'medium');
  return V;
}

export async function openWorld(url) {
  V.map = await V.world.open(url); buildMarker();
  const im = new Image(); im.src = url.replace(/[^/]*$/, '') + ((V.world.index.overview && V.world.index.overview.image) || 'overview.png'); V.overview = im;
  return V.map;
}
export const grid = () => V.world.grid;
export const yAt = (x, z) => V.world.walkY(x, z);
export const buildingAt = (map, x, z) => V.world.buildingAt(x, z);

// ---------- people and monsters: skinned models from slice/models, made when they come near and kept for reuse
const POOL = new Map();
const loading = new Set();
export function bodyReady(id) { // false while its file is still on the way
  if (V.SM.src.has(id)) return true; if (!V.SM.manifest.models[id]) return null;
  if (!loading.has(id)) { loading.add(id); V.SM.load([id]).catch((e) => console.warn('model not loaded: ' + id, e)).finally(() => loading.delete(id)); } return false;
}
export function makePerson(id, look) {
  if (!V.SM.src.has(id)) id = PLAYER_BODY;
  const spare = !look && POOL.get(id); if (spare && spare.length) { const a = spare.pop(); a.mixer.stopAllAction(); a.mixer.timeScale = 1; a.cur = null; a.lock = 0; a.root.rotation.y = 0; a.play('Idle'); V.scene.add(a.root); V.actors.add(a); return a; }
  const p = V.SM.get(id); if (look) V.SM.recolor(p, look);
  const holder = new THREE.Group(); holder.add(p.object);
  // click box: the manifest's body size, a little wider so people are easy to click (the pack's own hit mesh is replaced)
  const info = V.SM.manifest.models[id] || {}, person = /^(body_|npc_)/.test(id);
  if (p.hit && p.hit.parent) p.hit.parent.remove(p.hit);
  let h = info.hit && info.hit.height, r = info.hit && info.hit.radius;
  if (!(h > 0.3)) { p.mixer.update(0.01); p.object.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(p.object, true); h = box.max.y - box.min.y; if (!(h > 0.3) || (person && (h < 1.2 || h > 2.6))) h = person ? 1.75 : 1; r = person ? 0.4 : Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2; }
  r = Math.max(0.45, Math.min(1.4, (r || 0.35) + 0.12));
  const a = { root: holder, mixer: p.mixer, acts: p.acts, cur: null, lock: 0, model: id, own: !!look, height: h, sm: p, gait: info.gaitSpeed || V.SM.manifest.gaitSpeed || {} };
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h + 0.15, 10), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = (h + 0.15) / 2; holder.add(hit); a.hit = hit;
  a.play = (name, once = false, speed = 1, moveSpeed = 0) => play(a, name, once, speed, moveSpeed);
  if (p.cur) p.cur.stop(); a.play('Idle');
  V.onPerson && V.onPerson(a);
  V.scene.add(holder); V.actors.add(a);
  return a;
}
// Stands in for a person who is too far away to draw: takes the same calls and does nothing.
export const FAR = { root: { position: { set() {}, x: 0, y: 0, z: 0 }, rotation: { y: 0 }, visible: false }, mixer: null, lock: 0, height: 1.7, hit: null, far: true, play() {} };
const ALIAS = { Chop: ['SwordSlash', 'Punch', 'Attack'], Mine: ['SwordSlash', 'Punch', 'Attack'], Attack: ['SwordSlash', 'Attack', 'Punch'], Punch: ['Punch', 'Attack', 'SwordSlash'], Run: ['Run', 'Running', 'Walk'], Walk: ['Walk', 'Running'], Fish: ['Standing', 'Idle'], Idle: ['Idle', 'Standing'], Death: ['Death'] };
function play(a, name, once, speed, moveSpeed) {
  const clip = [name, ...(ALIAS[name] || [])].find((n) => a.acts[n]), next = clip && a.acts[clip]; if (!next) return;
  // steps match the move: a clip's natural speed (gaitSpeed, m/s) scaled to how fast the actor really moves
  if (moveSpeed && a.gait && a.gait[clip]) speed = Math.max(0.5, Math.min(2.6, moveSpeed / a.gait[clip]));
  if (!once && a.cur === next) { next.timeScale = speed; return; }
  next.reset(); next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); next.clampWhenFinished = once; next.timeScale = speed; next.enabled = true; next.setEffectiveWeight(1);
  if (a.cur && a.cur !== next) next.crossFadeFrom(a.cur, 0.15, false);
  next.play(); a.cur = next;
  a.lock = once ? next.getClip().duration / speed : 0;
}
const gone = [];
export const removed = (f) => gone.push(f); // told when someone is taken away
export function removePerson(a) {
  if (!a || a.far) return; for (const f of gone) f(a); V.scene.remove(a.root); V.actors.delete(a);
  if (!a.own) { if (a.heldId) setHeld(a, null); const l = POOL.get(a.model) || []; POOL.set(a.model, l); if (l.length < 12) { l.push(a); return; } }
  a.mixer.stopAllAction(); a.root.traverse((o) => { if (o.isSkinnedMesh) { o.skeleton.dispose(); if (a.own) o.geometry.dispose(); } });
}

// Put an item in an actor's hand, or null for empty hands.
export function setHeld(a, itemId) { const want = itemId || null; if (a.far || a.heldId === want) return; a.heldId = want; V.SM.equip(a.sm, want, want ? undefined : 'socket_hand_r'); }

// ---------- loot piles on the ground
const lootGeo = new THREE.BoxGeometry(0.32, 0.22, 0.26), lootMat = new THREE.MeshLambertMaterial({ color: '#a8824e' }), tieMat = new THREE.MeshLambertMaterial({ color: '#e0c070' });
export function makeLoot(tx, tz, id) { if (id) id = id.replace(/^slip:/, '');
  const g = new THREE.Group(); const gi = id ? (id === 'coins' && V.SM.src.has('coins_pile') ? V.SM.get('coins_pile').object : V.SM.groundItem(id)) : null;
  if (gi) g.add(gi); else { const b = new THREE.Mesh(lootGeo, lootMat); b.position.y = 0.11; b.castShadow = true; g.add(b); const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), tieMat); t.position.y = 0.26; g.add(t); }
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 0.25; g.add(hit);
  g.position.set(tx + 0.5 + (Math.random() - 0.5) * 0.3, yAt(tx + 0.5, tz + 0.5), tz + 0.5 + (Math.random() - 0.5) * 0.3); g.rotation.y = Math.random() * 6;
  V.scene.add(g); g.userData.hit = hit; return g;
}

// an invisible box the size of a map object, for clicking on it
export function dropHitBox(hit) { if (!hit) return; V.scene.remove(hit.parent); hit.geometry.dispose(); pickables.delete(hit); }
export function hitBoxFor(o) {
  const box = new THREE.Box3().setFromObject(V.world.M[o.model]), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), k = Array.isArray(o.scale) ? o.scale[0] : o.scale ?? 1;
  const g = new THREE.Group(), hit = new THREE.Mesh(new THREE.BoxGeometry(sz.x * k, sz.y * k, sz.z * k), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.copy(c.multiplyScalar(k)); g.add(hit); g.position.set(o.x, yAt(o.x, o.z) + (o.yOffset || 0), o.z); g.rotation.y = o.rot || 0; V.scene.add(g); g.updateMatrixWorld(true); return hit;
}

// ---------- the whole-tile marker (where you clicked) and a faint hover tile
let marker, hoverTile;
function tileQuad(color, opacity, edge) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); geo.setIndex([0, 2, 1, 0, 3, 2]);
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity: Math.min(1, opacity * 2.4) }));
  const g = new THREE.Group(); g.add(fill, line); g.visible = false; g.renderOrder = 2; V.scene.add(g);
  g.place = (tx, tz) => {
    const P = [[tx, tz], [tx + 1, tz], [tx + 1, tz + 1], [tx, tz + 1]], inset = 0.04, cx = tx + 0.5, cz = tz + 0.5;
    const ys = P.map(([x, z]) => yAt(x + (cx - x) * inset * 2, z + (cz - z) * inset * 2) + 0.04);
    const pos = fill.geometry.attributes.position, lp = line.geometry.attributes.position;
    P.forEach(([x, z], i) => { const X = x + (cx - x) * inset * 2, Z = z + (cz - z) * inset * 2; pos.setXYZ(i, X, ys[i], Z); lp.setXYZ(i, X, ys[i] + 0.005, Z); });
    lp.setXYZ(4, lp.getX(0), lp.getY(0), lp.getZ(0)); pos.needsUpdate = lp.needsUpdate = true; fill.geometry.computeBoundingSphere(); line.geometry.computeBoundingSphere();
    g.visible = true; g.userData.t = performance.now();
  };
  return g;
}
function buildMarker() {
  if (marker) { V.scene.remove(marker); V.scene.remove(hoverTile); }
  marker = tileQuad('#ffd24a', 0.32, '#ffe9a0'); hoverTile = tileQuad('#ffffff', 0.08, '#ffffff');
}
export function markTile(tx, tz, kind = 'walk') {
  marker.children[0].material.color.set(kind === 'act' ? '#ff7a4a' : '#ffd24a');
  marker.place(tx, tz);
}
export function jumpCamera(x, z) { CAM.target.set(x, yAt(x, z), z); }
export function hideMarker() { if (marker) marker.visible = false; }
export function hoverAt(tx, tz) { if (tx == null) { hoverTile.visible = false; return; } if (hoverTile.userData.k !== tx * 4096 + tz) { hoverTile.place(tx, tz); hoverTile.userData.k = tx * 4096 + tz; } hoverTile.visible = true; }

// ---------- camera: orbit around the player like a classic top-down RPG
export const CAM = { yaw: -0.6, pitch: 0.82, dist: 15, zoom: 15, target: new THREE.Vector3(), keys: {} };
const ZOOM_IN = 6, ZOOM_OUT = 40;
export function setZoom(z) { CAM.dist = CAM.zoom = Math.min(ZOOM_OUT, Math.max(ZOOM_IN, +z || 15)); if (V.world) setReach(); }
let waited = 0;
export function cameraInput(el) {
  let drag = null;
  el.addEventListener('pointerdown', (e) => { if (e.button === 1) { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); e.preventDefault(); } });
  el.addEventListener('pointermove', (e) => { if (!drag) return; CAM.yaw -= (e.clientX - drag.x) * 0.006; CAM.pitch = Math.min(1.35, Math.max(0.35, CAM.pitch + (e.clientY - drag.y) * 0.005)); drag = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => { if (e.button === 1) drag = null; });
  el.addEventListener('wheel', (e) => { CAM.zoom = Math.min(ZOOM_OUT, Math.max(ZOOM_IN, CAM.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); }, { passive: false });
  addEventListener('keydown', (e) => { if (e.target.closest && e.target.closest('input,textarea')) return; if (/^Arrow/.test(e.key)) { CAM.keys[e.key] = true; e.preventDefault(); } });
  addEventListener('keyup', (e) => { delete CAM.keys[e.key]; });
  addEventListener('blur', () => { CAM.keys = {}; });
}
function updateCamera(dt, follow) {
  const k = CAM.keys;
  if (k.ArrowLeft) CAM.yaw += dt * 1.8; if (k.ArrowRight) CAM.yaw -= dt * 1.8;
  if (k.ArrowUp) CAM.pitch = Math.min(1.35, CAM.pitch + dt * 1.1); if (k.ArrowDown) CAM.pitch = Math.max(0.35, CAM.pitch - dt * 1.1);
  CAM.target.lerp(follow, Math.min(1, dt * 10));
  if (CAM.dist !== CAM.zoom) { // glide to the chosen distance; far out, wait a moment for land that isn't built yet
    if (CAM.zoom > CAM.dist && CAM.dist > 20 && !V.world.landIn && waited < 1.5) waited += dt;
    else { CAM.dist += (CAM.zoom - CAM.dist) * Math.min(1, dt * 9); if (Math.abs(CAM.zoom - CAM.dist) < 0.05) { CAM.dist = CAM.zoom; waited = 0; } }
  }
  setReach();
  const c = V.camera, d = CAM.dist;
  c.position.set(CAM.target.x + Math.sin(CAM.yaw) * Math.cos(CAM.pitch) * d, CAM.target.y + 1 + Math.sin(CAM.pitch) * d, CAM.target.z + Math.cos(CAM.yaw) * Math.cos(CAM.pitch) * d);
  const low = V.world.heightAt(c.position.x, c.position.z) + 0.6; if (c.position.y < low) c.position.y = low; // never under a hillside
  c.lookAt(CAM.target.x, CAM.target.y + 1, CAM.target.z);
}
export function faceNorth() { CAM.yaw = 0; }

// ---------- picking. Returns { kind, ref, tile:[tx,tz] } or null. The game registers what each hit means.
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
export const pickables = new Map(); // three.js object -> { kind, ref }
export function pickAt(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, V.camera);
  const objs = [...pickables.keys()].filter((o) => isShown(o) && !(pickables.get(o) && pickables.get(o).ref && pickables.get(o).ref.dead)); // dead monsters don't cover their drops
  const hits = ray.intersectObjects(objs, false);
  const w = V.world.pick(ray);
  // NPC players stand in front of most rocks, trees and stations: clicks go past them to what's behind, and a right click lists them too
  let best = null, people = []; const isPlayer = (q) => { const k = pickables.get(q.object); return k && k.kind === 'npc' && k.ref.sim; }, hit = hits.find((q) => !isPlayer(q));
  if (hit) best = { ...pickables.get(hit.object), dist: hit.distance, point: hit.point };
  if (w) {
    const pt = w.point || w.ground; const d = pt ? pt.distanceTo(ray.ray.origin) : Infinity;
    if (!best || d < best.dist - 0.2) {
      if (w.object) best = { kind: 'object', ref: w.object, point: pt, dist: d };
      else if (w.ground || w.building) best = { kind: 'ground', point: pt, dist: d };
    }
  }
  for (const q of hits) if (isPlayer(q)) { const n = pickables.get(q.object).ref; if (!people.includes(n) && (!best || q.distance < best.dist + 0.2)) people.push(n); }
  if (!best) return people.length ? { kind: 'people', people } : null;
  best.people = people; if (best.point) best.tile = [Math.floor(best.point.x), Math.floor(best.point.z)];
  return best;
}
function isShown(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

// ---------- overlays: health bars, hit splats, overhead text (HTML positioned each frame)
const overlay = document.createElement('div'); overlay.id = 'ov'; document.body.appendChild(overlay);
const tmpV = new THREE.Vector3();
export function overlayAt(obj, h) { tmpV.set(obj.position.x, obj.position.y + h, obj.position.z).project(V.camera); return tmpV.z > 1 ? null : [(tmpV.x + 1) / 2 * innerWidth, (1 - tmpV.y) / 2 * innerHeight]; }
export function hpBar(ent) {
  if (!ent.bar) { ent.bar = document.createElement('div'); ent.bar.className = 'hpbar'; ent.bar.innerHTML = '<i></i>'; overlay.appendChild(ent.bar); }
  ent.bar.firstChild.style.width = Math.max(0, ent.hp / ent.hpMax * 100) + '%'; ent.barUntil = performance.now() + 6000;
}
export function splat(ent, dmg, kind) {
  const s = document.createElement('div'); s.className = 'splat' + (kind ? ' ' + kind : dmg ? '' : ' miss'); s.textContent = dmg; overlay.appendChild(s);
  s._ent = ent; s._t = performance.now(); s._dx = (Math.random() - 0.5) * 18; splats.push(s);
}
export function say(ent, text, ms = 3500) {
  if (!ent.talk) { ent.talk = document.createElement('div'); ent.talk.className = 'overhead'; overlay.appendChild(ent.talk); }
  ent.talk.textContent = text; ent.talkUntil = performance.now() + ms;
}
const splats = [];
export function dropOverlays(ent) { for (const k of ['bar', 'talk']) if (ent[k]) { ent[k].remove(); ent[k] = null; } }
function updateOverlays(ents) {
  const now = performance.now();
  for (const e of ents) {
    if (!e.actor) continue; const r = e.actor.root;
    if (e.bar) { const p = now < e.barUntil && r.visible ? overlayAt(r, e.actor.height + 0.35) : null; e.bar.style.display = p ? '' : 'none'; if (p) e.bar.style.transform = 'translate(' + (p[0] - 20) + 'px,' + p[1] + 'px)'; }
    if (e.talk) { const p = now < e.talkUntil && r.visible ? overlayAt(r, e.actor.height + 0.6) : null; e.talk.style.display = p ? '' : 'none'; if (p) e.talk.style.transform = 'translate(-50%,0) translate(' + p[0] + 'px,' + p[1] + 'px)'; }
  }
  for (let i = splats.length - 1; i >= 0; i--) {
    const s = splats[i], age = now - s._t, a = s._ent.actor;
    if (age > 1100 || !a) { s.remove(); splats.splice(i, 1); continue; }
    const p = overlayAt(a.root, a.height * 0.6); if (!p) { s.style.display = 'none'; continue; }
    s.style.display = ''; s.style.transform = 'translate(-50%,-50%) translate(' + (p[0] + s._dx) + 'px,' + (p[1] - age * 0.02) + 'px)';
  }
}

// ---------- minimap: the world overview picture (1 pixel a tile) close up, roofs drawn sharp on top, then dots and icons
export function drawRoofs(g, list) { for (const B of list) { g.fillStyle = '#8a5a40'; g.fillRect(B.a, B.b, B.w + 1, B.d + 1); g.fillStyle = '#b07a55'; g.fillRect(B.a + 0.75, B.b + 0.75, B.w - 0.5, B.d - 0.5); } }
export function drawMinimap(canvas, me, dots, overlay) {
  const g = canvas.getContext('2d'), S = canvas.width, scale = 4 * (V.mmZoom || 1.6), R = S / scale; // px per tile on the map (wheel zooms)
  g.save(); g.fillStyle = V.map.mapBack || '#28425a'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.rotate(CAM.yaw); g.scale(scale, scale); g.translate(-me[0], -me[1]); g.imageSmoothingEnabled = true;
  if (V.overview && V.overview.complete && V.overview.naturalWidth) { const W = V.map.width, D = V.map.depth, k = V.overview.naturalWidth / W, x0 = Math.max(0, Math.floor(me[0] - R)), z0 = Math.max(0, Math.floor(me[1] - R)), x1 = Math.min(W, Math.ceil(me[0] + R)), z1 = Math.min(D, Math.ceil(me[1] + R)); if (x1 > x0 && z1 > z0) g.drawImage(V.overview, x0 * k, z0 * k, (x1 - x0) * k, (z1 - z0) * k, x0, z0, x1 - x0, z1 - z0); }
  for (const p of V.world.pieces.values()) if (p.buildings) drawRoofs(g, p.buildings.filter((B) => Math.abs(B.a - me[0]) < R + 9 && Math.abs(B.b - me[1]) < R + 9));
  const dr = 5 * 1.6 / (V.mmZoom || 1.6) / 4; for (const [x, z, col] of dots) { g.fillStyle = col; g.beginPath(); g.arc(x, z, dr, 0, 7); g.fill(); }
  g.restore();
  if (overlay) { const c = Math.cos(CAM.yaw), sn = Math.sin(CAM.yaw); overlay(g, (x, z) => { const dx = (x - me[0]) * scale, dy = (z - me[1]) * scale; return [S / 2 + dx * c - dy * sn, S / 2 + dx * sn + dy * c]; }, scale, S); }
  g.fillStyle = '#fff'; g.fillRect(S / 2 - 3, S / 2 - 3, 6, 6);
}
// screen point on the minimap -> tile
export function minimapToTile(canvas, cx, cy, me) {
  const r = canvas.getBoundingClientRect(), S = canvas.width, scale = 4 * (V.mmZoom || 1.6);
  let dx = ((cx - r.left) / r.width) * S - S / 2, dy = ((cy - r.top) / r.height) * S - S / 2;
  const c = Math.cos(-CAM.yaw), s = Math.sin(-CAM.yaw); const x = dx * c - dy * s, y = dx * s + dy * c;
  return [Math.floor(me[0] + x / scale), Math.floor(me[1] + y / scale)];
}

// ---------- frame
const frustum = new THREE.Frustum(), mtx = new THREE.Matrix4(), sph = new THREE.Sphere();
let last = performance.now(), fpsN = 0, fpsT0 = performance.now(), slow = 0;
const seeP = new THREE.Vector3();
export function frame(follow, ents) {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsN++; if (now - fpsT0 >= 1000) { V.fps = Math.round(fpsN * 1000 / (now - fpsT0)); fpsN = 0; fpsT0 = now; autoQuality(); }
  const me = follow;
  updateCamera(dt, follow); V.camera.updateMatrixWorld(); V.camera.matrixWorldInverse.copy(V.camera.matrixWorld).invert();
  frustum.setFromProjectionMatrix(mtx.multiplyMatrices(V.camera.projectionMatrix, V.camera.matrixWorldInverse));
  const span = Math.min(34, Math.max(16, CAM.dist * 1.3)), actR = Math.max(38, Math.min(50, V.world.far * 0.85)), big = Math.max(1, Math.min(1.6, CAM.dist / 25));
  V.lights.follow(CAM.target, span); // zoomed out: shadows stay near you, click boxes grow a little
  V.world.update(me, frustum, V.renderer.shadowMap.enabled ? span * 1.5 : 0, V.loadBudget || 4);
  // people: hide the far ones and only animate those the camera can see
  for (const a of V.actors) {
    const p = a.root.position, d2 = (p.x - me.x) ** 2 + (p.z - me.z) ** 2;
    sph.center.set(p.x, p.y + (a.height || 1.7) / 2, p.z); sph.radius = Math.max(1, a.height || 1.7);
    a.root.visible = d2 < actR * actR && frustum.intersectsSphere(sph); if (a.hit && a.hit.scale.x !== big) a.hit.scale.set(big, 1, big);
    if (a.lock > 0) a.lock -= dt;
    if (a.root.visible) { a.mixer.update(dt); if (a.after) a.after(dt); }
  }
  // roofs and upper floors hide while you're inside, or everywhere when the player turns them off (Settings > Roofs)
  const B = buildingAt(V.map, Math.floor(me.x), Math.floor(me.z));
  if (B !== V.inside || V.roofsOff !== V.roofsWere) { V.inside = B; V.roofsWere = V.roofsOff; V.world.setRoofsHidden(B || null, !!V.roofsOff); }
  (V.world.seeAt = V.world.seeAt || new THREE.Vector3()).set(me.x, me.y + 0.9, me.z); seeP.copy(V.world.seeAt).applyMatrix4(V.camera.matrixWorldInverse); const depth = -seeP.z, h = V.renderer.domElement.height; seeP.applyMatrix4(V.camera.projectionMatrix); // where trees open up so you can see yourself
  V.world.uSee.value.set((seeP.x * 0.5 + 0.5) * V.renderer.domElement.width, (seeP.y * 0.5 + 0.5) * h, Math.max(1, 2.6 * V.camera.projectionMatrix.elements[5] / depth * h * 0.5), depth - 1.2);
  V.renderer.render(V.scene, V.camera);
  updateOverlays(ents);
  if (marker && marker.visible && now - marker.userData.t > 1600) marker.visible = false;
  return dt;
}
// Auto quality: step down after a few slow seconds (never back up on its own, to avoid flicker)
// while nobody can see it: load the land you walk into and clear away what only shows for a moment. Nothing is drawn.
export function unseen(me) {
  last = fpsT0 = performance.now(); fpsN = 0; if (V.world.scan) { V.world.scan(me); V.world.work(20, me); }
  for (const a of V.actors) a.lock = 0; for (const s of splats) s.remove(); splats.length = 0;
}
export const farFrom = (p) => Math.hypot(CAM.target.x - p.x, CAM.target.z - p.z) > 12;
function autoQuality() {
  if (V.qualityLock) return;
  if (V.zoomedFrom && CAM.zoom <= 26 && CAM.dist <= 26) { const q = V.zoomedFrom; V.zoomedFrom = null; slow = 0; setQuality(q); V.onQuality && V.onQuality(q, true); return; } // back in close: the level from before you zoomed out
  if (V.fps < 24) slow++; else slow = 0;
  if (slow >= 4) { const order = ['high', 'medium', 'low', 'lowest']; const i = order.indexOf(V.quality); if (i < order.length - 1) { if (CAM.dist > 26 && !V.zoomedFrom) V.zoomedFrom = V.quality; setQuality(order[i + 1]); V.onQuality && V.onQuality(V.quality); } slow = 0; }
}
