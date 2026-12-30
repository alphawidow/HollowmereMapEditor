// The wiki window inside the game. It shows the same wiki as wiki/index.html, with live prices from the player's own
// server. It only reads the economy simulation: nothing here steps it, trades or draws random numbers.
// One entry function: mountWiki(), called once at start-up. It adds its own stylesheet, minimap button and H.wiki.
// The wiki's files (its script, data and pictures, about 1.6 MB) load the first time the window is opened.
import { H } from '../slice/game/js/hub.js';
import { lv } from '../slice/game/js/state.js';

const at = (f) => new URL(f, import.meta.url).href;
const page = (kind, id) => kind + '-' + String(id).replace(/_/g, '-');
let last = 'home', wiki = null, loading = null;

const CSS = `.win.wiki { width: auto; }
.win.wiki .wbody { width: 716px; height: clamp(330px, calc(100vh - 172px), 500px); padding: 0; overflow: hidden; }
.win.wiki .hmwhost { height: 100%; }
.win.wiki .hmwload { display: grid; place-items: center; height: 100%; margin: 0; font-size: 17px; }
#ui #miniframe #wikibtn { left: auto; top: auto; right: 12px; bottom: 12px; }
#wikibtn svg { width: 18px; height: 18px; display: block; }`;

const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = at(src); s.onload = ok; s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.appendChild(s); });
const files = () => loading || (loading = Promise.all([script('./data.js'), script('./wiki.js')]).catch((e) => { loading = null; throw e; }));

// slide the window left when it would cover the side panel (on some window sizes the centre is too far right)
function clearPanel() {
  const w = document.querySelector('#windows .win.wiki'), p = document.getElementById('panel'); if (!w || !p) return;
  w.style.left = ''; const a = w.getBoundingClientRect(), over = Math.min(a.right - p.getBoundingClientRect().left + 8, a.left - 8);
  if (over > 0) w.style.left = 'calc(50% - ' + (over / (+w.style.zoom || 1)).toFixed(1) + 'px)';
}
addEventListener('resize', () => requestAnimationFrame(clearPanel));

export async function openWiki(start) {
  if (start) last = start;
  H.ui.win('wiki', 'Wiki', '<div class="hmwhost"><p class="hmwload">Opening the wiki…</p></div>'); clearPanel();
  const host = document.querySelector('#windows .win.wiki .hmwhost');
  try { await files(); } catch (e) { if (host.isConnected) host.innerHTML = '<p class="hmwload">The wiki could not load. Close this window and try again.</p>'; return; }
  if (!host.isConnected) return; // closed again while it loaded
  // its own shadow root, so the wiki's styles and the game's never touch each other
  const root = host.attachShadow({ mode: 'open' }), css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = at('./wiki.css');
  const styled = new Promise((r) => { css.onload = css.onerror = r; }); root.appendChild(css); await styled;
  if (!host.isConnected) return;
  wiki = window.HollowmereWiki.mount(root, { window: true, data: window.HMW_DATA, start: last, server: () => (H.eco && H.eco.ready ? window.SIM : null), onPage: (p) => { last = p; },
    levels: () => (H.S ? { melee: lv(H.S, 'melee'), ranged: lv(H.S, 'ranged'), magic: lv(H.S, 'magic'), defence: lv(H.S, 'defence') } : null), // the gear pages open at the player's own levels
    xp: () => (H.S ? { ...H.S.xp } : null), // the XP calculator fills in the player's own XP (a copy: the wiki changes nothing)
    map: H.openWorldMap && H.openWorldMap.length && !(H.dungeons && H.dungeons.inside && H.dungeons.inside()) ? (x, z) => H.openWorldMap({ x, z }) : null }); // the world map can open at a spot
  // keys pressed in the wiki stay in the wiki (typing "m" must not open the map), except Escape, which closes the window
  host.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  host.addEventListener('contextmenu', (e) => e.stopPropagation());
  const mine = wiki, timer = setInterval(() => { if (host.isConnected) return mine.refresh(); clearInterval(timer); mine.destroy(); if (wiki === mine) wiki = null; }, 3000);
}
export const wikiItem = (id) => openWiki(page('i', String(id).replace(/^slip:/, '')));
export const wikiMonster = (id) => openWiki(page('m', id));

// "Wiki" in the right-click menu of anything in the pack, bank, shop or worn gear
function menu(e, items) {
  const el = e.target && e.target.closest && e.target.closest('[data-u-inv],[data-u-bank],[data-u-buy],[data-u-eq]'); if (!el || !H.S) return items;
  const d = el.dataset, it = d.uInv !== undefined ? H.S.inv[+d.uInv] : d.uBank !== undefined ? H.S.bank[+d.uBank] : d.uEq ? H.S.eq[d.uEq] : d.uBuy ? [d.uBuy] : null;
  return !it || it[0] === 'coins' ? items : [...items, ['Look up in <em>Wiki</em>', () => wikiItem(it[0])]];
}

export function mountWiki() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const b = document.createElement('button'); b.id = 'wikibtn'; b.className = 'round'; b.title = 'Wiki'; b.setAttribute('aria-label', 'Wiki');
  b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 5C8 3.4 5 3 2 3.4v12.2c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6V3.4C15 3 12 3.4 10 5zM10 5v12"/></svg>';
  b.addEventListener('click', (e) => { e.stopPropagation(); if (H.ui.openWin === 'wiki') H.ui.closeWin(); else openWiki(); });
  document.getElementById('miniframe').appendChild(b);
  H.wiki = { open: openWiki, item: wikiItem, monster: wikiMonster, menu };
}
