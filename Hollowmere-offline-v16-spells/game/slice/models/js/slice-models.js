// Hollowmere slice models: loads manifest.json and the packed GLB files, and hands out ready-to-use
// copies with the shared evening materials. Three.js r170, ES module, works offline.
//
//   import { SliceModels } from '../models/js/slice-models.js';
//   const M = new SliceModels({ base: '../models/' });
//   await M.load();                               // manifest + every file (or M.load(['tree_oak', ...]))
//   scene.add(M.get('tree_oak').object);          // static copy (shares geometry)
//   const p = M.get('body_man_shirt');            // skinned: { object, mixer, play(name), update(dt) }
//   p.play('Walk'); M.equip(p, 'bronze_hatchet'); p.play('Chop');
//   const npc = M.get('body_woman_casual'); M.recolor(npc, M.randomLook(Math.random));
//   scene.add(M.groundItem('copper_ore'));
//   const oaks = M.instanced('tree_oak', 40);      // { group, setAt(i, x, y, z, rotY, scale), hide(i) }
//
// The rest of the world loads by region (nothing here loads unless you ask):
//   await M.loadRegion('ashen');                   // everything the region's map uses (manifest.regions)
//   await M.loadFor(piece, regionAt);              // only what one map piece uses; regionAt(x, z) -> region id
//   const d = M.modelFor(o, 'ashen');              // { model, depleted, scale, keepY, onWater } or { bridge } or null
//   scene.add(M.bridge('stone', 10, 4));           // length and width in metres; runs along X, deck top at y = 0
//   M.farOf('tree_oak')                            // id of the cheap far-away version, or null
//   M.unload(ids)                                  // frees models of regions you left
//
// The files use KHR_mesh_quantization and EXT_meshopt_compression; this module sets up the decoder.
import * as THREE from 'three';
import { GLTFLoader } from '../../../editor/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '../../../editor/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from './meshopt_decoder.module.js';

// One Lambert material per look: 'vc' (vertex colours), 'glow:#hex:k' (self-lit), 'fx' (see-through).
const MATS = new Map();
const HIT_MAT = new THREE.MeshBasicMaterial({ visible: false });
export function sliceMaterial(name) {
  if (!MATS.has(name)) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (name.startsWith('glow:')) { const [, hex, k] = name.split(':'); m.emissive.set(hex); m.emissiveIntensity = +k; }
    if (name === 'fx') { m.transparent = true; m.opacity = 0.55; m.depthWrite = false; }
    m.name = name; MATS.set(name, m);
  }
  return MATS.get(name);
}
function useSharedMaterials(root) {
  root.traverse((o) => { if (o.isMesh) { const n = o.material && o.material.name; o.material = sliceMaterial(n && (n === 'fx' || n.startsWith('glow:')) ? n : 'vc'); o.castShadow = true; o.receiveShadow = !o.isSkinnedMesh; } });
}

// The packed files store positions as small whole numbers; make plain ones before moving vertices about.
function floatGeometry(src) {
  const g = new THREE.BufferGeometry(); if (src.index) g.setIndex(src.index.clone());
  for (const k of ['position', 'normal', 'color']) { const a = src.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); }
  return g;
}
const hash = (id) => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) | 0; h ^= h >>> 15; return Math.abs(h); };

export class SliceModels {
  constructor({ base = './', loader } = {}) {
    this.base = base.endsWith('/') ? base : base + '/';
    this.loader = loader || new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.src = new Map(); // id -> gltf
    this.manifest = null;
  }
  async load(ids) {
    if (!this.manifest) this.manifest = await (await fetch(this.base + 'manifest.json')).json();
    const want = ids ? [...ids] : Object.keys(this.manifest.models).filter((i) => !this.manifest.models[i].world); // no list = the base set only
    if (!ids || ids.some((i) => this.manifest.items.entries[i])) want.push('items');
    const files = [...new Set(want.filter((i) => this.manifest.models[i] && !this.src.has(i)))];
    await Promise.all(files.map((id) => this.loadOne(id)));
    return this;
  }
  loadOne(id) { // two callers asking for the same file share one download
    if (!this.pending) this.pending = new Map();
    if (!this.pending.has(id)) this.pending.set(id, this.loader.loadAsync(this.base + this.manifest.models[id].file).then((g) => {
      useSharedMaterials(g.scene); g.scene.updateMatrixWorld(true);
      this.src.set(id, g);
    }).finally(() => this.pending.delete(id)));
    return this.pending.get(id);
  }
  // Every model id a region's rough map uses. dungeon: true adds the monsters inside its dungeon.
  regionIds(id, { dungeon = false } = {}) { const r = this.manifest.regions[id]; return r ? [...r.scenery, ...r.spots, ...r.stations, ...r.props, ...r.monsters, ...(dungeon ? r.dungeonMonsters : [])] : []; }
  async loadRegion(id, opts) { if (!this.manifest) await this.load([]); const ids = this.regionIds(id, opts); await this.load(ids); return ids; }
  // Ids a list of map objects and spawns needs, with used-up and far versions. Pass a piece, or { objects, spawns }.
  idsFor(piece, regionAt = () => null) {
    const out = new Set(), add = (i) => { const m = i && this.manifest.models[i]; if (m) { out.add(i); if (m.far) out.add(m.far); } };
    for (const o of [...(piece.objects || []), ...(piece.spawns || [])]) { const d = this.modelFor(o, regionAt(o.x, o.z)); if (!d) continue; if (d.bridge) ['deck', 'side', 'pier'].forEach((k) => add('bridge_' + d.bridge + '_' + k)); else { add(d.model); add(d.depleted); } }
    return [...out];
  }
  async loadFor(piece, regionAt) { if (!this.manifest) await this.load([]); const ids = this.idsFor(piece, regionAt); await this.load(ids); return ids; }
  // Frees models. Take their copies out of the scene first; base-set models are never dropped.
  unload(ids) { for (const id of ids) { const g = this.src.get(id); if (!g || !this.manifest.models[id].world) continue; g.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); this.src.delete(id); } }
  farOf(id) { const m = this.manifest.models[id]; return (m && m.far) || null; }
  textureUrl(name) { return this.base + this.manifest.ground[name]; }
  info(id) { return this.manifest.models[id]; }

  // A copy of a model. Static models share geometry; skinned ones get their own skeleton and mixer.
  get(id) {
    const g = this.src.get(id); if (!g) throw new Error('model not loaded: ' + id);
    const info = this.info(id);
    if (!info.skinned) {
      const object = g.scene.clone(true); object.name = id;
      let mixer = null;
      if (g.animations.length) { mixer = new THREE.AnimationMixer(object); for (const c of g.animations) mixer.clipAction(c).play(); }
      return { object, mixer, update: (dt) => mixer && mixer.update(dt) };
    }
    const object = cloneSkinned(g.scene); object.name = id;
    object.traverse((o) => { if (o.isSkinnedMesh) o.frustumCulled = false; });
    const mixer = new THREE.AnimationMixer(object), acts = {};
    for (const c of g.animations) acts[c.name] = mixer.clipAction(c);
    const once = new Set(['Death', 'Attack', 'Punch', 'Hit']);
    const gait = info.gaitSpeed || {};
    const a = { id, object, mixer, acts, cur: null, held: {},
      // play('Walk', 0.15, 2) matches the steps to a 2 m/s move (1 tile per 0.5 s tick), so feet don't slide.
      // Bodies without Run play Walk faster instead.
      play(name, fade = 0.15, moveSpeed) {
        let clipName = name; if (!acts[name] && name === 'Run' && acts.Walk) clipName = 'Walk';
        const next = acts[clipName] || acts.Idle; if (!next) return null;
        const g = gait[clipName];
        next.timeScale = moveSpeed && g ? Math.max(0.5, Math.min(2.5, moveSpeed / g)) : (clipName !== name ? 1.6 : 1);
        if (next === a.cur) return next;
        next.reset(); next.setLoop(once.has(clipName) ? THREE.LoopOnce : THREE.LoopRepeat); next.clampWhenFinished = clipName === 'Death';
        if (a.cur) next.crossFadeFrom(a.cur, fade, false); next.play(); a.cur = next; return next;
      },
      update(dt) { mixer.update(dt); } };
    // click target: an invisible upright cylinder (raycast this, not the skinned mesh, which tests its rest pose)
    const hit = info.hit || { height: 1.8, radius: 0.35 };
    const hm = new THREE.Mesh(new THREE.CylinderGeometry(hit.radius, hit.radius, hit.height, 8), HIT_MAT);
    hm.position.y = hit.height / 2; hm.name = 'hit'; hm.userData.actor = a; object.add(hm); a.hit = hm;
    a.play('Idle');
    return a;
  }

  // Many copies of one static model as instanced meshes (trees, rocks): one draw call per material.
  instanced(id, count) {
    const g = this.src.get(id); const group = new THREE.Group(); group.name = id + '_instances';
    const parts = []; g.scene.traverse((o) => { if (o.isMesh) parts.push(o); });
    const meshes = parts.map((o) => { const geo = floatGeometry(o.geometry).applyMatrix4(o.matrixWorld); const im = new THREE.InstancedMesh(geo, o.material, count); im.castShadow = true; im.receiveShadow = true; im.count = count; group.add(im); return im; });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    return { group, meshes,
      setAt(i, x, y, z, rotY = 0, s = 1) { m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, rotY), new THREE.Vector3(s, s, s)); for (const m of meshes) { m.setMatrixAt(i, m4); m.instanceMatrix.needsUpdate = true; } for (const m of meshes) m.computeBoundingSphere(); },
      hide(i) { for (const m of meshes) { m.setMatrixAt(i, zero); m.instanceMatrix.needsUpdate = true; } } };
  }

  // An item model (held, worn or on the ground). Origin: grip for held items, top for capes.
  item(id) {
    const items = this.src.get('items'); const n = items && items.scene.getObjectByName(id);
    if (!n) return null;
    const c = n.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); return c;
  }
  // Put an item on a character in the socket the manifest names (hand, upright hand, off hand, head, back).
  // Pass null as the item to empty that socket. Returns the item object.
  equip(actor, itemId, socket) {
    const e = itemId && this.manifest.items.entries[itemId];
    socket = socket || (e && e.socket); if (!socket) return null;
    if (socket === 'socket_hand_r' || socket === 'socket_hand_r_upright') for (const s of ['socket_hand_r', 'socket_hand_r_upright']) { if (actor.held[s]) { actor.held[s].removeFromParent(); delete actor.held[s]; } }
    else if (actor.held[socket]) { actor.held[socket].removeFromParent(); delete actor.held[socket]; }
    if (!itemId) return null;
    const node = actor.object.getObjectByName(socket); const it = this.item(itemId);
    if (!node || !it) return null;
    node.add(it); actor.held[socket] = it; return it;
  }
  // Recolour a body: palette maps body material names (Shirt, Pants, Skin...) or slots (top, legs, skin...) to colours.
  recolor(actor, palette) {
    const body = this.manifest.bodies[actor.id]; if (!body) return;
    const slots = this.manifest.bodySlots; const byPart = {};
    body.parts.forEach((name, i) => {
      let c = palette[name];
      if (!c) for (const [slot, names] of Object.entries(slots)) if (names.includes(name) && palette[slot]) c = palette[slot];
      byPart[i] = new THREE.Color(c || body.palette[name] || '#ffffff').convertSRGBToLinear();
    });
    actor.object.traverse((o) => {
      if (!o.isSkinnedMesh || o.name !== 'body') return;
      const part = o.geometry.attributes._part || o.geometry.attributes.__part; if (!part) return;
      o.geometry = o.geometry.clone();
      const col = o.geometry.attributes.color, n = col.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const c = byPart[Math.round(part.getX(i))]; if (c) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; } else { arr[i * 3] = col.getX(i); arr[i * 3 + 1] = col.getY(i); arr[i * 3 + 2] = col.getZ(i); } }
      o.geometry.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    });
  }
  // Random look for an NPC player (pass your own seeded rng for repeatable people).
  randomLook(rng = Math.random) {
    const L = this.manifest.npcPlayerLooks, pick = (a) => a[Math.floor(rng() * a.length)];
    return { skin: pick(L.skin), hair: pick(L.hair), top: pick(L.top), top2: pick(L.top), legs: pick(L.legs), feet: pick(L.feet) };
  }
  // Tint a body for worn armour/robes (body and legs slots have no separate model in the slice).
  wear(actor, itemId) {
    const t = this.manifest.gearTints[itemId]; if (t) this.recolor(actor, t);
  }
  // An item lying on the ground: flat, base at y = 0, at most 0.6 m across.
  groundItem(id) {
    const it = this.item(id); if (!it) return null;
    const g = new THREE.Group(); g.add(it); g.name = 'ground_' + id;
    const box = new THREE.Box3().setFromObject(it), s = box.getSize(new THREE.Vector3());
    if (s.y > Math.max(s.x, s.z)) it.rotation.x = Math.PI / 2;
    it.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(g), s2 = b2.getSize(new THREE.Vector3()), k = Math.min(1, 0.6 / Math.max(s2.x, s2.y, s2.z));
    g.scale.setScalar(k); g.updateMatrixWorld(true);
    const b3 = new THREE.Box3().setFromObject(g), c = b3.getCenter(new THREE.Vector3());
    it.position.set(-c.x / k, -b3.min.y / k, -c.z / k);
    return g;
  }
  // Model for a slice-map object or spawn that has a look (slice/map/object-kinds.md).
  // Returns { model, depleted } or null; variants are picked by the object's id so they stay put.
  // The region (optional) matters for a few looks: burned walls and crops.
  modelForLook(obj, region) {
    if (obj.monsterId && this.manifest.monsters[obj.monsterId]) return { model: this.manifest.monsters[obj.monsterId], depleted: null };
    let e = this.manifest.mapLooks[obj.look]; if (!e) return null;
    if (typeof e === 'string' || Array.isArray(e)) e = { model: e };
    if (e.byRegion && e.byRegion[region]) e = e.byRegion[region];
    if (e.bridge) return { model: null, depleted: null, bridge: e.bridge };
    const res = obj.skill && obj.skill.resource;
    let m = (e.byModel && e.byModel[obj.model]) || (e.byDungeon && e.byDungeon[obj.dungeon]) || (e.byResource && e.byResource[res]) || (e.byName && e.byName[obj.name]) || e.model;
    if (Array.isArray(m)) { let h = 0; for (const ch of String(obj.id || '')) h = (h * 31 + ch.charCodeAt(0)) | 0; m = m[Math.abs(h) % m.length]; }
    return { model: m, depleted: e.depleted || null, ...(e.keepY ? { keepY: true } : {}), ...(e.onWater ? { onWater: true } : {}), ...(e.vary ? { vary: true } : {}) };
  }
  // The full answer for a world-map object or spawn: its look, its skill spot, or the region's own trees, bushes
  // and rocks in place of the editor's. scale is a gentle size variety (0.85 to 1.2); models are already life size.
  // keepY: keep the object's yOffset (otherwise drop it). onWater: stand it on the water surface.
  modelFor(obj, region) {
    let d = this.modelForLook(obj, region);
    if (!d) { const id = this.modelForMapObject(obj); if (id && obj.skill) d = { model: id, depleted: (this.manifest.resources[obj.skill.resource] || {}).depleted || null }; }
    if (!d) { const s = (this.manifest.regionScenery[region] || {})[obj.model]; if (!s) return null; const l = [].concat(s.model), m = l[hash(obj.id) % l.length]; if (!m) return null; d = { model: m, depleted: null, vary: s.vary }; }
    const info = d.model && this.manifest.models[d.model]; if (info && info.onWater) d.onWater = true;
    return { ...d, scale: d.vary ? 0.88 + (hash(obj.id + 's') % 1000) / 1000 * 0.3 : 1 };
  }
  // A bridge, causeway or pier: 'stone', 'wood', 'scar', 'causeway' or 'pier'. One merged mesh per material,
  // centred on the origin, running along X (turn it a quarter for Z), deck top at y = 0. Load its parts first.
  bridge(kind, length, width) {
    const part = (k) => { const g = this.src.get('bridge_' + kind + '_' + k); if (!g) return null; const l = []; g.scene.traverse((o) => { if (o.isMesh) l.push(o); }); return l; };
    const D = part('deck'), S = part('side'), P = part('pier'); if (!D || !S) return null;
    const n = Math.max(1, Math.round(length / 2)), sx = length / (n * 2), by = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    const put = (list, x, z, rot, kx, kz) => { m4.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(Y, rot), new THREE.Vector3(kx, 1, kz)); for (const o of list) { const g = floatGeometry(o.geometry).applyMatrix4(o.matrixWorld).applyMatrix4(m4); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g.index ? g.toNonIndexed() : g); } };
    const e = width / 2 - 0.16;
    for (let i = 0; i < n; i++) {
      const x = -length / 2 + (i + 0.5) * 2 * sx; put(D, x, 0, 0, sx, width);
      put(S, x, e, 0, sx, 1); put(S, x, -e, Math.PI, sx, 1);
      if (P && i > 0 && i % 2 === 0) put(P, x - sx, 0, 0, 1, width);
    }
    const group = new THREE.Group(); group.name = 'bridge_' + kind;
    for (const [mat, list] of by) {
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color']) { const tot = list.reduce((a, c) => a + c.attributes[k].array.length, 0), arr = new Float32Array(tot); let at = 0; for (const c of list) { arr.set(c.attributes[k].array, at); at += c.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(arr, 3)); }
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    }
    return group;
  }
  // Which model to draw for a map object or spawn (editor catalog model name + its skill/resource).
  modelForMapObject(obj) {
    const k = this.manifest.mapKinds[obj.model]; if (!k) return null;
    if (typeof k === 'string') return k;
    const r = obj.skill && obj.skill.resource;
    return (k.byResource && r && k.byResource[r]) || k.default || null;
  }
}
