// How many of an item other traders would really take or sell, at a price: right now, and over the next hour.
// What trades at once comes from SIM.book, the same sums the offer itself then uses, so it's exact until the next minute.
// The hour after that is an estimate: it works the sums of minuteTick in exchange/sim.js for one item on a copy of its
// numbers, with the random wobble left at its average. It reads the server and never changes it. If those rules change in
// sim.js, change them here too: tools/tests/depth.cjs places real offers on a test server and compares.
const K_PRICE = 0.0016; // the most a price moves in a minute, as in sim.js
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// side: what YOU would do, 'sell' or 'buy'. Returns { now, hour, coins, best, last }: how many trade at once, and in all within
// `minutes`; what those at once come to in coins, and the best and the last price among them.
// Without a size it assumes a very big offer, so a smaller one never does worse than the smaller of its size and this.
export function depth(SIM, m, side, price, minutes = 60, size = 1e9) {
  const S = SIM.state(), C = SIM.CFG, sell = side === 'sell', P0 = m.P0, burn = C.burn === 'value' && m.traded && SIM.burnable(m.it);
  let lp = m.lp, B0 = m.B, G = m.G + m.oneoff, St = m.S, ema = m.ema, done = 0, acc = 0, now = 0, coins = 0, best = 0, last = 0; const p0 = Math.exp(lp);
  const left = sell ? 0 : S.player.limitLeft ? Math.max(0, S.player.limitLeft(m.i)) : 1e9; // you push the price only with what you may still buy
  const has = (waiting) => sell || !SIM.forSale || SIM.forSale(m, waiting); // buying needs one that's really for sale: the same rule sim.js uses
  if (S.rule >= 1) {
    const b = SIM.book(m, side, price, Math.min(size, sell ? size : left)); now = done = b.q; coins = b.coins; last = b.last; if (now) best = SIM.book(m, side, price, 1).last; lp += sell ? -b.push : b.push;
    if (sell) { const n = Math.min(B0, b.w); B0 -= n; G = Math.max(0, G - (b.w - n)); } else St = Math.max(0, St - b.w);
  } else if (sell ? price <= p0 : price >= p0 && has(m.S)) { // the minute before the newer rules begin on a server from before them
    const d = Math.max(1, (m.agS + m.agD + m.baseS + m.baseD) * 1.5 + (sell ? m.B + m.G : m.S)); now = done = Math.min(size, sell ? size : left, Math.floor(d));
    let slide = now / (d * 8); best = p0; last = sell ? Math.max(price, p0 * (1 - slide / 2)) : Math.min(price, p0 * (1 + slide / 2)); coins = now * last; slide = Math.min(0.05, slide); if (sell) { const b = Math.min(B0, now); B0 -= b; G = Math.max(0, G - (now - b)); lp -= slide; } else { St = Math.max(0, St - now); lp += slide; }
  }
  const fk = 0.6 + S.merchOnline * 0.5, base = (m.fS + m.fD + m.baseS + m.baseD) * 0.5, lo = Math.log(m.floor > 0 ? m.floor : P0 * 0.1), hi = Math.log(P0 * (m.it.u ? 3 : 5) + 1);
  for (let k = 0; k < minutes; k++) {
    const p = Math.exp(lp); let s = (m.fS + m.baseS) * clamp(Math.pow(p / P0, 0.8), 0.25, 3) * m.evS, b = (m.fD + m.baseD) * clamp(Math.pow(P0 / p, p > P0 ? 1.5 : 1), 0.06, 4) * m.evD;
    const sig = lp - ema; if (m.traded && base > 0) { if (sig < -0.02) b += base * fk * 0.35 * clamp(-sig / 0.05, 0, 3); else if (sig > 0.02) s += base * fk * 0.35 * clamp(sig / 0.05, 0, 3); }
    if (m.shopP && p > m.shopP * 1.04) s += m.shopFlow * clamp((p / m.shopP - 1.04) / 0.1, 0, 1);
    if (burn && p < P0 * C.burnR) b += (m.baseD + m.fD + m.baseS + m.fS) * 0.6 * (S.magicShare || 0.5) * clamp((P0 * C.burnR - p) / (P0 * 0.3), 0, 1);
    let BB = B0 + G + b, SS = St + s; const mine = sell ? price <= p : price >= p, eps = (s + b) * 0.5 + 0.02;
    lp = clamp(lp + K_PRICE * clamp(Math.log((BB + (mine && !sell ? Math.max(0, left - done) : 0) + eps) / (SS + (mine && sell ? size - done : 0) + eps)), -2.5, 2.5), lo, hi);
    const pp = Math.exp(lp); let q = sell ? (price <= pp ? BB : b * 0.5 * Math.exp(-Math.log(price / pp) / 0.02)) : price >= pp ? SS : s * 0.5 * Math.exp(-Math.log(pp / price) / 0.02);
    if (!has(St)) q = 0; acc += q; q = Math.floor(acc); acc -= q; q = Math.min(q, size - done, sell ? size : left - done); done += q; if (sell) BB = Math.max(0, BB - q); else SS = Math.max(0, SS - q);
    const t = Math.min(SS, BB); SS -= t; BB -= t; if (m.floor && pp <= m.floor * 1.03) SS *= 0.8; if (m.shopP && pp > m.shopP * 1.5) BB *= 0.97;
    const g = Math.min(G, BB); G = g * 0.999; B0 = Math.max(0, BB - g) * 0.95; St = SS * 0.985; ema += (lp - ema) * 0.0029;
  }
  return { now, hour: done, coins, best, last };
}

// Three whole-coin prices to show for a side, best for you first: 5% better than the going price, the going price, 5% worse.
export function levels(SIM, m, side) {
  const p = Math.exp(m.lp), sell = side === 'sell', go = sell ? Math.max(1, Math.floor(p)) : Math.max(1, Math.ceil(p));
  const l = sell ? [Math.max(go + 1, Math.round(p * 1.05)), go, Math.min(go - 1, Math.round(p * 0.95))] : [Math.min(go - 1, Math.round(p * 0.95)), go, Math.max(go + 1, Math.round(p * 1.05))];
  return l.filter((x) => x >= 1).map((price) => ({ price, going: price === go, ...depth(SIM, m, side, price) }));
}

// One plain line for the Trading Post while you set up an offer of this size: what trades at once, for how much, and what
// may follow within the hour. The first part is exact, the second a guess: rounded, and worded as one.
export function offerLine(SIM, i, side, price, qty = 1) {
  const m = SIM.state().items[i]; qty = Math.floor(qty); if (!m || !(price >= 1) || !(qty >= 1)) return '';
  if (side === 'buy' && SIM.hidden && SIM.hidden(m.it.id)) return 'Nobody can get one yet, so it isn\'t for sale.';
  const n = (x) => x.toLocaleString('en-US'), sell = side === 'sell', lim = SIM.state().player.limitLeft, left = !sell && lim ? Math.max(0, lim(i)) : Infinity;
  if (!left) return 'You\'ve reached your buy limit for now.';
  const d = depth(SIM, m, side, price, 60, qty), more = d.hour - d.now, rest = qty - d.now;
  if (!d.hour && !sell && !m.traded) return 'Nobody has sold one on this server yet. Your offer waits until someone does.';
  const money = (x) => (x >= 100 ? n(Math.round(x)) : String(+x.toFixed(1))), a = money(d.best), z = money(d.last), each = a === z ? a + ' each' : a + (sell ? ' down to ' : ' up to ') + z + ' each';
  const total = sell ? n(Math.floor(d.coins * (1 - SIM.TAX))) + ' coins after tax' : n(Math.ceil(d.coins)) + ' coins', verb = sell ? 'sell' : 'buy', w = !sell && SIM.wellPaid ? SIM.wellPaid(i, price) : null;
  const first = !d.now ? 'None ' + (sell ? 'sell' : 'come') + ' at once.' : 'You ' + verb + ' ' + (rest ? n(d.now) : qty === 1 ? 'it' : 'all ' + n(qty)) + ' at once for ' + total + (d.now > 1 ? ' (' + each + ').' : '.');
  const tail = !rest ? '' : left <= d.now ? ' That\'s your buy limit for now.' : more < 1 ? ' Probably no' + (d.now ? ' more' : 'ne') + ' within the hour.' : ' Maybe ' + n(more < 20 ? more : +more.toPrecision(2)) + (d.now ? ' more' : '') + ' within the hour.';
  return first + tail + (rest && w && w.well && w.able ? ' It pays well, so some players may go and get it for you.' : '');
}
