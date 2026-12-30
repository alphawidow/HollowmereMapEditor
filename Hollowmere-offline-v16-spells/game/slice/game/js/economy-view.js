// The server economy window: a live look at your own server's market, players, news and coins.
// It only reads the simulation (exchange/sim.js). Nothing in here steps it, trades, fires events or draws random
// numbers, so looking at it never changes what happens next. It refreshes when the server moves on a minute.
// One entry function: mountEconomyView(), called once at start-up after the Exchange is ready.
import { save } from './state.js';
import { H, cheb } from './hub.js';
import { P, setAction, faceTile } from './game.js';
import { DATA, lvOf } from './data.js';
import { SKILLS } from './state.js';
import { skillsOf, shareOf, sheet } from './players.js';
import { levels } from './market-depth.js';
import * as V from './view.js';
import { buildingAt } from './view.js';

const SIM = window.SIM;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = (a) => a.reduce((x, y) => x + y, 0);
// Same coin numbers as the Trading Post, with billions added for the whole-server totals
const fmt = (n) => (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : SIM.fmt(n));
const fmtP = (n) => SIM.fmtP(n);
const shopPrice = (id) => Math.min(...DATA.shops.flatMap((s) => s.sells.filter((x) => x[0] === id).map((x) => x[1])), Infinity) % Infinity || 0; // the cheapest shop, 0 if none sells it
const qtyN = (n) => (n >= 1e7 ? Math.floor(n / 1e6) + 'M' : n >= 1e5 ? Math.floor(n / 1e3) + 'K' : Math.round(n).toLocaleString('en-US'));
const plural = (n, w) => n.toLocaleString('en-US') + ' ' + w + (n === 1 ? '' : 's');

const TABS = [['market', 'Market', 'gold_bar'], ['players', 'Players', 'steel_sword'], ['scores', 'Highscores', 'warden_crown'], ['news', 'News', 'lucky_coin'], ['coins', 'Coins', 'coins'], ['server', 'Server', 'travel_glyph']];
const LISTS = [['up', 'Rising'], ['down', 'Falling'], ['busy', 'Most traded'], ['dear', 'Priciest'], ['all', 'All']];
const SORTS = [['rich', 'Richest'], ['flip', 'Best flippers'], ['drops', 'Rare drops'], ['online', 'Online now']];
const RANGES = [[60, '1h'], [720, '12h'], [1440, '24h'], [10080, '7d'], [43200, '30d']];
const RANGE_NAME = { 60: 'the last hour', 720: 'the last 12 hours', 1440: 'the last 24 hours', 10080: 'the last 7 days', 43200: 'the last 30 days' };
const SKILL_ICON = { all: 'lucky_coin', woodcutting: 'steel_hatchet', mining: 'bronze_pickaxe', fishing: 'trout', smithing: 'cobalt_bar', cooking: 'meat_pie', fletching: 'headless_arrow', crafting: 'wool_ball', melee: 'steel_sword', ranged: 'oak_bow', defence: 'steel_shield', magic: 'travel_glyph', vitality: 'bread', combat: 'steel_helm' };
const BOARDS = ['all', 'combat', ...SKILLS], boardName = (k) => (k === 'all' ? 'Overall' : k === 'combat' ? 'Combat level' : k[0].toUpperCase() + k.slice(1));
const STYLE_ICON = { gatherer: 'steel_hatchet', crafter: 'wool_ball', fighter: 'steel_sword', allround: 'bread', merchant: 'coins', runner: 'bucket' };

// what you were last looking at (kept until the page closes, never saved)
const W = { tab: 'market', list: 'up', find: '', item: null, range: 720, sort: 'rich', skill: 'all', player: 0, lastT: -1, moved: 0, down: false, base: null, server: null, timer: 0, walk: 0 };

const S = () => SIM.state();
const ready = () => !!(SIM && H.eco && H.eco.ready);
const isOpen = () => H.ui.openWin === 'economy';
const live = () => { const s = S(); return s.agents.filter((a) => a.quit < 0 && a.join <= s.t); };
// Items nobody can get yet (sim.js has the list) stay out of this window until their place opens. Players may have won one: that isn't shown either.
const shown = (id) => !SIM.hidden(id);
let veiled = null; const clean = (text) => { if (!veiled) veiled = SIM.IT.filter((it) => SIM.hidden(it.id)).map((it) => it.n); return !veiled.some((n) => text.includes(n)); };
const itemOf = (id) => S().items[SIM.IX[id]];
const skills = (a) => skillsOf(a, SIM.SK), total = (a) => skills(a).total;
const day = (t) => SIM.clock(t).replace(/^Day (\d+), /, (m, d) => (SIM.clock().startsWith('Day ' + d + ',') ? 'Today ' : 'Day ' + d + ', '));

// a few rare drops have no picture of their own yet: borrow the one the Exchange mockup used
function ico(id) {
  const h = H.ui.ico(id); if (id === 'coins' || h.includes('--c')) return h;
  const c = [...SIM.CHASE, ...SIM.WELL].find((x) => x.id === id);
  return c ? '<span style="filter:' + c.fx + '">' + H.ui.ico(c.icon) + '</span>' : h;
}

// ---------- numbers
const now = (m) => SIM.price(m);
const v24 = (m) => { let v = 0; for (const x of m.vol24) v += x; return v; };
const hourPrice = (m, ago) => { const h = Math.floor(S().t / 60) - ago; return h < 0 ? NaN : m.hH[h % m.hH.length]; };
// change since this time yesterday, or since the item's first trade if that was later
function dayChange(m) {
  if (!m.traded) return null;
  for (let ago = 24; ago >= 1; ago--) { const p = hourPrice(m, ago); if (p > 0) return { c: now(m) / p - 1, ago }; }
  return null;
}
const pct = (c) => (c >= 0 ? '+' : '−') + (Math.abs(c) >= 0.0995 ? Math.round(Math.abs(c) * 100) : (Math.abs(c) * 100).toFixed(1)) + '%';
const arrow = (c) => (Math.abs(c) < 0.0005 ? '<small>no change</small>' : '<small class="' + (c > 0 ? 'up' : 'down') + '">' + (c > 0 ? '▲ ' : '▼ ') + pct(c) + '</small>');

// ---------- frame
const seg = (key, list, on) => '<div class="seg">' + list.map(([k, n]) => '<button data-ecv-' + key + '="' + k + '" aria-pressed="' + (k === on) + '">' + n + '</button>').join('') + '</div>';
function html() {
  return '<div class="ecv-top ecv"><div class="btabs ecv-tabs">' + TABS.map(([k, n, i]) => '<button data-ecv-tab="' + k + '" aria-pressed="' + (W.tab === k) + '">' + ico(i) + n + '</button>').join('') + '</div><div class="ecv-now" data-ecv-part="now">' + nowHTML() + '</div></div>'
    + '<div class="ecv-body ecv">' + BODY[W.tab]() + '</div>';
}
function nowHTML() { const st = SIM.serverStats(); return '<b>' + SIM.clock() + '</b>' + st.online + ' of ' + st.live + ' online<div class="seg ecv-keep"><span>Hardcore:</span>' + [1, 3, 6].map((h) => '<button data-ecv-more="' + h + '" title="Keep the hardcore players on for ' + h + ' more hour' + (h > 1 ? 's' : '') + '. Any who have logged off come back.">+' + h + ' h</button>').join('') + '</div>'; }
const BODY = {
  market: () => '<div class="ecv-bar"><input class="ecv-find" id="ecvfind" type="search" placeholder="Look up an item" aria-label="Look up an item" autocomplete="off" value="' + esc(W.find) + '">' + seg('list', LISTS, W.find ? '' : W.list) + '</div><div class="ecv-cols ecv-market"><div class="ecv-scroll" data-ecv-part="items">' + itemsHTML() + '</div><div class="ecv-scroll" data-ecv-part="detail">' + detailHTML() + '</div></div>',
  players: () => (W.player && agent(W.player) ? '<div class="ecv-bar"><button class="btn small" data-ecv-back>Back</button><h4 style="margin:0;font-size:19px">' + esc(agent(W.player).name) + '</h4></div><div class="ecv-cols ecv-profile" data-ecv-part="profile">' + profileHTML() + '</div>'
    : '<div class="ecv-bar">' + seg('sort', SORTS, W.sort) + '</div>' + '<div class="ecv-scroll" style="flex:1" data-ecv-part="players">' + playersHTML() + '</div>'),
  scores: () => '<div class="ecv-cols ecv-scores"><div class="ecv-scroll" data-ecv-part="skills">' + skillsHTML() + '</div><div class="ecv-table"><div class="ecv-hsrow ecv-hshead"><span class="r">Rank</span><span>Name</span><span class="r">Level</span><span class="r">XP</span></div><div class="ecv-scroll" data-ecv-part="ranks">' + ranksHTML() + '</div><div data-ecv-part="me">' + meHTML() + '</div></div></div>',
  news: () => '<div class="ecv-cols ecv-newscols"><div class="ecv-scroll" data-ecv-part="news">' + newsHTML() + '</div><div class="ecv-scroll" data-ecv-part="trades">' + tradesHTML() + '</div></div>',
  coins: () => '<div class="ecv-body" data-ecv-part="coins">' + coinsHTML() + '</div>',
  server: () => '<div class="ecv-body" data-ecv-part="server">' + serverHTML() + '</div>',
};
const PART = { now: nowHTML, items: itemsHTML, detail: detailHTML, profile: profileHTML, players: playersHTML, skills: skillsHTML, ranks: ranksHTML, me: meHTML, news: newsHTML, trades: tradesHTML, coins: coinsHTML, server: serverHTML };

// ---------- market
function itemsHTML() {
  const q = W.find.trim().toLowerCase(), all = S().items.filter((m) => shown(m.it.id)).map((m) => ({ m, d: dayChange(m), v: v24(m) }));
  let l;
  if (q) l = all.filter((x) => x.m.it.n.toLowerCase().includes(q));
  else if (W.list === 'up') l = all.filter((x) => x.d && x.d.c > 0.0005 && x.v >= 1).sort((a, b) => b.d.c - a.d.c).slice(0, 40);
  else if (W.list === 'down') l = all.filter((x) => x.d && x.d.c < -0.0005 && x.v >= 1).sort((a, b) => a.d.c - b.d.c).slice(0, 40);
  else if (W.list === 'busy') l = all.filter((x) => x.v >= 1).sort((a, b) => b.v - a.v).slice(0, 40);
  else if (W.list === 'dear') l = all.filter((x) => x.m.traded).sort((a, b) => now(b.m) - now(a.m)).slice(0, 40);
  else l = all.sort((a, b) => a.m.it.n.localeCompare(b.m.it.n));
  if ((!W.item || SIM.IX[W.item] === undefined || !shown(W.item)) && l.length) W.item = l[0].m.it.id;
  if (!l.length) return '<p class="ecv-none">' + (q ? 'No item by that name.' : 'Nothing here yet today.') + '</p>';
  return l.map(({ m, d, v }) => '<button class="ecv-row ecv-item" data-ecv-item="' + m.it.id + '" aria-pressed="' + (m.it.id === W.item) + '">' + ico(m.it.id) + '<span>' + esc(m.it.n) + '<small>' + (m.traded ? fmt(v) + ' traded today' : 'Not traded yet') + '</small></span><span class="r"><b>' + (m.traded ? fmtP(now(m)) : '') + '</b>' + (d ? arrow(d.c) : '') + '</span></button>').join('');
}
const source = (m, n) => (SIM.WELL.some((w) => w.id === m.it.id) ? '<b>Wishing well</b><span>is where it comes from</span>' : n || !m.traded ? '<b>' + plural(n, 'player') + '</b><span>can make or loot it</span>' : '<b>The crowd</b><span>makes or loots it</span>');
// who wants it and who has it: what would really trade at three prices, then offers by name (yours first)
function offersHTML(m, inf) {
  const mine = S().player.offers.filter((o) => o.item === m.i && o.state === 'active');
  const named = (list, side) => { // side: what these people are doing
    const by = {}; for (const x of list) if (x.q >= 1) { const o = by[x.who] || (by[x.who] = { ...x, q: 0 }); o.q += x.q; }
    const l = Object.values(by).sort((a, b) => (side === 'sell' ? a.p - b.p : b.p - a.p)).slice(0, 3);
    return mine.filter((o) => o.side === side).map((o) => '<p class="ecv-row ecv-offer me"><span>You</span><span class="num">' + qtyN(o.qty - o.done) + ' at ' + fmtP(o.price) + '</span></p>').join('')
      + l.map((x) => '<button class="ecv-row ecv-offer" data-ecv-player="' + x.who + '"><span>' + esc(x.name) + '</span><span class="num">' + qtyN(x.q) + ' at ' + fmtP(x.p) + '</span></button>').join('');
  };
  const col = (you, title, people, list, side) => '<div><h4>' + title + ' <small>' + people + '</small></h4><table><tr><th>Price each</th><th class="r">Now</th><th class="r">In an hour</th></tr>'
    + levels(SIM, m, you).map((x) => '<tr' + (x.going ? ' class="on" title="The going price"' : '') + '><td class="num">' + fmtP(x.price).replace(/\.0+$/, '') + '</td><td class="r num">' + qtyN(x.now) + '</td><td class="r num">' + (x.hour ? '~' + qtyN(x.hour) : '0') + '</td></tr>').join('') + '</table>' + named(list, side) + '</div>';
  return '<div class="ecv-offers">' + col('sell', 'Wanted', plural(m.users, 'player') + ' could use it', m.wants, 'buy') + col('buy', 'For sale', m.makers || !m.traded ? plural(inf.makers, 'player') + ' can get it' : 'from the crowd', m.listings, 'sell') + '</div>'
    + '<p class="ecv-note">Counts every trader: the players and the ' + SIM.CROWD + ' behind each one. The hour is an estimate. You can still buy ' + qtyN(Math.max(0, S().player.limitLeft(m.i))) + ' in these 4 hours.</p>';
}
function detailHTML() {
  if (!W.item || !itemOf(W.item)) return '';
  const m = itemOf(W.item), it = m.it, inf = SIM.itemInfo(m.i), d = dayChange(m), s = S();
  const h1 = m.h1[(((s.t - 60) % 720) + 720) % 720], c1 = m.traded && h1 > 0 ? now(m) / h1 - 1 : null;
  return '<div class="ecv-head">' + ico(it.id) + '<div><b>' + esc(it.n) + '</b><span class="dim">' + (it.lv > 1 ? 'Level ' + it.lv + ' ' : '') + esc(it.t) + '</span></div><div class="r">' + (m.traded ? '<b>' + fmtP(now(m)) + '</b>' + (c1 === null ? '' : '<span class="' + (c1 >= 0 ? 'up' : 'down') + '">' + pct(c1) + '</span> <span class="dim">this hour</span>') : '<b>No trades yet</b><span class="dim">Best guess ' + fmtP(m.P0) + '</span>') + '</div></div>' + offersHTML(m, inf)
    + '<div class="ecv-chartbar"><h4>Price</h4>' + seg('range', RANGES, W.range) + '</div>' + priceChart(m) + volumeChart(m)
    + '<div class="ecv-facts"><div><b>' + (d ? '<span class="' + (d.c >= 0 ? 'up' : 'down') + '" style="font-size:inherit">' + pct(d.c) + '</span>' : '-') + '</b><span>' + (d && d.ago < 24 ? 'since it first sold' : 'since yesterday') + '</span></div><div><b>' + fmt(inf.v24) + '</b><span>traded in 24 hours</span></div><div>' + source(m, inf.makers) + '</div>'
    + '<div><b>' + fmtP(m.P0) + '</b><span>opening day price</span></div><div><b>' + (shopPrice(m.it.id) ? fmtP(shopPrice(m.it.id)) : 'Not sold') + '</b><span>in shops</span></div><div><b>' + (m.floor ? fmtP(m.floor) : 'Nothing') + '</b><span>shops pay you</span></div></div>';
}

// ---------- charts: one line for the price, one strip of bars for how many traded each hour
const CW = 400, CH = 122, CL = 60, CR = 6, CT = 8, CB = 20; let series = null;
function priceChart(m) {
  let pts = m.traded ? SIM.history(m.i, W.range).filter((x) => x[1] > 0) : [];
  if (pts.length && pts[pts.length - 1][0] < S().t) pts.push([S().t, now(m)]);
  const step = Math.max(1, Math.ceil(pts.length / 180)); pts = pts.filter((x, i) => (pts.length - 1 - i) % step === 0);
  series = null; if (pts.length < 2) return '<div class="ecv-chart ecv-none">' + (m.traded ? 'Too new for a chart. Check back in a few minutes.' : 'Nobody has sold one on this server yet.') + '</div>';
  let lo = Infinity, hi = -Infinity; for (const p of pts) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
  const pad = Math.max((hi - lo) * 0.12, hi * 0.01), y0 = Math.max(0, lo - pad), y1 = hi + pad, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const X = (t) => CL + ((t - t0) / (t1 - t0)) * (CW - CL - CR), Y = (v) => CT + (1 - (v - y0) / (y1 - y0)) * (CH - CT - CB);
  series = { pts: pts.map((p) => [X(p[0]), Y(p[1]), p[0], p[1]]) };
  const grid = [lo, (lo + hi) / 2, hi].filter((v, i, a) => !i || Y(a[i - 1]) - Y(v) > 13).map((v) => '<line class="g" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text x="' + (CL - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + fmtP(v) + '</text>').join('');
  return '<div class="ecv-chart" data-ecv-chart><svg viewBox="0 0 ' + CW + ' ' + CH + '" role="img" aria-label="' + esc(m.it.n) + ' price over ' + RANGE_NAME[W.range] + ', from ' + fmtP(lo) + ' to ' + fmtP(hi) + '">' + grid
    + '<polyline class="l" points="' + series.pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/><text x="' + CL + '" y="' + (CH - 4) + '">' + day(t0) + '</text><text x="' + (CW - CR) + '" y="' + (CH - 4) + '" text-anchor="end">Now</text>'
    + '<g class="h" visibility="hidden"><line class="x" y1="' + CT + '" y2="' + (CH - CB) + '"/><circle r="5"/></g></svg><div class="ecv-tip" hidden></div></div>';
}
const VH = 34;
function volumeChart(m) {
  const h = Math.floor(S().t / 60), hrs = []; for (let k = 23; k >= 0; k--) hrs.push([(h - k) * 60, h - k > 0 ? m.vol24[(((h - k) % 24) + 24) % 24] : 0]);
  const top = Math.max(...hrs.map((x) => x[1])); if (!(top >= 1)) return '';
  const w = (CW - CL - CR) / 24;
  return '<div class="ecv-chart" data-ecv-vol><svg viewBox="0 0 ' + CW + ' ' + (VH + 6) + '" role="img" aria-label="Traded each hour over the last 24 hours, at most ' + fmt(top) + '"><text x="' + (CL - 6) + '" y="14" text-anchor="end">Traded</text><text x="' + (CL - 6) + '" y="28" text-anchor="end">each hour</text>'
    + hrs.map(([t, v], i) => { const bh = v > 0 ? Math.max(2, (v / top) * VH) : 0; return '<rect class="v" data-t="' + t + '" data-v="' + v + '" x="' + (CL + i * w + 1).toFixed(1) + '" width="' + (w - 2).toFixed(1) + '" y="' + (VH - bh + 2).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1.5"/>'; }).join('')
    + '<line class="g" x1="' + CL + '" x2="' + (CW - CR) + '" y1="' + (VH + 2.5) + '" y2="' + (VH + 2.5) + '"/></svg><div class="ecv-tip" hidden></div></div>';
}
function chartHover(e) {
  const box = e.target.closest && e.target.closest('[data-ecv-chart],[data-ecv-vol]');
  for (const b of document.querySelectorAll('.win.economy .ecv-chart')) if (b !== box) { const t = b.querySelector('.ecv-tip'), g = b.querySelector('.h'); if (t) t.hidden = true; if (g) g.setAttribute('visibility', 'hidden'); b.querySelectorAll('.v.on').forEach((x) => x.classList.remove('on')); }
  if (!box) return;
  const r = box.querySelector('svg').getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * CW, tip = box.querySelector('.ecv-tip');
  const show = (px, text) => { tip.innerHTML = text; tip.hidden = false; tip.style.left = Math.min(80, Math.max(20, (px / CW) * 100)) + '%'; };
  if (box.dataset.ecvVol !== undefined) {
    const bars = [...box.querySelectorAll('.v')], i = Math.floor(((x - CL) / (CW - CL - CR)) * 24), b = bars[Math.max(0, Math.min(23, i))];
    bars.forEach((q) => q.classList.toggle('on', q === b)); tip.style.top = '-24px';
    return show(+b.getAttribute('x'), '<b>' + fmt(+b.dataset.v) + '</b> in the hour to ' + (+b.dataset.t >= 0 ? day(+b.dataset.t) : ''));
  }
  if (!series) return;
  let best = series.pts[0]; for (const p of series.pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
  const g = box.querySelector('.h'); g.setAttribute('visibility', 'visible');
  const l = g.querySelector('line'); l.setAttribute('x1', best[0]); l.setAttribute('x2', best[0]); const c = g.querySelector('circle'); c.setAttribute('cx', best[0]); c.setAttribute('cy', best[1]);
  tip.style.top = best[1] < CH / 2 ? '58%' : '0'; show(best[0], '<b>' + fmtP(best[3]) + '</b> ' + day(best[2]));
}

// ---------- players
const agent = (id) => S().agents.find((a) => a.id === id && a.join <= S().t);
// The server only knows one Combat level. Show the level it meant in the weapon they fight with, as on the highscores.
const weaponLv = (a, text) => (a ? text.replace(/\b(Combat level (\d+)|level (\d+) Combat)\b/, (t, _, x, y) => { const w = a.sub === 'magic' ? 'magic' : a.sub === 'ranged' ? 'ranged' : 'melee', l = lvOf(shareOf(a, DATA.xp[(x || y) - 1])); return x ? boardName(w) + ' level ' + l : 'level ' + l + ' ' + boardName(w); }) : text);
const doing = (a) => (a.quit >= 0 ? 'Left the server' : a.online && a.act ? a.act.text : 'Offline. Plays ' + plural(a.hpd, 'hour') + ' a day');
function doingIcon(a) {
  const x = a.online && a.act; if (!x) return STYLE_ICON[a.style];
  if (x.act) return SIM.IT[x.act.outI[0][0]].id;
  return x.kind === 'flip' ? 'coins' : x.kind === 'run' ? 'bucket' : 'steel_sword';
}
function playersHTML() {
  let l = live(); const worth = new Map(l.map((a) => [a, SIM.worth(a)]));
  const by = {
    rich: () => l.sort((a, b) => worth.get(b) - worth.get(a)),
    flip: () => l.filter((a) => a.flipProfit > 0).sort((a, b) => b.flipProfit - a.flipProfit),
    drops: () => l.filter((a) => a.drops).sort((a, b) => b.drops - a.drops || worth.get(b) - worth.get(a)),
    online: () => l.filter((a) => a.online).sort((a, b) => worth.get(b) - worth.get(a)),
  };
  l = by[W.sort](); const n = l.length; l = l.slice(0, 100);
  if (!n) return '<p class="ecv-none">' + { flip: 'Nobody has made money from flipping or shop runs yet.', drops: 'Nobody has found a rare drop yet.', online: 'Everyone is offline right now.' }[W.sort] + '</p>';
  const mid = (a) => (W.sort === 'flip' ? ['+' + fmt(a.flipProfit), 'profit'] : W.sort === 'drops' ? [plural(a.drops, 'drop'), a.best && shown(a.best) ? SIM.IT[SIM.IX[a.best]].n : ''] : ['Total ' + total(a), 'Combat ' + skills(a).combat]);
  return l.map((a, i) => { const [m1, m2] = mid(a); return '<button class="ecv-row ecv-player' + (a.online ? '' : ' ecv-away') + '" data-ecv-player="' + a.id + '"><span class="rank">' + (i + 1) + '</span>' + ico(doingIcon(a)) + '<span><b>' + esc(a.name) + '</b> <span class="dim">' + SIM.STYLES[a.style] + '</span><small>' + esc(doing(a)) + '</small></span><span class="r">' + m1 + '<small title="' + esc(m2) + '">' + esc(m2) + '</small></span><span class="r"><b>' + fmt(worth.get(a)) + '</b><small>worth</small></span></button>'; }).join('') + (n > 100 ? '<p class="ecv-note">The first 100 of ' + n + '.</p>' : '');
}
// ---------- highscores: you and every player, by skill. 'all' goes by total level, 'combat' by combat level, then by XP.
const row = (k, you, id, name) => ({ you, id, name, k });
const xpOf = (a, b) => (b === 'all' ? SKILLS.reduce((t, s) => t + (a.k.xp[s] || 0), 0) : b === 'combat' ? a.k.fightXp : a.k.xp[b] || 0), lvAt = (a, b) => (b === 'all' ? a.k.total : b === 'combat' ? a.k.combat : a.k.lv[b]);
const isOn = (a, b) => (b === 'combat' ? a.k.fightXp >= 1 : xpOf(a, b) >= (b === 'vitality' ? DATA.xp[9] : 0) + 1); // everyone starts with some Vitality: it counts once they've fought
function ranked(b) { const l = [row(sheet(H.S.xp), true, 0, 'You'), ...live().map((a) => row(skills(a), false, a.id, a.name))].filter((a) => a.you || isOn(a, b)), x = new Map(l.map((a) => [a, xpOf(a, b)])), byLv = b === 'all' || b === 'combat'; return l.sort((p, q) => (byLv ? lvAt(q, b) - lvAt(p, b) : 0) || x.get(q) - x.get(p)); }
const scoreRow = (a, rank, b) => '<' + (a.you ? 'div' : 'button data-ecv-player="' + a.id + '"') + ' class="ecv-row ecv-hsrow' + (a.you ? ' me' : '') + '"><span class="r">' + (isOn(a, b) ? rank.toLocaleString('en-US') : '-') + '</span><span>' + esc(a.name) + '</span><span class="r">' + lvAt(a, b) + '</span><span class="r">' + Math.floor(xpOf(a, b)).toLocaleString('en-US') + '</span></' + (a.you ? 'div' : 'button') + '>';
function skillsHTML() {
  return BOARDS.map((k) => { const a = ranked(k)[0], on = isOn(a, k); return '<button class="ecv-row ecv-skill" data-ecv-skill="' + k + '" aria-pressed="' + (W.skill === k) + '">' + ico(SKILL_ICON[k]) + '<span>' + boardName(k) + '<small>' + (on ? esc(a.name) : 'Nobody yet') + '</small></span><b>' + (on ? lvAt(a, k) : '') + '</b></button>'; }).join('');
}
function ranksHTML() { return ranked(W.skill).slice(0, 100).map((a, i) => (a.you && !isOn(a, W.skill) ? '' : scoreRow(a, i + 1, W.skill))).join(''); }
function meHTML() { const l = ranked(W.skill), i = l.findIndex((a) => a.you); return '<div class="ecv-me">' + scoreRow(l[i], i + 1, W.skill) + '</div>'; }

function profileHTML() {
  const a = agent(W.player); if (!a) return '';
  const bank = Object.entries(a.bank).filter(([id, q]) => q >= 1 && shown(id)).map(([id, q]) => [id, q, q * now(itemOf(id))]).sort((x, y) => y[2] - x[2]);
  const top = Object.entries(a.earnBy).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 3), holds = Object.entries(a.holds);
  const worn = [...new Set([...Object.values(a.gear), ...Object.values(a.tools)])].filter((id) => SIM.IX[id] !== undefined);
  const cell = (id, n, tip) => '<button data-ecv-item="' + id + '" title="' + esc(tip) + '">' + ico(id) + (n ? '<b class="' + (n >= 1e5 ? 'big' : '') + '">' + qtyN(n) + '</b>' : '') + '</button>';
  return '<div class="ecv-scroll" data-ecv-sub="a"><h4>Doing now</h4><p>' + esc(doing(a)) + '</p><h4>About</h4><div class="ecv-kv"><span>Plays as</span><b>' + SIM.STYLES[a.style] + '</b><span>Worth</span><b>' + fmt(SIM.worth(a)) + '</b><span>Coins</span><b>' + fmt(a.coins) + '</b><span>Earning</span><b>' + fmt(a.rate) + ' an hour</b><span>Flipping profit</span><b>' + fmt(a.flipProfit) + '</b><span>Best drop</span><b>' + (a.best && shown(a.best) ? esc(SIM.IT[SIM.IX[a.best]].n) : 'None yet') + '</b><span>Joined</span><b>' + SIM.clock(a.join).split(',')[0] + '</b></div>'
    + '<h4>Skills <small>total ' + total(a) + ', combat ' + skills(a).combat + '</small></h4><div class="ecv-lv">' + SKILLS.map((k) => '<div title="' + boardName(k) + '">' + ico(SKILL_ICON[k]) + '<b>' + skills(a).lv[k] + '</b></div>').join('') + '</div>'
    + (top.length ? '<h4>Made most from</h4><div class="ecv-kv">' + top.map(([k, v]) => '<span style="color:inherit">' + esc(S().actStats[k] ? S().actStats[k].label : k) + '</span><b>' + fmt(v) + '</b>').join('') + '</div>' : '') + '</div>'
    + '<div class="ecv-scroll" data-ecv-sub="b"><h4>Bank <small>' + (bank.length ? fmt(sum(bank.map((x) => x[2]))) + ' of goods' : '') + '</small></h4>' + (bank.length ? '<div class="ecv-bank">' + bank.slice(0, 60).map(([id, q, v]) => cell(id, q, SIM.IT[SIM.IX[id]].n + ': ' + qtyN(q) + ', worth ' + fmt(v))).join('') + '</div>' : '<p class="dim">Nothing but coins.</p>')
    + (worn.length ? '<h4>Gear and tools</h4><div class="ecv-bank">' + worn.map((id) => cell(id, 0, SIM.IT[SIM.IX[id]].n)).join('') + '</div>' : '')
    + (holds.length ? '<h4>Waiting to resell</h4><div class="ecv-bank">' + holds.map(([id, h]) => cell(id, h.q, SIM.IT[SIM.IX[id]].n + ': bought at ' + fmtP(h.cost) + ' each')).join('') + '</div>' : '')
    + '<h4>What they\'ve been up to</h4><ul class="ecv-log">' + (a.log.some((x) => clean(x[1])) ? a.log.filter((x) => clean(x[1])).map(([t, x]) => '<li><time>' + day(t) + '</time> ' + esc(weaponLv(a, x)) + '</li>').join('') : '<li class="dim">Nothing notable yet.</li>') + '</ul></div>';
}

// ---------- news
const NEWS_ICON = { level: 'lucky_coin', event: 'steel_sword', flip: 'coins', first: 'lucky_coin', drop: 'lucky_coin' };
function newsHTML() {
  const l = S().news.filter((n) => !(n.item && !shown(n.item)));
  return '<h4>News</h4>' + (l.length ? l.slice(0, 60).map((n) => { const text = '<time>' + day(n.t) + '</time>' + esc(n.who ? weaponLv(agent(n.who), n.text) : n.text), pic = ico(n.item || NEWS_ICON[n.kind] || 'lucky_coin'); return '<div class="ecv-news">' + (n.item && SIM.IX[n.item] !== undefined ? '<button data-ecv-item="' + n.item + '" title="Look up ' + esc(SIM.IT[SIM.IX[n.item]].n) + '">' + pic + '</button>' : pic) + (n.who && agent(n.who) ? '<button data-ecv-player="' + n.who + '">' + text + '</button>' : '<div>' + text + '</div>') + '</div>'; }).join('') : '<p class="ecv-none">A quiet server so far. First to a high level, rare drops and big flips show up here.</p>');
}
function tradesHTML() {
  const l = S().feed.filter((f) => shown(f.item));
  return '<h4>Latest trades</h4>' + (l.length ? l.slice(0, 40).map((f) => '<button class="ecv-row ecv-trade" data-ecv-item="' + f.item + '">' + ico(f.item) + '<span>' + esc(f.name) + '<small>' + (f.side === 'sold' ? 'sold ' : 'bought ') + qtyN(f.q) + ' ' + esc(SIM.IT[SIM.IX[f.item]].n.toLowerCase()) + '</small></span><span class="r num">' + fmtP(f.p) + '<small>each</small></span></button>').join('') : '<p class="dim">No trades yet.</p>');
}

// ---------- coins
const IN = [['Monster coin drops', 'monsters'], ['Selling to shops', 'stores']];
const OUT = [['Wishing well', 'well'], ['House building', 'house'], ['1% Exchange tax', 'tax'], ['Boss entry fees', 'fees'], ['Cinder Pit trips', 'pit'], ['Cosmetics', 'cosmetics'], ['Masterwork gear', 'masterwork'], ['Gear repairs', 'repairs'], ['Death chest fees', 'death'], ['Buying from shops', 'shops']];
const coinVal = (c, k) => (c[k] || 0) - (k === 'well' ? c.wellBack || 0 : 0);
const flows = (c) => ({ i: sum(IN.map((r) => coinVal(c, r[1]))), o: sum(OUT.map((r) => coinVal(c, r[1]))) });
function coinsHTML() {
  const s = S(), c = s.coin, days = Math.max(1 / 24, (s.t - 480) / 1440), f = flows(c), base = W.base || { ...c }, b = flows(base), si = f.i - b.i, so = f.o - b.o;
  const top = Math.max(1, ...[...IN, ...OUT].map((r) => coinVal(c, r[1])));
  const row = ([n, k], cls) => { const v = coinVal(c, k); return '<div class="ecv-flow ' + cls + '"><span>' + n + '</span><b class="num">' + (v > 0 ? (cls === 'in' ? '+' : '−') : '') + fmt(v / days) + '</b><i' + (v > 0 ? '' : ' hidden') + ' style="width:' + Math.max(0.5, (v / top) * 100).toFixed(1) + '%"></i></div>'; };
  const outs = OUT.filter((r) => coinVal(c, r[1]) > 0).sort((x, y) => coinVal(c, y[1]) - coinVal(c, x[1]));
  const st = Object.values(s.actStats).filter((v) => v.hrs >= 3 && v.skill !== 'Trading').map((v) => ({ ...v, ph: v.earn / v.hrs })), net = (f.i - f.o) / days;
  let best = ''; for (const [lo, hi] of [[1, 19], [20, 39], [40, 59], [60, 70]]) { const r = st.filter((x) => x.lv >= lo && x.lv <= hi).sort((x, y) => y.ph - x.ph).filter((x, i, a) => a.findIndex((y) => y.label === x.label) === i).slice(0, 4); if (r.length) best += '<tr><th colspan="2">Levels ' + lo + ' to ' + hi + '</th></tr>' + r.map((x) => '<tr><td>' + esc(x.label) + '</td><td class="r num">' + fmt(x.ph) + '</td></tr>').join(''); }
  const sunk = Object.entries(s.sunk || {}).filter(([id]) => SIM.IX[id] !== undefined && shown(id)).map(([id, q]) => [id, q / days, (q / days) * now(itemOf(id))]).filter((x) => x[1] >= 1).sort((x, y) => y[2] - x[2]).slice(0, 6);
  return '<div class="ecv-tiles"><div><b class="up">+' + fmt(f.i / days) + '</b><span>coins made a day</span></div><div><b class="down">−' + fmt(f.o / days) + '</b><span>coins spent for good a day</span></div><div><b>' + (net >= 0 ? '+' : '−') + fmt(Math.abs(net)) + '</b><span>' + (net >= 0 ? 'left in the game a day' : 'fewer in the game a day') + '</span></div></div>'
    + '<div class="ecv-cols ecv-two"><div class="ecv-scroll" data-ecv-sub="a"><h4>Coming in <small>a day, on average</small></h4>' + IN.map((r) => row(r, 'in')).join('') + '<h4>Going out <small>a day, on average</small></h4>' + (outs.length ? outs.map((r) => row(r, 'out')).join('') : '<p class="dim">Nothing yet.</p>')
    + '<h4>Since you opened the game</h4><p><span class="up num">+' + fmt(si) + '</span> in, <span class="down num">−' + fmt(so) + '</span> out</p><p class="ecv-note">Players act once an hour, so this moves on the hour.</p></div>'
    + '<div class="ecv-scroll" data-ecv-sub="b"><h4>Best coins an hour</h4>' + (best ? '<table>' + best + '</table>' : '<p class="dim">Not enough play yet.</p>') + (sunk.length ? '<h4>Items used up for good <small>a day</small></h4><table>' + sunk.map(([id, q, v]) => '<tr><td class="i">' + ico(id) + '</td><td><button class="ecv-link" data-ecv-item="' + id + '">' + esc(SIM.IT[SIM.IX[id]].n) + '</button></td><td class="r num">' + qtyN(q) + '</td><td class="r dim">' + fmt(v) + '</td></tr>').join('') + '</table><p class="ecv-note">Burned at the shrine, lost in the Cinder Pit or used for masterwork.</p>' : '') + '</div></div>'
    + '<p class="ecv-note" style="text-align:center">The whole server, with the ' + SIM.CROWD + ' traders behind each player. Your own coins aren\'t counted.</p>';
}

// ---------- server
function serverHTML() {
  const s = S(), st = SIM.serverStats(), l = live(), n = {};
  for (const a of l) if (a.online && a.act) { const x = a.act, k = x.act ? SIM.SKN[x.act.s] : x.kind === 'flip' ? 'Flipping' : x.kind === 'run' ? 'Running shops' : x.kind === 'pit' ? 'In the Cinder Pit' : 'Fighting'; n[k] = (n[k] || 0) + 1; }
  const acts = Object.entries(n).sort((a, b) => b[1] - a[1]), top = acts.length ? acts[0][1] : 1, sold = s.items.filter((m) => shown(m.it.id)), traded = sold.filter((m) => m.traded).length;
  const chase = SIM.CHASE.filter((c) => shown(c.id)).map((c) => [c, s.chaseLog.filter((x) => x.item === c.id).length]), missing = s.items.filter((m) => !m.traded && m.it.lv >= 20 && !m.it.u).sort((a, b) => a.it.lv - b.it.lv).slice(0, 6);
  const full = Object.entries(s.spotLast).filter(([k, v]) => SIM.SPOT[k] && v.who).map(([k, v]) => [SIM.SPOT[k].name.replace(/_/g, ' '), v.who]).sort((a, b) => b[1] - a[1]).slice(0, 4), ev = s.events.filter((e) => s.t < e.end);
  return '<div class="ecv-tiles n5"><div><b>' + st.online + '</b><span>online now</span></div><div><b>' + st.live + '</b><span>players</span></div><div><b>' + fmt(st.crowd) + '</b><span>with the crowd</span></div><div><b>' + st.joined + '</b><span>joined, ' + st.quit + ' left</span></div><div><b>' + traded + '</b><span>of ' + sold.length + ' items traded</span></div></div>'
    + '<div class="ecv-cols ecv-two"><div class="ecv-scroll" data-ecv-sub="a">' + (ev.length ? '<h4>Happening now</h4>' + ev.map((e) => '<p>' + esc(e.name) + '</p>').join('') : '') + '<h4>What everyone\'s doing</h4>' + (acts.length ? acts.map(([k, v]) => '<div class="ecv-flow"><span>' + k + '</span><b class="num">' + v + '</b><i style="width:' + ((v / top) * 100).toFixed(1) + '%"></i></div>').join('') : '<p class="dim">Everyone is offline.</p>')
    + (full.length ? '<h4>Busiest rocks and trees</h4><table>' + full.map(([k, v]) => '<tr><td>' + esc(k[0].toUpperCase() + k.slice(1)) + '</td><td class="r">' + plural(v, 'player') + '</td></tr>').join('') + '</table>' : '')
    + (missing.length ? '<h4>Nobody has made yet</h4><p>' + missing.map((m) => '<button class="ecv-link" data-ecv-item="' + m.it.id + '">' + esc(m.it.n) + '</button> <span class="dim">(' + m.it.lv + ')</span>').join(', ') + '</p>' : '') + '</div>'
    + '<div class="ecv-scroll" data-ecv-sub="b"><h4>Rarest drops</h4><table><tr><th></th><th>Item</th><th class="r">Price</th><th class="r">Found</th></tr>' + chase.map(([c, f]) => '<tr><td class="i">' + ico(c.id) + '</td><td><button class="ecv-link" data-ecv-item="' + c.id + '">' + esc(c.n) + '</button></td><td class="r num">' + (itemOf(c.id).traded ? fmt(now(itemOf(c.id))) : '-') + '</td><td class="r">' + f + '</td></tr>').join('') + '</table></div></div>';
}

// ---------- drawing
const winEl = () => document.querySelector('#windows .win.economy');
const keyOf = (el) => (el.dataset.ecvPart || '') + '/' + (el.dataset.ecvSub || '');
function keepScroll(root, f) { const at = {}; for (const e of root.querySelectorAll('.ecv-scroll')) at[keyOf(e)] = e.scrollTop; f(); for (const e of root.querySelectorAll('.ecv-scroll')) if (at[keyOf(e)]) e.scrollTop = at[keyOf(e)]; }
function redraw() { const w = winEl(); if (!w) return; w.querySelector('.wbody').innerHTML = html(); W.lastT = S().t; }
function part(...names) { const w = winEl(); if (!w) return; for (const n of names) { const e = w.querySelector('[data-ecv-part="' + n + '"]'); if (!e) continue; const y = e.scrollTop; keepScroll(e, () => { e.innerHTML = PART[n](); }); e.scrollTop = y; } }
// Once a simulated minute, and only while the window is open. Waits a moment if the mouse is busy, so nothing jumps under a click.
function watch() {
  if (!isOpen()) { clearInterval(W.timer); W.timer = 0; return; }
  if (S().t === W.lastT || W.down || performance.now() - W.moved < 1200) return;
  W.lastT = S().t; part(...Object.keys(PART));
}
export function openEconomy() {
  if (!ready()) { H.ui.say('The Exchange is still opening. Try again in a moment.', 'game'); return; }
  if (W.server !== S()) Object.assign(W, { server: S(), base: { ...S().coin }, player: 0, item: null }); // first look, or the economy was reset
  W.lastT = S().t; H.ui.win('economy', 'Server economy', html(), { cls: 'big' });
  if (!W.timer) W.timer = setInterval(watch, 1000);
}
function showItem(id) { if (SIM.IX[id] === undefined) return; W.item = id; if (W.tab === 'market') { const w = winEl(); w.querySelectorAll('.ecv-item').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ecvItem === id))); part('detail'); w.querySelector('[data-ecv-part="detail"]').scrollTop = 0; return; } W.tab = 'market'; redraw(); }

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-ecv-more]'); if (!t) return; const h = +t.dataset.ecvMore, n = SIM.addHours(h);
  save(H.S); part('now'); H.ui.say(n + ' hardcore players will stay on for ' + h + ' more hour' + (h > 1 ? 's' : '') + '.', 'game', 'sys');
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-ecv-open],[data-ecv-tab],[data-ecv-list],[data-ecv-item],[data-ecv-range],[data-ecv-sort],[data-ecv-skill],[data-ecv-player],[data-ecv-back]'); if (!t) return; const d = t.dataset;
  if (d.ecvOpen !== undefined) return openEconomy();
  if (!isOpen()) return;
  if (d.ecvTab) { if (d.ecvTab === W.tab) W.player = 0; W.tab = d.ecvTab; return redraw(); }
  if (d.ecvList) { W.list = d.ecvList; W.find = ''; return redraw(); }
  if (d.ecvItem) return showItem(d.ecvItem);
  if (d.ecvRange) { W.range = +d.ecvRange; return part('detail'); }
  if (d.ecvSort) { W.sort = d.ecvSort; return redraw(); }
  if (d.ecvSkill) { W.skill = d.ecvSkill; return redraw(); }
  if (d.ecvPlayer) { W.player = +d.ecvPlayer; W.tab = 'players'; return redraw(); }
  if (d.ecvBack !== undefined) { W.player = 0; return redraw(); }
});
document.addEventListener('input', (e) => { if (e.target.id !== 'ecvfind') return; W.find = e.target.value; part('items'); const w = winEl(); w.querySelector('[data-ecv-part="items"]').scrollTop = 0; w.querySelectorAll('[data-ecv-list]').forEach((b) => b.setAttribute('aria-pressed', String(!W.find && b.dataset.ecvList === W.list))); });
document.addEventListener('pointermove', (e) => { if (!isOpen2()) return; if (e.target.closest && e.target.closest('.win.economy')) W.moved = performance.now(); chartHover(e); });
document.addEventListener('pointerdown', () => { W.down = true; }); for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { W.down = false; });
const isOpen2 = () => H.ui && H.ui.openWin === 'economy';

// ---------- the price board on the Trading Post wall: walk up to it, then read it
const isBoard = (o) => !!o && o.look === 'exchange_board';
function readBoard(o) {
  const g = V.grid(), bx = Math.floor(o.x), bz = Math.floor(o.z), B = buildingAt(H.map, bx, bz); let best = null;
  for (let r = 1; r <= 2 && !best; r++) for (let x = bx - r; x <= bx + r; x++) for (let z = bz - r; z <= bz + r; z++) { if (g.isBlocked(x, z) || buildingAt(H.map, x, z) !== B) continue; const d = Math.hypot(x + 0.5 - o.x, z + 0.5 - o.z); if (!best || d < best[2]) best = [x, z, d]; }
  if (!best) return openEconomy();
  const act = { type: 'walk', tx: best[0], tz: best[1] }; setAction(act); clearInterval(W.walk);
  W.walk = setInterval(() => { if (P.act === act) return; clearInterval(W.walk); if (P.act || cheb(P.e.tx, P.e.tz, best[0], best[1]) > 0) return; faceTile(P.e, bx, bz); openEconomy(); }, 120);
}

// Call once, after the Exchange is ready. Afterwards H.economy has: open() and board(o), which gives the
// hover and click entry for the price board (or null for any other object).
export function mountEconomyView() {
  if (ready()) Object.assign(W, { server: S(), base: { ...S().coin } });
  H.economy = {
    open: openEconomy,
    board: (o) => (isBoard(o) ? { verb: 'Read', name: o.name || 'Exchange price board', go: () => readBoard(o), more: [['Examine', () => H.ui.say(o.examine || 'Prices from the last trades.', 'game')]] } : null),
  };
  return H.economy;
}
