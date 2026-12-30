// Worn gear for Hollowmere: helmets, plate, leather, robes, gloves, boots, capes and shields that show on a body.
// Every piece is built here in code around the body's own shape, takes its bends from the skin right under it, and is
// joined with the body into one mesh, so a fully dressed person is still one draw call. No model files.
//
//   import { Wardrobe } from '../../models/worn/worn-gear.js';
//   const W = new Wardrobe(SM);                    // SM = SliceModels with its bodies loaded
//   W.wear(actor, ['bronze_helm', 'wool_cloak']);   // actor = SM.get('body_man_shirt'), after any SM.recolor
//   W.tick(actor, dt, speed)                        // each frame, only does something for capes
//
// Shapes are made in the pack's own rest pose (arms straight out): x to the body's left, y up, z forward, about 0.95 m a unit.
import * as THREE from 'three';
import { LOOKS, PAINT } from './worn-looks.js';
import { PIECES } from './worn-pieces.js';

// ---------- one material for body and gear: the game's plain light, plus a sheen for metal and a glow for embers
let MAT = null;
export function wornMaterial() {
  if (MAT) return MAT; MAT = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); MAT.name = 'worn';
  MAT.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 gear; varying vec2 vGear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGear = gear;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGear;').replace('#include <opaque_fragment>', `
      if (vGear.x > 0.01) {
        vec3 vd = normalize(vViewPosition), rr = reflect(-vd, normal); float up = dot(rr, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        outgoingLight *= mix(1.0, 0.62 + 0.75 * smoothstep(-0.35, 0.75, up), vGear.x);
        #if NUM_DIR_LIGHTS > 0
          float sp = pow(max(dot(normal, normalize(directionalLights[0].direction + vd)), 0.0), 22.0);
          outgoingLight += (diffuseColor.rgb * 0.8 + 0.12) * directionalLights[0].color * sp * 0.55 * vGear.x;
        #endif
      }
      outgoingLight += diffuseColor.rgb * vGear.y * 1.6;
      #include <opaque_fragment>`);
  };
  MAT.customProgramCacheKey = () => 'worn1'; return MAT;
}

// ---------- measuring a body: its corners, faces and bends in the shared rest pose
const GROUP = { torso: /^(Body|Hips|Abdomen|Torso|Neck|Shoulder[LR])$/, armL: /^(ShoulderL|UpperArmL|LowerArmL|PalmL|MiddleHandL)$/, armR: /^(ShoulderR|UpperArmR|LowerArmR|PalmR|MiddleHandR)$/, handL: /^(LowerArmL|PalmL|MiddleHandL|FingersL)$/, handR: /^(LowerArmR|PalmR|MiddleHandR|FingersR)$/, legL: /^(Body|Hips|Abdomen|UpperLegL|LowerLegL|FootL)$/, legR: /^(Body|Hips|Abdomen|UpperLegR|LowerLegR|FootR)$/, legs: /^(Body|Hips|Abdomen|UpperLeg[LR]|LowerLeg[LR]|Foot[LR])$/ };
const V3 = THREE.Vector3;
class Body {
  constructor(mesh, parts) {
    const g = mesh.geometry, A = g.attributes, n = A.position.count, sk = mesh.skeleton; this.n = n; this.bones = sk.bones.map((b) => b.name); this.bi = Object.fromEntries(this.bones.map((b, i) => [b, i]));
    this.index = g.index ? Array.from(g.index.array) : [...Array(n).keys()]; this.nb = this.bones.length;
    const at = sk.boneInverses.map((m) => new V3().setFromMatrixPosition(m.clone().invert())), h = at[this.bi.Head]; this.zup = h.z > h.y;
    const conv = (v) => (this.zup ? new V3(v.x, v.z, -v.y) : v.clone()); this.J = Object.fromEntries(this.bones.map((b, i) => [b, conv(at[i])]));
    this.toRaw = this.zup ? (p) => [p[0], -p[2], p[1]] : (p) => p; this.toU = new THREE.Matrix4(); if (this.zup) this.toU.set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
    this.P = new Float32Array(n * 3); this.dom = new Uint8Array(n); this.part = new Uint8Array(n); this.W = []; const pa = A.__part || A._part, v = new V3();
    for (let i = 0; i < n; i++) {
      const c = conv(v.fromBufferAttribute(A.position, i)); c.toArray(this.P, i * 3); this.part[i] = pa ? Math.round(pa.getX(i)) : 0;
      const w = []; let b = 0, m = -1; for (let k = 0; k < 4; k++) { const q = A.skinWeight.getComponent(i, k), j = A.skinIndex.getComponent(i, k); if (q > 0.004) w.push([j, q]); if (q > m) { m = q; b = j; } } this.W.push(w); this.dom[i] = b;
    }
    this.low = Infinity; for (let i = 1; i < n * 3; i += 3) this.low = Math.min(this.low, this.P[i]); this.parts = parts; this.cuts = new Map(); this.made = new Map(); this.sockets = {};
    for (const b of sk.bones) for (const c of b.children) if (/^socket_/.test(c.name)) { c.updateMatrix(); this.sockets[c.name] = { bone: this.bi[b.name], m: this.toU.clone().multiply(sk.boneInverses[this.bi[b.name]].clone().invert()).multiply(c.matrix) }; }
  }
  // where the group's faces cross a plane: axis 1 = level y, axis 0 = level x
  cut(group, axis, at) {
    const key = group + axis + at.toFixed(4); let s = this.cuts.get(key); if (s) return s; s = []; const re = GROUP[group], ok = this.bones.map((b) => re.test(b)), P = this.P, I = this.index, a1 = axis === 1 ? 0 : 2, a2 = axis === 1 ? 2 : 1, half = group === 'legL' ? 1 : group === 'legR' ? -1 : 0;
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]]; if (!ok[this.dom[v[0]]] || !ok[this.dom[v[1]]] || !ok[this.dom[v[2]]]) continue; if (half && (P[v[0] * 3] + P[v[1] * 3] + P[v[2] * 3]) * half < 0) continue; const e = [];
      for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], da = P[a * 3 + axis] - at, db = P[b * 3 + axis] - at; if (da >= 0 === db >= 0) continue; const f = da / (da - db); e.push([P[a * 3 + a1] + (P[b * 3 + a1] - P[a * 3 + a1]) * f, P[a * 3 + a2] + (P[b * 3 + a2] - P[a * 3 + a2]) * f, a, b, f]); }
      if (e.length === 2) s.push(e);
    }
    this.cuts.set(key, s); return s;
  }
  // from (c1, c2) in direction (d1, d2): the outermost skin, as [distance, bends], or null
  ray(segs, c1, c2, d1, d2, max = 9) {
    let best = null, bd = -1, at = 0; const W = (e) => (e.w || (e.w = mixW(this.W[e[2]], this.W[e[3]], e[4])));
    for (const s of segs) { const a = s[0], b = s[1]; const ex = b[0] - a[0], ey = b[1] - a[1], den = d1 * ey - d2 * ex; if (Math.abs(den) < 1e-9) continue; const ox = a[0] - c1, oy = a[1] - c2, r = (ox * ey - oy * ex) / den, u = (ox * d2 - oy * d1) / den; if (r > 0 && r < max && u >= -1e-4 && u <= 1.0001 && r > bd) { bd = r; best = s; at = u; } }
    return best && [bd, mixW(W(best[0]), W(best[1]), at)];
  }
}
export function mixW(a, b, t) { const m = new Map(); for (const [i, w] of a) m.set(i, w * (1 - t)); for (const [i, w] of b) m.set(i, (m.get(i) || 0) + w * t); return tidy([...m]); }
function tidy(l) { l = l.filter((x) => x[1] > 0.004).sort((x, y) => y[1] - x[1]).slice(0, 4); let s = 0; for (const x of l) s += x[1]; return l.map((x) => [x[0], x[1] / (s || 1)]); }

// ---------- building pieces
const DEG = Math.PI / 180;
export class Builder {
  constructor(body, ctx = {}) { this.B = body; this.ctx = ctx; this.tris = []; this.cover = []; }
  bone(...l) { const o = []; for (let i = 0; i < l.length; i += 2) if (this.B.bi[l[i]] !== undefined && l[i + 1] > 0) o.push([this.B.bi[l[i]], l[i + 1]]); return tidy(o); }
  tri(a, b, c, role) { this.tris.push([a, b, c, role]); }
  quad(a, b, c, d, role) { this.tri(a, b, c, role); this.tri(a, c, d, role); }
  // rows of corners joined into a skin; role(row, col) picks the paint, or null for a gap
  skin(rows, role, closed) {
    const n = rows[0].length;
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < (closed ? n : n - 1); c++) { const q = role(r, c); if (!q) continue; const d = (c + 1) % n; this.quad(rows[r][c], rows[r + 1][c], rows[r + 1][d], rows[r][d], q); }
  }
  // A band around the trunk or a leg. rings: [level, distance from the skin, paint of the band below it]. angs in degrees, 0 = front, 90 = the body's left.
  ringsY({ group, cx = 0, cz = 0, rings, angs, closed = true, lim, hull, shape, weight, role }) {
    const fx = typeof cx === 'function' ? cx : () => cx, fz = typeof cz === 'function' ? cz : () => cz;
    const rows = rings.map(([y, grow], ri) => {
      const X = fx(y), Z = fz(y), seg = this.B.cut(group === 'torso' && y < -0.03 ? 'legs' : group, 1, y), L = lim ? lim(y) : 9; let hit = angs.map((a) => this.B.ray(seg, X, Z, Math.sin(a * DEG), Math.cos(a * DEG)));
      hit = fill(hit, [group, y]); if (hull) { const r = hit.map((h) => h[0]); hit = hit.map((h, i) => [Math.max(...r.map((q, j) => { const d = Math.cos((angs[i] - angs[j]) * DEG); return d > 0.3 ? q * d : 0; })), h[1]]); }
      return angs.map((a, i) => { const s = Math.sin(a * DEG), c = Math.cos(a * DEG); let d = hit[i][0] + grow + (shape ? shape(a, y, ri) : 0); if (Math.abs(s) * d > L) d = L / Math.abs(s); const p = [X + s * d, y, Z + c * d]; return { p, w: weight ? weight(p, hit[i][1], y, a) : hit[i][1] }; });
    });
    this.skin(rows, role || ((r) => rings[r][2]), closed); return rows;
  }
  // A band around an arm. rings: [distance out from the middle, distance from the skin, paint]. angs: 0 = up, 90 = front. side 1 = left, -1 = right.
  ringsX({ group, side, rings, angs, closed = true, shape, weight, role, cy, cz }) {
    const J = this.B.J, S = side > 0 ? 'L' : 'R', a = J['UpperArm' + S], b = J['LowerArm' + S], c = J['Palm' + S];
    const mid = (x) => { const q = Math.abs(x), X = [a, b, c].map((v) => Math.abs(v.x)); const f = (i, k) => (k - X[i]) / (X[i + 1] - X[i]); return q < X[0] ? [a.y - 0.02, a.z] : q < X[1] ? [a.y - 0.02 + (b.y - a.y + 0.02) * f(0, q), a.z + (b.z - a.z) * f(0, q)] : q < X[2] ? [b.y + (c.y - b.y) * f(1, q) * 0.4, b.z + (c.z - b.z) * f(1, q)] : [b.y + (c.y - b.y) * 0.4, c.z]; };
    const rows = rings.map(([x, grow], ri) => {
      const m = mid(x), Y = cy ?? m[0], Z = cz ?? m[1], seg = this.B.cut(group + S, 0, x * side), hit = fill(angs.map((q) => this.B.ray(seg, Z, Y, Math.sin(q * DEG), Math.cos(q * DEG), 0.16)), [group + S, x]);
      return angs.map((q, i) => { const d = hit[i][0] + grow + (shape ? shape(q, x, ri) : 0), p = [x * side, Y + Math.cos(q * DEG) * d, Z + Math.sin(q * DEG) * d]; return { p, w: weight ? weight(p, hit[i][1], x, q) : hit[i][1] }; });
    });
    const R = role || ((r) => rings[r][2]); if (side > 0) this.skin(rows, R, closed); else this.skin(rows.map((r) => [...r].reverse()), (r, k) => R(r, angs.length - 1 - (closed ? (k + 1) % angs.length : k + 1) ), closed); return rows;
  }
  // stiff shape: rings around a centre line, all moving with one bone. rows: [y, half width, front depth, back depth, paint, z shift]
  dome({ x = 0, z = 0, rows, angs, w, role, closed = true, bend }) {
    const R = rows.map(([y, rx, rf, rb, , dz = 0]) => angs.map((a) => { const s = Math.sin(a * DEG), c = Math.cos(a * DEG); let p = [x + s * rx, y, z + dz + c * (c > 0 ? rf : rb)]; if (bend) p = bend(p, a, y); return { p, w }; }));
    this.skin(R, role || ((r) => rows[r][4]), closed); return R;
  }
  // a three.js shape placed by a matrix, moving with w
  solid(geo, m, w, role) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, v = new V3(), l = []; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); l.push({ p: v.toArray(), w }); }
    for (let i = 0; i < l.length; i += 3) this.tri(l[i], l[i + 1], l[i + 2], typeof role === 'function' ? role(i / 3, l[i], l[i + 1], l[i + 2]) : role);
  }
  put(geo, { at = [0, 0, 0], rot = [0, 0, 0], size = 1, w, role }) { this.solid(geo, new THREE.Matrix4().compose(new V3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), Array.isArray(size) ? new V3(...size) : new V3(size, size, size)), w, role); }
  hide(group, axis, lo, hi) { this.cover.push([group, axis, lo, hi]); }
  leg(side) { const S = side > 0 ? 'L' : 'R', a = this.B.J['UpperLeg' + S], b = this.B.J['LowerLeg' + S], c = this.B.J['Foot' + S]; const at = (k) => (y) => (y > b.y ? a[k] + (b[k] - a[k]) * Math.min(1, Math.max(0, (a.y - y) / (a.y - b.y))) : b[k] + (c[k] - b[k]) * Math.min(1, (b.y - y) / (b.y - c.y))); return { group: 'leg' + S, cx: at('x'), cz: at('z') }; }
  get spine() { const a = this.B.J.Hips, b = this.B.J.Torso, c = this.B.J.Neck; return (y) => (y < a.y ? a.z - 0.03 : y < b.y ? a.z - 0.03 + (b.z - a.z) * (y - a.y) / (b.y - a.y) : b.z - 0.03 + (c.z - b.z) * Math.min(1, (y - b.y) / (c.y - b.y))); }
}
function fill(h, at) { const n = h.length; if (h.every(Boolean)) return h; if (!h.some(Boolean)) return (console.warn('worn gear: no skin at ' + at), h.map(() => [0.05, [[0, 1]]])); return h.map((x, i) => { if (x) return x; for (let k = 1; k < n; k++) { const a = h[(i + k) % n], b = h[(i - k + n) % n]; if (a && b) return [(a[0] + b[0]) / 2, a[1]]; if (a || b) return a || b; } }); }

// faces that meet at a soft angle share their light; sharp ones keep an edge
function creased(tris, cosMax) {
  const n = tris.length, F = new Float32Array(n * 3), N = new Float32Array(n * 9), at = new Map(), a = new V3(), b = new V3(), c = new V3(); const key = (p) => ((Math.round(p[0] * 1500) + 4096) * 8192 + Math.round(p[1] * 1500) + 4096) * 8192 + Math.round(p[2] * 1500) + 4096;
  tris.forEach((t, i) => { a.fromArray(t[0].p); b.fromArray(t[1].p).sub(a); c.fromArray(t[2].p).sub(a); b.cross(c); const l = b.length(); if (l > 1e-12) b.multiplyScalar(1 / l); b.toArray(F, i * 3); t.area = l; for (let k = 0; k < 3; k++) { const q = key(t[k].p); let s = at.get(q); if (!s) at.set(q, (s = [])); s.push(i); } });
  tris.forEach((t, i) => { const fx = F[i * 3], fy = F[i * 3 + 1], fz = F[i * 3 + 2]; for (let k = 0; k < 3; k++) { let x = 0, y = 0, z = 0; for (const j of at.get(key(t[k].p))) { const gx = F[j * 3], gy = F[j * 3 + 1], gz = F[j * 3 + 2]; if (gx * fx + gy * fy + gz * fz > cosMax) { x += gx * tris[j].area; y += gy * tris[j].area; z += gz * tris[j].area; } } const l = Math.hypot(x, y, z) || 1; N[i * 9 + k * 3] = x / l; N[i * 9 + k * 3 + 1] = y / l; N[i * 9 + k * 3 + 2] = z / l; } });
  return N;
}

const pieceKey = (kind, opt, ctx) => kind + JSON.stringify(opt) + JSON.stringify(ctx);
const SLOT_ORDER = ['legs', 'feet', 'body', 'hands', 'head', 'shield', 'cape'];
export class Wardrobe {
  constructor(SM) { this.SM = SM; this.bodies = new Map(); }
  // does this item have a look when worn?
  has(id) { return !!LOOKS[id]; }
  body(actor) { let b = this.bodies.get(actor.id); if (!b) { let mesh; this.SM.src.get(actor.id).scene.traverse((o) => { if (o.isSkinnedMesh && o.name === 'body') mesh = o; }); this.bodies.set(actor.id, (b = new Body(mesh, this.SM.manifest.bodies[actor.id].parts))); } return b; }
  piece(B, kind, opt, ctx) { // the shape of one piece on one body, kept for the next person who wears it
    const key = pieceKey(kind, opt, ctx); let s = B.made.get(key); if (s) return s; const b = new Builder(B, ctx); PIECES[kind](b, opt, ctx);
    const N = creased(b.tris, 0.8), m = b.tris.length * 3; s = { n: m, pos: new Float32Array(m * 3), nor: new Int8Array(m * 3), roles: [], si: new Uint8Array(m * 4), sw: new Uint8Array(m * 4), cover: b.cover };
    b.tris.forEach((t, i) => { s.roles.push(t[3]); for (let k = 0; k < 3; k++) { const v = i * 3 + k, p = B.toRaw(t[k].p), q = B.toRaw([N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]); for (let j = 0; j < 3; j++) { s.pos[v * 3 + j] = p[j]; s.nor[v * 3 + j] = Math.round(q[j] * 127); } let sum = 0; t[k].w.forEach(([bi, w], j) => { s.si[v * 4 + j] = bi; s.sw[v * 4 + j] = Math.round(w * 255); sum += s.sw[v * 4 + j]; }); s.sw[v * 4] += 255 - sum; } });
    B.made.set(key, s); return s;
  }
  // Finds the foot and shin joints once. false for bodies built another way.
  ankles(actor) {
    if (actor.feet !== undefined) return !!actor.feet; let mesh; actor.object.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; }); actor.feet = null; if (!mesh) return false;
    const sk = mesh.skeleton, bone = (n) => sk.bones.findIndex((b) => b.name === n), l = ['L', 'R'].map((q) => [bone('Foot' + q), bone('LowerLeg' + q)]); if (l.flat().some((i) => i < 0) || l.some(([f, s]) => sk.bones[f].parent === sk.bones[s])) return false;
    actor.feet = l.map(([f, s]) => [sk.bones[f], sk.bones[s], new V3().setFromMatrixPosition(sk.boneInverses[f].clone().invert()).applyMatrix4(sk.boneInverses[s]), sk.bones[f].parent]); return true;
  }
  // the shapes a set of items needs, as [piece, options, what else is worn, paint]
  plan(ids) {
    const on = {}, ctx = {}; for (const id of ids) { const L = LOOKS[id]; if (L) { on[L.slot] = { id, ...L }; ctx[L.slot] = L.kind; } } // ctx: pieces under or over each other
    return [on, SLOT_ORDER.filter((s) => on[s]).flatMap((s) => on[s].pieces.map(([kind, opt = {}]) => [kind, opt, Object.fromEntries((PIECES[kind].uses || []).filter((u) => ctx[u]).map((u) => [u, ctx[u]])), on[s].paint]))];
  }
  // Makes one missing shape; true once nothing is missing. For people who arrive while you play: one shape a frame, then wear().
  ready(actor, ids) { const B = this.body(actor); for (const [k, o, c] of this.plan(ids)[1]) if (!B.made.has(pieceKey(k, o, c))) { this.piece(B, k, o, c); return false; } return true; }
  // Dress an actor in these items (ids; slots are known from the looks). An empty list gives the plain body back.
  wear(actor, ids) {
    let mesh = actor.wornMesh; if (!mesh) { actor.object.traverse((o) => { if (o.isSkinnedMesh && o.name === 'body') mesh = o; }); if (!mesh) return; actor.wornMesh = mesh; actor.plain = { geo: mesh.geometry, mat: mesh.material, sk: mesh.skeleton }; }
    this.ankles(actor);
    const plain = actor.plain, [on, plan] = this.plan(ids);
    if (mesh.geometry !== plain.geo) mesh.geometry.dispose(); actor.cape = null;
    if (!Object.keys(on).length) { mesh.geometry = plain.geo; mesh.material = plain.mat; if (mesh.skeleton !== plain.sk) { mesh.skeleton.dispose(); mesh.bind(plain.sk, mesh.bindMatrix); } return; }
    const B = this.body(actor), list = plan.map(([k, o, c, paint]) => [this.piece(B, k, o, c), paint]);
    if (on.cape) this.capeBones(actor, mesh, B);
    // the body, without what is fully hidden
    const cov = list.flatMap(([s]) => s.cover), hid = new Uint8Array(B.n), hairPart = B.parts.map((p) => /^Hair/.test(p)), eyes = B.parts.map((p) => /^(Hair|Eyes)/.test(p)), P = B.P;
    for (const [group, axis, lo, hi] of cov) { const re = group === 'hair' ? null : GROUP[group]; const ok = re && B.bones.map((b) => re.test(b) && !(/^leg[LR]/.test(group) && /^(Body|Hips|Abdomen)$/.test(b))); for (let i = 0; i < B.n; i++) { const v = P[i * 3 + axis]; if (v > lo && v < hi && (re ? ok[B.dom[i]] && !(eyes[B.part[i]] && B.bones[B.dom[i]] === 'Head') : hairPart[B.part[i]] && B.bones[B.dom[i]] === 'Head')) hid[i] = 1; } }
    const keep = []; for (let t = 0; t < B.index.length; t += 3) { const [a, b, c] = [B.index[t], B.index[t + 1], B.index[t + 2]]; if (!(hid[a] && hid[b] && hid[c])) keep.push(a, b, c); }
    const total = B.n + list.reduce((q, [s]) => q + s.n, 0), src = plain.geo.attributes, pos = new Float32Array(total * 3), nor = new Int8Array(total * 3), col = new Uint8Array(total * 3), gear = new Uint8Array(total * 2), si = new Uint8Array(total * 4), sw = new Uint8Array(total * 4);
    const tint = {}; for (const s of SLOT_ORDER) if (on[s] && on[s].body) for (const k in on[s].body) tint[k] = on[s].body[k]; const partOf = this.tints(B, tint, on);
    for (let i = 0; i < B.n; i++) {
      pos[i * 3] = src.position.getX(i); pos[i * 3 + 1] = src.position.getY(i); pos[i * 3 + 2] = src.position.getZ(i); nor[i * 3] = src.normal.getX(i) * 127; nor[i * 3 + 1] = src.normal.getY(i) * 127; nor[i * 3 + 2] = src.normal.getZ(i) * 127;
      const c = partOf(i); if (c) { col.set(c[0], i * 3); gear[i * 2] = c[1]; } else { col[i * 3] = src.color.getX(i) * 255; col[i * 3 + 1] = src.color.getY(i) * 255; col[i * 3 + 2] = src.color.getZ(i) * 255; }
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = src.skinIndex.getComponent(i, k); sw[i * 4 + k] = Math.round(src.skinWeight.getComponent(i, k) * 255); }
    }
    let at = B.n; for (const [s, paint] of list) {
      pos.set(s.pos, at * 3); nor.set(s.nor, at * 3); si.set(s.si, at * 4); sw.set(s.sw, at * 4); const pal = {};
      s.roles.forEach((r, t) => { const q = pal[r] || (pal[r] = colour(PAINT[paint][r] || PAINT.common[r] || '#ff00ff')); for (let k = 0; k < 3; k++) { const v = at + t * 3 + k; col.set(q[0], v * 3); gear[v * 2] = q[1]; gear[v * 2 + 1] = q[2]; } }); for (let k = 0; k < s.n; k++) keep.push(at + k); at += s.n;
    }
    const g = new THREE.BufferGeometry(), F = (a, n, z) => new THREE.BufferAttribute(a, n, z);
    g.setAttribute('position', F(pos, 3)); g.setAttribute('normal', F(nor, 3, true)); g.setAttribute('color', F(col, 3, true)); g.setAttribute('gear', F(gear, 2, true)); g.setAttribute('skinIndex', F(si, 4)); g.setAttribute('skinWeight', F(sw, 4, true)); g.setIndex(keep);
    mesh.geometry = g; mesh.material = wornMaterial(); actor.wornTris = keep.length / 3;
  }
  // cloth and skin that stays in sight under the gear, by body part and place
  tints(B, tint, on) {
    const pal = {}; for (const k in tint) pal[k] = colour(tint[k]); const J = B.J, wrist = Math.abs(J.PalmL.x), P = B.P, D = B.dom, bones = B.bones, parts = B.parts;
    if (!Object.keys(pal).length) return () => null;
    return (i) => {
      const b = bones[D[i]], p = parts[B.part[i]]; if (b === 'Head' || b === 'Neck' || p === 'Attachment') return null; const x = Math.abs(P[i * 3]), y = P[i * 3 + 1];
      if (/Thumb|Palm|Hand|Fingers/.test(b) || (/LowerArm/.test(b) && x > wrist - 0.02)) return pal.hand || null;
      if (/Arm/.test(b)) return p !== 'Skin' ? pal.sleeve || null : pal.fore || null;
      if (/Shoulder|Torso/.test(b) || (/Abdomen|Body|Hips/.test(b) && y > 0.03)) return p === 'Skin' && y > 0.6 ? null : pal.trunk || null;
      if (y < -0.862) return pal.foot || null; return pal.leg || null;
    };
  }
  // two extra joints let a cape swing: one at the shoulders, one at the hips
  capeBones(actor, mesh, B) {
    if (!actor.capeB) {
      const sk = actor.plain.sk, T = sk.bones[B.bi.Torso], bones = [...sk.bones], inv = [...sk.boneInverses]; actor.capeB = [];
      const raw = new THREE.Matrix4().copy(B.toU).invert(); let parent = T, pInv = sk.boneInverses[B.bi.Torso];
      for (const at of CAPE_AT) { const b = new THREE.Bone(), M = raw.clone().multiply(new THREE.Matrix4().makeTranslation(...at)); pInv.clone().multiply(M).decompose(b.position, b.quaternion, b.scale); b.userData.q = b.quaternion.clone(); parent.add(b); parent = b; pInv = M.clone().invert(); bones.push(b); inv.push(pInv); actor.capeB.push(b); }
      actor.capeSk = [bones, inv]; actor.swing = [0, 0, 0, 0];
    }
    if (mesh.skeleton === actor.plain.sk) mesh.bind(new THREE.Skeleton(...actor.capeSk), mesh.bindMatrix); actor.cape = actor.swing;
  }
  // Capes: hang down, stream back with speed (metres a second), settle softly.
  tick(actor, dt, speed = 0) {
    if (actor.feet) for (const [foot, shin, at, root] of actor.feet) { // the pack's walk leaves the feet behind the shins, which would stretch the boots: keep them on the ankle
      let b = shin; _m.identity(); while (b && b !== root) { b.updateMatrix(); _m.premultiply(b.matrix); b = b.parent; } foot.position.copy(at).applyMatrix4(_m);
    }
    const s = actor.cape; if (!s) return; s[3] += dt; const v = Math.min(5, speed), T = actor.capeB[0].parent; T.getWorldQuaternion(_q); _v.set(0, 1, 0).applyQuaternion(actor.object.getWorldQuaternion(_r).invert().multiply(_q).multiply(actor.capeUp || (actor.capeUp = upOf(actor, T))));
    const lean = Math.atan2(_v.z, _v.y), flat = _v.y < 0.4, wave = Math.sin(s[3] * (2 + v * 2.2)) * (0.012 + v * 0.014); // forward lean of the back
    const bent = Math.max(0, lean - 0.2), a = flat ? 0.02 : Math.max(-0.22, Math.min(1.25, 0.03 + v * 0.17 - Math.min(lean, 0.2) * 0.85 + Math.min(0.12, bent * 0.4) + wave)), b = flat ? 0 : Math.max(-0.7, v * 0.05 - bent * 1.3 + Math.sin(s[3] * (2 + v * 2.2) - 1.1) * (0.02 + v * 0.02)), k = Math.min(1, dt * 7); s[0] += (a - s[0]) * k; s[1] += (b - s[1]) * k;
    actor.capeB.forEach((c, i) => c.quaternion.copy(c.userData.q).multiply(_r.setFromAxisAngle(X, s[i])));
  }
}
export const CAPE_AT = [[0, 0.55, -0.13], [0, 0.02, -0.17]];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new V3(), X = new V3(1, 0, 0);
// turns the back's own axes into plain ones at rest, so its lean can be read
function upOf(actor, T) { const sk = actor.plain.sk, B = sk.boneInverses[sk.bones.indexOf(T)], q = new THREE.Quaternion(), zup = new V3().setFromMatrixPosition(sk.boneInverses[sk.bones.findIndex((b) => b.name === 'Head')].clone().invert()); B.decompose(new V3(), q, new V3()); if (zup.z > zup.y) q.multiply(new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2)); return q; }
const _c = new THREE.Color();
// '#rrggbb' or [colour, sheen 0-1, glow 0-1] -> [[r, g, b], sheen, glow] as bytes
function colour(c) { const [h, s = 0, g = 0] = Array.isArray(c) ? c : [c]; _c.set(h); return [[_c.r * 255, _c.g * 255, _c.b * 255].map(Math.round), Math.round(s * 255), Math.round(g * 255)]; }
