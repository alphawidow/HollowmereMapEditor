// Small model files travel together: a page may hold only so many files, and one download beats a hundred tiny ones.
// tools/build-packs.mjs joins them into packs/<name>.bin and writes packs/index.json: file -> [pack, start, length].
// This sits under three.js's own file loader, so nothing else has to know. Without packs/ (while developing) files load one by one.
import * as THREE from 'three';

const root = new URL('../../', document.baseURI).href, open = new Map(); let index = null;
const pack = (name) => { let p = open.get(name); if (!p) { p = fetch(root + 'packs/' + name + '.bin').then((r) => { if (!r.ok) throw new Error('pack ' + name + ' ' + r.status); return r.arrayBuffer(); }); p.catch(() => open.delete(name)); open.set(name, p); } return p; };
export async function openPacks() {
  try { const r = await fetch(root + 'packs/index.json'); if (r.ok) index = await r.json(); } catch (e) { /* no packs: single files */ }
  if (!index) return; const plain = THREE.FileLoader.prototype.load;
  THREE.FileLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    const full = new URL(this.manager.resolveURL((this.path || '') + url), document.baseURI).href, at = full.startsWith(root) && index[full.slice(root.length)];
    if (!at) return plain.call(this, url, onLoad, onProgress, onError);
    this.manager.itemStart(url);
    pack(at[0]).then((b) => { onLoad(b.slice(at[1], at[1] + at[2])); }).catch((e) => { if (onError) onError(e); else console.error(e); this.manager.itemError(url); }).finally(() => this.manager.itemEnd(url));
  };
}
