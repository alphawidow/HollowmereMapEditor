// Waystones: touch one once and you can travel to it from any other. One wait is shared by all of them, in real time, so it
// also runs down while the game is closed. Travel works at any time, in a fight too: whatever was chasing you gives up.
import { H, cheb } from './hub.js';
import * as V from './view.js';
import { G, DATA } from './data.js';
import { P, W, travelTo, setAction, addXp, addItem, removeItem, invCount } from './game.js';

export const WAIT = 15 * 60; // seconds between trips
const S = () => H.S, esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const list = () => H.map.index.waystones || [];
export const known = (id) => (S().ways || []).includes(id);
const short = (w) => w.name.replace(/ waystone$/i, '');
export function left() { // seconds until you can travel again
  const ms = (S().wayAt || 0) - Date.now(); if (ms > WAIT * 1000) S().wayAt = Date.now() + WAIT * 1000; // the computer's clock was set back
  return Math.max(0, Math.ceil(Math.min(ms, WAIT * 1000) / 1000));
}
const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const waitText = () => { const s = left(); return s ? 'You can travel again in ' + clock(s) + '.' : 'Pick a place to travel to.'; };

let here = null, timer = 0, fresh = false;
export function touch(o) { // you're standing at the stone
  const w = list().find((x) => x.id === o.id); if (!w) return;
  here = w; fresh = !known(w.id);
  if (fresh) { S().ways = [...(S().ways || []), w.id]; H.ui.say('The stone hums under your hand. You can now travel to ' + short(w) + ' from any waystone.', 'game', 'lv'); }
  show();
}
function show() {
  const wait = left() > 0, ix = H.map.index;
  const row = (w) => {
    const on = known(w.id), at = here && w.id === here.id, id = V.V.world.regionAt(w.x, w.z), r = ix.regions.find((q) => q.id === id) || {};
    const sub = at ? 'You are here' : on ? r.name + ', levels ' + r.min + ' to ' + r.max : 'Not visited yet';
    return '<button class="wayrow' + (at ? ' here' : on ? '' : ' locked') + '" data-way="' + esc(w.id) + '"' + (on && !at && !wait ? '' : ' disabled') + '>' + H.ui.ico('travel_glyph') + '<span><b>' + esc(short(w)) + '</b><small>' + esc(sub) + '</small></span></button>';
  };
  const lost = list().filter((w) => !known(w.id)).length;
  H.ui.win('waystones', here ? esc(short(here)) + ' waystone' : 'Waystones', (fresh ? '<p class="waynew">You unlocked this waystone.</p>' : '') + '<p class="waywait" id="waywait">' + waitText() + '</p><div class="waygrid">' + list().map(row).join('') + '</div><p class="hint">' + (lost ? 'Walk to a waystone and touch it to unlock it.' : 'You have unlocked every waystone.') + ' One trip every ' + Math.round(WAIT / 60) + ' minutes.</p>', { label: 'Waystones' });
  clearInterval(timer); let was = wait; timer = setInterval(() => { const e = document.getElementById('waywait'); if (!e) return clearInterval(timer); const now = left() > 0; if (now !== was) { was = now; return show(); } e.textContent = waitText(); }, 500);
}
export async function go(id) {
  const w = list().find((x) => x.id === id); if (!w || !known(id) || left() || W.dead || !here || cheb(P.e.tx, P.e.tz, here.x, here.z) > 3) return H.ui.closeWin();
  const to = beside(w); if (!to) return H.ui.say('Something is in the way at ' + short(w) + '.', 'game', 'bad');
  H.ui.closeWin(); S().wayAt = Date.now() + WAIT * 1000; here = null; fresh = false;
  await travelTo(to, 'Travelling to ' + short(w) + '…'); H.ui.say('You step out beside the waystone in ' + short(w) + '.', 'game', 'sys');
}
function beside(w) { // the nearest open tile, in front of the stone if it can be
  const g = V.V.world, ok = (x, z) => x >= 0 && z >= 0 && x < g.W && z < g.D && g.reach[z * g.W + x]; let best = null;
  for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) { const x = w.x + i, z = w.z + k; if (!i && !k || !ok(x, z)) continue; const d = Math.hypot(i, k) + (k > 0 ? 0 : 0.3); if (!best || d < best[2]) best = [x, z, d]; }
  return best && [best[0], best[1]];
}
// ---------- teleport spells: no wait, and no need to have been there, only the level and the glyphs. A cast takes two seconds; moving or doing
// anything else stops it. They work in a fight and in a dungeon, like the stones. The glyphs go the moment you leave, so a cast that doesn't happen costs nothing.
const CAST = 4; // ticks
const place = (sp) => sp.name.replace('Teleport: ', '');
export const costText = (sp) => sp.cost.map(([id, q]) => q + ' ' + DATA.items[id].n.toLowerCase() + (q > 1 ? 's' : '')).join(' and ');
function canCast(sp) {
  if (S().xp.magic < DATA.xp[sp.lv - 1]) { H.ui.say('You need Magic level ' + sp.lv + ' to teleport to ' + place(sp) + '.', 'game', 'bad'); return false; }
  if (!sp.cost.every(([id, q]) => invCount(id) >= q)) { H.ui.say('You need ' + costText(sp) + ' in your pack to teleport to ' + place(sp) + '.', 'game', 'bad'); return false; }
  return true;
}
export function cast(name) {
  const sp = G.spell[name], w = list().find((x) => short(x) === place(sp)); if (!w || W.dead || P.act && P.act.type === 'cast' && P.act.name === name || !canCast(sp)) return;
  setAction({ type: 'cast', name, left: CAST, step(a) {
    if (!a.started) { a.started = true; H.ui.say('You start to cast ' + sp.name + '.', 'game'); }
    if (--a.left > 0) return; P.act = null; if (canCast(sp)) leave(sp, w);
  } });
}
async function leave(sp, w) {
  for (const [id, q] of sp.cost) removeItem(id, q);
  try { await travelTo(() => beside(w), 'Teleporting to ' + place(sp) + '…'); } catch (e) { console.error('teleport', e); for (const [id, q] of sp.cost) addItem(id, q); H.ui.renderPage(); return H.ui.say('The spell fails, and you keep your glyphs.', 'game', 'bad'); }
  addXp('magic', sp.xp || 0); H.ui.renderPage(); H.ui.say('You appear in ' + place(sp) + '.', 'game', 'sys');
}
document.addEventListener('click', (e) => { const t = e.target.closest('[data-way]'); if (t && !t.disabled) go(t.dataset.way); });
