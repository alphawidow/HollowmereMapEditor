// The Hollowmere wiki. One script for both places it runs:
//   wiki/index.html        the wiki as a page of its own (works from a folder with no internet)
//   wiki/game-wiki.js      the wiki window inside the game, which also passes in the live server
// HollowmereWiki.mount(root, opts) draws it into root (an element or a shadow root) and returns { go, refresh, destroy }.
//   opts.data    window.HMW_DATA from wiki/data.js (built by wiki/tools/build.py; edit nothing there by hand)
//   opts.server  optional function that gives the economy simulation (window.SIM) once it runs. It is only ever read.
//   opts.window  true inside the game: links stay in the window, with a Back button, instead of using the address bar
//   opts.map     optional function (x, z) that shows a spot on the game's world map; adds a Map button to the closest spots
//   opts.levels  optional function that gives the player's levels {melee, ranged, magic, defence}; the gear pages then open at them
//   opts.xp      optional function that gives the player's XP in every skill, by skill id; the XP calculator then fills it in
//   opts.start   page to open first, such as "i-oak-logs"
window.HollowmereWiki = { mount(root, opts) {
const box = document.createElement('div'); box.className = 'hmw' + (opts.window ? ' inwin' : '');
const NAV = [['home', 'Home'], ['items', 'Items'], ['gear', 'Gear'], ['monsters', 'Monsters'], ['bosses', 'Bosses'], ['uniques', 'Uniques'], ['shops', 'Shops'], ['skills', 'Skills'], ['calc', opts.window ? 'XP' : 'XP calculator'], ['regions', 'World'], ['combat', 'Combat'], ['economy', 'Economy']];
const nav = '<nav><div>' + NAV.map(([k, n]) => '<a href="#' + k + '" data-n="' + k + '">' + n + '</a>').join('') + '</div></nav>';
box.innerHTML = '<header><div class="bar">' + (opts.window ? '<button class="back" id="back" type="button" disabled>Back</button>' : '<a class="logo" href="#home">Hollowmere Wiki<small>items, monsters and shops</small></a>') +
  '<div class="sbox" role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg><input id="q" type="search" placeholder="Search items, monsters, shops…" autocomplete="off" aria-label="Search the wiki" aria-controls="res"><ul id="res"></ul></div>' +
  (opts.window ? '<div class="src" id="src"></div>' : '') + '</div>' + (opts.window ? '' : nav) + '</header><div class="view" id="view">' + (opts.window ? nav : '') + '<main id="main"></main>' + (opts.window ? '' : '<footer id="foot"></footer>') + '</div>';
root.appendChild(box);
const $ = s => box.querySelector(s);
const H = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const hid = id => String(id).replace(/_/g, '-');
let D, I = {}, M = {}, A = {}, S = {}, SK = {}, RG = {}, ST = {}, DG = {}, GD = {}, IDX = [];
let sortKey = 'lv', sortDir = 1;

const TYPES = {cosmetic:'Cosmetics',weapon:'Weapons',armour:'Armour',ammo:'Ammunition',jewellery:'Jewellery',tool:'Tools',food:'Food',resource:'Resources',bar:'Bars',part:'Parts',gem:'Gems',glyph:'Glyphstones',supply:'Supplies',junk:'Junk'};
const KIND = {cosmetic:'cosmetic',weapon:'weapon',armour:'piece of armour',ammo:'ammunition',tool:'tool',jewellery:'piece of jewellery',food:'food',resource:'raw material',bar:'metal bar',part:'crafting part',gem:'cut gem',glyph:'glyphstone for spells',supply:'supply',junk:'junk item'};
const SLOT = {hand:'Hand','two-handed':'Two hands',head:'Head',body:'Body',legs:'Legs',hands:'Gloves',feet:'Feet',neck:'Neck',ring:'Ring',cape:'Cape',shield:'Shield',ammo:'Ammo'};
const STYLE = {melee:'Melee',ranged:'Ranged',magic:'Magic'};
const CALC = 'https://claude.ai/artifact/FNvTdMeLqzHq1gLJiasANC';
const calcLink = t => navigator.onLine === false ? '<small>The combat calculator needs the internet.</small>' : '<a class="calc" href="' + CALC + '" target="_blank" rel="noopener">' + t + '</a>';
const el = e => e ? '<span class="el el-' + H(e) + '">' + H(cap(e)) + '</span>' : '';
const sgn = (v, pct) => v == null || v === 0 ? '<span class="z">0</span>' : '<span' + (v < 0 ? ' class="neg"' : '') + '>' + (v > 0 ? '+' : '−') + Math.abs(v) + (pct ? '%' : '') + '</span>';
function statGrid(st) {
  const r = (lbl, a, b, c, pct) => '<tr><td>' + lbl + '</td><td>' + sgn(st[a]) + '</td><td>' + sgn(st[b]) + '</td><td>' + sgn(st[c], pct) + '</td></tr>';
  return '<div class="cst"><table><thead><tr><th></th><th>Melee</th><th>Ranged</th><th>Magic</th></tr></thead><tbody>' +
    r('Accuracy', 'aM', 'aR', 'aG') + r('Power', 'pM', 'pR', 'pG', 1) + r('Defence', 'dM', 'dR', 'dG') + '</tbody></table><small>Magic power is extra spell damage in %.</small></div>';
}
const WKIND = {melee: 'Melee weapon', bow: 'Bow', staff: 'Staff', arrow: 'Arrow'};
const TIER = ['', 'Bronze / oak', 'Iron / willow', 'Steel / ash', 'Cobalt / silverbark', 'Starmetal / ironwood'];
const skn = id => SK[id]?.n || ({general:'General', combat:'Combat'}[id]) || cap(id);

/* money: every amount is in coins as the game shows them (the items list times D.scale) */
const num = n => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('en-US');
function cv(v, unit) { // v = coins
  if (v == null || !isFinite(v)) return '–';
  let s = num(v);
  if (v >= 1e6) s += ' (' + (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M)';
  return '<span class="price">' + s + (unit ? ' coins' : '') + '</span>';
}
const short = v => v >= 1e6 ? '<span class="price">' + (v / 1e6).toFixed(1) + 'M</span>' : cv(v);
const coins = (p, unit = true) => p == null ? '–' : cv(p * D.scale, unit); // p = an amount in the items list: shop prices, fees
// what an item is worth: on your server if the wiki can see it and the Exchange lists it, else its starting price
const row = id => { const s = opts.server && opts.server(); return s && s.IX[id] !== undefined && !(s.hidden && s.hidden(id)) ? s.state().items[s.IX[id]] : null; };
const startP = it => it.x || it.p * D.scale;
const worth = id => { const m = row(id); return m ? opts.server().price(m) : startP(I[id]); };
const icoins = (id, unit = false) => cv(worth(id), unit);
const lootAvg = m => m.always.reduce((a, [id, q]) => a + avgQty(q) * worth(id), 0) + m.table.reduce((a, [id, q, c]) => a + avgQty(q) * c * worth(id), 0) +
  (m.coins ? (m.coins[0] + m.coins[1]) / 2 * D.scale : 0) + (m.gem || 0) * D.gems.reduce((a, [id, c]) => a + c * worth(id), 0) + slipAvg(m);
const slipAvg = m => (m.slips ? m.slips[1].reduce((a, [ids, q]) => a + ids.reduce((b, id) => b + worth(id), 0) / ids.length * q, 0) * m.slips[0] / m.slips[1].length : 0);
const uniqAvg = m => m.uniq.reduce((a, [id, c]) => a + c * worth(id), 0);
const avgQty = q => typeof q === 'string' ? q.split('-').map(Number).reduce((a, b) => a + b, 0) / q.split('-').length : q;
function rar(c) {
  if (c >= 1) return '<span class="rar r0">Always</span>';
  const n = 1 / c, f = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
  const [k, l] = c >= .25 ? [1, 'Common'] : c >= .05 ? [2, 'Uncommon'] : c >= .01 ? [3, 'Rare'] : [4, 'Very rare'];
  return '<span class="rar r' + k + '">1/' + f.toLocaleString('en-US') + '</span> <small>' + l + '</small>';
}

/* icons and links */
function ico(id, s = 32, big) {
  const it = I[id]; if (!it) return '';
  if (!it.ic) return '<span class="ic ph" style="--s:' + s + 'px" title="No icon yet">' + H(it.n[0]) + '</span>';
  return '<span class="ic' + (big ? ' big' : '') + '" style="--s:' + s + 'px;background-size:' + 16 * s + 'px;background-position:' + (-it.ic[0] * s) + 'px ' + (-it.ic[1] * s) + 'px"></span>';
}
function por(ic, s = 40, big) {
  if (!ic) return '';
  return '<span class="ic por' + (big ? ' big' : '') + '" style="--s:' + s + 'px;background-size:' + 8 * s + 'px;background-position:' + (-ic[0] * s) + 'px ' + (-ic[1] * s) + 'px"></span>';
}
const il = (id, s = 32) => I[id] ? '<a class="il" href="#i-' + hid(id) + '">' + ico(id, s) + '<span>' + H(I[id].n) + '</span></a>' : H(id);
const ml = (id, s = 36) => M[id] ? '<a class="il" href="#m-' + hid(id) + '">' + por(M[id].ic, s) + '<span>' + H(M[id].n) + '</span></a>' : H(id);
const sl = id => S[id] ? '<a href="#shop-' + hid(id) + '">' + H(S[id].n) + '</a>' : H(id);
const rl = id => RG[id] ? '<a href="#region-' + id + '">' + H(RG[id].name) + '</a>' : H(id);
const skl = id => SK[id] ? '<a href="#skill-' + id + '">' + H(SK[id].n) + '</a>' : H(skn(id));
const dl = id => DG[id] ? '<a href="#dungeon-' + id + '">' + H(DG[id].n) + '</a>' : H(id);
const gl = (id, t) => GD[id] ? '<a href="#guide-' + id + '">' + H(t || GD[id].n) + '</a>' : H(t || id);
const SHUT = '<span class="tag">Not in the game yet</span>';
// {i:oak_logs}, {m:cows}, {s:fletching} and {r:vale} in the guides become links
const fill = t => H(t).replace(/\{(\w):([\w-]+)\}/g, (x, k, id) => k === 'i' ? '<a href="#i-' + hid(id) + '">' + H(I[id].n) + '</a>' : k === 'm' ? '<a href="#m-' + hid(id) + '">' + H(M[id].n) + '</a>' : k === 's' ? skl(id) : k === 'r' ? rl(id) : x);
const isNode = a => a.st.startsWith('node:');
const stn = a => isNode(a) ? (a.pl && a.pl[0] ? a.pl[0][0] : 'Gathering spot') : a.st === 'anywhere' ? (a.in.length ? 'By hand' : a.tool === 'shears' ? 'Sheep in the fields' : 'In the fields') : (ST[a.st] ? ST[a.st].n : cap(a.st));
const places = pl => (pl || []).length ? '<div class="chips">' + pl.map(([n, r]) => '<span>' + H(n) + ' · ' + rl(r) + '</span>').join('') + '</div>' : '';
// gathering is faster when you keep clicking; everything else has one speed
const xph = a => !a.xph ? '–' : a.act && a.afk ? a.act.toLocaleString('en-US') + '<br><small>' + a.afk.toLocaleString('en-US') + ' AFK</small>' : a.xph.toLocaleString('en-US');
const qty = q => (q === 1 || q == null) ? '' : '<span class="x">×' + H(q) + '</span>';
const stack = (list, s = 32) => '<span class="recipe">' + list.map(([id, q, c]) => il(id, s) + qty(q) + (c != null && c < 1 ? ' <small>(' + Math.round(c * 100) + '%)</small>' : '')).join(' ') + '</span>';
const dd = (k, v) => v == null || v === '' ? '' : '<dt>' + k + '</dt><dd>' + v + '</dd>';
const sec = t => '<div class="sec">' + t + '</div>';
const tbl = (head, rows, cls = '') => rows.length ? '<div class="scroll"><table class="' + cls + '"><thead><tr>' + head.map(h => '<th' + (h[0] === '>' ? ' class="n">' + h.slice(1) : '>' + h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '';
const td = (v, n) => '<td' + (n ? ' class="n"' : '') + '>' + v + '</td>';

// repairs are planned together with gear wearing down, so while they're off neither is in the game
const noWear = () => (D.planned || []).includes('coinRepairs');
function about(it) {
  if (it.note) return H(it.note);
  const g = D.actions.some(a => isNode(a) && a.out.some(o => o[0] === it.id));
  const how = g ? 'gathered with ' + skn(it.s) : (it.made || []).length ? 'made with ' + skn(it.s) : (it.drop || []).length ? 'dropped by monsters' : (it.sold || []).length ? 'bought from shops' : '';
  const k = KIND[it.t] || it.t;
  return H(cap((/^[aeiou]/.test(k) ? 'An ' : 'A ') + k + (how ? ', ' + how : '') + '.'));
}

/* ---------- item page ---------- */
function itemPage(it) {
  const id = it.id;
  const gather = D.actions.filter(a => isNode(a) && a.out.some(o => o[0] === id));
  const make = D.actions.filter(a => !isNode(a) && a.out.some(o => o[0] === id));
  const uses = D.actions.filter(a => a.in.some(o => o[0] === id));
  const spells = D.spells.filter(s => s.cost.some(c => c[0] === id));
  const gemFrom = D.gems.find(g => g[0] === id) ? D.monsters.filter(m => m.gem) : [];
  const tags = '<span class="tag">' + H((TYPES[it.t] || it.t).replace(/s$/, '')) + '</span><span class="tag">' + H(skn(it.s)) + '</span>' +
    (it.chase ? '<span class="tag c">Chase drop</span>' : it.uniq ? '<span class="tag u">Unique drop</span>' : '') + (it.new ? '<span class="tag n">New</span>' : '') + (it.shopOnly ? '<span class="tag">Shop only</span>' : '') + (it.trade ? '' : '<span class="tag">Not tradeable</span>') + (it.later ? SHUT : '');
  let box = '<aside class="box"><div class="top">' + ico(id, 128, 1) + '<b>' + H(it.n) + '</b></div><dl>' +
    dd('Level', it.lv) + dd('Skill', skl(it.s)) + dd('Type', '<a href="#items-' + it.t + '">' + H((TYPES[it.t] || it.t).replace(/s$/, '')) + '</a>') +
    dd('Equip slot', SLOT[it.slot]) + (it.wear ? dd('Needs', skl(it.wear.skill) + ' ' + it.wear.level) : '') +
    (it.cs ? sec('Combat stats') + statGrid(it.cs) : '') +
    (it.w ? dd('Weapon', H(WKIND[it.w.kind] || cap(it.w.kind)) + (it.w.type ? ' · ' + H(cap(it.w.type)) : '')) + dd('Attack speed', it.w.attackSeconds ? it.w.attackSeconds + ' s' : null) +
      dd('Tier', it.w.tier ? it.w.tier + (TIER[it.w.tier] ? ' <small>(' + TIER[it.w.tier] + ')</small>' : '') : null) + dd('Fires arrows up to', it.w.maxArrowTier ? 'tier ' + it.w.maxArrowTier : null) : '') +
    (it.save ? dd('Free cast chance', it.save + '%') : '') +
    (it.boost ? Object.entries(it.boost).map(([e, v]) => dd(el(e) + ' spells', '+' + v + '%')).join('') : '') +
    (it.speed ? dd('Gathering speed', '+' + Math.round((it.speed - 1) * 100) + '%') : '') +
    (it.heals ? sec('Food') + dd('Heals', it.heals + (it.bites ? ' per bite, ' + it.bites + ' bites' : '')) + dd('Stops burning at', it.burn ? 'Cooking ' + it.burn : null) : '') +
    sec('Trade') + (row(id) ? dd(row(id).traded ? 'Price now' : 'Best guess', icoins(id)) : '') + dd('Starting price', it.trade ? cv(startP(it)) : null) +
    (it.pays ? dd('General stores pay', cv(it.pays[0])) + (it.pays[1] ? dd('Specialists pay', cv(it.pays[1])) : '') : '') +
    dd('Tradeable', it.trade ? 'Yes' : 'No') + dd('On the Exchange', it.trade ? (opts.server && opts.server() ? row(it.id) : it.x) ? 'Yes' : 'Not yet' : null) + dd('Stacks', it.stack ? 'Yes' : 'No') + '</dl></aside>';
  let h = '<div class="crumbs"><a href="#items">Items</a> › <a href="#items-' + it.t + '">' + H(TYPES[it.t] || it.t) + '</a></div>';
  h += '<div class="head"><div class="frame">' + ico(id, opts.window ? 60 : 72, 1) + '</div><div><h1>' + H(it.n) + '</h1><div class="tags">' + tags + '</div></div></div>';
  if (it.ex) h += '<p class="exam"><b>Examine</b>' + H(it.ex) + '</p>';
  h += '<p class="lead">' + about(it) + '</p>' + marketBlock(it);
  if (it.later) h += '<div class="note"><b>Not in the game yet.</b> It waits for ' + H(it.later) + (D.dungeons.some(d => d.n === it.later) ? ', a dungeon that is not open yet' : '') + '.</div>';
  if (it.cwhy) h += '<div class="note">' + H(it.cwhy) + '</div>';
  if (it.cs && it.slot) h += '<p>' + calcLink('Try it in the combat calculator') + '</p>' + (it.later ? '' : gearLinks(it));
  if (it.wears && !noWear()) h += '<div class="note">' + H(it.wears) + '</div>';
  if (it.ev) h += '<p class="dim">Demand for this rises during boss events on the Exchange.</p>';
  let how = '';
  if (gather.length) how += '<h3>Gathering</h3>' + tbl(['Skill', '>Lv', '>XP', '>XP/hr', 'Tool', 'Where'], gather.map(a =>
    '<tr>' + td(skl(a.s)) + td(a.lv, 1) + td(a.xp, 1) + td(xph(a), 1) + td(a.tool ? H(cap(a.tool)) : '–') + td(places(a.pl)) + '</tr>')) +
    gather.filter(a => a.dep).map(a => '<p class="dim">' + H(a.dep) + '</p>').slice(0, 1).join('');
  if (make.length) how += '<h3>Recipes</h3>' + tbl(['Materials', 'Makes', 'Skill', '>Lv', '>XP', 'Station'], make.map(a =>
    '<tr>' + td(a.in.length ? stack(a.in) : '<small>Nothing</small>') + td(stack(a.out)) + td(skl(a.s)) + td(a.lv, 1) + td(a.xp, 1) +
    td(H(stn(a)) + (a.tool ? '<br><small>Needs ' + H(a.tool) + '</small>' : '') + (a.fee ? '<br><small>Fee ' + coins(a.fee) + '</small>' : '')) + '</tr>'));
  const dr = (it.drop || []).slice().sort((a, b) => b.c - a.c);
  if (dr.length) how += '<h3>Dropped by</h3>' + tbl(['Monster', '>Lv', '>Amount', 'Rarity'], dr.map(e => {
    const m = M[e.m]; return '<tr' + (e.k === 'unique' ? ' class="urow"' : '') + '>' + td(ml(e.m)) + td(m.lv, 1) + td(H(e.q), 1) + td(rar(e.c) + (e.k === 'unique' ? ' <small>unique</small>' : e.k === 'slip' ? ' <small>on a slip</small>' : '')) + '</tr>';
  }));
  if (gemFrom.length) { const g = D.gems.find(x => x[0] === id)[1]; how += '<p>Also from the gem roll that every monster has (1 in 64 kills, 1 in 4 for bosses); this gem is ' + Math.round(g * 100) + '% of gem rolls.</p>'; }
  if ((it.src || []).length) how += '<h3>Other sources</h3>' + tbl(['Source', 'Chance', 'Region'], it.src.map(e => '<tr>' + td(e.place ? '<a href="#economy">' + H(e.place) + '</a>' : H(e.what || '')) + td(rar(e.chance) + ' <small>per ' + H(e.per || 'try') + '</small>') + td(e.region ? rl(e.region) : '–') + '</tr>'));
  if ((it.sold || []).length) how += '<h3>Shops</h3>' + tbl(['Shop', 'Town', '>Price'], it.sold.map(s => '<tr>' + td(sl(s.shop)) + td(H(S[s.shop] ? S[s.shop].town : '')) + td(coins(s.p), 1) + '</tr>'));
  const sellTo = it.pays ? '<h2>Where to sell it</h2><p>' + (it.pays[1] ? 'These shops pay ' + cv(it.pays[1], true) + ' each: ' + it.pays[2].map(s => sl(s)).join(', ') + '. General stores pay ' + cv(it.pays[0], true) + '.' : 'General stores pay ' + cv(it.pays[0], true) + ' each. No specialist shop buys it.') + '</p>' : '';
  h += '<h2>How to get it</h2>' + (how || '<p class="dim">No source is listed in the items list yet.</p>');
  if (uses.length || spells.length) {
    h += '<h2>Used to make</h2>';
    if (uses.length) h += tbl(['Makes', 'Materials', 'Skill', '>Lv'], uses.map(a => '<tr>' + td(stack(a.out)) + td(stack(a.in, 28)) + td(skl(a.s)) + td(a.lv, 1) + '</tr>'));
    if (spells.length) h += '<h3>Spells</h3>' + tbl(['Spell', '>Magic', 'Cost'], spells.map(s => '<tr>' + td(H(s.name) + (s.element ? ' ' + el(s.element) : '')) + td(s.lv, 1) + td(stack(s.cost, 28)) + '</tr>'));
  }
  h += sellTo;
  if ((it.sinks || []).length) h += '<p class="dim">Leaves the game when ' + H(it.sinks.map(x => x === 'shrine' ? 'burned at the shrine' : x).join('; ').replace(/^used up /, 'used up ')) + '.</p>';
  if ((it.rg || []).length) h += '<h3>Regions</h3><div class="chips">' + it.rg.map(rl).map(x => '<span>' + x + '</span>').join('') + '</div>';
  return '<div class="art"><article class="panel">' + h + '</article>' + box + '</div>';
}

/* ---------- live prices (only when the wiki can see a server) ---------- */
const RANGES = [[720, '12h', 'the last 12 hours'], [1440, '24h', 'the last 24 hours'], [10080, '7d', 'the last 7 days'], [43200, '30d', 'the last 30 days']];
let range = 1440, mkItem = null, mkT = -1, pts = null;
const volN = v => v >= 9.95 ? Math.round(v).toLocaleString('en-US') : v <= 0 ? '0' : v < .05 ? 'under 0.1' : (Math.round(v * 10) / 10).toString();
const hm = t => { const h = Math.floor(t / 60) % 24; return String((h + 24) % 24).padStart(2, '0') + ':00'; };
const pctx = c => (c >= 0 ? '+' : '−') + (Math.abs(c) >= .0995 ? Math.round(Math.abs(c) * 100) : (Math.abs(c) * 100).toFixed(1)) + '%';
const when = (s, t) => s.clock(t).replace(/^Day (\d+), /, (m, d) => +d === Math.floor(s.state().t / 1440) + 1 ? 'Today ' : 'Day ' + d + ', ');
function priceNote() {
  const s = opts.server && opts.server();
  return s ? 'Prices are what players on your server are paying now.' : 'Prices are starting prices: what the Exchange opens at on a new server. Live prices are in the game.';
}
function marketBlock(it) {
  mkItem = null;
  if (!it.trade) return '';
  if (!(opts.server && opts.server())) return '<p class="note">' + (it.x ? 'The price here is the starting price, what the Exchange opens at on a new server. Players move it from there. For today’s price and how many trade per hour, open the wiki inside the game.' : 'Not sold on the Exchange yet. Shops will still buy it.') + '</p>';
  const sv = opts.server(); if (sv.hidden && sv.hidden(it.id)) return '<p class="note">Nobody can get one yet, so the Exchange has no price for it.</p>';
  if (!row(it.id)) return '<p class="note">' + (it.x ? 'Players on your server can’t trade this yet. It comes with your next economy reset, in Settings. Shops will still buy it.' : 'Not sold on the Exchange yet. Shops will still buy it.') + '</p>';
  mkItem = it.id;
  return '<section class="mk" id="mk" aria-label="Exchange price and trades"></section>';
}
function drawMarket() {
  const el = $('#mk'); if (!el || !mkItem) return;
  const s = opts.server(), S0 = s.state(), m = row(mkItem), t = S0.t, H0 = Math.floor(t / 60); mkT = t; pts = null;
  if (!m.traded) { el.innerHTML = '<p><b>Nobody has sold one on your server yet.</b> The Exchange\'s best guess is ' + cv(s.price(m), true) + '.</p>'; return; }
  const now = s.price(m), ran = Math.max(1, Math.min(24, H0 - 8)); // a server opens at 08:00 on day 1
  let day = 0; for (const v of m.vol24) day += v;
  let ch = null, since = 24; for (; since >= 1; since--) { const p = H0 - since < 0 ? NaN : m.hH[(H0 - since) % m.hH.length]; if (p > 0) { ch = now / p - 1; break; } }
  el.innerHTML = '<div class="mknums"><div><b class="price">' + s.fmtP(now) + '</b><span>coins now' + (ch === null ? '' : ', <em class="' + (Math.abs(ch) < .0005 ? '' : ch > 0 ? 'up' : 'down') + '">' + (Math.abs(ch) < .0005 ? 'no change' : pctx(ch)) + '</em> ' + (since === 24 ? 'since yesterday' : 'since it first sold')) + '</span></div>' +
    '<div><b>' + volN(m.lastHrVol) + '</b><span>traded in the last full hour, ' + hm((H0 - 1) * 60) + ' to ' + hm(H0 * 60) + '</span></div>' +
    '<div><b>' + volN(day / ran) + '</b><span>an hour on average, over the last ' + (ran === 24 ? '24 hours' : ran === 1 ? 'hour' : ran + ' hours') + '</span></div></div>' +
    '<div class="mkbar"><h3>Price</h3><div class="seg">' + RANGES.map(([k, n, w]) => '<button type="button" data-range="' + k + '" aria-pressed="' + (k === range) + '" aria-label="Show ' + w + '">' + n + '</button>').join('') + '</div></div><div class="ch" id="chp"></div>' +
    '<h3>Traded each hour <small>last 24 hours</small></h3><div class="ch" id="chv"></div><p class="mkfoot">Counts each one that players bought from each other once. Shop sales are not counted.</p>';
  priceChart(s, m); volChart(s, m, H0, ran);
}
const CL = 62, CR = 8;
function priceChart(s, m) {
  const el = $('#chp'), W = Math.max(260, el.clientWidth), HT = 128, CT = 8, CB = 22, T = s.state().t;
  let l = s.history(m.i, range).filter(x => x[1] > 0); if (l.length && l[l.length - 1][0] < T) l.push([T, s.price(m)]);
  const step = Math.max(1, Math.ceil(l.length / 200)); l = l.filter((x, i) => (l.length - 1 - i) % step === 0);
  if (l.length < 2) { el.innerHTML = '<p class="dim">Too new for a chart. Check back in a few minutes.</p>'; return; }
  let lo = Infinity, hi = -Infinity; for (const p of l) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const pad = Math.max((hi - lo) * .12, hi * .01), y0 = Math.max(0, lo - pad), y1 = hi + pad, t0 = l[0][0], t1 = l[l.length - 1][0];
  const X = t => CL + (t - t0) / (t1 - t0) * (W - CL - CR), Y = v => CT + (1 - (v - y0) / (y1 - y0)) * (HT - CT - CB);
  pts = l.map(p => [X(p[0]), Y(p[1]), p[0], p[1]]);
  const grid = [lo, (lo + hi) / 2, hi].filter((v, i, a) => !i || Y(a[i - 1]) - Y(v) > 15).map(v => '<line class="g" x1="' + CL + '" x2="' + (W - CR) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (CL - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + s.fmtP(v) + '</text>').join('');
  el.innerHTML = '<svg width="' + W + '" height="' + HT + '" viewBox="0 0 ' + W + ' ' + HT + '" role="img" aria-label="Price over ' + RANGES.find(r => r[0] === range)[2] + ', from ' + s.fmtP(lo) + ' to ' + s.fmtP(hi) + ' coins">' + grid + '<polyline class="l" points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/><text x="' + CL + '" y="' + (HT - 5) + '">' + when(s, t0) + '</text><text x="' + (W - CR) + '" y="' + (HT - 5) + '" text-anchor="end">Now</text><g class="h" visibility="hidden"><line class="x" y1="' + CT + '" y2="' + (HT - CB) + '"/><circle r="5"/></g></svg><div class="tip" hidden></div>';
}
function volChart(s, m, H0, ran) {
  const el = $('#chv'), W = Math.max(260, el.clientWidth), HT = 48, hrs = [];
  for (let k = 23; k >= 0; k--) hrs.push([(H0 - k) * 60, k < ran ? m.vol24[(((H0 - k) % 24) + 24) % 24] : 0]);
  const top = Math.max(...hrs.map(x => x[1])), w = (W - CL - CR) / 24;
  if (!(top > 0)) { el.innerHTML = '<p class="dim">None in the last 24 hours.</p>'; return; }
  el.innerHTML = '<svg width="' + W + '" height="' + HT + '" viewBox="0 0 ' + W + ' ' + HT + '" role="img" aria-label="Traded each hour over the last 24 hours, at most ' + volN(top) + '"><text x="' + (CL - 7) + '" y="12" text-anchor="end">' + (top >= 1e5 ? s.fmt(top) : volN(top)) + '</text><text x="' + (CL - 7) + '" y="' + (HT - 3) + '" text-anchor="end">0</text>' +
    hrs.map(([t, v], i) => { const h = v > 0 ? Math.max(2, v / top * (HT - 5)) : 0; return '<rect class="v" data-t="' + t + '" data-v="' + v + '" x="' + (CL + i * w + 1) + '" y="' + (HT - 2 - h) + '" width="' + (w - 2) + '" height="' + h + '" rx="1.5"/>'; }).join('') +
    '<line class="g" x1="' + CL + '" x2="' + (W - CR) + '" y1="' + (HT - 1.5) + '" y2="' + (HT - 1.5) + '"/></svg><div class="tip" hidden></div>';
}
function hover(e) {
  const c = e.target.closest && e.target.closest('.ch');
  for (const b of box.querySelectorAll('.ch')) if (b !== c) { const t = b.querySelector('.tip'), g = b.querySelector('.h'); if (t) t.hidden = true; if (g) g.setAttribute('visibility', 'hidden'); b.querySelectorAll('.v.on').forEach(x => x.classList.remove('on')); }
  const svg = c && c.querySelector('svg'); if (!svg) return;
  const s = opts.server(), W = +svg.getAttribute('width'), r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, tip = c.querySelector('.tip');
  const show = (px, html) => { tip.innerHTML = html; tip.hidden = false; tip.style.left = Math.min(W - 80, Math.max(80, px)) + 'px'; };
  if (c.id === 'chv') {
    const bars = [...c.querySelectorAll('.v')], b = bars[Math.max(0, Math.min(23, Math.floor((x - CL) / (W - CL - CR) * 24)))], t = +b.dataset.t;
    bars.forEach(q => q.classList.toggle('on', q === b)); show(+b.getAttribute('x'), '<b>' + volN(+b.dataset.v) + '</b> from ' + hm(t - 60) + ' to ' + hm(t)); return;
  }
  if (!pts) return;
  let best = pts[0]; for (const p of pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
  const g = c.querySelector('.h'), l = g.querySelector('line'), k = g.querySelector('circle'); g.setAttribute('visibility', 'visible');
  l.setAttribute('x1', best[0]); l.setAttribute('x2', best[0]); k.setAttribute('cx', best[0]); k.setAttribute('cy', best[1]);
  tip.style.top = best[1] < 60 ? '76px' : '0'; show(best[0], '<b>' + s.fmtP(best[3]) + '</b> ' + when(s, best[2]));
}

/* ---------- monster page ---------- */
function monsterPage(m) {
  const dg = D.dungeons.find(d => d.m.includes(m.id)), tags = (m.boss ? '<span class="tag b">Boss</span>' : '') + (m.shut ? SHUT : '') + '<span class="tag">Level ' + m.lv + '</span><span class="tag">' + H(RG[m.r] ? RG[m.r].name : m.r) + '</span><span class="tag">' + H(STYLE[m.st] || m.st) + ' attacks</span>';
  const box = '<aside class="box"><div class="top">' + por(m.ic, 128, 1) + '<b>' + H(m.n) + '</b></div><dl>' +
    dd('Combat level', m.lv) + dd('Hitpoints', m.hp) + dd('Max hit', m.mh) + dd('Attack style', H(STYLE[m.st] || m.st)) + dd('Region', rl(m.r)) +
    (m.cb ? sec('Combat') + dd('Kind', H(m.cb.kind)) + dd('Attack speed', m.cb.attackSeconds + ' s') + dd('Accuracy rating', m.cb.accuracyRating) +
      (m.cb.defenceRating ? dd('Defence vs melee', m.cb.defenceRating.melee) + dd('Defence vs ranged', m.cb.defenceRating.ranged) + dd('Defence vs magic', m.cb.defenceRating.magic) : '') +
      dd('Weak to', m.cb.weakTo ? H(cap(m.cb.weakTo)) + ' weapons' : null) + dd('Resists', m.cb.resists ? H(cap(m.cb.resists)) + ' weapons' : null) +
      dd('Weak to spells', m.cb.elementWeak ? el(m.cb.elementWeak) : null) + dd('Resists spells', m.cb.elementResist ? el(m.cb.elementResist) : null) : '') +
    sec('For each kill') + dd('Combat XP', m.xp.toLocaleString('en-US')) + dd('Vitality XP', m.vxp.toLocaleString('en-US')) +
    dd('Average loot', cv(lootAvg(m))) + '</dl></aside>';
  let h = '<div class="crumbs"><a href="#monsters">Monsters</a> › ' + rl(m.r) + '</div>';
  h += '<div class="head"><div class="frame">' + por(m.ic, opts.window ? 60 : 80, 1) + '</div><div><h1>' + H(m.n) + '</h1><div class="tags">' + tags + '</div></div></div>';
  if (m.ex) h += '<p class="exam"><b>Examine</b>' + H(m.ex) + '</p>';
  h += '<p class="lead"><b>Where:</b> ' + H(cap(m.where).replace(/\.$/, '')) + ', ' + rl(m.r) + '.</p>';
  if (dg) h += '<div class="note">' + (dg.open ? 'Found in ' + dl(dg.id) + '.' : dl(dg.id) + ' is not open yet.') + '</div>' + (dg.boss && dg.boss.m === m.id ? bossFight(dg.boss) : '');
  if (m.at) {
    const ST3 = [['M', 'Melee'], ['R', 'Ranged'], ['G', 'Magic']].filter(x => m.at[x[0]]);
    h += '<h2>Fighting it at your level</h2><p class="dim">A player at level ' + m.lv + ' in every combat skill, wearing the best gear of that level. Damage is what it deals to you in an hour. Loot counts rare drops at their average, so most hours pay less until one lands.</p>' +
      tbl(['Style', '>Kills/hr', '>XP/hr', '>Max hit', '>You hit', '>Hits you', '>Damage/hr', '>Loot/hr'], ST3.map(([k, n]) => { const f = m.at[k];
        return '<tr>' + td('<b>' + n + '</b>') + td(Math.round(f.kph), 1) + td(Math.round(f.xph).toLocaleString('en-US'), 1) + td(f.max, 1) + td(Math.round(f.p * 100) + '%', 1) + td(Math.round(f.mp * 100) + '%', 1) + td(Math.round(f.dmgH).toLocaleString('en-US'), 1) + td(short((lootAvg(m) + uniqAvg(m)) * f.kph), 1) + '</tr>'; }), 'tight') +
      '<p>' + calcLink('Try your own gear in the combat calculator') + '</p>';
  }
  h += '<h2>Drops</h2>';
  const row = (id, q, c, u) => '<tr' + (u ? ' class="urow"' : '') + '>' + td(il(id)) + td(H(q), 1) + td(rar(c)) + td(I[id] ? cv(worth(id) * avgQty(q)) : '–', 1) + '</tr>';
  const head = ['Item', '>Amount', 'Rarity', '>Value'];
  if (m.always.length) h += '<h3>Always</h3>' + tbl(head, m.always.map(([id, q]) => row(id, q, 1)));
  if (m.uniq.length) h += '<h3>Unique drops</h3>' + tbl(head, m.uniq.map(([id, c]) => row(id, 1, c, 1).replace('</a></td>', '</a>' + ((m.end || []).includes(id) ? ' <span class="tag c">Chase</span>' : '') + '</td>')));
  if (m.table.length) h += '<h3>Main table</h3>' + tbl(head, m.table.slice().sort((a, b) => b[2] - a[2]).map(([id, q, c]) => row(id, q, c)));
  if (m.coins) h += '<p>Coins: ' + coins(m.coins[0], false) + ' to ' + coins(m.coins[1]) + ' each kill.</p>';
  if (m.slips) { const [ch, ln] = m.slips; h += '<h3>On a banker\'s slip</h3><p>' + rar(ch) + ' for one of these, on top of the other drops. Swap the slip for the items at any bank.</p>' + tbl(head, ln.flatMap(([ids, q]) => ids.map(id => row(id, q, ch / ln.length / ids.length)))); }
  if (m.gem) h += '<h3>Gem roll</h3><p>' + rar(m.gem) + ' to roll the gem table, which gives one of these:</p>' + tbl(['Gem', 'Share of rolls', '>Value'], D.gems.map(([id, c]) => '<tr>' + td(il(id)) + td(Math.round(c * 100) + '%') + td(icoins(id), 1) + '</tr>'));
  const near = D.monsters.filter(x => x.r === m.r && x.id !== m.id).sort((a, b) => a.lv - b.lv);
  if (near.length) h += '<h3>Also in ' + H(RG[m.r].name) + '</h3><div class="chips">' + near.map(x => '<span>' + ml(x.id, 28) + ' <small>' + x.lv + '</small></span>').join('') + '</div>';
  return '<div class="art"><article class="panel">' + h + '</article>' + box + '</div>';
}

// how a boss fights, from its dungeon's own file
function bossFight(b) {
  if (b.guns) return '<h2>The fight</h2><p>' + H(b.n) + ' fights for money: ' + b.fee.toLocaleString('en-US') + ' coins from your pack for one fight. It stays paid until you beat her, even if you leave, die or close the game. Click her or the barrel to see the price first.</p><p><b>Powder keg.</b> She throws a lit keg at your feet. You have ' + b.keg + ' seconds to get out of the ' + b.size + ' by ' + b.size + ' tiles around it, or it hits for ' + b.kegDmg[0] + ' to ' + b.kegDmg[1] + '. If she follows you through the blast it hurts and dazes her.</p><p><b>Ship\'s guns.</b> Every other lane of the room lights up. You have ' + b.guns + ' seconds to step out of it, or the shot hits for ' + b.gunDmg[0] + ' to ' + b.gunDmg[1] + '.</p><p>She does one of the two about every ' + b.every + ' seconds. Below ' + (b.twice === .5 ? 'half' : Math.round(b.twice * 100) + '%') + ' health she throws two kegs, and the other guns fire right after the first, so step out and back. Leave the room and she walks home and heals.</p>';
  return '<h2>The fight</h2><p>Every ' + b.every + ' seconds or so the ' + H(b.n) + ' stops and raises his maul, and the ' + b.size + ' by ' + b.size + ' tiles under you light up. You have ' + b.warn + ' seconds to walk off them. If you stay, it hits for ' + b.dmg[0] + ' to ' + b.dmg[1] + '.</p>' +
    (b.twice ? '<p>Below ' + (b.twice === .5 ? 'half' : Math.round(b.twice * 100) + '%') + ' health he does it twice in a row. Leave the room and he walks home and heals.</p>' : '');
}
function dungeonPage(d) {
  let h = '<div class="crumbs"><a href="#regions">World</a> › ' + rl(d.r) + '</div><h1>' + H(d.n) + '</h1><div class="tags"><span class="tag">Levels ' + d.lv[0] + ' to ' + d.lv[1] + '</span>' + (d.open ? '<span class="tag n">Open</span>' : SHUT) + '</div>';
  if (d.story) h += '<p class="lead">' + H(d.story) + '</p>';
  if (!d.open) return '<div class="panel">' + h + '<p class="lead">This dungeon is planned but not open yet. Its monsters and drops may still change.</p><h2>Floors</h2>' + tbl(['Floor', 'Levels'], d.floors.map(f => '<tr>' + td(H(f.n)) + td(f.min === f.max ? f.min : f.min + ' to ' + f.max) + '</tr>')) + '<h2>Monsters</h2>' + monTable(d.m.map(k => M[k])) + '</div>';
  h += '<h2>Floors</h2>' + tbl(['Floor', 'Who is there', '>Lv'], d.floors.map((f, i) => '<tr>' + td('<b>' + (i + 1) + '.</b> ' + H(f.n)) + td(f.who.map(([n, k, c]) => (c > 1 ? c + ' ' : '') + '<a href="#m-' + hid(k) + '">' + H(c > 1 ? n.replace(/$/, 's') : n) + '</a>').join(', ')) + td(f.lv || [...new Set(f.who.map(x => M[x[1]].lv))].join(', '), 1) + '</tr>'));
  if (d.boss) h += bossFight(d.boss) + (d.boss.fee ? '' : '<p>Fighting him is free.</p>');
  h += '<h2>Good to know</h2><p>Monsters here come for you when you get close, one at a time. If you close the game inside, you come back to the same spot, or to the stairs in the boss room.</p>' + (d.ways > 1 ? '<p>There is a second way out behind the boss.</p>' : '') + '<p>If you die, your gear goes to your ' + gl('dying', 'death chest') + ', as anywhere else.</p>';
  h += '<h2>Monsters and drops</h2>' + monTable(d.m.map(k => M[k]));
  return '<div class="panel">' + h + '</div>';
}
function guidePage(g) {
  return '<div class="panel"><div class="crumbs"><a href="#home">Guides</a></div><h1>' + H(g.n) + '</h1>' + g.body.map(b => b[0] === 'h' ? '<h2>' + H(b[1]) + '</h2>' : b[0] === 't' ? tbl(b[1], b[2].map(r => '<tr>' + r.map(c => td(fill(c))).join('') + '</tr>')) : '<p>' + fill(b[1]) + '</p>').join('') + '</div>';
}
const guideTiles = () => '<div class="tiles">' + D.guides.map(g => '<a class="tile" href="#guide-' + g.id + '"><b>' + H(g.n) + '</b><span class="row">' + g.ic.map(i => ico(i, opts.window ? 30 : 44)).join('') + '</span><small>' + H(g.sub) + '</small></a>').join('') + '</div>';
const dungeonTiles = () => '<div class="tiles">' + D.dungeons.map(d => '<a class="tile" href="#dungeon-' + d.id + '"><b>' + H(d.n) + '</b><span class="row">' + d.m.map(k => por(M[k].ic, opts.window ? 30 : 44)).join('') + '</span><small>Levels ' + d.lv[0] + ' to ' + d.lv[1] + (d.open ? '' : ' · not open yet') + '</small></a>').join('') + '</div>';

/* ---------- lists ---------- */
function itemTable(list) {
  const sorters = {n: x => x.n, lv: x => x.lv || 0, p: x => worth(x.id), s: x => skn(x.s)};
  const f = sorters[sortKey] || sorters.lv;
  list = list.slice().sort((a, b) => (f(a) > f(b) ? 1 : f(a) < f(b) ? -1 : a.n.localeCompare(b.n)) * sortDir);
  const th = (k, l, n) => '<th' + (n ? ' class="n"' : '') + '><button data-sort="' + k + '">' + l + (sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>';
  return '<div class="scroll"><table><thead><tr>' + th('n', 'Item') + th('lv', 'Lv', 1) + th('s', 'Skill') + th('p', 'Price', 1) + '</tr></thead><tbody>' +
    list.map(it => '<tr' + (it.uniq ? ' class="urow"' : '') + '>' + td(il(it.id, 36)) + td(it.lv || '–', 1) + td(H(skn(it.s))) + td(icoins(it.id), 1) + '</tr>').join('') + '</tbody></table></div>';
}
function itemsView(type) {
  const f = '<div class="filters"><a href="#items"' + (!type ? ' class="on"' : '') + '>All</a>' + Object.keys(TYPES).filter(t => D.items.some(i => i.t === t)).map(t => '<a href="#items-' + t + '"' + (t === type ? ' class="on"' : '') + '>' + TYPES[t] + '</a>').join('') + '</div>';
  const list = type ? D.items.filter(i => i.t === type) : D.items;
  return '<div class="panel"><h1>' + (type ? H(TYPES[type]) : 'All items') + '</h1><p class="dim">' + list.length + ' items. Tap a column to sort. ' + priceNote() + '</p>' + f + itemTable(list) + '</div>';
}
function monTable(list) {
  return tbl(['Monster', '>Lv', '>HP', 'Region', 'Weak to', '>Loot/kill'], list.map(m => '<tr' + (m.boss ? ' class="urow"' : '') + '>' + td(ml(m.id, 40) + (m.boss ? ' <span class="tag b">Boss</span>' : '') + (m.shut ? ' <small>not yet</small>' : '')) + td(m.lv, 1) + td(m.hp, 1) + td(rl(m.r)) + td(m.cb ? [m.cb.weakTo ? H(cap(m.cb.weakTo)) : '', m.cb.elementWeak ? el(m.cb.elementWeak) : ''].filter(Boolean).join(', ') || '–' : '–') + td(cv(lootAvg(m)), 1) + '</tr>'));
}
function monstersView() {
  let h = '<div class="panel"><h1>Monsters</h1><p class="dim">' + D.monsters.length + ' monsters, grouped by region from the start of the game outward.</p>';
  for (const r of D.regions) {
    const list = D.monsters.filter(m => m.r === r.id).sort((a, b) => a.lv - b.lv);
    if (list.length) h += '<h2>' + rl(r.id) + ' <small>levels ' + r.min + ' to ' + r.max + '</small></h2>' + monTable(list);
  }
  return h + '</div>';
}
function bossesView() {
  const list = D.monsters.filter(m => m.boss).sort((a, b) => a.lv - b.lv);
  return '<div class="panel"><h1>Bosses</h1><p class="dim">The biggest fights, each with its own unique drops.</p>' +
    tbl(['Boss', '>Lv', 'Region', 'Uniques'], list.map(m => '<tr>' + td(ml(m.id, 48) + (m.shut ? ' <small>not yet</small>' : '')) + td(m.lv, 1) + td(rl(m.r)) + td(m.uniq.length ? stack(m.uniq.map(u => [u[0], 1]), 32) : '–') + '</tr>')) + '</div>';
}
function uniquesView() {
  const list = D.items.filter(i => i.uniq || i.chase).sort((a, b) => (a.chase ? 1 : 0) - (b.chase ? 1 : 0) || a.lv - b.lv);
  return '<div class="panel"><h1>Unique drops</h1><p class="dim">Rare items that only come from one or two places. Chase drops, at the bottom, are the rarest of all and are meant to take weeks.</p>' +
    tbl(['Item', '>Lv', 'Dropped by', 'Rarity', '>Price'], list.map(it => {
      const d = (it.drop || []).filter(e => e.k === 'unique' || e.k === 'extra');
      const o = (it.src || []).filter(e => e.place || e.what);
      return '<tr>' + td(il(it.id, 40) + (it.chase ? ' <span class="tag c">Chase</span>' : '') + (it.later ? ' <small>not yet</small>' : '')) + td(it.lv, 1) + td(d.map(e => ml(e.m, 28)).concat(o.map(e => e.place ? '<a href="#economy">' + H(e.place) + '</a>' : H(e.what))).join('<br>')) + td(d.map(e => rar(e.c)).concat(o.map(e => rar(e.chance))).join('<br>')) + td(icoins(it.id), 1) + '</tr>';
    })) + '</div>';
}
function shopsView() {
  return '<div class="panel"><h1>Shops</h1>' + tbl(['Shop', 'Town', 'Kind', 'Buys'], D.shops.map(s => '<tr>' + td('<a class="il" href="#shop-' + hid(s.id) + '">' + por(s.ic, 40) + '<span>' + H(s.n) + '</span></a>') + td(H(s.town) + '<br><small>' + H(RG[s.r] ? RG[s.r].name : '') + '</small>') + td(H(cap(s.kind))) + td('<small>' + H(s.buys || '') + '</small>') + '</tr>')) +
    '<h2>How shops work</h2>' + D.shopRules.map(r => '<p class="dim">' + H(r) + '</p>').join('') + '</div>';
}
// how long the game takes to put one back on the shelf (restock() in slice/game/js/game.js, checked every 4 ticks of 0.5 s)
function restock(stock, secs) {
  if (!stock || !secs) return '–';
  const every = Math.max(1, Math.round(secs * 2 / stock)); let t = every; while (t % 4) t += every;
  const s = t / 2; return '1 every ' + (s < 90 ? s + ' s' : Math.round(s / 60) + ' min');
}
function shopPage(s) {
  let h = '<div class="crumbs"><a href="#shops">Shops</a> › ' + H(s.town) + '</div><div class="head"><div class="frame">' + por(s.ic, opts.window ? 60 : 80, 1) + '</div><div><h1>' + H(s.n) + '</h1><div class="tags"><span class="tag">' + H(s.town) + '</span><span class="tag">' + H(cap(s.kind)) + '</span></div></div></div>';
  h += '<p class="lead">' + (s.keeper ? 'Run by ' + H(s.keeper) + ' in ' : 'In ') + H(s.town) + ', ' + rl(s.r) + '. Buys ' + H(s.buys || 'nothing') + '.</p>' + (s.note ? '<div class="note">' + H(s.note) + '</div>' : '');
  h += '<h2>Stock</h2>' + tbl(['Item', '>Price', '>Stock', '>Restocks'], s.sells.map(([id, p, st, rs, ex]) => '<tr>' + td(il(id, 36) + (ex ? ' <span class="tag">Only here</span>' : '')) + td(coins(p, false), 1) + td(st ?? '–', 1) + td(restock(st, rs), 1) + '</tr>'));
  return '<div class="panel">' + h + '</div>';
}
function skillsView() {
  const g = {};
  for (const s of D.skills) (g[s.g] = g[s.g] || []).push(s);
  return '<div class="panel"><h1>Skills</h1><p class="dim">Level cap ' + D.cap + '. Each skill page lists its training methods and the gear that needs it.</p><p><a class="calc" href="#calc">XP calculator</a></p>' +
    Object.entries(g).map(([k, list]) => '<h2>' + H(k) + '</h2><div class="tiles">' + list.map(s => {
      const icons = D.items.filter(i => i.s === s.id || (i.wear && i.wear.skill === s.id)).sort((a, b) => b.lv - a.lv).slice(0, 4);
      return '<a class="tile" href="#skill-' + s.id + '"><b>' + H(s.n) + '</b><span class="row">' + icons.map(i => ico(i.id, 40)).join('') + '</span><small>' + D.actions.filter(a => a.s === s.id && !a.off).length + ' training methods</small></a>';
    }).join('') + '</div>').join('') + '</div>';
}
// ---------- the closest spots to a bank, measured on the game's own map by tools/routes.mjs
const secs = n => (n / 2).toFixed(1).replace('.0', '') + ' s', run = (...legs) => secs(legs.reduce((a, s) => a + Math.ceil(s / 2), 0)), walk = s => secs(s); // a step is half a second; running covers two tiles in one
const bankN = (i, town) => { const b = D.near.banks[i]; return H(b.n) + (b.town === town || b.n.includes(b.town.split(' ')[0]) ? '' : '<br><small>' + H(b.town) + '</small>'); };
const spot = (r, name) => { const w = [r.in, r.town].filter((x, i, l) => x && x !== name && !x.startsWith(name) && l.indexOf(x) === i).join(', '); return '<b>' + H(name) + '</b>' + (w ? '<br><small>' + H(w) + '</small>' : ''); };
const mapB = r => opts.map ? td('<button type="button" class="mapb" data-map="' + r.x + ',' + r.z + '" aria-label="Show on the map">Map</button>', 1) : '';
const far = r => td(r.s, 1) + td(run(...(r.p || [r.s])), 1) + td(walk(r.s), 1) + mapB(r);
const FAR = () => ['>Tiles', '>Running', '>Walking'].concat(opts.map ? ['>'] : []);
const boxNote = L => { const r = L.filter(x => x.box !== undefined); return r.length ? '<p class="dim">' + r.map(x => 'A deposit box is closer to the ' + H(low(x.n)) + ': ' + x.bs + ' tiles, at ' + H(D.near.banks[x.box].town) + '.').join(' ') + ' You can put things into a box, but not take them out.</p>' : ''; };
const low = s => s.charAt(0).toLowerCase() + s.slice(1);
const benches = (L, first) => tbl([first || 'Where', 'Bank'].concat(FAR()), L.map(r => '<tr>' + td(spot(r, r.n)) + td(bankN(r.bank, r.town)) + far(r) + '</tr>'));
const top5 = L => { const home = D.near.banks[0].town, t = L.slice(0, 5), h = L.find(r => r.town === home); return h && !t.includes(h) ? t.slice(0, 4).concat(h) : t; };
function nearBank(s) {
  const N = D.near; if (!N) return ''; const S = N.stations; let h = '';
  const nodes = D.actions.filter(a => a.s === s.id && !a.off && isNode(a)).sort((a, b) => a.lv - b.lv), rows = [];
  for (const a of nodes) for (const [i, r] of (N.gather[a.st.slice(5)] || []).entries()) rows.push([a, r, i]);
  if (rows.length) h += tbl(['>Lv', 'What', 'Closest spot', 'Bank'].concat(FAR()), rows.map(([a, r, i]) => '<tr>' + td(i ? '' : a.lv, 1) + td(i ? '<small>or</small>' : a.out[0] ? il(a.out[0][0], 28) : H(a.n || '')) + td(spot(r, r.n || r.town)) + td(bankN(r.bank, r.town)) + far(r) + '</tr>')) + boxNote(rows.map(([a, r]) => Object.assign({}, r, {n: r.n || r.town})));
  if (s.id === 'smithing') {
    h += '<p>The whole round: from the bank to the furnace, on to the anvil and back to the bank.</p>' + tbl(['Where', 'Bank', '>To furnace', '>To anvil', '>Round', '>Running', '>Walking'].concat(opts.map ? ['>'] : []), N.rounds.map(r => '<tr>' + td(spot(r, r.town) + (r.great && !/Great Forge/.test(r.in) ? '<br><small>The Great Forge</small>' : '')) + td(bankN(r.bank, r.town)) + td(r.p[0], 1) + td(r.p[2], 1) + far(r) + '</tr>'));
    const g = N.rounds.find(r => r.great), a = N.alone[0];
    h += '<p class="dim">Distances are in tiles.' + (g ? ' Cobalt and starmetal bars can only be made at the Great Forge in ' + H(g.town) + '.' : '') + (a ? ' ' + H(a.town) + ' has an anvil ' + a.s + ' tiles from its bank, but no furnace.' : '') + '</p>';
  }
  if (s.id === 'cooking') h += benches(top5(S.range)) + '<p class="dim">You can also light a campfire just outside any bank with a tinderbox and logs. Food burns more easily on it.</p><h3>Smoking and milling</h3>' + benches(S.smokehouse.concat(S.windmill));
  if (s.id === 'fletching') h += '<p>Fletching is done by hand, so the closest spot is any bank. A bench makes the same things.</p>' + benches(S.fletching);
  if (s.id === 'crafting') h += '<p>Most crafting is done by hand, so you can do it at any bank. These need a workbench.</p>' + benches(S.craft.concat(S.potter), 'Workbench') + '<h3>Furnaces, for jewellery</h3>' + benches(top5(S.furnace));
  if (s.id === 'magic') h += '<h3>Making glyphstones</h3>' + benches(S.glyphfont.concat(S.starwatch));
  if (s.g === 'Combat') {
    const by = Object.fromEntries(D.monsters.map(m => [m.id, m])), L = N.monsters.filter(r => by[r.m] && !by[r.m].boss).map(r => [by[r.m], r]);
    const rows = []; for (let lo = 1; lo < 70; lo += 10) { const q = L.filter(([m]) => m.lv >= lo && m.lv < lo + 10).sort((a, b) => a[1].s - b[1].s); if (q.length) rows.push([lo, ...q[0]]); }
    h += (h ? '<h3>Fighting</h3>' : '') + '<p>The closest monsters to a bank at each level.</p>' + tbl(['Levels', 'Monster', '>Lv', 'Bank'].concat(FAR()), rows.map(([lo, m, r]) => '<tr>' + td(lo + ' to ' + (lo + 9)) + td(ml(m.id, 28) + '<br><small>' + H(r.town || '') + '</small>') + td(m.lv, 1) + td(bankN(r.bank, r.town)) + far(r) + '</tr>'));
  }
  return h ? '<h2>Closest to a bank</h2>' + h : '';
}
function skillPage(s) {
  const acts = D.actions.filter(a => a.s === s.id && !a.off).sort((a, b) => a.lv - b.lv || a.xp - b.xp);
  const gear = D.items.filter(i => i.wear && i.wear.skill === s.id).sort((a, b) => a.wear.level - b.wear.level);
  let h = '<div class="crumbs"><a href="#skills">Skills</a> › ' + H(s.g) + '</div><h1>' + H(s.n) + '</h1>' + (s.note ? '<p class="lead">' + H(s.note) + '</p>' : '');
  if (acts.filter(a => a.st === 'anywhere' && a.in.length).length > acts.length / 2) h += '<p>Much of this is done by hand, wherever you stand. See ' + gl('making') + '.</p>';
  h += '<p><a class="calc" href="#calc-' + s.id + '">Open in the XP calculator</a></p>' + nearBank(s);
  if (acts.length) h += '<h2>Training</h2>' + tbl(['>Lv', 'Action', '>XP', '>XP/hr', 'Where'], acts.map(a => '<tr>' + td(a.lv, 1) + td('<small>' + H(a.v) + '</small> ' + stack(a.out, 30) + (a.in.length ? '<br><small>from</small> ' + stack(a.in, 24) : '')) + td(a.xp, 1) + td(xph(a), 1) + td(H(stn(a))) + '</tr>'));
  if (s.id === 'magic') h += '<h2>Spells</h2>' + tbl(['Spell', 'Element', '>Lv', 'Cost', '>XP', '>Max hit'], D.spells.map(sp => '<tr>' + td(H(sp.name) + (sp.note ? '<br><small>' + H(sp.note) + '</small>' : '')) + td(el(sp.element) || '–') + td(sp.lv, 1) + td(stack(sp.cost, 28)) + td(sp.xp, 1) + td(sp.maxHit || '–', 1) + '</tr>'));
  if (gear.length) h += '<h2>Gear that needs ' + H(s.n) + '</h2>' + (s.g === 'Combat' ? '<p>See ' + (GSTY[s.id] ? '<a href="#gear-' + s.id + '">' + low(GSTY[s.id][0]) + '</a>' : '<a href="#gear">gear progression</a>') + ' for the best piece at each level.</p>' : '') + tbl(['Item', '>Needs', 'Slot', '>Price'], gear.map(i => '<tr>' + td(il(i.id, 32)) + td(i.wear.level, 1) + td(H(SLOT[i.slot] || '')) + td(icoins(i.id), 1) + '</tr>'));
  if (!acts.length && !gear.length) h += '<p class="dim">Trained by fighting monsters. See <a href="#monsters">Monsters</a>.</p>';
  return '<div class="panel">' + h + '</div>';
}
function combatView() {
  const c = D.combatRules || {}, f = c.formulas || {};
  const words = {rating: 'Accuracy and defence ratings', hitChance: 'Chance to hit', meleeRangedMax: 'Melee and ranged max hit', magicMax: 'Magic max hit', damage: 'Damage', meleeTypes: 'Weapon types', yourMagicDefence: 'Your magic defence', health: 'Your health', overhead: 'Time between kills', arrows: 'Arrows', bowLimit: 'Bows and arrows'};
  let h = '<h1>How combat works</h1><p class="lead">Every weapon, armour piece and monster has the combat stats below. Their pages show them, and the calculator lets you try any gear against any monster.</p><p>' + calcLink('Open the combat calculator') + '</p>';
  if (c.statKeys) h += '<h2>The nine stats</h2>' + tbl(['Stat', 'Melee', 'Ranged', 'Magic'], [['Accuracy', 'aM', 'aR', 'aG'], ['Power', 'pM', 'pR', 'pG'], ['Defence', 'dM', 'dR', 'dG']].map(r => '<tr>' + td('<b>' + r[0] + '</b>') + r.slice(1).map(k => td(H(c.statKeys[k]))).join('') + '</tr>'));
  h += '<h2>Formulas</h2>' + tbl(['Rule', 'How it works'], Object.keys(words).filter(k => f[k]).map(k => '<tr>' + td('<b>' + words[k] + '</b>') + td(H(f[k])) + '</tr>'));
  if (f.stances) h += '<h2>Fighting stances</h2>' + tbl(['Style', 'Stance', '>Accuracy', '>Defence', 'Trains'], Object.entries(f.stances).flatMap(([style, list]) => list.map(x => '<tr>' + td(H(cap(style))) + td(H(x.name)) + td('+' + x.atk, 1) + td('+' + x.def, 1) + td(Object.entries(x.xp).map(([k, v]) => (v < 1 ? Math.round(v * 100) + '% ' : '') + H(cap(k))).join(', ')) + '</tr>')));
  h += '<h2>Spells</h2>' + tbl(['Spell', 'Element', '>Magic', '>Max hit', 'Cost'], D.spells.filter(s => s.kind === 'combat').map(s => '<tr>' + td(H(s.name)) + td(el(s.element)) + td(s.lv, 1) + td(s.maxHit, 1) + td(stack(s.cost, 28)) + '</tr>'));
  if (c.tuning && c.tuning.notes) h += '<h2>Latest tuning</h2>' + c.tuning.notes.map(r => '<p>' + H(r) + '</p>').join('');
  if (c.rules) h += '<h2>How gear stats were set</h2>' + Object.values(c.rules).map(r => '<p class="dim">' + H(r) + '</p>').join('');
  return '<div class="panel">' + h + '</div>';
}
function economyView() {
  const e = D.economy; if (!e) return '<div class="panel"><h1>Economy</h1><p class="dim">No economy systems in the items list yet.</p></div>';
  const P = t => t ? '<p>' + H(t) + '</p>' : '';
  const T = t => t ? '<p class="dim">Tested: ' + H(t.replace(/ ?Approved by .*$/, '')) + '</p>' : '';
  let h = '';
  const live = [], plan = [], put = k => { ((D.planned || []).includes(k) ? plan : live).push(h); h = ''; }; // planned: in the item list, not in the game yet
  const chase = D.items.filter(i => i.chase);
  if (chase.length) h += '<h2>Chase drops</h2><p class="dim">The rarest items in the game, meant to take weeks of play.</p>' + tbl(['Item', 'From', 'Rarity', '>Price'], chase.map(it => {
    const d = (it.drop || []).filter(x => x.k === 'unique' || x.k === 'extra'), o = it.src || [];
    return '<tr>' + td(il(it.id, 36) + (it.later ? ' <small>not yet</small>' : '')) + td(d.map(x => ml(x.m, 26)).concat(o.map(x => H(x.place || x.what || ''))).join('<br>')) + td(d.map(x => rar(x.c)).concat(o.map(x => rar(x.chance))).join('<br>')) + td(icoins(it.id), 1) + '</tr>'; }));
  put('chase');
  const cp = e.cinderPit;
  if (cp) {
    h += '<h2>The Cinder Pit</h2>' + P(cp.what) + '<p>Entry: ' + coins(cp.fee) + ' per trip.</p>' + P('Chance to die, ' + String(cp.deathChance).replace(/^per kill: /, 'on each kill: ') + '.') + P(cp.onDeath);
    if (cp.lootPerKill) h += '<h3>Loot per kill</h3>' + tbl(['Item', '>Amount', 'Chance'], cp.lootPerKill.map(x => '<tr>' + td(il(x.item)) + td(x.qty, 1) + td(rar(x.chance == null ? 1 : x.chance)) + '</tr>'));
    if (cp.rare) h += '<p>Rare: ' + il(cp.rare.item) + ' at ' + rar(cp.rare.chance) + ' per ' + H(cp.rare.per) + '.</p>';
    const f = cp.combat;
    if (f) h += '<h3>' + H(f.name) + '</h3>' + tbl(['Level', 'HP', 'Max hit', 'Speed', 'Defence (melee / ranged / magic)', 'Weak to'], ['<tr>' + td(f.level) + td(f.hp) + td(f.maxHit) + td(f.attackSeconds + ' s') + td(f.defenceRating ? f.defenceRating.melee + ' / ' + f.defenceRating.ranged + ' / ' + f.defenceRating.magic : '–') + td([f.weakTo ? H(cap(f.weakTo)) : '', f.elementWeak ? el(f.elementWeak) : ''].filter(Boolean).join(', ')) + '</tr>']);
    h += T(cp.tested);
  }
  put('cinderPit');
  const w = e.wishingWell;
  if (w) h += '<h2>The wishing well</h2>' + P(w.what) + '<p>Each wish costs ' + coins(w.cost) + '. About ' + Math.round(w.winningPulls * 100) + '% of wishes win something worth having, and on average you get back ' + Math.round(w.averageReturn * 100) + '% of what you spend.</p>' +
    tbl(['Prize', 'Chance'], w.prizes.map(x => '<tr>' + td(x.item ? il(x.item) : H(x.name || 'Coins') + ': ' + coins(x.coins)) + td(rar(x.chance)) + '</tr>')) + T(w.tested);
  put('wishingWell');
  const sh = e.shrine;
  if (sh) h += '<h2>The shrine</h2>' + P(sh.what) + P(sh.xp) + (sh.examples ? tbl(['Item worth', '>Magic XP'], Object.entries(sh.examples).map(([k, v]) => '<tr>' + td(H(k)) + td(Number(v).toLocaleString('en-US'), 1) + '</tr>')) : '') + P(sh.speed) + P('Magic 1 to 70: ' + sh.cost1to70 + '.') + P('Can be burned: ' + sh.burnable) + T(sh.tested);
  put('shrine');
  const dc = e.deathChest;
  if (dc) h += '<h2>Death chest</h2><p>When you die, a banker gives your gear back for ' + Math.round(dc.rate * 100) + '% of what it is worth on the Exchange, at most ' + coins(dc.cap) + '. See ' + gl('dying') + '.</p>';
  put('deathChest');
  const mw = e.masterwork;
  if (mw) h += '<h2>Masterwork gear</h2>' + P(mw.what) + '<p>Cost: ' + coins(mw.cost) + (mw.needs ? ' plus ' + mw.needs.map(x => il(x, 28)).join(', ') : '') + '.</p>' + P(mw.combatEffect);
  put('masterwork');
  const be = e.bossEntry;
  if (be) h += '<h2>Boss entry fees</h2><p>Some bosses fight for money. You pay for one fight, and it stays paid until you win it. The first boss, in ' + dl('old-barrow') + ', stays free.</p>' + tbl(['Boss', 'Where', '>Coins a fight'], (D.dungeons || []).filter(d => d.boss && d.boss.fee).map(d => '<tr>' + td('<a href="#m-' + hid(d.boss.m) + '">' + H(d.boss.n) + '</a>') + td(dl(d.id)) + td(d.boss.fee.toLocaleString('en-US'), 1) + '</tr>'));
  put('bossEntry');
  const hr = e.houseRooms;
  if (hr) h += '<h2>House rooms</h2>' + P(hr.what) + (hr.rooms ? '<div class="chips">' + hr.rooms.map(r => '<span>' + H(cap(r)) + '</span>').join('') + '</div>' : '') + P('Cost: ' + hr.cost);
  put('houseRooms');
  const cv = e.cosmeticsVendor;
  if (cv) h += '<h2>Cosmetics vendor</h2>' + P(cv.what) + (cv.priceRange ? '<p>Prices: ' + coins(cv.priceRange[0], false) + ' to ' + coins(cv.priceRange[1]) + '.</p>' : '');
  put('cosmeticsVendor');
  if (e.exchangeTax) h += '<h2>Exchange tax</h2>' + P(e.exchangeTax.note);
  put('exchangeTax');
  if (typeof e.coinRepairs === 'string') h += '<h2>Repairs</h2>' + P(e.coinRepairs);
  put('coinRepairs');
  h = '<h1>Economy</h1><p class="lead">Where coins and items come and go. To trade, see ' + gl('exchange', 'the Exchange') + '.</p>' + live.join('') +
    (plan.length ? '<h1>Planned</h1><p class="lead">None of this is in the game yet, and it may still change.</p>' + plan.join('') : '');
  return '<div class="panel">' + h + '</div>';
}
function regionsView() {
  return '<div class="panel"><h1>World</h1><p class="dim">' + D.regions.length + ' regions, ' + D.dungeons.length + ' dungeons, and ' + gl('waystones', 'waystones') + ' to travel between them.</p><h2>Regions</h2><div class="tiles">' + D.regions.map(r => {
    const ms = D.monsters.filter(m => m.r === r.id).sort((a, b) => b.lv - a.lv).slice(0, 4);
    return '<a class="tile" href="#region-' + r.id + '"><b>' + H(r.name) + '</b><span class="row">' + ms.map(m => por(m.ic, opts.window ? 30 : 44)).join('') + '</span><small>Levels ' + r.min + ' to ' + r.max + '</small></a>';
  }).join('') + '</div><h2>Dungeons</h2>' + dungeonTiles() + '</div>';
}
function regionPage(r) {
  const ms = D.monsters.filter(m => m.r === r.id).sort((a, b) => a.lv - b.lv);
  const sh = D.shops.filter(s => s.r === r.id);
  const seen = new Set(), spots = D.actions.filter(a => isNode(a) && (a.pl || []).some(p => p[1] === r.id) && !seen.has(a.st) && seen.add(a.st)).sort((a, b) => a.lv - b.lv);
  let h = '<div class="crumbs"><a href="#regions">World</a></div><h1>' + H(r.name) + '</h1><p class="lead">Monsters here are level ' + r.min + ' to ' + r.max + '.</p>';
  if (ms.length) h += '<h2>Monsters</h2>' + monTable(ms);
  const dg = D.dungeons.filter(d => d.r === r.id);
  if (dg.length) h += '<h2>Dungeon</h2><p>' + dg.map(d => dl(d.id) + ', levels ' + d.lv[0] + ' to ' + d.lv[1] + (d.open ? '' : ' (not open yet)')).join('<br>') + '</p>';
  if (spots.length) h += '<h2>Gathering spots</h2>' + tbl(['Spot', 'Skill', '>Lv', 'Gives'], spots.map(a => '<tr>' + td(H(a.pl.find(p => p[1] === r.id)[0])) + td(skl(a.s)) + td(a.lv, 1) + td(stack(a.out, 30)) + '</tr>'));
  if (sh.length) h += '<h2>Shops</h2><div class="chips">' + sh.map(s => '<span>' + sl(s.id) + ' · ' + H(s.town) + '</span>').join('') + '</div>';
  return '<div class="panel">' + h + '</div>';
}
/* ---------- gear progression ---------- */
// The rules are the game's own (attackInfo, attackTick and monsterHits in slice/game/js/game.js); tools/check-gear.mjs runs the game and compares.
const GK = {melee: 'M', ranged: 'R', magic: 'G'}, GS = ['weapon', 'ammo', 'shield', 'head', 'body', 'legs', 'hands', 'feet', 'neck', 'ring', 'cape'];
const GN = {weapon: 'Weapon', ammo: 'Arrows', shield: 'Shield', head: 'Head', body: 'Body', legs: 'Legs', hands: 'Gloves', feet: 'Boots', neck: 'Amulet', ring: 'Ring', cape: 'Cloak'};
const WT = {point: 'Point', edge: 'Edge', blunt: 'Blunt'}, ATK = 3; // the first stance (Strike, Aim, Cast) attacks 3 levels higher
const TUNE = () => (D.combatRules && D.combatRules.tuning) || {};
const rate = (e, b) => (e + 6) * Math.max(.2, 1 + b / 50), hitP = (a, d) => Math.min(.95, Math.max(.05, a / (a + .6 * d)));
const same = l => ({melee: l, ranged: l, magic: l, defence: l});
const rare = i => !!(i.uniq || i.chase), slotOf = i => i.w && i.w.kind !== 'arrow' ? 'weapon' : i.slot, twoH = i => !!i && i.slot === 'two-handed';
const dear = (i, l) => worth(i.id) > 1500 * l; // too costly for the "for less" set
// the ordinary monsters a set is measured against: the three nearest to a level that anyone can fight. Casters are left out, since robes and leather, not metal, stop spells
const foes = l => D.monsters.filter(m => !m.boss && !m.shut && m.cb && m.st !== 'magic').sort((a, b) => Math.abs(a.lv - l) - Math.abs(b.lv - l) || a.lv - b.lv).slice(0, 3);
const combatSpells = l => D.spells.filter(s => s.kind === 'combat' && s.lv <= l);
function sums(set) { const t = {aM: 0, aR: 0, aG: 0, pM: 0, pR: 0, pG: 0, dM: 0, dR: 0, dG: 0}; for (const k in set) { const c = set[k] && set[k].cs; if (c) for (const q in t) t[q] += c[q] || 0; } return t; }
// real = one monster with its weaknesses, for the table of monsters; otherwise weaknesses are left out
function fight(st, set, L, F, real, sp) {
  const b = sums(set), k = GK[st], e = L[st] + ATK, w = set.weapon && set.weapon.w, secs = st === 'melee' && w ? w.attackSeconds || 2.5 : 2.5; let raw;
  if (st === 'melee') raw = 2 + e * (b.pM + 22) / 116;
  else if (st === 'ranged') raw = (2 + e * (b.pR + 22) / 116) * (TUNE().rangedMaxMultiplier || .9);
  else { sp = sp || combatSpells(L.magic).reduce((a, b) => b.maxHit >= a.maxHit ? b : a); raw = sp.maxHit * (1 + b.pG / 100) + e / (TUNE().magicLevelDivisor || 14); }
  let max = Math.floor(raw), mid = Math.max(.5, raw - .5), hit = 0, taken = 0, A = rate(e, b['a' + k]);
  if (real) {
    const c = F[0].cb, ty = w && st === 'melee' ? w.type : 'blunt';
    if (st === 'melee') A *= c.weakTo === ty ? 1.2 : c.resists === ty ? .8 : 1;
    if (st === 'magic') { const q = c.elementWeak === sp.element ? 1.25 : c.elementResist === sp.element ? .75 : 1; max = Math.floor(max * q); if (q !== 1) mid = mid * q - .375; }
  }
  for (const m of F) {
    hit += hitP(A, m.cb.defenceRating[st]) / F.length;
    const d = m.st === 'magic' ? Math.round((L.defence + L.magic) / 2) : L.defence;
    taken += hitP(m.cb.accuracyRating, rate(d, b['d' + GK[m.st]])) * m.mh / 2 / m.cb.attackSeconds * 60 / F.length;
  }
  // dpm: with the whole-number max hit the game uses. even: the same with that rounding averaged out over the levels, which every page shows and picks by
  return {max, hit, taken, dpm: hit * max / 2 / secs * 60, even: hit * mid / 2 / secs * 60};
}
const KINDW = {melee: 'melee', ranged: 'bow', magic: 'staff'};
function pieces(st, slot, L, ok) {
  return D.items.filter(i => i.cs && !i.later && i.t !== 'tool' && slotOf(i) === slot && (!i.wear || L[i.wear.skill] >= i.wear.level) && (slot !== 'weapon' || i.w.kind === KINDW[st]) && (!ok || ok(i)));
}
const mixed = {weapon: 1, shield: 1, head: 1, body: 1, legs: 1, hands: 1, feet: 1};
// which of two results a slot prefers. Damage first. On the melee page armour, and the choice between two hands and a shield, weigh 1% less damage taken like 1% more damage
function better(st, slot, a, b) {
  const d = Math.log(a.even / b.even), t = Math.log(b.taken / a.taken), s = st === 'melee' && mixed[slot] ? d + t : d;
  return s > 1e-7 || (s > -1e-7 && t > 1e-7);
}
const put = (set, slot, it) => { const s = Object.assign({}, set, {[slot]: it}); if (slot === 'weapon' && twoH(it)) s.shield = null; return s; };
function bestSet(st, L, ok) {
  const one = solve(st, L, st === 'melee' ? i => !twoH(i) && (!ok || ok(i)) : ok); if (st !== 'melee') return one;
  const two = solve(st, L, i => (slotOf(i) !== 'weapon' || twoH(i)) && (!ok || ok(i))), F = foes(L[st]);
  return !one.weapon || two.weapon && better(st, 'weapon', fight(st, two, L, F), fight(st, one, L, F)) ? two : one;
}
function solve(st, L, ok) {
  const F = foes(L[st]), pool = {}; let set = {}, moved = true;
  for (const s of GS) pool[s] = s === 'ammo' && st !== 'ranged' ? [] : pieces(st, s, L, ok);
  for (let n = 0; moved && n < 6; n++) { moved = false;
    for (const s of GS) {
      if (s === 'shield' && twoH(set.weapon)) continue;
      const old = set[s] || null; let pick = null, r = fight(st, put(set, s, null), L, F);
      for (const it of pool[s]) { const x = fight(st, put(set, s, it), L, F); if (better(st, s, x, r)) { pick = it; r = x; } }
      if (pick !== old) { set = put(set, s, pick); moved = true; }
    }
  }
  return set;
}
// everything the pages show for one style and level
function outfit(st, L) {
  const l = L[st], common = i => !rare(i), less = bestSet(st, L, i => common(i) && !dear(i, l)), best = bestSet(st, L);
  const one = st === 'melee' ? bestSet(st, L, i => common(i) && !dear(i, l) && !twoH(i)) : less; // one hand and a shield
  return {st, L, l, F: foes(l), best, less, one, common};
}
const shieldCtx = (o, slot) => slot === 'shield' ? o.one : o.less;
// the piece you'd have worn before this one: the best ordinary one of a lower level or, where no level is needed, of a lower price
function before(o, slot, it) {
  const lv = it.wear ? it.wear.level : 0, ctx = shieldCtx(o, slot); let r = null, pick = null; if (lv === 1) return null;
  for (const p of pieces(o.st, slot, o.L, i => i !== it && !rare(i) && !(slot === 'shield' && twoH(ctx.weapon)) && (it.wear ? (i.wear ? i.wear.level : 0) < lv : worth(i.id) < worth(it.id)))) {
    const x = fight(o.st, put(ctx, slot, p), o.L, o.F); if (!r || better(o.st, slot, x, r)) { r = x; pick = p; }
  }
  return pick;
}
function gain(o, slot, it, was, top) { // what changing one slot from was to it does, with the rest of the "for less" set on (top: of the best set)
  const ctx = top && !(slot === 'shield' && twoH(top.weapon)) ? top : shieldCtx(o, slot), dress = p => { const s = put(ctx, slot, p); if (slot === 'weapon' && p && !twoH(p) && !s.shield) s.shield = (top && top.shield) || o.one.shield; return s; };
  const a = fight(o.st, dress(it), o.L, o.F), b = fight(o.st, dress(was), o.L, o.F);
  return {d: a.even / b.even - 1, t: a.taken / b.taken - 1};
}
const g1 = (v, good) => { const p = Math.abs(v) * 100; return p < .1 ? '<span class="z">–</span>' : '<span class="' + (v * good > 0 ? 'up' : 'down') + '">' + (v > 0 ? '+' : '−') + (p < 9.95 ? p.toFixed(1) : Math.round(p)) + '%</span>'; };
const gd = g => td(g1(g.d, 1), 1), gt = g => td(g1(g.t, -1), 1);
function gprice(id) { const m = row(id), live = opts.server && opts.server(); return icoins(id) + (live && !m ? '<br><small>starting price</small>' : m && !m.traded ? '<br><small>none sold yet</small>' : ''); }
function whence(it) {
  const d = (it.drop || []).filter(e => e.k === 'unique' || e.k === 'extra').sort((a, b) => b.c - a.c)[0];
  return rare(it) && d ? '<small>Rare drop: 1 in ' + Math.round(1 / d.c).toLocaleString('en-US') + ' from <a href="#m-' + hid(d.m) + '">' + H(M[d.m].n) + '</a></small>' : '';
}
const isz = () => opts.window ? 24 : 32;
const hands = it => twoH(it) && it.w.kind === 'melee' ? '<br><small>Two hands, no shield</small>' : '';
const over = p => p ? '<small>over ' + H(p.n) + '</small>' : '<small>over nothing</small>';
const pct = v => Math.round(v * 100) + '%', whole = v => Math.round(v).toLocaleString('en-US');
const setCost = set => GS.reduce((a, s) => a + (set[s] && s !== 'ammo' ? worth(set[s].id) : 0), 0);
const GSTY = {melee: ['Melee gear', 'Weapons and metal armour', 'Strike'], ranged: ['Ranged gear', 'Bows, arrows and leather', 'Aim'], magic: ['Magic gear', 'Staffs, robes and spells', 'Cast']};
const GTOP = {melee: ['starmetal_dagger', 'starmetal_warhammer', 'starmetal_chestplate', 'garnet_amulet'], ranged: ['ironwood_bow', 'starmetal_arrow', 'cinder_leather_body', 'harpy_cloak'], magic: ['ironwood_staff', 'ember_robe', 'ember_hat', 'ember_glyph']};
const gearTiles = () => '<div class="tiles">' + Object.keys(GSTY).map(k => '<a class="tile" href="#gear-' + k + '"><b>' + GSTY[k][0] + '</b><span class="row">' + GTOP[k].filter(i => I[i]).map(i => ico(i, opts.window ? 30 : 44)).join('') + '</span><small>' + GSTY[k][1] + '</small></a>').join('') + '</div>';
// the levels where a style's best gear changes, from the item list
function stops(st) {
  const own = {melee: ['melee', 'defence'], ranged: ['ranged'], magic: ['magic']}[st], s = new Set([1]);
  for (const i of D.items) if (i.cs && !i.later && i.wear && own.includes(i.wear.skill) && slotOf(i) in GN && !(i.w && i.w.kind !== 'arrow' && i.w.kind !== KINDW[st])) s.add(i.wear.level);
  let was = ''; return [...s].sort((a, b) => a - b).filter(l => { const L = same(l), k = [bestSet(st, L), bestSet(st, L, i => !rare(i))].map(x => GS.map(q => x[q] ? x[q].id : '').join()).join(); if (k === was) return false; was = k; return true; });
}
// worked out once for each minute of the server's clock, since prices decide what counts as dear
let kept = {}, keptT = -1; const once = (k, f) => { const s = opts.server && opts.server(), t = s ? s.state().t : 0; if (t !== keptT) { kept = {}; keptT = t; } return kept[k] || (kept[k] = f()); };
const outfitAt = (st, l) => once(st + l, () => outfit(st, same(l)));
const myLevels = () => { const L = opts.levels && opts.levels(); return L && L.melee ? L : null; };

function gearView() {
  const rows = [1, 15, 30, 50, 62, 70].map(l => '<tr>' + td(l, 1) + Object.keys(GSTY).map(st => { const o = outfitAt(st, l), f = fight(st, o.less, o.L, o.F); return td(whole(f.even), 1) + td(short(setCost(o.less)), 1); }).join('') + '</tr>');
  return '<div class="panel"><h1>Gear progression</h1><p class="lead">The best piece for every slot as you level up, how much each one changes, and what it costs.</p>' + gearTiles() +
    '<h2>A full set at each level</h2><p>Damage a minute and the cost of a whole set, without rare drops or very dear pieces. Arrows and glyphs cost extra as you fight.</p>' +
    tbl(['>Level', '>Melee', '>Set', '>Ranged', '>Set', '>Magic', '>Set'], rows) + '<p class="dim">' + priceNote() + '</p>' + measured() + '</div>';
}
function measured(st) {
  return '<h2>How this is measured</h2><p>Against an average of the three ordinary monsters nearest your level, with all your combat skills at that level' + (st ? ' and the ' + GSTY[st][2] + ' stance' : ' and the first stance of each style') + '. Bosses, spell casters and weaknesses are left out.</p>' +
    '<p>The game rounds your max hit down to a whole number. Damage here averages that out over the levels, so a small piece may only show once your next max hit arrives.</p>';
}
function gearPage(st, at) {
  const mine = at === 'me' && myLevels(), pick = mine ? 0 : Math.min(D.cap, Math.max(1, parseInt(at, 10) || 30)), L = mine || same(pick), o = mine ? outfit(st, L) : outfitAt(st, pick), {l, F, best, less, one} = o, all = once('stops-' + st, () => stops(st));
  const chip = (h, t, on) => '<a href="#gear-' + st + '-' + h + '"' + (on ? ' class="on" aria-current="true"' : '') + '>' + t + '</a>';
  const now = pick && all.filter(x => x <= pick).pop(), two = twoH(less.weapon);
  let h = '<div class="crumbs"><a href="#gear">Gear</a></div><h1>' + GSTY[st][0] + '</h1><div class="filters">' + Object.keys(GSTY).map(k => '<a href="#gear-' + k + (at ? '-' + H(at) : '') + '"' + (k === st ? ' class="on"' : '') + '>' + STYLE[k] + '</a>').join('') + '</div>' +
    '<p>Pick your level. These are the levels where something better opens up.</p><div class="filters lvls">' + (myLevels() ? chip('me', 'My levels', mine) : '') + all.map(x => chip(x, x, x === now)).join('') + '</div>';
  const fb = fight(st, best, L, F), fl = fight(st, less, L, F), line = (n, s, f) => '<tr>' + td('<b>' + n + '</b>') + td(f.max, 1) + td(pct(f.hit), 1) + td(whole(f.even), 1) + td(f.taken < 9.95 ? f.taken.toFixed(1) : whole(f.taken), 1) + td(short(setCost(s)), 1) + '</tr>', differ = GS.some(s => (best[s] || 0) !== (less[s] || 0));
  h += '<h2>Best at ' + (mine ? STYLE[st] + ' ' + l + ', Defence ' + L.defence : 'level ' + pick) + '</h2>' + tbl(['Whole set', '>Max hit', '>You hit', '>Damage a minute', '>Damage taken a minute', '>Cost'], [line('Best there is', best, fb)].concat(differ ? [line('For less', less, fl)] : []), 'tight') +
    '<p class="dim">Against ' + F.map(m => '<a href="#m-' + hid(m.id) + '">' + H(m.n) + '</a> (' + m.lv + ')').join(', ') + '.' + (differ ? ' “For less” has no rare drops and nothing over ' + (1500 * l).toLocaleString('en-US') + ' coins.' : '') + '</p>';
  if (st === 'ranged' && less.ammo) h += '<p>About ' + whole(1440 * (TUNE().arrowBreakChance || .25)) + ' arrows break in an hour of steady shooting: ' + short(1440 * (TUNE().arrowBreakChance || .25) * worth(less.ammo.id)) + ' coins of ' + H(low(less.ammo.n)) + 's.</p>';
  const rowsOf = slot => {
    if (slot === 'shield' && st !== 'melee' || slot === 'ammo' && st !== 'ranged') return [];
    const b = best[slot], c = slot === 'shield' ? one.shield : less[slot], out = [];
    const r = (it, was, tag, name, top) => { const g = gain(o, slot, it, was, top); return '<tr>' + td(name) + td(il(it.id, isz()) + (tag ? ' <span class="tag">' + tag + '</span>' : '') + hands(it) + (whence(it) ? '<br>' + whence(it) : '')) + td(g1(g.d, 1) + '<br>' + over(was), 1) + gt(g) + td(gprice(it.id), 1) + '</tr>'; };
    const nm = '<b>' + GN[slot] + '</b>';
    if (slot === 'shield' && twoH(best.weapon) && c) return [r(c, before(o, slot, c), 'With one hand', nm)];
    if (b) out.push(r(b, c && c !== b ? c : before(o, slot, b), '', nm, c && c !== b ? best : null));
    if (c && c !== b) out.push(r(c, before(o, slot, c), slot === 'shield' && two ? 'For less, with one hand' : 'For less', b ? '' : nm));
    return out.length ? out : ['<tr>' + td(nm) + td('<small>Nothing for this level yet</small>') + td('') + td('') + td('') + '</tr>'];
  };
  h += '<h2>Slot by slot</h2>' + tbl(['Slot', 'Best piece', '>Damage', '>Damage taken', '>Price'], GS.flatMap(rowsOf)) +
    '<p class="dim">' + (st === 'melee' ? 'Weapons, jewellery and cloaks are picked for damage. Armour, and the choice between two hands and a shield, go by the best mix: 1% less damage taken counts the same as 1% more damage.' : 'Every piece is picked for damage first, and for protection when the damage is the same.') + ' Amulets and rings need no level. ' + priceNote() + '</p>';
  // the upgrades that give the most for each coin
  const buy = GS.filter(s => less[s] && s !== 'ammo').map(s => { const it = less[s], was = before(o, s, it), g = gain(o, s, it, was); return {it, was, g, v: g.d - (st === 'melee' ? g.t : 0)}; }).filter(x => x.v >= .01).sort((a, b) => b.v / worth(b.it.id) - a.v / worth(a.it.id)).slice(0, 5);
  if (buy.length) h += '<h2>Most for your coins</h2><p>What to buy first at this level, best value on top' + (st === 'melee' ? ', counting damage and protection' : '') + '.</p>' + tbl(['Piece', '>Damage', '>Damage taken', '>Price'], buy.map(x => '<tr>' + td(il(x.it.id, isz()) + hands(x.it)) + td(g1(x.g.d, 1) + '<br>' + over(x.was), 1) + gt(x.g) + td(gprice(x.it.id), 1) + '</tr>'));
  if (st === 'melee') h += weaponKinds(o);
  if (st !== 'ranged') h += byMonster(o);
  if (st === 'magic') h += spellSteps();
  return '<div class="panel">' + h + ladder(st) + comingLater(st) + measured(st) + '</div>';
}
const ofType = (o, ty) => { const f = i => o.common(i) && !dear(i, o.l) && (slotOf(i) !== 'weapon' || i.w.type === ty), s = bestSet(o.st, o.L, f); return s.weapon ? s : null; };
function weaponKinds(o) {
  const L = Object.keys(WT).map(ty => [ty, ofType(o, ty)]).filter(x => x[1]).map(([ty, s]) => [ty, s, fight('melee', s, o.L, o.F)]).sort((a, b) => b[2].even - a[2].even);
  return '<h2>Which kind of weapon</h2><p>The best of each kind, without rare drops, against a monster with no weakness. Warhammers need both hands, so you go without a shield.</p>' + tbl(['Kind', 'Weapon', '>Swings every', '>Max hit', '>Damage a minute', '>Damage taken a minute'], L.map(([ty, s, f]) => '<tr>' + td('<b>' + WT[ty] + '</b>') + td(il(s.weapon.id, 28) + (twoH(s.weapon) ? ' <small>two hands</small>' : ' <small>with a shield</small>')) + td((s.weapon.w.attackSeconds || 2.5) + ' s', 1) + td(f.max, 1) + td(whole(f.even), 1) + td(f.taken < 9.95 ? f.taken.toFixed(1) : whole(f.taken), 1) + '</tr>'));
}
function byMonster(o) {
  const {st, L, l} = o, near = D.monsters.filter(m => !m.shut && m.cb && Math.abs(m.lv - l) <= 12).sort((a, b) => Math.abs(a.lv - l) - Math.abs(b.lv - l) || a.lv - b.lv).slice(0, 8).sort((a, b) => a.lv - b.lv);
  if (!near.length) return '';
  const sets = st === 'melee' ? Object.keys(WT).map(ty => ofType(o, ty)).filter(Boolean).map(s => [s, null]) : combatSpells(L.magic).map(s => [o.less, s]);
  return '<h2>What to use on each monster</h2><p>' + (st === 'melee' ? 'A weakness makes you hit more often, and a resistance less often.' : 'A spell hits 25% harder on a monster weak to its element, and 25% less on one that resists it.') + ' Without rare drops.</p>' +
    tbl(['Monster', '>Lv', 'Weak to', 'Resists', st === 'melee' ? 'Best weapon' : 'Best spell', '>You hit', '>Max hit'], near.map(m => {
      const r = sets.map(([s, sp]) => [s, sp, fight(st, s, L, [m], true, sp)]).sort((a, b) => b[2].even - a[2].even)[0], c = m.cb, w = st === 'melee' ? [c.weakTo && WT[c.weakTo], c.resists && WT[c.resists]] : [c.elementWeak && el(c.elementWeak), c.elementResist && el(c.elementResist)];
      return '<tr>' + td(ml(m.id, 28) + (m.boss ? ' <span class="tag b">Boss</span>' : '')) + td(m.lv, 1) + td(w[0] || '–') + td(w[1] || '–') + td(st === 'melee' ? il(r[0].weapon.id, 28) : H(r[1].name)) + td(pct(r[2].hit), 1) + td(r[2].max, 1) + '</tr>'; }));
}
function spellSteps() {
  const list = combatSpells(D.cap);
  return '<h2>Spells</h2><p>A new spell is a bigger step than any robe. Each is measured at the level you learn it, against the spell before. Your staff saves some of the glyphs.</p>' + tbl(['>Level', 'Spell', '>Max hit', '>Damage', 'Each cast', '>Coins an hour'], list.map((s, i) => {
    const o = outfitAt('magic', s.lv), a = fight('magic', o.less, o.L, o.F, false, s), b = i ? fight('magic', o.less, o.L, o.F, false, list[i - 1]) : null, save = (o.less.weapon && o.less.weapon.save || 0) / 100;
    return '<tr>' + td(s.lv, 1) + td('<b>' + H(s.name) + '</b> ' + el(s.element)) + td(a.max, 1) + td(b ? g1(a.even / b.even - 1, 1) : '–', 1) + td(stack(s.cost, 24)) + td(short(1440 * (1 - save) * s.cost.reduce((q, [id, n]) => q + n * worth(id), 0)), 1) + '</tr>'; }));
}
const strength = i => Object.values(i.cs).reduce((a, b) => a + b, 0);
const LESS = 30; // jewellery and cloaks with no level are all measured here
function steps(st) { // every piece that is the best of its slot at some level, rare drops and ordinary ones
  const seen = {}; for (const s of GS) seen[s] = new Set();
  const add = (set, only) => { for (const s of GS) if (set[s] && (!only || s === only)) seen[s].add(set[s]); };
  for (const l of once('stops-' + st, () => stops(st))) { const L = same(l); add(bestSet(st, L)); add(bestSet(st, L, i => !rare(i))); add(outfitAt(st, l).less); if (st === 'melee') for (const f of [i => !twoH(i), i => !twoH(i) && !rare(i)]) add(bestSet(st, L, f), 'shield'); }
  const o = outfitAt(st, LESS); // pieces with no level: every one that beats all the cheaper ones
  for (const s of ['neck', 'ring', 'cape']) { let r = fight(st, put(o.less, s, null), o.L, o.F); for (const it of pieces(st, s, same(0))
    .sort((a, b) => worth(a.id) - worth(b.id) || strength(b) - strength(a))) { const x = fight(st, put(o.less, s, it), o.L, o.F); if (better(st, s, x, r)) { r = x; seen[s].add(it); } } }
  return seen;
}
function ladder(st) {
  const seen = once('steps-' + st, () => steps(st)); let h = '';
  for (const s of GS) {
    const list = [...seen[s]].sort((a, b) => (a.wear ? a.wear.level : 0) - (b.wear ? b.wear.level : 0) || worth(a.id) - worth(b.id)); if (!list.length) continue;
    let was = null; h += '<h3>' + GN[s] + '</h3>' + tbl(['>Level', 'Piece', '>Damage', '>Damage taken', '>Price'], list.map(it => {
      const o = outfitAt(st, it.wear ? it.wear.level : LESS), g = gain(o, s, it, was), r = '<tr' + (rare(it) ? ' class="urow"' : '') + '>' + td(it.wear ? it.wear.level : 'Any', 1) + td(il(it.id, isz()) + hands(it) + (whence(it) ? '<br>' + whence(it) : '')) + gd(g) + gt(g) + td(gprice(it.id), 1) + '</tr>';
      if (!rare(it)) was = it; return r; }));
  }
  return '<h2>Every upgrade, level 1 to ' + D.cap + '</h2><p>Each piece against the last one above it that isn’t a rare drop, at the level you can first wear it. “Any” needs no level and is measured at level ' + LESS + '.</p>' + h;
}
function comingLater(st) {
  const rows = D.items.filter(i => i.later && i.cs && i.slot && slotOf(i) in GN && !(slotOf(i) === 'weapon' && i.w.kind !== KINDW[st])).map(it => {
    const s = slotOf(it), o = outfitAt(st, it.wear ? it.wear.level : LESS), top = s === 'shield' ? o.one[s] : o.best[s], a = fight(st, put(o.best, s, it), o.L, o.F), b = fight(st, o.best, o.L, o.F);
    return !better(st, s, a, b) ? null : [it, '<tr>' + td(it.wear ? it.wear.level : 'Any', 1) + td(il(it.id, isz()) + '<br><small>' + GN[s] + (top ? ', over ' + H(top.n) : '') + '</small>') + td(g1(a.even / b.even - 1, 1), 1) + td(g1(a.taken / b.taken - 1, -1), 1) + td(H(it.later)) + '</tr>']; }).filter(Boolean).sort((a, b) => (a[0].wear ? a[0].wear.level : 0) - (b[0].wear ? b[0].wear.level : 0));
  return rows.length ? '<h2>Coming later</h2><p>Nobody can get these yet. They’ll beat the best piece you can have at that level.</p>' + tbl(['>Level', 'Piece', '>Damage', '>Damage taken', 'Waits for'], rows.map(r => r[1])) : '';
}
// for an item page: which gear pages it belongs on
function gearLinks(it) {
  if (!it.cs || !it.slot || it.held || !(slotOf(it) in GN) || !Object.keys(it.cs).length) return '';
  const k = slotOf(it) === 'weapon' ? [Object.keys(KINDW).find(s => KINDW[s] === it.w.kind)] : it.slot === 'ammo' ? ['ranged'] : it.wear ? [it.wear.skill === 'defence' || it.wear.skill === 'melee' ? 'melee' : it.wear.skill] : Object.keys(GSTY);
  return '<p>Where it fits as you level up: ' + k.filter(s => GSTY[s]).map(s => '<a href="#gear-' + s + (it.wear ? '-' + it.wear.level : '') + '">' + low(GSTY[s][0]) + '</a>').join(', ') + '.</p>';
}

/* ---------- XP calculator ---------- */
// What is typed in stays while the page or the game is open. cur and goal are XP; null means your own XP (in the game) and the next ten levels.
const XC = window.HollowmereWiki.calc || (window.HollowmereWiki.calc = {last: 'woodcutting', sort: 'fast', hours: 0, s: {}});
const XSORT = [['fast', 'Fastest'], ['coins', 'Best for coins'], ['level', 'By level']];
const xst = s => XC.s[s] || (XC.s[s] = {cur: null, goal: null, open: null, all: false, way: 0});
const lvAt = xp => { let l = 1; while (l < D.cap && xp >= D.xpTable[l]) l++; return l; }, xpAt = l => D.xpTable[Math.min(D.cap, Math.max(1, l)) - 1];
const ownXp = s => { const x = opts.xp && opts.xp(); return x && isFinite(x[s]) ? x[s] : null; };
const xcur = s => xst(s).cur ?? ownXp(s) ?? (s === 'vitality' ? xpAt(10) : 0); // Vitality starts at level 10
const xgoal = s => xst(s).goal ?? xpAt(Math.min(D.cap, Math.floor(lvAt(xcur(s)) / 10) * 10 + 10));
const upTo = v => Math.ceil(v - 1e-6), nn = v => Math.round(v).toLocaleString('en-US');
// the XP from one amount to another, split by the level it is earned at: [[level, XP], ...]
function bands(from, to) {
  const out = []; for (let l = lvAt(from), at = from; at < to; l++) { const end = l < D.cap ? Math.min(to, D.xpTable[l]) : to; if (end > at) out.push([l, end - at]); at = Math.max(at, end); }
  return out;
}
const span = t => { if (t == null) return '–'; const m = Math.max(1, Math.round(t * 60)); return m < 60 ? m + ' min' : m < 600 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : nn(m / 60) + ' h'; };
const days = t => { if (!XC.hours || t == null) return ''; const d = Math.ceil(t / XC.hours - 1e-9); return d + (d === 1 ? ' day' : ' days'); };
const noBucket = l => l.filter(x => !/^bucket/.test(x[0])); // you fill the same bucket again, so it costs nothing
const sum = l => noBucket(l).reduce((a, [id, q]) => a + worth(id) * q, 0), taxed = v => v * (1 - (D.economy.exchangeTax && D.economy.exchangeTax.rate || .01));

// Each way to train: {id, lv (level it opens), pic, name, each (XP), n (how many), hours, afk, buy and get ([item, amount]), loot (coins), note}
// n is exact, from the XP the game gives for one. Hours are estimates.
function wayAction(a, from, to) {
  const f = Math.max(from, xpAt(a.lv)), rem = to - f, o = a.out[0], q = o[1], each = a.xp;
  const loose = a.in.length > 0 && a.out.length === 1 && q > 1 && a.in.every(x => x[1] === q); // arrows: any number works, for its share of the XP
  const n = loose ? upTo(rem / (each / q)) : upTo(rem / each), rounds = loose ? n / q : n, node = isNode(a), bs = bands(f, to);
  let tries = 0, hours = 0, afk = 0; const eff = (a.act || a.xph) * a.sec / 3600 / each; // the game's balance figures leave some time for banking and walking
  for (const [l, x] of bs) {
    const part = rounds * x / rem, t = part / (1 - (a.burn && l < a.burn ? .4 * (a.burn - l) / Math.max(1, a.burn - a.lv) : 0)); tries += t;
    if (node) { const sp = gatherSpeed(a, l), k = b => Math.max(2, Math.round(b / sp)) / 2 / 3600 / eff; hours += t * k(a.sec * 2); afk += t * k(Math.round(a.sec * 3.5)); } else hours += t * a.sec / 3600 / eff;
  }
  const make = Math.ceil(tries - 1e-6), burnt = a.burn ? make - n : 0;
  return {id: a.id, lv: a.lv, pic: ico(o[0], isz() + 8), name: H(a.v) + ' ' + (node ? H((a.out.length > 1 && a.out.every(x => x[2]) ? 'gem rocks' : low(I[o[0]].n)).replace(/^raw /, '')) : H(low(I[o[0]].n))), each, n, hours, afk: node ? afk : null, rem,
    per: loose ? 'for ' + q : '', makes: !loose && q > 1 ? nn(n * q) + ' ' + H(low(I[o[0]].n)) : '',
    buy: a.in.map(([id, c]) => [id, loose ? n : c * (a.burn ? make : n)]),
    get: a.out.filter(x => x[2] == null || x[2] >= .01).map(([id, c, p]) => [id, (loose ? n : c * n) * (p == null ? 1 : p)]),
    note: (burnt > 0 ? 'About ' + nn(burnt) + ' of them burn on a range at these levels, which gives no XP. ' : ''), where: spotFor(a) || H(stn(a)), tool: a.tool ? H(cap(a.tool.replace(/_/g, ' '))) : '', pl: spotFor(a) ? [] : a.pl, item: o[0]};
}
// how much quicker you gather than the game's starting figure: the best hatchet or pickaxe for your level, and 0.6% for each level over the spot's
const gatherSpeed = (a, l) => (1 + Math.max(0, l - a.lv) * .006) * D.items.reduce((s, i) => i.speed && i.id.endsWith('_' + a.tool) && (i.wear ? i.wear.level : i.lv) <= l ? Math.max(s, i.speed) : s, 1);
// how many swings a kill takes on average: every hit is 0 up to your max, and the last one can't deal more than is left
function swingsFor(hp, p, max) { const e = [0]; let s = 0; for (let h = 1; h <= hp; h++) { e[h] = (1 + p / (max + 1) * s) / (p * max / (max + 1)); s += e[h]; if (h >= max) s -= e[h - max]; } return e[hp]; }
const xsets = {}, xset = (st, l) => xsets[st + l] || (xsets[st + l] = bestSet(st, same(l), i => !rare(i) && !dear(i, l)));
// the stances that train a skill: [style, stance, share of the damage XP]
function stancesFor(s) {
  const F = D.combatRules.formulas.stances, out = [];
  for (const st of ['melee', 'ranged', 'magic']) for (const x of s === 'vitality' ? F[st].slice(0, 1) : F[st]) if (s === 'vitality' || x.xp[s]) out.push([st, x, s === 'vitality' ? 1 : x.xp[s]]);
  return out.sort((a, b) => b[2] - a[2]);
}
const fightLv = (s, st, l) => s === st ? l : (myLevels() || {})[st] || l; // training Defence or Vitality, you hit with your own level in the style
function wayMonster(m, s, W, from, to) {
  const [st, x, share] = W, per = s === 'vitality' ? D.xpPerDamage[1] : D.xpPerDamage[0] * share, base = m.hp * per, rem = to - from, bs = bands(from, to), step = Math.ceil(bs.length / 5), use = {};
  let n = 0, hours = 0, casts = 0;
  for (let i = 0; i < bs.length; i += step) { // a few levels stand for all of them
    const part = bs.slice(i, i + step), xp = part.reduce((a, b) => a + b[1], 0), l = fightLv(s, st, part[part.length >> 1][0]), set = xset(st, l), L = same(l); L[st] = l + x.atk - ATK;
    const sp = st === 'magic' ? combatSpells(l).pop() : null, f = fight(st, set, L, [m], true, sp), sw = swingsFor(m.hp, f.hit, Math.max(1, f.max)), secs = st === 'melee' && set.weapon ? set.weapon.w.attackSeconds || 2.5 : 2.5;
    const each = base + (s === 'magic' ? sw * sp.xp : 0), k = xp / each; n += k; hours += k * (sw * secs + 6) / 3600; casts += k * sw; // 6 seconds to loot and walk to the next one
    if (sp) for (const [id, q] of sp.cost) use[id] = (use[id] || 0) + k * sw * q * (1 - (set.weapon && set.weapon.save || 0) / 100);
    if (st === 'ranged' && set.ammo) use[set.ammo.id] = (use[set.ammo.id] || 0) + k * sw * (TUNE().arrowBreakChance || .25);
  }
  const about = s === 'magic', kills = about ? Math.ceil(n) : upTo(rem / base), also = {};
  if (s !== 'vitality') also.vitality = kills * m.hp * D.xpPerDamage[1]; for (const k in x.xp) if (k !== s) also[k] = kills * m.hp * D.xpPerDamage[0] * x.xp[k];
  return {id: 'm-' + m.id, lv: m.lv, mon: true, boss: m.boss, pic: por(m.ic, isz() + 8), name: H(m.n), each: about ? rem / kills : base, about, n: kills, hours: m.boss ? null : hours, rem, also,
    buy: Object.entries(use).map(([id, q]) => [id, Math.ceil(q)]), get: [], loot: lootAvg(m) * kills, where: H(cap(m.where).replace(/\.$/, '')), link: '#m-' + hid(m.id),
    note: m.boss ? 'No time is given for a boss, since it depends on how you dodge. ' : ''};
}
function waysMagic(from, to) {
  const rem = to - from, s = opts.server && opts.server(), out = D.spells.filter(x => x.kind === 'teleport').map(x => { const f = Math.max(from, xpAt(x.lv)), n = upTo((to - f) / x.xp);
    return {id: 'sp-' + x.lv, lv: x.lv, pic: ico(x.cost[0][0], isz() + 8), name: H(x.name), each: x.xp, n, hours: null, rem: to - f, buy: x.cost.map(([id, q]) => [id, q * n]), get: [], where: 'Your spell list', note: ''}; });
  // the shrine: an item's value over 20, less above a million, rounded as the game does. The three cheapest for their XP right now
  const R = D.economy.shrine && [].concat(...[D.items.filter(i => i.trade && !i.later && !rare(i) && ['armour', 'weapon', 'jewellery', 'tool'].includes(i.t))].map(l => l.map(i => {
    const m = row(i.id); if (s && !(m && m.traded)) return null;
    const v = s ? s.shrineRef(m) : startP(i), raw = v <= 1e6 ? v / 20 : 5e4 * Math.sqrt(v / 1e6), xp = raw < 10 ? Math.round(raw * 10) / 10 : Math.round(raw); if (!xp) return null;
    return {i, xp, c: worth(i.id) / xp, day: m ? m.vol24.reduce((a, b) => a + b, 0) : null};
  }))).filter(Boolean).sort((a, b) => Math.round((a.c - b.c) * 10) || b.xp - a.xp).slice(0, 3);
  for (const r of R || []) { const n = upTo(rem / r.xp);
    out.push({id: 'burn-' + r.i.id, lv: 1, pic: ico(r.i.id, isz() + 8), name: 'Burn ' + H(low(r.i.n)), each: r.xp, n, hours: n * Math.max(2.4, r.xp / 5e5 * 3600) / 3600, rem, buy: [[r.i.id, n]], get: [], where: 'The Giving Flame, beside Mere Tower',
      note: r.day != null ? 'Players trade about ' + nn(r.day) + ' of these a day, so a big order takes time and raises the price. ' : ''}); }
  return out;
}
function waysFor(s, from, to) {
  const ok = a => a.s === s && a.xp && !a.off && a.out.length && !a.in.concat(a.out).some(x => I[x[0]] && I[x[0]].later), W = stancesFor(s), top = xpAt(D.cap);
  let list = D.actions.filter(ok).filter(a => Math.max(from, xpAt(a.lv)) < to).map(a => wayAction(a, from, to));
  if (s === 'magic') list = list.concat(waysMagic(from, to).filter(w => w.rem > 0));
  if (W.length) list = list.concat(D.monsters.filter(m => !m.shut && m.cb).map(m => wayMonster(m, s, W[xst(s).way] || W[0], from, to)));
  for (const w of list) { w.cost = sum(w.buy); w.back = taxed(sum(w.get)) + (w.loot || 0); w.net = w.back - w.cost; w.xph = w.hours ? w.rem / w.hours : null; }
  return {list, late: D.actions.filter(ok).filter(a => Math.max(from, xpAt(a.lv)) >= to && xpAt(a.lv) >= to && to < top).length};
}
const xorder = {fast: (a, b) => (b.xph || 0) - (a.xph || 0) || b.each - a.each, coins: (a, b) => b.net / b.rem - a.net / a.rem, level: (a, b) => a.lv - b.lv || a.each - b.each};
const sc = v => Math.round(v) === 0 ? '<span class="z">0</span>' : '<span class="' + (v > 0 ? 'up' : 'down') + '">' + (v > 0 ? '+' : '−') + kn(Math.abs(v)) + '</span>';
const kn = v => v >= 1e6 ? (v / 1e6).toFixed(v < 1e7 ? 2 : 1) + 'M' : num(v);
const eachT = w => (w.about ? 'about ' : '') + (w.each < 100 ? Math.round(w.each * 10) / 10 : Math.round(w.each * 4) / 4).toLocaleString('en-US') + ' XP ' + (w.per || (w.mon ? 'a kill' : 'each'));
function wayRow(w, s, tags, open) {
  const l = (list, sell) => '<span class="recipe">' + list.map(([id, q]) => il(id, 24) + '<span class="x">×' + num(q) + '</span>').join(' ') + '</span>';
  let h = '<tr class="xw' + (open ? ' on' : '') + '" data-way="' + w.id + '">' + '<td><button type="button" class="xm" data-way="' + w.id + '" aria-expanded="' + open + '">' + w.pic + '<span><b>' + w.name + '</b>' + (tags[w.id] || '') + '<small>' + (w.mon ? 'Level ' + w.lv + ', ' : w.lv > 1 ? 'Level ' + w.lv + ', ' : '') + eachT(w) + '</small></span></button></td>' +
    td('<b>' + (w.about ? '~' : '') + nn(w.n) + '</b>' + (w.makes ? '<br><small>makes ' + w.makes + '</small>' : ''), 1) +
    td(span(w.hours) + (w.afk ? '<br><small>AFK ' + span(w.afk) + '</small>' : '') + (days(w.hours) ? '<br><small>' + days(w.hours) + '</small>' : ''), 1) + td(sc(w.net), 1) + '</tr>';
  if (!open) return h;
  const also = Object.entries(w.also || {}).map(([k, v]) => nn(v) + ' ' + H(SK[k].n) + ' XP').join(' and ');
  return h + '<tr class="xd"><td colspan="4"><dl>' + (w.buy.length ? dd(w.mon ? 'You use about' : 'You need', l(w.buy) + '<small>' + (sum(w.buy) ? 'Costs ' + kn(w.cost) + ' coins to buy' : 'Free') + '</small>') : '') +
    (w.get.length ? dd('You get', l(w.get) + '<small>Sells for ' + kn(w.back) + ' coins after tax</small>') : '') + (w.loot ? dd('Loot', '<small>About ' + kn(w.loot) + ' coins, without rare drops</small>') : '') +
    dd('Speed', w.xph ? '<small>About ' + nn(w.xph) + ' XP an hour' + (w.afk ? ', or ' + nn(w.rem / w.afk) + ' AFK' : '') + '</small>' : '') + (also ? dd('Also gives', '<small>' + also + '</small>') : '') + (w.tool ? dd('Tool', '<small>' + w.tool + '</small>') : '') + dd('Where', '<small>' + w.where + (w.pl && w.pl.length ? ' (' + [...new Set(w.pl.map(p => rl(p[1])))].join(', ') + ')' : '') + '</small>') +
    '</dl>' + (w.note ? '<p>' + w.note + '</p>' : '') + (w.link || w.item ? '<p><a href="' + (w.link || '#i-' + hid(w.item)) + '">Open its page</a></p>' : '') + '</td></tr>';
}
function calcOut(s) {
  const st = xst(s), from = xcur(s), to = xgoal(s), l = lvAt(from), g = lvAt(to), left = to - from;
  if (left <= 0) return '<p class="note">' + (from >= xpAt(D.cap) && to <= xpAt(D.cap) ? 'You’ve reached level ' + D.cap + ', the top level.' : 'You already have that much. Pick a goal above ' + nn(Math.floor(from)) + ' XP.') + '</p>';
  const {list, late} = waysFor(s, from, to), W = stancesFor(s), fl = W.length ? fightLv(s, (W[st.way] || W[0])[0], l) : l, now = w => w.mon ? w.lv <= fl + 5 : w.lv <= l;
  const a = list.filter(now).sort(xorder[XC.sort]), b = list.filter(w => !now(w)).sort((x, y) => x.lv - y.lv || xorder.fast(x, y)), tags = {};
  const best = (o, t) => { const w = a.slice().sort(o)[0]; if (w && a.length > 1) tags[w.id] = (tags[w.id] || '') + ' <span class="tag n">' + t + '</span>'; };
  if (a.some(w => w.xph)) best(xorder.fast, 'Fastest'); best(xorder.coins, 'Best for coins');
  const open = st.open === null ? (a[0] || b[0] || {}).id : st.open, shown = st.all ? a : a.slice(0, 8), after = st.all ? b : b.slice(0, 6), more = a.length + b.length - shown.length - after.length, rows = x => x.map(w => wayRow(w, s, tags, w.id === open)).join('');
  const part = t => '<tr class="xh"><th colspan="4">' + t + '</th></tr>';
  const pctDone = g > l ? (from - xpAt(l)) / (xpAt(l + 1) - xpAt(l)) : (from - xpAt(l)) / (to - xpAt(l));
  return '<div class="xsum"><b>' + nn(Math.ceil(left)) + '</b> XP to go<small>Level ' + l + ' to ' + g + (l < D.cap ? '. Next level in ' + nn(Math.ceil(xpAt(l + 1) - from)) + ' XP' : '') + '</small></div>' +
    '<div class="xbar"><div class="seg">' + XSORT.map(([k, n]) => '<button type="button" data-xsort="' + k + '" aria-pressed="' + (k === XC.sort) + '">' + n + '</button>').join('') + '</div></div>' +
    '<div class="scroll"><table class="xt"><thead><tr><th>' + (W.length ? 'Fight' : 'Method') + '</th><th class="n">How many</th><th class="n">Time</th><th class="n">Coins</th></tr></thead><tbody>' +
    rows(shown) + (after.length ? part(W.length && after.some(w => w.mon) ? 'Tougher, or opens later' : 'Opens on the way, counted from its own level') + rows(after) : '') + '</tbody></table></div>' +
    (more > 0 ? '<p><button type="button" class="mapb" data-xall="1">Show ' + more + ' more</button></p>' : st.all ? '<p><button type="button" class="mapb" data-xall="0">Show fewer</button></p>' : '') +
    (late ? '<p class="dim">' + late + (late === 1 ? ' more method opens' : ' more methods open') + ' after your goal.</p>' : '') +
    '<p class="dim">“How many” comes from the exact XP the game gives' + (s === 'magic' && W.length ? ', except for fights, where each spell you cast adds some' : '') + '. Times are estimates' + (W.length ? ' for good ordinary gear at each level, and food is not counted' : isNodeSkill(s) ? ' with the best tool for your level' : ', with some time for banking') + '. Coins are what you’d gain or lose if you bought the materials and sold the results. ' + priceNote() + ' Buying a lot at once moves them.</p>';
}
const isNodeSkill = s => D.actions.some(a => a.s === s && isNode(a));
function calcForm(s) {
  const from = xcur(s), to = xgoal(s), l = lvAt(from), own = ownXp(s) !== null, st = xst(s), W = stancesFor(s), next = Math.min(...D.actions.filter(a => a.s === s && a.xp && !a.off && a.lv > l).map(a => a.lv));
  const f = (k, n, v) => '<label>' + n + '<input data-x="' + k + '" inputmode="numeric" autocomplete="off" maxlength="11" value="' + v + '"></label>', q = [];
  const chip = (lv, t) => { if (lv > l && lv <= D.cap && !q.some(x => x[0] === lv)) q.push([lv, t]); };
  chip(l + 1, 'Next level'); if (isFinite(next)) chip(next, 'Next unlock, ' + next); for (let x = 10; x <= D.cap; x += 10) chip(x, x);
  return '<div class="xform"><div role="group" aria-label="You have"><b>You have</b>' + f('cl', 'Level', l) + f('cx', 'XP', nn(Math.floor(from))) + (own && st.cur !== null ? '<button type="button" class="mapb" data-xown="1">Use mine</button>' : '') + '</div>' +
    '<div role="group" aria-label="You want"><b>You want</b>' + f('gl', 'Level', lvAt(to)) + f('gx', 'XP', nn(to)) + '</div><div role="group" aria-label="You play"><b>You play</b><label>Hours a day<input data-x="h" inputmode="decimal" autocomplete="off" maxlength="4" placeholder="Any" value="' + (XC.hours || '') + '"></label></div></div>' +
    '<div class="seg xq" id="xq">' + q.map(([lv, t]) => '<button type="button" data-xgoal="' + lv + '" aria-pressed="' + (xpAt(lv) === to) + '">' + t + '</button>').join('') + '</div>' +
    (W.length > 1 ? '<div class="seg xq">' + W.map(([m, x, share], i) => '<button type="button" data-xway="' + i + '" aria-pressed="' + (i === (st.way || 0)) + '">' + (s === 'vitality' ? STYLE[m] : STYLE[m] + ', ' + H(low(x.name)) + (share < 1 ? ' (half)' : '')) + '</button>').join('') + '</div>' : '');
}
// the best spot for a gathering method: a region that isn't above its level, then the shortest way to a bank; after it the other regions that have it
function spotFor(a) {
  const N = D.near || {}, k = a.st.slice(5), fits = r => RG[r] && RG[r].min <= a.lv ? 0 : 1, L = isNode(a) && N.gather && N.gather[k]; if (!L || !L.length) return '';
  const r = L.slice().sort((x, y) => fits(x.r) - fits(y.r) || x.s - y.s)[0], n = r.n || r.town, more = ((N.where || {})[k] || []).filter(x => x !== r.r).sort((x, y) => fits(x) - fits(y));
  return H(n) + (r.town && !n.startsWith(r.town) && !(RG[r.r] && RG[r.r].name === r.town) ? ', ' + H(r.town) : '') + ' (' + rl(r.r) + '), ' + r.s + (r.s === 1 ? ' tile' : ' tiles') + ' from a bank.' + (more.length ? ' Also in ' + more.map(rl).join(', ') + '.' : '');
}
const calcPage = s => '<div class="panel"><h1>XP calculator</h1><div class="filters">' + D.skills.map(x => '<a href="#calc-' + x.id + '"' + (x.id === s ? ' class="on" aria-current="true"' : '') + '>' + H(x.n) + '</a>').join('') + '</div><div id="xform">' + calcForm(s) + '</div><div id="xout">' + calcOut(s) + '</div><p><a href="#xp">See the whole XP table</a> or <a href="#skill-' + s + '">the ' + H(SK[s].n) + ' page</a>.</p></div>';
let xseen = null; const calcOn = () => /^calc(-|$)/.test(cur) && $('#xout') ? XC.last : null;
function drawCalc(form) { const s = calcOn(); if (!s) return; if (form) $('#xform').innerHTML = calcForm(s); $('#xout').innerHTML = calcOut(s); xseen = ownXp(s); }
function calcTyped(t) { // one box changed: set the XP it means, fill in the box beside it, leave the one being typed in alone
  const s = calcOn(), k = t.dataset.x, st = xst(s), v = t.value.replace(/[^\d.]/g, ''); if (!s) return;
  if (k === 'h') XC.hours = Math.min(24, parseFloat(v) || 0);
  else { if (!v) return; const lv = k[1] === 'l', x = lv ? xpAt(Math.floor(+v)) : Math.min(2e8, Math.floor(+v)), side = k[0] === 'c' ? 'cur' : 'goal';
    st[side] = x; st.open = null; const o = $('[data-x="' + k[0] + (lv ? 'x' : 'l') + '"]'); o.value = lv ? nn(x) : lvAt(x);
    if (side === 'cur' && st.goal === null) { $('[data-x="gl"]').value = lvAt(xgoal(s)); $('[data-x="gx"]').value = nn(xgoal(s)); } }
  drawCalc();
}
function calcClick(e) {
  const t = e.target.closest('[data-xsort],[data-xgoal],[data-xway],[data-xall],[data-xown],[data-way]'), s = calcOn(); if (!t || !s || e.target.closest('a')) return false;
  const d = t.dataset, st = xst(s); let form = false, back = Object.keys(d)[0];
  if (d.xsort) { XC.sort = d.xsort; st.open = null; } else if (d.xgoal) { st.goal = xpAt(+d.xgoal); st.open = null; form = true; } else if (d.xway) { st.way = +d.xway; st.open = null; form = true; }
  else if (d.xall) st.all = d.xall === '1'; else if (d.xown) { st.cur = null; form = true; }
  else { const on = $('.xw.on'); st.open = on && on.dataset.way === d.way ? '' : d.way; }
  const y = scroller().scrollTop; drawCalc(form); scroller().scrollTop = y;
  const f = back === 'way' ? $('.xm[data-way="' + d.way + '"]') : $('[data-' + back + '="' + d[back] + '"]'); if (f) f.focus({preventScroll: true}); return true;
}
function xpPage() {
  const third = Math.ceil(D.cap / 3), part = i => tbl(['>Level', '>Total XP', '>To the next'], D.xpTable.slice(i * third, (i + 1) * third).map((x, k) => { const l = i * third + k + 1; return '<tr>' + td('<b>' + l + '</b>', 1) + td(x.toLocaleString('en-US'), 1) + td(l < D.cap ? (D.xpTable[l] - x).toLocaleString('en-US') : '–', 1) + '</tr>'; }));
  return '<div class="panel"><div class="crumbs"><a href="#calc">XP calculator</a></div><h1>XP table</h1><p class="lead">Every skill uses this one table. Vitality starts at level 10, and the others at level 1.</p><p><a class="calc" href="#calc">Open the XP calculator</a></p><div class="xpt">' + [0, 1, 2].map(part).join('') + '</div></div>';
}

function home() {
  const bosses = D.monsters.filter(m => m.boss).sort((a, b) => a.lv - b.lv);
  let h = '<section class="hero"><div class="panel"><h1>The Hollowmere Wiki</h1><p>Every item, monster and shop in the game, each on its own page: what it does, where it comes from, what it drops and what it is worth.</p>' +
    '<div class="stats"><a href="#items"><b>' + D.items.length + '</b>items</a><a href="#monsters"><b>' + D.monsters.length + '</b>monsters</a><a href="#uniques"><b>' + D.items.filter(i => i.uniq).length + '</b>unique drops</a><a href="#shops"><b>' + D.shops.length + '</b>shops</a></div></div>' +
    '<div class="bosswall">' + bosses.map(m => '<a href="#m-' + hid(m.id) + '">' + por(m.ic, 96, 1) + '<br>' + H(m.n.replace(' (boss)', '')) + '<small>Boss · level ' + m.lv + '</small></a>').join('') + '</div></section>';
  h += '<h2>Gear progression</h2>' + gearTiles() + '<h2>Guides</h2>' + guideTiles() + '<h2>Dungeons</h2>' + dungeonTiles();
  h += '<h2>Items</h2><div class="tiles">' + Object.keys(TYPES).map(t => {
    const list = D.items.filter(i => i.t === t); if (!list.length) return '';
    const pick = list.slice().sort((a, b) => (b.lv || 0) - (a.lv || 0)).filter((x, i, arr) => i % Math.max(1, Math.floor(arr.length / 4)) === 0).slice(0, 4);
    return '<a class="tile" href="#items-' + t + '"><b>' + TYPES[t] + '</b><span class="row">' + pick.map(i => ico(i.id, opts.window ? 30 : 44)).join('') + '</span><small>' + list.length + ' items</small></a>';
  }).join('') + '</div>';
  h += '<h2>Monsters by region</h2><div class="tiles">' + D.regions.map(r => {
    const ms = D.monsters.filter(m => m.r === r.id).sort((a, b) => a.lv - b.lv).slice(0, 4);
    return '<a class="tile" href="#region-' + r.id + '"><b>' + H(r.name) + '</b><span class="row">' + ms.map(m => por(m.ic, opts.window ? 30 : 44)).join('') + '</span><small>Levels ' + r.min + ' to ' + r.max + '</small></a>';
  }).join('') + '</div>';
  return h;
}

/* ---------- routing ---------- */
function route(h) {
  const cut = h.indexOf('-'), k = cut < 0 ? h : h.slice(0, cut), rest = cut < 0 ? '' : h.slice(cut + 1);
  const key = rest.replace(/-/g, '_');
  let html, title = 'Hollowmere Wiki', nav = k;
  if (k === 'i' && I[key]) { html = itemPage(I[key]); title = I[key].n; nav = 'items'; }
  else if (k === 'm' && M[key]) { html = monsterPage(M[key]); title = M[key].n; nav = M[key].boss ? 'bosses' : 'monsters'; }
  else if (k === 'items') { html = itemsView(TYPES[rest] ? rest : ''); title = TYPES[rest] || 'Items'; }
  else if (k === 'gear') { const [st, at] = rest.split('-'), me = at || (myLevels() ? 'me' : ''); if (GSTY[st]) { html = gearPage(st, me); title = GSTY[st][0]; } else { html = gearView(); title = 'Gear progression'; } }
  else if (k === 'monsters') html = monstersView();
  else if (k === 'bosses') html = bossesView();
  else if (k === 'uniques') html = uniquesView();
  else if (k === 'shops') html = shopsView();
  else if (k === 'shop' && S[key]) { html = shopPage(S[key]); title = S[key].n; nav = 'shops'; }
  else if (k === 'skills') html = skillsView();
  else if (k === 'skill' && SK[rest]) { html = skillPage(SK[rest]); title = SK[rest].n; nav = 'skills'; }
  else if (k === 'calc') { if (SK[rest]) XC.last = rest; html = calcPage(XC.last); xseen = ownXp(XC.last); title = 'XP calculator'; }
  else if (k === 'xp') { html = xpPage(); title = 'XP table'; nav = 'calc'; }
  else if (k === 'regions') { html = regionsView(); title = 'World'; }
  else if (k === 'dungeon' && DG[rest]) { html = dungeonPage(DG[rest]); title = DG[rest].n; nav = 'regions'; }
  else if (k === 'guide' && GD[rest]) { html = guidePage(GD[rest]); title = GD[rest].n; nav = 'home'; }
  else if (k === 'combat') { html = combatView(); title = 'Combat'; }
  else if (k === 'economy') { html = economyView(); title = 'Economy'; }
  else if (k === 'region' && RG[rest]) { html = regionPage(RG[rest]); title = RG[rest].name; nav = 'regions'; }
  else { html = (h && h !== 'home' ? '<p class="note">That page was not found, so here is the front page.</p>' : '') + home(); nav = 'home'; }
  $('#main').innerHTML = html;
  box.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.n === nav));
  return title;
}

/* ---------- search ---------- */
let hits = [], sel = 0;
function find(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const out = [];
  for (const e of IDX) {
    const n = e.l; let s;
    if (n === q) s = 0; else if (n.startsWith(q)) s = 1; else if (n.includes(' ' + q)) s = 2; else if (n.includes(q)) s = 3; else continue;
    out.push([s, n.length, e]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 14).map(x => x[2]);
}
function showRes() {
  const r = $('#res');
  r.innerHTML = hits.map((e, i) => '<li><a href="' + e.h + '" class="' + (i === sel ? 'sel' : '') + '" data-i="' + i + '">' + e.ic + '<span>' + H(e.n) + '</span><span class="k">' + H(e.k) + '</span></a></li>').join('') ||
    ($('#q').value.trim() ? '<li class="dim" style="padding:8px">Nothing matches that yet.</li>' : '');
  r.classList.toggle('on', !!$('#q').value.trim());
}
function closeRes() { $('#res').classList.remove('on'); }

/* ---------- moving between pages ---------- */
const past = []; let cur = '';
const scroller = () => opts.window ? $('#view') : document.scrollingElement;
function go(h, y) { // h = a page name such as "i-oak-logs"
  h = String(h || 'home').replace(/^#/, '');
  if (!opts.window) { if (location.hash.slice(1) === h) show(h, y); else location.hash = h; return; }
  if (cur && h !== cur) past.push([cur, scroller().scrollTop]);
  show(h, y);
}
function show(h, y = 0) {
  cur = h; closeRes();
  const title = route(h);
  if (opts.window) { $('#back').disabled = !past.length; stamp(); } else document.title = title === 'Hollowmere Wiki' ? title : title + ' · Hollowmere Wiki';
  drawMarket(); scroller().scrollTop = y;
  if (opts.onPage) opts.onPage(h);
}
const redraw = () => show(cur, scroller().scrollTop);
function stamp() { const s = opts.server && opts.server(), e = $('#src'); if (e) e.innerHTML = s ? '<b>Live prices</b>' + H(s.clock()) : '<b>Starting prices</b>'; }

function boot(data) {
  D = data;
  const fill = (list, keys) => { for (const x of list) for (const k of keys) if (!x[k]) x[k] = []; };
  fill(D.actions, ['in', 'out', 'pl']); fill(D.monsters, ['always', 'table', 'uniq']); fill(D.items, ['made', 'used', 'sold', 'drop', 'sinks', 'rg']);
  fill(D.shops, ['sells']); fill(D.stations, ['pl']);
  for (const x of D.items) I[x.id] = x;
  for (const x of D.monsters) M[x.id] = x;
  for (const x of D.actions) A[x.id] = x;
  for (const x of D.shops) S[x.id] = x;
  for (const x of D.skills) SK[x.id] = x;
  for (const x of D.regions) RG[x.id] = x;
  for (const x of D.stations) ST[x.id] = x;
  for (const x of D.dungeons) DG[x.id] = x;
  for (const x of D.guides) GD[x.id] = x;
  IDX = [
    ...D.items.map(x => ({n: x.n, l: x.n.toLowerCase(), h: '#i-' + hid(x.id), k: (TYPES[x.t] || x.t).replace(/s$/, ''), ic: ico(x.id, 32)})),
    ...D.monsters.map(x => ({n: x.n, l: x.n.toLowerCase(), h: '#m-' + hid(x.id), k: (x.boss ? 'Boss' : 'Monster') + ' · lv ' + x.lv, ic: por(x.ic, 32)})),
    ...D.shops.map(x => ({n: x.n, l: (x.n + ' ' + (x.keeper || '') + ' ' + x.town).toLowerCase(), h: '#shop-' + hid(x.id), k: 'Shop · ' + x.town, ic: por(x.ic, 32)})),
    {n: 'Gear progression', l: 'gear progression best in slot bis', h: '#gear', k: 'Gear by level', ic: ico('garnet_amulet', 32)},
    ...Object.keys(GSTY).map(k => ({n: GSTY[k][0], l: (GSTY[k][0] + ' progression best in slot bis ' + GSTY[k][1]).toLowerCase(), h: '#gear-' + k, k: 'Gear by level', ic: ico(GTOP[k][0], 32)})),
    {n: 'XP calculator', l: 'xp calculator experience levels goal', h: '#calc', k: 'Skills', ic: ''}, {n: 'XP table', l: 'xp table chart experience levels', h: '#xp', k: 'Skills', ic: ''},
    ...D.skills.map(x => ({n: x.n, l: x.n.toLowerCase(), h: '#skill-' + x.id, k: 'Skill', ic: ''})),
    ...D.regions.map(x => ({n: x.name, l: x.name.toLowerCase(), h: '#region-' + x.id, k: 'Region', ic: ''})),
    ...D.dungeons.map(x => ({n: x.n, l: x.n.toLowerCase(), h: '#dungeon-' + x.id, k: 'Dungeon', ic: ''})),
    ...D.guides.map(x => ({n: x.n, l: (x.n + ' ' + x.sub).toLowerCase(), h: '#guide-' + x.id, k: 'Guide', ic: ico(x.ic[0], 32)})),
  ];
  if ($('#foot')) $('#foot').textContent = 'Built from the Hollowmere items list (' + D.date + '). ' + priceNote();
}

box.addEventListener('click', e => {
  if (!e.target.closest('.sbox')) closeRes();
  const b = e.target.closest('[data-sort]');
  if (b) { const k = b.dataset.sort; if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; } return redraw(); }
  const mp = e.target.closest('[data-map]'); if (mp) return opts.map(...mp.dataset.map.split(',').map(Number));
  const g = e.target.closest('[data-range]'); if (g) { range = +g.dataset.range; drawMarket(); const f = $('[data-range="' + range + '"]'); if (f) f.focus({ preventScroll: true }); return; }
  if (calcClick(e)) return;
  const a = e.target.closest('a[href^="#"]');
  if (a && !e.ctrlKey && !e.metaKey && (opts.window || a.closest('#res'))) { e.preventDefault(); go(a.getAttribute('href')); }
});
box.addEventListener('pointermove', hover); box.addEventListener('pointerleave', hover);
box.addEventListener('input', e => { if (e.target.dataset.x) calcTyped(e.target); });
box.addEventListener('change', e => { if (e.target.dataset.x) setTimeout(() => { const f = box.getRootNode().activeElement; if (calcOn() && !(f && f.dataset && f.dataset.x)) $('#xform').innerHTML = calcForm(calcOn()); }); });
$('#q').addEventListener('input', e => { hits = find(e.target.value); sel = 0; showRes(); });
$('#q').addEventListener('focus', e => { if (e.target.value.trim()) { hits = find(e.target.value); showRes(); } });
$('#q').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); showRes(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); showRes(); e.preventDefault(); }
  else if (e.key === 'Enter') { if (hits[sel]) { const h = hits[sel].h; e.target.value = ''; e.target.blur(); go(h); } e.preventDefault(); }
  else if (e.key === 'Escape' && $('#res').classList.contains('on')) { closeRes(); e.stopPropagation(); }
});
const onHash = () => show(decodeURIComponent(location.hash.slice(1)) || 'home');
const onKey = e => { if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); } };
if (opts.window) $('#back').addEventListener('click', () => { const p = past.pop(); if (p) show(p[0], p[1]); });
else { addEventListener('hashchange', onHash); addEventListener('keydown', onKey); }
let rw = 0; const onSize = () => { clearTimeout(rw); rw = setTimeout(drawMarket, 150); }; addEventListener('resize', onSize);

boot(opts.data);
if (opts.window) show(opts.start || 'home'); else onHash();
return {
  go, page: () => cur, gear: {outfit, fight, same, foes}, calc: {lvAt, bands, waysFor, waysMagic, stancesFor, gatherSpeed, swingsFor, xset}, // for tools/check-gear.mjs and check-calc.mjs
  // called now and then while the window is open: redraws the price part once the server has moved on a minute
  refresh() { const c = calcOn(), f = box.getRootNode().activeElement; if (c && xst(c).cur === null && ownXp(c) !== xseen && !(f && f.dataset && f.dataset.x)) { const y = scroller().scrollTop; drawCalc(true); scroller().scrollTop = y; }
    const s = opts.server && opts.server(); if (!s || s.state().t === mkT || box.querySelector('.tip:not([hidden])')) return; stamp(); if (mkItem) drawMarket(); },
  destroy() { removeEventListener('resize', onSize); removeEventListener('hashchange', onHash); removeEventListener('keydown', onKey); box.remove(); },
};
} };
