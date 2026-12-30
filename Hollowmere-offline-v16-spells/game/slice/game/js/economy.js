// The Exchange: runs the economy simulation from exchange/sim.js (the same one as the Exchange mockup)
// as a live server, one simulated minute per real minute. Your offers sit in its offer slots.
// The simulation keeps its own coin purse and pack for you; this file moves items and coins between
// your pack and that purse when you place or collect an offer.
import { H } from './hub.js';
import { DATA } from './data.js';
import { offerLine } from './market-depth.js';
import { addItem, removeItem, invCount, coinsHeld, takeCoins, freeSlots, isStack } from './game.js';

const SIM = window.SIM;
export const E = { sim: SIM, ready: false, minuteMs: 60000, last: 0, sel: null, side: 'buy', qty: 1, price: 0, find: '', npc: null };
const HEAD_START = 720; // minutes a new server has been open when you join. Each save keeps its own (servers from before this was 12 hours had a day)
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const awayMinutes = (S) => (S.saved ? Math.max(0, Math.min(7 * 1440, Math.floor((Date.now() - S.saved) / 60000))) : 0); // never negative, if the computer's clock was set back
// Your real weekday, for busier weekends on the server. S.exWeek is kept in the save: [server minute, minute of your week (0 = Sunday 00:00)],
// one entry from when the server started, and one more each time its clock is over an hour off yours (after more than 7 days away, say).
// The server is rebuilt from that list and never from today's date. Entries are only ever added at the end, for minutes still to come.
export function keepWeek(S, away, now) {
  if (!S.exWeek) return; // servers from before this
  const mod = (x) => ((x % 10080) + 10080) % 10080, d = new Date(now), t = 480 + S.headStart + (S.simMinutes || 0) + 1; // the server's clock starts at 08:00
  const real = mod(d.getDay() * 1440 + d.getHours() * 60 + d.getMinutes() + 1 - away), last = S.exWeek[S.exWeek.length - 1];
  if (!last || Math.abs(mod(last[1] + t - last[0] - real + 5040) - 5040) > 5) S.exWeek.push([t, real]);
}

// Start the server and bring it up to date: the minutes already played, plus time away (up to 7 days).
export async function init(S, progress) {
  if (!SIM) { console.warn('no economy simulation'); return; }
  if (!S.simSeed) { S.simSeed = 1 + Math.floor(Math.random() * 1e6); S.headStart = HEAD_START; S.exList = SIM.NEWEST || 1; S.exWeek = []; S.exRules = [[SIM.RULES, 0]]; S.exLongFrom = 1; } // a server keeps the item list it started with (sim.js), or every price and player would get a new past
  if (S.headStart === undefined) S.headStart = 1440;
  // A server that is already running takes up new rules (sim.js) from the minute you're back, kept in S.exRules as [rules, server minute].
  // Everything before that is replayed by the rules it was played with, so nothing on it changes when the game is updated.
  S.exRules = S.exRules || []; if (!S.exRules.some((x) => x[0] >= SIM.RULES)) S.exRules.push([SIM.RULES, 480 + S.headStart + (S.simMinutes || 0) + awayMinutes(S) + 1]);
  keepWeek(S, awayMinutes(S), Date.now());
  // longer play days (PLAY in sim.js): on a server that is already running they count from your last midnight, so nobody loses
  // today's hours. That works today out again; everything before it stays as it was.
  if (!S.exLongFrom) { const d = new Date(); S.exLongFrom = Math.max(1, 480 + S.headStart + (S.simMinutes || 0) + awayMinutes(S) - (d.getHours() * 60 + d.getMinutes())); }
  S.exLog = S.exLog || []; // what your offers did to this server: sim.js writes it and plays it back here
  SIM.reset({ seed: S.simSeed, list: S.exList || 1, log: S.exLog, week: S.exWeek, rules: S.exRules, longFrom: S.exLongFrom, extra: (S.exExtra = S.exExtra || []) });
  const st = SIM.state(); st.player.coins = 0; st.player.pack = {};
  const away = awayMinutes(S);
  const total = (S.simMinutes || 0) + away;
  // The server opens half a day before you do. In its first hours players are still trickling in and nearly all of them
  // are offline, so without this the town would start out empty.
  // Your offers stay on the board while you're away: first replay the minutes you already played (sim.js plays back what
  // your offers did then, from S.exLog), then put the offers back as you left them and let the time away run with them.
  const run = S.headStart + total; let done = 0;
  const step = async (until) => { while (done < until) { const n = Math.min(720, until - done); SIM.step(n); done += n; progress && progress(done / run); await new Promise((r) => setTimeout(r, 0)); } };
  await step(run - away);
  // items are saved by name as well as number, so offers stay on the right item when new items are added to the game
  if (S.offers && S.offers.length) { for (const o of S.offers) if (o.name && SIM.IX[o.name] !== undefined) o.item = SIM.IX[o.name]; st.player.offers = S.offers; }
  for (const x of S.exHistory || []) if (x.name && SIM.IX[x.name] !== undefined) x.item = SIM.IX[x.name];
  if (S.exLimits) { const l = {}; for (const k in S.exLimits) l[SIM.IX[k] !== undefined ? SIM.IX[k] : k] = S.exLimits[k]; st.player.limitUsed = l; } // what's left of the 4-hour buy limits
  SIM.keepOffers(); // offers from before there was a log go into it now
  const before = st.player.offers.map((o) => [o, o.done, o.coins]);
  await step(run);
  // new rules start a minute from now (above), and some bring new items: play that minute at once, so everything is there when the Exchange opens
  const first = S.exRules.some((x) => x[1] === SIM.state().t + 1) ? 1 : 0; if (first) SIM.step(1);
  S.simMinutes = total + first;
  st.player.history = S.exHistory || [];
  E.ready = true; E.last = performance.now();
  E.notified = new Set(st.player.offers.filter((o) => o.state === 'done').map((o) => o.id));
  if (away > 30) H.ui.say('While you were away, ' + fmtDur(away) + ' passed on the server.', 'game', 'sys');
  for (const [o, d0, c0] of before) {
    const n = o.done - d0; if (n < 1) continue; const it = SIM.IT[o.item].n.toLowerCase(), left = o.qty - o.done;
    H.ui.say('Trading Post: ' + (o.side === 'sell' ? 'sold ' : 'bought ') + n.toLocaleString() + ' ' + it + ' while you were away' + (o.side === 'sell' ? ', for ' + (Math.floor(o.coins * (1 - SIM.TAX)) - Math.floor(c0 * (1 - SIM.TAX))).toLocaleString() + ' coins after tax' : '') + '. ' + (left ? left.toLocaleString() + ' to go.' : 'That offer is complete.') + ' Collect at any bank or the Trading Post.', 'loot', 'lv');
  }
  sync();
}
const fmtDur = (m) => (m >= 1440 ? Math.floor(m / 1440) + ' days' : m >= 60 ? Math.floor(m / 60) + ' hours' : m + ' minutes');
export function tick() {
  if (!E.ready) return;
  const now = performance.now();
  while (now - E.last >= E.minuteMs) { E.last += E.minuteMs; SIM.step(1); H.S.simMinutes++; afterStep(); }
}
function afterStep() {
  const st = SIM.state();
  for (const o of st.player.offers) if (o.state === 'done' && !E.notified.has(o.id)) { E.notified.add(o.id); H.ui.say('Trading Post: your offer to ' + o.side + ' ' + SIM.IT[o.item].n.toLowerCase() + ' is complete.', 'loot', 'lv'); }
  sync();
  refresh();
}
export function priceOf(id) { if (!E.ready || !tradeable(id)) return DATA.items[id] ? DATA.items[id].p : 0; return SIM.price(SIM.state().items[SIM.IX[id]]); }
export const tradeable = (id) => E.ready && SIM.state().items[SIM.IX[id]] !== undefined;
const fmt = (n) => SIM ? SIM.fmt(n) : String(n);
const fmtP = (n) => SIM ? SIM.fmtP(n) : String(n);

// Things you bought can come as items or as one banker's slip (a note for the lot); right-click also offers your bank.
const waiting = (o) => (o.side === 'buy' ? o.done - o.taken : o.state !== 'active' ? o.qty - o.done : 0); // items this offer has for you
const coinsDue = (o) => (o.side === 'sell' ? Math.floor(o.coins * (1 - SIM.TAX)) - o.takenCoins : o.state !== 'active' ? Math.max(0, o.escrow - Math.ceil(o.spent)) : 0); // and coins: from sales after tax, or left over from buying
function collectButtons(o, i, done) {
  const n = waiting(o), id = SIM.IT[o.item].id; if (!n && !done && coinsDue(o) < 1) return '';
  if (n > 1 && !isStack(id)) return '<button class="btn small" data-ex-collect="' + i + '" data-how="items" title="Collect as items. What doesn\'t fit in your pack goes to your bank.">Items</button><button class="btn small" data-ex-collect="' + i + '" data-how="slip" title="Collect as one banker\'s slip, which fills one slot">Slip</button>';
  return '<button class="btn small" data-ex-collect="' + i + '" data-how="items">Collect</button>';
}
export function menuFor(e, i) { // right-click on an offer
  const o = SIM.state().player.offers[i]; if (!o) return; const it = SIM.IT[o.item], n = waiting(o), m = H.ui.openMenu, em = (x) => 'Collect <em>' + x + '</em>', list = [];
  if (n > 0) { list.push([em('as items'), () => collect(i, 'items')]); if (!isStack(it.id)) list.push([em('as one slip'), () => collect(i, 'slip')]); list.push([em('to bank'), () => collect(i, 'bank')]); }
  else if (o.state !== 'active' || coinsDue(o) > 0) list.push([em('coins'), () => collect(i, 'items')]);
  if (o.state === 'active' && H.ui.openWin === 'exchange') list.push(['Cancel offer', () => abort(i)]); m(e, esc(it.n), list);
}
// ---------- collecting at a bank: only what is waiting for you, no new offers and no cancelling
const due = () => (E.ready ? SIM.state().player.offers.map((o, i) => [o, i]).filter(([o]) => o.state !== 'active' || waiting(o) > 0 || coinsDue(o) > 0) : []);
export const readyCount = () => due().length;
let dueShown = '';
function dueHTML() {
  const list = due(), num = (v) => v.toLocaleString('en-US');
  if (!list.length) return '<p class="excnone">Nothing to collect right now.</p>';
  return list.map(([o, i]) => {
    const it = SIM.IT[o.item], n = waiting(o), c = coinsDue(o), what = [n > 0 && num(n) + (o.side === 'sell' || o.state === 'active' ? (o.side === 'sell' ? ' unsold' : ' of ' + num(o.qty)) : (n > 1 ? ' items' : ' item')), c > 0 && num(c) + ' coins'].filter(Boolean).join(' and ');
    return '<div class="excrow" data-ex-slot="' + i + '">' + H.ui.ico(n > 0 ? it.id : 'coins') + '<span><b>' + esc(it.n) + '</b><em>' + (o.state === 'aborted' ? 'Cancelled' : o.side === 'buy' ? 'Bought' : 'Sold') + (what ? ': ' + what : '') + (o.state === 'active' ? ', still trading' : '') + '</em></span>'
      + '<div class="exbtns">' + collectButtons(o, i, o.state !== 'active') + (n > 0 ? '<button class="btn small" data-ex-collect="' + i + '" data-how="bank" title="Send them straight to your bank">Bank</button>' : '') + '</div></div>';
  }).join('');
}
export function openCollect(npc) { if (!E.ready) { H.ui.say('The Exchange is still opening. Try again in a moment.', 'game'); return; } dueShown = dueHTML(); H.ui.win('excollect', 'Exchange collection', '<div class="excrows">' + dueShown + '</div><p class="hint"><button class="exclink" data-u-exopen>Make or cancel offers</button></p>', { npc }); }
function showDue() { // rows change only when something new is waiting, so a click is never lost to a redraw
  const b = document.querySelector('#windows .win.excollect .excrows'); if (b) { const h = dueHTML(); if (h !== dueShown) { dueShown = h; b.innerHTML = h; } }
  const t = document.querySelector('#windows [data-u-excollect]'); if (t) { const x = collectLabel(); if (t.textContent !== x) t.textContent = x; }
}
export const collectLabel = () => { const n = readyCount(); return n ? n + ' to collect' : 'Nothing to collect'; };
// ---------- the Trading Post window (Oak & iron)
export function open(npc) { E.npc = npc || E.npc; if (!E.ready) { H.ui.say('The Trading Post is still opening. Try again in a moment.', 'game'); return; } H.ui.win('exchange', 'Trading Post', html(), { cls: 'big', npc }); }
const crew = (o) => { const n = o.state === 'active' ? SIM.helpers(o).length : 0; return n ? ' · ' + n + ' helping' : ''; }; // players who went to work for a well-paid offer
function refresh() { showDue(); const b = document.querySelector('#windows .win.exchange .wbody'); if (!b || H.ui.openWin !== 'exchange') return; const f = document.activeElement && document.activeElement.id; b.innerHTML = html(); if (f) { const el = document.getElementById(f); if (el) { el.focus(); if (el.setSelectionRange && el.type !== 'number') el.setSelectionRange(el.value.length, el.value.length); } } }
function html() {
  const st = SIM.state(), pl = st.player, ico = H.ui.ico;
  const slots = [0, 1, 2, 3, 4, 5].map((i) => {
    const o = pl.offers[i];
    if (!o) return '<div class="exslot"><span class="plus">+</span><em>Empty offer</em></div>';
    const it = SIM.IT[o.item], pct = Math.round((o.done / o.qty) * 100), done = o.state !== 'active';
    return '<div class="exslot used' + (done ? ' done' : '') + '" data-ex-slot="' + i + '">' + ico(it.id) + '<b>' + (o.side === 'buy' ? 'Buying ' : 'Selling ') + o.qty.toLocaleString() + ' ' + esc(it.n.toLowerCase()) + '</b><span class="bar"><i style="width:' + pct + '%"></i></span><em>' + o.done.toLocaleString() + ' ' + (o.side === 'buy' ? 'bought' : 'sold') + ', ' + fmtP(o.price) + ' each' + crew(o) + '</em>'
      + '<div class="exbtns">' + collectButtons(o, i, done) + (o.state === 'active' ? '<button class="btn small" data-ex-abort="' + i + '">Cancel</button>' : '') + '</div></div>';
  }).join('');
  let side = '';
  const sel = E.sel;
  if (sel) {
    const m = st.items[SIM.IX[sel]], p = SIM.price(m), info = SIM.itemInfo(SIM.IX[sel]);
    if (!E.price) E.price = market();
    const have = held(sel), lim = pl.limitLeft ? pl.limitLeft(SIM.IX[sel]) : info.limit;
    side = '<div class="exitem">' + ico(sel) + '<div><b>' + esc(DATA.items[sel] ? DATA.items[sel].n : sel) + '</b><span>Price now <b>' + fmtP(p) + '</b> · traded ' + fmt(info.v24) + ' in 24 h · ' + info.makers + ' players make or drop it</span></div></div>'
      + spark(sel)
      + '<div class="seg exside2"><button data-ex-back>Back</button><button data-ex-side="buy" aria-pressed="' + (E.side === 'buy') + '">Buy</button><button data-ex-side="sell" aria-pressed="' + (E.side === 'sell') + '">Sell</button></div>'
      + '<div class="exform"><label>How many<input id="exq" type="number" min="1" value="' + E.qty + '"></label><label>Price each<input id="exp" type="number" min="1" value="' + E.price + '"></label>'
      + '<div class="seg"><button data-ex-pp="-5">-5%</button><button data-ex-pp="0">Market</button><button data-ex-pp="5">+5%</button></div>'
      + '<p class="hint">' + (E.side === 'sell' ? 'You carry ' + have.toLocaleString() + '. 1% tax on sales.' : 'You may buy ' + Math.max(0, lim).toLocaleString() + ' in 4 hours. Total ' + fmt(Math.ceil(E.qty * E.price)) + ' coins') + '</p><p class="hint" id="exline">' + line() + '</p>'
      + '<button class="btn" data-ex-place>' + (E.side === 'buy' ? 'Place buy offer' : 'Place sell offer') + '</button></div>';
  } else {
    const q = E.find.toLowerCase();
    const rows = SIM.IT.filter((it) => !SIM.hidden(it.id) && (!q || it.n.toLowerCase().includes(q))).slice(0, q ? 40 : 0);
    const movers = q ? '' : '<p class="hint">Type to look up any item, or click an item in your pack to sell it.</p>' + topMovers();
    side = '<input id="exfind" type="search" placeholder="Look up an item" value="' + esc(E.find) + '" aria-label="Look up an item"><ul class="ticker">' + rows.map((it) => '<li><button data-ex-pick="' + it.id + '">' + ico(it.id) + '<span>' + esc(it.n) + '</span><b>' + fmtP(SIM.price(st.items[SIM.IX[it.id]])) + '</b></button></li>').join('') + '</ul>' + movers;
  }
  const srv = SIM.serverStats();
  return '<div class="exgrid"><div class="exslots">' + slots + '</div><div class="exside">' + side + '</div></div>'
    + '<p class="hint">' + SIM.clock() + ' · ' + srv.online + ' of ' + srv.live + ' NPC players online (each stands for ' + SIM.CROWD + ' traders). Your coins: ' + coinsHeld().toLocaleString() + '.</p>';
}
function topMovers() {
  const st = SIM.state(), list = st.items.filter((m) => m.traded && m.hH && !SIM.hidden(m.it.id)).map((m) => { const now = SIM.price(m), h = m.h1 ? m.h1[((st.t - 60) % 720 + 720) % 720] : now; return [m, now, h ? (now - h) / h : 0]; }).filter((x) => isFinite(x[2])).sort((a, b) => Math.abs(b[2]) - Math.abs(a[2])).slice(0, 6);
  if (!list.length) return '';
  return '<h4 class="exh">Moving this hour</h4><ul class="ticker">' + list.map(([m, p, c]) => '<li><button data-ex-pick="' + m.it.id + '">' + H.ui.ico(m.it.id) + '<span>' + esc(m.it.n) + '</span><b>' + fmtP(p) + '</b><em class="' + (c >= 0 ? 'up' : 'down') + '">' + (c >= 0 ? '+' : '') + Math.round(c * 100) + '%</em></button></li>').join('') + '</ul>';
}
function spark(id) {
  const h = SIM.history(SIM.IX[id], 720).map((x) => x[1]).filter((v) => v > 0); if (h.length < 2) return '';
  const lo = Math.min(...h), hi = Math.max(...h), w = 260, ht = 54;
  const pts = h.map((v, i) => (i / (h.length - 1) * w).toFixed(1) + ',' + (ht - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * (ht - 6) - 3).toFixed(1)).join(' ');
  return '<svg class="exspark" viewBox="0 0 ' + w + ' ' + ht + '" aria-label="Price over the last 12 hours"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="2"/></svg><p class="hint">Last 12 hours: ' + fmtP(lo) + ' to ' + fmtP(hi) + '</p>';
}
// pack item clicked while the window is open: get ready to sell it
const held = (id) => invCount(id) + invCount('slip:' + id); // loose ones and those on a slip
// a whole-coin price that trades at once: down when you sell, up when you buy
const market = (times = 1) => { const p = Math.exp(SIM.state().items[SIM.IX[E.sel]].lp) * times; return Math.max(1, E.side === 'sell' ? Math.floor(p) : Math.ceil(p)); }; // from the server's exact price, not the rounded one on show
export function pickFromPack(id) { if (id.startsWith('slip:')) id = id.slice(5); if (id === 'coins' || !tradeable(id)) { H.ui.say('That can\'t be traded on the Exchange.', 'game', 'bad'); return; } E.sel = id; E.side = 'sell'; E.qty = held(id); E.price = market(); refresh(); }

const line = () => offerLine(SIM, SIM.IX[E.sel], E.side, Math.max(1, Math.round(E.price)), E.qty);
function place() {
  const st = SIM.state(), pl = st.player, id = E.sel; const qty = Math.floor(E.qty), pr = Math.max(1, Math.round(E.price)); let loose = 0;
  if (!(qty > 0)) return say('Pick how many.');
  if (E.side === 'buy' && SIM.hidden(id)) return say('Nobody can get one yet, so it isn\'t for sale.'); // one you already have can still be sold
  if (pl.offers.length >= 6) return say('All 6 offer slots are in use.');
  if (E.side === 'sell') {
    const have = held(id); if (have < qty) return say('You only carry ' + have.toLocaleString() + '.');
    loose = removeItem(id, qty); if (loose < qty) removeItem('slip:' + id, qty - loose); pl.pack[id] = (pl.pack[id] || 0) + qty;
  } else {
    const cost = Math.ceil(qty * pr); if (!takeCoins(cost)) return say('You need ' + cost.toLocaleString() + ' coins in your pack.');
    pl.coins += cost;
  }
  const r = SIM.placeOffer(E.side, id, qty, pr);
  if (typeof r === 'string') { // refused: give everything back
    if (E.side === 'sell') { delete pl.pack[id]; addItem(id, loose); if (loose < qty) addItem('slip:' + id, qty - loose); } else { addItem('coins', Math.ceil(qty * pr)); pl.coins = 0; }
    return say(r);
  }
  H.S.stats.sold += E.side === 'sell' ? 1 : 0; const n = r.done, c = n && (E.side === 'sell' ? Math.floor(r.coins * (1 - SIM.TAX)) : Math.ceil(r.spent));
  H.ui.say('You place an offer to ' + E.side + ' ' + qty.toLocaleString() + ' ' + DATA.items[id].n.toLowerCase() + ' at ' + pr.toLocaleString() + ' each.' + (n ? ' ' + (E.side === 'sell' ? 'Sold ' : 'Bought ') + (n === qty ? (n === 1 ? 'it' : 'all ' + n.toLocaleString()) : n.toLocaleString()) + ' at once for ' + c.toLocaleString() + ' coins' + (E.side === 'sell' ? ' after tax.' : '.') : ''), 'game');
  E.sel = null; E.qty = 1; E.price = 0; sync(); H.ui.renderPage(); H.ui.taskCheck(); refresh();
}
function collect(i, how) {
  const st = SIM.state(), pl = st.player, o = pl.offers[i]; if (!o) return;
  if (o.state === 'active' && !(o.side === 'sell' ? coinsDue(o) > 0 : o.done > o.taken)) return;
  SIM.collect(o); takeFromSim(how); sync(); H.ui.renderPage(); refresh();
}
function abort(i) { const o = SIM.state().player.offers[i]; if (!o) return; const id = SIM.IT[o.item].id, back = o.side === 'sell' ? o.qty - o.done : o.done - o.taken; SIM.abort(o); takeFromSim(!isStack(id) && back > freeSlots() ? 'slip' : 'items'); sync(); H.ui.renderPage(); refresh(); }
// move what the simulation holds for you (coins, items) into your pack; the bank takes the rest.
// how: 'items', 'slip' (one banker's slip for the lot) or 'bank'
function takeFromSim(how = 'items') {
  const pl = SIM.state().player;
  if (pl.coins > 0) { const c = Math.floor(pl.coins); if (addItem('coins', c) < c) { H.ui.bankAdd('coins', c); H.ui.say(c.toLocaleString() + ' coins went to your bank (pack full).', 'game'); } pl.coins = 0; }
  for (const id of Object.keys(pl.pack)) {
    const n = pl.pack[id]; if (!(n > 0)) { delete pl.pack[id]; continue; }
    if (how === 'bank') { H.ui.bankAdd(id, n); H.ui.say(n.toLocaleString() + ' ' + DATA.items[id].n.toLowerCase() + ' went to your bank.', 'game'); delete pl.pack[id]; continue; }
    const got = addItem((how === 'slip' && !isStack(id) && n > 1 ? 'slip:' : '') + id, n); if (got < n) { H.ui.bankAdd(id, n - got); H.ui.say((n - got).toLocaleString() + ' ' + DATA.items[id].n.toLowerCase() + ' went to your bank (pack full).', 'game'); }
    delete pl.pack[id];
  }
}
// A fresh server: new players, prices and history. Whatever your open offers hold comes back to you first.
export async function resetServer(progress) {
  const S = H.S, pl = SIM.state().player; let back = 0;
  for (const o of [...pl.offers]) { SIM.abort(o); back++; } takeFromSim();
  E.ready = false; E.sel = null;
  Object.assign(S, { simSeed: 0, simMinutes: 0, offers: [], exHistory: [], exLimits: null, exLog: [], saved: Date.now() });
  await init(S, progress); return back;
}
function sync() { const pl = SIM.state().player; H.S.offers = pl.offers; H.S.exLog = pl.log; H.S.exHistory = pl.history.slice(0, 30); for (const x of [...pl.offers, ...H.S.exHistory]) if (typeof x.item === 'number' && SIM.IT[x.item]) x.name = SIM.IT[x.item].id; H.S.exLimits = {}; for (const k in pl.limitUsed) H.S.exLimits[SIM.IT[k] ? SIM.IT[k].id : k] = pl.limitUsed[k]; }
const say = (t) => H.ui.say(t, 'game', 'bad');

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-ex-collect],[data-ex-abort],[data-ex-pick],[data-ex-side],[data-ex-pp],[data-ex-place],[data-ex-back]'); if (!t) return;
  const d = t.dataset;
  if (d.exCollect) return collect(+d.exCollect, d.how);
  if (d.exAbort) return abort(+d.exAbort);
  if (d.exPick) { E.sel = d.exPick; E.side = 'buy'; E.qty = 1; E.price = 0; return refresh(); }
  if (d.exSide) { const was = E.price === market(); E.side = d.exSide; if (was) E.price = market(); if (E.side === 'sell') E.qty = Math.max(1, held(E.sel)); return refresh(); }
  if (d.exPp !== undefined) { E.price = market(1 + +d.exPp / 100); return refresh(); }
  if (d.exPlace !== undefined) return place();
  if (d.exBack !== undefined) { E.sel = null; return refresh(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'exfind') { E.find = e.target.value; refresh(); }
  if (e.target.id === 'exq') { E.qty = Math.max(0, +e.target.value || 0); const l = document.getElementById('exline'); if (l) l.textContent = line(); const h = e.target.parentNode.parentNode.querySelector('.hint'); if (h) h.textContent = h.textContent.replace(/Total [^ ]+ coins/, 'Total ' + fmt(Math.ceil(E.qty * E.price)) + ' coins'); }
  if (e.target.id === 'exp') { E.price = Math.max(0, +e.target.value || 0); const l = document.getElementById('exline'); if (l) l.textContent = line(); const h = e.target.parentNode.parentNode.querySelector('.hint'); if (h) h.textContent = h.textContent.replace(/Total [^ ]+ coins/, 'Total ' + fmt(Math.ceil(E.qty * E.price)) + ' coins'); }
});
export { freeSlots };
