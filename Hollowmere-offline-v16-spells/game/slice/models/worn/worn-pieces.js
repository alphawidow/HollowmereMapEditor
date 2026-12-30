// The shapes of worn gear. Each takes a Builder (worn-gear.js), its options and what else is worn, and adds painted faces.
// Paint letters: b main, l light, d dark, t trim, s straps, u cloth or mail underneath, a accent, g glow.
import * as THREE from 'three';
const even = (n, from = 0) => Array.from({ length: n }, (_, i) => from + (i * 360) / n);
const arc = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const R = Math.PI / 180, cos = (a) => Math.cos(a * R), sin = (a) => Math.sin(a * R), ramp = (x, a, b) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cone = (r, h, n = 5) => new THREE.ConeGeometry(r, h, n), Gem = (r) => new THREE.OctahedronGeometry(r, 0), Ball = (r, d = 0) => new THREE.IcosahedronGeometry(r, d), Cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
function plate(pts, depth, bulge = 0) { // a flat outline with thickness, front toward +z
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); if (bulge) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - bulge * (p.getX(i) ** 2 + p.getY(i) ** 2)); g.computeVertexNormals(); } return g;
}
const both = (f) => { f(1); f(-1); };
const torsoLim = (y) => (y > 0.56 ? 0.115 + (0.62 - y) * 0.7 : y > 0.4 ? 0.158 : 9);
// the trunk bends at the waist; the chest itself stays stiff under plate
const stiff = (B) => (p, w, y) => (y > 0.3 ? B.bone('Torso', 1) : y > 0.12 ? B.bone('Torso', (y - 0.12) / 0.18, 'Abdomen', 1 - (y - 0.12) / 0.18) : y > 0.02 ? B.bone('Abdomen', (y - 0.02) / 0.1, 'Body', 1 - (y - 0.02) / 0.1) : B.bone('Body', 1));
const legSide = (B, k = 0.9) => (p, w, y) => { const s = ramp(p[0], -0.09, 0.09), j = B.B.J, u = k * ramp(-y, -0.04, 0.32), low = 0.45 * ramp(-y, 0.38, 0.62), body = 1 - u; return B.bone('Body', body, 'UpperLegL', u * s * (1 - low), 'UpperLegR', u * (1 - s) * (1 - low), ...(low > 0.02 && s > 0.5 ? ['LowerLegL', u * s * low] : low > 0.02 ? ['LowerLegR', u * (1 - s) * low] : [])); };

export const PIECES = {};
// ---------- plate
// rank 0-4: bronze, iron, steel, cobalt, starmetal. Each adds something to the outline of the one before.
PIECES.plate = (B, { rank = 0 }) => {
  const w = stiff(B), front = (a) => Math.max(0, cos(a)), ridge = rank >= 2 ? 0.02 : 0.004, chest = (a, y) => (y > 0.16 ? (0.022 * front(a) ** 2 + ridge * Math.max(0, front(a) - 0.93) / 0.07) * ramp(y, 0.12, 0.34) * (1 - 0.6 * ramp(y, 0.5, 0.6)) : 0);
  const angs = [0, 20, 42, 64, 90, 116, 138, 160, 180, 200, 222, 244, 270, 296, 318, 340], spine = B.spine;
  const lames = rank === 1 || rank === 3;
  B.ringsY({ group: 'torso', cz: spine, angs, lim: torsoLim, shape: chest, weight: w, hull: true, rings: [[0.612, 0.004, 't'], [0.612, 0.02, 't'], [0.588, 0.024, 'b'], [0.52, 0.026, 'b'], [0.42, 0.03, 'b'], [0.33, 0.028, lames ? 'd' : 'b'], ...(lames ? [[0.33, 0.021, 'b'], [0.25, 0.026, 'd'], [0.25, 0.018, 'b']] : [[0.25, 0.02, 'b']]), [0.165, 0.016, 's'], [0.165, 0.026, 's'], [0.118, 0.026, 's'], [0.118, 0.018, 'b'], [0.05, 0.034, 'd'], [0.05, 0.026, 'b'], [-0.02, 0.045, 't'], [-0.04, 0.05, 't'], [-0.04, 0.03, 'd']] });
  B.put(Box(0.05, 0.05, 0.014), { at: [0, 0.142, spine(0.14) + front0(B, 0.142) + 0.03], w: B.bone('Abdomen', 0.7, 'Body', 0.3), role: 'l' });
  if (rank >= 2) both((s) => { // hip plates over the thighs
    B.ringsY({ ...B.leg(s), closed: false, angs: arc(-28, 95, 5).map((a) => a * s).sort((x, y) => x - y), weight: () => B.bone('Body', 0.45, 'UpperLeg' + (s > 0 ? 'L' : 'R'), 0.55), rings: [[-0.03, 0.05, 'b'], [-0.12, 0.056, 'b'], [-0.2, 0.05, 't'], [-0.22, 0.047, 't'], [-0.22, 0.03, 'd']] });
  });
  if (rank >= 3) B.put(Gem(0.036), { at: [0, 0.44, spine(0.44) + front0(B, 0.44) + 0.045], size: [0.8, 1.25, 0.5], w: B.bone('Torso', 1), role: 'a' });
  if (rank === 4) both((s) => { for (let i = 0; i < 3; i++) B.put(Box(0.075 - i * 0.012, 0.011, 0.012), { at: [s * (0.062 - i * 0.004), 0.47 - i * 0.05, spine(0.45) + front0(B, 0.45) + 0.042 - i * 0.004], rot: [0, s * 0.35, s * (0.5 - i * 0.05)], w: B.bone('Torso', 1), role: 'g' }); });
  // collar
  if (rank >= 1) B.ringsY({ group: 'torso', cz: spine, angs, lim: () => 0.1, weight: () => B.bone('Torso', 1), rings: [[0.655, 0.016 + rank * 0.004, 't'], [0.645, 0.024 + rank * 0.004, 'b'], [0.608, 0.026, 'b']].map((r, i) => (i < 2 ? [0.63, r[1], r[2]] : r)), shape: () => 0 });
  both((s) => { // shoulders
    const S = s > 0 ? 'L' : 'R', a = arc(-105, 105, 8), g = 0.012 + rank * 0.004;
    const lame = (x0, x1, k, lip) => B.ringsX({ group: 'arm', side: s, closed: false, angs: a, rings: [[x0, 0.012, 'b'], [x0 + 0.03, g + k, 'b'], [(x0 + x1) / 2 + 0.01, g + k + 0.012, 'b'], [x1 - 0.012, g + k + 0.008, lip], [x1, g + k + 0.012, lip], [x1, g, 'd']] });
    if (rank >= 2) lame(0.2, 0.315 + rank * 0.006, 0.004, 'd');
    lame(0.115, rank >= 2 ? 0.25 : 0.275, 0.016, 't');
    if (rank === 3) B.put(Cone(0.03, 0.11, 4), { at: [s * 0.2, 0.68, -0.04], rot: [0, 0, -s * 0.35], w: B.bone('Shoulder' + S, 0.5, 'UpperArm' + S, 0.5), role: 'l' });
    if (rank === 4) for (let i = 0; i < 3; i++) B.put(plate([[-0.03, 0], [0.03, 0], [0.012, 0.17 - i * 0.03], [-0.008, 0.19 - i * 0.03]], 0.014), { at: [s * (0.17 + i * 0.035), 0.625 - i * 0.012, -0.045], rot: [-0.25, s * 1.2, -s * (0.35 + i * 0.28)], w: B.bone('Shoulder' + S, 0.5, 'UpperArm' + S, 0.5), role: i === 1 ? 'g' : 'l' });
  });
  B.hide('torso', 1, 0.03, 0.57);
};
// a point on the trunk's front or side, a little off the skin
const onTrunk = (B, y, a, off) => { const z = B.spine(y), h = B.B.ray(B.B.cut('torso', 1, y), 0, z, sin(a), cos(a)), d = (h ? h[0] : 0.1) + off; return [sin(a) * d, y, z + cos(a) * d]; };
const front0 = (B, y) => B.B.ray(B.B.cut('torso', 1, y), 0, B.spine(y), 0, 1)?.[0] ?? 0.1;
PIECES.greaves = (B, { rank = 0 }) => both((s) => {
  const L = B.leg(s), S = s > 0 ? 'L' : 'R', inner = (a) => (cos(a - s * 90) < -0.4 ? -0.35 : 0), J = B.B.J, k = J['LowerLeg' + S], full = even(12), g = 0.014 + rank * 0.002;
  B.ringsY({ ...L, angs: full, shape: (a, y, r) => inner(a) * 0.02, rings: [[-0.1, 0.012, 'd'], [-0.13, g + 0.014, 't'], [-0.15, g + 0.012, 'b'], [-0.27, g + 0.01, 'b'], [k.y + 0.075, g + 0.004, 'd'], [k.y + 0.075, 0.004, 'd']] });
  B.ringsY({ ...L, angs: full, shape: (a, y, r) => inner(a) * 0.02 + (rank >= 2 ? 0.014 * Math.max(0, cos(a) - 0.9) / 0.1 : 0), rings: [[k.y - 0.05, 0.006, 't'], [k.y - 0.05, g + 0.012, 't'], [k.y - 0.075, g + 0.01, 'b'], [k.y - 0.2, g + 0.006, 'b'], [k.y - 0.34, g, 'b'], [k.y - 0.4, g + 0.002, 'd']] });
  // knee
  const kw = B.bone('UpperLeg' + S, 0.5, 'LowerLeg' + S, 0.5); B.ringsY({ ...L, closed: false, angs: arc(-100, 100, 6), weight: () => kw, shape: (a, y) => 0.02 * Math.max(0, cos(a)), rings: [[k.y + 0.08, 0.01, 't'], [k.y + 0.055, g + 0.014, 'l'], [k.y, g + 0.02, 'l'], [k.y - 0.045, g + 0.013, 't'], [k.y - 0.07, 0.01, 't']] });
  if (rank >= 3) B.put(Cone(0.028, 0.075, 4), { at: [k.x, k.y + 0.005, k.z + 0.12], rot: [1.35, 0, 0], w: kw, role: rank === 4 ? 'g' : 't' });
  B.hide('leg' + S, 1, k.y + 0.09, -0.12); B.hide('leg' + S, 1, k.y - 0.38, k.y - 0.07);
});
PIECES.boots = (B, { top = -0.7, cuff = 0.03, toe = 0, kind = 'plate' }) => both((s) => {
  const L = B.leg(s), S = s > 0 ? 'L' : 'R', angs = [0, 14, 32, 60, 90, 120, 150, 180, 210, 240, 270, 300, 328, 346], m = kind === 'plate', g = m ? 0.02 : 0.015, pointy = (a, y) => (toe && y < -0.86 ? toe * Math.max(0, cos(a) - 0.8) / 0.2 : 0) + (cos(a - s * 90) < -0.4 && y > -0.86 ? -0.008 : 0);
  const mid = (top - 0.86) / 2; L.group = 'leg' + S;
  B.ringsY({ ...L, angs, shape: pointy, rings: [[top, 0.004, kind === 'fur' ? 'l' : 't'], [top, g + cuff, kind === 'fur' ? 'l' : 't'], [top - 0.035, g + cuff * 0.9, m ? 'd' : 't'], [top - 0.035, g + 0.006, 'b'], [mid, g, m ? 'b' : 'b'], [-0.845, g, m ? 'd' : 's'], [-0.862, g + 0.002, m ? 'd' : 's'], [-0.872, g + 0.004, 'b'], [-0.9, g + 0.004, m ? 'd' : 'b'], [-0.91, g + 0.006, 'd'], [B.B.low + 0.003, g + 0.008, 'd']] });
  B.hide('leg' + S, 1, -0.94, top - 0.03);
});
// forearm guard, with or without the hand
PIECES.bracer = (B, { flare = 0.035, long = 1, kind = 'plate', fingers = 1, spike = 0 }) => both((s) => {
  const S = s > 0 ? 'L' : 'R', el = Math.abs(B.B.J['LowerArm' + S].x), wr = Math.abs(B.B.J['Palm' + S].x), x0 = wr - 0.05 - (el - wr) * -0.62 * long, g = kind === 'plate' ? 0.014 : 0.01, n = even(10), m = (x0 + wr) / 2, k = kind === 'plate';
  B.ringsX({ group: 'arm', side: s, angs: n, rings: k ? [[x0, 0.004, 't'], [x0, g + flare, 't'], [x0 + 0.022, g + flare * 0.92, 'b'], [m, g + flare * 0.35, 'b'], [wr - 0.03, g, 'd'], [wr - 0.012, g + 0.006, 'd']] : [[x0, 0.002, 't'], [x0, g + flare, 't'], [x0 + 0.025, g + flare * 0.9, 'b'], [m - 0.03, g + 0.004, 's'], [m, g + 0.004, 'b'], [wr - 0.065, g, 's'], [wr - 0.03, g, 'b'], [wr - 0.01, g + 0.002, 't']] });
  if (fingers) B.ringsX({ group: 'hand', side: s, angs: arc(-88, 88, 4), closed: false, rings: [[wr - 0.005, 0.012, k ? 'b' : 'd'], [wr + 0.06, 0.012, k ? 'b' : 'd'], [wr + 0.085, 0.017, k ? 'l' : 'd'], [wr + 0.1, 0.01, k ? 'd' : 'd'], [wr + 0.13, 0.006, 'd']] });
  if (spike) for (let i = 0; i < 3; i++) B.put(Cone(0.016, 0.06, 4), { at: [s * (x0 + 0.05 + i * 0.05), 0.585 - i * 0.004, -0.045], w: B.bone('LowerArm' + S, 1), role: spike === 2 ? 'g' : 'l' });
  B.hide('arm' + S, 0, s > 0 ? x0 + 0.02 : -(wr - 0.05), s > 0 ? wr - 0.05 : -(x0 + 0.02));
});

// ---------- leather
PIECES.jerkin = (B, { rank = 0 }) => {
  const w = stiff(B), angs = [0, 9, 32, 60, 90, 120, 150, 180, 210, 240, 270, 300, 328, 351], spine = B.spine, z = (y) => spine(y) + front0(B, y);
  B.ringsY({ group: 'torso', cz: spine, angs, lim: torsoLim, hull: true, weight: w, rings: [[0.612, 0.003, 't'], [0.612, 0.015, 't'], [0.592, 0.018, 'b'], [0.5, 0.019, 'b'], [0.36, 0.02, 'b'], [0.24, 0.016, 'b'], [0.13, 0.014, 's'], [0.13, 0.024, 's'], [0.085, 0.025, 's'], [0.085, 0.016, 'b'], [0.02, 0.024, 'b'], [-0.06, 0.036, 'b'], [-0.15, 0.05, 't'], [-0.17, 0.052, 't'], [-0.17, 0.04, 'd']],
    weight: (p, h, y) => (y > -0.01 ? w(p, h, y) : legSide(B, 0.75)(p, h, y)), role: (r, c) => { const q = 'ttbbbbsssbbbtd'[r]; return q === 'b' && r < 6 && (c === 0 || c === 13) ? 'd' : q; } });
  for (let i = 0; i < 6; i++) { const y = 0.545 - i * 0.065; B.put(Box(0.06, 0.012, 0.012), { at: [0, y, z(y) + 0.022], rot: [0, 0, i % 2 ? 0.35 : -0.35], w: w(null, null, y), role: 'l' }); }
  B.put(Box(0.045, 0.055, 0.014), { at: [0, 0.107, z(0.107) + 0.028], w: B.bone('Abdomen', 0.7, 'Body', 0.3), role: 'a' });
  both((s) => { // a strap over the shoulder, and caps
    const S = s > 0 ? 'L' : 'R', half = B.bone('Shoulder' + S, 0.5, 'UpperArm' + S, 0.5);
    B.ringsX({ group: 'arm', side: s, closed: false, angs: arc(-100, 100, 8), rings: [[0.12, 0.012, 'b'], [0.16, 0.024, 'b'], [0.225, 0.03, 't'], [0.24, 0.031, 't'], [0.24, 0.012, 'd']] });
    if (rank !== 1) B.ringsX({ group: 'arm', side: s, closed: false, angs: arc(-95, 95, 8), rings: [[0.225, 0.014, 'b'], [0.29, 0.024, 't'], [0.303, 0.025, 't'], [0.303, 0.01, 'd']] });
    if (rank === 2) for (let i = 0; i < 3; i++) B.put(Cone(0.02, 0.05, 5), { at: [s * (0.165 + i * 0.05), 0.645 - i * 0.02, -0.045], rot: [0, 0, -s * 0.2 * i], w: half, role: 'l' });
    if (rank === 3) for (let i = 0; i < 4; i++) B.put(plate([[-0.03, 0], [0.03, 0], [0, 0.1 - i * 0.012]], 0.012), { at: [s * (0.14 + i * 0.045), 0.62 - i * 0.012, -0.045], rot: [0, Math.PI / 2, 0], w: half, role: 'l' });
  });
  if (rank === 1) B.ringsY({ group: 'torso', cz: spine, angs: even(18), lim: (y) => 0.16, hull: true, weight: () => B.bone('Torso', 1), shape: (a, y, r) => (r === 1 || r === 2 ? (Math.round(a / 20) % 2 ? 0.012 : 0) : 0), rings: [[0.635, 0.01, 'l'], [0.625, 0.045, 'l'], [0.59, 0.06, 'l'], [0.555, 0.03, 'l']] });
  if (rank === 3) both((s) => { for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) { const y = 0.525 - r * 0.075, a = s * (22 + c * 24 + (r % 2) * 11), v = (yy, aa, o) => ({ p: onTrunk(B, yy, aa, o), w: w(null, null, yy) }), t = [v(y, a - 11, 0.024), v(y - 0.09, a, 0.04), v(y, a + 11, 0.024)]; B.tri(...t, (r + c) % 2 ? 'l' : 'd'); } });
  if (rank === 4) both((s) => { const z0 = [[0.53, 40], [0.44, 26], [0.36, 42], [0.27, 28], [0.2, 38]], v = (y, a, o) => ({ p: onTrunk(B, y, a * s, o), w: w(null, null, y) }); for (let i = 0; i < 4; i++) { const [y, a] = z0[i], [y2, a2] = z0[i + 1]; B.quad(v(y, a - 3, 0.027), v(y2, a2 - 3, 0.027), v(y2, a2 + 3, 0.027), v(y, a + 3, 0.027), 'g'); } });
  B.hide('torso', 1, 0.0, 0.58);
};
PIECES.jerkin.uses = [];
PIECES.chaps = (B, { rank = 0 }) => both((s) => {
  const L = B.leg(s), S = s > 0 ? 'L' : 'R', J = B.B.J, k = J['LowerLeg' + S], out = (a) => cos(a - s * 90), n = [0, 26, 52, 80, 100, 128, 154, 180, 206, 232, 260, 280, 308, 334];
  B.ringsY({ ...L, angs: n, shape: (a, y) => (out(a) > 0.95 ? 0.026 + (rank === 1 ? 0.012 : 0) : out(a) < -0.4 ? -0.006 : 0) * (y < -0.1 && y > -0.86 ? 1 : 0.3), rings: [[-0.07, 0.006, 'b'], [-0.16, 0.018, 'b'], [-0.3, 0.018, 'b'], [k.y + 0.05, 0.015, 'd'], [k.y + 0.05, 0.026, 'd'], [k.y - 0.06, 0.026, 'd'], [k.y - 0.06, 0.015, 'b'], [k.y - 0.2, 0.017, 'b'], [k.y - 0.36, 0.022, 't'], [k.y - 0.39, 0.026, 't'], [k.y - 0.39, 0.01, 'd']], role: (r, c) => { const q = 'bbbddddbbtd'[r] || 'd'; const a = n[c] + 10; return out(a) > 0.9 && q === 'b' ? 'l' : q; } });
  for (let i = 0; i < 7; i++) { const y = -0.2 - i * 0.082; if (Math.abs(y - k.y) < 0.02) continue; const x = L.cx(y), seg = B.B.cut('leg' + S, 1, y), h = B.B.ray(seg, x, L.cz(y), s, 0); if (!h) continue; B.tri({ p: [x + s * (h[0] + 0.03), y + 0.035, L.cz(y)], w: h[1] }, { p: [x + s * (h[0] + 0.075), y - 0.045, L.cz(y) - 0.03], w: h[1] }, { p: [x + s * (h[0] + 0.03), y - 0.03, L.cz(y)], w: h[1] }, rank === 4 ? 'g' : 'l'); }
  B.hide('leg' + S, 1, k.y - 0.36, -0.12);
});

// ---------- cloth
PIECES.robe = (B, { rank = 0, tatter = 0 }, ctx) => {
  const w = stiff(B), angs = [0, 10, 34, 60, 90, 120, 150, 180, 210, 240, 270, 300, 326, 350], spine = B.spine, long = ctx.legs === 'skirt', z = (y) => spine(y) + front0(B, y);
  const low = long ? [[0.0, 0.026, 'b'], [-0.07, 0.04, 't'], [-0.09, 0.043, 't'], [-0.09, 0.03, 'd']] : [[0.0, 0.026, 'b'], [-0.1, 0.045, 'b'], [-0.24, 0.062, 't'], [-0.265, 0.066, 't'], [-0.265, 0.05, 'd']];
  const rings = [[0.615, 0.0, 't'], [0.615, 0.02, 't'], [0.592, 0.022, 'b'], [0.5, 0.017, 'b'], [0.36, 0.018, 'b'], [0.24, 0.015, 'b'], [0.135, 0.012, 'a'], [0.135, 0.022, 'a'], [0.08, 0.023, 'a'], [0.08, 0.014, 'b'], ...low];
  B.ringsY({ group: 'torso', cz: spine, angs, lim: torsoLim, hull: true, rings, weight: (p, h, y) => (y > 0.3 ? B.bone('Torso', 1) : y > -0.01 ? w(p, h, y) : legSide(B, 0.75)(p, h, y)), shape: (a, y) => (y < 0.07 ? (Math.abs(((a / 30) % 2) - 1) - 0.5) * 0.016 * ramp(-y, -0.08, 0.1) : 0), role: (r, c) => (rings[r][2] === 'b' && (c === 0 || c === 13) ? 't' : rings[r][2]) });
  // sash ends
  B.put(Box(0.03, 0.2, 0.008), { at: [0.04, 0.0, z(0.02) + 0.036], rot: [-0.05, 0, 0.08], w: B.bone('Body', 1), role: 'a' });
  if (rank >= 2) B.ringsY({ group: 'torso', cz: spine, closed: false, angs: arc(35, 325, 10), lim: () => 0.1, weight: () => B.bone('Torso', 1), shape: (a, y, r) => (r === 0 ? 0.02 + 0.02 * -cos(a) : 0), rings: [[0.612, 0.03, 't'], [0.612, 0.02, 't'], [0.6, 0.012, 't']].map((q, i) => q) });
  both((s) => { // wide sleeves
    const S = s > 0 ? 'L' : 'R', el = Math.abs(B.B.J['LowerArm' + S].x), wr = Math.abs(B.B.J['Palm' + S].x), end = wr - 0.03, wide = 0.035 + rank * 0.009, n = even(10), hang = (a, x) => ramp(x, el - 0.05, end) * 0.05 * Math.max(0, -cos(a));
    B.ringsX({ group: 'arm', side: s, angs: n, shape: hang, rings: [[0.12, 0.012, 'b'], [0.2, 0.018, 'b'], [0.32, 0.018, 'b'], [el, 0.02, 'b'], [(el + end) / 2, 0.018 + wide * 0.45, 'b'], [end - 0.035, 0.018 + wide * 0.9, 't'], [end, 0.02 + wide, 't'], [end, 0.008 + wide, 'd'], [end - 0.1, 0.012, 'd']] });
    B.hide('arm' + S, 0, s > 0 ? 0.2 : -(end - 0.1), s > 0 ? end - 0.1 : -0.2);
  });
  B.hide('torso', 1, 0.0, 0.585);
};
PIECES.robe.uses = ['legs'];
PIECES.skirt = (B, { rank = 0, tatter = 0 }, ctx) => {
  const n = 20, angs = even(n), cz = (y) => 0.0 - 0.02 * ramp(-y, 0, 0.8), w = legSide(B), y1 = -0.8, flare = 0.07 + rank * 0.008;
  const fold = (a, y, r) => (Math.round(a / 18) % 2 ? 1 : -1) * 0.011 * ramp(-y, 0.0, 0.5), rag = (i) => (tatter ? [0, 0.05, 0.015, 0.075, 0.03][i % 5] : 0);
  const over = ctx.body ? 0 : 0.012, rows = [...(over ? [[0.115, 0.012, 't'], [0.112, 0.024, 't']] : []), [0.085, 0.006 + over, 'b'], [0.02, 0.014 + over, 'b'], [-0.1, 0.022, 'b'], [-0.25, 0.032, 'b'], [-0.42, 0.045, 'b'], [-0.58, 0.056, 'b'], [y1 + 0.06, flare - 0.004, 't'], [y1, flare, 't']];
  const made = rows.map(([y, g]) => { const save = B.skin; let out; B.skin = () => {}; out = B.ringsY({ group: y > 0.03 ? 'torso' : 'legs', cz, angs, hull: true, weight: w, shape: fold, rings: [[Math.max(-0.45, y), g + (y < -0.45 ? 0.02 : 0), 'b'], [y > 0.03 ? 0.06 : -0.3, 0, 'b']] })[0]; delete B.skin; return out.map((v, i) => { const p = [v.p[0], y, v.p[2]]; if (y === y1) p[1] += rag(i); return { p, w: w(p, null, y) }; }); });
  B.skin(made, (r, c) => (rows[r][2] === 'b' && (c === 0 || c === n - 1) && rank !== 3 ? 'l' : rows[r][2]), true);
  both((s) => B.hide('leg' + (s > 0 ? 'L' : 'R'), 1, -0.7, 0.1)); B.hide('torso', 1, -0.3, ctx.body ? 0.04 : 0.1);
};
PIECES.skirt.uses = ['body'];

// ---------- heads. The skull is 0.21 wide, 0.26 deep; its middle is level 0.775, a little behind centre.
const HZ = -0.05, head = (B) => B.bone('Head', 1);
PIECES.helm = (B, { rank = 0 }) => {
  const w = head(B), angs = [0, 10, 24, 42, 66, 92, 118, 146, 180, 214, 242, 268, 294, 318, 336, 350], N = 16, off = (c) => Math.min(c, N - 1 - c); // columns from the front
  const rows = [[0.957, 0.004, 0.004, 0.004, 'b'], [0.945, 0.045, 0.05, 0.055, 'b'], [0.905, 0.092, 0.1, 0.108, 'b'], [0.855, 0.118, 0.128, 0.14, rank ? 't' : 'b'], [0.825, 0.125, 0.139, 0.147, 'b'], [0.765, 0.127, 0.143, 0.148, 'b'], [0.7, 0.121, 0.14, 0.138, 'b'], [0.65, 0.113, 0.13, 0.13, 't'], [0.628, 0.121, 0.132, 0.143, 't'], [0.628, 0.108, 0.115, 0.125, 'd']];
  const comb = (p, a, y) => { if (rank >= 2 && (a < 1 || a === 180) && y > 0.8) { const k = 0.02; return [p[0], p[1] + (y > 0.9 ? k : 0), p[2] + (a === 180 ? -k : k) * (y > 0.95 ? 0 : 1)]; } return p; };
  B.dome({ z: HZ, rows, angs, w, bend: comb, role: (r, c) => { const o = off(c); if (r === 4 && o < 3) return null; if ((r === 5 || r === 6 || r === 7 || r === 8) && o < 1) return null; if (r === 3) return rank ? 't' : 'b'; if (r === 5 && o === 2) return 'b'; if ((r === 5 || r === 6) && o === 1) return 'l'; return rows[r][4]; } });
  // nose guard, and dark behind the eye slot so hair or neck never show
  B.put(Box(0.022, 0.09, 0.02), { at: [0, 0.79, HZ + 0.142], rot: [-0.05, 0, 0], w, role: 't' });
  if (rank === 0) B.put(Ball(0.02), { at: [0, 0.965, HZ], w, role: 't' });
  if (rank === 1) both((s) => B.put(Ball(0.018), { at: [s * 0.13, 0.775, HZ], w, role: 't' }));
  if (rank === 2) B.solid(plate([[0.13, -0.02], [0.12, 0.09], [0.02, 0.145], [-0.09, 0.125], [-0.155, 0.03], [-0.13, 0], [-0.07, 0.08], [0.02, 0.1], [0.1, 0.06]], 0.018), new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0.009, 0.862, HZ), w, 't');
  if (rank === 3) both((s) => { B.put(plate([[0, 0], [0.07, 0.03], [0.15, 0.15], [0.04, 0.1], [-0.02, 0.05]], 0.014), { at: [s * 0.122, 0.8, HZ + 0.02], rot: [0, Math.PI / 2 + s * 0.2, 0], w, role: 'l' }); });
  if (rank === 3) B.put(Gem(0.026), { at: [0, 0.862, HZ + 0.148], size: [1, 1.2, 0.6], w, role: 'a' });
  if (rank === 4) { B.solid(plate([[0.15, -0.03], [0.135, 0.09], [0.04, 0.155], [-0.08, 0.17], [-0.24, 0.14], [-0.17, 0.09], [-0.2, 0.02], [-0.15, 0], [-0.13, 0.03], [-0.07, 0.08], [0.02, 0.1], [0.1, 0.06]], 0.016), new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0.008, 0.862, HZ), w, 'g'); both((s) => B.put(plate([[0, -0.02], [0.05, 0], [0.19, 0.14], [0.06, 0.09], [-0.02, 0.04]], 0.014), { at: [s * 0.122, 0.79, HZ], rot: [0, Math.PI / 2 + s * 0.25, 0], w, role: 'l' })); }
  B.hide('hair', 1, 0, 2);
};
PIECES.greathelm = (B) => {
  const w = head(B), angs = [0, 18, 45, 80, 110, 145, 180, 215, 250, 280, 315, 342], rows = [[0.95, 0.004, 0.004, 0.004, 'd'], [0.945, 0.095, 0.1, 0.11, 'd'], [0.93, 0.115, 0.128, 0.135, 'b'], [0.805, 0.127, 0.15, 0.148, 'g'], [0.785, 0.128, 0.152, 0.148, 'b'], [0.7, 0.122, 0.15, 0.142, 'b'], [0.64, 0.112, 0.136, 0.132, 'd'], [0.62, 0.122, 0.14, 0.145, 'd'], [0.62, 0.1, 0.11, 0.12, 'd']];
  B.dome({ z: HZ, rows, angs, w, bend: (p, a, y) => (a < 1 && y < 0.94 ? [p[0], p[1], p[2] + 0.02] : p), role: (r, c) => (r === 3 ? (c < 3 || c > 8 ? 'g' : 'b') : rows[r][4]) });
  B.put(Box(0.02, 0.17, 0.012), { at: [0, 0.71, HZ + 0.168], w, role: 'a' }); B.put(Box(0.012, 0.09, 0.014), { at: [0, 0.71, HZ + 0.172], w, role: 'g' });
  both((s) => { B.put(Cone(0.03, 0.15, 5), { at: [s * 0.13, 0.93, HZ], rot: [-0.25, 0, -s * 0.75], w, role: 'l' }); }); B.hide('hair', 1, 0, 2); B.hide('torso', 1, 0.645, 0.7);
};
// soft hood down to the shoulders
PIECES.hood = (B, { kind = 'leather', peak = 0.02 }) => {
  const w = head(B), angs = [0, 18, 38, 62, 90, 118, 148, 180, 212, 242, 270, 298, 322, 342], N = 14, off = (c) => Math.min(c, N - 1 - c), T = B.bone('Torso', 0.75, 'Head', 0.25), T2 = B.bone('Torso', 1), deep = kind === 'wraith' ? 0.035 : 0;
  const rows = [[0.955 + peak, 0.004, 0.004, 0.004, 'b', -0.03 - peak], [0.935, 0.06, 0.07, 0.085, 'b', -0.01], [0.885, 0.105, 0.12 + deep, 0.13, 'b'], [0.84, 0.12, 0.128 + deep, 0.145, 't'], [0.82, 0.125, 0.135 + deep, 0.15, 'b'], [0.74, 0.125, 0.125 + deep, 0.148, 'b'], [0.67, 0.112, 0.118 + deep, 0.13, 'b'], [0.635, 0.118, 0.125, 0.135, 'b'], [0.6, 0.155, 0.14, 0.155, 't'], [0.585, 0.165, 0.145, 0.16, 't']];
  const R = rows.map(([y, rx, f, b, , dz = 0], r) => angs.map((a) => ({ p: [sin(a) * rx, y, HZ + dz + cos(a) * (cos(a) > 0 ? f : b)], w: r < 6 ? w : r < 8 ? T : T2 })));
  B.skin(R, (r, c) => { const o = off(c); if (r >= 4 && r <= 5 && o < 3) return null; if (r === 3 && o < 3) return 't'; if (r >= 4 && r <= 5 && o === 3) return 't'; return rows[r][4]; }, true);
  if (kind === 'wolf') { // a wolf's head for a hood
    B.solid(Box(0.1, 0.055, 0.13), new THREE.Matrix4().makeRotationX(0.25).setPosition(0, 0.9, HZ + 0.15), w, 'b'); B.put(Box(0.05, 0.035, 0.03), { at: [0, 0.9, HZ + 0.225], w, role: 'd' });
    both((s) => { B.put(Cone(0.035, 0.1, 4), { at: [s * 0.07, 0.985, HZ + 0.0], rot: [-0.15, 0.5, -s * 0.2], w, role: 'l' }); B.put(Ball(0.012), { at: [s * 0.042, 0.93, HZ + 0.135], w, role: 'a' }); B.put(Cone(0.01, 0.04, 4), { at: [s * 0.035, 0.862, HZ + 0.19], rot: [Math.PI, 0, 0], w, role: 't' }); });
    both((s) => { for (let i = 0; i < 3; i++) B.put(Cone(0.03, 0.09, 4), { at: [s * (0.1 + i * 0.012), 0.8 - i * 0.07, HZ - 0.03 - i * 0.01], rot: [Math.PI, 0, s * 0.3], w: i < 2 ? w : T, role: i % 2 ? 'l' : 'b' }); });
  }
  if (kind === 'wraith') { B.dome({ z: HZ, rows: [[0.87, 0.1, 0.09, 0.1, 'd'], [0.8, 0.108, 0.105, 0.1, 'd'], [0.7, 0.1, 0.1, 0.1, 'd'], [0.645, 0.08, 0.08, 0.1, 'd']], angs: arc(-90, 90, 6), closed: false, w, role: () => 'd' }); both((s) => B.put(Gem(0.014), { at: [s * 0.036, 0.79, HZ + 0.112], size: [1.5, 0.7, 0.6], w, role: 'g' })); }
  B.hide('hair', 1, 0, 2); if (kind === 'wraith') B.hide('torso', 1, 0.6, 0.7);
};
PIECES.coif = (B, { rank = 0 }) => {
  PIECES.hood(B, { kind: 'leather', peak: 0.0 }); const w = head(B);
  if (rank === 1) both((s) => B.put(Cone(0.016, 0.07, 5), { at: [s * 0.1, 0.87, HZ + 0.09], rot: [0.9, 0, -s * 0.5], w, role: 'l' }));
  if (rank === 2) for (let i = 0; i < 4; i++) B.put(Cone(0.02, 0.05, 5), { at: [0, 0.965 - Math.abs(i - 1.2) * 0.014, HZ + 0.08 - i * 0.055], rot: [0.5 - i * 0.35, 0, 0], w, role: 'l' });
  if (rank === 3) for (let i = 0; i < 4; i++) B.put(plate([[-0.035, 0], [0.035, 0], [-0.015, 0.1 - i * 0.012]], 0.012), { at: [0.006, 0.945 - i * i * 0.014, HZ + 0.06 - i * 0.06], rot: [0, Math.PI / 2, 0], w, role: 'l' });
  if (rank === 4) both((s) => { B.put(Cone(0.022, 0.13, 5), { at: [s * 0.1, 0.95, HZ + 0.03], rot: [-0.5, 0, -s * 0.55], w, role: 'g' }); });
};
PIECES.cap = (B, { kind = 'wool' }) => { // knitted or folded cap
  const w = head(B), angs = even(12), y0 = 0.852, rows = kind === 'wool' ? [[0.985, 0.03, 0.03, 0.03, 'a', -0.03], [0.965, 0.055, 0.06, 0.07, 'b', -0.02], [0.925, 0.105, 0.11, 0.13, 'b', -0.01], [0.875, 0.12, 0.128, 0.145, 'b'], [0.875, 0.129, 0.138, 0.153, 't'], [y0 - 0.022, 0.129, 0.138, 0.153, 't'], [y0 - 0.022, 0.1, 0.1, 0.11, 'd']] : [[0.95, 0.03, 0.03, 0.03, 'b', -0.03], [0.945, 0.1, 0.11, 0.13, 'b', -0.02], [0.905, 0.15, 0.165, 0.18, 'b', -0.01], [0.88, 0.125, 0.135, 0.15, 't'], [y0 - 0.01, 0.122, 0.132, 0.147, 't'], [y0 - 0.01, 0.1, 0.1, 0.11, 'd']];
  B.dome({ z: HZ, rows: [[rows[0][0] + 0.005, 0.002, 0.002, 0.002, kind === 'wool' ? 'a' : 'b', rows[0][5]], ...rows], angs, w }); if (kind === 'wool') B.put(Ball(0.034, 1), { at: [0, 1.0, HZ - 0.03], w, role: 'a' }); B.hide('hair', 1, 0.86, 2);
};
PIECES.wizard = (B, { brim = 0.23, tall = 0.42, crook = 0.12, rank = 0, tatter = 0 }) => {
  const w = head(B), n = 14, angs = even(n), y0 = 0.86, sag = (p, a, y) => (y < y0 + 0.004 ? [p[0], p[1] - 0.05 * (Math.hypot(p[0], p[2] - HZ) - 0.12) / 0.1 * (0.5 + 0.5 * -cos(a * 2)) * 0.6 - (tatter && Math.hypot(p[0], p[2] - HZ) > 0.18 ? [0, 0.03, 0.01, 0.045][Math.round((a / 360) * n) % 4] : 0), p[2]] : p);
  const at = (t) => [y0 + 0.03 + tall * t, 0.12 * (1 - t) ** 0.9 + 0.004, -crook * t * t]; const cone = [1, 0.8, 0.58, 0.36, 0.16].map((t) => { const [y, r, dz] = at(t); return [y - (t > 0.75 ? crook * 0.5 * (t - 0.75) * 4 : 0), r, r * 1.05, r * 1.15, 'b', dz]; });
  B.dome({ z: HZ, w, angs, bend: sag, rows: [...cone, [y0 + 0.055, 0.118, 0.126, 0.142, 'a'], [y0 + 0.055, 0.126, 0.134, 0.15, 'a'], [y0 + 0.008, 0.13, 0.138, 0.155, 'a'], [y0 + 0.006, 0.13, 0.138, 0.155, 'b'], [y0 + 0.002, brim * 0.86, brim * 0.9, brim * 0.92, 't'], [y0, brim, brim * 1.05, brim * 1.08, 't'], [y0 - 0.008, brim * 0.99, brim * 1.04, brim * 1.07, 'd'], [y0 - 0.006, 0.1, 0.105, 0.12, 'd']] });
  B.put(rank >= 3 ? Gem(0.026) : Box(0.04, 0.045, 0.012), { at: [0, y0 + 0.032, HZ + 0.142], w, role: rank >= 3 ? 'g' : 'l' });
  if (rank === 4) for (let i = 0; i < 3; i++) B.put(Gem(0.012), { at: [[0.07, -0.06, 0.03][i], y0 + 0.12 + i * 0.07, HZ + 0.08 - i * 0.03], w, role: 'g' });
  B.hide('hair', 1, 0.87, 2);
};
PIECES.brimhat = (B) => {
  const w = head(B), angs = even(14); B.dome({ z: HZ, w, angs, bend: (p, a, y) => (y < 0.862 && Math.hypot(p[0], p[2] - HZ) > 0.17 ? [p[0], p[1] - 0.03 + 0.025 * cos(a * 2 + 180), p[2]] : p), rows: [[0.968, 0.002, 0.002, 0.002, 'b'], [0.965, 0.08, 0.09, 0.1, 'b'], [0.945, 0.108, 0.118, 0.132, 'b'], [0.89, 0.122, 0.13, 0.146, 'a'], [0.89, 0.126, 0.134, 0.15, 'a'], [0.865, 0.128, 0.136, 0.152, 'b'], [0.861, 0.2, 0.215, 0.22, 'b'], [0.858, 0.24, 0.26, 0.26, 'd'], [0.852, 0.238, 0.255, 0.255, 'd'], [0.855, 0.1, 0.1, 0.12, 'd']] });
  B.put(plate([[0, 0], [0.02, 0.06], [0, 0.11], [-0.02, 0.05]], 0.006), { at: [0.128, 0.88, HZ - 0.01], rot: [-0.5, Math.PI / 2, 0], w, role: 'l' }); B.hide('hair', 1, 0.87, 2);
};
PIECES.crown = (B, { spikes = 8, tall = 0.1, kind = 'barrow' }) => {
  const w = head(B), n = spikes * 2, angs = even(n), y = 0.872, rx = 0.116, rf = 0.126, rb = 0.142, k = (a) => (Math.round((a / 360) * n) % 2 ? 0 : 1), front = (a) => 1 + 0.55 * Math.max(0, cos(a)) ** 2;
  B.dome({ z: HZ, w, angs, rows: [[y + 0.04, rx + 0.018, rf + 0.018, rb + 0.018, 'b'], [y + 0.03, rx + 0.014, rf + 0.014, rb + 0.014, 'b'], [y - 0.02, rx + 0.01, rf + 0.01, rb + 0.01, 'd'], [y - 0.025, rx - 0.008, rf - 0.008, rb - 0.008, 'd'], [y + 0.035, rx, rf, rb, 'd']], bend: (p, a, yy) => (yy > y + 0.032 ? [p[0], p[1] + k(a) * tall * front(a), p[2]] : p), role: (r) => (r === 0 ? 'l' : r === 1 ? 'b' : 'd') });
  for (let i = 0; i < 5; i++) { const a = [0, 45, 315, 90, 270][i]; B.put(Gem(i ? 0.014 : 0.024), { at: [sin(a) * (rx + 0.016), y + 0.006, HZ + cos(a) * (rf + 0.016)], w, role: 'g' }); }
  if (kind === 'ember') for (let i = 0; i < 5; i++) { const a = [0, 45, 315, 90, 270][i]; B.put(Cone(0.012, 0.07, 4), { at: [sin(a) * (rx + 0.012), y + 0.075 + (i ? 0 : 0.03), HZ + cos(a) * (rf + 0.012)], w, role: 'g' }); }
  B.hide('hair', 1, 0.915, 2);
};

// ---------- capes
PIECES.cape = (B, { len = 1.12, wide = 1, kind = 'plain', tatter = 0, sign }, ctx) => {
  const cols = 9, rowsN = 9, J = B.B.J, T = B.bone('Torso', 1), nb = B.B.nb, top = 0.6, spine = B.spine, over = ctx.legs === 'skirt' ? 0.05 : 0, chest = ctx.body ? 0.022 : 0, narrow = ctx.body === 'plate' ? 0.82 : 1;
  const back = (y) => { const h = B.B.ray(B.B.cut(y > 0 ? 'torso' : 'legs', 1, Math.max(-0.2, y)), 0, spine(y), 0, -1); return -spine(y) + (h ? h[0] : 0.12); };
  const rows = []; let z = 0;
  for (let r = 0; r < rowsN; r++) {
    const t = r / (rowsN - 1), y = top - len * t; z = Math.max(z + (y < 0.3 ? 0.012 : 0), back(Math.max(-0.2, y)) + 0.035 + chest + over * ramp(t, 0.35, 0.8), ctx.body === 'plate' ? (r === 0 ? 0.185 : 0.24) : 0); const hw = (0.15 * narrow + (0.12 + 0.09 * t) * ramp(t, 0, 0.35)) * wide;
    const k = ramp(y, 0.12, -0.12); const w0 = r === 0 ? T : r === 1 ? [[nb, 0.6], [T[0][0], 0.4]] : k >= 1 ? [[nb + 1, 1]] : k <= 0 ? [[nb, 1]] : [[nb, 1 - k], [nb + 1, k]];
    rows.push(Array.from({ length: cols }, (_, c) => { const u = (c / (cols - 1)) * 2 - 1, fold = (c % 2 ? 1 : -1) * 0.013 * ramp(t, 0.1, 0.6), curl = 0.045 * u * u * (1 - ramp(t, 0.1, 0.5)) + 0.05 * u * u * ramp(t, 0.2, 1); let yy = y - (r === 0 ? 0.02 * u * u : 0); if (r === rowsN - 1) yy += tatter ? [0, 0.1, 0.02, 0.14, 0.05, 0.12, 0.0, 0.09, 0.03][c] : 0.025 * u * u; return { p: [u * hw, yy, -(z + fold - curl)], w: w0 }; }));
  }
  const edge = (r, c) => r === rowsN - 2 || c === 0 || c === cols - 2, patch = { '2,5': 'l', '4,2': 'd', '5,6': 'l', '3,3': 't', '6,4': 'l' };
  const pattern = { plain: (r, c) => (edge(r, c) ? 't' : 'b'), feather: (r) => (r % 2 ? 'b' : 'd'), scale: (r) => (r % 2 ? 'b' : 'd'), fur: () => 'b', rag: (r, c) => patch[r + ',' + c] || 'b', ember: (r) => (r === rowsN - 2 ? 'g' : r === rowsN - 3 ? 'a' : 'b') }[kind];
  // two sides: outside in the main paint, inside darker
  for (let r = 0; r + 1 < rowsN; r++) for (let c = 0; c + 1 < cols; c++) { const [a, b, d, e] = [rows[r][c], rows[r + 1][c], rows[r + 1][c + 1], rows[r][c + 1]], off = (v) => ({ p: [v.p[0], v.p[1], v.p[2] + 0.008], w: v.w }); B.quad(a, e, d, b, pattern(r, c)); B.quad(off(a), off(b), off(d), off(e), 'd'); }
  if (kind === 'feather' || kind === 'scale' || kind === 'fur') { // overlapping rows of feathers, scales or tufts
    const mid = (a, b, f, dz, dy = 0) => ({ p: [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f + dy, a.p[2] + (b.p[2] - a.p[2]) * f + dz], w: f < 0.5 ? a.w : b.w });
    for (let r = kind === 'fur' ? 1 : 0; r < rowsN - 1; r++) for (let k = 0; k < cols - 1 + (r % 2); k++) {
      const x0 = Math.max(0, k - (r % 2) / 2), x1 = Math.min(cols - 1, x0 + (r % 2 && (k === 0 || k === cols - 1) ? 0.5 : 1)), at = (row, x, dz, dy) => { const i = Math.min(cols - 2, Math.floor(x)); return mid(row[i], row[i + 1], x - i, dz, dy); }, low = rows[r + 1], xm = (x0 + x1) / 2;
      if (kind === 'fur' && (r * 7 + k * 5) % 3) continue; const q = kind === 'fur' ? 'l' : (r * 3 + k * 5) % 7 === 0 ? 'a' : (r + k) % 2 ? 'l' : 'b', n = kind === 'fur' ? 0.3 : 0;
      const A = at(rows[r], x0 + n, -0.008), C = at(rows[r], x1 - n, -0.008), M = at(low, xm, -0.03, kind === 'scale' ? 0.012 : -0.02); if (kind === 'scale') { const L = at(low, x0, -0.022, 0.05), Q = at(low, x1, -0.022, 0.05); B.tri(A, C, Q, q); B.tri(A, Q, L, q); B.tri(L, Q, M, q); } else B.tri(A, C, M, q);
    }
  }
  if (sign) { // a badge on the back, set to the slope of the cloth
    const a = rows[2][4].p, b = rows[4][4].p, tilt = Math.atan2(a[2] - b[2], a[1] - b[1]), at = [0, 0.27, a[2] + (b[2] - a[2]) * (a[1] - 0.27) / (a[1] - b[1]) - 0.026], M4 = new THREE.Matrix4().makeRotationX(tilt).setPosition(...at), w = [[nb, 1]];
    B.solid(plate(SIGNS[sign], 0.026), M4, w, 'a'); if (sign === 'skull') both((s) => B.solid(Box(0.03, 0.032, 0.012), M4.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.036, 0.03, -0.004)), w, 'd'));
  }
  // collar and clasp
  const fur = kind === 'fur' || kind === 'feather', angs = even(16); const lim = () => 0.125;
  B.ringsY({ group: 'torso', cz: spine, angs, lim, hull: true, weight: () => T, shape: (a, y, r) => (fur && r % 2 ? (Math.round(a / 22.5) % 2 ? 0.02 : 0) : 0) + chest * 0.7, rings: fur ? [[0.63, 0.018, 'l'], [0.632, 0.055, 'l'], [0.605, 0.07, 'l'], [0.57, 0.035, 'l'], [0.57, 0.01, 'd']] : [[0.63, 0.012, 't'], [0.632, 0.032, 't'], [0.605, 0.04, 'b'], [0.575, 0.03, 'b'], [0.575, 0.01, 'd']] });
  B.put(Gem(0.026), { at: [0, 0.592, spine(0.59) + front0(B, 0.59) + 0.05 + chest], size: [1, 1, 0.6], w: T, role: kind === 'ember' ? 'g' : 'a' });
};
PIECES.cape.uses = ['body', 'legs'];
const SIGNS = { leaf: [[0, -0.12], [0.055, -0.03], [0.07, 0.04], [0.035, 0.06], [0, 0.13], [-0.035, 0.06], [-0.07, 0.04], [-0.055, -0.03]], wyrm: [[-0.09, 0.07], [-0.03, 0.03], [0, 0.1], [0.03, 0.03], [0.09, 0.07], [0.05, -0.03], [0, -0.12], [-0.05, -0.03]], spire: [[-0.075, -0.11], [-0.035, -0.02], [-0.02, 0.04], [0, 0.15], [0.02, 0.04], [0.035, -0.02], [0.075, -0.11]], gull: [[-0.14, 0.03], [-0.07, 0.075], [0, 0.01], [0.07, 0.075], [0.14, 0.03], [0.06, 0.03], [0, -0.06], [-0.06, 0.03]], skull: [[-0.07, 0.09], [0.07, 0.09], [0.085, 0.01], [0.04, -0.03], [0.04, -0.09], [-0.04, -0.09], [-0.04, -0.03], [-0.085, 0.01]] };

// ---------- shields and what else sits on the left arm
function onArm(B) { const s = B.B.sockets.socket_hand_l; return { m: s.m, w: [[s.bone, 1]] }; } // metres, +y up, +z away from the body
const outline = (pts) => { const o = pts.map((p) => p); return [...o, ...[...o].reverse().filter(([x]) => x > 0.001).map(([x, y]) => [-x, y])]; };
PIECES.heater = (B, { rank = 0 }) => {
  const { m, w } = onArm(B), k = 1 + rank * 0.035, half = [[0, 0.34], [0.12, 0.335], [0.235, 0.3], [0.255, 0.1], [0.22, -0.08], [0.13, -0.25], [0, -0.36]].map(([x, y]) => [x * k, y * k]), curve = (x, y) => 0.05 - 1.1 * x * x - 0.12 * y * y;
  const ring = (s, dz) => outline(half).map(([x, y]) => new THREE.Vector3(x * s, y * s, curve(x * s, y * s) + dz)), V = (v) => ({ p: v.clone().applyMatrix4(m).toArray(), w }), rows = [ring(1, -0.022), ring(1.0, 0.004), ring(0.97, 0.014), ring(0.84, 0.012), ring(0.83, 0.0), ring(0.42, 0.004), ring(0.02, 0.006)].map((r) => r.map(V)), n = rows[0].length;
  B.skin(rows.map((r) => [...r].reverse()), (r, c) => (r < 2 ? 't' : r === 2 ? 'b' : r === 3 ? 'd' : rank >= 3 ? ((Math.floor((c + 1) / 3) % 2) ? 's' : 'b') : 's'), true); B.skin([ring(1, -0.022).map(V), ring(0.02, -0.02).map(V)], () => 'd', true);
  const bar = (w0, h0, x, y, role, d = 0.014) => { const g = Box(w0, h0, d); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + curve(p.getX(i) + x, p.getY(i) + y) + 0.01); B.solid(g, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0)), w, role); };
  const cross = new THREE.BoxGeometry(0.05, 0.62 * k, 0.014, 1, 4), across = new THREE.BoxGeometry(0.44 * k, 0.05, 0.014, 4, 1); for (const [g, y] of [[cross, -0.01], [across, 0.06]]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + curve(p.getX(i), p.getY(i) + y) + 0.008); g.computeVertexNormals(); B.solid(g, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)), w, 'b'); }
  const boss = rank === 4 ? new THREE.OctahedronGeometry(0.075, 0) : new THREE.CylinderGeometry(0.03, 0.065, 0.035, 8).rotateX(Math.PI / 2); B.solid(boss, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.06, 0.066).scale(new THREE.Vector3(1, 1, rank === 4 ? 0.45 : 1))), w, rank === 4 ? 'g' : rank === 3 ? 'a' : 'l');
  if (rank === 4) for (const [x, y] of [[0, 0.3], [0.2, 0.06], [-0.2, 0.06], [0, -0.26]]) B.solid(Gem(0.022), m.clone().multiply(new THREE.Matrix4().makeTranslation(x * k, y, curve(x * k, y) + 0.018)), w, 'g');
};
PIECES.round = (B, { r = 0.24, kind = 'wood' }) => {
  const { m, w } = onArm(B), n = kind === 'stone' ? 9 : 14, wob = (i) => (kind === 'stone' ? [1, 1.14, 0.93, 1.08, 1.16, 0.95, 1.1, 0.98, 1.12][i % 9] : 1), V = (q, z) => Array.from({ length: n }, (_, i) => { const a = -(i / n) * Math.PI * 2; return { p: new THREE.Vector3(Math.cos(a) * q * wob(i), Math.sin(a) * q * wob(i), z).applyMatrix4(m).toArray(), w }; });
  const rows = kind === 'stone' ? [V(r * 0.02, -0.03), V(r, -0.02), V(r * 1.02, 0.02), V(r * 0.72, 0.085), V(r * 0.02, 0.1)] : [V(r * 0.02, -0.012), V(r, -0.012), V(r * 1.01, 0.014), V(r * 0.87, 0.024), V(r * 0.86, 0.014), V(r * 0.3, 0.04), V(r * 0.28, 0.05), V(r * 0.02, 0.085)];
  B.skin(rows, (q, c) => (kind === 'stone' ? (q === 0 ? 'd' : q === 1 ? 'd' : (c + q) % 3 ? 'b' : 'l') : 'dtttsltt'[q] === 's' ? (c % 2 ? 's' : 'b') : 'dttdslll'[q]), true);
  if (kind === 'stone') for (const [x, y, s] of [[0.09, 0.07, 0.05], [-0.1, 0.03, 0.06], [0.0, -0.11, 0.055], [0.12, -0.09, 0.035]]) B.solid(new THREE.DodecahedronGeometry(s, 0), m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.09)), w, 'a');
};
PIECES.lantern = (B) => {
  const { m, w } = onArm(B), P = (g, y, role, x = 0) => B.solid(g, m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.0)), w, role);
  P(new THREE.TorusGeometry(0.05, 0.008, 4, 10), -0.03, 'd'); P(Cone(0.085, 0.07, 6), -0.12, 'b'); P(Cyl(0.055, 0.06, 0.13, 6), -0.22, 'g'); P(Cyl(0.075, 0.08, 0.03, 6), -0.3, 'b'); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; B.solid(Box(0.01, 0.15, 0.01), m.clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.066, -0.22, Math.cos(a) * 0.066)), w, 'd'); }
};
