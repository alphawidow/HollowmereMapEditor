// Hollowmere world builder: turns a map (see mapdata.js and map-format.md) into a three.js scene in the
// warm evening look of the town demo. Used by the map editor; the game can use it the same way.
import * as THREE from 'three';
import { GLTFLoader } from './addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from './addons/utils/SkeletonUtils.js';
import { mergeGeometries } from './addons/utils/BufferGeometryUtils.js';
import { MODELS, BY_MODEL, CHARACTERS, CHAR_BY_MODEL, BUILDING_KIT } from './catalog.js';
import * as MD from './mapdata.js';
export * from './mapdata.js';

const WALL_H = 3.12;
const STYLE = {
  stone: { wall: 'WallUnevenBrickStraight', door: 'WallUnevenBrickDoorRound', window: 'WallUnevenBrickWindowWideRound', corner: 'CornerExteriorWideWood', frame: 'WindowWideRound1', shutters: 'WindowShuttersWideRoundOpen', doorFrame: 'DoorFrameRoundBrick', leaf: 'Door1Round' },
  plaster: { wall: 'WallPlasterStraightBase', door: 'WallPlasterDoorFlat', window: 'WallPlasterWindowWideFlat', corner: 'CornerExteriorWood', frame: 'WindowWideFlat1', shutters: 'WindowShuttersWideFlatOpen', doorFrame: 'DoorFrameFlatWoodDark', leaf: 'Door1Flat' },
  timber: { wall: 'WallPlasterWoodGrid', door: 'WallPlasterDoorRound', window: 'WallPlasterWindowThinRound', corner: 'CornerExteriorWideWood', frame: 'WindowThinRound1', shutters: 'WindowShuttersThinRoundOpen', beam: 'WallBottomCover', leaf: 'Door1Round' }
};
const CORNER_ROT = { NW: -Math.PI / 2, NE: Math.PI, SW: 0, SE: Math.PI / 2 };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// Same picture file and wrapping = same texture, whichever model file it came with.
const mapKey = (t) => { const u = t.userData && t.userData.uri; return u ? [u, t.wrapS, t.wrapT, t.flipY, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation].join('|') : t.uuid; };
// Remember which picture file each texture of a loaded model came from.
export function tagTextureFiles(g, dir = '') {
  g.scene.traverse((o) => { const t = o.isMesh && o.material.map; if (!t) return; const as = g.parser.associations.get(t), ti = as && as.textures, j = g.parser.json; if (ti !== undefined && j.textures && j.textures[ti] && j.images) { const im = j.images[j.textures[ti].source]; if (im && im.uri) t.userData.uri = dir + im.uri; } });
}
export class World {
  constructor({ scene, renderer, assetBase = './', onProgress } = {}) {
    this.scene = scene; this.renderer = renderer; this.base = assetBase; this.onProgress = onProgress;
    this.M = {}; this.C = {}; this.T = {}; this.sizes = {}; this.parts = {};
    this.lamCache = new Map(); this.lamByLook = new Map();
    this.catalog = BY_MODEL;
    this.groups = new Map(); // model -> instanced group
    this.bmeshes = new Map(); // building -> { walls, upper, glow }
    this.actors = new Map(); // spawn -> actor
    this.pickables = [];
    this.glowPts = null;
    this.root = new THREE.Group(); scene.add(this.root);
  }

  // ---------- loading
  async load() {
    const manager = new THREE.LoadingManager();
    manager.onProgress = (url, done, total) => this.onProgress && this.onProgress(done, total);
    const gl = new GLTFLoader(manager), tl = new THREE.TextureLoader(manager), T = this.T, M = this.M, C = this.C;
    const files = new Map();
    for (const m of [...MODELS, ...BUILDING_KIT]) if (m.file) files.set(m.file, m.file);
    const byFile = {};
    const dirOf = (f) => f.replace(/[^/]*$/, '');
    await new Promise((resolve, reject) => {
      manager.onLoad = resolve; manager.onError = (url) => reject(new Error('Could not load ' + url));
      for (const f of files.keys()) gl.load(this.base + f.replace(/^\.\//, ''), (g) => { byFile[f] = g.scene; tagTextureFiles(g, dirOf(f)); });
      for (const c of CHARACTERS) gl.load(this.base + c.file.replace(/^\.\//, ''), (g) => { C[c.model] = g; });
      for (const n of ['cobble', 'grass', 'dirt', 'planks']) tl.load(this.base + 'assets/ground/' + n + '.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; T[n] = t; });
      tl.load(this.base + 'assets/tex/T_RoundTiles_Moss_D.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; T.moss = t; });
    });
    for (const m of [...MODELS, ...BUILDING_KIT]) if (m.file) M[m.model] = byFile[m.file];
    for (const m of MODELS) if (m.builtin) M[m.model] = this.makeBuiltin(m.builtin);
    for (const m of MODELS) this.prepModel(m.model);
  }
  texName(t) { return String((t.image && (t.image.src || t.image.currentSrc)) || t.name || '') + (t.userData && t.userData.uri || ''); }
  lambertOf(src) {
    let m = this.lamCache.get(src);
    const look = (src.map ? mapKey(src.map) : 'none') + '#' + (src.color ? src.color.getHexString() : 'fff') + (src.side || '') + (src.alphaTest || '') + (src.transparent ? 't' : '') + (/glass/i.test(src.name) ? 'g' : '') + (src.emissive && src.emissive.getHex() ? 'e' + src.emissive.getHexString() : '') +
      (src.visible === false ? 'inv' : '') + (src.vertexColors ? 'vc' : '') + (src.userData && src.userData.hm ? 'hm' + src.uuid : ''); // never share an invisible hit material with a real one
    if (!m) { m = this.lamByLook.get(look); if (m) this.lamCache.set(src, m); }
    if (!m) {
      if (src.userData && src.userData.hm) m = src;
      else {
        m = new THREE.MeshLambertMaterial({ map: src.map || null, color: src.color ? src.color.clone() : 0xffffff, transparent: src.transparent, opacity: src.opacity ?? 1, alphaTest: src.alphaTest, side: src.side, emissive: src.emissive ? src.emissive.clone() : 0x000000, emissiveIntensity: src.emissiveIntensity ?? 1, depthWrite: src.depthWrite ?? true });
        if (m.map) m.map.anisotropy = 4;
        if (/glass/i.test(src.name)) { m.color.set('#ffb24d'); m.map = null; m.emissive.set('#ff9a2e'); m.emissiveIntensity = 1.3; }
        if (m.map && this.T.moss && /RoundTiles/.test(this.texName(m.map))) m.map = this.T.moss;
        m.userData.hm = true;
      }
      this.lamCache.set(src, m); this.lamByLook.set(look, m);
    }
    return m;
  }
  // Model -> list of { geo, mat, local } for instancing, plus its footprint at scale 1.
  prepModel(name) {
    if (this.parts[name]) return this.parts[name];
    const root = this.M[name]; if (!root) return null;
    root.updateMatrixWorld(true);
    const list = [];
    root.traverse((o) => { if (!o.isMesh) return; if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); list.push({ geo: o.geometry, mat: this.lambertOf(o.material), local: o.matrixWorld.clone() }); });
    const box = new THREE.Box3().setFromObject(root);
    this.sizes[name] = { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, h: box.max.y };
    return (this.parts[name] = list);
  }
  makeBuiltin(kind) {
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
    const wood = new THREE.MeshLambertMaterial({ color: '#3a2a1c' }); wood.userData.hm = true;
    const lampCore = new THREE.MeshLambertMaterial({ color: '#ffd38a', emissive: '#ffb04a', emissiveIntensity: 1.6 }); lampCore.userData.hm = true;
    const lantern = (x, y, z) => { add(new THREE.BoxGeometry(0.22, 0.3, 0.22), wood, x, y, z); add(new THREE.BoxGeometry(0.235, 0.2, 0.235), lampCore, x, y, z); add(new THREE.ConeGeometry(0.17, 0.14, 4), wood, x, y + 0.21, z, Math.PI / 4); };
    if (kind === 'lamp_post') { add(new THREE.CylinderGeometry(0.07, 0.09, 2.8, 6), wood, 0, 1.4, 0); add(new THREE.BoxGeometry(0.5, 0.06, 0.06), wood, 0.22, 2.7, 0); lantern(0.44, 2.45, 0); g.userData.glow = [[0.44, 2.45, 0, 1.6, 0.9]]; }
    if (kind === 'lantern') { lantern(0, 0, 0); add(new THREE.BoxGeometry(0.05, 0.05, 0.35), wood, 0, 0.18, -0.17); g.userData.glow = [[0, 0, 0, 1.6, 0.9]]; }
    if (kind === 'dock') {
      const planks = this.T.planks.clone(); planks.needsUpdate = true; planks.repeat.set(1, 1);
      const pm = new THREE.MeshLambertMaterial({ map: planks }); pm.userData.hm = true;
      const post = new THREE.MeshLambertMaterial({ map: this.T.planks, color: '#9c8a74' }); post.userData.hm = true;
      add(new THREE.BoxGeometry(2, 0.16, 2), pm, 0, -0.08, 0);
      for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) add(new THREE.CylinderGeometry(0.11, 0.12, 1.6, 6), post, x, -0.8, z);
    }
    if (kind === 'fishing_spot') {
      const rm = new THREE.MeshBasicMaterial({ color: '#dff3ff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }); rm.userData.hm = true;
      for (const [r, y] of [[0.35, 0.02], [0.7, 0.015]]) { const m = add(new THREE.RingGeometry(r - 0.06, r, 20), rm, 0, y, 0); m.rotation.x = -Math.PI / 2; }
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.3, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.material.userData.hm = true; g.add(hit);
    }
    return g;
  }

  // ---------- set up a map
  setMap(map) {
    this.map = map;
    for (const c of [...this.root.children]) this.root.remove(c);
    this.groups.clear(); this.bmeshes.clear(); this.actors.clear(); this.pickables = [];
    this.grid = MD.computeBlocked(map, this);
    this.buildGround();
    for (const B of map.buildings) this.addBuilding(B);
    for (const o of map.objects) this.addObject(o, true);
    for (const g of this.groups.values()) this.commitGroup(g);
    for (const s of map.spawns) this.addSpawn(s);
    this.refreshGlow();
  }
  recomputeBlocked() { this.grid = MD.computeBlocked(this.map, this); return this.grid; }

  // ---------- ground
  buildGround() {
    const map = this.map, W = map.width, D = map.depth, W1 = W + 1, n = W1 * (D + 1);
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), sand = new Float32Array(n), uvo = new Float32Array(n * 2);
    for (let z = 0; z <= D; z++) for (let x = 0; x <= W; x++) {
      const i = z * W1 + x; pos[i * 3] = x; pos[i * 3 + 2] = z; uv[i * 2] = x / 2.2; uv[i * 2 + 1] = z / 2.2; uvo[i * 2] = x / W; uvo[i * 2 + 1] = 1 - z / D;
      col[i * 3] = 0.5 + 0.5 * Math.sin(x * 0.3 + Math.cos(z * 0.22) * 2) * Math.cos(z * 0.27);
    }
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(W * D * 6);
    let k = 0;
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { const a = z * W1 + x, b = a + W1, c = b + 1, d = a + 1; idx.set([a, b, d, b, c, d], k); k += 6; }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('sandW', new THREE.BufferAttribute(sand, 1));
    this.overlayUV = new THREE.BufferAttribute(uvo, 2);
    const mat = new THREE.MeshLambertMaterial({ map: this.T.grass, vertexColors: true });
    const T = this.T;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.cobbleMap = { value: T.cobble }; sh.uniforms.dirtMap = { value: T.dirt };
      sh.vertexShader = 'attribute float sandW;\nvarying float vSand;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSand = sandW;');
      sh.fragmentShader = 'uniform sampler2D cobbleMap;\nuniform sampler2D dirtMap;\nvarying float vSand;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `
          vec3 gC = texture2D(map, vMapUv).rgb * mix(0.82, 1.12, vColor.r);
          vec3 dC = texture2D(dirtMap, vMapUv * 1.3).rgb;
          vec3 sC = dC * vec3(1.55, 1.38, 1.05) + vec3(0.06, 0.05, 0.02);
          vec3 cC = texture2D(cobbleMap, vMapUv * 1.1).rgb;
          vec3 groundC = mix(gC, sC, vSand);
          groundC = mix(groundC, dC, vColor.b);
          groundC = mix(groundC, cC, vColor.g);
          diffuseColor.rgb *= groundC;`)
        .replace('#include <color_fragment>', '');
    };
    this.ground = new THREE.Mesh(geo, mat); this.ground.receiveShadow = true; this.root.add(this.ground);
    this.updateGround();
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W + 160, D + 160), new THREE.MeshPhongMaterial({ color: '#3d5f6a', specular: '#ffcf9a', shininess: 60, transparent: true, opacity: 0.86 }));
    water.rotation.x = -Math.PI / 2; water.position.set(W / 2, map.waterLevel, D / 2); this.water = water; this.root.add(water);
    // dark land beyond the map edge, under the water
    const under = new THREE.Mesh(new THREE.PlaneGeometry(W + 160, D + 160), new THREE.MeshLambertMaterial({ color: '#2a2a1e' }));
    under.rotation.x = -Math.PI / 2; under.position.set(W / 2, Math.min(map.waterLevel - 1.2, -1.6), D / 2); this.root.add(under);
  }
  // Refresh ground heights and paint. Pass a box (corner coords) to limit the work.
  updateGround(x0 = 0, z0 = 0, x1 = this.map.width, z1 = this.map.depth) {
    const map = this.map, W1 = map.width + 1, g = this.ground.geometry;
    const pos = g.attributes.position.array, col = g.attributes.color.array, sand = g.attributes.sandW.array, h = map.heights, p = map.paint;
    x0 = Math.max(0, x0 | 0); z0 = Math.max(0, z0 | 0); x1 = Math.min(map.width, Math.ceil(x1)); z1 = Math.min(map.depth, Math.ceil(z1));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * W1 + x; pos[i * 3 + 1] = h[i]; col[i * 3 + 1] = p[i * 3 + 1] / 255; col[i * 3 + 2] = p[i * 3] / 255; sand[i] = p[i * 3 + 2] / 255;
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.sandW.needsUpdate = true;
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
  }

  // ---------- objects (one instanced batch per model)
  objMatrix(o, m = new THREE.Matrix4()) {
    const cat = this.catalog[o.model] || {};
    const y = MD.objectBaseY(this.map, o, cat, this.grid) + (o.yOffset ?? cat.yOffset ?? 0) - (cat.surface ? 0 : 0.02);
    const s = Array.isArray(o.scale) ? o.scale : [o.scale ?? 1, o.scale ?? 1, o.scale ?? 1];
    return m.compose(new THREE.Vector3(o.x, y, o.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot || 0), new THREE.Vector3(...s));
  }
  groupFor(model) {
    let g = this.groups.get(model);
    if (!g) { g = { model, parts: this.prepModel(model) || [], objs: [], ims: [], cap: 0, dirty: true }; this.groups.set(model, g); }
    return g;
  }
  addObject(o, defer = false) {
    if (!this.M[o.model]) { console.warn('Unknown model', o.model); return; }
    const g = this.groupFor(o.model); o._g = g; o._slot = g.objs.length; g.objs.push(o); g.dirty = true;
    if (!defer) this.commitGroup(g);
  }
  removeObject(o) {
    const g = o._g; if (!g) return;
    const last = g.objs.pop(); if (last !== o) { g.objs[o._slot] = last; last._slot = o._slot; }
    o._g = null; this.commitGroup(g, true);
  }
  updateObject(o) { if (!o._g) return this.addObject(o); this.setInst(o._g, o._slot, this.objMatrix(o)); this.flagGroup(o._g); }
  setInst(g, slot, m) { const t = new THREE.Matrix4(); for (const im of g.ims) im.setMatrixAt(slot, t.multiplyMatrices(m, im.userData.local)); }
  flagGroup(g) { for (const im of g.ims) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.computeBoundingBox(); } }
  commitGroup(g, shrink = false) {
    const n = g.objs.length;
    if (n > g.cap || (shrink && n < g.cap / 4)) {
      for (const im of g.ims) { this.root.remove(im); const i = this.pickables.indexOf(im); if (i >= 0) this.pickables.splice(i, 1); im.dispose(); }
      g.cap = Math.max(8, Math.ceil(n * 1.5));
      g.ims = g.parts.map((p) => {
        const im = new THREE.InstancedMesh(p.geo, p.mat, g.cap); im.userData.local = p.local; im.userData.group = g;
        im.castShadow = !p.mat.transparent; im.receiveShadow = true; im.frustumCulled = true;
        this.root.add(im); this.pickables.push(im); return im;
      });
    }
    for (const im of g.ims) im.count = n;
    const m = new THREE.Matrix4();
    g.objs.forEach((o, i) => this.setInst(g, i, this.objMatrix(o, m)));
    this.flagGroup(g); g.dirty = false;
  }
  refreshAllObjects() { for (const g of this.groups.values()) this.commitGroup(g); }

  // ---------- buildings
  // Where every wall, window, door, floor and roof piece of a building goes. Calls add(batch, model, x, z, { rot, y, sx, sy, sz }, isDoor)
  // for each one (batch: 'solid' ground floor walls, 'upper' upstairs and roof, 'floors') and returns the lit spots.
  layoutBuilding(B, addPiece) {
    const solid = 'solid', upper = 'upper', floors = 'floors', glow = [], fy = MD.floorY(B), nF = B.floors || 1; let doorPiece = false;
    const add = (batch, name, x, z, o = {}, door = doorPiece) => addPiece(batch, name, x, z, o, door);
    const onWall = (batch, name, m, lx, y, lz, turn = 0, door = doorPiece) => { const c = Math.cos(m.rot), s = Math.sin(m.rot); add(batch, name, m.x + lx * c + lz * s, m.z - lx * s + lz * c, { rot: m.rot + turn, y }, door); };
    const isWin = (side, k) => (B.windows || []).some(([s, kk]) => s === side && kk === k);
    for (let f = 0; f < nF; f++) {
      const S = STYLE[f === 0 ? B.style : (B.upper || B.style)] || STYLE.stone, batch = f === 0 ? solid : upper;
      const y = fy - 0.02 + f * WALL_H, out = f > 0 && B.jetty ? 0.3 : 0;
      for (const side of MD.SIDES) {
        const n = MD.modulesOn(B, side); let lastShut = -9;
        // Wide shutters reach 1.24 m each side of a 2 m module: skip them next to a corner post or a shuttered neighbour (they pushed through, Warren 2026-12-27).
        const wideShut = !/Thin/.test(S.shutters);
        for (let k = 0; k < n; k++) {
          const m = MD.sideModule(B, side, k), door = f === 0 && B.door[0] === side && B.door[1] === k;
          const win = !door && (f === 0 ? isWin(side, k) : (k + (side === 'N' || side === 'E' ? 0 : 1) + f) % 2 === 0 || n === 1);
          onWall(batch, door ? S.door : win ? S.window : S.wall, m, 0, y, out, 0, door);
          if (S.beam && !door) onWall(batch, S.beam, m, 0, y + 0.02, out);
          if (win) { onWall(batch, S.frame, m, 0, y, out); if ((k + f + side.charCodeAt(0)) % 3 !== 0 && !(wideShut && (k === 0 || k === n - 1 || lastShut === k - 1))) { onWall(batch, S.shutters, m, 0, y, out); lastShut = k; } glow.push([m.x + Math.sin(m.rot) * (0.5 + out), y + 1.85, m.z + Math.cos(m.rot) * (0.5 + out), 1.5, 0.35, f ? B : null]); }
          if (door) {
            doorPiece = true;
            if (S.doorFrame) onWall(batch, S.doorFrame, m, 0, y, 0.02);
            onWall(batch, S.leaf, m, -0.55, y, -0.32, Math.PI / 2);
            const lx = m.x + Math.cos(m.rot) * 0.95 + Math.sin(m.rot) * 0.35, lz = m.z - Math.sin(m.rot) * 0.95 + Math.cos(m.rot) * 0.35;
            add(batch, 'lantern', lx, lz, { y: fy + 2.35, rot: m.rot }); glow.push([lx, fy + 2.35, lz, 1.6, 0.9]);
            doorPiece = false;
          }
        }
      }
      const cornerPiece = B.quoins ? 'CornerExteriorBrick' : S.corner;
      for (const [key, cx, cz] of [['NW', 0, 0], ['NE', B.w, 0], ['SW', 0, B.d], ['SE', B.w, B.d]]) add(batch, cornerPiece, B.a + 0.5 + cx + out * (cx ? 1 : -1), B.b + 0.5 + cz + out * (cz ? 1 : -1), { y, rot: CORNER_ROT[key] });
    }
    for (let z = 0; z < B.d / 2; z++) for (let x = 0; x < B.w / 2; x++) add(floors, B.floor || 'FloorWoodDark', B.a + 1.5 + 2 * x, B.b + 1.5 + 2 * z, { y: fy - 0.005 });
    const cx = B.a + 0.5 + B.w / 2, cz = B.b + 0.5 + B.d / 2, top = fy + WALL_H * nF - 0.04, jet = nF > 1 && B.jetty ? 0.3 : 0;
    const turned = B.w > B.d, rw = Math.min(B.w, B.d), rd = Math.max(B.w, B.d);
    if (!turned) {
      add(upper, 'RoofRoundTiles' + rw + 'x' + rd, cx, cz, { y: top, sx: 1 + jet / B.w * 2, sy: 1, sz: 1 + jet / B.d * 2 });
      add(upper, 'RoofFrontBrick' + B.w, cx, B.b + 0.5 - jet, { y: top, rot: Math.PI }); add(upper, 'RoofFrontBrick' + B.w, cx, B.b + 0.5 + B.d + jet, { y: top });
    } else {
      add(upper, 'RoofRoundTiles' + rw + 'x' + rd, cx, cz, { y: top, rot: Math.PI / 2, sx: 1 + jet / B.d * 2, sy: 1, sz: 1 + jet / B.w * 2 });
      add(upper, 'RoofFrontBrick' + B.d, B.a + 0.5 - jet, cz, { y: top, rot: -Math.PI / 2 }); add(upper, 'RoofFrontBrick' + B.d, B.a + 0.5 + B.w + jet, cz, { y: top, rot: Math.PI / 2 });
    }
    if (B.chimney) { const hx = cx + B.chimney[0] * (B.w / 2 - (turned ? 1.5 : 1.2)), hz = cz + B.chimney[1] * (B.d / 2 - (turned ? 1.2 : 1.5)); add(upper, 'PropChimney', hx, hz, { y: top + 1.2 }); }
    if (nF > 1 && B.jetty) for (const side of MD.SIDES) for (let k = 0; k < MD.modulesOn(B, side); k++) { if (B.door[0] === side && B.door[1] === k) continue; onWall(upper, 'PropSupport', MD.sideModule(B, side, k), 0, fy + WALL_H - 2.95, -0.1, Math.PI); }
    return glow;
  }
  addBuilding(B) {
    this.removeBuilding(B);
    const batches = { solid: new Map(), upper: new Map(), floors: new Map() };
    const pieces = [];
    const add = (bk, name, x, z, { rot = 0, y = 0, sx, sy, sz } = {}, doorPiece = false) => {
      const batch = batches[bk], src = this.M[name]; if (!src) return;
      const o = src.clone(); if (sx) o.scale.set(sx, sy, sz); o.rotation.y = rot; o.position.set(x, y, z); o.updateMatrixWorld(true);
      pieces.push({ name, o, door: doorPiece });
      o.traverse((m) => {
        if (!m.isMesh) return; const mat = this.lambertOf(m.material); let g = m.geometry.clone(); if (g.index) g = g.toNonIndexed();
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.applyMatrix4(m.matrixWorld); if (!batch.has(mat)) batch.set(mat, []); batch.get(mat).push(g);
      });
    };
    const glow = this.layoutBuilding(B, add);
    const flush = (batch, cast = true) => [...batch].map(([mat, geos]) => { const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.userData.building = B; this.root.add(mesh); this.pickables.push(mesh); return mesh; });
    const rec = { walls: flush(batches.solid), upper: flush(batches.upper), floors: flush(batches.floors, false), glow, doorHits: this.doorPieceHits(B, pieces) };
    for (const m of rec.upper) m.userData.roof = true;
    this.bmeshes.set(B, rec);
  }
  // Door clearance: a box in the door opening (door width and head height, 1 m deep on both sides of the
  // wall). Returns the names of building pieces that reach into it (a beam or brace across the doorway).
  doorBox(B) {
    const m = MD.sideModule(B, B.door[0], B.door[1]), c = Math.cos(m.rot), s = Math.sin(m.rot), fy = MD.floorY(B);
    const toLocal = (x, z) => { const dx = x - m.x, dz = z - m.z; return [dx * c - dz * s, dx * s + dz * c]; };
    return { m, toLocal, y0: fy + 0.08, y1: fy + 2.05, half: 0.5, depth: 1.0 };
  }
  doorPieceHits(B, pieces) {
    const box = this.doorBox(B), v = new THREE.Vector3(), hits = new Set();
    for (const p of pieces) {
      if (p.door) continue;
      p.o.traverse((mesh) => {
        if (!mesh.isMesh || hits.has(p.name)) return;
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          if (v.y <= box.y0 || v.y >= box.y1) continue;
          const [lx, lz] = box.toLocal(v.x, v.z);
          if (Math.abs(lx) < box.half && Math.abs(lz) < box.depth) { hits.add(p.name); return; }
        }
      });
    }
    return [...hits];
  }
  // Objects whose shape reaches into a door opening.
  doorObjectHits(B) {
    const box = this.doorBox(B), out = [];
    for (const o of this.map.objects) {
      const size = this.sizes[o.model]; if (!size) continue;
      const cat = this.catalog[o.model] || {};
      if (Math.hypot(o.x - box.m.x, o.z - box.m.z) > 4) continue;
      const pts = MD.objectCorners(o, size).map(([x, z]) => box.toLocal(x, z));
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      if (Math.max(...xs) <= -box.half || Math.min(...xs) >= box.half || Math.max(...zs) <= -box.depth || Math.min(...zs) >= box.depth) continue;
      const sy = Array.isArray(o.scale) ? o.scale[1] : (o.scale ?? 1), y0 = MD.objectBaseY(this.map, o, cat, this.grid) + (o.yOffset ?? cat.yOffset ?? 0), y1 = y0 + size.h * sy;
      if (y1 <= box.y0 || y0 >= box.y1 || size.h * sy < 0.06) continue;
      out.push(o);
    }
    return out;
  }
  removeBuilding(B) {
    const rec = this.bmeshes.get(B); if (!rec) return;
    for (const m of [...rec.walls, ...rec.upper, ...rec.floors]) { this.root.remove(m); m.geometry.dispose(); const i = this.pickables.indexOf(m); if (i >= 0) this.pickables.splice(i, 1); }
    this.bmeshes.delete(B);
  }
  setRoofsHidden(B, all = false) { // B: the building you're in; all: every roof and upper floor off
    for (const [b, rec] of this.bmeshes) for (const m of rec.upper) m.visible = !all && b !== B;
    this._roofs = [B, all]; this.dimUpperGlow();
  }
  dimUpperGlow() { // upstairs windows don't shine while their wall is hidden
    if (!this.glowPts || !this._roofs) return; const [B, all] = this._roofs, al = this.glowPts.geometry.attributes.alpha;
    this.glowSpots.forEach((s, i) => { if (s[5]) al.array[i] = all || s[5] === B ? 0 : s[4]; }); al.needsUpdate = true;
  }

  // ---------- spawns (characters stand in their idle pose)
  makeActor(model, { animate = false } = {}) {
    const info = CHAR_BY_MODEL[model], src = this.C[model]; if (!src) return null;
    const root = cloneSkinned(src.scene), pal = info.palette || {}, parts = [];
    root.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
    const geos = parts.map((o) => {
      let g = o.geometry.clone(); if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
      const col = new THREE.Color(pal[o.material.name] || ('#' + o.material.color.getHexString())).convertSRGBToLinear();
      const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
    });
    if (!this.personMat) this.personMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const one = new THREE.SkinnedMesh(mergeGeometries(geos, false), this.personMat); one.castShadow = true; one.frustumCulled = false;
    parts[0].parent.add(one); one.bind(parts[0].skeleton, parts[0].bindMatrix); for (const o of parts) o.parent.remove(o);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root), s = info.height / Math.max(0.01, box.max.y - box.min.y);
    const holder = new THREE.Group(); root.scale.multiplyScalar(s); root.position.y = -box.min.y * s; holder.add(root);
    const mixer = new THREE.AnimationMixer(root), acts = {};
    for (const clip of src.animations) acts[clip.name.split('|').pop().replace(/^(Man_|Female_|Skeleton_)/, '')] = mixer.clipAction(clip);
    const a = { root: holder, mixer, acts, cur: null };
    a.play = (name, speed = 1) => { const nx = acts[name] || acts[name === 'Walk' ? 'Running' : name]; if (!nx || a.cur === nx) { if (nx) nx.timeScale = speed; return; } nx.reset(); nx.timeScale = speed; nx.play(); if (a.cur) nx.crossFadeFrom(a.cur, 0.18, false); a.cur = nx; };
    a.play('Idle'); mixer.update(animate ? 0.01 : 0.4);
    return a;
  }
  addSpawn(s) {
    this.removeSpawn(s);
    const a = this.makeActor(s.model); if (!a) return;
    a.root.position.set(s.x + 0.5, MD.walkY(this.map, this.grid, s.x + 0.5, s.z + 0.5), s.z + 0.5);
    a.root.rotation.y = s.facing || 0;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.9, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.95; hit.userData.spawn = s; a.root.add(hit); this.pickables.push(hit); a.hit = hit;
    this.root.add(a.root); this.actors.set(s, a);
  }
  removeSpawn(s) { const a = this.actors.get(s); if (!a) return; this.root.remove(a.root); const i = this.pickables.indexOf(a.hit); if (i >= 0) this.pickables.splice(i, 1); this.actors.delete(s); }
  updateSpawn(s) { const a = this.actors.get(s); if (!a) return this.addSpawn(s); a.root.position.set(s.x + 0.5, MD.walkY(this.map, this.grid, s.x + 0.5, s.z + 0.5), s.z + 0.5); a.root.rotation.y = s.facing || 0; }

  // ---------- evening glow: windows, door lanterns, lamp posts, campfires
  refreshGlow() {
    const spots = [];
    for (const rec of this.bmeshes.values()) spots.push(...rec.glow);
    for (const o of this.map.objects) {
      const cat = this.catalog[o.model]; const list = (this.M[o.model] && this.M[o.model].userData.glow) || (cat && cat.glow ? [cat.glow] : null);
      if (!list) continue; const m = this.objMatrix(o);
      for (const [x, y, z, size, alpha] of list) { const v = new THREE.Vector3(x, y, z).applyMatrix4(m); spots.push([v.x, v.y, v.z, size, alpha]); }
    }
    if (this.glowPts) { this.root.remove(this.glowPts); this.glowPts.geometry.dispose(); this.glowPts = null; }
    if (!spots.length) return;
    const geo = new THREE.BufferGeometry(), n = spots.length;
    const p = new Float32Array(n * 3), sz = new Float32Array(n), al = new Float32Array(n);
    spots.forEach(([x, y, z, s, a], i) => { p.set([x, y, z], i * 3); sz[i] = s; al[i] = a; });
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('size', new THREE.BufferAttribute(sz, 1)); geo.setAttribute('alpha', new THREE.BufferAttribute(al, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color('#ffae52') } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size; attribute float alpha; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * (420.0 / -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(color, a * a * vA); }'
    });
    this.glowPts = new THREE.Points(geo, mat); this.glowPts.frustumCulled = false; this.root.add(this.glowPts); this.glowSpots = spots; this.dimUpperGlow();
  }

  // ---------- picking
  // Returns { object } | { building } | { spawn } | { ground: Vector3 } | null
  pick(raycaster, { roofsAsGround = false } = {}) {
    const hits = raycaster.intersectObjects([...this.pickables, this.ground], false);
    for (const h of hits) {
      if (!h.object.visible) continue;
      if (h.object === this.ground) return { ground: h.point };
      if (h.object.userData.spawn) return { spawn: h.object.userData.spawn, point: h.point };
      if (h.object.userData.building) { if (roofsAsGround && h.object.userData.roof) continue; return { building: h.object.userData.building, point: h.point }; }
      const g = h.object.userData.group; if (g && h.instanceId !== undefined && g.objs[h.instanceId]) return { object: g.objs[h.instanceId], point: h.point };
    }
    return null;
  }
}

// Evening lights and sky like the town demo. Returns { sun, hemi, setBright(on), follow(target) }.
export function eveningLights(scene, renderer) {
  const SKY = new THREE.Color('#c9a07c');
  scene.background = SKY.clone(); scene.fog = new THREE.Fog(SKY, 30, 90);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const hemi = new THREE.HemisphereLight('#f6d9bd', '#3a2e2a', 1.0), sun = new THREE.DirectionalLight('#ffc591', 2.0);
  const OFF = [-18, 13, 7];
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 90 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun, sun.target);
  return {
    sun, hemi,
    setBright(on) { hemi.intensity = on ? 1.9 : 1.0; sun.intensity = on ? 2.4 : 2.0; renderer.toneMappingExposure = on ? 1.15 : 0.95; },
    follow(t, span = 22) {
      const k = span / 22; sun.position.set(t.x + OFF[0] * k, OFF[1] * k + t.y, t.z + OFF[2] * k); sun.target.position.copy(t);
      const c = sun.shadow.camera; if (c.right !== span) { Object.assign(c, { left: -span, right: span, top: span, bottom: -span, far: 90 * k }); c.updateProjectionMatrix(); }
    }
  };
}
export { THREE };
