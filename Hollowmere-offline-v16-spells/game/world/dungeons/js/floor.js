// One dungeon floor, drawn. Built from tile rows (world/dungeons/<id>.json), but nothing in it looks like tiles: the open
// tiles are blurred into a soft shape, the walls follow its outline, and torchlight is worked out once per floor and
// painted into the corners of every triangle. So a floor costs a handful of draw calls and no lamps at all.
//
// It answers the same questions as the big world (GameWorld in slice/game/js/stream.js), so the game can walk, click and
// draw in here without knowing the difference: grid, reach, heightAt, walkY, pick, update, settle and a few that do nothing.
import * as THREE from 'three';
import { KIT, build as buildPiece, held as onePiece, tilesOf } from '../../../slice/models/dungeons/kit.js';
import { sliceMaterial } from '../../../slice/models/js/slice-models.js';
import { flood } from '../../../slice/game/js/stream.js';
import { CAM } from '../../../slice/game/js/view.js';

const R = 3, ISO = 0.45, WALL = 2.3, CHUNK = 20, STEP = 0.35, DEEP = 0.62, SEA = -0.24; // DEEP: how far the ground drops under water, SEA: where its surface is
// how each kind of dungeon feels; add one per look
export const LOOKS = {
  barrow: {
    back: '#000000', ambient: [0.25, 0.215, 0.215], wallTint: [0.92, 0.88, 0.84], cap: [0.15, 0.115, 0.09], hemi: ['#ffeeda', '#8f8078', 1.75], sun: ['#ffd9ae', 1.05], exposure: 1.0,
    fire: [1.42, 0.84, 0.40], day: [1.05, 1.15, 1.3], cold: [0.42, 0.95, 0.86],
  },
  grotto: { // sea-worn rock and lamplight, with evening sky and green water where the sea gets in
    back: '#000000', ambient: [0.25, 0.225, 0.225], wallTint: [0.60, 0.53, 0.47], cap: [0.13, 0.112, 0.10], hemi: ['#ffeeda', '#8a807c', 1.75], sun: ['#ffd9ae', 1.05], exposure: 1.0, wall: 'T_Plaster_D', rough: 2.2,
    fire: [1.45, 0.90, 0.42], day: [1.35, 1.0, 0.85], cold: [0.36, 0.80, 0.78], water: [0.085, 0.20, 0.205],
  },
};
const LAMPS = { brazier: [1.35, 8.5, 1.0], torch: [1.9, 7, 0.75], candle_group: [0.45, 4, 0.5], lantern: [1.75, 8, 0.95], wall_lantern: [1.75, 7, 0.75], false_light: [1.95, 10, 1.15], chart_table: [1.15, 4, 0.4] }; // height, reach, strength
const FLAME = { fire: ['#ffd27a', '#ff6a1c'], cold: ['#d6fff2', '#39b59a'] };

// ---------- helpers
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise(x, y) { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash2(a, b) * (1 - s) + hash2(a + 1, b) * s) * (1 - t) + (hash2(a, b + 1) * (1 - s) + hash2(a + 1, b + 1) * s) * t; }

const uSee = { value: new THREE.Vector4(0, 0, 1, -1) }, uTime = { value: 0 }, uPx = { value: 400 };
// Lambert with the baked light added: aT is torchlight, which breathes a little. see = opens up where it would hide you.
function baked(mat, { see = false, ground = null } = {}) {
  mat.userData.hm = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; if (see) sh.uniforms.uSee = uSee; if (ground) sh.uniforms.dirtMap = { value: ground };
    sh.vertexShader = 'attribute vec3 aT;\nuniform float uTime;\nvarying float vWy;\n' + (ground ? 'attribute float aD;\nvarying float vD;\n' : '') + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvWy = position.y;\nvColor.rgb += aT * (0.95 + 0.05 * sin(uTime * 7.0 + position.x * 0.35) + 0.04 * sin(uTime * 11.3 + position.z * 0.3));' + (ground ? '\nvD = aD;' : ''));
    let f = sh.fragmentShader; if (ground) f = 'uniform sampler2D dirtMap;\nvarying float vD;\n' + f.replace('#include <map_fragment>', 'vec3 cC = texture2D(map, vMapUv).rgb * 0.92; vec3 dC = texture2D(dirtMap, vMapUv * 0.8).rgb * vec3(0.80, 0.82, 0.86) + vec3(0.02); float hC = dot(cC, vec3(0.6)); diffuseColor.rgb *= mix(cC, dC, smoothstep(0.35, 0.65, vD + (0.42 - hC) * 0.5));');
    if (see) f = 'uniform vec4 uSee;\nvarying float vWy;\n' + f.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vViewPosition.z < uSee.w && vWy > 0.9) { vec2 sd = (gl_FragCoord.xy - uSee.xy) / uSee.z; float sr = dot(sd, sd); if (sr < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > sr * sr) discard; }`);
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'dungeon' + (see ? 's' : '') + (ground ? 'g' : ''); return mat;
}
let MATS = null; const walls = {}; // one wall material per picture, everything else is shared
async function materials(base, over, look) {
  const pic = look.wall || 'T_UnevenBrick_D';
  if (!walls[pic]) { const t = await new THREE.TextureLoader().loadAsync(base + 'assets/tex/' + pic + '.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; walls[pic] = walls[pic] || baked(new THREE.MeshLambertMaterial({ map: t, vertexColors: true }), { see: true }); }
  if (!MATS) MATS = {
    floor: baked(new THREE.MeshLambertMaterial({ map: over.T.cobble, vertexColors: true }), { ground: over.T.dirt }),
    water: water(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false })),
    solid: baked(new THREE.MeshLambertMaterial({ vertexColors: true }), { see: true }),
    flame: new THREE.ShaderMaterial({
      uniforms: { uTime, uPx }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aF; attribute vec3 aC; attribute vec3 aC2; uniform float uPx; varying vec3 vC; varying vec3 vC2; varying float vP; void main(){ vC = aC; vC2 = aC2; vP = aF.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aF.x * 3.4 * uPx / -mv.z; }',
      fragmentShader: 'uniform float uTime; varying vec3 vC; varying vec3 vC2; varying float vP; void main(){ vec2 p = (gl_PointCoord - 0.5) * 2.0; p.y = -p.y; float t = uTime + vP * 9.0; float glow = pow(max(0.0, 1.0 - length(p)), 2.0) * (0.30 + 0.05 * sin(t * 9.0)); vec2 q = p * vec2(3.4, 1.9); q.y += 0.25; q.x += sin(t * 6.0 + q.y * 3.0) * 0.16 * max(0.0, q.y + 0.4); float w = q.y < 0.0 ? 1.0 : 1.0 - 0.75 * q.y; float d = length(vec2(q.x / max(w, 0.05), q.y < 0.0 ? q.y * 1.5 : q.y * 0.95)); float body = smoothstep(0.62, 0.30, d), core = smoothstep(0.40, 0.08, d); gl_FragColor = vec4(vC2 * (glow + body * 0.9) + vC * core, 1.0); }',
    }),
  }; return { ...MATS, wall: walls[pic] };
}
// Still water in a cave: the lamplight painted into it, slow swells and a few glints that come and go.
function water(mat) {
  mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = uTime; sh.vertexShader = 'varying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    sh.fragmentShader = 'uniform float uTime;\nvarying vec2 vXZ;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat a1 = sin(vXZ.x * 1.7 + vXZ.y * 0.9 + uTime * 0.7), a2 = sin(vXZ.y * 2.3 - vXZ.x * 1.1 - uTime * 0.55), a3 = sin((vXZ.x + vXZ.y) * 4.1 + uTime * 1.1); diffuseColor.rgb *= 1.0 + 0.14 * (a1 + a2) + 1.5 * pow(max(0.0, (a1 + a2 + a3) / 3.0), 7.0);'); };
  mat.customProgramCacheKey = () => 'dungeonwater'; return mat;
}

export class DungeonFloor {
  constructor(dungeon, F, over) {
    Object.assign(this, { dungeon, F, over, W: F.w, D: F.d, look: LOOKS[dungeon.look] || LOOKS.barrow, M: over.M, sizes: over.sizes, pieces: new Map(), uFog: { value: new THREE.Vector2() }, uSee, far: 60, loadFar: 60, landIn: true, objects: [], hits: [] });
    const W = this.W, D = this.D, n = W * D, blocked = new Uint8Array(n).fill(1), dark = new Uint8Array(n).fill(1); this.kind = F.rows.join(''); this.wet = this.kind.includes('~');
    for (let i = 0; i < n; i++) if (this.kind[i] !== '#') { dark[i] = 0; blocked[i] = this.kind[i] === '~' ? 1 : 0; } // ~ water: you see and shoot across it, but can't walk in
    this.shape = dark.slice(); this.hole = new Uint8Array(n);
    for (const o of F.objects) { const k = KIT[o.kind]; this.objects.push({ ...o }); if (!k.block) continue; for (const [x, z] of tilesOf(o)) { blocked[z * W + x] = 1; if (k.tall) dark[z * W + x] = 1; if (o.kind === 'stairs_down') this.hole[z * W + x] = 1; } }
    this.dark = dark; this.grid = { W, D, blocked, surfaceY: new Float32Array(n).fill(NaN), isBlocked: (x, z) => x < 0 || z < 0 || x >= W || z >= D || blocked[z * W + x] === 1, isWater: () => false };
    this.reach = flood(this.grid, [F.links[0].x, F.links[0].z]);
    const W1 = W + 1; this.H = new Float32Array(W1 * (D + 1)); const at = (x, z) => (x >= 0 && z >= 0 && x < W && z < D ? this.kind[z * W + x] : '#'), LV = { '^': STEP, '~': -DEEP };
    for (let z = 0; z <= D; z++) for (let x = 0; x <= W; x++) { const q = [at(x, z), at(x - 1, z), at(x, z - 1), at(x - 1, z - 1)]; this.H[z * W1 + x] = q.includes('=') ? 0 : q.includes('~') && q.includes('#') ? -DEEP : q.reduce((a, c) => a + (LV[c] || 0), 0) / 4; } // = a jetty: stays level however deep it is beside it
    this.map = { name: F.name, width: W, depth: D, start: [F.links[0].x, F.links[0].z], waterLevel: -9, index: over.index, areas: F.rooms.map((r) => ({ id: r.id, name: r.name, kind: 'dungeon', points: [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]] })), objects: [], buildings: [], spawns: [], mapBack: '#17120f', mapTitle: dungeon.name + ': ' + F.name, mapZoom: Math.min(3, 552 / 4 / Math.max(D, W * 552 / 752)) };
    this.root = new THREE.Group(); this.root.name = 'dungeon ' + dungeon.id + ' ' + F.id; this.root.visible = false;
  }

  // ---------- the questions the game asks a world
  heightAt(x, z) { const W = this.W, D = this.D; if (x < 0 || z < 0 || x >= W || z >= D) return 0; const a = x | 0, b = z | 0, u = x - a, v = z - b, i = b * (W + 1) + a, H = this.H; return (H[i] * (1 - u) + H[i + 1] * u) * (1 - v) + (H[i + W + 1] * (1 - u) + H[i + W + 2] * u) * v; }
  walkY(x, z) { return this.heightAt(x, z); }
  buildingAt() { return null; } regionAt() { return null; } isReady() { return true; } landReady() { return true; } settled() { return true; } async settle() { return true; }
  setRoofsHidden() {} addObject() {} removeObject() {} updateObject() {} ensure() { return null; }
  shapeOf(o) { // one piece on its own, for the line around what you point at (slice/game/js/outline.js)
    if (o.glb || !KIT[o.kind]) return null; if (!o._geo) { o._geo = new THREE.BufferGeometry(); o._geo.setAttribute('position', new THREE.Float32BufferAttribute(buildPiece(o.kind, o, o._seed || 11).pos, 3)); }
    const k = o.scale || 1; return { geo: o._geo, matrix: new THREE.Matrix4().makeRotationY(o.rot || 0).scale(new THREE.Vector3(k, k, k)).setPosition(o.x, this.heightAt(o.x, o.z), o.z) };
  }
  sees(ax, az, bx, bz) { // can you see from one tile to another? walls and pillars are in the way, tombs and tables are not
    const dx = bx - ax, dz = bz - az, n = Math.max(Math.abs(dx), Math.abs(dz)) * 2; for (let i = 1; i < n; i++) { const x = Math.floor(ax + 0.5 + dx * i / n), z = Math.floor(az + 0.5 + dz * i / n); if ((x !== bx || z !== bz) && (x !== ax || z !== az) && this.dark[z * this.W + x]) return false; } return true;
  }
  pick(raycaster) { // a click on a near wall goes through to the floor behind it, so walls never get in the way
    const { origin: o, direction: d } = raycaster.ray; if (d.y > -0.02) return null; let t = Math.max(0, (STEP + 0.02 - o.y) / d.y); const end = (-0.02 - o.y) / d.y; for (; t < end; t += 0.05) if (o.y + d.y * t <= this.heightAt(o.x + d.x * t, o.z + d.z * t)) break;
    return { ground: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t) };
  }
  update() {
    const now = performance.now() / 1000; uTime.value = now % 1000; const V = this.view, s = V.scene, L = this.look; uPx.value = V.renderer.domElement.height * V.camera.projectionMatrix.elements[5] / 2;
    s.fog.near = CAM.dist + 5; s.fog.far = CAM.dist + 27; const p = V.lights.sun.target.position, k = Math.max(1, CAM.dist / 15); V.lights.sun.position.set(p.x - 5 * k, p.y + 15 * k, p.z + 6 * k); // light from above, so people stand on their shadow
    if (this.marks) this.drawMarks(now); if (this.fx) { for (const f of this.fx) if (!f.over && f.step(f.mesh, now - f.t0)) this.stop(f); this.fx = this.fx.filter((f) => !f.over); }
  }

  // ---------- going in and out
  show(V) {
    this.view = V; const s = V.scene, h = V.lights.hemi, u = V.lights.sun, L = this.look; if (!this.was) this.was = { back: s.background, fog: s.fog.color.getHex(), hc: h.color.getHex(), hg: h.groundColor.getHex(), hi: h.intensity, sc: u.color.getHex(), si: u.intensity, ex: V.renderer.toneMappingExposure };
    s.background = new THREE.Color(L.back); s.fog.color.set(L.back); h.color.set(L.hemi[0]); h.groundColor.set(L.hemi[1]); h.intensity = L.hemi[2]; u.color.set(L.sun[0]); u.intensity = L.sun[1]; V.renderer.toneMappingExposure = L.exposure;
    s.add(this.root); this.root.visible = true; this.root.updateMatrixWorld(true);
  }
  hide(V) { const w = this.was, s = V.scene, h = V.lights.hemi, u = V.lights.sun; this.root.visible = false; s.remove(this.root); this.mark(null); this.clearFx(); if (!w) return; s.background = w.back; s.fog.color.setHex(w.fog); h.color.setHex(w.hc); h.groundColor.setHex(w.hg); h.intensity = w.hi; u.color.setHex(w.sc); u.intensity = w.si; V.renderer.toneMappingExposure = w.ex; this.was = null; }
  dispose() { this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.root.clear(); }

  // ---------- building it
  // Takes a breath every few milliseconds, so a floor made ready while you fight never stops the picture. hurry() = no more breaths.
  hurry() { this.rush = true; }
  async rest() { const n = performance.now(); if (!this.t0) this.t0 = n; if (n - this.t0 < (this.rush ? 250 : 5)) return; await new Promise((r) => setTimeout(r, this.rush ? 0 : 12)); this.t0 = performance.now(); }
  async build() {
    this.t0 = 0;
    const { over } = this; await over.ensureAll(this.objects.filter((o) => o.glb).map((o) => o.glb)); this.mats = await materials(over.base, over, this.look);
    await this.field(); this.lamps(); const parts = new Map(); // chunk -> { floor, wall, solid }
    const at = (x, z) => { const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK); let c = parts.get(k); if (!c) { c = { floor: buf(), wall: buf(), solid: buf() }; parts.set(k, c); } return c; };
    await this.floorMesh(at); if (this.wet) await this.waterMesh(); await this.wallMesh(at); await this.pieceMesh(at);
    this.stats = { calls: this.wet ? 1 : 0, tris: this.stats0 || 0 };
    for (const c of parts.values()) for (const k of ['floor', 'wall', 'solid']) { const b = c[k]; if (!b.pos.length) continue; await this.rest(); const m = new THREE.Mesh(geometry(b, k), this.mats[k]); m.receiveShadow = k !== 'solid'; m.matrixAutoUpdate = false; m.name = k; this.root.add(m); this.stats.calls++; this.stats.tris += (b.idx.length || b.pos.length / 3) / 3; }
    this.flameMesh(); await this.rest(); this.picture = await this.drawMap(); return this;
  }
  // F: 1 deep in the open, 0 deep in the rock, with a wandering edge at ISO. rock: metres from the nearest open floor.
  async field() {
    const { W, D } = this, w = W * R, d = D * R, nw = w + 1; let a = new Float32Array(w * d); for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) a[z * w + x] = this.shape[Math.floor(z / R) * W + Math.floor(x / R)] ? 0 : 1;
    for (let pass = 0; pass < 2; pass++) { const b = new Float32Array(w * d); for (let z = 0; z < d; z++) { if (z % 20 === 0) await this.rest(); for (let x = 0; x < w; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Z = z + j; if (X >= 0 && Z >= 0 && X < w && Z < d) s += a[Z * w + X]; } b[z * w + x] = s / 9; } } a = b; }
    const F = (this.Fd = new Float32Array(nw * (d + 1))); this.nw = nw; for (let z = 0; z <= d; z++) { if (z % 20 === 0) await this.rest(); for (let x = 0; x <= w; x++) { let s = 0; for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const X = x + i, Z = z + j; if (X >= 0 && Z >= 0 && X < w && Z < d) s += a[Z * w + X]; } s /= 4; F[z * nw + x] = s > 0.02 && s < 0.98 ? s + (noise(x / R * 0.9 + 7, z / R * 0.9 + 3) - 0.5) * 0.22 + (noise(x / R * 2.3, z / R * 2.3) - 0.5) * 0.12 : s; } }
    await this.rest();
    const far = (inside) => { const T = new Float32Array(nw * (d + 1)); for (let i = 0; i < T.length; i++) T[i] = (F[i] >= ISO) === inside ? 1e3 : 0; const s = 1 / R, g = s * 1.414, go = (z, x, n) => { const i = z * nw + x; for (const [a1, b1, c] of n) { const X = x + a1, Z = z + b1; if (X >= 0 && Z >= 0 && X <= w && Z <= d) T[i] = Math.min(T[i], T[Z * nw + X] + c); } }; for (let z = 0; z <= d; z++) for (let x = 0; x <= w; x++) go(z, x, [[-1, 0, s], [0, -1, s], [-1, -1, g], [1, -1, g]]); for (let z = d; z >= 0; z--) for (let x = w; x >= 0; x--) go(z, x, [[1, 0, s], [0, 1, s], [1, 1, g], [-1, 1, g]]); return T; };
    this.rock = far(false); await this.rest(); this.room = far(true); // metres into the rock, metres from the walls
  }
  sample(T, x, z) { const X = Math.max(0, Math.min(this.W * R - 0.001, x * R)), Z = Math.max(0, Math.min(this.D * R - 0.001, z * R)), a = X | 0, b = Z | 0, u = X - a, v = Z - b, i = b * this.nw + a; return (T[i] * (1 - u) + T[i + 1] * u) * (1 - v) + (T[i + this.nw] * (1 - u) + T[i + this.nw + 1] * u) * v; }
  lamps() {
    const L = this.look; this.lights = this.F.lights.map((l) => ({ ...l, rgb: (L[l.c] || L.fire).map((v) => v * l.i) }));
    for (const o of this.objects) { const q = LAMPS[o.kind]; if (!q) continue; const s = Math.sin(o.rot || 0), c = Math.cos(o.rot || 0), out = o.kind === 'torch' ? 0.35 : 0; this.lights.push({ x: o.x + s * out, z: o.z + c * out, y: q[0] + this.heightAt(o.x, o.z), r: q[1], own: o, rgb: (L[o.light] || L.fire).map((v) => v * q[2]) }); }
    this.posts = this.objects.filter((o) => KIT[o.kind].tall && !/stairs|tunnel/.test(o.kind)).map((o) => [o.x, o.z]);
  }
  shade(x, y, z, nx, ny, nz, dig = 0.4) { // torchlight reaching a point, as [r, g, b]
    const out = [0, 0, 0]; for (const l of this.lights) {
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.r * l.r) continue; const d = Math.sqrt(d2) || 0.01, f = (1 - d2 / (l.r * l.r)) ** 2, face = 0.3 + 0.7 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d); let see = 1; const flat = Math.hypot(dx, dz), n = Math.floor(flat / 0.4);
      for (let i = 1; i < n && see > 0; i++) { const t = i / n; if (flat * t < dig || flat * (1 - t) < 0.35) continue; see = Math.min(see, smooth(0.25, 0.62, this.sample(this.Fd, x + dx * t, z + dz * t))); }
      if (see > 0 && flat > 1) for (const [px, pz] of this.posts) { const t = ((px - x) * dx + (pz - z) * dz) / (flat * flat); if (t < 0.02 || t > 0.98) continue; const q = Math.hypot(x + dx * t - px, z + dz * t - pz); if (q < 0.62 && Math.hypot(px - x, pz - z) > 0.7) see *= 0.35 + 0.65 * smooth(0.3, 0.62, q); }
      const k = f * face * see; out[0] += l.rgb[0] * k; out[1] += l.rgb[1] * k; out[2] += l.rgb[2] * k;
    } return out;
  }
  async floorMesh(at) {
    const { W, D, kind } = this, A = this.look.ambient, open = (x, z) => x >= 0 && z >= 0 && x < W && z < D && kind[z * W + x] !== '#', soil = (x, z) => (open(x, z) ? (/[,~=]/.test(kind[z * W + x]) ? 1 : 0) : -1), idx = new Map(), vert = (b, i, j) => {
      const key = b.id * 1e6 + j * (W * 2 + 1) + i; let v = idx.get(key); if (v !== undefined) return v; const x = i / 2, z = j / 2, deep = this.sample(this.room, x, z), y = this.heightAt(x, z) + (noise(x * 1.1, z * 1.1) - 0.5) * 0.05 - 0.02; let s = 0, n = 0; for (const [a, c] of [[0, 0], [-0.5, 0], [0, -0.5], [-0.5, -0.5]]) { const q = soil(Math.floor(x + a), Math.floor(z + c)); if (q >= 0) { s += q; n++; } }
      const e = 0.3, hx = this.heightAt(x - e, z) - this.heightAt(x + e, z), hz = this.heightAt(x, z - e) - this.heightAt(x, z + e), l = Math.hypot(hx, 2 * e, hz), N = [hx / l, 2 * e / l, hz / l], t = this.shade(x, y, z, ...N), ao = 0.5 + 0.5 * smooth(0, 1.3, deep), wear = 0.86 + 0.28 * noise(x * 0.35 + 20, z * 0.35), dirt = Math.max(n ? s / n : 1, (1 - smooth(0.1, 1.2, deep)) * 0.62, 0.6 * smooth(0.5, 0.95, noise(x * 0.23 + 40, z * 0.23 + 9)) + 0.12 * noise(x * 0.9, z * 0.9 + 60));
      v = b.pos.length / 3; idx.set(key, v); b.pos.push(x, y, z); b.nor.push(...N); b.uv.push(x / 1.9, z / 1.9); b.col.push(A[0] * ao * wear, A[1] * ao * wear, A[2] * ao * wear); b.t.push(t[0] * ao * wear, t[1] * ao * wear, t[2] * ao * wear); b.d.push(dirt); return v; };
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { if (this.hole[z * W + x]) continue; if (x % 4 === 0) await this.rest(); let near = false; for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1; i++) if (open(x + i, z + j)) { near = true; break; } if (!near) continue; const b = at(x, z).floor; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const X = x * 2 + i, Z = z * 2 + j; const a = vert(b, X, Z), c = vert(b, X, Z + 1), e = vert(b, X + 1, Z + 1), f = vert(b, X + 1, Z); b.idx.push(a, c, f, c, e, f); } }
  }
  async waterMesh() { // one flat sheet over every water tile and a little under the banks, which hide its edge
    const { W, D, kind } = this, c = this.look.water || [0.08, 0.18, 0.2], pos = [], col = [], idx = [], seen = new Map(), at = (x, z) => x >= 0 && z >= 0 && x < W && z < D && kind[z * W + x] === '~', vert = (i, j) => { const k = j * (W + 1) + i; let v = seen.get(k); if (v !== undefined) return v; const x = i, z = j, t = this.shade(x, SEA, z, 0, 1, 0), sh = 0.55 + 0.45 * smooth(0, 1.4, this.sample(this.room, x, z)); v = pos.length / 3; seen.set(k, v); pos.push(x, SEA, z); for (let q = 0; q < 3; q++) col.push(sh * (c[q] * 0.55 + t[q] * (0.03 + c[q] * 0.75))); return v; };
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) { let near = false; for (let j = -1; j <= 1 && !near; j++) for (let i = -1; i <= 1; i++) if (at(x + i, z + j)) { near = true; break; } if (!near) continue; await this.rest(); const a = vert(x, z), b = vert(x, z + 1), e = vert(x + 1, z + 1), f = vert(x + 1, z); idx.push(a, b, f, b, e, f); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.mats.water); m.matrixAutoUpdate = false; m.renderOrder = 1; m.name = 'water'; this.root.add(m); this.stats0 = idx.length / 3;
  }
  topY(x, z) { return WALL + (noise(x * 0.8 + 5, z * 0.8) - 0.5) * 0.3 * (1 - smooth(0.9, 1.6, this.sample(this.rock, x, z))); } // level where it meets the plain black rock
  async wallMesh(at) {
    const { nw } = this, F = this.Fd, w = this.W * R, d = this.D * R, A = this.look.ambient, T = this.look.wallTint, C = this.look.cap, cut = (p, q) => { const a = F[p], b = F[q]; return (ISO - a) / (b - a); };
    const px = (id) => { const c = id >> 1, x = c % nw, z = (c / nw) | 0; return id & 1 ? [x / R, (z + cut(c, c + nw)) / R] : [(x + cut(c, c + 1)) / R, z / R]; }, link = new Map(), join = (a, b) => { (link.get(a) || link.set(a, []).get(a)).push(b); (link.get(b) || link.set(b, []).get(b)).push(a); };
    const cap = (x, z) => { const dr = this.sample(this.rock, x, z), k = (1 - smooth(0.0, 1.9, dr)), n = 0.75 + 0.5 * noise(x * 1.7, z * 1.7); return [C[0] * k * n, C[1] * k * n, C[2] * k * n]; };
    // solid rock well away from any room: plain black, one strip per row, and a wide black border around the lot
    const deep = new Uint8Array(this.W * this.D), black = (x0, z0, x1, z1) => { const o = at(Math.min(this.W - 1, Math.max(0, (x0 + x1) / 2)), Math.min(this.D - 1, Math.max(0, (z0 + z1) / 2))).solid; for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) { o.pos.push(x, WALL, z); o.nor.push(0, 1, 0); o.col.push(0, 0, 0); o.t.push(0, 0, 0); } };
    for (let z = 0; z < this.D; z++) { if (z % 6 === 0) await this.rest(); let from = -1; for (let x = 0; x <= this.W; x++) { let far = x < this.W; for (let j = 0; j <= R && far; j++) for (let i = 0; i <= R; i++) if (this.rock[(z * R + j) * nw + x * R + i] <= 1.95) { far = false; break; } if (far) { deep[z * this.W + x] = 1; if (from < 0) from = x; } if ((!far || x % CHUNK === CHUNK - 1) && from >= 0) { black(from, z, far ? x + 1 : x, z + 1); from = -1; } } }
    for (const q of [[-40, -40, this.W + 40, 0], [-40, this.D, this.W + 40, this.D + 40], [-40, 0, 0, this.D], [this.W, 0, this.W + 40, this.D]]) black(...q);
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) {
      if (x % 60 === 0) await this.rest(); const a = z * nw + x, b = a + 1, c = b + nw, e = a + nw, s = (F[a] >= ISO ? 1 : 0) | (F[b] >= ISO ? 2 : 0) | (F[c] >= ISO ? 4 : 0) | (F[e] >= ISO ? 8 : 0), top = a * 2, left = a * 2 + 1, right = b * 2 + 1, low = e * 2;
      if (s && s !== 15) { const S = { 1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, low]], 5: [[left, top], [right, low]], 6: [[top, low]], 7: [[left, low]], 8: [[low, left]], 9: [[low, top]], 10: [[top, right], [low, left]], 11: [[low, right]], 12: [[right, left]], 13: [[right, top]], 14: [[top, left]] }[s]; for (const [p, q] of S) join(p, q); }
      // the rock's own top: dark earth that fades to nothing
      if (s === 15 || deep[Math.floor(z / R) * this.W + Math.floor(x / R)]) continue; const P = [], K = [[a, x, z, top], [b, x + 1, z, right], [c, x + 1, z + 1, low], [e, x, z + 1, left]];
      for (let i = 0; i < 4; i++) { const [q, X, Z, edge] = K[i], q2 = K[(i + 1) % 4][0]; if (F[q] < ISO) P.push([X / R, Z / R]); if ((F[q] < ISO) !== (F[q2] < ISO)) P.push(px(edge)); }
      const o = at(x / R, z / R).solid; for (let i = 1; i + 1 < P.length; i++) for (const p of [P[0], P[i + 1], P[i]]) { o.pos.push(p[0], this.topY(...p), p[1]); o.nor.push(0, 1, 0); o.col.push(...cap(...p)); o.t.push(0, 0, 0); }
    }
    const seen = new Set(), grad = (x, z) => { const e = 0.34, gx = this.sample(F, x + e, z) - this.sample(F, x - e, z), gz = this.sample(F, x, z + e) - this.sample(F, x, z - e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
    for (const s of link.keys()) {
      if (seen.has(s)) continue; const line = [s]; seen.add(s); for (let c = s; ;) { const n = link.get(c).find((q) => !seen.has(q)); if (n === undefined) break; seen.add(n); line.push(n); c = n; } if (line.length < 3) continue; const closed = link.get(line[line.length - 1]).includes(s), pts = line.map(px); if (closed) pts.push(pts[0]);
      let run = 0, turn = 0; const cols = pts.map((p, i) => { if (i) run += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); const [gx, gz] = grad(p[0], p[1]); return { p, gx, gz, u: run / 2.4 }; });
      for (let i = 0; i + 1 < cols.length; i++) { const a = cols[i], b = cols[i + 1]; turn += (b.p[0] - a.p[0]) * a.gz - (b.p[1] - a.p[1]) * a.gx; } // which way round the room is
      for (let i = 0; i + 1 < cols.length; i++) {
        if (i % 8 === 0) await this.rest();
        const B = at((cols[i].p[0] + cols[i + 1].p[0]) / 2, (cols[i].p[1] + cols[i + 1].p[1]) / 2).wall, v0 = B.pos.length / 3;
        for (const c of [cols[i], cols[i + 1]]) for (const h of [0, 0.5, 1]) {
          const top = this.topY(c.p[0], c.p[1]), y = h * (top + 0.05) - 0.05, push = h === 1 ? 0 : 0.05 + 0.16 * (h ? this.look.rough || 1 : 1) * (noise(c.p[0] * 1.6 + h * 40, c.p[1] * 1.6) - 0.45), x = c.p[0] + c.gx * push, z = c.p[1] + c.gz * push, ao = (h === 0 ? 0.55 : h === 1 ? 0.95 : 0.92) * (0.85 + 0.3 * noise(x * 0.5 + 3, z * 0.5 + 11)), t = this.shade(x + c.gx * 0.1, y, z + c.gz * 0.1, c.gx * 0.97, 0.22, c.gz * 0.97, 0.45);
          B.pos.push(x, y, z); B.nor.push(c.gx * 0.97, 0.22, c.gz * 0.97); B.uv.push(c.u, y / 2.4); B.col.push(A[0] * ao * T[0], A[1] * ao * T[1], A[2] * ao * T[2]); B.t.push(t[0] * ao * T[0], t[1] * ao * T[1], t[2] * ao * T[2]);
        }
        for (const r of [0, 1]) { const a = v0 + r, b = v0 + 3 + r; if (turn > 0) B.idx.push(a, b, a + 1, b, b + 1, a + 1); else B.idx.push(a, a + 1, b, b, a + 1, b + 1); }
      }
    }
  }
  async pieceMesh(at) {
    const A = this.look.ambient; this.flames = []; let seed = 11; const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const o of this.objects) {
      await this.rest(); seed += 17; o._seed = seed; const y = this.heightAt(o.x, o.z), c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), k = o.scale || 1; let P, N, C, glow = 0;
      if (o.glb) { P = []; N = []; C = []; for (const q of this.over.flat(o.glb).parts) { const n = q.index ? q.index.length : q.n; for (let i = 0; i < n; i++) { const j = q.index ? q.index[i] : i; P.push(q.pos[j * 3], q.pos[j * 3 + 1], q.pos[j * 3 + 2]); N.push(q.nor[j * 4] / 127, q.nor[j * 4 + 1] / 127, q.nor[j * 4 + 2] / 127); if (q.col) C.push(q.col[j * 3], q.col[j * 3 + 1], q.col[j * 3 + 2]); else C.push(q.mat.color.r, q.mat.color.g, q.mat.color.b); } } }
      else { const b = buildPiece(o.kind, o, seed); P = b.pos; N = b.nor; C = b.col; for (const f of b.flames) this.flames.push([o.x + f[0] * c + f[2] * s, y + f[1], o.z - f[0] * s + f[2] * c, f[3], f[4], (seed % 13) / 13 + f[0]]); }
      const B = at(o.x, o.z).solid; box.makeEmpty();
      for (let i = 0; i < P.length; i += 9) {
        if (i % 360 === 0) await this.rest();
        const T = [], M = [0, 0, 0]; let nx = 0, ny = 0, nz = 0; for (let q = 0; q < 9; q += 3) { const lx = P[i + q] * k, ly = P[i + q + 1] * k, lz = P[i + q + 2] * k, X = o.x + lx * c + lz * s, Y = y + ly, Z = o.z - lx * s + lz * c; T.push(X, Y, Z); M[0] += X / 3; M[1] += Y / 3; M[2] += Z / 3; const a = N[i + q], d = N[i + q + 2]; nx = a * c + d * s; ny = N[i + q + 1]; nz = -a * s + d * c; B.nor.push(nx, ny, nz); box.expandByPoint(v.set(X, Y, Z)); } B.pos.push(...T);
        const t = M[1] < -0.2 ? [0, 0, 0] : this.shade(M[0] + nx * 0.1, M[1] + ny * 0.1, M[2] + nz * 0.1, nx, ny, nz, 0.5), low = M[1] < 0 ? Math.max(0, 1 + M[1] / 2.2) ** 1.5 : 1, ao = (0.72 + 0.28 * Math.min(1, Math.max(0, M[1] - y) / 0.7)) * (0.8 + 0.2 * ny) * low, bright = C[i] > 0.9 && C[i + 1] < 0.4 ? 3 : 1; // embers glow by themselves
        for (let q = 0; q < 9; q += 3) { B.col.push(C[i + q] * A[0] * ao * 1.25 * bright * 1.3, C[i + q + 1] * A[1] * ao * 1.25 * bright * 1.3, C[i + q + 2] * A[2] * ao * 1.25 * bright * 1.3); B.t.push(C[i + q] * t[0] * 1.2, C[i + q + 1] * t[1] * 1.2, C[i + q + 2] * t[2] * 1.2); }
      }
      o.tiles = KIT[o.kind].block ? tilesOf(o) : [[Math.floor(o.x), Math.floor(o.z)]];
      if (o.name) { // something to click: a box around it, never thinner than half a metre
        const z = box.getSize(new THREE.Vector3()), m = box.getCenter(new THREE.Vector3()), low = /^stairs_down/.test(o.kind), hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, z.x), low ? 0.5 : Math.max(0.5, z.y), Math.max(0.5, z.z)), HIDDEN); hit.position.set(m.x, low ? 0.15 : m.y, m.z); this.root.add(hit); this.hits.push([hit, o]);
      }
    }
  }
  flameMesh() {
    if (!this.flames.length) return; const g = new THREE.BufferGeometry(), f = this.flames, col = (i) => new Float32Array(f.flatMap((q) => { const c = new THREE.Color((FLAME[q[4]] || FLAME.fire)[i]); return [c.r, c.g, c.b]; }));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(f.flatMap((q) => [q[0], q[1], q[2]])), 3)); g.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(f.flatMap((q) => [q[3], q[5], 0, 0])), 4)); g.setAttribute('aC', new THREE.BufferAttribute(col(0), 3)); g.setAttribute('aC2', new THREE.BufferAttribute(col(1), 3)); g.computeBoundingSphere(); g.boundingSphere.radius += 2;
    const p = new THREE.Points(g, this.mats.flame); p.renderOrder = 3; this.root.add(p); this.stats.calls++;
  }
  async drawMap() { // the picture behind the minimap and the map window
    const k = 6, c = document.createElement('canvas'); c.width = this.W * k; c.height = this.D * k; const g = c.getContext('2d'); g.fillStyle = '#17120f'; g.fillRect(0, 0, c.width, c.height);
    const im = g.getImageData(0, 0, c.width, c.height); for (let y = 0; y < c.height; y++) { if (y % 4 === 0) await this.rest(); for (let x = 0; x < c.width; x++) { const X = (x + 0.5) / k, Z = (y + 0.5) / k, f = this.sample(this.Fd, X, Z); if (f < ISO - 0.16) continue; const i = (y * c.width + x) * 4, t = this.kind[Math.floor(Z) * this.W + Math.floor(X)] || '#', n = 0.9 + 0.2 * noise(X * 1.3, Z * 1.3), q = f < ISO ? [58, 44, 32] : t === '~' ? [62 * n, 98 * n, 100 * n] : t === '=' ? [140 * n, 100 * n, 62 * n] : t === ',' ? [118 * n, 88 * n, 58 * n] : t === '^' ? [168 * n, 152 * n, 124 * n] : [141 * n, 124 * n, 100 * n]; im.data[i] = q[0]; im.data[i + 1] = q[1]; im.data[i + 2] = q[2]; } } g.putImageData(im, 0, 0);
    for (const o of this.objects) if (KIT[o.kind].block) { g.fillStyle = /stairs|tunnel/.test(o.kind) ? '#e8d6a0' : '#57483a'; for (const [x, z] of tilesOf(o)) g.fillRect(x * k + 0.5, z * k + 0.5, k - 1, k - 1); }
    Object.defineProperties(c, { complete: { value: true }, naturalWidth: { value: c.width } }); return c;
  }

  // ---------- warnings on the ground: tiles that are about to be hit
  // mark() shows one set and takes the others away, addMark() shows one more and hands it back, so it can be ended by itself.
  // opt.ring: a ring that closes in; when it's gone, it lands. opt.sweep: the tiles fill up from that side ([x0, x1]) instead.
  mark(tiles, seconds = 2) { for (const m of this.marks || []) this.endMark(m); this.marks = null; return tiles && tiles.length ? this.addMark(tiles, seconds) : null; }
  endMark(m) { this.root.remove(m.g); m.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); m.gone = true; }
  addMark(tiles, seconds = 2, { tint = '#ff5a2a', ring = true, sweep = null, R = Math.sqrt(tiles.length) * 0.75, at = null } = {}) {
    const g = new THREE.Group(); let cx = 0, cz = 0; const sheet = (lift, inset) => { const pos = [], idx = []; for (const [x, z] of tiles) { const i = pos.length / 3; for (const [a, b] of [[inset, inset], [inset, 1 - inset], [1 - inset, 1 - inset], [1 - inset, inset]]) pos.push(x + a, this.heightAt(x + a, z + b) + lift, z + b); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); return q; };
    for (const [x, z] of tiles) { cx += (x + 0.5) / tiles.length; cz += (z + 0.5) / tiles.length; } if (at) [cx, cz] = at; const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
    const m = { g, fill: new THREE.Mesh(sheet(0.05, 0.04), mat(tint, 0.35)), t0: performance.now() / 1000, len: seconds, R, cx, cz, sweep }; g.add(m.fill);
    if (ring) { m.ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), mat('#ffe0a0', 0.9)); m.ring.frustumCulled = false; m.flat = m.ring.geometry.attributes.position.array.slice(); g.add(m.ring); this.ringAt(m, 1.3); }
    if (sweep) { m.run = new THREE.Mesh(sheet(0.07, 0), mat('#ff7418', 0.5)); m.whole = m.run.geometry.attributes.position.array.slice(); g.add(m.run); this.sweepTo(m, 0); }
    g.renderOrder = 2; this.root.add(g); (this.marks = this.marks || []).push(m); return m;
  }
  ringAt(m, k) { const p = m.ring.geometry.attributes.position, q = m.flat, r = m.R * k; for (let i = 0; i < p.count; i++) { const x = m.cx + q[i * 3] * r, z = m.cz + q[i * 3 + 2] * r; p.setXYZ(i, x, this.heightAt(x, z) + 0.07, z); } p.needsUpdate = true; } // lies on the ground, slopes too
  sweepTo(m, k) { const p = m.run.geometry.attributes.position, q = m.whole, [a, b] = m.sweep, to = a + (b - a) * k; for (let i = 0; i < p.count; i++) p.setX(i, b > a ? Math.min(q[i * 3], to) : Math.max(q[i * 3], to)); p.needsUpdate = true; }
  burst(one) { for (const m of this.marks || []) if (!one || m === one) m.hit = performance.now() / 1000; }
  drawMarks(now) {
    for (const m of this.marks) {
      if (m.hit) { const k = (now - m.hit) / 0.45; if (k >= 1) { this.endMark(m); continue; } m.fill.material.color.set('#ffe9c0'); m.fill.material.opacity = 0.75 * (1 - k); if (m.run) m.run.visible = false; if (m.ring) { this.ringAt(m, 0.6 + 1.3 * k); m.ring.material.opacity = 0.9 * (1 - k); } continue; }
      const k = Math.min(1, (now - m.t0) / m.len); m.fill.material.opacity = 0.22 + (m.sweep ? 0.15 : 0.4) * k + 0.07 * Math.sin(now * 14); if (m.ring) this.ringAt(m, 1.35 - 1.25 * k); if (m.run) this.sweepTo(m, k);
    }
    this.marks = this.marks.filter((m) => !m.gone); if (!this.marks.length) this.marks = null;
  }

  // ---------- things that fly, burn and go off. Each is a mesh with a life of its own: step(mesh, seconds since it began) says when it's over
  thing(kind, x, y, z) { const m = onePiece(kind, sliceMaterial('vc')); m.position.set(x, y, z); return m; }
  spark(x, y, z, r, color = '#ffc070') { const m = new THREE.Mesh(BALL, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); m.position.set(x, y, z); m.scale.setScalar(r); m.userData.own = true; return m; }
  ball(x, y, z, r) { const m = new THREE.Mesh(BALL, sliceMaterial('vc')); m.material = SHOT; m.position.set(x, y, z); m.scale.setScalar(r); return m; }
  play(mesh, step) { const f = { mesh, step, t0: performance.now() / 1000 }; this.root.add(mesh); (this.fx = this.fx || []).push(f); return f; }
  stop(f) { if (!f || f.over) return; f.over = true; this.root.remove(f.mesh); f.mesh.traverse((o) => { if (o.userData.own) o.material.dispose(); if (o.geometry && o.geometry !== BALL) o.geometry.dispose(); }); }
  clearFx() { for (const f of this.fx || []) this.stop(f); this.fx = null; }
  boom(x, z, r) { const y = this.heightAt(x, z) + 0.5; this.play(this.spark(x, y, z, 0.3), (m, t) => { const k = t / 0.45; m.scale.setScalar(0.3 + r * (1 - (1 - Math.min(1, k)) ** 3)); m.material.opacity = 0.85 * (1 - k); return k >= 1; }); }
}
const BALL = new THREE.IcosahedronGeometry(1, 1), SHOT = new THREE.MeshLambertMaterial({ color: '#3a3c40' });
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false }); let bufN = 0;
const buf = () => ({ id: ++bufN, pos: [], nor: [], col: [], t: [], uv: [], d: [], idx: [] });
function geometry(b, kind) {
  const g = new THREE.BufferGeometry(), n = b.pos.length / 3, N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 4 + k] = Math.max(-127, Math.min(127, b.nor[i * 3 + k] * 127));
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(b.t, 3)); if (kind !== 'solid') g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); if (kind === 'floor') g.setAttribute('aD', new THREE.Float32BufferAttribute(b.d, 1)); if (b.idx.length) g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1)); g.computeBoundingSphere(); return g;
}
