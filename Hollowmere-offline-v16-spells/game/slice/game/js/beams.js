// A soft shaft of light over what's worth picking up. The colour goes by the best single stack in the pile, at the price on
// your own server's Exchange; the rarest drops always get the red one. S.beamMin (Settings) is the lowest value that gets one.
// One small shape per colour and one material for all of them: no lights, nothing drawn twice. It hangs on the pile's own mesh,
// so it comes, hides and goes with it, and it's no target for clicks (view.js picks only what's in pickables).
import * as THREE from 'three';
import { H } from './hub.js';
import { DATA } from './data.js';
import { V } from './view.js';
import { rare } from './shrine.js';

//             value    colour     height  width  strength  motes
const TIERS = [[0, '#1fd6a6', 3.6, 0.8, 0.95, 6], [50000, '#8a3dff', 4.8, 0.95, 1.15, 8], [250000, '#ffae12', 6.2, 1.1, 1.2, 10], [1000000, '#ff2a14', 7.8, 1.3, 1.35, 13]];
const least = () => (H.S.beamMin === undefined ? 10000 : H.S.beamMin);

export function worthOf(items) { // [the best stack's value, is anything in it one of the rare ones]
  let best = 0, one = false;
  for (const [key, n] of items) { const id = key.replace(/^slip:/, ''); if (id === 'coins') { best = Math.max(best, n); continue; } if (!DATA.items[id]) continue; best = Math.max(best, n * H.eco.priceOf(id)); one = one || rare(id); }
  return [best, one];
}
export function tierOf(items) { // 0 to 3, or -1 for no beam
  const min = least(); if (!min) return -1; const [v, one] = worthOf(items); if (one) return 3; if (v < min) return -1;
  let t = 0; TIERS.forEach((x, i) => { if (v >= x[0]) t = i; }); return t;
}

let mat = null; const shapes = [], uTime = { value: 0 };
function material() {
  return mat = mat || new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime }, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    // kind 0: the shaft and a bright thread in its middle, turned to face you. 1: a mote rising in it. 2: the glow on the ground.
    vertexShader: `attribute vec3 tint; attribute vec4 how; uniform float uTime; varying vec2 vQ; varying vec3 vC; varying vec2 vK;
      #include <fog_pars_vertex>
      void main() {
        vec3 at = (modelMatrix * vec4(0., 0., 0., 1.)).xyz, side = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); vQ = uv; vC = tint; vK = vec2(how.x, how.w);
        vec3 p; if (how.x < .5) p = at + side * position.x + vec3(0., position.y, 0.);
        else if (how.x < 1.5) { float k = fract(uTime * how.z + how.y), a = how.y * 40. + uTime * .5; vK.y *= smoothstep(0., .15, k) * smoothstep(1., .5, k);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); p = at + vec3(cos(a), 0., sin(a)) * position.z + vec3(0., .25 + k * normal.x, 0.) + side * position.x + up * position.y; }
        else p = at + vec3(position.x, .05, position.z);
        vec4 mvPosition = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; varying vec2 vQ; varying vec3 vC; varying vec2 vK;
      #include <fog_pars_fragment>
      void main() {
        float a, core = 0.; vec2 q = vQ * 2. - 1.;
        if (vK.x < .5) { float e = 1. - abs(q.x), r = vQ.y; a = e * e * (3. - 2. * e) * .5; core = pow(e, 7.); a = (a + core * .45) * smoothstep(0., .1, r) * pow(1. - r, 1.15) * (.93 + .07 * sin(uTime * 1.3 + r * 5.)); }
        else { float d = 1. - min(1., length(q)); a = vK.x < 1.5 ? d * d * 1.6 : d * d * .55; core = vK.x < 1.5 ? d : 0.; }
        a = min(1., a * vK.y); vec3 c = mix(vC, vec3(1., .95, .82), core * .32);
        #ifdef USE_FOG
          a *= 1. - .75 * smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * .8);
      }`,
  });
}
function shape(t) {
  if (shapes[t]) return shapes[t];
  const [, color, h, w, k, motes] = TIERS[t], c = new THREE.Color(color), pos = [], uv = [], nor = [], tint = [], how = [], idx = [];
  const quad = (pts, n, hw) => { const i = pos.length / 3; pts.forEach((p, j) => { pos.push(...p); uv.push(j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0); nor.push(...n); tint.push(c.r, c.g, c.b); how.push(...hw); }); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const g = w * 0.95; quad([[-g, 0, g], [g, 0, g], [g, 0, -g], [-g, 0, -g]], [0, 1, 0], [2, 0, 0, k]);
  quad([[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]], [0, 1, 0], [0, 0, 0, k]);
  for (let i = 0; i < motes; i++) { const s = 0.05 + 0.03 * ((i * 7) % 5) / 5, r = w * (0.12 + 0.3 * ((i * 3) % 7) / 7); quad([[-s, -s, r], [s, -s, r], [s, s, r], [-s, s, r]], [h * 0.75, 0, 0], [1, (i * 0.618) % 1, 0.07 + 0.03 * ((i * 5) % 3), k]); }
  const geo = new THREE.BufferGeometry(); for (const [n, a, z] of [['position', pos, 3], ['uv', uv, 2], ['normal', nor, 3], ['tint', tint, 3], ['how', how, 4]]) geo.setAttribute(n, new THREE.Float32BufferAttribute(a, z));
  geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h / 2, 0), h / 2 + 1); return shapes[t] = geo;
}

// Call whenever what's in a pile changes, or the setting does. L: { items, mesh } as in game.js.
export function light(L) {
  const t = tierOf(L.items), was = L.beam; if (was && was.userData.tier === t) return; if (was) { L.mesh.remove(was); L.beam = null; } if (t < 0) return;
  const m = new THREE.Mesh(shape(t), material()); m.renderOrder = 6; m.raycast = () => {}; m.userData.tier = t; L.mesh.add(m); L.beam = m;
}
export function relight(piles) { for (const L of piles) light(L); }
export function time(s) { uTime.value = s % 3600; }
// Get the graphics card ready before the first drop, so that one doesn't make the picture stop.
export function warm() { const m = new THREE.Mesh(shape(0), material()); V.scene.add(m); try { V.renderer.compile(m, V.camera, V.scene); } catch (e) { /* it's made when first seen instead */ } V.scene.remove(m); }
