// Hollowmere map data: reading and writing map files, heights, walkable tiles and path checks.
// No three.js here, so the game, the editor and test scripts (Node) can all use it.
// The file format is described in solo-rpg/world/map-format.md.

export const FORMAT = 'hollowmere-map', VERSION = 1, DEFAULT_FLOOR_Y = 0.06;
export const SIDES = ['N', 'S', 'W', 'E'];
export const ROOFS = ['4x4', '4x6', '6x6', '6x8', '8x8'];

// ---------- base64 <-> bytes (works in browsers and Node)
export function bytesToB64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
export function b64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') { const b = Buffer.from(b64, 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice(); }
  const s = atob(b64), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

// ---------- maps in memory: like the file, but grids are typed arrays and heights are metres
export function newMap({ width = 72, depth = 72, name = 'New map', height = 0.1 } = {}) {
  const nv = (width + 1) * (depth + 1);
  return {
    name, width, depth, waterLevel: -0.32, start: [Math.floor(width / 2), Math.floor(depth / 2)],
    heights: new Float32Array(nv).fill(height), paint: new Uint8Array(nv * 3), tiles: new Uint8Array(width * depth),
    buildings: [], objects: [], spawns: [], areas: [], notes: '', extra: {}
  };
}
const KNOWN = new Set(['format', 'version', 'name', 'width', 'depth', 'waterLevel', 'start', 'terrain', 'tiles', 'buildings', 'objects', 'spawns', 'areas', 'notes']);
export function decodeMap(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  if (!j || j.format !== FORMAT) throw new Error('This is not a Hollowmere map file.');
  if (j.version !== VERSION) throw new Error('This map is format version ' + j.version + '; this reader knows version ' + VERSION + '.');
  const width = j.width | 0, depth = j.depth | 0;
  if (width < 4 || depth < 4 || width > 512 || depth > 512) throw new Error('Map size ' + width + ' x ' + depth + ' is out of range.');
  const nv = (width + 1) * (depth + 1);
  const hb = b64ToBytes(j.terrain.heights), heights = new Float32Array(nv);
  const dv = new DataView(hb.buffer, hb.byteOffset, hb.byteLength);
  if (hb.byteLength !== nv * 2) throw new Error('Height grid has the wrong size.');
  for (let i = 0; i < nv; i++) heights[i] = dv.getInt16(i * 2, true) / 100;
  const paint = b64ToBytes(j.terrain.paint); if (paint.length !== nv * 3) throw new Error('Ground paint grid has the wrong size.');
  const tiles = j.tiles ? b64ToBytes(j.tiles) : new Uint8Array(width * depth); if (tiles.length !== width * depth) throw new Error('Tile grid has the wrong size.');
  const extra = {}; for (const k of Object.keys(j)) if (!KNOWN.has(k)) extra[k] = j[k];
  return {
    name: j.name || 'Untitled', width, depth, waterLevel: j.waterLevel ?? -0.32, start: j.start || [width >> 1, depth >> 1],
    heights, paint, tiles, buildings: j.buildings || [], objects: j.objects || [], spawns: j.spawns || [], areas: j.areas || [], notes: j.notes || '', extra
  };
}
const r3 = (v) => Math.round(v * 1000) / 1000;
export function encodeMap(map) {
  const nv = (map.width + 1) * (map.depth + 1), hb = new Uint8Array(nv * 2), dv = new DataView(hb.buffer);
  for (let i = 0; i < nv; i++) dv.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(map.heights[i] * 100))), true);
  const clean = (o) => { const c = {}; for (const [k, v] of Object.entries(o)) if (!k.startsWith('_') && v !== undefined) c[k] = typeof v === 'number' ? r3(v) : v; return c; };
  return {
    format: FORMAT, version: VERSION, ...map.extra, name: map.name, width: map.width, depth: map.depth, waterLevel: map.waterLevel, start: map.start,
    terrain: { heights: bytesToB64(hb), paint: bytesToB64(map.paint) }, tiles: bytesToB64(map.tiles),
    buildings: map.buildings.map(clean), objects: map.objects.map(clean), spawns: map.spawns.map(clean), areas: map.areas.map(clean), notes: map.notes || ''
  };
}

// ---------- heights
export const vi = (map, x, z) => z * (map.width + 1) + x;
export function cornerH(map, x, z) {
  x = Math.max(0, Math.min(map.width, x)); z = Math.max(0, Math.min(map.depth, z));
  return map.heights[z * (map.width + 1) + x];
}
export function heightAt(map, x, z) {
  x = Math.max(0, Math.min(map.width - 1e-6, x)); z = Math.max(0, Math.min(map.depth - 1e-6, z));
  const tx = Math.floor(x), tz = Math.floor(z), u = x - tx, v = z - tz;
  const a = cornerH(map, tx, tz), b = cornerH(map, tx, tz + 1), c = cornerH(map, tx + 1, tz + 1), d = cornerH(map, tx + 1, tz);
  return u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
}
// Average paint weight (0..1) of a layer over a tile: 0 dirt, 1 cobble, 2 sand
export function tilePaint(map, tx, tz, layer) {
  const W1 = map.width + 1, p = map.paint;
  return (p[(tz * W1 + tx) * 3 + layer] + p[(tz * W1 + tx + 1) * 3 + layer] + p[((tz + 1) * W1 + tx) * 3 + layer] + p[((tz + 1) * W1 + tx + 1) * 3 + layer]) / 1020;
}
export const isRoad = (map, tx, tz) => tilePaint(map, tx, tz, 0) + tilePaint(map, tx, tz, 1) + tilePaint(map, tx, tz, 2) >= 0.5;

// ---------- buildings
export const floorY = (B) => B.floorY ?? DEFAULT_FLOOR_Y;
export const modulesOn = (B, side) => (side === 'N' || side === 'S' ? B.w / 2 : B.d / 2);
// Wall module centre on a side, the tile it stands on and its outward-facing angle.
export function sideModule(B, side, k) {
  const x0 = B.a + 0.5, z0 = B.b + 0.5;
  if (side === 'N') return { x: x0 + 1 + 2 * k, z: z0, rot: Math.PI, tile: [B.a + 1 + 2 * k, B.b] };
  if (side === 'S') return { x: x0 + 1 + 2 * k, z: z0 + B.d, rot: 0, tile: [B.a + 1 + 2 * k, B.b + B.d] };
  if (side === 'W') return { x: x0, z: z0 + 1 + 2 * k, rot: -Math.PI / 2, tile: [B.a, B.b + 1 + 2 * k] };
  return { x: x0 + B.w, z: z0 + 1 + 2 * k, rot: Math.PI / 2, tile: [B.a + B.w, B.b + 1 + 2 * k] };
}
export const OUT = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
export const doorTile = (B) => sideModule(B, B.door[0], B.door[1]).tile;
// 3 tiles wide, 2 deep, straight out from the door
export function doorApron(B) {
  const [tx, tz] = doorTile(B), [dx, dz] = OUT[B.door[0]], out = [];
  for (let i = 1; i <= 2; i++) for (let s = -1; s <= 1; s++) out.push([tx + dx * i + (dz ? s : 0), tz + dz * i + (dx ? s : 0)]);
  return out;
}
export const insideB = (B, tx, tz) => tx > B.a && tx < B.a + B.w && tz > B.b && tz < B.b + B.d;
export const onWallRing = (B, tx, tz) => tx >= B.a && tx <= B.a + B.w && tz >= B.b && tz <= B.b + B.d && !insideB(B, tx, tz);
export function buildingAt(map, tx, tz) {
  for (const B of map.buildings) { if (insideB(B, tx, tz)) return B; const d = doorTile(B); if (d[0] === tx && d[1] === tz) return B; }
  return null;
}
export function validBuildingSize(w, d) { return ROOFS.includes(Math.min(w, d) + 'x' + Math.max(w, d)); }

// ---------- objects
// size: { x0, x1, z0, z1 } footprint of the model at scale 1 (metres, before turning)
export function objectCorners(o, size) {
  const s = Array.isArray(o.scale) ? o.scale : [o.scale ?? 1, o.scale ?? 1, o.scale ?? 1];
  const c = Math.cos(o.rot || 0), sn = Math.sin(o.rot || 0);
  return [[size.x0, size.z0], [size.x1, size.z0], [size.x1, size.z1], [size.x0, size.z1]].map(([lx, lz]) => {
    lx *= s[0]; lz *= s[2];
    return [o.x + lx * c + lz * sn, o.z - lx * sn + lz * c];
  });
}
export function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
// Tiles an object blocks. cat: catalog entry; size: footprint at scale 1.
export function objectTiles(o, cat, size, shrink = 0.3) {
  const mode = o.block && o.block !== 'auto' ? o.block : (cat ? cat.block : 'box');
  if (mode === 'none') return [];
  if (mode === 'tile' || !size) return [[Math.floor(o.x), Math.floor(o.z)]];
  const pts = objectCorners(o, size);
  // shrink the footprint toward its centre
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cz = pts.reduce((a, p) => a + p[1], 0) / 4;
  const sp = pts.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; const k = Math.max(0, l - shrink * Math.SQRT2) / l; return [cx + dx * k, cz + dz * k]; });
  const xs = sp.map((p) => p[0]), zs = sp.map((p) => p[1]), out = [];
  for (let tz = Math.floor(Math.min(...zs)); tz <= Math.floor(Math.max(...zs)); tz++) for (let tx = Math.floor(Math.min(...xs)); tx <= Math.floor(Math.max(...xs)); tx++) if (pointInPoly(tx + 0.5, tz + 0.5, sp)) out.push([tx, tz]);
  return out.length ? out : [[Math.floor(o.x), Math.floor(o.z)]];
}
// Tiles under a walkable surface (dock): footprint without shrinking.
export function surfaceTiles(o, size) {
  const pts = objectCorners(o, size), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), out = [];
  for (let tz = Math.floor(Math.min(...zs)); tz <= Math.floor(Math.max(...zs) - 1e-6); tz++) for (let tx = Math.floor(Math.min(...xs)); tx <= Math.floor(Math.max(...xs) - 1e-6); tx++) if (pointInPoly(tx + 0.5, tz + 0.5, pts)) out.push([tx, tz]);
  return out;
}

// ---------- walkable tiles
// ctx: { catalog: model -> entry, sizes: model -> footprint }   Returns blocked grid and helpers.
export function computeBlocked(map, ctx) {
  const W = map.width, D = map.depth, blocked = new Uint8Array(W * D), owner = new Array(W * D).fill(null);
  const surfaceY = new Float32Array(W * D).fill(NaN);
  const set = (tx, tz, who) => { if (tx >= 0 && tz >= 0 && tx < W && tz < D) { blocked[tz * W + tx] = 1; if (!owner[tz * W + tx]) owner[tz * W + tx] = who; } };
  for (const o of map.objects) {
    const cat = ctx.catalog[o.model]; if (!cat || !cat.surface) continue;
    const top = objectBaseY(map, o, cat, null) + (o.yOffset ?? cat.yOffset ?? 0);
    for (const [tx, tz] of surfaceTiles(o, ctx.sizes[o.model] || { x0: -1, x1: 1, z0: -1, z1: 1 })) if (tx >= 0 && tz >= 0 && tx < W && tz < D) surfaceY[tz * W + tx] = top;
  }
  for (let tz = 0; tz < D; tz++) for (let tx = 0; tx < W; tx++) {
    if (heightAt(map, tx + 0.5, tz + 0.5) < map.waterLevel + 0.06 && Number.isNaN(surfaceY[tz * W + tx])) set(tx, tz, { kind: 'water' });
  }
  for (const B of map.buildings) {
    for (let x = B.a; x <= B.a + B.w; x++) { set(x, B.b, { kind: 'building', ref: B }); set(x, B.b + B.d, { kind: 'building', ref: B }); }
    for (let z = B.b; z <= B.b + B.d; z++) { set(B.a, z, { kind: 'building', ref: B }); set(B.a + B.w, z, { kind: 'building', ref: B }); }
  }
  for (const o of map.objects) {
    const cat = ctx.catalog[o.model];
    for (const [tx, tz] of objectTiles(o, cat, ctx.sizes[o.model])) set(tx, tz, { kind: 'object', ref: o });
  }
  for (const s of map.spawns) if (s.kind === 'npc') set(s.x, s.z, { kind: 'spawn', ref: s });
  const keep = new Set();
  for (const B of map.buildings) {
    const [tx, tz] = doorTile(B), [dx, dz] = OUT[B.door[0]];
    for (let i = 0; i <= 2; i++) { const x = tx + dx * i, z = tz + dz * i; if (x >= 0 && z >= 0 && x < W && z < D) { blocked[z * W + x] = 0; keep.add(z * W + x); } }
  }
  for (let i = 0; i < W * D; i++) { if (map.tiles[i] === 1) blocked[i] = 1; else if (map.tiles[i] === 2) blocked[i] = 0; }
  const isBlocked = (tx, tz) => tx < 0 || tz < 0 || tx >= W || tz >= D || blocked[tz * W + tx] === 1;
  return { blocked, owner, surfaceY, isBlocked, keep };
}
export function objectBaseY(map, o, cat, grid) {
  const tx = Math.floor(o.x), tz = Math.floor(o.z);
  const B = map.buildings.find((b) => insideB(b, tx, tz));
  if (B) return floorY(B);
  if (grid && !(cat && cat.surface)) { const sy = grid.surfaceY[tz * map.width + tx]; if (sy === sy) return sy; }
  const g = heightAt(map, o.x, o.z);
  return cat && cat.onWater ? Math.max(g, map.waterLevel) : g;
}
// Height a walker stands at.
export function walkY(map, grid, x, z) {
  const tx = Math.floor(x), tz = Math.floor(z);
  const B = buildingAt(map, tx, tz); if (B) return floorY(B);
  if (tx >= 0 && tz >= 0 && tx < map.width && tz < map.depth) { const sy = grid.surfaceY[tz * map.width + tx]; if (sy === sy) return sy; }
  return heightAt(map, x, z);
}

// ---------- path finding (8 directions, no corner cutting), breadth first
export function findPath(grid, start, goal, maxNodes = 40000) {
  const [sx, sz] = start, key = (x, z) => x * 65536 + z;
  if (goal(sx, sz)) return [];
  const prev = new Map([[key(sx, sz), -1]]), q = [[sx, sz]];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let qi = 0; qi < q.length && qi < maxNodes; qi++) {
    const [x, z] = q[qi];
    for (const [dx, dz] of dirs) {
      const nx = x + dx, nz = z + dz, k = key(nx, nz);
      if (prev.has(k) || grid.isBlocked(nx, nz)) continue;
      if (dx && dz && (grid.isBlocked(x + dx, z) || grid.isBlocked(x, z + dz))) continue;
      prev.set(k, key(x, z));
      if (goal(nx, nz)) { const out = []; let c = k; while (c !== key(sx, sz)) { out.unshift([Math.floor(c / 65536), c % 65536]); c = prev.get(c); } return out; }
      q.push([nx, nz]);
    }
  }
  return null;
}
export function reachable(map, grid, from) {
  const W = map.width, D = map.depth, seen = new Uint8Array(W * D);
  if (grid.isBlocked(from[0], from[1])) return seen;
  const q = [from]; seen[from[1] * W + from[0]] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const [x, z] = q[qi];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (grid.isBlocked(nx, nz) || seen[nz * W + nx]) continue;
      if (dx && dz && (grid.isBlocked(x + dx, z) || grid.isBlocked(x, z + dz))) continue;
      seen[nz * W + nx] = 1; q.push([nx, nz]);
    }
  }
  return seen;
}

// ---------- areas
export function areaAt(map, tx, tz) {
  let best = null, bestA = Infinity;
  for (const a of map.areas) {
    if (!a.points || a.points.length < 3 || !pointInPoly(tx + 0.5, tz + 0.5, a.points)) continue;
    const ar = Math.abs(a.points.reduce((s, p, i) => { const q = a.points[(i + 1) % a.points.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    if (ar < bestA) { bestA = ar; best = a; }
  }
  return best;
}

// ---------- path rule checks (Warren's rules: never block a doorway or a major path)
const label = (o, ctx) => (o.name || (ctx.catalog[o.model] && ctx.catalog[o.model].label) || o.model);
// Problems one object causes. Returns [{ text, tiles }].
// Doorway: the two tiles straight out from a door must be clear, and the four tiles beside them can't be
// mostly blocked (so you can reach the door from more than one angle).
// Road: an object against a wall must not leave a one-tile gap; an object out in the open must leave at
// least 3 free tiles on every side (then you can walk all round it, like a fountain).
export function checkObject(map, grid, o, ctx) {
  const cat = ctx.catalog[o.model], tiles = objectTiles(o, cat, ctx.sizes[o.model]);
  if (!tiles.length) return [];
  const W = map.width, D = map.depth, out = [], mine = new Set(tiles.map(([x, z]) => z * W + x));
  const has = (x, z) => mine.has(z * W + x);
  const walkAround = o.walkAround ?? (cat && cat.walkAround);
  const solid = (x, z) => x < 0 || z < 0 || x >= W || z >= D || grid.blocked[z * W + x] === 1;
  const solidOther = (x, z) => !has(x, z) && solid(x, z);
  const isWater = (x, z) => { const ow = grid.owner[z * W + x]; return ow && ow.kind === 'water'; };
  for (const B of map.buildings) {
    const apron = doorApron(B); // rows: [0..2] one tile out (side, centre, side), [3..5] two out
    const centre = [apron[1], apron[4]], sides = [apron[0], apron[2], apron[3], apron[5]];
    const inCentre = centre.filter(([x, z]) => has(x, z));
    if (inCentre.length) { out.push({ text: label(o, ctx) + ' blocks the doorway of ' + (B.name || 'a building') + '.', tiles: inCentre }); continue; }
    const mySides = sides.filter(([x, z]) => has(x, z));
    if (mySides.length) {
      const blockedSides = sides.filter(([x, z]) => has(x, z) || solid(x, z));
      const near = [apron[0], apron[2]].filter(([x, z]) => has(x, z) || solid(x, z)).length;
      if (blockedSides.length >= 3 || near === 2) out.push({ text: label(o, ctx) + ' crowds the doorway of ' + (B.name || 'a building') + ': you could only reach the door from one angle.', tiles: blockedSides });
    }
  }
  const onRoad = tiles.filter(([x, z]) => x >= 0 && z >= 0 && x < W && z < D && isRoad(map, x, z));
  if (onRoad.length && !walkAround) {
    const touches = tiles.some(([x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => solidOther(x + dx, z + dz) && !isWater(x + dx, z + dz)));
    // free run of walkable road tiles from this object outward, per direction
    let worst = 99, worstTiles = null;
    for (const [x, z] of tiles) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (has(x + dx, z + dz)) continue;
      let n = 0; const run = [];
      while (n < 3 && !solid(x + dx * (n + 1), z + dz * (n + 1))) { run.push([x + dx * (n + 1), z + dz * (n + 1)]); n++; }
      if (n === 0 || n >= 3) continue;
      const nx = x + dx * (n + 1), nz = z + dz * (n + 1);
      if (isWater(nx, nz) || nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
      if (!run.some(([rx, rz]) => isRoad(map, rx, rz))) continue;
      if (n < worst) { worst = n; worstTiles = [[x, z], ...run]; }
    }
    if (touches && worst === 1) out.push({ text: label(o, ctx) + ' leaves only a one-tile gap in the road.', tiles: worstTiles });
    else if (!touches && worst <= 2) out.push({ text: label(o, ctx) + ' sits out in the road and leaves only a ' + (worst === 1 ? 'one' : 'two') + '-tile gap. Move it against a wall.', tiles: worstTiles });
  }
  return out;
}
// Whole-map check: path problems for every object, plus anything the start tile can't reach.
export function checkMap(map, grid, ctx) {
  const out = [];
  for (const o of map.objects) for (const p of checkObject(map, grid, o, ctx)) out.push({ ...p, kind: 'object', ref: o });
  const W = map.width;
  if (grid.isBlocked(map.start[0], map.start[1])) { out.push({ text: 'The start tile is blocked.', tiles: [map.start], kind: 'start' }); return out; }
  const seen = reachable(map, grid, map.start);
  const can = (x, z) => x >= 0 && z >= 0 && x < map.width && z < map.depth && seen[z * W + x];
  const canNear = (x, z, r = 1) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (can(x + dx, z + dz)) return true; return false; };
  for (const B of map.buildings) { const [x, z] = doorTile(B); if (!can(x, z)) out.push({ text: 'You can\'t walk to the door of ' + (B.name || 'a building') + ' from the start.', tiles: [[x, z]], kind: 'building', ref: B }); }
  for (const s of map.spawns) if (!canNear(s.x, s.z, s.kind === 'npc' ? 2 : 1)) out.push({ text: (s.name || s.model) + ' can\'t be reached from the start.', tiles: [[s.x, s.z]], kind: 'spawn', ref: s });
  for (const o of map.objects) if (o.skill && !canNear(Math.floor(o.x), Math.floor(o.z))) out.push({ text: label(o, ctx) + ' (skill spot) can\'t be reached from the start.', tiles: [[Math.floor(o.x), Math.floor(o.z)]], kind: 'object', ref: o });
  return out;
}
