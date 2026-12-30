// The thin gold line around whatever a left click would act on. The thing is first drawn unseen, only to note which pixels
// it covers; then two slightly swollen copies are drawn everywhere else: gold, and a hair of dark outside that, so it shows
// on bright sand and in dark woods. Only one thing at a time, only its own meshes, and people share their skeleton with the
// copies, so the line follows every move.
import * as THREE from 'three';
import { V, removed } from './view.js';

const GOLD = '#ffd879', DARK = '#2a1a0a', PX = 1.9, EDGE = 1.1;
const uView = { value: new THREE.Vector2(1, 1) };
const shell = (color, px, step) => new THREE.ShaderMaterial({ // step 0 notes the pixels, 1 is the gold, 2 the dark edge
  side: THREE.DoubleSide, uniforms: { uView, uPx: { value: px }, uCol: { value: new THREE.Color(color) } }, colorWrite: step > 0, depthWrite: false,
  stencilWrite: true, stencilRef: 1, stencilFunc: step ? THREE.NotEqualStencilFunc : THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  vertexShader: `attribute vec3 aN; uniform vec2 uView; uniform float uPx;
    #include <common>
    #include <skinning_pars_vertex>
    void main() {
      vec3 objectNormal = aN; vec3 transformed = position;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec3 n = normalize(normalMatrix * objectNormal); gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      gl_Position.xy += n.xy / max(length(n.xy), 0.4) * uPx * 2.0 / uView * gl_Position.w; gl_Position.z -= 0.0004 * gl_Position.w;
    }`,
  fragmentShader: `uniform vec3 uCol; void main() { gl_FragColor = vec4(uCol, 1.0);
    #include <colorspace_fragment>
    }`,
});
const mask = shell(GOLD, 0, 0), gold = shell(GOLD, PX, 1), dark = shell(DARK, PX + EDGE, 2), MATS = [mask, gold, dark];
const ringMats = [new THREE.MeshBasicMaterial({ color: GOLD, fog: false, toneMapped: false, side: THREE.DoubleSide }), new THREE.MeshBasicMaterial({ color: DARK, fog: false, toneMapped: false, side: THREE.DoubleSide })];

// Corners where faces meet share one direction, or the swollen copy would split open along every edge.
const made = new WeakMap(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function swollen(geo) {
  let g = made.get(geo); if (g) return g; const p = geo.attributes.position, n = p.count, ix = geo.index, k = ix ? ix.count : n, at = new Map(), id = new Uint32Array(n), P = new Float32Array(n * 3);
  if (!geo.boundingBox) geo.computeBoundingBox(); const s = geo.boundingBox.getSize(_a), q = 2000 / Math.max(s.x, s.y, s.z, 1e-6), m = geo.boundingBox.min; let c = 0;
  for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; const h = (Math.round((x - m.x) * q) * 2048 + Math.round((y - m.y) * q)) * 2048 + Math.round((z - m.z) * q); let v = at.get(h); if (v === undefined) at.set(h, (v = c++)); id[i] = v; }
  const S = new Float32Array(c * 3);
  for (let i = 0; i + 2 < k; i += 3) {
    const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, d = ix ? ix.getX(i + 2) : i + 2; _a.fromArray(P, a * 3); _b.fromArray(P, b * 3).sub(_a); _c.fromArray(P, d * 3).sub(_a); _b.cross(_c); const l = _b.length(); if (!l) continue; _b.multiplyScalar(1 / Math.sqrt(l));
    for (const v of [id[a], id[b], id[d]]) { S[v * 3] += _b.x; S[v * 3 + 1] += _b.y; S[v * 3 + 2] += _b.z; }
  }
  const N = new Int8Array(n * 4); for (let i = 0; i < n; i++) { _a.fromArray(S, id[i] * 3); if (_a.lengthSq() === 0) _a.set(0, 1, 0); _a.normalize(); N[i * 4] = _a.x * 127; N[i * 4 + 1] = _a.y * 127; N[i * 4 + 2] = _a.z * 127; }
  g = new THREE.BufferGeometry(); g.setAttribute('position', p); g.setAttribute('aN', new THREE.BufferAttribute(N, 4, true)); for (const x of ['skinIndex', 'skinWeight']) if (geo.attributes[x]) g.setAttribute(x, geo.attributes[x]); if (ix) g.setIndex(ix); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox; made.set(geo, g); return g;
}

let on = null; // { ref, root, meshes }
export const target = () => on && on.ref;
export function clear() { if (!on) return; for (const m of on.meshes) if (m.parent) m.parent.remove(m); on = null; }
function add(geo, parent, matrix, like) {
  for (const mat of MATS) {
    const g = swollen(geo), m = like && like.isSkinnedMesh ? new THREE.SkinnedMesh(g, mat) : new THREE.Mesh(g, mat);
    if (m.isSkinnedMesh) { m.bindMode = like.bindMode; m.bind(like.skeleton, like.bindMatrix); } m.frustumCulled = false; m.userData.shell = true; m.matrixAutoUpdate = false; m.renderOrder = 10 + MATS.indexOf(mat);
    if (matrix) m.matrix.copy(matrix); else { like.updateMatrix(); m.matrix.copy(like.matrix); } m.matrixWorldNeedsUpdate = true; parent.add(m); on.meshes.push(m);
  }
}
function ring(o) { // things with no body of their own, like a shoal: a ring on the water
  const r = Math.max(0.55, Math.min(1.4, (V.world.sizes[o.model] ? V.world.sizes[o.model].x1 : 0.7) * (o.scale || 1))), at = V.world.objMatrix(o);
  for (const [i, w] of [[0, 0.028], [1, 0.05]]) { const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r + w, 48).rotateX(-Math.PI / 2), ringMats[i]); m.position.setFromMatrixPosition(at); m.position.y += 0.09 - i * 0.02; m.renderOrder = 4 - i; m.userData.shell = true; V.scene.add(m); on.meshes.push(m); }
}
// h: what pickAt found, or null for nothing
const worn = (ref) => ref.actor && ref.actor.heldId + ' ' + (ref.actor.wornKey || ''); // what they hold and wear: a change needs a new line
export function show(h) {
  const ref = h && h.ref; if (!ref) return clear();
  const root = h.kind === 'object' ? ref : h.kind === 'loot' ? ref.mesh : ref.actor && !ref.actor.far ? ref.actor.root : null; if (!root) return clear();
  if (on && on.ref === ref && on.root === root && on.model === ref.model && on.held === worn(ref)) return; clear(); on = { ref, root, model: ref.model, held: worn(ref), meshes: [] };
  if (h.kind !== 'object') {
    const list = []; root.traverse((o) => { if (o.isMesh && !o.userData.shell && o.visible && o.geometry.attributes.position) { const m = [].concat(o.material)[0]; if (m.visible !== false && !m.transparent) list.push(o); } });
    for (const o of list) add(o.geometry, o.parent, null, o); return;
  }
  const w = V.world; if (w.shapeOf) { const s = w.shapeOf(ref); if (s) add(s.geo, V.scene, s.matrix); return; } if (!w.M[ref.model]) return clear();
  const b = w.batch(ref._c ? w.lod(ref._c, ref.model) : ref.model), solid = b.geos.filter(([, m]) => !m.transparent); if (!solid.length) return ring(ref);
  const m = w.objMatrix(ref); for (const [g] of solid) add(g, V.scene, m);
}
removed((a) => { if (on && on.root === a.root) clear(); }); // someone who leaves takes no line with them
export function size() { V.renderer.getDrawingBufferSize(uView.value); const k = Math.max(0.6, uView.value.y / innerHeight); gold.uniforms.uPx.value = Math.max(1.3, PX * k); dark.uniforms.uPx.value = Math.max(2.2, (PX + EDGE) * k); }
// build both looks before the first hover, so that one doesn't stutter
export function prepare() {
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count, s = g.clone(), G = new THREE.Group(), bone = new THREE.Bone(); s.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4)); s.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  for (const m of MATS) { G.add(new THREE.Mesh(swollen(g), m)); const k = new THREE.SkinnedMesh(swollen(s), m); k.add(bone); k.bind(new THREE.Skeleton([bone])); G.add(k); } for (const m of ringMats) G.add(new THREE.Mesh(g, m)); V.renderer.compileAsync(G, V.camera, V.scene).catch(() => {});
}
