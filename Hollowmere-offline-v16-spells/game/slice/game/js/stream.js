// The whole world, loaded a bit at a time. world/full/index.json says what's where; the land itself comes in 25 pieces
// of 128 x 128 m that load when you come near and are dropped when you're far away.
//
//   piece (128 m): heights, paint, buildings, objects, people and monsters. Read from its file, prepared in small steps.
//   chunk (32 m):  what gets drawn of the ground: one ground mesh, water, and all buildings in it merged by material.
//   cell  (16 m):  scenery. Every frame the cells the camera can see are copied into one batch per model, so a thousand
//                  trees cost one draw call and nothing behind you is drawn.
//
// Work is cut into steps of well under a millisecond and done a few milliseconds a frame, so walking stays smooth.
// Walkable tiles for the whole world come with the index (1 bit per tile), so you can plan a walk to land that isn't loaded.
import { THREE, World, tagTextureFiles } from '../../../editor/world.js';
import * as MD from '../../../editor/mapdata.js';
import { BY_MODEL, BUILDING_KIT, CHARACTERS } from '../../../editor/catalog.js';
import { GLTFLoader } from '../../../editor/addons/loaders/GLTFLoader.js';

const PS = 128, CH = 32, CELL = 16;
export const LOAD = 112, UNLOAD = 176; // metres from you to a piece's edge
const WALL_H = 3.12;

export class GameWorld extends World {
  constructor(o) {
    super(o);
    this.loader = new GLTFLoader(); this.pend = new Map(); this.want = 0; this.got = 0;
    this.pieces = new Map(); this.cells = new Map(); this.chunks = new Map(); this.batches = new Map(); this.jobs = [];
    this.bids = new Map(); this.bList = [null]; // building number -> building
    this.uHide = { value: -1 }; this.uAll = { value: 0 }; this.uFog = { value: new THREE.Vector2(20, 58) }; this.uSee = { value: new THREE.Vector4(0, 0, 1, -1) };
    this.rev = 0; this.sig = ''; this.far = 60; this.loadFar = 60; this.lodAt = 32; this.landIn = false; this.stats = { jobMs: 0, longest: 0, pieceMs: [], chunks: 0 };
    this.on = { add() {}, remove() {} }; // the game's own hooks: a piece's people, monsters and gathering spots
  }

  // ---------- models, loaded the first time something needs them
  count(p) { this.want++; return p.finally(() => { this.got++; this.onProgress && this.onProgress(this.got, this.want); }); }
  async load(SM) { // what every place needs: ground pictures and the building kit
    this.SM = SM; const T = this.T, tl = new THREE.TextureLoader();
    const tex = (n, u, f) => this.count(tl.loadAsync(this.base + u).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; f && f(t); T[n] = t; }));
    await Promise.all([...['cobble', 'grass', 'dirt', 'planks'].map((n) => tex(n, 'assets/ground/' + n + '.jpg', (t) => (t.anisotropy = 8))), tex('moss', 'assets/tex/T_RoundTiles_Moss_D.jpg', (t) => { t.flipY = false; t.anisotropy = 4; })]);
    await Promise.all([...BUILDING_KIT.map((m) => this.ensure(m.model, m.file)), ...['lamp_post', 'lantern', 'dock', 'fishing_spot'].map((n) => this.ensure(n))]);
  }
  has(name) { return !!this.M[name]; }
  ensure(name, file) {
    if (this.M[name]) return null;
    if (this.pend.has(name)) return this.pend.get(name);
    const cat = BY_MODEL[name], sm = this.SM && this.SM.manifest && this.SM.manifest.models[name]; let p;
    if (name.startsWith('bridge:')) {
      const [, kind, l, w] = name.split(':'), M = this.SM, parts = ['deck', 'side', 'pier'].map((k) => 'bridge_' + kind + '_' + k).filter((n) => M.manifest.models[n]);
      p = M.load(parts).then(() => { const g = M.bridge(kind, +l, +w) || new THREE.Group(); g.traverse((o) => { if (o.isMesh) o.material.userData.hm = true; }); this.M[name] = g; });
    } else if (cat && cat.builtin) { this.M[name] = this.makeBuiltin(cat.builtin); this.ready1(name); return null; }
    else if (sm) p = this.SM.load([name]).then(() => { const g = this.SM.src.get(name); g.scene.traverse((o) => { if (o.isMesh) o.material.userData.hm = true; }); this.M[name] = g.scene; });
    else {
      const f = (file || (cat && cat.file) || '').replace(/^\.\//, ''); if (!f) { console.warn('Unknown model', name); return null; }
      p = this.loader.loadAsync(this.base + f).then((g) => { tagTextureFiles(g, f.replace(/[^/]*$/, '')); this.M[name] = g.scene; });
    }
    p = this.count(p.then(() => this.ready1(name)).catch((e) => { console.warn('model not loaded: ' + name, e); this.M[name] = new THREE.Group(); this.ready1(name); }));
    this.pend.set(name, p); p.finally(() => this.pend.delete(name)); return p;
  }
  ready1(name) { this.prepModel(name); for (const q of this.parts[name] || []) if (q.mat.map && !q.mat.userData.sent && this.renderer) { q.mat.userData.sent = true; this.renderer.initTexture(q.mat.map); } }
  ensureAll(names) { return Promise.all([...new Set(names)].map((n) => this.ensure(n))); }
  // geometry ready for batching: plain floats, the part's own placement baked in
  flat(name) {
    if (this.flatOf && this.flatOf[name]) return this.flatOf[name]; this.flatOf = this.flatOf || {};
    const out = [], box = new THREE.Box3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (const { geo, mat, local } of this.parts[name] || []) {
      const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color, n = P.count, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = mat.map && U ? new Float32Array(n * 2) : null, col = mat.vertexColors && C ? new Float32Array(n * 3) : null;
      nm.getNormalMatrix(local);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(local); v.toArray(pos, i * 3); box.expandByPoint(v);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[i * 4] = v.x * 127; nor[i * 4 + 1] = v.y * 127; nor[i * 4 + 2] = v.z * 127;
        if (uv) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); } if (col) { col[i * 3] = C.getX(i); col[i * 3 + 1] = C.getY(i); col[i * 3 + 2] = C.getZ(i); }
      }
      const index = geo.index ? (n > 65535 ? Uint32Array : Uint16Array).from(geo.index.array) : null;
      out.push({ mat, pos, nor, uv, col, index, n });
    }
    const sph = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 0.5) : box.getBoundingSphere(new THREE.Sphere());
    return (this.flatOf[name] = { parts: out, sph, h: box.isEmpty() ? 1 : box.max.y });
  }

  // ---------- the world's index
  async open(url) {
    const ix = await (await fetch(url)).json(), dir = url.replace(/[^/]*$/, ''), [W, D] = ix.size, W1 = W + 1;
    this.index = ix; this.dir = dir; this.W = W; this.D = D; this.W1 = W1; this.NP = [Math.ceil(W / PS), Math.ceil(D / PS)];
    this.H = new Float32Array(W1 * (D + 1)); this.paint = new Uint8Array(W1 * (D + 1) * 3); this.paint2 = new Uint8Array(W1 * (D + 1) * 3); this.tint = new Uint8Array(W1 * (D + 1) * 3).fill(128);
    this.liquid = new Uint8Array(W * D); this.bAt = new Uint16Array(W * D);
    const blocked = new Uint8Array(W * D), bits = MD.b64ToBytes(ix.walk), surfaceY = new Float32Array(W * D).fill(NaN);
    for (let i = 0; i < W * D; i++) blocked[i] = (bits[i >> 3] >> (i & 7)) & 1;
    const wl = ix.waterLevel;
    this.grid = {
      W, D, blocked, surfaceY, isBlocked: (x, z) => x < 0 || z < 0 || x >= W || z >= D || blocked[z * W + x] === 1,
      isWater: (x, z) => x >= 0 && z >= 0 && x < W && z < D && this.liquid[z * W + x] === 0 && !(surfaceY[z * W + x] > -99) && this.landReady(x, z) && this.heightAt(x + 0.5, z + 0.5) < wl + 0.06,
    };
    this.def = new Map(ix.pieces.map((p) => [p.cx * 16 + p.cz, p]));
    this.map = { name: ix.name || 'the world', width: W, depth: D, waterLevel: wl, start: ix.start, areas: ix.areas || [], buildings: [], objects: [], spawns: [], heights: this.H, paint: this.paint, index: ix };
    this.reach = flood(this.grid, ix.start);
    return this.map;
  }
  heightAt(x, z) {
    const W = this.W, D = this.D; x = x < 0 ? 0 : x > W - 1e-3 ? W - 1e-3 : x; z = z < 0 ? 0 : z > D - 1e-3 ? D - 1e-3 : z;
    const tx = x | 0, tz = z | 0, u = x - tx, v = z - tz, i = tz * this.W1 + tx, H = this.H, a = H[i], d = H[i + 1], b = H[i + this.W1], c = H[i + this.W1 + 1];
    return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }
  regionAt(x, z) { const R = this.index.regionMap; if (!R) return null; if (!this.rm) this.rm = MD.b64ToBytes(R.data); const v = this.rm[Math.min(R.depth - 1, Math.max(0, Math.floor(z / R.step))) * R.width + Math.min(R.width - 1, Math.max(0, Math.floor(x / R.step)))]; return v === 255 ? null : (this.index.regions[v] || {}).id; }
  buildingAt(tx, tz) { return tx < 0 || tz < 0 || tx >= this.W || tz >= this.D ? null : this.bList[this.bAt[tz * this.W + tx]]; }
  walkY(x, z) {
    const tx = Math.floor(x), tz = Math.floor(z); if (tx < 0 || tz < 0 || tx >= this.W || tz >= this.D) return this.heightAt(x, z);
    const i = tz * this.W + tx, b = this.bAt[i]; if (b) return MD.floorY(this.bList[b]);
    const s = this.grid.surfaceY[i]; return s === s ? s : this.heightAt(x, z);
  }
  pieceAt(x, z) { return this.pieces.get(Math.floor(x / PS) * 16 + Math.floor(z / PS)); }
  landReady(x, z) { const p = this.pieceAt(x, z); return !!p && p.state >= 1; } // heights known
  isReady(x, z) { const p = this.pieceAt(x, z); return !!p && p.state === 3; } // people, spots and scenery in place

  // ---------- jobs: generators run a few milliseconds a frame, nearest land first
  job(gen, x, z, done) { this.jobs.push({ gen, x, z, done }); }
  work(ms, me) {
    if (!this.jobs.length) return; const t0 = performance.now(); let t = t0;
    if (me) for (const j of this.jobs) j.d = Math.hypot(j.x - me.x, j.z - me.z); this.jobs.sort((a, b) => (a.d || 0) - (b.d || 0));
    while (this.jobs.length && t - t0 < ms) {
      const j = this.jobs[0]; let r; try { r = j.gen.next(); } catch (e) { console.error('loading land failed', e); r = { done: true }; }
      const n = performance.now(); if (n - t > this.stats.longest) { this.stats.longest = n - t; this.stats.longestIn = j.what || j.gen.what || ''; } t = n;
      if (r.done) { this.jobs.splice(this.jobs.indexOf(j), 1); j.done && j.done(r.value); }
    }
    this.stats.jobMs += t - t0;
  }

  // ---------- pieces
  want1(def) {
    const key = def.cx * 16 + def.cz; if (this.pieces.has(key)) return;
    const p = { key, cx: def.cx, cz: def.cz, id: def.id, state: 0, x0: def.cx * PS, z0: def.cz * PS, cells: [], glow: [], t0: performance.now() };
    this.pieces.set(key, p); this.fetching = (this.fetching || 0) + 1;
    fetch(this.dir + def.file).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => {
      this.fetching--; if (this.pieces.get(key) !== p) return; p.t1 = performance.now();
      this.job(this.readPiece(p, j), p.x0 + 64, p.z0 + 64, () => {
        const need = p.models; p.t2 = performance.now();
        this.ensureAll(need).then(() => { if (this.pieces.get(key) !== p) return; p.t3 = performance.now(); this.job(this.fillPiece(p), p.x0 + 64, p.z0 + 64, () => { p.state = 3; p.t4 = performance.now(); this.stats.pieceMs.push([p.id, Math.round(p.t1 - p.t0), Math.round(p.t2 - p.t1), Math.round(p.t3 - p.t2), Math.round(p.t4 - p.t3)]); }); });
      });
    }).catch((e) => { this.fetching--; console.warn('map piece ' + def.id + ' did not load, trying again', e); setTimeout(() => { if (this.pieces.get(key) === p) this.pieces.delete(key); }, 2500); });
  }
  *readPiece(p, j) {
    const { W, W1 } = this, N = PS + 1, grid3 = (b64, to) => { const a = MD.b64ToBytes(b64); for (let z = 0; z < N; z++) to.set(a.subarray(z * N * 3, (z + 1) * N * 3), ((p.z0 + z) * W1 + p.x0) * 3); };
    const hb = MD.b64ToBytes(j.terrain.heights); yield; const h16 = new Int16Array(hb.buffer, hb.byteOffset, N * N);
    for (let z = 0; z < N; z++) { const o = (p.z0 + z) * W1 + p.x0; for (let x = 0; x < N; x++) this.H[o + x] = h16[z * N + x] / 100; } yield;
    grid3(j.terrain.paint, this.paint); yield; if (j.terrain.paint2) { grid3(j.terrain.paint2, this.paint2); yield; } if (j.terrain.tint) { grid3(j.terrain.tint, this.tint); yield; }
    if (j.liquid) { const l = MD.b64ToBytes(j.liquid); for (let z = 0; z < PS; z++) this.liquid.set(l.subarray(z * PS, (z + 1) * PS), (p.z0 + z) * W + p.x0); }
    yield;
    p.buildings = j.buildings || []; p.objects = j.objects || []; p.spawns = j.spawns || []; p.surf = [];
    for (const B of p.buildings) {
      let id = this.bids.get(B.id); if (!id) { id = this.bList.length; this.bids.set(B.id, id); this.bList.push(B); } this.bList[id] = B; B._bid = id;
      for (let z = B.b + 1; z < B.b + B.d; z++) for (let x = B.a + 1; x < B.a + B.w; x++) this.bAt[z * W + x] = id;
      const [dx, dz] = MD.doorTile(B); this.bAt[dz * W + dx] = id;
    }
    yield;
    p.models = new Set(); let k = 0;
    for (const o of p.objects) { this.dress(o); p.models.add(o.model); const far = this.farOf(o.model); if (far) p.models.add(far); if (o._depleted) p.models.add(o._depleted); if (++k % 150 === 0) yield; }
    p.state = 1; // the ground can be drawn and walked on
  }
  // Skill spots, stations and named looks use the slice's own models; everything else keeps its catalog model.
  dress(o) {
    const M = this.SM, old = BY_MODEL[o.model] || {}, sk = o.skill || old.skill; o._cat = old; o._model0 = o.model; o._scale0 = o.scale;
    if (!o.skill && sk) o.skill = sk;
    if (!M || !M.manifest) return;
    const has = (id) => id && M.manifest.models[id], w = M.modelFor(sk && !o.skill ? { ...o, skill: sk } : o, this.regionAt(o.x, o.z)), res = sk && M.manifest.resources && (M.manifest.resources[sk.node] || M.manifest.resources[sk.resource]);
    if (w && w.bridge && old.surface) { // the plank's own size says how long and wide the bridge is; it runs along its longer side
      const sc = Array.isArray(o.scale) ? o.scale : [o.scale ?? 1, 1, o.scale ?? 1], a = 2 * sc[0], b = 2 * sc[2], along = a >= b;
      o._bridge = { rot: o.rot || 0, scale: o.scale }; o.model = 'bridge:' + w.bridge + ':' + Math.max(a, b) + ':' + Math.min(a, b); o.scale = 1; o.rot = (o.rot || 0) + (along ? 0 : Math.PI / 2); return;
    }
    let id = w && has(w.model) ? w.model : o.station && M.manifest.stations[o.station]; if (!has(id)) return;
    const d = (w && has(w.depleted) && w.depleted) || (res && has(res.depleted) && res.depleted); if (d) o._depleted = d;
    const k = w && w.scale !== 1 ? w.scale : sk && typeof o.scale === 'number' && old.scale ? o.scale / old.scale : 1; // keeps the small size variety of trees and rocks
    if (w && w.onWater) o._cat = { ...old, onWater: true };
    if (!BY_MODEL[id]) BY_MODEL[id] = { model: id, label: old.label, block: old.block || 'tile', walkAround: old.walkAround ?? true, skill: old.skill, scale: 1 };
    o.model = id; o.scale = Math.max(0.85, Math.min(1.2, k)); if (!(w && w.keepY)) delete o.yOffset;
  }
  farOf(name) { // the light version for trees a good way off
    if (!this.farMap) { this.farMap = new Map(); const all = (this.SM && this.SM.manifest && this.SM.manifest.models) || {}; for (const k in all) { if (all[k].farOf && !this.farMap.has(all[k].farOf)) this.farMap.set(all[k].farOf, k); if (all[k].far) this.farMap.set(k, all[k].far); } }
    return this.farMap.get(name) || null;
  }
  *fillPiece(p) {
    const g = this.grid, W = this.W; let k = 0;
    for (const o of p.objects) if (o._cat.surface) {
      const top = this.baseY(o, o._cat, false) + (o.yOffset ?? o._cat.yOffset ?? 0);
      for (const [x, z] of MD.surfaceTiles(o._bridge ? { ...o, ...o._bridge } : o, this.sizes[o._bridge ? 'dock' : o.model] || { x0: -1, x1: 1, z0: -1, z1: 1 })) if (x >= 0 && z >= 0 && x < W && z < this.D) { g.surfaceY[z * W + x] = top; p.surf.push(z * W + x); }
    }
    yield;
    for (const n of p.models) { if (!(this.flatOf && this.flatOf[n])) { this.flat(n); yield; } this.batch(n); }
    for (const o of p.objects) {
      if (!o.look && !o.skill && !o.name && /rock|tree|bush/i.test(o._model0) && g.surfaceY[Math.floor(o.z) * W + Math.floor(o.x)] > -99) continue; // no boulders on top of piers and bridges
      this.place1(o, p); const gl = (this.M[o._model0] && this.M[o._model0].userData.glow) || (o._cat.glow ? [o._cat.glow] : null) || (this.M[o.model].userData.glow);
      if (gl) { const m = this.objMatrix(o); for (const [x, y, z, s, a] of gl) { const v = new THREE.Vector3(x, y, z).applyMatrix4(m); p.glow.push([v.x, v.y, v.z, s, a, 0]); } }
      if (++k % 40 === 0) yield;
    }
    p.state = 2; this.rev++; yield;
    const add = this.on.add(p); if (add && add.next) yield* add; // people, monsters, gathering spots, stations
  }
  dropPiece(p) {
    this.pieces.delete(p.key); this.jobs = this.jobs.filter((j) => j.piece !== p);
    if (p.state === 3) this.on.remove(p);
    for (const c of p.cells) this.cells.delete(c.key);
    for (const i of p.surf || []) this.grid.surfaceY[i] = NaN;
    for (const B of p.buildings || []) { const W = this.W; for (let z = B.b; z <= B.b + B.d; z++) for (let x = B.a; x <= B.a + B.w; x++) if (this.bAt[z * W + x] === B._bid) this.bAt[z * W + x] = 0; }
    this.rev++;
  }

  // ---------- objects in cells
  baseY(o, cat, useSurface = true) {
    const tx = Math.floor(o.x), tz = Math.floor(o.z), i = tz * this.W + tx, B = this.bList[this.bAt[i]]; if (B && MD.insideB(B, tx, tz)) return MD.floorY(B);
    if (useSurface && !cat.surface) { const s = this.grid.surfaceY[i]; if (s === s) return s; }
    const g = this.heightAt(o.x, o.z); return cat.onWater ? Math.max(g, this.map.waterLevel) : g;
  }
  objMatrix(o, m = new THREE.Matrix4()) {
    const cat = o._cat || BY_MODEL[o.model] || {}, y = this.baseY(o, cat) + (o.yOffset ?? (o.model === o._model0 || !o._model0 || o._bridge ? cat.yOffset : 0) ?? 0) - (cat.surface ? 0 : 0.02), s = Array.isArray(o.scale) ? o.scale : [o.scale ?? 1, o.scale ?? 1, o.scale ?? 1];
    return m.compose(_p.set(o.x, y, o.z), _q.setFromAxisAngle(_up, o.rot || 0), _s.set(s[0], s[1], s[2]));
  }
  place1(o, piece) {
    const cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL), key = cx * 4096 + cz; let c = this.cells.get(key);
    if (!c) { piece = piece || this.pieceAt(o.x, o.z); if (!piece) return; c = { key, x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, y0: 1e9, y1: -1e9, models: new Map(), box: new THREE.Box3() }; this.cells.set(key, c); piece.cells.push(c); }
    let e = c.models.get(o.model); if (!e) { e = { objs: [], m: new Float32Array(16 * 4) }; c.models.set(o.model, e); }
    const n = e.objs.length; if ((n + 1) * 16 > e.m.length) { const b = new Float32Array(e.m.length * 2); b.set(e.m); e.m = b; }
    this.objMatrix(o, _m).toArray(e.m, n * 16); e.objs.push(o); o._c = c; o._n = n;
    const y = e.m[n * 16 + 13], h = this.flat(o.model).h * (Array.isArray(o.scale) ? o.scale[1] : o.scale ?? 1);
    if (y - 1 < c.y0 || y + h > c.y1) { c.y0 = Math.min(c.y0, y - 1); c.y1 = Math.max(c.y1, y + h); c.box.min.set(c.x - CELL / 2 - 2.5, c.y0, c.z - CELL / 2 - 2.5); c.box.max.set(c.x + CELL / 2 + 2.5, c.y1, c.z + CELL / 2 + 2.5); }
  }
  addObject(o) { if (!this.M[o.model]) { const p = this.ensure(o.model); if (p) p.then(() => { if (!o._gone) this.addObject(o); }); if (!this.M[o.model]) return; } this.batch(o.model); o._gone = false; this.place1(o); this.rev++; }
  removeObject(o) {
    o._gone = true; const c = o._c; if (!c) return; const e = c.models.get(o.model), last = e.objs.pop();
    if (last !== o) { e.objs[o._n] = last; e.m.copyWithin(o._n * 16, last._n * 16, last._n * 16 + 16); last._n = o._n; } o._c = null; this.rev++;
  }
  updateObject(o) { this.removeObject(o); this.addObject(o); }

  // Trees, cliffs and other tall things open up in a soft circle where they'd hide you from the camera.
  // uSee: your spot on the screen (pixels), how wide the circle is, and how far from the camera you stand.
  seeThrough(mat) {
    if (!mat.isMeshLambertMaterial || mat.transparent) return mat; this.seeMats = this.seeMats || new Map(); let m = this.seeMats.get(mat); if (m) return m;
    m = mat.clone(); m.userData = mat.userData; m.onBeforeCompile = (sh) => {
      sh.uniforms.uSee = this.uSee;
      sh.fragmentShader = 'uniform vec4 uSee;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vViewPosition.z < uSee.w) { vec2 sd = (gl_FragCoord.xy - uSee.xy) / uSee.z; float sr = dot(sd, sd); if (sr < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > sr * sr) discard; }`);
    };
    m.customProgramCacheKey = () => 'see'; this.seeMats.set(mat, m); return m;
  }
  // ---------- one batch per model, filled with what the camera sees
  batch(name) {
    let b = this.batches.get(name); if (b) return b;
    b = { name, n: 0, ns: 0, cap: 0, ims: [], need: 0 }; this.batches.set(name, b);
    const tall = this.flat(name).h > 2.4 && !name.startsWith('bridge:') && name !== 'dock';
    b.geos = this.flat(name).parts.map((p) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 4, true));
      if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); if (p.col) g.setAttribute('color', new THREE.BufferAttribute(p.col, 3)); if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.computeBoundingSphere(); return [g, tall ? this.seeThrough(p.mat) : p.mat];
    }).filter(([, m]) => m.visible !== false);
    return b;
  }
  grow(b, n) {
    for (const im of b.ims) { this.root.remove(im); im.dispose(); }
    b.cap = Math.max(16, Math.ceil(n * 1.5)); b.attr = new THREE.InstancedBufferAttribute(new Float32Array(b.cap * 16), 16); b.attr.setUsage(THREE.DynamicDrawUsage);
    b.ims = b.geos.map(([g, mat]) => {
      const im = new THREE.InstancedMesh(g, mat, 1); im.instanceMatrix = b.attr; im.frustumCulled = false; im.castShadow = !mat.transparent; im.receiveShadow = true; im.matrixAutoUpdate = false; im.name = b.name;
      im.onBeforeShadow = () => { im.count = b.ns; }; im.onAfterShadow = () => { im.count = b.n; }; // only what stands near you casts a shadow
      this.root.add(im); return im;
    });
  }
  lod(c, name) { if (!c.far) return name; const f = this.farOf(name); return f && this.M[f] ? f : name; }
  fillBatches(frustum, me, shadowR) {
    const near = [], rest = [], R2 = (this.far + 12) ** 2, S2 = (shadowR + CELL) ** 2; let sig = this.rev;
    for (const c of this.cells.values()) {
      const d = (c.x - me.x) ** 2 + (c.z - me.z) ** 2; if (d > R2) continue;
      const sh = shadowR > 0 && d < S2; if (!sh && !frustum.intersectsBox(c.box)) continue;
      const L = this.lodAt, z = L < 32; c.far = (z || !sh) && d > (c.far ? Math.max(0, L - 4) ** 2 : L * L); (sh ? near : rest).push(c); sig = (sig * 31 + c.key * (sh ? (c.far ? 5 : 2) : c.far ? 3 : 1)) % 2147483647;
    }
    if (sig === this.sig) return; this.sig = sig; this.visCells = near.concat(rest);
    for (const b of this.batches.values()) b.need = 0;
    for (const c of this.visCells) for (const [n, e] of c.models) if (e.objs.length) this.batch(this.lod(c, n)).need += e.objs.length;
    for (const b of this.batches.values()) { if (b.need > b.cap) this.grow(b, b.need); b.n = 0; }
    const put = (cs) => { for (const c of cs) for (const [n, e] of c.models) { const k = e.objs.length; if (!k) continue; const b = this.batches.get(this.lod(c, n)); b.attr.array.set(k * 16 === e.m.length ? e.m : e.m.subarray(0, k * 16), b.n * 16); b.n += k; } };
    put(near); for (const b of this.batches.values()) b.ns = b.n; put(rest);
    for (const b of this.batches.values()) { for (const im of b.ims) { im.count = b.n; im.visible = b.n > 0; } if (b.n) { b.attr.clearUpdateRanges(); b.attr.addUpdateRange(0, b.n * 16); b.attr.needsUpdate = true; } }
  }

  // ---------- chunks: ground, water, buildings, lights
  groundMat() {
    if (this._gm) return this._gm; const T = this.T, mat = new THREE.MeshLambertMaterial({ map: T.grass });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.cobbleMap = { value: T.cobble }; sh.uniforms.dirtMap = { value: T.dirt };
      sh.vertexShader = 'attribute vec4 gA;\nattribute vec4 gB;\nattribute vec4 gT;\nvarying vec4 vA;\nvarying vec3 vB;\nvarying vec3 vT;\n' + sh.vertexShader.replace('#include <uv_vertex>', 'vMapUv = position.xz / 2.2;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = gA; vB = gB.xyz; vT = gT.xyz * 1.9921875;');
      sh.fragmentShader = 'uniform sampler2D cobbleMap;\nuniform sampler2D dirtMap;\nvarying vec4 vA;\nvarying vec3 vB;\nvarying vec3 vT;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
          vec3 gC = texture2D(map, vMapUv).rgb * mix(0.82, 1.12, vA.x) * vT;
          vec3 dC = texture2D(dirtMap, vMapUv * 1.3).rgb;
          vec3 sC = dC * vec3(1.55, 1.38, 1.05) + vec3(0.06, 0.05, 0.02);
          vec3 cC = texture2D(cobbleMap, vMapUv * 1.1).rgb;
          vec3 groundC = mix(gC, sC, vA.w);
          float br = dot(dC, vec3(0.333)) * 5.5; br = 0.45 + 0.55 * min(br, 1.8);
          groundC = mix(groundC, vec3(0.205, 0.184, 0.150) * br, vB.x);
          groundC = mix(groundC, vec3(0.105, 0.080, 0.072) * br, vB.z);
          groundC = mix(groundC, vec3(0.80, 0.91, 1.04) * (0.8 + 0.2 * br), vB.y);
          groundC = mix(groundC, dC, vA.z);
          groundC = mix(groundC, cC, vA.y);
          diffuseColor.rgb *= groundC;`);
    };
    const n = CH + 1, idx = new Uint16Array(CH * CH * 6); let k = 0;
    for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) { const a = z * n + x, b = a + n, c = b + 1, d = a + 1; idx.set([a, b, d, b, c, d], k); k += 6; }
    this.gIndex = new THREE.BufferAttribute(idx, 1);
    this.waterMat = new THREE.MeshPhongMaterial({ color: '#3d5f6a', specular: '#ffcf9a', shininess: 60, transparent: true, opacity: 0.86 });
    this.lavaMat = new THREE.MeshLambertMaterial({ color: '#7a1c08', emissive: '#ff5a14', emissiveIntensity: 1.5, emissiveMap: T.dirtGlow || T.cobble });
    return (this._gm = mat);
  }
  chunkReady(cx, cz) { // every piece this chunk's ground (and its neighbours' first row) touches
    const f = (v, n) => Math.max(0, Math.min(n - 1, Math.floor(v / PS)));
    for (const x of [cx * CH - 1, cx * CH + CH + 1]) for (const z of [cz * CH - 1, cz * CH + CH + 1]) { const p = this.pieces.get(f(x, this.NP[0]) * 16 + f(z, this.NP[1])); if (!p || p.state < 1) return false; }
    const own = this.pieces.get(Math.floor(cx * CH / PS) * 16 + Math.floor(cz * CH / PS)); return !own || own.state === 3;
  }
  *buildChunk(c) {
    const { W, D, W1, H, paint, paint2, tint } = this, gm = this.groundMat(), n = CH + 1, x0 = c.cx * CH, z0 = c.cz * CH, wl = this.map.waterLevel;
    const cl = (v, m) => (v < 0 ? 0 : v > m ? m : v), at = (x, z) => cl(z, D) * W1 + cl(x, W);
    const pos = new Float32Array(n * n * 3), nor = new Int8Array(n * n * 4), A = new Uint8Array(n * n * 4), B = new Uint8Array(n * n * 4), Tn = new Uint8Array(n * n * 4); let lo = 1e9, hi = -1e9;
    for (let z = 0; z < n; z++) { for (let x = 0; x < n; x++) {
      const X = x0 + x, Z = z0 + z, i = at(X, Z), o = z * n + x, h = H[i]; pos[o * 3] = X; pos[o * 3 + 1] = h; pos[o * 3 + 2] = Z; if (h < lo) lo = h; if (h > hi) hi = h;
      const a = H[at(X - 1, Z)] - H[at(X + 1, Z)], b = H[at(X, Z - 1)] - H[at(X, Z + 1)], l = 127 / Math.hypot(a, 2, b); nor[o * 4] = a * l; nor[o * 4 + 1] = 2 * l; nor[o * 4 + 2] = b * l;
      A[o * 4] = 255 * (0.5 + 0.5 * Math.sin(X * 0.3 + Math.cos(Z * 0.22) * 2) * Math.cos(Z * 0.27)); A[o * 4 + 1] = paint[i * 3 + 1]; A[o * 4 + 2] = paint[i * 3]; A[o * 4 + 3] = paint[i * 3 + 2];
      B[o * 4] = paint2[i * 3]; B[o * 4 + 1] = paint2[i * 3 + 1]; B[o * 4 + 2] = paint2[i * 3 + 2]; Tn[o * 4] = tint[i * 3]; Tn[o * 4 + 1] = tint[i * 3 + 1]; Tn[o * 4 + 2] = tint[i * 3 + 2];
    } if (z % 12 === 11) yield; }
    const g = new THREE.BufferGeometry(); g.setIndex(this.gIndex); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('gA', new THREE.BufferAttribute(A, 4, true)); g.setAttribute('gB', new THREE.BufferAttribute(B, 4, true)); g.setAttribute('gT', new THREE.BufferAttribute(Tn, 4, true));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + 16, (lo + hi) / 2, z0 + 16), Math.hypot(16, 16, (hi - lo) / 2)); g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, lo, z0), new THREE.Vector3(x0 + CH, hi, z0 + CH));
    const ground = new THREE.Mesh(g, gm); ground.receiveShadow = true; c.meshes.push(ground); yield;
    if (lo < wl) { // water and lava: flat strips over the tiles that dip under the water line
      const run = { 0: [], 1: [] };
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
        const X = x0 + x, Z = z0 + z, kind = this.liquid[cl(Z, D - 1) * W + cl(X, W - 1)], i = z * n + x; if (kind > 1) continue;
        if (Math.min(pos[i * 3 + 1], pos[i * 3 + 4], pos[(i + n) * 3 + 1], pos[(i + n) * 3 + 4]) >= wl) continue;
        const r = run[kind], q = r[r.length - 1]; if (q && q[2] === Z && q[1] === X) q[1]++; else r.push([X, X + 1, Z]);
      }
      for (const k of [0, 1]) if (run[k].length) {
        const R = [], open = new Map(); for (const [a, b, z] of run[k]) { const s = open.get(a + ',' + b); if (s && s[3] === z) s[3]++; else { const q = [a, b, z, z + 1]; R.push(q); open.set(a + ',' + b, q); } } // stack equal strips
        const P = new Float32Array(R.length * 12), U = new Float32Array(R.length * 8), N = new Int8Array(R.length * 16), I = new Uint16Array(R.length * 6);
        R.forEach(([a, b, z, e], j) => { P.set([a, wl, z, a, wl, e, b, wl, e, b, wl, z], j * 12); U.set([a / 4, z / 4, a / 4, e / 4, b / 4, e / 4, b / 4, z / 4], j * 8); for (let q = 0; q < 4; q++) N[j * 16 + q * 4 + 1] = 127; I.set([0, 1, 2, 0, 2, 3].map((v) => v + j * 4), j * 6); });
        const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(P, 3)); wg.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); if (k) wg.setAttribute('uv', new THREE.BufferAttribute(U, 2)); wg.setIndex(new THREE.BufferAttribute(I, 1));
        c.meshes.push(new THREE.Mesh(wg, k ? this.lavaMat : this.waterMat));
      }
      yield;
    }
    const piece = this.pieces.get(Math.floor(x0 / PS) * 16 + Math.floor(z0 / PS)), inC = (x, z) => x >= x0 && z >= z0 && x < x0 + CH && z < z0 + CH;
    const glow = piece ? piece.glow.filter((s) => inC(s[0], s[2])) : [];
    // buildings: all of this chunk's walls and floors merged by material, and the same for upper floors and roofs
    const Bs = piece ? piece.buildings.filter((b) => inC(b.a, b.b)) : [], put = [], tot = [new Map(), new Map()];
    for (const b of Bs) {
      const gl = this.layoutBuilding(b, (batch, name, x, z, o) => {
        if (!this.parts[name]) return; const up = batch === 'upper' ? 1 : 0, f = this.flat(name); put.push([f, x, z, o, up, b._bid]);
        for (const q of f.parts) { const t = tot[up].get(q.mat) || { v: 0, i: 0 }; t.v += q.n; t.i += q.index ? q.index.length : q.n; tot[up].set(q.mat, t); }
      });
      for (const s of gl) glow.push([s[0], s[1], s[2], s[3], s[4], s[5] ? b._bid : 0]); yield;
    }
    for (const up of [0, 1]) for (const [mat, t] of tot[up]) { t.P = new Float32Array(t.v * 3); t.N = new Int8Array(t.v * 4); t.U = mat.map ? new Float32Array(t.v * 2) : null; t.I = new (t.v > 65535 ? Uint32Array : Uint16Array)(t.i); t.B = up ? new Uint16Array(t.v * 2) : null; t.vo = t.io = 0; }
    yield; let done = 0;
    for (const [f, x, z, o, up, bid] of put) {
      const c1 = Math.cos(o.rot || 0), s1 = Math.sin(o.rot || 0), sx = o.sx || 1, sy = o.sy || 1, sz = o.sz || 1, y = o.y || 0;
      for (const q of f.parts) {
        const t = tot[up].get(q.mat), v0 = t.vo, P = t.P, N = t.N;
        for (let i = 0; i < q.n; i++) {
          const lx = q.pos[i * 3] * sx, ly = q.pos[i * 3 + 1] * sy, lz = q.pos[i * 3 + 2] * sz, j = v0 + i; P[j * 3] = x + lx * c1 + lz * s1; P[j * 3 + 1] = y + ly; P[j * 3 + 2] = z - lx * s1 + lz * c1;
          const nx = q.nor[i * 4], nz = q.nor[i * 4 + 2]; N[j * 4] = nx * c1 + nz * s1; N[j * 4 + 1] = q.nor[i * 4 + 1]; N[j * 4 + 2] = -nx * s1 + nz * c1;
        }
        if (t.U && q.uv) t.U.set(q.uv, v0 * 2); if (t.B) t.B.fill(bid, v0 * 2, (v0 + q.n) * 2);
        const m = q.index ? q.index.length : q.n; if (q.index) for (let i = 0; i < m; i++) t.I[t.io + i] = q.index[i] + v0; else for (let i = 0; i < m; i++) t.I[t.io + i] = i + v0;
        t.vo += q.n; t.io += m; done += q.n;
      }
      if (done > 2500) { done = 0; yield; }
    }
    for (const up of [0, 1]) for (const [mat, t] of tot[up]) {
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(t.P, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(t.N, 4, true)); if (t.U) bg.setAttribute('uv', new THREE.BufferAttribute(t.U, 2)); if (t.B) bg.setAttribute('bId', new THREE.BufferAttribute(t.B, 2)); bg.setIndex(new THREE.BufferAttribute(t.I, 1)); bg.computeBoundingSphere();
      const mesh = new THREE.Mesh(bg, up ? this.roofMat(mat) : mat); mesh.castShadow = !mat.transparent; mesh.receiveShadow = true; if (up) { mesh.customDepthMaterial = this.roofDepth(); mesh.userData.roof = true; mesh.visible = !this.uAll.value; } c.meshes.push(mesh); yield;
    }
    if (glow.length) c.meshes.push(this.glowMesh(glow));
    for (const m of c.meshes) { m.matrixAutoUpdate = false; m.updateMatrixWorld(true); }
    c.next = c.meshes.slice(); // handed to the scene one at a time, so uploading them is spread over frames too
    while (c.next.length) { const m = c.next.shift(); this.root.add(m); yield 'frame'; }
    c.done = true; this.stats.chunks++;
  }
  roofMat(mat) { // hides one building's upper floors (the one you're in) without a mesh of its own
    this._rm = this._rm || new Map(); let m = this._rm.get(mat); if (m) return m; m = mat.clone(); m.userData = { hm: true };
    m.onBeforeCompile = (sh) => { sh.uniforms.uHide = this.uHide; sh.vertexShader = 'attribute vec2 bId;\nuniform float uHide;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif (abs(bId.x - uHide) < 0.5) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);'); };
    m.customProgramCacheKey = () => 'roof'; this._rm.set(mat, m); return m;
  }
  roofDepth() {
    if (this._rd) return this._rd; const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.onBeforeCompile = (sh) => { sh.uniforms.uHide = this.uHide; sh.vertexShader = 'attribute vec2 bId;\nuniform float uHide;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nif (abs(bId.x - uHide) < 0.5) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);'); };
    m.customProgramCacheKey = () => 'roofdepth'; return (this._rd = m);
  }
  glowMesh(spots) {
    if (!this._glow) this._glow = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color('#ffae52') }, uHide: this.uHide, uAll: this.uAll, uFog: this.uFog }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 gl3; uniform float uHide; uniform float uAll; uniform vec2 uFog; varying float vA; void main(){ vA = gl3.z > 0.5 && (uAll > 0.5 || abs(gl3.z - uHide) < 0.5) ? 0.0 : gl3.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vA *= 1.0 - smoothstep(uFog.x, uFog.y, -mv.z); gl_PointSize = gl3.x * (420.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(color, a * a * vA); }',
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots.flatMap((s) => [s[0], s[1], s[2]])), 3)); g.setAttribute('gl3', new THREE.BufferAttribute(new Float32Array(spots.flatMap((s) => [s[3], s[4], s[5]])), 3)); g.computeBoundingSphere(); g.boundingSphere.radius += 2;
    return new THREE.Points(g, this._glow);
  }
  dropChunk(c) { this.chunks.delete(c.key); c.dead = true; this.jobs = this.jobs.filter((j) => j.chunk !== c); for (const m of c.meshes) { this.root.remove(m); if (m.geometry.index === this.gIndex) m.geometry.setIndex(null); m.geometry.dispose(); } }
  setRoofsHidden(B, all = false) { this.uHide.value = B ? B._bid : -1; this.uAll.value = all ? 1 : 0; for (const c of this.chunks.values()) for (const m of c.meshes) if (m.userData.roof) m.visible = !all; }

  // ---------- called every frame
  update(me, frustum, shadowR, ms = 4) {
    const now = performance.now();
    if (!this.lastScan || now - this.lastScan > 200) { this.lastScan = now; this.scan(me); }
    this.work(ms, me); this.fillBatches(frustum, me, shadowR);
  }
  scan(me) { // what should be loaded from here?
    const dist = (x0, z0, s) => Math.hypot(Math.max(x0 - me.x, 0, me.x - x0 - s), Math.max(z0 - me.z, 0, me.z - z0 - s));
    const list = []; for (const d of this.def.values()) { const k = dist(d.cx * PS, d.cz * PS, PS); if (k < LOAD && !this.pieces.has(d.cx * 16 + d.cz)) list.push([k, d]); }
    list.sort((a, b) => a[0] - b[0]); for (const [k, d] of list) if ((this.fetching || 0) < 2 || k === 0) this.want1(d);
    for (const p of [...this.pieces.values()]) if (p.state === 3 && dist(p.x0, p.z0, PS) > UNLOAD) this.dropPiece(p);
    const R = this.loadFar + 10; let all = true; const a0 = Math.floor((me.x - R) / CH), a1 = Math.floor((me.x + R) / CH), b0 = Math.floor((me.z - R) / CH), b1 = Math.floor((me.z + R) / CH);
    for (let cz = b0; cz <= b1; cz++) for (let cx = a0; cx <= a1; cx++) {
      const key = (cx + 64) * 256 + cz + 64, old = this.chunks.get(key); if (old) { if (!old.done) all = false; continue; } if (dist(cx * CH, cz * CH, CH) > R) continue; all = false; if (!this.chunkReady(cx, cz)) continue;
      const c = { key, cx, cz, meshes: [], done: false }; this.chunks.set(key, c); this.jobs.push({ gen: this.buildChunk(c), x: cx * CH + 16, z: cz * CH + 16, chunk: c, what: 'chunk' });
    }
    this.landIn = all;
    for (const c of [...this.chunks.values()]) if (dist(c.cx * CH, c.cz * CH, CH) > R + 40) this.dropChunk(c);
  }
  settled(me) { // everything you could see from here is in
    for (const d of this.def.values()) { const x = Math.max(d.cx * PS - me.x, 0, me.x - d.cx * PS - PS), z = Math.max(d.cz * PS - me.z, 0, me.z - d.cz * PS - PS); if (Math.hypot(x, z) < this.loadFar + 12) { const p = this.pieces.get(d.cx * 16 + d.cz); if (!p || p.state < 3) return false; } }
    return this.chunks.size > 0 && ![...this.chunks.values()].some((c) => !c.done);
  }
  async settle(me, progress) { // load the land around a place and wait for it (start-up, waking up after dying)
    const t0 = performance.now(); let n = 0;
    while (performance.now() - t0 < 60000) { this.scan(me); this.work(30, me); if (this.settled(me)) return true; progress && progress(1 - 1 / (1 + ++n * 0.05)); await new Promise((r) => setTimeout(r, 4)); }
    return false;
  }

  // ---------- picking: the ground and walls by arithmetic, objects only near the ray
  pick(raycaster) {
    const { origin: o, direction: d } = raycaster.ray; let best = null, bd = this.far + 40;
    const g = this.pickGround(o, d, bd); if (g) { best = { ground: g }; bd = g.distanceTo(o); }
    for (const p of this.pieces.values()) for (const B of p.buildings || []) { if (Math.hypot(B.a - o.x, B.b - o.z) > 90) continue; const t = wallHit(B, o, d, bd); if (t < bd) { bd = t; best = { building: B, point: o.clone().addScaledVector(d, t) }; } }
    const v = _v, m4 = _m, hits = [], open = this.seeAt && raycaster.ray.distanceToPoint(this.seeAt) < 1.9 ? this.seeAt.distanceTo(o) - 1.2 : 0; // clicks go through a tree where it has opened up
    for (const c of this.visCells || []) {
      if (!raycaster.ray.intersectBox(c.box, v) || v.distanceTo(o) > bd) continue;
      for (const [name, e] of c.models) {
        if (!e.objs.length || name === 'dock' || name.startsWith('bridge:')) continue; const f = this.flat(name), k = this.pickMesh(name);
        for (let i = 0; i < e.objs.length; i++) {
          m4.fromArray(e.m, i * 16); _sp.copy(f.sph).applyMatrix4(m4); if (!raycaster.ray.intersectsSphere(_sp)) continue;
          for (const mesh of k) { mesh.matrixWorld.copy(m4); hits.length = 0; mesh.raycast(raycaster, hits); for (const h of hits) if (h.distance < bd && !(h.distance < open && f.h > 2.4 && !e.objs[i].skill && !e.objs[i].station)) { bd = h.distance; best = { object: e.objs[i], point: h.point.clone() }; } }
        }
      }
    }
    return best;
  }
  pickMesh(name) { this._pm = this._pm || {}; return this._pm[name] || (this._pm[name] = this.flat(name).parts.map((p, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1)); return new THREE.Mesh(g, _both); })); }
  pickGround(o, d, far) {
    let t0 = 0, t = Math.max(0, (o.y - 40) / -Math.min(d.y, -1e-4) * 0); const f = (k) => o.y + d.y * k - this.pickY(o.x + d.x * k, o.z + d.z * k);
    for (; t < far; t += 0.6) { if (f(t) < 0) { let a = t0, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (f(m) < 0) b = m; else a = m; } return new THREE.Vector3().copy(o).addScaledVector(d, b); } t0 = t; } return null;
  }
  pickY(x, z) { const i = Math.floor(z) * this.W + Math.floor(x), s = x >= 0 && z >= 0 && x < this.W && z < this.D ? this.grid.surfaceY[i] : NaN; return s === s ? s : this.heightAt(x, z); }
}
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _sp = new THREE.Sphere(), _both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

// Distance along a ray to a building's ground floor walls (the doorway is open).
function wallHit(B, o, d, far) {
  const y0 = MD.floorY(B) - 0.3, y1 = y0 + WALL_H + 0.3, T = 0.2, xa = B.a + 0.5, za = B.b + 0.5, xb = xa + B.w, zb = za + B.d; let best = Infinity;
  const slab = (x0, x1, z0, z1, ya, yb) => {
    let a = 0, b = far; for (const [q, r, lo, hi] of [[o.x, d.x, x0, x1], [o.y, d.y, ya, yb], [o.z, d.z, z0, z1]]) { if (Math.abs(r) < 1e-9) { if (q < lo || q > hi) return; continue; } let s = (lo - q) / r, e = (hi - q) / r; if (s > e) [s, e] = [e, s]; if (s > a) a = s; if (e < b) b = e; if (a > b) return; }
    if (a < best) best = a;
  };
  const [side, k] = B.door, dx = MD.sideModule(B, side, k);
  for (const s of MD.SIDES) {
    const h = s === 'N' || s === 'S', at = { N: za, S: zb, W: xa, E: xb }[s], lo = h ? xa : za, hi = h ? xb : zb, wall = (a, b, ya, yb) => (h ? slab(a, b, at - T, at + T, ya, yb) : slab(at - T, at + T, a, b, ya, yb));
    if (s !== side) wall(lo, hi, y0, y1); else { const c = h ? dx.x : dx.z; wall(lo, c - 0.55, y0, y1); wall(c + 0.55, hi, y0, y1); wall(c - 0.55, c + 0.55, y0 + 2.4, y1); }
  }
  return best;
}

// ---------- walking: path finding over the whole world's walkable tiles
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
let Q = null, PREV = null, SEEN = null, stamp = 0;
function buffers(n) { if (!Q || Q.length < n) { Q = new Int32Array(n); PREV = new Int32Array(n); SEEN = new Uint32Array(n); } if (++stamp > 4e9) { SEEN.fill(0); stamp = 1; } }
export function flood(g, from) { // every tile you can walk to from here
  const { W, D, blocked: B } = g, out = new Uint8Array(W * D); buffers(W * D); let n = 0; const s = from[1] * W + from[0]; if (B[s]) return out; Q[n++] = s; out[s] = 1;
  for (let i = 0; i < n; i++) { const c = Q[i], x = c % W, z = (c / W) | 0; for (let k = 0; k < 8; k++) { const nx = x + DX[k], nz = z + DZ[k]; if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue; const j = nz * W + nx; if (out[j] || B[j]) continue; if (k > 3 && (B[z * W + nx] || B[nz * W + x])) continue; out[j] = 1; Q[n++] = j; } }
  return out;
}
// Same rules and same tie-breaks as the editor's findPath (8 directions, no corner cutting), on flat arrays.
export function findPath(g, start, goal, maxNodes = 40000) {
  const [sx, sz] = start; if (goal(sx, sz)) return []; const { W, D, blocked: B } = g; if (sx < 0 || sz < 0 || sx >= W || sz >= D) return null; buffers(W * D);
  const s = sz * W + sx; let n = 0; Q[n++] = s; SEEN[s] = stamp; PREV[s] = -1;
  for (let i = 0; i < n && i < maxNodes; i++) {
    const c = Q[i], x = c % W, z = (c / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], nz = z + DZ[k]; if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue; const j = nz * W + nx;
      if (SEEN[j] === stamp || B[j]) continue; if (k > 3 && (B[z * W + nx] || B[nz * W + x])) continue;
      SEEN[j] = stamp; PREV[j] = c; if (goal(nx, nz)) { const out = []; for (let q = j; q !== s; q = PREV[q]) out.push([q % W, (q / W) | 0]); return out.reverse(); } Q[n++] = j;
    }
  }
  return null;
}
// A long walk to one tile: heads for the goal first (A*), so it looks at a corridor instead of the whole world.
let HP = null;
export function findLongPath(g, [sx, sz], [gx, gz]) {
  const { W, D, blocked: B } = g; if (sx === gx && sz === gz) return []; buffers(W * D); if (!HP || HP.length < W * D) HP = new Int32Array(W * D);
  const hu = (x, z) => { const a = Math.abs(x - gx), b = Math.abs(z - gz); return Math.max(a, b) * 10 + Math.min(a, b) * 0; }, buckets = []; let lo = 0; const push = (f, j) => { (buckets[f] = buckets[f] || []).push(j); if (f < lo) lo = f; };
  const s = sz * W + sx; SEEN[s] = stamp; PREV[s] = -1; HP[s] = 0; lo = hu(sx, sz); push(lo, s); const end = gz * W + gx;
  while (lo < buckets.length) {
    const b = buckets[lo]; if (!b || !b.length) { lo++; continue; } const c = b.pop(), x = c % W, z = (c / W) | 0; if (c === end) { const out = []; for (let q = c; q !== s; q = PREV[q]) out.push([q % W, (q / W) | 0]); return out.reverse(); }
    if (HP[c] + hu(x, z) < lo) continue; // reached more cheaply already
    for (let k = 0; k < 8; k++) { const nx = x + DX[k], nz = z + DZ[k]; if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue; const j = nz * W + nx; if (B[j] || (k > 3 && (B[z * W + nx] || B[nz * W + x]))) continue; const cost = HP[c] + 10; if (SEEN[j] === stamp && HP[j] <= cost) continue; SEEN[j] = stamp; HP[j] = cost; PREV[j] = c; push(cost + hu(nx, nz), j); }
  }
  return null;
}
export { CHARACTERS };
