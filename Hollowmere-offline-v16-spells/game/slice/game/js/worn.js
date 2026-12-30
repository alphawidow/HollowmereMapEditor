// Shows what people wear: you, and the NPC players near you. The shapes are in slice/models/worn; this file decides who
// wears what and when to rebuild (only when something is put on or taken off), and draws the small figure in the Gear tab.
import * as THREE from 'three';
import { V } from './view.js';
import { Wardrobe, wornMaterial } from '../../models/worn/worn-gear.js';

let W = null;
export function setupWorn() {
  W = new Wardrobe(V.SM);
  V.onPerson = (a) => { // people keep their feet on their ankles, and capes swing; both cost next to nothing
    if (!/^(body_|npc_)/.test(a.model) || !W.ankles(a.sm)) return; let x = null, z = 0, v = 0;
    a.after = (dt) => { if (a.wornNext && W.ready(a.sm, a.wornNext)) { W.wear(a.sm, a.wornNext); a.wornNext = null; } const p = a.root.position; if (x !== null && dt > 0) v += (Math.min(6, Math.hypot(p.x - x, p.z - z) / dt) - v) * Math.min(1, dt * 6); x = p.x; z = p.z; W.tick(a.sm, dt, v); };
  };
  // have the shader ready, so the first helmet you put on doesn't stutter
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count, F = (k) => new THREE.BufferAttribute(new Float32Array(n * k), k), b = new THREE.Bone();
  for (const [k, s] of [['color', 3], ['gear', 2], ['skinIndex', 4], ['skinWeight', 4]]) g.setAttribute(k, F(s));
  const m = new THREE.SkinnedMesh(g, wornMaterial()); m.add(b); m.bind(new THREE.Skeleton([b])); m.castShadow = true; V.renderer.compileAsync(m, V.camera, V.scene).catch(() => {});
}
// eq: slot -> item id, or slot -> [item id, count] as in the save. Nothing happens unless something changed.
// soon: for people around you, one shape a frame, so nobody's arrival makes the game hitch.
export function wear(a, eq, soon) {
  if (!W || !a || a.far) return; let key = ''; for (const s in eq) { const it = eq[s]; if (it && s !== 'hand' && s !== 'ammo') key += (typeof it === 'string' ? it : it[0]) + ' '; }
  if (a.wornKey === key || (!key && !a.wornKey)) return; a.wornKey = key; const ids = key.split(' ').filter((id) => W.has(id)); if (soon) a.wornNext = ids; else W.wear(a.sm, ids);
}

// ---------- the figure in the Gear tab: one small picture, drawn again only when your gear changes or you turn it
let P = null; export const pose = { turn: 0.45 };
function stage() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.5, 20), sun = new THREE.DirectionalLight('#ffd9ae', 2.6), a = { sm: V.SM.get('body_man_shirt') };
  scene.add(new THREE.HemisphereLight('#f6e2cc', '#5a4a40', 1.7), sun, sun.target, a.sm.object); sun.position.set(-3, 4, 5); a.sm.object.traverse((o) => { if (o.name === 'hit') o.visible = false; }); a.sm.mixer.update(0.4); W.ankles(a.sm);
  return { scene, cam, a, rt: null };
}
export function drawFigure(canvas, eq) {
  if (!W || !canvas) return; if (!P) P = stage(); const w = canvas.width, h = canvas.height, r = V.renderer, a = P.a, now = JSON.stringify([eq, pose.turn, w, h]);
  if (P.img && P.shows === now) { canvas.getContext('2d').putImageData(P.img, 0, 0); return; } // the tab is redrawn often; the picture only when it differs
  wear(a, eq); const hand = eq.hand ? eq.hand[0] : null; if (a.hand !== hand) { a.hand = hand; V.SM.equip(a.sm, hand, hand ? undefined : 'socket_hand_r'); }
  a.sm.object.rotation.y = pose.turn; W.tick(a.sm, 0.3, 0); if (!P.rt || P.rt.width !== w || P.rt.height !== h) { P.rt && P.rt.dispose(); P.rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType }); }
  P.cam.aspect = w / h; const tall = eq.head ? 2.25 : 2.0, d = Math.max(tall, 1.08 * h / w) / 2 / Math.tan(12 * Math.PI / 180); P.cam.position.set(0, tall / 2 + 0.35, d); P.cam.lookAt(0, tall / 2 - 0.05, 0); P.cam.updateProjectionMatrix();
  const old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, col = new THREE.Color(), al = r.getClearAlpha(); r.getClearColor(col); r.shadowMap.autoUpdate = false; r.setClearColor(0, 0); r.setRenderTarget(P.rt); r.clear(); r.render(P.scene, P.cam);
  const px = new Uint16Array(w * h * 4); r.readRenderTargetPixels(P.rt, 0, 0, w, h, px); r.setRenderTarget(old); r.setClearColor(col, al); r.shadowMap.autoUpdate = sh;
  const g = canvas.getContext('2d'), im = g.createImageData(w, h), out = im.data, H = THREE.DataUtils.fromHalfFloat, tone = (x) => { x *= 0.95 / 0.6 * 0.72; x = Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); return 255 * Math.min(1, x) ** (1 / 2.2); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4, A = H(px[i + 3]); if (A <= 0) continue; const k = 1 / A; out[o] = tone(H(px[i]) * k); out[o + 1] = tone(H(px[i + 1]) * k); out[o + 2] = tone(H(px[i + 2]) * k); out[o + 3] = 255 * Math.min(1, A); }
  g.putImageData(im, 0, 0); P.img = im; P.shows = now;
}
