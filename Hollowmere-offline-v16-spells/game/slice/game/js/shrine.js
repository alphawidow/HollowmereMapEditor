// The Giving Flame, the shrine beside Mere Tower: burn armour, weapons, jewellery and tools for Magic XP. What an item is worth here is the
// rule in items.json economy.shrine, worked out by exchange/sim.js (the NPC players use the same one). It reads the server and
// never changes it: what you burn leaves no trace on the Exchange.
import { H } from './hub.js';
import { G, DATA, lvOf } from './data.js';
import * as V from './view.js';
import { P, W, addXp, aName, faceTile, idle, invCount, removeItem } from './game.js';
import { atStation, stationTiles, stationName } from './craft.js';
import { win, ico, U, openMenu, askX, emph } from './ui.js';

const ASK_AT = 100000; // asks first when what you're about to burn is worth this much
const EACH = 4.8, HOUR = 7200, PER_HOUR = 500000; // game ticks (half seconds): 2.4 seconds an item, and at most 500,000 XP an hour
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = (n) => Math.round(n).toLocaleString('en-US'), xpText = (x) => (x < 10 ? Math.round(x * 10) / 10 : Math.round(x)).toLocaleString('en-US');
const say = (t, k = 'game', c = '') => H.ui.say(t, k, c);
const base = (key) => key.replace(/^slip:/, ''), isSlip = (key) => key.startsWith('slip:');
const low = (id) => DATA.items[id].n.toLowerCase();
const lots = (id, n) => (n === 1 ? aName(id) : n0(n) + ' ' + low(id) + (/s$/.test(low(id)) ? '' : 's'));

// ---------- what burns, and what it gives
let drops = null;
export function rare(id) { // one of a kind: boss and monster uniques, the chase items, hats and crowns from the well
  drops = drops || new Set(G.raw.monsters.flatMap((m) => ((m.drops && m.drops.uniques) || []).map((u) => u.item)));
  const s = window.SIM, it = s && s.IX && s.IT[s.IX[id]]; return drops.has(id) || G.item[id].type === 'cosmetic' || !!(it && (it.u || it.chase));
}
const TAKES = new Set(['armour', 'weapon', 'jewellery', 'tool']);
export function burnable(id) { const it = G.item[id]; return !!it && (TAKES.has(it.type) || (it.type === 'cosmetic' && !/_dye$/.test(id))); }
// The coins an item counts for: its 24-hour average price, never under its starting price, the same as for the NPC players.
export function counts(id) { return priced(id)[0]; }
function priced(id) { // [coins, where that comes from]
  const s = window.SIM, st = H.eco && H.eco.ready && s.state(), m = st && s.IX[id] !== undefined && st.items[s.IX[id]];
  if (!m) return [DATA.items[id].p, 'its starting price']; const v = s.shrineRef(m);
  return [v, v > m.P0 ? 'its price over the last 24 hours' : 'its starting price'];
}
export const xpOf = (v) => (v <= 1e6 ? v / 20 : 50000 * Math.sqrt(v / 1e6));
export function xpFor(id) { const x = xpOf(counts(id)); return x < 10 ? Math.round(x * 10) / 10 : Math.round(x); }
const worth = (id) => Math.max(counts(id), H.eco && H.eco.ready ? H.eco.priceOf(id) : 0);
// the gear in your pack, one entry a kind, and one for each kind on a banker's slip. What you're wearing is never in it.
export function kinds() {
  const out = new Map(); for (const x of H.S.inv) if (x && burnable(base(x[0]))) out.set(x[0], (out.get(x[0]) || 0) + x[1]);
  return [...out].map(([key, n]) => ({ key, id: base(key), n, xp: xpFor(base(key)) }));
}

// ---------- the window
let cur = null; // { o, pick }: the shrine you're at and the item you picked
let act = null; // the burning under way: { key, left, o }
const burning = () => !!act && P.act === act;
export function open(o, tile, useId) {
  let pick = null;
  if (useId) { if (!DATA.items[base(useId)] || !burnable(base(useId))) return say('The shrine only takes armour, weapons, jewellery and tools.', 'game'); pick = useId; }
  cur = { o, pick: pick || (burning() ? act.key : cur && cur.pick) }; show();
}
function show() { win('shrine', esc(stationName(cur.o)), '<div class="shr">' + top() + '<div class="shgrid" data-sh-grid>' + grid() + '</div><div class="shbar" data-sh-bar>' + bar() + '</div></div>', { cls: 'big make', label: stationName(cur.o) }); }
const top = () => '<div class="mktop"><b class="mkone">What would you like to burn?</b><span class="mklv">Magic <b data-sh-lv>' + lvOf(H.S.xp.magic) + '</b></span></div>';
function grid() {
  const list = kinds(); if (cur.pick && !list.some((k) => k.key === cur.pick)) cur.pick = null; if (!cur.pick && list.length === 1) cur.pick = list[0].key;
  if (!list.length) return '<p class="hint big">You have no armour, weapons, jewellery or tools in your pack. Bring some, or a banker\'s slip of them, and the flame turns them into Magic XP.</p>';
  return list.map((k) => '<button class="mk sh' + (isSlip(k.key) ? ' slip' : '') + '" data-sh-pick="' + k.key + '" aria-pressed="' + (k.key === cur.pick) + '" aria-label="' + esc((isSlip(k.key) ? 'Slip: ' : '') + DATA.items[k.id].n + ', ' + k.n + ', ' + xpText(k.xp) + ' XP each') + '">' + ico(k.id) + (k.n > 1 || isSlip(k.key) ? '<i class="n">' + n0(k.n) + '</i>' : '') + (isSlip(k.key) ? '<i class="x">slip</i>' : '') + '<b>' + esc(DATA.items[k.id].n) + '</b><em>' + xpText(k.xp) + ' XP</em></button>').join('');
}
function bar() {
  if (burning()) { const id = base(act.key); return '<span class="shsay"><b>Burning ' + esc(low(id)) + '</b><span data-sh-rest>' + rest() + '</span></span><button class="btn shstop" data-sh-stop>Stop</button>'; }
  const k = cur.pick && kinds().find((q) => q.key === cur.pick);
  if (!k) return '<span class="shsay"><span>Pick something above. Gear you\'re wearing isn\'t shown.</span></span>';
  const one = rare(k.id), all = !one && k.n > 1;
  return '<span class="shsay"><b>' + esc(DATA.items[k.id].n) + ': ' + xpText(k.xp) + ' XP each</b><span>' + (all ? xpText(k.xp * k.n) + ' XP for all ' + n0(k.n) + '. ' : '') + 'Worth about ' + n0(worth(k.id)) + (all ? ' coins each.' : ' coins.') + '</span></span><button class="btn" data-sh-burn="1">Burn one</button>' + (all ? '<button class="btn" data-sh-burn="All">Burn all</button>' : '');
}
const secs = (t) => { const s = Math.ceil(t / 2); return s >= 90 ? Math.round(s / 60) + ' minutes' : s + ' seconds'; };
function waitLeft() { const S = H.S, w = (S.burnTick || 0) - (S.ticks || 0); if (w > 40000) S.burnTick = 0; return w > 40000 ? 0 : Math.max(0, w); } // ticks until the fire takes the next one
function rest() { const w = waitLeft(); return n0(act.left) + ' to go.' + (w > 7 ? ' The fire settles for ' + secs(w) + '.' : ''); }
const swap = (sel, html) => { const e = document.querySelector('#windows ' + sel); if (e && e._h !== html) { e._h = html; e.innerHTML = html; } };
export function refresh() { if (U.openWin !== 'shrine' || !cur) return; swap('[data-sh-grid]', grid()); swap('[data-sh-lv]', String(lvOf(H.S.xp.magic))); swap('[data-sh-bar]', bar()); }

// ---------- burning
// Asks before anything rare, or worth a lot in all: it can't be undone.
export function ask(key, q, o = cur.o) {
  const id = base(key), have = invCount(key), one = rare(id), n = Math.min(have, one ? 1 : q === 'All' ? have : Math.max(1, Math.floor(q))); if (!n) return;
  const coins = worth(id) * n; if (!one && coins < ASK_AT) return start(key, n, o);
  const what = esc(n === 1 ? 'the ' + low(id) : 'all ' + lots(id, n)).replace(/^all /, n === have ? 'all ' : '');
  cur = { o, pick: key, sure: [key, n] };
  win('confirm', 'Burn ' + what + '?', '<p>' + (n === 1 ? 'It is' : 'They are') + ' worth about <b>' + n0(coins) + ' coins</b>' + (one ? ', and ' + (n === 1 ? 'it is' : 'they are') + ' hard to find again' : '') + '. You get <b>' + xpText(xpFor(id) * n) + ' Magic XP</b>, and this can\'t be undone.</p><div class="choices"><button class="choice danger" data-sh-sure="1"><b>Burn ' + (n === 1 ? 'it' : 'them') + '</b><span>' + (n === 1 ? 'It is' : 'They are') + ' gone for good.</span></button><button class="choice" data-sh-sure="0"><b>Keep ' + (n === 1 ? 'it' : 'them') + '</b><span>Nothing changes.</span></button></div>');
}
function start(key, n, o) {
  if (W.dead) return; if (!atStation(o)(P.e.tx, P.e.tz)) return say('You need to stand by the shrine.', 'game', 'bad');
  P.path = []; P.target = null;
  const a = act = { type: 'use', o, key, left: n, wind: 3, pathed: true, reach: atStation(o), then: () => { P.act = a; step(a); } }; P.act = a;
  if (U.openWin !== 'shrine') show(); else refresh();
}
export function stop(why) { if (burning()) { P.act = null; idle(); if (why) say(why, 'game', 'bad'); } act = null; refresh(); }
function step(a) { // every game tick while you burn
  const S = H.S, id = base(a.key), t = stationTiles(a.o)[0]; faceTile(P.e, t[0], t[1]);
  if (W.near.some((m) => m.target === P && !m.dead && Math.max(Math.abs(m.e.tx - P.e.tx), Math.abs(m.e.tz - P.e.tz)) <= 1)) return stop('Something is attacking you, so you stop.');
  if (!invCount(a.key)) return stop();
  if (!a.begun) { a.begun = true; say('You hold the ' + low(id) + ' over the flame.', 'skill'); }
  P.actor.play('Fish', false, 0.8);
  if (a.wind > 0) a.wind--; const w = waitLeft(); if (w > 0.5 || a.wind > 0) { if (S.ticks % 2 === 0) swap('[data-sh-rest]', rest()); return; }
  const xp = xpFor(id); if (removeItem(a.key, 1) !== 1) return stop();
  a.left--; say('The flame takes the ' + low(id) + '. You get ' + xpText(xp) + ' Magic XP.', 'skill'); addXp('magic', xp);
  S.burnTick = Math.max(S.ticks - 0.5, Math.min(S.burnTick || 0, S.ticks + 0.5)) + EACH; // half a tick may carry over, so a long run keeps its pace
  leap(xp);
  const settle = S.burnTick - S.ticks; if (settle > 60) say('It roars up. The shrine needs about ' + secs(settle) + ' to settle before it takes anything else.', 'skill');
  H.ui.renderPage(); if (a.left <= 0 || !invCount(a.key)) { if (a.left <= 0 && !invCount(a.key)) say('That was the last of them.', 'game'); return stop(); }
  refresh();
}

// ---------- clicks and menus inside the window
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-sh-pick],[data-sh-burn],[data-sh-stop],[data-sh-sure]'); if (!t || !cur) return; const d = t.dataset; tip(null);
  if (d.shPick) { cur.pick = d.shPick; return refresh(); }
  if (d.shStop !== undefined) return stop();
  if (d.shBurn && cur.pick) return ask(cur.pick, d.shBurn === 'All' ? 'All' : 1);
  if (d.shSure !== undefined) { const s = cur.sure; cur.sure = null; if (d.shSure === '1' && s) { U.openWin && H.ui.closeWin(true); start(s[0], Math.min(s[1], invCount(s[0])), cur.o); } else show(); }
});
document.addEventListener('contextmenu', (e) => {
  const t = e.target.closest('[data-sh-pick]'); if (!t || !cur) return; e.preventDefault(); e.stopPropagation(); tip(null);
  const key = t.dataset.shPick, id = base(key), n = invCount(key), v = 'Burn', go = (q) => () => { cur.pick = key; ask(key, q); }, list = [[emph(v, '1'), go(1)]];
  if (!rare(id) && n > 1) list.push([emph(v, '5'), go(5)], [emph(v, '10'), go(10)], [emph(v, 'X'), () => askX(e, v, (q) => go(q)())], [emph(v, 'All'), go('All')]);
  list.push(['Examine', () => say(DATA.items[id].note || 'It would burn.', 'game')]); openMenu(e, esc(DATA.items[id].n), list);
}, true);
let tipOn = null;
function tip(el) {
  const t = document.getElementById('tip'); if (!el) { if (tipOn) t.classList.remove('on'); tipOn = null; return; } if (el === tipOn) return; tipOn = el;
  const key = el.dataset.shPick, id = base(key), [c, from] = priced(id), x = xpFor(id), s = Math.max(EACH, (x / PER_HOUR) * HOUR) / 2;
  t.innerHTML = '<b>' + esc((isSlip(key) ? 'Banker\'s slip: ' : '') + DATA.items[id].n) + '</b><span class="big">' + xpText(x) + ' Magic XP each</span><span>Counts for ' + n0(c) + ' coins: ' + from + '</span><span>' + (s < 60 ? Math.round(s * 10) / 10 + ' seconds' : Math.round(s / 60) + ' minutes') + ' each</span>' + (rare(id) ? '<span class="verb">Rare: it burns one at a time, and only if you say so</span>' : '');
  t.classList.add('on'); const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight; let px = r.left - w - 8; if (px < 6) px = r.right + 8;
  t.style.transform = 'translate(' + Math.round(px) + 'px,' + Math.round(Math.min(innerHeight - h - 6, Math.max(6, r.top))) + 'px)';
}
document.addEventListener('pointerover', (e) => tip(e.target.closest('[data-sh-pick]')));

// ---------- the flame: one small see-through picture that turns to face you, drawn in the shader. It costs one draw call.
const T = V.THREE, flames = new Map(); let heat = 0, last = 0, mat = null;
const leap = (xp) => { heat = Math.min(1.6, Math.max(heat, 0.55 + Math.log10(1 + xp) / 5)); };
function material() {
  return mat || (mat = new T.ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 0 }, uFog: V.V.world.uFog }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute float glow; uniform float k; uniform vec2 uFog; varying vec2 u; varying float g, f; void main(){ u = uv; g = glow; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); f = 1.0 - smoothstep(uFog.x, uFog.y, -c.z); vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec2 q = uv - vec2(0.5, 0.0); if (glow > 0.5) c.xy += (uv - 0.5) * (2.6 + k * 1.8) + vec2(0.0, 0.35); else { c.xyz += up * q.y * (1.05 + k * 0.95); c.x += q.x * (0.95 + k * 0.35); } c.z += glow > 0.5 ? 0.0 : 0.05; gl_Position = projectionMatrix * c; }',
    // three tongues in three flat colours, orange at rest and violet when it takes something
    fragmentShader: 'uniform float t, k; varying vec2 u; varying float g, f; float tongue(vec2 p, float x0, float w, float h, float s){ float y = p.y / h; float x = p.x - x0 * (1.0 - 0.5 * y) + sin(y * 5.0 - t * 5.5 + s) * 0.13 * y + sin(y * 11.0 - t * 8.7 + s * 2.0) * 0.05 * y; float e = w * pow(max(0.0, 1.0 - y), 0.75) * (0.45 + 0.55 * smoothstep(0.0, 0.3, y)); return y > 1.0 ? -1.0 : e - abs(x); }'
      + ' float body(vec2 p, float z){ float a = tongue(p, 0.0, 0.42 * z, (0.93 + 0.05 * sin(t * 7.3)) * (0.35 + 0.65 * z), 0.0); a = max(a, tongue(p, -0.34, 0.26 * z, (0.55 + 0.08 * sin(t * 5.1 + 2.0)) * (0.35 + 0.65 * z), 2.1)); return max(a, tongue(p, 0.35, 0.24 * z, (0.62 + 0.09 * sin(t * 6.2 + 4.0)) * (0.35 + 0.65 * z), 4.4)); }'
      + ' void main(){ float m = clamp(k * 1.3, 0.0, 1.0); if (g > 0.5) { float a = smoothstep(1.0, 0.0, length(u - 0.5) * 2.0); gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.2), vec3(0.62, 0.45, 1.0), m) * a * a * (0.42 + 0.4 * k) * f, 0.0); return; }'
      + ' vec2 p = vec2((u.x - 0.5) * 2.0, u.y); float a = body(p, 1.0); if (a < 0.0) discard; vec3 c = mix(vec3(0.95, 0.42, 0.13), vec3(0.50, 0.30, 0.95), m); if (body(p, 0.68) > 0.0) c = mix(vec3(1.0, 0.70, 0.25), vec3(0.74, 0.60, 1.0), m); if (body(p, 0.36) > 0.0) c = mix(vec3(1.0, 0.93, 0.68), vec3(0.97, 0.94, 1.0), m); float s = smoothstep(0.0, 0.05, a) * 0.94 * f; gl_FragColor = vec4(c * s, s); }',
  }));
}
export function light(o) { // called when the shrine's piece of land arrives
  if (flames.has(o)) return; const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(24), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setAttribute('glow', new T.BufferAttribute(new Float32Array([1, 1, 1, 1, 0, 0, 0, 0]), 1)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.6, 0), 2.4); const m = new T.Mesh(g, material()), k = typeof o.scale === 'number' ? o.scale : 1; m.position.set(o.x, V.yAt(o.x, o.z) + 1.36 * k, o.z); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 3;
  m.onBeforeRender = () => { const now = performance.now() / 1000, dt = Math.min(0.1, now - last); last = now; heat = Math.max(0, heat - dt * 0.75 * Math.max(0.35, heat)); mat.uniforms.t.value = now % 1000; mat.uniforms.k.value = heat; };
  V.V.scene.add(m); flames.set(o, m);
}
export function douse(o) { const m = flames.get(o); if (!m) return; V.V.scene.remove(m); m.geometry.dispose(); flames.delete(o); }
