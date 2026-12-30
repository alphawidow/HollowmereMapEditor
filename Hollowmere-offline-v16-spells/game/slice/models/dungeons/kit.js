// Dungeon furniture, built in code: no files to download, a few hundred triangles each, drawn in the same flat-shaded,
// colour-per-corner look as slice/models. Every entry makes { pos, nor, col, flames } around its own origin: it stands on
// y = 0 and its front faces +Z. floor.js merges them into the floor and bakes the light in.
//
// KIT[kind] = { size: [tiles along X, tiles along Z], block, tall, build(b, o) }
//   block: you can't walk there.   tall: you can't see or shoot past it either.
// To add a piece, write a build function with b.box / b.cyl / b.slab / b.flame and list it at the bottom.
import * as THREE from 'three';

export const COL = {
  stone: '#8f8579', stone2: '#7b7267', dark: '#575049', pale: '#a0968a', earth: '#6a4e36', soil: '#4a3626', wood: '#6e4a2c', wood2: '#54371f',
  bone: '#d8cba8', bone2: '#b8a57e', bronze: '#a87838', iron: '#5a5d63', clay: '#a5623c', clay2: '#8a4e30', cloth: '#7a3228', cloth2: '#48583a', ash: '#2a2422', root: '#5b4229', moss: '#5d6a34', gold: '#c99a3c', black: '#0c090a',
  plank: '#8a6038', plank2: '#6f4b2b', tar: '#33261c', rope: '#b59a63', canvas: '#b8a88a', sea: '#3f6f6c', shell: '#d6b594', egg: '#d98a5e', wet: '#5c5a55', wet2: '#4b4a47', coin: '#e0b04a',
};
const lin = new Map(), color = (c) => { if (!lin.has(c)) { const k = new THREE.Color(c); lin.set(c, [k.r, k.g, k.b]); } return lin.get(c); };
const FACES = [[0, 1, 3, 2, 'x-'], [5, 4, 6, 7, 'x+'], [4, 0, 2, 6, 'z-'], [1, 5, 7, 3, 'z+'], [2, 3, 7, 6, 'y+'], [4, 5, 1, 0, 'y-']];

export class Builder {
  constructor(seed = 1) { this.pos = []; this.nor = []; this.col = []; this.flames = []; this.s = (seed * 2654435761) % 2147483647 || 7; }
  rnd() { return (this.s = (this.s * 48271) % 2147483647) / 2147483647; }
  j(a) { return (this.rnd() - 0.5) * 2 * a; }
  tri(a, b, c, col, k = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.nor.push(nx, ny, nz); this.col.push(col[0] * k, col[1] * k, col[2] * k); }
  }
  quad(a, b, c, d, col, k) { this.tri(a, b, c, col, k); this.tri(a, c, d, col, k); }
  // a stone block: centre x, z; bottom y; rough = how far its corners wander; taper = how much narrower the top is
  box(x, y, z, w, h, d, c, { ry = 0, rx = 0, rz = 0, rough = 0, taper = 0, vary = 0.12, skip = 'y-' } = {}) {
    const col = color(c), P = [], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v = new THREE.Vector3();
    for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) { const t = sy ? 1 - taper : 1; v.set(sx * w / 2 * t + this.j(rough), sy * h - h / 2 + (sy || rx || rz ? this.j(rough) : 0), sz * d / 2 * t + this.j(rough)).applyQuaternion(q); P[(sx > 0 ? 4 : 0) + (sy ? 2 : 0) + (sz > 0 ? 1 : 0)] = [v.x + x, v.y + y + h / 2, v.z + z]; }
    for (const [a, b, e, f, id] of FACES) { if (skip.includes(id) && !rx && !rz) continue; this.quad(P[a], P[b], P[e], P[f], col, 1 + this.j(vary)); }
    return this;
  }
  // upright round thing from a profile [[radius, height], ...]
  cyl(x, z, prof, n, c, { vary = 0.08, y = 0, rough = 0, cap = true, turn = 0 } = {}) {
    const col = color(c), ring = prof.map(([r, h]) => Array.from({ length: n }, (_, i) => { const a = turn + i / n * 6.2832, k = r + this.j(rough); return [x + Math.cos(a) * k, y + h, z + Math.sin(a) * k]; }));
    for (let i = 0; i < n; i++) { const i2 = (i + 1) % n, k = 1 + this.j(vary); for (let r = 0; r + 1 < ring.length; r++) this.quad(ring[r][i2], ring[r][i], ring[r + 1][i], ring[r + 1][i2], col, k); if (cap) { const t = ring[ring.length - 1]; this.tri(t[i2], t[i], [x, y + prof[prof.length - 1][1], z], col, k); } }
    return this;
  }
  // a rod from a to b
  rod(a, b, r, c, n = 5) {
    const col = color(c), A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = d.clone().cross(u), r2 = Array.isArray(r) ? r : [r, r];
    const R = (O, q) => Array.from({ length: n }, (_, i) => { const t = i / n * 6.2832; return [O.x + (u.x * Math.cos(t) + w.x * Math.sin(t)) * q, O.y + (u.y * Math.cos(t) + w.y * Math.sin(t)) * q, O.z + (u.z * Math.cos(t) + w.z * Math.sin(t)) * q]; });
    const p = R(A, r2[0]), q = R(B, r2[1]); for (let i = 0; i < n; i++) { const i2 = (i + 1) % n; this.quad(p[i], p[i2], q[i2], q[i], col, 1 + this.j(0.08)); this.tri(q[i], q[i2], b, col); this.tri(p[i2], p[i], a, col); } return this;
  }
  bones(x, y, z, r, n) { for (let i = 0; i < n; i++) { const a = this.rnd() * 6.28, d = this.rnd() * r, t = this.rnd() * 6.28, l = 0.14 + this.rnd() * 0.12, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; this.rod([X - Math.cos(t) * l, y + 0.03 + this.rnd() * 0.06, Z - Math.sin(t) * l], [X + Math.cos(t) * l, y + 0.03 + this.rnd() * 0.05, Z + Math.sin(t) * l], 0.022, i % 3 ? COL.bone : COL.bone2, 4); } return this; }
  skull(x, y, z, ry = 0) { const c = Math.cos(ry), s = Math.sin(ry), at = (a, b) => [x + a * c + b * s, z - a * s + b * c]; this.box(x, y + 0.05, z, 0.17, 0.15, 0.2, COL.bone, { ry, taper: 0.25, vary: 0.05 }); let q = at(0, 0.05); this.box(q[0], y, q[1], 0.11, 0.07, 0.13, COL.bone2, { ry }); for (const e of [-0.042, 0.042]) { q = at(e, 0.1); this.box(q[0], y + 0.09, q[1], 0.045, 0.05, 0.02, COL.ash, { ry, skip: '' }); } return this; }
  flame(x, y, z, size = 0.5, c = 'fire') { this.flames.push([x, y, z, size, c]); return this; }
}

const lidStone = (b, x, y, z, w, d, o = {}) => { b.box(x, y, z, w, 0.16, d, COL.pale, { rough: 0.015, ...o }); return b; };
function coffinBox(b) { // the stone chest itself, 2.6 x 0.95
  b.box(0, 0, 0, 2.7, 0.14, 1.0, COL.stone2, { rough: 0.02 });
  for (const z of [-0.4, 0.4]) b.box(0, 0.14, z, 2.55, 0.58, 0.14, COL.stone, { rough: 0.012 }); for (const x of [-1.2, 1.2]) b.box(x, 0.14, 0, 0.15, 0.58, 0.72, COL.stone, { rough: 0.012 });
  for (const x of [-0.8, 0, 0.8]) { b.box(x, 0.3, 0.475, 0.42, 0.26, 0.03, COL.dark, { vary: 0.05 }); b.box(x, 0.36, 0.49, 0.1, 0.14, 0.03, COL.bronze, { vary: 0.05 }); }
  b.box(0, 0.16, 0, 2.3, 0.04, 0.7, COL.ash);
}
// ---------- cargo and ship's parts, shared by several pieces
function cargo(b, x, y, z, s, ry) { const h = s * 0.92, c = b.rnd() < 0.5 ? COL.plank : COL.plank2, C = Math.cos(ry), S = Math.sin(ry), at = (a, d) => [x + a * C + d * S, z - a * S + d * C]; b.box(x, y, z, s * 0.94, h, s * 0.94, c, { ry, vary: 0.06 }); for (const [a, d, w, l] of [[0, s * 0.47, s, 0.05], [0, -s * 0.47, s, 0.05], [s * 0.47, 0, 0.05, s], [-s * 0.47, 0, 0.05, s]]) { const [X, Z] = at(a, d); b.box(X, y + h - 0.09 * s, Z, w, 0.1 * s, l, COL.wood2, { ry }); } }
function cask(b, x, y, z, s) { b.cyl(x, z, [[0.3 * s, 0], [0.37 * s, 0.25 * s], [0.38 * s, 0.45 * s], [0.36 * s, 0.65 * s], [0.3 * s, 0.9 * s]], 10, b.rnd() < 0.5 ? COL.plank : COL.wood, { y, vary: 0.14, turn: b.rnd() * 6 }); for (const h of [0.14, 0.72]) b.cyl(x, z, [[0.352 * s, h * s], [0.362 * s, (h + 0.07) * s]], 10, COL.iron, { y, cap: false, vary: 0.03 }); }
function lying(b, x, y, z, s) { b.rod([x - 0.42 * s, y + 0.34 * s, z], [x, y + 0.34 * s, z], [0.28 * s, 0.36 * s], COL.plank2, 9); b.rod([x, y + 0.34 * s, z], [x + 0.42 * s, y + 0.34 * s, z], [0.36 * s, 0.28 * s], COL.plank2, 9); }
function powder(b, x, y, z, s) { b.cyl(x, z, [[0.18 * s, 0], [0.23 * s, 0.16 * s], [0.23 * s, 0.38 * s], [0.18 * s, 0.55 * s]], 9, '#5b3a24', { y, vary: 0.08 }); b.cyl(x, z, [[0.236 * s, 0.22 * s], [0.236 * s, 0.33 * s]], 9, '#a33524', { y, cap: false, vary: 0.03 }); }
function glass(b, x, y, z) { b.cyl(x, z, [[0.1, y], [0.13, y + 0.04]], 6, COL.iron); b.cyl(x, z, [[0.1, y + 0.04], [0.11, y + 0.3]], 6, '#ffa83a', { cap: false }); b.cyl(x, z, [[0.14, y + 0.3], [0.05, y + 0.4]], 6, COL.iron); b.flame(x, y + 0.18, z, 0.34); }
function hull(b, x, y, z, L, w, h, c, c2) { const n = 8, st = (t) => Math.max(0.05, Math.sin(Math.min(1, (t + 0.12) * 1.25) * 1.571) * (t > 0.62 ? 1 - (t - 0.62) * 1.5 : 1)); for (let i = 0; i < n; i++) { const a = i / n, d = (i + 1) / n, A = st(1 - a) * w / 2, D = st(1 - d) * w / 2, za = z - L / 2 + a * L, zd = z - L / 2 + d * L, ka = h * (1 + (a - 0.5) ** 2 * 0.9), kd = h * (1 + (d - 0.5) ** 2 * 0.9), col = color(i % 2 ? c : c2); for (const s of [-1, 1]) { const o = [[x + s * A * 0.55, y, za], [x + s * D * 0.55, y, zd], [x + s * D, y + kd, zd], [x + s * A, y + ka, za]]; if (s > 0) o.reverse(); b.quad(...o, col, 1 + b.j(0.06)); const q = o.map(([X, Y, Z]) => [X - s * 0.05, Y + 0.02, Z]).reverse(); b.quad(...q, color(c2), 0.8); b.rod([x + s * A, y + ka, za], [x + s * D, y + kd, zd], 0.045, COL.wood2, 4); } b.quad([x - A * 0.55, y + 0.05, za], [x - D * 0.55, y + 0.05, zd], [x + D * 0.55, y + 0.05, zd], [x + A * 0.55, y + 0.05, za], color(c2), 0.75); } }
const BUILD = {
  pillar(b) { // three rough drums and a flat capstone
    b.box(0, 0, 0, 0.98, 0.22, 0.98, COL.stone2, { rough: 0.04 }); let y = 0.2, w = 0.8; for (let i = 0; i < 3; i++) { const h = 0.62 + b.rnd() * 0.16; b.box(b.j(0.02), y, b.j(0.02), w, h, w, i % 2 ? COL.stone : COL.stone2, { ry: b.j(0.12), rough: 0.035, taper: 0.03 }); y += h - 0.01; w -= 0.03; } b.box(0, y, 0, 1.06, 0.2, 1.06, COL.pale, { rough: 0.04 });
  },
  orthostat(b) { const h = 1.9 + b.rnd() * 0.45; b.box(0, 0, 0, 0.85 + b.rnd() * 0.35, h, 0.34, b.rnd() < 0.5 ? COL.stone : COL.stone2, { rough: 0.07, taper: 0.12, rx: -0.03 }); },
  doorframe(b, o) { // o.w = how wide the opening is, in tiles
    const w = o.w || 3; for (const s of [-1, 1]) { b.box(s * (w / 2 + 0.22), 0, 0, 0.62, 2.0, 0.8, s > 0 ? COL.stone : COL.stone2, { rough: 0.05, taper: 0.06 }); }
    const n = w > 3 ? 3 : 1, L = (w + 1.5) / n; for (let i = 0; i < n; i++) b.box((i - (n - 1) / 2) * L, 2.0 + b.j(0.03), b.j(0.03), L - 0.03, 0.4, 0.8, i % 2 ? COL.stone : COL.pale, { rough: 0.05, vary: 0.18 }); if (n > 1) b.box(0, 2.38, 0, L * 1.3, 0.24, 0.6, COL.stone2, { rough: 0.05, taper: 0.1 }); for (const x of [-0.5, 0, 0.5]) b.box(x * w * 0.6, 2.1, 0.43, 0.22, 0.2, 0.04, COL.dark, { vary: 0.03 });
  },
  stairs_down(b) { // a flight sinking away from you (toward -Z) into the dark; the floor has a hole here
    const n = 8; for (let i = 0; i < n; i++) b.box(0, -0.3 * (i + 1) - 0.3, 1.75 - i * 0.5, 2.7, 0.3 + 0.3, 0.52, i % 2 ? COL.stone : COL.stone2, { rough: 0.02 });
    for (const s of [-1, 1]) { b.box(s * 1.42, -2.9, 0, 0.16, 2.92, 4, COL.dark, { vary: 0.03 }); b.box(s * 1.44, 0, 0, 0.3, 0.26, 4.1, COL.pale, { rough: 0.03 }); } b.box(0, 0, -2.0, 3.1, 0.3, 0.3, COL.pale, { rough: 0.03 }); b.box(0, -2.9, -1.98, 2.7, 2.9, 0.1, COL.black, { vary: 0 });
  },
  stairs_up(b, o) { // a flight climbing away from you (toward -Z)
    const n = 8; for (let i = 0; i < n; i++) b.box(0, 0, 1.75 - i * 0.5, 2.6, 0.27 * (i + 1), 0.52, i % 2 ? COL.stone : COL.stone2, { rough: 0.02 });
    for (const s of [-1, 1]) { b.box(s * 1.42, 0, 1.3, 0.3, 0.9, 1.4, COL.stone2, { rough: 0.03 }); b.box(s * 1.42, 0, 0, 0.3, 1.6, 1.4, COL.stone, { rough: 0.03 }); b.box(s * 1.42, 0, -1.35, 0.3, 2.3, 1.4, COL.stone2, { rough: 0.03 }); }
  },
  tunnel_up(b) { // earth and stones dug out by hand, climbing to the open air
    for (let i = 0; i < 9; i++) b.box(b.j(0.12), 0, 1.7 - i * 0.45, 2.7 - i * 0.06, 0.16 + 0.25 * i, 0.6, i % 3 ? COL.earth : COL.soil, { rough: 0.1 });
    for (let i = 0; i < 16; i++) { const s = b.rnd() < 0.5 ? -1 : 1, t = b.rnd(); b.box(s * (1.05 + b.rnd() * 0.4), t * 1.7, 1.7 - t * 3.6, 0.3 + b.rnd() * 0.4, 0.3 + b.rnd() * 0.3, 0.3 + b.rnd() * 0.4, b.rnd() < 0.6 ? COL.stone2 : COL.soil, { ry: b.rnd() * 3, rough: 0.07 }); }
    for (let i = 0; i < 7; i++) { const x = b.j(1.2); b.rod([x, 2.5, -1.6 + b.j(0.5)], [x + b.j(0.35), 1.7 - b.rnd() * 0.5, -1.0 + b.j(0.5)], [0.045, 0.015], COL.root, 4); }
  },
  sarcophagus(b) { coffinBox(b); lidStone(b, 0, 0.72, 0, 2.78, 1.06); b.box(0, 0.88, 0, 2.0, 0.1, 0.5, COL.pale, { rough: 0.02, taper: 0.15 }); b.box(-0.85, 0.98, 0, 0.32, 0.1, 0.32, COL.stone, { taper: 0.2 }); },
  sarcophagus_open(b) { coffinBox(b); lidStone(b, 0.25, 0.72, 0.42, 2.7, 1.0, { ry: 0.16, rx: 0.38 }); b.bones(-0.8, 0.2, -0.1, 0.25, 5); },
  sarcophagus_chief(b) { // the chieftain's: bronze bands, the lid cracked across and pushed up from inside
    b.box(0, 0, 0, 2.95, 0.2, 1.7, COL.stone2, { rough: 0.02 }); for (const z of [-0.62, 0.62]) b.box(0, 0.2, z, 2.75, 0.8, 0.2, COL.pale, { rough: 0.015 }); for (const x of [-1.28, 1.28]) b.box(x, 0.2, 0, 0.2, 0.8, 1.1, COL.pale, { rough: 0.015 });
    b.box(0, 0.22, 0, 2.4, 0.05, 1.1, COL.ash); for (const x of [-0.95, 0, 0.95]) { b.box(x, 0.2, 0.735, 0.14, 0.8, 0.05, COL.bronze); b.box(x, 0.2, -0.735, 0.14, 0.8, 0.05, COL.bronze); }
    b.box(-0.75, 1.02, 0.05, 1.45, 0.18, 1.62, COL.stone, { rough: 0.03, rz: 0.16 }); b.box(0.85, 0.98, -0.3, 1.3, 0.18, 1.6, COL.stone, { rough: 0.03, rz: -0.1, ry: 0.3 }); b.box(0.45, 0.0, 1.1, 0.5, 0.2, 0.4, COL.stone, { ry: 0.6, rough: 0.05 });
  },
  bed(b) { // a stone bed made ready and never used
    b.box(0, 0, 0, 2.7, 0.42, 1.0, COL.stone, { rough: 0.02 }); b.box(0, 0.42, 0, 2.5, 0.05, 0.85, COL.cloth, { vary: 0.03 }); b.box(-1.0, 0.45, 0, 0.42, 0.12, 0.66, COL.pale, { rough: 0.02 }); b.box(0.25, 0.47, 0.1, 1.5, 0.03, 0.1, COL.iron); b.box(-0.42, 0.47, 0.1, 0.06, 0.04, 0.34, COL.bronze);
  },
  bier(b, o) { // a slab on two feet with someone laid out on it
    for (const x of [-0.7, 0.7]) b.box(x, 0, 0, 0.3, 0.4, 0.62, COL.stone2, { rough: 0.02 }); b.box(0, 0.4, 0, 1.94, 0.13, 0.8, COL.stone, { rough: 0.02 });
    if (o.empty) return; b.skull(-0.75, 0.53, 0, 1.57); for (const x of [-0.45, -0.3, -0.15]) b.rod([x, 0.57, -0.17], [x, 0.57, 0.17], 0.025, COL.bone, 4); b.rod([-0.55, 0.58, 0], [0.05, 0.56, 0], 0.03, COL.bone2, 4); for (const z of [-0.1, 0.1]) { b.rod([0.08, 0.56, z], [0.75, 0.55, z * 1.3], 0.026, COL.bone, 4); } if (b.rnd() < 0.6) b.cyl(0.35, 0.02, [[0.27, 0.55], [0.22, 0.61], [0.06, 0.65]], 9, COL.cloth2);
  },
  urns(b) { for (const [x, z, s, c] of [[-0.22, -0.12, 1, COL.clay], [0.24, -0.06, 0.8, COL.clay2], [0, 0.26, 0.62, COL.clay]]) b.cyl(x, z, [[0.12 * s, 0], [0.24 * s, 0.22 * s], [0.25 * s, 0.42 * s], [0.12 * s, 0.62 * s], [0.16 * s, 0.7 * s]], 8, c); },
  urn_broken(b) { b.cyl(0, 0, [[0.12, 0], [0.24, 0.2], [0.24, 0.3]], 8, COL.clay2, { rough: 0.03, cap: false }); for (let i = 0; i < 6; i++) b.box(b.j(0.42), 0, b.j(0.42), 0.16, 0.03, 0.12, COL.clay, { ry: b.rnd() * 3 }); },
  sacks(b) { for (const [x, z, s] of [[-0.24, 0, 1], [0.26, 0.05, 0.85], [0.02, 0.28, 0.7]]) b.cyl(x, z, [[0.22 * s, 0], [0.27 * s, 0.18 * s], [0.2 * s, 0.4 * s], [0.06 * s, 0.5 * s], [0.11 * s, 0.58 * s]], 7, '#8d7750', { rough: 0.015 }); for (let i = 0; i < 9; i++) b.box(b.j(0.6), 0, 0.2 + b.rnd() * 0.5, 0.05, 0.03, 0.05, '#c2a25a'); },
  brazier(b) { for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; b.rod([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * 0.14, 0.8, Math.sin(a) * 0.14], 0.03, COL.iron, 4); } b.cyl(0, 0, [[0.14, 0.72], [0.34, 0.86], [0.38, 1.0]], 9, COL.iron, { cap: false }); b.cyl(0, 0, [[0.33, 0.93], [0.2, 0.99]], 8, '#ff8a30'); b.flame(0, 1.18, 0, 0.62); },
  torch(b) { b.box(0, 1.35, 0.03, 0.14, 0.3, 0.06, COL.iron); b.rod([0, 1.4, 0.06], [0, 1.78, 0.26], [0.035, 0.05], COL.wood2, 5); b.flame(0, 1.92, 0.3, 0.42); },
  candle_group(b, o) { for (const [x, z, h] of [[0, 0, 0.26], [0.13, 0.08, 0.17], [-0.12, 0.1, 0.13], [0.04, -0.14, 0.2]]) { b.cyl(x, z, [[0.045, 0], [0.04, h]], 6, '#e2d2a4'); b.flame(x, h + 0.07, z, 0.13, o.light || 'fire'); } b.cyl(0, 0, [[0.24, 0], [0.22, 0.025]], 8, '#c9b888'); },
  table(b) { for (const x of [-1.9, 0, 1.9]) b.box(x, 0, 0, 0.4, 0.62, 1.0, COL.stone2, { rough: 0.03 }); for (const x of [-1.6, 0.05, 1.66]) b.box(x, 0.62, 0, 1.64, 0.14, 1.5, COL.stone, { rough: 0.02 });
    for (let i = 0; i < 7; i++) { const x = -2.1 + i * 0.7, z = i % 2 ? 0.42 : -0.42; b.cyl(x, z, [[0.13, 0.76], [0.17, 0.79]], 8, COL.clay2); if (i % 3) b.cyl(x + 0.22, z * 0.6, [[0.05, 0.76], [0.065, 0.9]], 6, COL.bronze); } b.cyl(0.3, 0, [[0.1, 0.76], [0.2, 0.9], [0.09, 1.1], [0.12, 1.16]], 8, COL.clay); b.skull(-1.2, 0.76, 0.05, 0.5); },
  bench(b) { b.box(-1, 0, 0, 0.24, 0.32, 0.36, COL.stone2); b.box(1, 0, 0, 0.24, 0.32, 0.36, COL.stone2); b.box(0, 0.32, 0, 2.7, 0.1, 0.44, COL.stone, { rough: 0.02 }); },
  rubble(b) { for (let i = 0; i < 13; i++) { const a = b.rnd() * 6.28, d = b.rnd() * 0.85, s = 0.22 + b.rnd() * 0.38 * (1.2 - d); b.box(Math.cos(a) * d, Math.max(0, 0.35 * (0.8 - d)), Math.sin(a) * d, s, s * 0.8, s * 0.9, [COL.stone, COL.stone2, COL.dark, COL.earth][i % 4], { ry: b.rnd() * 3, rx: b.j(0.3), rough: 0.06 }); } b.cyl(0, 0, [[0.95, 0], [0.5, 0.25], [0.12, 0.36]], 9, COL.soil, { rough: 0.08 }); },
  pebbles(b) { for (let i = 0; i < 6; i++) { const s = 0.08 + b.rnd() * 0.15; b.box(b.j(0.55), 0, b.j(0.55), s, s * 0.6, s, i % 2 ? COL.stone : COL.dark, { ry: b.rnd() * 3, rough: 0.02 }); } },
  sealstone(b) { b.box(0, 0, 0, 1.35, 0.3, 0.9, COL.pale, { ry: b.j(0.5), rough: 0.07 }); b.box(0.2, 0.3, 0.05, 0.5, 0.04, 0.4, COL.stone2, { ry: 0.3 }); b.box(0.75, 0, 0.55, 0.4, 0.25, 0.35, COL.stone, { ry: 0.8, rough: 0.05 }); },
  stone(b, o) { // a carved standing stone; its mark glows faintly
    const h = 2.0 + b.rnd() * 0.3; b.box(0, 0, 0, 0.82, h, 0.42, COL.stone, { rough: 0.05, taper: 0.22 }); if (o.blank) return; for (const [x, y, w, k] of [[0, 1.45, 0.05, 0.36], [0.1, 1.55, 0.2, 0.05], [-0.09, 1.2, 0.18, 0.05]]) b.box(x, y, 0.2, w, k, 0.05, '#8fd0c4', { vary: 0.02 });
  },
  shipstone(b) { const h = 0.5 + b.rnd() * 0.35; b.box(0, 0, 0, 0.42, h, 0.36, COL.stone2, { rough: 0.05, taper: 0.25 }); },
  shields(b) { for (const [x, y, c] of [[-0.42, 1.25, COL.cloth], [0.42, 1.35, COL.cloth2]]) { b.rod([x, y, 0.02], [x, y, 0.09], 0.36, COL.wood2, 12); b.rod([x, y, 0.08], [x, y, 0.11], 0.31, c, 12); b.rod([x, y, 0.1], [x, y, 0.17], [0.1, 0.06], COL.bronze, 8); } b.rod([-0.75, 0.6, 0.05], [0.75, 2.0, 0.05], 0.022, COL.wood, 4); b.rod([0.75, 0.6, 0.06], [-0.75, 2.0, 0.06], 0.022, COL.wood, 4); for (const s of [-1, 1]) b.rod([s * 0.75, 2.0, 0.055], [s * 0.86, 2.12, 0.055], [0.05, 0.005], COL.iron, 4); },
  rack(b) { for (const x of [-0.8, 0.8]) { b.box(x, 0, 0, 0.1, 1.15, 0.34, COL.wood2); } b.box(0, 0.45, 0.05, 1.7, 0.07, 0.08, COL.wood); b.box(0, 1.0, 0.05, 1.7, 0.07, 0.08, COL.wood); for (let i = 0; i < 5; i++) { const x = -0.6 + i * 0.3; b.rod([x, 0.05, 0.26], [x + 0.03, 1.75 - (i % 2) * 0.35, 0.0], 0.022, COL.wood, 4); b.box(x + 0.03, 1.7 - (i % 2) * 0.35, 0, 0.09, 0.24, 0.03, i % 2 ? COL.bronze : COL.iron, { taper: 0.7 }); } },
  banner(b, o) { b.rod([-0.55, 2.1, 0.08], [0.55, 2.1, 0.08], 0.03, COL.wood2, 5); const c = o.c || COL.cloth, h = 1.35; b.box(-0.22, 2.1 - h, 0.08, 0.44, h, 0.03, c, { vary: 0.03 }); b.box(0.2, 2.1 - h * 0.72, 0.08, 0.42, h * 0.72, 0.03, c, { vary: 0.03, rz: 0 }); b.box(0, 1.45, 0.105, 0.36, 0.07, 0.02, COL.gold); b.box(0, 1.32, 0.105, 0.07, 0.36, 0.02, COL.gold); },
  roots(b) { for (let i = 0; i < 7; i++) { const x = b.j(0.9), x2 = x + b.j(0.5), y = 0.5 + b.rnd() * 0.9; b.rod([x, 2.35, 0.0], [(x + x2) / 2 + b.j(0.1), (2.35 + y) / 2, 0.14], [0.06, 0.04], COL.root, 4); b.rod([(x + x2) / 2, (2.35 + y) / 2, 0.14], [x2, y, 0.1 + b.rnd() * 0.12], [0.04, 0.012], COL.root, 4); } },
  bones(b) { b.bones(0, 0, 0, 0.42, 7); b.skull(b.j(0.25), 0, b.j(0.25), b.rnd() * 6); },
  nest(b) { b.cyl(0, 0, [[0.85, 0], [0.8, 0.16], [0.5, 0.1]], 11, '#6b5534', { rough: 0.1 }); for (let i = 0; i < 26; i++) { const a = b.rnd() * 6.28, d = 0.45 + b.rnd() * 0.45, t = a + 1.57 + b.j(0.5); b.rod([Math.cos(a) * d - Math.cos(t) * 0.25, 0.1 + b.rnd() * 0.12, Math.sin(a) * d - Math.sin(t) * 0.25], [Math.cos(a) * d + Math.cos(t) * 0.25, 0.08 + b.rnd() * 0.12, Math.sin(a) * d + Math.sin(t) * 0.25], 0.016, i % 2 ? '#8d7444' : COL.wood, 3); } b.bones(0, 0.08, 0, 0.3, 4); },
  chest(b) { b.box(0, 0, 0, 0.95, 0.42, 0.58, COL.wood, { vary: 0.05 }); b.box(0, 0.42, -0.22, 0.97, 0.12, 0.5, COL.wood2, { rx: -0.9 }); for (const x of [-0.36, 0.36]) b.box(x, 0, 0.0, 0.07, 0.44, 0.61, COL.bronze); b.box(0, 0.36, 0, 0.8, 0.03, 0.45, COL.ash); },
  // ---------- the Smugglers' Grotto: timber, cargo and things off ships
  timberframe(b, o) { // a mine-like frame of ship's timber; o.w = how wide the opening is, in tiles
    const w = o.w || 3; for (const s of [-1, 1]) { b.box(s * (w / 2 + 0.12), 0, 0, 0.32, 2.1, 0.36, s > 0 ? COL.wood : COL.wood2, { rough: 0.02, rz: s * 0.04 }); b.rod([s * (w / 2 - 0.02), 1.45, 0], [s * (w / 2 - 0.62), 2.12, 0], 0.07, COL.wood2, 4); } b.box(0, 2.08, 0, w + 0.9, 0.3, 0.4, COL.wood, { rough: 0.02, rz: 0.012 }); b.box(0.1, 2.36, 0, w + 0.2, 0.12, 0.7, COL.plank2, { rough: 0.02 });
  },
  crate(b) { cargo(b, 0, 0, 0, 0.78, b.j(0.2)); },
  crates(b) { cargo(b, -0.46, 0, -0.42, 0.86, b.j(0.08)); cargo(b, 0.46, 0, -0.44, 0.84, b.j(0.1)); cargo(b, -0.44, 0, 0.46, 0.84, b.j(0.1)); cargo(b, 0.46, 0, 0.46, 0.7, 0.35); cargo(b, -0.2, 0.86, -0.36, 0.8, 0.25 + b.j(0.2)); if (b.rnd() < 0.6) cargo(b, -0.12, 1.64, -0.34, 0.56, b.j(0.5)); },
  barrel(b) { cask(b, 0, 0, 0, 1); },
  barrels(b) { cask(b, -0.46, 0, -0.02, 1); cask(b, 0.46, 0, 0.06, 0.94); if (b.rnd() < 0.5) lying(b, 0, 0.86, 0, 0.8); },
  kegs(b) { for (const x of [-0.55, 0, 0.55]) powder(b, x, 0, 0.05, 1); powder(b, -0.28, 0.56, 0, 1); powder(b, 0.28, 0.56, 0, 1); b.box(0, 0, -0.42, 1.9, 0.12, 0.1, COL.wood2); },
  keg(b) { powder(b, 0, 0, 0, 1.25); b.rod([0, 0.7, 0], [0.1, 0.92, 0.04], 0.022, COL.rope, 4); b.box(0.1, 0.9, 0.04, 0.09, 0.09, 0.09, '#ffd36a', { skip: '', vary: 0 }); },
  lantern(b) { b.box(0, 0, 0, 0.34, 0.12, 0.34, COL.stone2, { rough: 0.02 }); b.rod([0, 0.1, 0], [0, 1.95, 0], 0.05, COL.wood2, 5); b.rod([0, 1.88, 0], [0.34, 1.96, 0], 0.03, COL.wood2, 4); glass(b, 0.32, 1.5, 0); },
  wall_lantern(b) { b.box(0, 1.7, 0.03, 0.12, 0.3, 0.06, COL.iron); b.rod([0, 1.92, 0.05], [0, 1.98, 0.3], 0.02, COL.iron, 4); glass(b, 0, 1.52, 0.3); },
  false_light(b) { // the wreckers' lamp: a harbour light on a pole, painted to look like the real one
    for (let i = 0; i < 3; i++) { const a = i * 2.094; b.rod([Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], [0, 1.0, 0], 0.045, COL.wood2, 4); } b.rod([0, 0.7, 0], [0, 1.55, 0], 0.06, COL.wood, 5); b.cyl(0, 0, [[0.2, 1.52], [0.3, 1.58], [0.3, 1.64]], 8, COL.iron); b.cyl(0, 0, [[0.2, 1.64], [0.22, 2.0]], 8, '#ffa83a', { cap: false }); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; b.rod([Math.cos(a) * 0.25, 1.62, Math.sin(a) * 0.25], [Math.cos(a) * 0.25, 2.04, Math.sin(a) * 0.25], 0.018, COL.iron, 4); } b.cyl(0, 0, [[0.32, 2.02], [0.2, 2.16], [0.05, 2.24]], 8, '#8c3a2c'); b.flame(0, 1.82, 0, 0.55);
  },
  net(b) { // a fishing net hung on the wall, with floats
    for (let i = 0; i <= 8; i++) { const x = -0.95 + i * 0.2375; b.rod([x, 2.0 - Math.sin(i / 8 * 3.14) * 0.22, 0.08], [x * 0.86 + 0.05, 0.55 + Math.abs(x) * 0.25, 0.1], 0.012, COL.rope, 3); } for (let r = 0; r < 6; r++) { const y = 1.85 - r * 0.22; for (let i = 0; i < 4; i++) { const x = -0.92 + i * 0.46; b.rod([x, y - Math.sin(i / 4 * 3.14) * 0.16, 0.09], [x + 0.46, y - Math.sin((i + 1) / 4 * 3.14) * 0.16, 0.09], 0.011, COL.rope, 3); } } for (const x of [-0.8, -0.2, 0.45, 0.85]) b.cyl(x, 0.12, [[0.03, 1.72], [0.08, 1.78], [0.08, 1.86], [0.03, 1.92]], 6, '#a8512e');
  },
  hammock(b) { for (const s of [-1, 1]) { b.rod([s * 1.36, 0, 0], [s * 1.36, 1.5, 0], 0.065, COL.wood2, 5); b.box(s * 1.36, 0, 0, 0.3, 0.1, 0.5, COL.wood2); b.rod([s * 1.34, 1.3, 0], [s * 0.95, 0.86, 0], 0.02, COL.rope, 3); } const n = 8, c = b.rnd() < 0.5 ? COL.canvas : '#7d8a86'; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * 2 - 1, y = 0.55 + t * t * 0.32; b.box(t * 0.97, y, 0, 0.27, 0.05, 0.62 - t * t * 0.3, c, { rz: t * 0.55, vary: 0.04, skip: '' }); } b.box(-0.55, 0.72, 0, 0.3, 0.1, 0.36, '#cfc0a0', { rz: -0.4 }); b.box(0.15, 0.61, 0.02, 0.8, 0.05, 0.5, b.rnd() < 0.5 ? COL.cloth : '#3f5a60', { vary: 0.04 }); },
  rope(b) { for (let r = 0; r < 2; r++) { const n = 8, R = 0.3 - r * 0.02, y = 0.05 + r * 0.08; for (let i = 0; i < n; i++) { const a = i / n * 6.283, c = (i + 1) / n * 6.283; b.rod([Math.cos(a) * R, y, Math.sin(a) * R], [Math.cos(c) * R, y, Math.sin(c) * R], 0.045, COL.rope, 3); } } b.rod([0.28, 0.06, 0], [0.62, 0.04, 0.24], 0.04, COL.rope, 4); },
  anchor(b) { b.rod([-0.62, 0.12, 0], [0.62, 0.62, 0], 0.06, COL.iron, 6); b.rod([0.42, 0.5, -0.34], [0.42, 0.5, 0.34], 0.045, COL.wood2, 5); let q = null; for (let i = 0; i <= 8; i++) { const a = -1.15 + i * 0.2875, p = [-0.72 + Math.cos(a) * 0.32 - 0.12, 0.12, Math.sin(a) * 0.62]; if (q) b.rod(q, p, 0.055, COL.iron, 5); q = p; } for (const s of [-1, 1]) b.box(-0.68, 0.02, s * 0.56, 0.2, 0.2, 0.12, COL.iron, { ry: s * 0.6, taper: 0.4 }); b.rod([0.62, 0.62, 0], [0.74, 0.66, 0], 0.1, COL.iron, 7); },
  rowboat(b) { hull(b, 0, 0, 0, 3.7, 1.35, 0.62, COL.plank, COL.plank2); for (const z of [-0.7, 0.35]) b.box(0, 0.34, z, 1.12, 0.06, 0.26, COL.wood); for (const s of [-1, 1]) { b.rod([s * 0.35, 0.44, 1.3], [s * 0.5, 0.52, -1.1], 0.028, COL.wood, 4); b.box(s * 0.51, 0.48, -1.25, 0.16, 0.05, 0.42, COL.wood); } },
  cannon(b) { // the muzzle points along +X
    for (const z of [-0.26, 0.26]) { b.box(-0.2, 0.16, z, 1.15, 0.34, 0.12, COL.wood2, { rough: 0.01 }); for (const x of [-0.6, 0.2]) b.rod([x, 0.15, z * 1.15], [x, 0.15, z * 1.6], 0.15, COL.wood, 8); } b.rod([-0.78, 0.58, 0], [0.95, 0.66, 0], [0.24, 0.165], '#4a4c50', 9); b.rod([0.86, 0.655, 0], [0.99, 0.662, 0], 0.2, '#5d6064', 9); b.rod([0.985, 0.66, 0], [0.997, 0.66, 0], 0.115, COL.black, 8); b.rod([-0.78, 0.58, 0], [-0.94, 0.57, 0], [0.12, 0.07], '#4a4c50', 6); b.rod([-0.1, 0.6, 0], [0.0, 0.61, 0], 0.235, COL.bronze, 9);
  },
  bulwark(b) { // a stretch of ship's side between two guns
    for (let i = 0; i < 4; i++) b.box(0.55, i * 0.26, 0, 0.16, 0.24, 1.86, i % 2 ? COL.plank2 : COL.wood2, { rough: 0.012, vary: 0.1 }); b.box(0.55, 1.03, 0, 0.34, 0.1, 1.96, COL.wood, { rough: 0.012 }); for (const z of [-0.86, 0.86]) b.box(0.42, 0, z, 0.2, 1.2, 0.16, COL.wood); b.rod([-0.2, 0.05, -0.5], [-0.2, 0.05, 0.6], 0.09, COL.rope, 6); for (let i = 0; i < 3; i++) b.cyl(-0.65, -0.5 + i * 0.4, [[0.05, 0], [0.12, 0.07], [0.12, 0.17], [0.05, 0.24]], 7, '#45474b');
  },
  shot(b) { for (const [x, y, z] of [[-0.17, 0.12, -0.1], [0.12, 0.12, -0.16], [0, 0.12, 0.14], [-0.02, 0.31, -0.03]]) b.cyl(x, z, [[0.05, y - 0.12], [0.12, y - 0.05], [0.12, y + 0.05], [0.05, y + 0.12]], 7, '#45474b'); },
  ship_stern(b) { // the back of a real ship, hauled into the cave and lived in: lit windows, a gallery, the name scratched out
    b.box(0, 0, -0.35, 7.4, 1.0, 0.5, COL.tar, { rough: 0.02 }); for (let r = 0; r < 4; r++) b.box(0, 0.1 + r * 0.24, -0.08, 7.2 + r * 0.25, 0.21, 0.08, r % 2 ? COL.plank2 : COL.wood2, { vary: 0.05 }); b.box(0, 1.06, 0.02, 8.4, 0.16, 0.5, COL.wood, { rough: 0.01 }); b.box(0, 1.2, -0.3, 8.0, 1.15, 0.4, COL.plank2, { vary: 0.04 });
    for (let i = 0; i < 6; i++) { const x = -2.75 + i * 1.1; b.box(x, 1.32, -0.09, 0.78, 0.72, 0.03, '#ffa83a', { vary: 0.03 }); b.box(x, 1.32, -0.06, 0.05, 0.72, 0.04, COL.tar); b.box(x, 1.64, -0.06, 0.78, 0.05, 0.04, COL.tar); b.box(x + 0.55, 1.24, -0.06, 0.14, 0.95, 0.08, COL.wood); } b.box(-3.3, 1.24, -0.06, 0.14, 0.95, 0.08, COL.wood); b.box(0, 2.2, -0.12, 8.5, 0.2, 0.5, COL.wood, { rough: 0.01 }); b.box(0, 2.38, -0.2, 5.6, 0.3, 0.3, COL.cloth, { taper: 0.12 });
    b.box(0, 0.52, 0.0, 2.9, 0.34, 0.06, '#caa35a', { vary: 0.03 }); for (let i = 0; i < 9; i++) b.box(-1.1 + i * 0.27, 0.56 + b.j(0.03), 0.04, 0.3, 0.035, 0.02, COL.tar, { rz: 0.7 + b.j(0.6), skip: '' }); for (const s of [-1, 1]) { b.cyl(s * 3.95, 0.0, [[0.12, 0], [0.16, 1.1], [0.1, 2.2], [0.18, 2.45], [0.05, 2.6]], 7, COL.wood); glass(b, s * 3.95, 2.0, 0.35); }
  },
  wreck(b) { // a ship's side, broken open: a keel, ribs and what is left of the planking
    b.rod([-2.3, 0.1, 0], [2.3, 0.14, 0.05], 0.14, COL.tar, 6); for (let i = 0; i < 7; i++) { const x = -1.95 + i * 0.65, h = 1.15 + Math.sin(i * 0.9 + 0.5) * 0.55, cut = i === 2 || i === 5 ? 0.55 : 1; for (const s of [-1, 1]) { const k = s < 0 ? cut : i % 3 === 0 ? 0.5 : cut; b.rod([x, 0.12, 0], [x + 0.03, 0.3 * k, s * 0.75], 0.075, COL.wood2, 5); if (k > 0.52) b.rod([x + 0.03, 0.3 * k, s * 0.75], [x + 0.06, h * k, s * 1.12], [0.07, 0.045], COL.wood2, 5); } } for (let r = 0; r < 4; r++) for (const s of [-1, 1]) { const L = 3.6 - r * 0.75 - (s > 0 ? 1.1 : 0); if (L > 0.6) b.box(-0.5 - r * 0.15 + (s > 0 ? 0.6 : 0), 0.16 + r * 0.24, s * (0.68 + r * 0.13), L, 0.2, 0.06, r % 2 ? COL.plank2 : COL.wood2, { rough: 0.03, rx: s * 0.35, vary: 0.1 }); } for (let i = 0; i < 5; i++) b.box(b.j(2), 0, b.j(1), 0.8 + b.rnd() * 0.5, 0.05, 0.16, COL.plank2, { ry: b.rnd() * 3 });
  },
  mast(b) { b.rod([-1.4, 0.14, 0.1], [1.5, 0.2, -0.1], [0.14, 0.1], COL.wood, 7); b.rod([0.7, 0.24, -0.5], [0.95, 0.24, 0.5], 0.05, COL.wood2, 5); b.box(0.2, 0.03, 0.15, 1.2, 0.09, 0.55, COL.canvas, { ry: 0.2, rough: 0.05 }); },
  stalagmite(b) { b.cyl(0, 0, [[0.5, 0], [0.42, 0.5], [0.3, 1.1], [0.24, 1.7], [0.3, 2.35]], 8, COL.wet, { rough: 0.06, vary: 0.14 }); b.cyl(0.36, 0.2, [[0.16, 0], [0.1, 0.45], [0.02, 0.8]], 6, COL.wet2, { rough: 0.02 }); b.cyl(-0.3, 0.28, [[0.14, 0], [0.08, 0.3], [0.02, 0.5]], 6, COL.wet, { rough: 0.02 }); },
  spikes(b) { for (let i = 0; i < 4; i++) { const x = b.j(0.36), z = b.j(0.3), h = 0.25 + b.rnd() * 0.45; b.cyl(x, z, [[0.13, 0], [0.07, h * 0.6], [0.015, h]], 6, i % 2 ? COL.wet : COL.wet2, { rough: 0.02 }); } },
  shells(b) { for (let i = 0; i < 7; i++) { const s = 0.05 + b.rnd() * 0.07; b.cyl(b.j(0.4), b.j(0.4), [[s, 0], [s * 0.8, s * 0.6], [s * 0.2, s]], 6, i % 3 ? COL.shell : '#c98f7a', { rough: 0.01 }); } b.rod([-0.2, 0.03, 0.3], [0.3, 0.03, 0.34], 0.018, COL.bone2, 3); },
  weed(b) { for (let i = 0; i < 9; i++) { const x = b.j(0.8), l = 0.35 + b.rnd() * 0.7; b.box(x, 0.02, 0.1 + b.rnd() * 0.25, 0.08 + b.rnd() * 0.06, 0.03, l, i % 2 ? '#4c5c33' : '#5d5a2c', { ry: b.j(0.7), rough: 0.02 }); } },
  eggs(b) { b.cyl(0, 0, [[0.92, 0], [0.8, 0.14], [0.4, 0.1]], 11, COL.wet2, { rough: 0.09 }); for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.12 + i * 0.05, s = 0.17 + b.rnd() * 0.07; b.cyl(Math.cos(a) * d, Math.sin(a) * d, [[s * 0.7, 0.08], [s, 0.08 + s], [s * 0.75, 0.08 + s * 1.7], [s * 0.2, 0.08 + s * 2.1]], 7, i % 3 ? COL.egg : '#c87350', { rough: 0.008 }); } },
  planks(b) { for (let i = 0; i < 6; i++) b.box(0, -0.02, -1.25 + i * 0.5, 3.0 + b.j(0.06), 0.08, 0.45, i % 2 ? COL.plank : COL.plank2, { ry: b.j(0.015), rough: 0.008, vary: 0.1 }); for (const x of [-1.45, 1.45]) b.rod([x, -0.7, 1.2], [x, 0.4, 1.2], 0.09, COL.wood2, 6); },
  desk(b) { // the counting table: papers, a scale, coins sorted into piles
    for (const x of [-1.15, 1.15]) for (const z of [-0.5, 0.5]) b.box(x, 0, z, 0.14, 0.7, 0.14, COL.wood2); b.box(0, 0.68, 0, 2.7, 0.1, 1.45, COL.wood, { rough: 0.01 }); for (let i = 0; i < 5; i++) b.box(-0.8 + b.j(0.35), 0.78, b.j(0.45), 0.34, 0.012, 0.26, '#d8c9a0', { ry: b.rnd() * 3, vary: 0.05 }); for (let i = 0; i < 8; i++) b.cyl(0.2 + (i % 4) * 0.17, -0.25 + Math.floor(i / 4) * 0.22, [[0.055, 0.78], [0.055, 0.82 + b.rnd() * 0.12]], 7, COL.coin); b.rod([1.05, 0.78, 0.1], [1.05, 1.2, 0.1], 0.02, COL.bronze, 4); b.rod([1.05, 1.18, -0.16], [1.05, 1.18, 0.36], 0.015, COL.bronze, 4); for (const z of [-0.16, 0.36]) b.cyl(1.05, z, [[0.09, 0.95], [0.11, 0.98]], 7, COL.bronze);
  },
  chart_table(b) { for (const x of [-1.15, 1.15]) for (const z of [-0.5, 0.5]) b.box(x, 0, z, 0.14, 0.7, 0.14, COL.wood2); b.box(0, 0.68, 0, 2.7, 0.1, 1.45, COL.wood, { rough: 0.01 }); b.box(-0.1, 0.78, 0, 1.9, 0.015, 1.1, '#d9c794', { vary: 0.02 }); b.box(-0.45, 0.795, 0.05, 0.8, 0.012, 0.7, '#7f9f98', { vary: 0.03, rough: 0.05 }); for (const [x, z] of [[0.1, 0.2], [0.24, 0.02], [0.05, -0.2], [0.33, -0.3]]) { b.rod([x - 0.05, 0.81, z - 0.05], [x + 0.05, 0.81, z + 0.05], 0.012, '#9c2f22', 3); b.rod([x - 0.05, 0.81, z + 0.05], [x + 0.05, 0.81, z - 0.05], 0.012, '#9c2f22', 3); } b.rod([0.95, 0.78, 0.3], [0.8, 1.08, 0.22], [0.02, 0.012], COL.iron, 4); b.cyl(1.1, -0.4, [[0.06, 0.78], [0.05, 0.98]], 6, '#e2d2a4'); b.flame(1.1, 1.05, -0.4, 0.13); },
  stake(b) { // a barrel to put your money on: coins, a knife stuck in the lid
    cask(b, 0, 0, 0, 1.05); for (let i = 0; i < 7; i++) { const a = i * 0.9, r = i ? 0.17 : 0; b.cyl(Math.cos(a) * r, Math.sin(a) * r * 0.9, [[0.06, 0.94], [0.06, 0.98 + b.rnd() * 0.1]], 7, COL.coin); } b.rod([0.2, 0.94, -0.14], [0.27, 1.18, -0.2], 0.02, COL.iron, 4); b.rod([0.26, 1.16, -0.19], [0.31, 1.32, -0.23], 0.032, COL.wood2, 5);
  },
  notice(b) { b.box(0, 1.0, 0.05, 1.05, 0.8, 0.07, COL.plank, { vary: 0.05 }); b.box(0, 1.08, 0.1, 0.78, 0.62, 0.02, '#d9c794', { vary: 0.02, rz: 0.03 }); for (let i = 0; i < 4; i++) b.box(0, 1.52 - i * 0.12, 0.115, i === 1 ? 0.6 : 0.46, 0.035, 0.012, i === 1 ? '#9c2f22' : COL.tar, { vary: 0.02 }); },
  nameboard(b) { b.box(0, 1.35, 0.06, 2.3, 0.38, 0.08, COL.plank2, { rough: 0.02, rz: b.j(0.05) }); for (let i = 0; i < 8; i++) { const h = 0.12 + b.rnd() * 0.1; b.box(-0.8 + i * 0.23, 1.44, 0.11, i % 3 ? 0.045 : 0.12, h, 0.02, '#d8bf7a', { vary: 0.03, rz: b.j(0.1) }); } for (const s of [-1, 1]) b.rod([s * 0.95, 1.72, 0.05], [s * 0.8, 2.05, 0.03], 0.018, COL.rope, 3); },
  spoils(b) { // the best of it: an open chest, spilled coin, a candlestick
    b.box(-0.35, 0, -0.05, 0.95, 0.42, 0.58, COL.wood, { vary: 0.05 }); b.box(-0.35, 0.42, -0.28, 0.97, 0.12, 0.5, COL.wood2, { rx: -0.9 }); for (const x of [-0.7, 0]) b.box(x, 0, -0.05, 0.07, 0.44, 0.61, COL.bronze); b.cyl(-0.35, -0.05, [[0.36, 0.34], [0.26, 0.45], [0.08, 0.52]], 8, COL.coin, { rough: 0.03 }); for (let i = 0; i < 14; i++) b.cyl(b.j(0.85), 0.25 + b.rnd() * 0.35, [[0.06, 0], [0.06, 0.02 + b.rnd() * 0.03]], 6, COL.coin); b.cyl(0.6, -0.1, [[0.12, 0], [0.03, 0.08], [0.03, 0.34], [0.08, 0.38]], 7, COL.gold); b.box(0.42, 0, 0.12, 0.3, 0.2, 0.22, '#7d8a86', { ry: 0.5 });
  },
  crown_stand(b) { b.box(0, 0, 0, 0.6, 0.85, 0.6, COL.pale, { rough: 0.03, taper: 0.12 }); b.box(0, 0.85, 0, 0.7, 0.1, 0.7, COL.stone, { rough: 0.02 }); b.cyl(0, 0, [[0.2, 0.95], [0.21, 0.975]], 10, COL.cloth); },
};
// things a monster can carry: the grip is at the origin and the shaft runs along +Y
const HELD = {
  maul(b) { b.rod([0, -0.45, 0], [0, 1.05, 0], [0.034, 0.04], COL.wood2, 6); b.box(0, 0.95, 0, 0.6, 0.32, 0.34, COL.stone2, { rough: 0.02, skip: '' }); for (const x of [-0.17, 0.17]) b.box(x, 0.94, 0, 0.06, 0.34, 0.37, COL.bronze, { skip: '' }); b.box(0, 1.26, 0, 0.12, 0.05, 0.12, COL.bronze); b.rod([0, -0.1, 0], [0, 0.16, 0], 0.045, COL.cloth, 6); },
};
export function held(kind, material) { const b = new Builder(5); (HELD[kind] || BUILD[kind])(b); // or any piece from the list above, as a thing of its own (a powder keg in flight)
  const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', b.pos], ['normal', b.nor], ['color', b.col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); const m = new THREE.Mesh(g, material); m.castShadow = true; m.name = 'held'; return m; }
const K = (size, block, tall = false) => ({ size, block, tall });
export const KIT = {
  pillar: K([1, 1], true, true), orthostat: K([1, 1], false), doorframe: K([5, 1], false), stairs_down: K([3, 4], true), stairs_up: K([3, 4], true), tunnel_up: K([3, 4], true),
  sarcophagus: K([3, 1], true), sarcophagus_open: K([3, 1], true), sarcophagus_chief: K([3, 2], true), bed: K([3, 1], true), bier: K([2, 1], true), urns: K([1, 1], true), urn_broken: K([1, 1], false), sacks: K([1, 1], true),
  brazier: K([1, 1], true), torch: K([1, 1], false), candle_group: K([1, 1], false), table: K([5, 2], true), bench: K([3, 1], true), rubble: K([2, 2], true), pebbles: K([1, 1], false), sealstone: K([2, 1], true), stone: K([1, 1], true, true), shipstone: K([1, 1], true),
  timberframe: K([5, 1], false), crate: K([1, 1], true), crates: K([2, 2], true, true), barrel: K([1, 1], true), barrels: K([2, 1], true), kegs: K([2, 1], true), keg: K([1, 1], true), lantern: K([1, 1], true), wall_lantern: K([1, 1], false), false_light: K([1, 1], true), net: K([2, 1], false), hammock: K([3, 1], true), rope: K([1, 1], false), anchor: K([2, 1], true), rowboat: K([2, 4], true), cannon: K([2, 1], true), bulwark: K([2, 2], true), shot: K([1, 1], true), ship_stern: K([9, 1], true, true),
  wreck: K([5, 2], true), mast: K([3, 1], true), stalagmite: K([1, 1], true, true), spikes: K([1, 1], false), shells: K([1, 1], false), weed: K([2, 1], false), eggs: K([2, 2], true), planks: K([3, 3], false), desk: K([3, 2], true), chart_table: K([3, 2], true), stake: K([1, 1], true), notice: K([1, 1], false), nameboard: K([3, 1], false), spoils: K([2, 1], true),
  shields: K([2, 1], false), rack: K([2, 1], true), banner: K([1, 1], false), roots: K([2, 1], false), bones: K([1, 1], false), nest: K([2, 2], true), chest: K([1, 1], true), crown_stand: K([1, 1], true),
};
for (const k in KIT) KIT[k].build = BUILD[k];
export function build(kind, o = {}, seed = 1) { const b = new Builder(seed); BUILD[kind](b, o); return b; }

// Tiles an object stands on: its size turned to the nearest quarter, centred on x, z.
export function tilesOf(o) {
  const k = KIT[o.kind]; if (!k) return []; const q = Math.abs(Math.round((o.rot || 0) / (Math.PI / 2))) % 2, [w, d] = q ? [k.size[1], k.size[0]] : k.size, x0 = Math.round(o.x - w / 2), z0 = Math.round(o.z - d / 2), out = [];
  for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) out.push([x, z]); return out;
}
