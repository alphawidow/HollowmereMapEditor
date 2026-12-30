// Spell effects: a bolt flies from you to the monster and bursts; frozen monsters stand in ice; leeched life flies back to you.
// Looks only: the fight itself is worked out in game.js.
import * as THREE from 'three';
import { V } from './view.js';

const COLOUR = { spark: '#ffd23c', frost: '#6fd6ff', ember: '#ff6a1a' }, LEECH = '#ff2a55', ICE = '#bfeeff';
const FLIGHT = 0.3;
const live = [], frozen = new Map();
let dot = null;
function glow(colour, size) {
  if (!dot) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); dot = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: colour, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); s.raycast = () => {}; return s;
}
const chest = (ent, k = 0.6) => { const p = ent.actor.root.position; return new THREE.Vector3(p.x, p.y + (ent.actor.height || 1.7) * k, p.z); };
// one moving or fading light: `step(obj, t)` gets t from 0 to 1
function add(obj, secs, step, done, delay = 0) { obj.visible = false; V.scene.add(obj); live.push({ obj, secs, step, done, at: performance.now() / 1000 + delay }); }
function burst(at, colour, n = 12, spread = 1) {
  for (let i = 0; i < n; i++) {
    const s = glow(colour, 0.35), v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(spread * (0.5 + Math.random() * 0.6));
    add(s, 0.45, (o, t) => { o.position.copy(at).addScaledVector(v, 1 - (1 - t) * (1 - t)); o.material.opacity = 1 - t; o.scale.setScalar(0.35 * (1 - t * 0.6)); });
  }
  add(glow(colour, 1), 0.25, (o, t) => { o.position.copy(at); o.scale.setScalar(0.8 + t * 1.6); o.material.opacity = 1 - t; });
}

// `landed` runs when the bolt arrives (at once if nobody can see it)
export function cast(caster, mon, spell, hit, landed) {
  if (document.hidden || !V.scene || caster.actor.far || mon.actor.far) return landed();
  const colour = spell.leech ? LEECH : COLOUR[spell.element] || '#b79cff', from = chest(caster, 0.7), to = chest(mon);
  if (!hit) to.y += 0.9; // a miss sails over its head
  const big = spell.lv >= 60 ? 1 : 0.7;
  for (let k = 0; k < 6; k++) { // the bolt and its tail
    add(glow(k ? colour : '#ffffff', (0.75 - k * 0.09) * big), FLIGHT, (o, t) => { o.position.lerpVectors(from, to, t); o.position.y += Math.sin(t * Math.PI) * 0.25; o.material.opacity = 1 - k * 0.13; }, null, k * 0.025);
  }
  add(glow(colour, 1.1 * big), FLIGHT, (o, t) => { o.position.lerpVectors(from, to, t); o.position.y += Math.sin(t * Math.PI) * 0.25; }, () => { if (hit) burst(to, colour, spell.lv >= 60 ? 16 : 9); landed(); });
}

// life flying from the monster back into you
export function leech(mon, caster) {
  if (document.hidden || !V.scene || caster.actor.far || mon.actor.far) return;
  const from = chest(mon);
  for (let k = 0; k < 9; k++) {
    const side = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5);
    add(glow(LEECH, 0.32), 0.55, (o, t) => { o.position.lerpVectors(from, chest(caster), t * t); o.position.addScaledVector(side, Math.sin(t * Math.PI)); }, k ? null : () => burst(chest(caster), '#7dff8a', 8, 0.7), FLIGHT + k * 0.035);
  }
}

// ice around a monster for as long as `still()` says it's frozen
export function freeze(mon, still) {
  if (!V.scene || frozen.has(mon)) return;
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: ICE, transparent: true, opacity: 0.38, depthWrite: false });
  const h = mon.actor.height || 1.7, r = Math.max(0.5, Math.min(1.1, h * 0.38));
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), mat); shell.scale.set(r, h * 0.6, r); shell.position.y = h * 0.5; g.add(shell);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shell.geometry), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 })); edges.scale.copy(shell.scale); edges.position.copy(shell.position); g.add(edges);
  for (let i = 0; i < 7; i++) { // spikes round its feet
    const a = i / 7 * Math.PI * 2, s = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.45 + (i % 3) * 0.2, 5), mat);
    s.position.set(Math.cos(a) * r, 0.22, Math.sin(a) * r); s.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); g.add(s);
  }
  g.traverse((o) => { o.raycast = () => {}; }); g.visible = false; V.scene.add(g);
  frozen.set(mon, { g, still, at: performance.now() / 1000 + FLIGHT });
}

export function frame() {
  const now = performance.now() / 1000;
  for (let i = live.length - 1; i >= 0; i--) {
    const e = live[i], t = (now - e.at) / e.secs; if (t < 0) continue;
    if (t >= 1) { V.scene.remove(e.obj); e.obj.material.dispose(); live.splice(i, 1); if (e.done) e.done(); continue; }
    e.obj.visible = true; e.step(e.obj, t);
  }
  for (const [m, f] of frozen) {
    if (!f.still()) {
      if (!m.actor.far) { m.actor.mixer.timeScale = 1; if (!m.dead) burst(chest(m), ICE, 14); }
      V.scene.remove(f.g); f.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); frozen.delete(m); continue;
    }
    const shown = !m.actor.far && now >= f.at; f.g.visible = shown && m.actor.root.visible;
    if (shown) { f.g.position.copy(m.actor.root.position); m.actor.mixer.timeScale = 0; }
  }
}
