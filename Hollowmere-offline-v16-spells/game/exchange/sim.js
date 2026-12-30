/* Hollowmere economy simulation (mockup).
   A server of NPC players who start at level 1, level up at the game's pace, keep banks, gather, make, fight,
   flip and shop-run. Each named NPC stands for a crowd of CROWD players, so the Exchange stays busy.
   No DOM in here: ui.js drives it. Works in node too (for testing).

   ITEM LISTS. A saved game rebuilds its server by replaying the simulation from its seed, so anything that changes
   the items or the rules would change that server's past. Each server therefore keeps the list it was started with:
   SIM.reset({ seed, list }). List 1 (the default) is every server from before lists existed. SIM.NEWEST is the one for
   new servers. Never change an older list, or code that runs for it: add a new list in tools/build-lists.py instead.

   RULES. How players behave can also change on a server that is already running. SIM.reset({ rules }) takes
   [[number, minute], ...]: that set of rules counts from that server minute on, and everything before it is replayed
   the old way. The save keeps the list (S.exRules) and only ever adds minutes still to come, so the past stays as it
   was. SIM.RULES is the newest number. A copy of the game must refuse a save with a higher one than it knows.
     1  Fighters pay more for food that heals more, in hard fights. The whole crowd behind a player wants a tool upgrade,
        not half of it. Your offers take every waiting offer at your price or better, best price first (book, below).
        You may buy five times the flippers' limit, also on lists before 5.
     2  Five devoted players (DEVOTED below) join, eight hours a day each, nearly all of it in one skill. They log on for
        the day in the minute the rules start, with a first day's play behind them. On a new server that's when you join.
     3  The items in HM.later[3] (exchange/data.js) join the server: pure, enhanced and overcharged aether shards, each with
        its own mining, and the glyphs that need them (LATER, addLater below). They go at the end of the item list, and
        nothing about them is worked out before the minute the rules start, so the past replays the same.
     4  Players wear rings and amulets (JEWELS, wearJewels below). They want the best piece for their combat level that costs
        no more than half their coins, and so does the crowd behind them. While it isn't for sale they buy the next best.
   Never change what a number means once a game has gone out with it: add the next number, and test it with ruled(n). */
(function (root) {
  'use strict';
  // ---------- the same sums in every browser ----------
  // Browsers may round the last digit of Math.log, exp, cos and pow differently, and may change it in an update. A server
  // is rebuilt from its seed by replaying it, so one digit is enough to give it other players and prices. These versions
  // use only + - * / and Math.floor, which every browser must round alike. Lists with sameMath use them; older lists keep
  // the browser's own. After fdlibm (Sun Microsystems, 1993, freely distributable).
  const SAME = (() => {
    const F = new Float64Array(1), W = new Int32Array(F.buffer); F[0] = 1; const HI = W[1] ? 1 : 0, LO = 1 - HI;
    const P2 = new Float64Array(2100); { let x = 1; for (let i = 1050; i < 2100; i++) { P2[i] = x; x *= 2; } x = 1; for (let i = 1050; i >= 0; i--) { P2[i] = x; x /= 2; } }
    const L2H = 6.93147180369123816490e-01, L2L = 1.90821492927058770002e-10, IL2 = 1.44269504088896338700;
    function exp(x) {
      if (x !== x) return x; if (x > 709.782712893384) return Infinity; if (x < -745.1332191019411) return 0;
      const k = Math.floor(x * IL2 + 0.5), hi = x - k * L2H, lo = k * L2L, r = hi - lo, t = r * r;
      const c = r - t * (1.66666666666666019037e-01 + t * (-2.77777777770155933842e-03 + t * (6.61375632143793436117e-05 + t * (-1.65339022054652515390e-06 + t * 4.13813679705723846039e-08))));
      const y = 1 - ((lo - (r * c) / (2 - c)) - hi);
      return k > 1000 ? y * P2[2050] * P2[k + 50] : k < -1000 ? y * P2[50] * P2[k + 2050] : y * P2[k + 1050]; // P2[i] is 2 to the power i - 1050
    }
    function log(x) {
      if (!(x > 0)) return x === 0 ? -Infinity : NaN; if (x === Infinity) return x;
      let k = 0; if (x < 2.2250738585072014e-308) { x *= 18014398509481984; k = -54; }
      F[0] = x; let h = W[HI]; k += (h >> 20) - 1023; h &= 0xfffff; const i = (h + 0x95f64) & 0x100000; W[HI] = h | (i ^ 0x3ff00000); k += i >> 20; // x is now between 0.707 and 1.414
      const f = F[0] - 1, s = f / (2 + f), z = s * s, w = z * z, hf = 0.5 * f * f;
      const R = z * (6.666666666666735130e-01 + w * (2.857142874366239149e-01 + w * (1.818357216161805012e-01 + w * 1.479819860511658591e-01))) + w * (3.999999999940941908e-01 + w * (2.222219843214978396e-01 + w * 1.531383769920937332e-01));
      return k * L2H - ((hf - (s * (hf + R) + k * L2L)) - f);
    }
    const PIO2 = 1.57079632679489661923;
    const ks = (x) => { const z = x * x; return x + x * z * (-1.66666666666666324348e-01 + z * (8.33333333332248946124e-03 + z * (-1.98412698298579493134e-04 + z * (2.75573137070700676789e-06 + z * (-2.50507602534068634195e-08 + z * 1.58969099521155010221e-10))))); };
    const kc = (x) => { const z = x * x; return 1 - (0.5 * z - z * z * (4.16666666666666019037e-02 + z * (-1.38888888888741095749e-03 + z * (2.48015872894767294178e-05 + z * (-2.75573143513906633035e-07 + z * (2.08757232129817482790e-09 + z * -1.13596475577881948265e-11)))))); };
    function cos(x) { const n = Math.floor(x / PIO2 + 0.5), r = x - n * PIO2, q = ((n % 4) + 4) % 4; return q === 0 ? kc(r) : q === 1 ? -ks(r) : q === 2 ? -kc(r) : ks(r); }
    const pow = (x, y) => (y === 0 || x === 1 ? 1 : x === 0 ? (y > 0 ? 0 : Infinity) : exp(y * log(x))); // for x of 0 and up, all the server needs
    return { exp, log, cos, pow };
  })();

  function engine(H) {
  const { exp, log, cos, pow } = H.sameMath ? SAME : Math, same = !!H.sameMath;
  const SK = ['woodcutting', 'mining', 'fishing', 'smithing', 'cooking', 'fletching', 'crafting', 'magic', 'combat'];
  const SKN = ['Woodcutting', 'Mining', 'Fishing', 'Smithing', 'Cooking', 'Fletching', 'Crafting', 'Magic', 'Combat'];
  const SKI = {}; SK.forEach((s, i) => (SKI[s] = i));
  const CROWD = 40;            // players behind each named NPC
  const AGW = 0.35;            // how much the named players' own habits sway prices against the crowd's everyday trading
  const WORLDS = 6;            // shop stock is shared by this many players' worth of shop runners
  const K_PRICE = 0.0016;       // most a price can move in one game minute (log)
  const TAX = H.tax || 0.01;
  const REAL = !!H.real;       // from list 5 on: nobody buys what they can't pay for, and nothing is traded before someone could have got it
  const POP = H.pop;           // how many players a server has (list 4 on)
  const BANKROLL = 500000;       // flippers play normally until they've saved this many coins
  let SCALE = 20;               // every price in the item list times this (OSRS-like numbers)
  const MIN1 = 720, HR = 24 * 60; // history: 12 h by the minute, 60 days by the hour

  // ---------- seeded random ----------
  let seed = 7;
  function rnd() { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function gauss() { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * log(u)) * cos(6.283185307 * v); }
  function poisson(mean) { if (mean <= 0) return 0; if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * gauss())); let L = exp(-mean), k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function wpick(arr, w) { let s = 0; for (const x of w) s += x; let r = rnd() * s; for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; }
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  // ---------- static tables ----------
  const XP = H.xp; // cumulative xp at level index+1
  function lvOf(xp) { let l = 1; while (l < 70 && xp >= XP[l]) l++; return l; }
  // ---- endgame test items (mockup only, not in items.json): very rare chase drops ----
  // p is the base guess before SCALE: about 30,000 coins an hour of top play times the average hours to get one.
  const CHASE = [
    { id: 'emberwrought_blade', n: 'Emberwrought blade', t: 'weapon', slot: 'hand', lv: 70, from: 'cinder_keep_boss', odds: 3000, icon: 'starmetal_sword', fx: 'hue-rotate(-35deg) saturate(1.8) brightness(1.15)', note: 'Forged in the Ember King\'s heart. The best sword in the land.' },
    { id: 'frostmaw_heartstone', n: 'Frostmaw\'s heartstone', t: 'jewellery', slot: 'neck', lv: 60, from: 'deepdelve_boss', odds: 2500, icon: 'starglass_amulet', fx: 'hue-rotate(170deg) saturate(1.6) brightness(1.1)', note: 'Still cold. A focus for the strongest spells.' },
    { id: 'kingsbane_longbow', n: 'Kingsbane longbow', t: 'weapon', slot: 'hand', lv: 65, from: 'fallen_knights', odds: 15000, icon: 'ironwood_bow', fx: 'hue-rotate(250deg) saturate(1.5) brightness(1.1)', note: 'Taken from a fallen king\'s guard. Best bow in the land.' },
    { id: 'living_stone', n: 'Gravelhide\'s living stone', t: 'jewellery', slot: 'neck', lv: 52, from: 'gravelhide', odds: 2000, icon: 'agate_amulet', fx: 'hue-rotate(60deg) saturate(1.3)', note: 'It hums when you walk on rock. Wearers mine and fight a little faster.' },
    { id: 'ancient_core', n: 'Ancient starmetal core', t: 'part', slot: '', lv: 62, from: 'mine:starmetal', odds: 25000, icon: 'starglass', fx: 'hue-rotate(-90deg) saturate(2) brightness(1.2)', note: 'Found deep in starmetal rock. Needed to make masterwork gear.' },
    { id: 'pitfire_gauntlets', n: 'Pitfire gauntlets', t: 'armour', slot: 'hands', lv: 68, from: 'pit', odds: 1500, perHr: 4.2, icon: 'starmetal_shield', fx: 'hue-rotate(-20deg) saturate(2.2) brightness(1.2)', note: 'Only won in the Cinder Pit. Hit harder and faster.' },
    { id: 'ember_mantle', n: 'Ember King\'s mantle', t: 'armour', slot: 'cape', lv: 70, from: 'cinder_keep_boss', odds: 8000, icon: 'frostmaw_cape', fx: 'hue-rotate(160deg) saturate(1.9) brightness(1.1)', note: 'Pure show. Everyone knows how long it took.' },
    // rare-drop gear from the combat thread (sim test only; it merges them into items.json with stats)
    { id: 'frostwalker_boots', n: 'Frostwalker boots', t: 'armour', slot: 'feet', lv: 50, from: 'deepdelve_frost_wyrmlings', odds: 1500, icon: 'drowned_boots', fx: 'hue-rotate(160deg) saturate(1.6) brightness(1.2)', note: 'Ice never slows you. Rare drop from frost wyrmlings.' },
    { id: 'knight_sabatons', n: "Knight-captain's sabatons", t: 'armour', slot: 'feet', lv: 65, from: 'fallen_knights', odds: 2500, icon: 'starmetal_greaves', fx: 'hue-rotate(200deg) saturate(1.2) brightness(0.95)', note: 'Heavy steel boots of a fallen captain. Rare drop from fallen knights.' },
    { id: 'wraithstep_slippers', n: 'Wraithstep slippers', t: 'armour', slot: 'feet', lv: 56, from: 'ash_wraiths', odds: 2000, icon: 'travellers_boots', fx: 'hue-rotate(220deg) saturate(0.6) brightness(1.3)', note: 'Your footsteps make no sound. Rare drop from ash wraiths.' },
    { id: 'houndpelt_cloak', n: 'Houndpelt cloak', t: 'armour', slot: 'cape', lv: 60, from: 'cinder_hounds', odds: 1800, icon: 'fur_cloak', fx: 'hue-rotate(-20deg) saturate(1.8) brightness(1.05)', note: 'Still warm. Rare drop from cinder hounds.' },
    { id: 'bogwitch_shawl', n: "Bog witch's shawl", t: 'armour', slot: 'cape', lv: 45, from: 'sunken_shrine_boss', odds: 300, icon: 'harpy_cloak', fx: 'hue-rotate(70deg) saturate(1.3) brightness(0.95)', note: 'Damp, and it smells of the marsh. Rare drop from the Mire Mother.' },
  ];
  // ---- wishing well (mockup only): pay coins for a pull, the house keeps about 40% on average ----
  const WELL = [
    { id: 'ember_dye', n: 'Ember dye', t: 'cosmetic', tier: 'common', w: 0.35, p: 15000, icon: 'uncut_agate', fx: 'hue-rotate(-25deg) saturate(2.2) brightness(1.15)', note: 'Turns one piece of gear a deep ember red. Looks only.' },
    { id: 'frost_dye', n: 'Frost dye', t: 'cosmetic', tier: 'common', w: 0.35, p: 15000, icon: 'uncut_agate', fx: 'hue-rotate(170deg) saturate(2) brightness(1.2)', note: 'Turns one piece of gear an icy blue. Looks only.' },
    { id: 'feathered_cap', n: 'Feathered cap', t: 'cosmetic', tier: 'ok', w: 0.14, p: 60000, icon: 'silk_hat', fx: 'hue-rotate(80deg) saturate(1.8) brightness(1.15)', note: 'A jaunty cap with a long feather. Looks only.' },
    { id: 'starlit_cloak', n: 'Starlit cloak', t: 'cosmetic', tier: 'ok', w: 0.14, p: 60000, icon: 'driftwood_cape', fx: 'hue-rotate(210deg) saturate(1.6) brightness(1.2)', note: 'Tiny lights drift across it at night. Looks only.' },
    { id: 'hearthfire_crown_red', n: 'Hearthfire crown (red)', t: 'cosmetic', tier: 'rare', w: 0.0005, p: 1500000, icon: 'warden_crown', fx: 'hue-rotate(-30deg) saturate(2.6) brightness(1.2)', note: 'A crown that glows like embers. Won only from the wishing well.' },
    { id: 'hearthfire_crown_blue', n: 'Hearthfire crown (blue)', t: 'cosmetic', tier: 'rare', w: 0.0005, p: 1500000, icon: 'warden_crown', fx: 'hue-rotate(180deg) saturate(2.4) brightness(1.25)', note: 'A crown that glows like moonlit water. Won only from the wishing well.' },
    { id: 'hearthfire_crown_green', n: 'Hearthfire crown (green)', t: 'cosmetic', tier: 'rare', w: 0.0005, p: 1500000, icon: 'warden_crown', fx: 'hue-rotate(80deg) saturate(2.4) brightness(1.2)', note: 'A crown that glows like spring leaves. Won only from the wishing well.' },
    { id: 'hearthfire_crown_gold', n: 'Hearthfire crown (gold)', t: 'cosmetic', tier: 'rare', w: 0.0005, p: 1500000, icon: 'warden_crown', fx: 'saturate(2.2) brightness(1.35)', note: 'A crown of living gold light. Won only from the wishing well.' },
  ];
  // the rest of the pulls give a handful of coins back
  const WELL_COINS = 0.0198; // share of pulls that refund 2x the pull (a "lucky splash")
  H.iconFx = H.iconFx || {};
  for (const c of CHASE) {
    if (H.items.some((x) => x.id === c.id)) continue;
    const mon = H.mons.find((m) => m.id === c.from); const perHr = c.perHr || (mon ? mon.kph : 192);
    const hours = c.odds / perHr; c.hours = hours;
    H.items.push({ id: c.id, n: c.n, t: c.t, s: 'combat', lv: c.lv, p: (H.chaseP && H.chaseP[c.id]) || Math.round(hours * 30000 / 100) * 100, v: 1, fl: 0, ev: 0, st: 0, u: 1, rec: 'days', slot: c.slot, sinks: [], heals: 0, note: c.note, chase: 1 });
    if (mon) mon.dr[c.id] = 1 / c.odds;
    else if (c.from === 'pit') { /* handled by pitHour */ }
    else { const a = H.acts.find((x) => x.id === 'a16'); if (a) a.out.push([c.id, 1 / c.odds]); }
    H.icons[c.id] = H.icons[c.icon]; H.iconFx[c.id] = c.fx;
  }
  for (const c of WELL) {
    if (H.items.some((x) => x.id === c.id)) continue;
    H.items.push({ id: c.id, n: c.n, t: c.t, s: 'general', lv: 1, p: c.p, v: c.tier === 'rare' ? 1 : c.tier === 'ok' ? 20 : 120, fl: 0, ev: 0, st: 0, u: c.tier === 'rare' ? 1 : 0, rec: '', slot: '', sinks: [], heals: 0, note: c.note, well: c.tier });
    // recoloured icons drawn into icons/well.png, in WELL order
    H.icons[c.id] = [WELL.indexOf(c), 0, 'well']; delete H.iconFx[c.id];
  }
  // items that come later, with rules 3: they have a number from the start, but no place on the server until then (addLater)
  const LATER = (H.later && H.later[3]) || { items: [], acts: [], change: {} }; { const had = H.items.findIndex((x) => x.id === (LATER.items[0] || {}).id); if (had < 0) H.items.push(...LATER.items); }
  const IT = H.items, FIRST_IT = IT.length - LATER.items.length, IX = {}; IT.forEach((it, i) => (IX[it.id] = i));
  let ACTS, BY_SK, MAKERS, REQ, USES; // what players can do, and who can make and use each item: see tables()
  const MONS = H.mons.map((m) => ({ ...m, drI: Object.entries(m.dr).map(([id, r]) => [IX[id], r]).filter((x) => x[0] !== undefined) }));
  const FIGHTS = MONS.filter((m) => !m.boss).sort((a, b) => b.lv - a.lv);
  const BOSSES = MONS.filter((m) => m.boss);
  // rocks and trees are competed for: each spot gives at most so much an hour, shared by whoever works it
  // CFG.rocks: model 'compete' (one player per rock, the first to get the ore takes it), 'shared' (everyone at a rock mines it at once) or 'none' (unlimited)
  const CFG = { rocks: 'compete', perPlace: 3, respawnMult: 1, sinks: true, pit: true, offerings: true, pitFee: 250000, well: true, wellCost: 1000000, wellWin: 0.20, burn: 'value', burnR: 1.2, burnXp: 'exchange', deathFee: 0.05, deathCap: 1000000 };
  const SPOT = {};
  function buildSpots() {
    for (const k in SPOT) delete SPOT[k];
    if (CFG.rocks === 'none') return;
    ACTS.forEach((x) => {
      if (!x.gather || (x.sk !== 'mining' && x.sk !== 'woodcutting')) return;
      const n = (H.nodes || []).find((nd) => nd.out === IT[x.outI[0][0]].id && nd.sk === x.sk); if (!n || !n.avg) return;
      const rocks = Math.max(1, n.places) * CFG.perPlace, resp = n.respawn * CFG.respawnMult;
      SPOT[x.id] = { rocks, avg: n.avg, secs: n.secs, resp, cap: rocks * 3600 * n.avg / (n.avg * n.secs + resp), name: n.id };
    });
  }
  function spotCap(sp, who) {
    if (CFG.rocks !== 'shared') return sp.cap;
    const k = Math.max(1, who / sp.rocks); // several players on one rock empty it faster, then all wait for the respawn
    return sp.rocks * 3600 * sp.avg / (sp.avg * sp.secs / k + sp.resp);
  }
  const FOODS = IT.filter((x) => x.t === 'food' && x.heals).sort((a, b) => b.lv - a.lv);
  const ARROWS = IT.filter((x) => x.t === 'ammo').sort((a, b) => b.lv - a.lv);
  const GLYPHS = ['ember_glyph', 'star_glyph', 'spark_glyph'].filter((id) => IX[id] !== undefined).map((id) => IT[IX[id]]);
  const ix = (id) => IX[id];
  const DROPPERS = {}; MONS.forEach((mo) => mo.drI.forEach(([ii]) => { (DROPPERS[ii] = DROPPERS[ii] || []).push(mo); }));
  function tables(later) {
    const list = later ? [...H.acts.map((a) => (LATER.change[a.id] ? { ...a, ...LATER.change[a.id] } : a)), ...LATER.acts] : H.acts;
    ACTS = list.map((a) => ({ ...a, s: SKI[a.sk], inI: a.in.map(([id, q]) => [IX[id], q]), outI: a.out.map(([id, q]) => [IX[id], q]) })).filter((a) => a.s !== undefined);
    BY_SK = SK.map((s) => ACTS.filter((a) => a.sk === s).sort((a, b) => b.lv - a.lv));
    MAKERS = {}; ACTS.forEach((a) => a.outI.forEach(([ii]) => { (MAKERS[ii] = MAKERS[ii] || []).push(a); }));
    REQ = IT.map((it, ii) => { const r = []; (MAKERS[ii] || []).forEach((x) => r.push([x.s, x.lv])); (DROPPERS[ii] || []).forEach((mo) => r.push([8, mo.lv + (mo.boss ? 6 : -2)])); return r; });
    if (REAL) IT.forEach((it, i) => { if (REQ[i].length || H.shops[it.id] || !/_leather$/.test(it.id)) return; const h = IX[it.id.replace(/_leather$/, '_hide')]; if (h !== undefined) REQ[i] = REQ[h]; }); // tanned hides come from whoever can get the hide
    USES = IT.map(() => []); ACTS.forEach((x) => x.inI.forEach(([ii]) => USES[ii].push([x.s, x.lv])));
  }
  tables(false);

  // Places that are in the server's sums but not in the game yet. Take a word out when the place opens, and its items are
  // back in the Exchange, the economy window and the wiki. The server itself doesn't read this, so nothing about it changes.
  const SHUT = ['well', 'cinder_keep'];
  const topLv = XP.length, HIDDEN = new Set();
  IT.forEach((it, i) => { // an item is hidden if all the places it comes from are shut, and the server's own players can't get it there either
    if (i >= FIRST_IT || MAKERS[i] || H.shops[it.id]) return; const dr = DROPPERS[i] || [];
    if (it.well ? SHUT.includes('well') : dr.length && dr.every((mo) => mo.boss && mo.lv + 6 > topLv && SHUT.some((k) => mo.id.startsWith(k)))) HIDDEN.add(it.id);
  });
  const hidden = (id) => HIDDEN.has(id);

  // gear sets per fighting style: slot -> items sorted best first
  function gearTable(test) { const t = {}; IT.forEach((x) => { if ((x.t === 'armour' || x.t === 'weapon') && !x.u && test(x)) { const s = x.slot === 'two-handed' ? 'hand' : x.slot; (t[s] = t[s] || []).push(x); } }); for (const s in t) t[s].sort((a, b) => b.lv - a.lv); return t; }
  const GEAR = {
    melee: gearTable((x) => (H.moreGear && x.s === 'crafting' && /_cloak$/.test(x.id)) || x.s === 'smithing' && (H.moreGear ? /(helm|chestplate|greaves|shield|sword|boots|gauntlets)/ : /(helm|chestplate|greaves|shield|sword)/).test(x.id)),
    ranged: gearTable((x) => (x.s === 'crafting' && (H.moreGear ? /leather|_cloak$/ : /leather/).test(x.id)) || (x.s === 'fletching' && /_bow$/.test(x.id))),
    magic: gearTable((x) => (x.s === 'crafting' && (H.moreGear ? /(hat|skirt|robe|gloves|shoes|_cloak)$/ : /(hat|skirt|robe)$/).test(x.id) && !/leather/.test(x.id)) || (x.s === 'fletching' && /_staff$/.test(x.id))),
  };
  // rules 4: rings and amulets, [item, how good it is, for which fighting style (all if none is given)], after their combat stats in items.json.
  // Agate and gold are as good as each other, so players buy the cheaper one. The rare monster drops at the end of the amulets are
  // bought by the rich (richHour), here they only keep their wearer from changing to something worse.
  const JEWELS = {
    ring: [['starglass_ring', 9], ['garnet_ring', 6], ['amethyst_ring', 4], ['gold_ring', 2], ['agate_ring', 2], ['silver_ring', 1], ['lucky_coin', 0.9]],
    neck: [['starglass_amulet', 13], ['garnet_amulet', 9], ['golem_heart', 8], ['amethyst_amulet', 6], ['hag_eye', 5, 'magic'], ['gold_amulet', 3], ['agate_amulet', 3], ['silver_amulet', 1.5], ['living_stone', 14], ['frostmaw_heartstone', 15]],
  }, RARE_JEWEL = 0.03; // of the crowd, how many go after a rare drop (as for the chase drops)
  const TOOLS = { woodcutting: IT.filter((x) => /_hatchet$/.test(x.id)).sort((a, b) => b.lv - a.lv), mining: IT.filter((x) => /_pickaxe$/.test(x.id)).sort((a, b) => b.lv - a.lv) };

  // ---------- names (original) ----------
  const FIRST = ['Bram', 'Edda', 'Corin', 'Maud', 'Rook', 'Ysolde', 'Piers', 'Hesta', 'Alwin', 'Gilly', 'Odo', 'Nell', 'Fenn', 'Rowan', 'Sabine', 'Tobin', 'Wren', 'Ivo', 'Kestrel', 'Marla', 'Osric', 'Pell', 'Quill', 'Rhea', 'Silas', 'Tilda', 'Ulric', 'Vesna', 'Wat', 'Yara', 'Aldo', 'Bryn', 'Cass', 'Dunstan', 'Elsa', 'Frey', 'Garth', 'Hollis', 'Isla', 'Jory', 'Kit', 'Lark', 'Merrin', 'Nim', 'Orla', 'Perrin', 'Ros', 'Seren', 'Talbot', 'Una', 'Viggo', 'Willa', 'Ash', 'Berit', 'Cobb', 'Dell', 'Emrys', 'Flint', 'Greer', 'Hob'];
  const LAST = ['Netley', 'Ashworth', 'Copperhand', 'Ladle', 'Brook', 'Thatch', 'Millward', 'Oakes', 'Fairweather', 'Hollin', 'Tanner', 'Greaves', 'Wick', 'Marsh', 'Stone', 'Fletch', 'Ember', 'Barrow', 'Holt', 'Fen', 'Pike', 'Reed', 'Crane', 'Moss', 'Rook', 'Drummond', 'Blackwood', 'Hale', 'Tallow', 'Quarry'];
  const STYLES = { gatherer: 'Gatherer', crafter: 'Crafter', fighter: 'Fighter', allround: 'All-rounder', merchant: 'Flipper', runner: 'Shop runner' };
  const SW = {
    gatherer: [3, 3, 3, .3, .4, .2, .2, .2, .3],
    crafter: [.6, .6, .4, 3, 2, 3, 3, 1, .2],
    fighter: [.2, .2, .6, .3, 1, .2, .2, .4, 6],
    allround: [1, 1, 1, 1, 1, 1, 1, 1, 1.5],
    merchant: [.5, .5, .5, .3, .3, .3, .3, .2, .5],
    runner: [.5, .5, .5, .3, .3, .3, .3, .2, .5],
  };

  // ---------- state ----------
  let S; // whole world state
  function newItemState(it, i) {
    const shop = H.shops[it.id];
    return {
      i, it, P0: it.p * SCALE, lp: log(Math.max(0.05, it.p * SCALE)), traded: false, firstT: -1,
      S: 0, B: 0, G: 0, fS: 0, fD: 0, agS: 0, agD: 0, oneoff: 0, baseS: 0, baseD: 0, makers: 0, users: 0,
      floor: (it.fl || 0) * SCALE, shopP: shop ? shop.price * SCALE : 0, shopFlow: shop ? shop.perMin * WORLDS : 0,
      ema: log(Math.max(0.05, it.p * SCALE)), hrTrades: 0, hrBought: 0, hrDemand: 0, hrSupply: 0, lastHrVol: 0,
      buyFill: 1, sellFill: 1, vol24: new Float32Array(24), avail: !!shop,
      h1: new Float32Array(MIN1).fill(NaN), hH: new Float32Array(HR * 60 / 60).fill(NaN),
      evD: 1, evS: 1, listings: [], wants: [], lastTr: -1e9,
    };
  }

  function setRule() { for (const [n, from] of S.rules) if (S.t >= from && n > S.rule) S.rule = n; }
  const ruled = (n) => S.rule >= n; // is this set of rules in force by now?
  function reset(opts = {}) {
    seed = opts.seed || 7;
    if (opts.cfg) Object.assign(CFG, opts.cfg);
    tables(false); buildSpots();
    S = {
      t: 8 * 60, // Day 1, 08:00
      items: IT.slice(0, FIRST_IT).map(newItemState),
      agents: [], nextId: 1, chaseLog: [], coin: { monsters: 0, stores: 0, tax: 0, shops: 0, repairs: 0, fees: 0, pit: 0, well: 0, wellBack: 0, death: 0, house: 0, masterwork: 0, cosmetics: 0 }, pit: { tries: 0, deaths: 0, wins: 0, lostValue: 0 }, wellStats: { pulls: 0, rares: 0, byItem: {}, sales: [], firstPull: null }, sunk: {}, actStats: {}, spotUse: {}, spotLast: {}, spotWho: {}, news: [], feed: [], pendingFeed: [], events: [], firsts: {},
      player: { coins: 10000 * SCALE, pack: {}, offers: [], limitUsed: {}, history: [], log: opts.log || null, played: 0, made: 0 }, // log: see 'your offers, kept' below
      rich: 0, got: {}, workers: [], coinToss: (opts.seed || 7) ^ 0x5bd1e995, rules: opts.rules || [], rule: 0, longFrom: opts.longFrom || 0, extra: opts.extra || [],
      stats: { joined: 0, quit: 0 }, merchOnline: 0,
    };
    setRule(); if (ruled(3)) addLater(); const p = S.player.pack;
    Object.assign(p, { oak_logs: 6000, willow_logs: 2500, iron_bar: 600, raw_trout: 400, trout: 150, steel_sword: 25, bronze_arrow: 2000, feather: 3000 });
    if (POP) { S.week = opts.week || []; for (let k = 0; k < POP.start; k++) addAgent(null, S.t); } // a server that opens with its players already there
    else for (let k = 0; k < 60; k++) addAgent(null, 8 * 60 + Math.floor(rnd() * 14 * 60));
    return S;
  }

  // rules 3: the later items join the server
  function addLater() {
    S.later = true; tables(true); buildSpots();
    for (let i = FIRST_IT; i < IT.length; i++) S.items.push(newItemState(IT[i], i));
    if (!S.agents.length) return; // a server that starts with them
    for (const a of S.agents) if (a.act && a.act.act) a.act = { ...a.act, act: ACTS.find((x) => x.id === a.act.act.id) }; // whoever was binding with the old shard needs the new one from now on
    baseFlows();
  }

  function addAgent(style, joinT, opt = {}) {
    if (!style) style = wpick(['gatherer', 'crafter', 'fighter', 'allround', 'merchant', 'runner'], [26, 24, 26, 14, 6, 4]);
    const r = rnd();
    let hpd = opt.hpd;
    if (!hpd && POP) { let k = 0, x = r; while (k < POP.hours.length - 1 && x >= POP.hours[k][0]) x -= POP.hours[k++][0]; const [, lo, hi] = POP.hours[k]; hpd = lo + Math.floor(rnd() * (hi - lo + 1)); } // [share of players, from, to hours a day]
    else if (!hpd) hpd = r < 0.4 ? 1 + Math.floor(rnd() * 2) : r < 0.82 ? 3 + Math.floor(rnd() * 2) : 7 + Math.floor(rnd() * 4);
    const a = {
      id: S.nextId++, name: opt.name || pick(FIRST) + ' ' + pick(LAST), style, hpd, sh: Math.floor(rnd() * 24), join: joinT,
      quit: -1, eff: 0.7 + rnd() * 0.3, xp: new Float64Array(9), lv: new Uint8Array(9).fill(1),
      coins: 25 * SCALE, rate: 0, bank: {}, act: null, actLeft: 0, gear: {}, tools: {},
      sub: wpick(['melee', 'ranged', 'magic'], [6, 3, 2]), log: [], earned: 0, spent: 0, flipProfit: 0, holds: {},
      drops: 0, best: null, earnBy: {}, house: 0, mw: 0, cosm: 0, weight: opt.weight || 1, foodX: opt.foodX || 1, online: false, peak: 0, tag: opt.tag || '',
      habit: wpick(['steady', 'patient', 'quick'], [5, 3, 2]),
    };

    S.agents.push(a); S.stats.joined++;
    return a;
  }

  // ---------- helpers ----------
  const price = (m) => exp(m.lp);
  // ---------- devoted players (rules 2 on) ----------
  // One skill is their main one: 4 hours in 5 go to it. They play 8 hours every day, weekends too, and never quit.
  // They log on with a day of 8 hours behind them, a night's sleep later. That day is worked out from this server's own last
  // 24 hours: what was really traded each hour, and at what price. They could buy or sell at most a quarter of it, or
  // what shops sell, and only with the coins they'd earned. So they bring no items the server never had, only levels
  // (DAY_CAP at most), coins, and tools and gear they buy on arrival. The past itself stays as it was.
  const DAY_CAP = 50, DEVOTED = [ // name, style, main skill, what the rest of the day goes to
    ['Corwin Axley', 'gatherer', 'woodcutting', 'mining'], ['Dorrin Pitt', 'gatherer', 'mining', 'woodcutting'], ['Selka Tidewell', 'gatherer', 'fishing', 'woodcutting'],
    ['Marnie Crumb', 'crafter', 'cooking', 'fishing'], ['Hadric Vane', 'fighter', 'combat', 'fishing'],
  ];
  function firstDay(a, other) {
    const h0 = Math.max(9, Math.floor(S.t / 60) - 23), pace = a.eff * 0.9 / 4, stash = {}; // by the quarter of an hour; a tenth of it goes to walking and waiting
    const add = (s, xp) => { a.xp[s] = Math.min(a.xp[s] + xp, XP[DAY_CAP - 1]); a.lv[s] = lvOf(a.xp[s]); };
    for (let k = 0; k < 32; k++) {
      const h = h0 + (k >> 2), was = (m) => { const v = m.hH[h % m.hH.length]; return v === v ? v : 0; }; // that hour's price, 0 if it had never been traded
      const share = (m) => (was(m) ? m.vol24[h % 24] / CROWD / 16 : 0), cost = (m) => (m.shopP && (!was(m) || m.shopP < was(m)) ? m.shopP : was(m));
      const sell = (m, n) => { const q = Math.min(n, share(m)); a.coins += q * was(m) * (1 - TAX); };
      const gather = (s, part) => { // returns what they got
        let x = null, n = 0, top = -1, each = 0; // what they can pay the bait for, or else what needs none
        for (const y of BY_SK[s]) { if (y.lv > a.lv[s] || !y.inI.every(([i]) => S.items[i].shopP)) continue; const c = y.inI.reduce((p, [i, q]) => p + q * S.items[i].shopP, 0), k = Math.min(y.ph * pace * part, c ? a.coins / c : Infinity), v = y.xpH * k / y.ph; if (v > top) { top = v; x = y; n = k; each = c; } }
        if (!x) return null; a.coins -= n * each; add(s, top); return [x.outI[0][0], n];
      };
      const s = k % 5 === 4 ? SKI[other] : a.main;
      if (s === 8) {
        const mon = FIGHTS.find((f) => f.lv <= a.lv[8] + 2) || FIGHTS[FIGHTS.length - 1], need = (3 + mon.lv * 0.3) * 2; let best = Infinity;
        for (const f of FOODS) { const m = S.items[IX[f.id]]; if (f.lv <= mon.lv + 6 && f.heals * 5 >= mon.lv && (m.shopP || share(m) * f.heals >= need)) best = Math.min(best, cost(m) / f.heals); }
        const fed = best < Infinity ? Math.min(1, a.coins / (need * best)) : 0, kills = mon.kph * pace * (0.4 + 0.6 * fed); if (fed) a.coins -= need * best * fed; // without food they fight slower
        a.coins += kills * mon.coins * SCALE; add(8, mon.xpk * kills); for (const [i, r] of mon.drI) sell(S.items[i], kills * r);
      } else if (BY_SK[s].some((x) => x.gather)) { const g = gather(s, 1); if (g) { if (a.main === SKI.cooking) stash[g[0]] = (stash[g[0]] || 0) + g[1]; else sell(S.items[g[0]], g[1]); } }
      else { // cooking: what they caught, then what was for sale. When there's too little, back to the water
        let left = 1;
        for (const x of BY_SK[s].filter((y) => y.lv <= a.lv[s] && y.inI.length === 1).sort((p, q) => q.xpH - p.xpH)) {
          const i = x.inI[0][0], m = S.items[i], c = cost(m), own = Math.min(stash[i] || 0, x.ph * pace * left), buy = c ? Math.min(x.ph * pace * left - own, m.shopP ? Infinity : share(m), a.coins / c) : 0, n = own + buy; if (n <= 0) continue;
          if (own) stash[i] -= own; a.coins -= buy * c; add(s, x.xpH * n / x.ph); sell(S.items[x.outI[0][0]], n); left -= n / (x.ph * pace); if (left < 0.05) break;
        }
        if (left > 0.05) { const g = gather(SKI.fishing, left); if (g) stash[g[0]] = (stash[g[0]] || 0) + g[1]; }
      }
    }
    a.coins = Math.max(0, Math.floor(a.coins));
  }
  function buyOne(a, list, lv) { // the best one for their level that's really for sale and that they can pay for
    for (const x of list) { if (x.lv > lv) continue; const m = S.items[IX[x.id]], p = m.shopP && (!m.traded || m.shopP < price(m)) ? m.shopP : m.traded && m.sellFill > 0.02 ? price(m) : 0; if (p && p <= a.coins) { a.coins -= p; a.spent += p; return x.id; } }
  }
  function devotedJoin() {
    if (S.devoted || !ruled(2) || (H.joinCap && S.t <= H.joinCap.at)) return; // on a new server, not before you're there
    S.devoted = true;
    for (const [name, style, main, other] of DEVOTED) {
      const a = addAgent(style, S.t, { name, hpd: 8, tag: 'devoted' }); a.main = SKI[main]; a.eff = 0.95; a.sh = Math.floor(S.t / 60) % 24; a.sub = 'melee'; firstDay(a, other);
      for (const sk of ['woodcutting', 'mining']) { const id = buyOne(a, TOOLS[sk], a.lv[SKI[sk]]); if (id) a.tools[sk] = id; }
      if (style === 'fighter') for (const slot in GEAR.melee) { const id = buyOne(a, GEAR.melee[slot], a.lv[8]); if (id) a.gear[slot] = id; }
      a.peak = a.coins; a.act = chooseActivity(a); a.actLeft = 1 + Math.floor(rnd() * 3); a.online = true;
      alog(a, 'Logged on for the day, after 8 hours of play yesterday'); news(a.name + ' logged on for another long day of ' + (style === 'fighter' ? 'fighting' : main) + '.', 'level', a);
    }
  }
  function worth(a) { let w = a.coins; for (const k in a.bank) w += a.bank[k] * price(S.items[IX[k]]); for (const k in a.holds) w += a.holds[k].q * price(S.items[IX[k]]); return w; }
  function bankAdd(a, id, q) { if (q <= 0) return; a.bank[id] = (a.bank[id] || 0) + q; }
  function bankTake(a, id, q) { const h = a.bank[id] || 0; const t = Math.min(h, q); if (t > 0) { a.bank[id] = h - t; if (a.bank[id] <= 0) delete a.bank[id]; } return t; }
  function alog(a, text) { a.log.unshift([S.t, text]); if (a.log.length > 30) a.log.pop(); }
  function news(text, kind, a, itemId) { S.news.unshift({ t: S.t, text, kind, who: a ? a.id : 0, item: itemId || '' }); if (S.news.length > 80) S.news.pop(); }
  function queueFeed(a, side, m, q, p) { if (q <= 0) return; S.pendingFeed.push({ t: S.t + Math.floor(rnd() * 60), who: a.id, name: a.name, side, item: m.it.id, q: Math.round(q), p }); }

  function addFlow(m, side, perHour, a) {
    // agent's own hourly amount -> crowd flow per minute
    const v = (perHour * CROWD * a.weight * AGW) / 60;
    if (side === 's') m.agS += v; else m.agD += v;
  }

  // ---------- agent hour ----------
  function chooseActivity(a) {
    if (a.style === 'merchant' && a.flipping && rnd() < 0.8) return { kind: 'flip', text: 'Flipping on the Exchange' };
    if (a.style === 'runner' && rnd() < 0.7) return { kind: 'run', text: 'Running shops' };
    const w = SW[a.style].map((x, i) => x * (a.style === 'allround' ? 1 / (1 + a.lv[i] / 8) : 1));
    if (S.events.some((e) => e.kind === 'boss' && e.end > S.t)) w[8] *= 2.2;
    for (let k = 0; k < 8; k++) { const b = BY_SK[k].find((x) => x.lv <= a.lv[k]); if (b) w[k] *= clamp(1 + profitH(b) / (Math.abs(a.rate) + 600 * SCALE), 0.4, 3); }
    for (let tries = 0; tries < 4; tries++) {
      if (a.main !== undefined) { w[a.main] = 0; w[a.main] = tries ? 0 : w.reduce((p, q) => p + q, 0) * 4; } // devoted players: 4 times in 5
      const s = wpick([0, 1, 2, 3, 4, 5, 6, 7, 8], w);
      if (s === 8) {
        const cb = a.lv[8];
        if (CFG.pit && cb >= 62 && a.coins > CFG.pitFee * 15 && rnd() < 0.18) return { kind: 'pit', text: 'Fighting in the Cinder Pit' };
        const boss = BOSSES.filter((b) => cb >= b.lv + 6);
        if (boss.length && rnd() < 0.12) { const b = pick(boss); return { kind: 'fight', mon: b, text: 'Fighting ' + b.n }; }
        const ok = FIGHTS.filter((f) => f.lv <= cb + 2);
        if (!ok.length) continue;
        const m = rnd() < 0.7 ? ok[0] : ok[Math.min(ok.length - 1, 1 + Math.floor(rnd() * 3))];
        return { kind: 'fight', mon: m, text: 'Fighting ' + m.n.toLowerCase() };
      }
      const list = BY_SK[s].filter((x) => x.lv <= a.lv[s]);
      const ok = list.filter((x) => x.inI.every(([ii, q]) => (a.bank[IT[ii].id] || 0) >= q * 20 || S.items[ii].avail));
      if (!ok.length) continue;
      // most players train the best method they have; some pick an older one
      const top = ok.slice(0, 5);
      // players weigh XP against what an hour of it earns at today's prices
      const sc = top.map((x) => { const pr = profitH(x); let v = Math.max(0.05, x.xpH / top[0].xpH + clamp(pr / (Math.abs(a.rate) + 400 * SCALE), -0.8, 3)); const sp = SPOT[x.id], l = S.spotLast[x.id]; if (sp && l && l.used >= spotCap(sp, l.who || 1) * 0.95) v *= 0.3; return v; });
      const act = wpick(top, sc.map((v, k) => v * (k === 0 ? 1.6 : 1)));
      return { kind: act.gather ? 'gather' : 'make', act, text: act.verb + ' ' + IT[act.outI[0][0]].n.toLowerCase() + ' (' + SKN[s] + ' ' + a.lv[s] + ')' };
    }
    const g = BY_SK[0].filter((x) => x.lv <= a.lv[0]);
    return { kind: 'gather', act: g[g.length - 1] ? g[0] : BY_SK[0][BY_SK[0].length - 1], text: 'Chopping oaks' };
  }

  function profitH(x) {
    let v = 0; for (const [ii, q] of x.outI) v += q * exp(S.items[ii].lp); for (const [ii, q] of x.inI) v -= q * exp(S.items[ii].lp);
    return v * x.ph;
  }
  function sellHour(a, id, keep) {
    // list what isn't needed; sells part of it this hour at the going price
    const m = S.items[IX[id]]; const have = (a.bank[id] || 0) - (keep || 0);
    if (have <= 0) return;
    if (m.hold) { m.listings.push({ who: a.id, name: a.name, q: have, p: price(m) }); return; }
    const u = a.habit === 'patient' ? 0.03 : a.habit === 'quick' ? -0.02 : 0.005;
    const p = price(m) * (1 + u);
    if (m.floor && p < m.floor * 1.05 && rnd() < 0.5) { // sell to a general store instead
      const q = bankTake(a, id, have); a.coins += q * m.floor; a.earned += q * m.floor; S.coin.stores += q * m.floor * CROWD; return;
    }
    const frac = clamp(m.sellFill * (u <= 0 ? 1 : exp(-u / 0.04)) * (0.6 + rnd() * 0.4), 0.05, 1);
    const q = Math.floor(have * frac);
    if (q > 0) { bankTake(a, id, q); const c = q * p * (1 - TAX); S.coin.tax += q * p * TAX * CROWD; a.coins += c; a.earned += c; queueFeed(a, 'sold', m, q, p); m.traded = true; }
    const rest = (a.bank[id] || 0) - (keep || 0);
    if (rest > 0) m.listings.push({ who: a.id, name: a.name, q: rest, p });
  }

  function buyHour(a, id, need, maxMult = 2.5) {
    // buy what's needed from the market, limited by coins and how much is for sale
    const m = S.items[IX[id]]; if (need <= 0) return 0;
    const p = price(m);
    const fromBank = bankTake(a, id, need); let got = fromBank; const rest = need - fromBank;
    if (rest <= 0) return got;
    if (!m.traded && !m.shopP) { m.wants.push({ who: a.id, name: a.name, q: rest, p: m.P0 * 1.2 }); return got; }
    if (p > m.P0 * maxMult * 3 && m.shopP && m.shopP < p) { /* buy at the shop instead */ const q = Math.min(rest, Math.floor(a.coins / m.shopP)); a.coins -= q * m.shopP; a.spent += q * m.shopP; S.coin.shops += q * m.shopP * CROWD; return got + q; }
    // how much they'll pay depends on what an hour of their time earns
    const dear = p / m.P0;
    const share = dear > maxMult && a.rate < rest * p * 1.5 ? 0.35 : 1; // poorer players buy less when it's dear
    const q = Math.min(Math.floor(rest * share * clamp(m.buyFill, 0.1, 1)), Math.floor(a.coins / p));
    if (q > 0) { a.coins -= q * p; a.spent += q * p; got += q; queueFeed(a, 'bought', m, q, p); }
    if (rest - q > 0) m.wants.push({ who: a.id, name: a.name, q: rest - q, p: p * 0.98 });
    return got;
  }

  function upgradeGear(a) {
    const style = a.style === 'fighter' || a.lv[8] >= 10 ? a.sub : null;
    if (style) {
      const t = GEAR[style];
      for (const slot in t) {
        const best = t[slot].find((x) => x.lv <= a.lv[8]);
        if (!best || a.gear[slot] === best.id) continue;
        const m = S.items[IX[best.id]];
        if (!REAL || a.coins >= price(m)) m.oneoff += CROWD * a.weight; // the crowd behind this NPC wants one too
        if ((a.bank[best.id] || 0) > 0) { bankTake(a, best.id, 1); a.gear[slot] = best.id; alog(a, 'Put on ' + best.n); continue; }
        if (m.traded && m.sellFill > 0.02 && a.coins >= price(m)) { a.coins -= price(m); a.spent += price(m); a.gear[slot] = best.id; queueFeed(a, 'bought', m, 1, price(m)); alog(a, 'Bought ' + best.n + ' for ' + fmt(price(m))); }
        else m.wants.push({ who: a.id, name: a.name, q: 1, p: price(m) * 1.1 });
      }
    }
    for (const sk of ['woodcutting', 'mining']) {
      const best = TOOLS[sk].find((x) => x.lv <= a.lv[SKI[sk]]);
      if (!best || a.tools[sk] === best.id || SW[a.style][SKI[sk]] < 1) continue;
      const m = S.items[IX[best.id]]; if (!REAL || a.coins >= price(m)) m.oneoff += CROWD * a.weight * (ruled(1) ? 1 : 0.5);
      if (m.traded && a.coins >= price(m)) { a.coins -= price(m); a.spent += price(m); a.tools[sk] = best.id; queueFeed(a, 'bought', m, 1, price(m)); }
    }
  }

  function wearJewels(a) {
    for (const slot in JEWELS) {
      const have = (JEWELS[slot].find((j) => j[0] === a.gear[slot]) || [0, 0])[1]; let own = null, want = null, get = null;
      const better = (x, y) => !y || x.good > y.good || (x.good === y.good && x.p < y.p);
      for (const [id, good, style] of JEWELS[slot]) {
        const i = IX[id]; if (i === undefined || good <= have || IT[i].lv > a.lv[8] || (style && style !== a.sub)) continue;
        const m = S.items[i], x = { id, good, m, p: price(m) };
        if (a.bank[id] > 0 && better(x, own)) own = x;
        if (IT[i].chase || x.p * 2 > a.coins) continue; // never more than half of what they have
        if (better(x, want)) want = x;
        if (m.traded && m.sellFill > 0.02 && better(x, get)) get = x;
      }
      if (own && !(get && get.good > own.good)) { bankTake(a, own.id, 1); a.gear[slot] = own.id; alog(a, 'Put on ' + IT[IX[own.id]].n); get = null; }
      for (const x of new Set([want, get])) if (x && (x === want || !own)) { // the crowd behind this player wants one too: they ask once, and again each day they haven't got it
        const w = a.wish || (a.wish = {}); if (w[x.id] !== undefined && S.t - w[x.id] < HR) continue;
        w[x.id] = S.t; x.m.oneoff += CROWD * a.weight * (x.m.it.u ? RARE_JEWEL : 1);
      }
      if (get) { a.coins -= get.p; a.spent += get.p; a.gear[slot] = get.id; queueFeed(a, 'bought', get.m, 1, get.p); alog(a, 'Bought ' + get.m.it.n + ' for ' + fmt(get.p)); }
      if (want && a.gear[slot] !== want.id) want.m.wants.push({ who: a.id, name: a.name, q: 1, p: want.p * 1.1 });
    }
  }

  // From rules 1 on. A pack only holds so much food, and running out ends the trip. So in a hard fight every piece also costs
  // a little of the player's time, and a bigger heal is worth paying for: the more they earn an hour, the more it's worth.
  // Nothing in an easy fight, up to a minute and a half a piece at their own level or above, three times that against a boss.
  function slotWorth(a, mon) { return Math.max(0, a.rate, a.coins * 0.03) * 0.025 * (mon.boss ? 3 : clamp((mon.lv - a.lv[8] + 10) / 10, 0, 1)); }

  // ---------- longer days, on your clock ----------
  // Change these to change who plays how long and when. [shortest, longest] hours a day, and [earliest, latest] hour they
  // log on, by your computer's clock (0 to 23). Editing them after you've played with them also reworks that stretch of the
  // server's past. They take over at S.longFrom (economy.js).
  const PLAY = {
    casual:   { hours: [4, 5],   logOn: [12, 17] },
    regular:  { hours: [6, 7],   logOn: [10, 16] },
    hardcore: { hours: [12, 12], logOn: [8, 11] }, // the devoted players and the keenest of the rest
  };
  // the same pick every replay, without using up the server's own dice
  const pickIn = (a, salt, [lo, hi]) => { let x = Math.imul(a.id * 31 + salt, 0x9e3779b1); x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x ^= x >>> 13; return lo + ((x >>> 0) % (hi - lo + 1)); };
  const longDays = () => S.longFrom && S.t >= S.longFrom;
  // your hour of the day, from the same calendar weekends use
  function localMinutes(t, ahead = 0) { // server minute t, shifted so midnight is your midnight
    const w = S.week || []; if (!w.length) return t;
    let k = w.length - 1; while (k && w[k][0] > t + ahead) k--;
    return t + (((w[k][1] - w[k][0] + 720) % 1440 + 1440) % 1440) - 720;
  }
  const localHour = () => Math.floor((localMinutes(S.t) % 1440) / 60);
  function reschedule(a) {
    if (a.long || a.tag === 'grinder' || a.tag === 'guild') return; // the event players keep their own hours
    const kind = PLAY[a.tag === 'devoted' || a.hpd >= 5 ? 'hardcore' : a.hpd >= 3 ? 'regular' : 'casual'];
    a.long = true; a.hard = kind === PLAY.hardcore; a.hpd = pickIn(a, 1, kind.hours); a.sh = pickIn(a, 2, kind.logOn);
  }
  const sinceOn = (a) => ((a.long ? localHour() : Math.floor(S.t / 60) % 24) - a.sh + 24) % 24; // hours since they logged on
  const dayLength = (a) => (!a.long && POP && a.main === undefined && weekend() ? a.hpd * POP.weekend : a.hpd); // people play longer at weekends

  // Your "keep them on" button. Each press is kept in the save as [server minute, hours] and played back there on every replay.
  function keepOn(hours) {
    let n = 0;
    for (const a of S.agents) {
      if (a.quit >= 0 || a.join > S.t) continue; if (longDays()) reschedule(a); if (!a.hard) continue;
      const left = sinceOn(a) < dayLength(a) || S.t < a.until ? Math.max(0, minutesOn(a)) : 0; // still on: add to the end. Logged off: come back now
      a.until = S.t + left + hours * 60; a.online = true; n++;
      if (!a.act && !a.job) { a.act = chooseActivity(a); a.actLeft = 1 + Math.floor(rnd() * 3); }
    }
    return n;
  }
  function addHours(hours) { S.extra.push([S.t, hours]); return keepOn(hours); }

  function agentHour(a) {
    if (longDays()) reschedule(a);
    const on = S.t < a.until || sinceOn(a) < dayLength(a);
    a.online = on;
    if (a.job && workHour(a, on)) return; // busy with a well-paid offer of yours
    if (!on) { if (a.trip) { for (const id in a.trip.loot) bankAdd(a, id, a.trip.loot[id]); a.trip = null; } a.act = null; a.lastW = null; return; }
    if (!a.act || a.actLeft <= 0) { a.act = chooseActivity(a); a.actLeft = 1 + Math.floor(rnd() * 3); }
    a.actLeft--;
    const act = a.act; const e = a.owe > 0 ? a.eff * (1 - payBack(a)) : a.eff;
    // everyone teleports now and then
    if (rnd() < 0.4) { const g = IX.travel_glyph; if (g !== undefined) { buyHour(a, 'travel_glyph', 2); addFlow(S.items[g], 'd', 2, a); } }
    if (act.kind === 'gather' || act.kind === 'make') {
      const x = act.act; let rate = x.ph * e;
      for (const [ii, q] of x.inI) { const need = rate * q; addFlow(S.items[ii], 'd', need, a); const got = buyHour(a, IT[ii].id, Math.ceil(need)); rate = Math.min(rate, got / q); }
      const sp = SPOT[x.id];
      if (sp) {
        S.spotWho[x.id] = (S.spotWho[x.id] || 0) + 1; const left = spotCap(sp, S.spotWho[x.id]) - (S.spotUse[x.id] || 0);
        if (rate > left) { rate = Math.max(0, left); if (rate < x.ph * e * 0.5) { a.actLeft = 0; if (rnd() < 0.15) alog(a, 'Lost the race for ' + sp.name + ' ' + (x.sk === 'mining' ? 'rocks' : 'trees') + ' to other players'); } }
        S.spotUse[x.id] = (S.spotUse[x.id] || 0) + rate;
        if (rate <= 0) return;
        const who = S.spotWho[x.id]; act.text = act.text.replace(/ · .*$/, '') + (who > 1 ? ' · ' + (who - 1) + ' other' + (who > 2 ? 's' : '') + ' here' : '');
      }
      if (!sp && rate < x.ph * e * 0.3) {
        // short of materials: make or gather the scarcest one yourself next hour
        let worst = null, wr = Infinity;
        for (const [ii, q] of x.inI) { const have = (a.bank[IT[ii].id] || 0) / q; if (have < wr) { wr = have; worst = ii; } }
        const g = worst == null ? null : ACTS.filter((y) => y.outI.some(([oi]) => oi === worst) && a.lv[y.s] >= y.lv).sort((p1, p2) => (p1.inI.length - p2.inI.length) || (p2.lv - p1.lv))[0];
        if (g && g !== x) { a.act = { kind: g.gather ? 'gather' : 'make', act: g, text: g.verb + ' ' + IT[g.outI[0][0]].n.toLowerCase() + ' for their ' + SKN[x.s] }; a.actLeft = 2; }
        else if (rate <= 0) a.actLeft = 0;
        if (rate <= 0) return;
      }
      let g = 0;
      for (const [ii, q] of x.outI) { const n = Math.floor(rate * q); bankAdd(a, IT[ii].id, n); addFlow(S.items[ii], 's', n, a); g += n * exp(S.items[ii].lp); }
      for (const [ii, q] of x.inI) g -= rate * q * exp(S.items[ii].lp);
      track(a, act.act.id, act.act.verb + ' ' + IT[x.outI[0][0]].n.toLowerCase(), x.lv, SKN[x.s], g);
      gainXp(a, x.s, x.xpH * e * (rate / (x.ph * e)));
      for (const [ii] of x.outI) sellHour(a, IT[ii].id, 0);
      if (x.outI.some(([ii]) => !S.firsts[IT[ii].id] && IT[ii].lv >= 20)) for (const [ii] of x.outI) firstMade(a, IT[ii]);
    } else if (act.kind === 'fight') {
      const mon = act.mon; const kills = mon.kph * e * (mon.boss ? 0.8 : 1);
      // supplies
      // food: the cheapest healing they can get among foods fit for this fight
      const heal = (3 + mon.lv * 0.3) * 8 * a.foodX * (mon.boss ? 2 : 1);
      let food = null, bestC = Infinity;
      const slot = ruled(1) ? slotWorth(a, mon) : 0;
      for (const f of FOODS) { if (f.lv > mon.lv + 6 || f.heals * 5 < mon.lv) continue; const m = S.items[IX[f.id]]; if (!m.traded && !m.avail) continue; const c = (exp(m.lp) + slot) / f.heals; if (c < bestC) { bestC = c; food = f; } }
      if (!food) food = FOODS.find((f) => f.lv <= mon.lv + 6) || FOODS[FOODS.length - 1];
      const eat = Math.ceil(heal / food.heals);
      addFlow(S.items[IX[food.id]], 'd', eat, a); buyHour(a, food.id, eat, 3);
      if (a.sub === 'ranged') { const ar = ARROWS.find((x) => x.lv <= a.lv[8]) || ARROWS[ARROWS.length - 1]; addFlow(S.items[IX[ar.id]], 'd', 70, a); buyHour(a, ar.id, 70, 3); }
      if (a.sub === 'magic') { const g = GLYPHS.find((x) => x.lv <= a.lv[8]) || GLYPHS[GLYPHS.length - 1]; addFlow(S.items[IX[g.id]], 'd', 70, a); buyHour(a, g.id, 70, 3); }
      if (CFG.sinks) {
        // coin sinks: boss entry fees and coin repairs for worn top-metal gear
        if (mon.boss) { const fee = Math.round(kills) * 600 * SCALE; a.coins -= fee; S.coin.fees += fee * CROWD; }
        for (const sl in a.gear) if (/^(cobalt|starmetal)_/.test(a.gear[sl])) { const c = exp(S.items[IX[a.gear[sl]]].lp) * 0.006; a.coins -= c; S.coin.repairs += c * CROWD; }
      }
      // deaths outside the Pit: your gear goes to a chest at the respawn point. Pay deathFee x its value to open it,
      // capped at deathCap coins, or lose it for good if you can't pay (rare). Riskier at bosses and against stronger monsters.
      if (CFG.deathFee > 0) {
        const pd = clamp((mon.boss ? 0.05 : 0.012) * (1 + Math.max(-0.7, (mon.lv - a.lv[8]) * 0.06)) * (a.habit === 'quick' ? 1.3 : a.habit === 'patient' ? 0.8 : 1) * e, 0.001, 0.3);
        if (rnd() < pd) {
          let gv = 0; for (const sl in a.gear) { const m = S.items[IX[a.gear[sl]]]; if (m) gv += exp(m.lp); }
          const fee = Math.min(CFG.deathCap, gv * CFG.deathFee); S.deaths = (S.deaths || 0) + CROWD;
          if (a.coins >= fee) { a.coins -= fee; S.coin.death += fee * CROWD; alog(a, 'Died to ' + mon.n + ' and paid ' + fmt(fee) + ' to open their death chest'); }
          else { for (const sl in a.gear) { const id = a.gear[sl]; S.sunk[id] = (S.sunk[id] || 0) + CROWD * AGW; S.deathLost = (S.deathLost || 0) + exp(S.items[IX[id]].lp) * CROWD * AGW; } a.gear = {}; alog(a, 'Died to ' + mon.n + ' and could not pay for their death chest: gear lost'); }
        }
      }
      // wear on top metals
      for (const s in a.gear) { if (/^(cobalt|starmetal)_/.test(a.gear[s]) && rnd() < 0.08) { const bar = a.gear[s].split('_')[0] + '_bar'; if (IX[bar] !== undefined) { addFlow(S.items[IX[bar]], 'd', 1, a); buyHour(a, bar, 1, 3); } } }
      // loot
      a.coins += kills * mon.coins * SCALE; a.earned += kills * mon.coins * SCALE; S.coin.monsters += kills * mon.coins * SCALE * CROWD;
      for (const [ii, r] of mon.drI) {
        const n = poisson(kills * r); if (!n) continue;
        const it = IT[ii]; bankAdd(a, it.id, n); addFlow(S.items[ii], 's', kills * r, a);
        if (it.u || it.p >= 4000) { a.drops++; alog(a, 'Got ' + (n > 1 ? n + ' x ' : '') + it.n + ' from ' + mon.n.toLowerCase()); news(a.name + ' got ' + (it.chase ? 'the extremely rare ' : it.u ? 'a rare ' : '') + it.n + ' from ' + mon.n.toLowerCase() + '!', 'drop', a, it.id); if (it.chase) S.chaseLog.push({ t: S.t, who: a.id, name: a.name, item: it.id }); if (!a.best || it.p > IT[IX[a.best]].p) a.best = it.id; }
      }
      let g = kills * mon.coins * SCALE - eat * exp(S.items[IX[food.id]].lp);
      for (const [ii, r] of mon.drI) g += kills * r * exp(S.items[ii].lp);
      track(a, mon.id, 'Fight ' + mon.n.toLowerCase(), mon.lv, 'Combat', g);
      gainXp(a, 8, mon.xpk * kills);
      for (const k of Object.keys(a.bank)) { const it = IT[IX[k]]; if (it.t === 'food' || it.t === 'ammo' || it.t === 'glyph') continue; if (it.u && rnd() < 0.5) continue; sellHour(a, k, 0); }
    } else if (act.kind === 'flip') flipHour(a);
    else if (act.kind === 'run') runHour(a);
    else if (act.kind === 'pit') pitHour(a);
    if (rnd() < 0.25) { upgradeGear(a); if (ruled(4)) wearJewels(a); }
    if (a.coins > 2e6 && rnd() < 0.2) richHour(a);
    if (CFG.offerings && rnd() < 0.2) offerHour(a);
    if (!a.selling && rnd() < 0.08) for (const c of WELL) if (c.tier === 'rare' && (a.bank[c.id] || 0) > 0) { a.selling = c.id; alog(a, 'Put ' + c.n + ' up for sale'); break; }
    const w = worth(a); if (w > a.peak) a.peak = w;
    if (a.style === 'merchant' && !a.flipping && a.coins >= BANKROLL) { a.flipping = true; alog(a, 'Saved ' + fmt(a.coins) + ' coins and started flipping'); news(a.name + ' saved up ' + fmt(a.coins) + ' coins and started flipping on the Exchange.', 'flip', a); }
    if (a.lastW != null) a.rate += (w - a.lastW - a.rate) * 0.15; a.lastW = w;
  }

  function track(a, key, label, lv, skill, g) {
    const st = S.actStats[key] || (S.actStats[key] = { label, lv, skill, earn: 0, hrs: 0, who: {} });
    st.earn += g; st.hrs++; st.who[a.id] = (st.who[a.id] || 0) + g;
    a.earnBy[key] = (a.earnBy[key] || 0) + g;
  }
  // the Cinder Pit: pay once per trip, then stay as long as you dare. Every kill makes the next one riskier.
  // Die and the trip ends: the fee is gone and so is everything you looted on that trip.
  const PIT_LOOT = [['starmetal_bar', 3], ['cobalt_bar', 5], ['uncut_starglass', 0.4]];
  function pitHour(a) {
    if (!a.pitStop) a.pitStop = a.habit === 'quick' ? 3 + Math.floor(rnd() * 2) : a.habit === 'patient' ? 8 + Math.floor(rnd() * 5) : 5 + Math.floor(rnd() * 3);
    const gear = Object.keys(a.gear).length; let g = 0, won = 0;
    for (let k = 0; k < 6; k++) {
      if (!a.trip) { if (a.coins < CFG.pitFee) break; a.coins -= CFG.pitFee; g -= CFG.pitFee; S.coin.pit += CFG.pitFee * CROWD; S.pit.tries += CROWD; a.trip = { kills: 0, loot: {} }; }
      const t = a.trip;
      const die = clamp(0.03 + 0.016 * t.kills - (a.lv[8] - 62) * 0.004 - gear * 0.002, 0.01, 0.45);
      if (rnd() < die) {
        // everything carried is lost
        let v = 0; for (const id in t.loot) { v += t.loot[id] * exp(S.items[IX[id]].lp); S.sunk[id] = (S.sunk[id] || 0) + t.loot[id] * CROWD * AGW; }
        S.pit.deaths += CROWD; S.pit.lostValue = (S.pit.lostValue || 0) + v * CROWD; g -= v;
        if (t.loot.pitfire_gauntlets) { alog(a, 'Died in the Cinder Pit carrying Pitfire gauntlets'); news(a.name + ' died in the Cinder Pit carrying the Pitfire gauntlets they had just won. Gone for good.', 'event', a, 'pitfire_gauntlets'); }
        else if (v > 1e6) alog(a, 'Died in the Cinder Pit after ' + t.kills + ' kills and lost ' + fmt(v + CFG.pitFee));
        a.trip = null; continue;
      }
      t.kills++; won++; S.pit.wins += CROWD;
      for (const [id, q] of PIT_LOOT) { if (IX[id] === undefined) continue; const n = q >= 1 ? q : (rnd() < q ? 1 : 0); if (n) t.loot[id] = (t.loot[id] || 0) + n; }
      if (rnd() < 1 / 1500) { t.loot.pitfire_gauntlets = (t.loot.pitfire_gauntlets || 0) + 1; }
      if (t.kills >= a.pitStop + (t.loot.pitfire_gauntlets ? -99 : 0)) {
        // leave with the loot
        for (const id in t.loot) { bankAdd(a, id, t.loot[id]); addFlow(S.items[IX[id]], 's', t.loot[id], a); g += t.loot[id] * exp(S.items[IX[id]].lp); }
        if (t.loot.pitfire_gauntlets) { const it = IT[IX.pitfire_gauntlets]; a.drops++; a.best = it.id; alog(a, 'Won Pitfire gauntlets in the Cinder Pit and got out alive'); news(a.name + ' won the extremely rare Pitfire gauntlets in the Cinder Pit and got out alive!', 'drop', a, it.id); S.chaseLog.push({ t: S.t, who: a.id, name: a.name, item: it.id }); }
        a.trip = null;
      }
    }
    addFlow(S.items[IX.pitfire_gauntlets], 's', won / 1500 * 0.7, a);
    track(a, 'pit', 'Fight in the Cinder Pit', 68, 'Combat', g);
    gainXp(a, 8, won * 2400);
    for (const [id] of PIT_LOOT) sellHour(a, id, 0);
  }
  // offerings: unwanted gear and drops are burned at a shrine for Magic XP, which removes them from the game
  // shrine: burning gear gives Magic XP equal to twice its starting (base) value, so better gear gives more XP.
  // 'value' mode: players burn a piece only when it sells for less than its XP is worth (burnR x starting price),
  // otherwise they sell it. 'all' mode (old): burn every spare piece.
  const burnable = (it) => (it.t === 'armour' || it.t === 'weapon') && !it.u && !it.chase;
  const offerable = (it) => it.t === 'armour' || it.t === 'weapon' || it.well === 'rare' || it.well === 'ok';
  // coin value the shrine counts for an item: 'base' = starting value; 'exchange' = 24-hour average Exchange price,
  // never below the starting value, so a crash still makes burning beat selling
  function shrineRef(m) { if (CFG.burnXp !== 'exchange' || !m.traded) return m.P0; return Math.max(m.P0, m.p24 || price(m)); }
  // Magic XP: 1 XP per 20 coins up to 1,000,000 coins, then square-root growth above that
  const SHRINE_RATE = 20, SHRINE_KNEE = 1e6, SHRINE_HR = 500000; // burning takes time: at most ~500K XP an hour
  function shrineXp(m) { const v = shrineRef(m); return v <= SHRINE_KNEE ? v / SHRINE_RATE : (SHRINE_KNEE / SHRINE_RATE) * Math.sqrt(v / SHRINE_KNEE); }
  function offerHour(a) {
    let room = SHRINE_HR;
    for (const k of Object.keys(a.bank)) {
      const it = IT[IX[k]]; if (!burnable(it)) continue;
      const q = a.bank[k]; if (!q) continue;
      const m = S.items[IX[k]];
      if (CFG.burn === 'value' && m.traded && price(m) * (1 - TAX) > m.P0 * CFG.burnR) continue; // worth more sold
      const per = H.trueXp ? shrineXp(m) : Math.max(20, shrineXp(m)); const n = Math.min(q, Math.max(1, Math.floor(room / per))); if (room <= 0) break; room -= n * per;
      bankTake(a, k, n); S.sunk[k] = (S.sunk[k] || 0) + n * CROWD * AGW; S.burned = (S.burned || 0) + n * CROWD * AGW * m.P0;
      gainXp(a, 7, n * per);
    }
    // the very rich sometimes burn a rare item to show off
    if (CFG.burnXp === 'exchange' && worth(a) > 400e6 && rnd() < 0.01) for (const k of Object.keys(a.bank)) {
      const it = IT[IX[k]]; if (!(it.chase || it.u) || !a.bank[k]) continue; const m = S.items[IX[k]];
      if (shrineRef(m) * 3 > worth(a)) continue;
      bankTake(a, k, 1); S.sunk[k] = (S.sunk[k] || 0) + 1; S.burned = (S.burned || 0) + shrineRef(m); const xp = Math.round(shrineXp(m));
      gainXp(a, 7, xp); alog(a, 'Burned ' + it.n + ' at the shrine for ' + fmt(xp) + ' Magic XP'); news(a.name + ' burned a ' + it.n + ' at the shrine for ' + fmt(xp) + ' Magic XP!', 'drop', a, k);
      S.showBurns = (S.showBurns || 0) + 1; break;
    }
  }
  function wellPull(scale) {
    // CFG.wellWin = share of pulls that come out ahead (hats/cloaks + lucky splash + crowns)
    // 40% dyes, the rest 250,000 coins back
    const crowns = WELL.filter((c) => c.tier === 'rare').reduce((t, c) => t + c.w, 0);
    const ok = Math.max(0, CFG.wellWin - WELL_COINS - crowns) / 2;
    const r = rnd(); let acc = 0;
    for (const c of WELL) { acc += c.tier === 'common' ? 0.2 : c.tier === 'ok' ? ok : c.w; if (r < acc) return [c.id, Math.max(1, Math.round(scale))]; }
    if (r < acc + WELL_COINS) return ['coins', CFG.wellCost * 2];
    return ['coins', CFG.wellCost * 0.25];
  }
  function npcWell(a) {
    const pulls = 1 + Math.floor(rnd() * 3); const sc = CFG.wellCost / 1e6;
    for (let k = 0; k < pulls; k++) {
      if (a.coins < CFG.wellCost * 3) break;
      a.coins -= CFG.wellCost; S.coin.well += CFG.wellCost * CROWD; S.wellStats.pulls += CROWD; a.wellPulls = (a.wellPulls || 0) + 1;
      const [id, q] = wellPull(sc);
      if (id === 'coins') { a.coins += q; S.coin.wellBack += q * CROWD; a.wellBackC = (a.wellBackC || 0) + q; continue; }
      const it = IT[IX[id]]; bankAdd(a, id, q); S.got[id] = 1; (a.wellGot = a.wellGot || {})[id] = (a.wellGot[id] || 0) + q; addFlow(S.items[IX[id]], 's', q * (it.u ? 0.5 : 1), a);
      S.wellStats.byItem[id] = (S.wellStats.byItem[id] || 0) + q;
      if (it.u) { S.wellStats.rares++; if (!S.wellStats.firstPull) S.wellStats.firstPull = { t: S.t, who: a.name, item: id }; a.drops++; a.best = id; alog(a, 'Won ' + it.n + ' from the wishing well'); news(a.name + ' won a ' + it.n + ' from the wishing well!', 'drop', a, id); S.chaseLog.push({ t: S.t, who: a.id, name: a.name, item: id }); }
    }
    for (const c of WELL) if (c.tier !== 'rare' && a.bank[c.id]) sellHour(a, c.id, 0);
  }
  const HOUSE = ['parlour', 'kitchen', 'workshop', 'trophy hall', 'garden', 'chapel', 'study', 'armoury', 'observatory', 'great hall'];
  function richHour(a) {
    // chase drops: rich, high-level players want them (and so does the crowd behind them)
    for (const c of CHASE) {
      const m = S.items[IX[c.id]]; if (a.gear[c.slot] === c.id || (a.bank[c.id] || 0) > 0) continue;
      const lvOk = c.id === 'ancient_core' ? a.lv[3] >= 50 : a.lv[8] >= c.lv - 5;
      if (!lvOk) continue;
      const p = exp(m.lp);
      if (worth(a) > p * 2.5) {
        m.oneoff += CROWD * 0.03;
        if (m.traded && m.sellFill > 0.05 && a.coins >= p && rnd() < 0.3) { a.coins -= p; S.coin.tax += 0; bankAdd(a, c.id, 1); if (c.slot) { a.gear[c.slot] = c.id; bankTake(a, c.id, 1); } alog(a, 'Bought ' + c.n + ' for ' + fmt(p)); news(a.name + ' bought ' + c.n + ' for ' + fmt(p) + ' coins.', 'drop', a, c.id); }
      }
    }
    for (const c of WELL) {
      const m = S.items[IX[c.id]]; const p = exp(m.lp);
      if (c.tier === 'rare') {
        if (!(a.bank[c.id] > 0) && worth(a) > p * 3) {
          m.oneoff += CROWD * 0.02;
          // buy one from a named player who's selling
          const seller = S.agents.find((x) => x !== a && x.quit < 0 && (x.bank[c.id] || 0) > 0 && x.selling === c.id);
          if (seller && a.coins >= p) { a.coins -= p; seller.coins += p * (1 - TAX); S.coin.tax += p * TAX; bankTake(seller, c.id, 1); seller.selling = null; bankAdd(a, c.id, 1);
            S.wellStats.sales.push({ t: S.t, item: c.id, p, from: seller.name, to: a.name }); alog(seller, 'Sold ' + c.n + ' to ' + a.name + ' for ' + fmt(p)); alog(a, 'Bought ' + c.n + ' from ' + seller.name + ' for ' + fmt(p));
            news(seller.name + ' sold a ' + c.n + ' to ' + a.name + ' for ' + fmt(p) + ' coins.', 'flip', a, c.id); }
        }
      }
      else if (worth(a) > p * 20 && rnd() < 0.3) m.oneoff += CROWD * 0.3;
    }
    if (!CFG.sinks) return;
    // coin sinks: building a house, masterwork upgrades, cosmetics
    if (a.house < HOUSE.length && a.coins > 3e6 && rnd() < 0.04) { const cost = Math.round(2e6 * pow(a.house + 1, 1.6)); if (a.coins > cost * 2) { a.coins -= cost; S.coin.house += cost * CROWD; alog(a, 'Built a ' + HOUSE[a.house] + ' in their house for ' + fmt(cost)); a.house++; if (a.house === HOUSE.length) news(a.name + ' finished building a ten-room house.', 'level', a); } }
    if ((a.bank.ancient_core || 0) > 0 && a.coins > 30e6) { a.coins -= 25e6; bankTake(a, 'ancient_core', 1); a.mw++; S.coin.masterwork += 25e6 * CROWD; S.sunk.ancient_core = (S.sunk.ancient_core || 0) + CROWD; { const top = Object.values(a.gear).find((g) => /^starmetal_/.test(g)); if (top) S.sunk[top] = (S.sunk[top] || 0) + CROWD; } alog(a, 'Paid 25M and an ancient core for a masterwork upgrade'); news(a.name + ' made masterwork gear (25M coins plus an ancient starmetal core).', 'first', a, 'ancient_core'); }
    // rich players with Magic under 70 sometimes buy gear just to burn it (fast, expensive Magic XP)
    if (CFG.burnXp === 'exchange' && a.lv[7] < 70 && a.coins > 15e6 && rnd() < 0.12) {
      // burning takes about 2.4 seconds an item (1,500 an hour), so pricier gear gives faster XP; pick the
      // highest-XP item among those within 15% of the cheapest coins-per-XP
      let bc = Infinity; const cand = [];
      for (const m of S.items) { if (!m.traded || !burnable(m.it) || !(m.S > 1)) continue; const c = price(m) / shrineXp(m); cand.push([m, c]); if (c < bc) bc = c; }
      let best = null; for (const [m, c] of cand) if (c <= bc * 1.15 && (!best || shrineXp(m) > shrineXp(best))) best = m;
      if (best) { const p = price(best); const budget = Math.min(a.coins * 0.15, SHRINE_HR * bc * 1.15); const q = Math.min(1500, Math.floor(SHRINE_HR / shrineXp(best)), Math.floor(budget / p));
        if (q > 0) { a.coins -= q * p; S.coin.burnBuys = (S.coin.burnBuys || 0) + q * p * CROWD * AGW; best.oneoff += q * CROWD * AGW; S.sunk[best.it.id] = (S.sunk[best.it.id] || 0) + q * CROWD * AGW; S.burned = (S.burned || 0) + q * p * CROWD * AGW;
          const xp = Math.round(q * shrineXp(best)); gainXp(a, 7, xp); a.burnXp = (a.burnXp || 0) + xp; alog(a, 'Bought ' + q + ' ' + best.it.n + ' to burn for ' + fmt(xp) + ' Magic XP'); } }
    }
    if (CFG.well && a.coins > CFG.wellCost * 5 && rnd() < (a.style === 'gatherer' || a.style === 'crafter' || a.style === 'allround' ? 0.12 : 0.07)) npcWell(a);
    if (a.coins > 20e6 && rnd() < 0.1) { const c = 4e5 + rnd() * 6e5; a.coins -= c; a.cosm++; S.coin.cosmetics += c * CROWD; }
  }
  function firstMade(a, it) {
    if (S.firsts[it.id]) return; S.firsts[it.id] = { who: a.id, t: S.t };
    if (it.lv >= 30 && /^(armour|weapon|bar|tool|jewellery|ammo)$/.test(it.t)) news(a.name + ' made the first ' + it.n + ' on the server. Nobody else can make it yet.', 'first', a, it.id);
  }

  function gainXp(a, s, xp) {
    if (xp <= 0) return;
    const before = a.lv[s]; a.xp[s] += xp;
    if (H.joinCap && S.t <= H.joinCap.at) { const top = H.joinCap.lo + a.id % (H.joinCap.hi - H.joinCap.lo + 1); a.xp[s] = Math.min(a.xp[s], XP[top] - 1); } // before you join, nobody trains past the twenties
    const l = lvOf(a.xp[s]); a.lv[s] = l;
    if (l > before) {
      if (Math.floor(l / 10) > Math.floor(before / 10) || l === 70) alog(a, 'Reached ' + SKN[s] + ' level ' + l);
      if (l === 70) news(a.name + ' reached level 70 ' + SKN[s] + '!', 'level', a);
      else if (l >= 40 && Math.floor(l / 10) > Math.floor(before / 10)) {
        const n = S.agents.filter((x) => x !== a && x.lv[s] >= Math.floor(l / 10) * 10).length;
        if (n === 0) news(a.name + ' is the first to reach ' + SKN[s] + ' level ' + Math.floor(l / 10) * 10 + '.', 'level', a);
      }
    }
  }

  function flipHour(a) {
    // sell what has gained, then buy a few dips
    for (const id of Object.keys(a.holds)) {
      const h = a.holds[id]; const m = S.items[IX[id]]; const p = price(m);
      if (p * (1 - TAX) >= h.cost * 1.025 || S.t - h.t > 24 * 60) {
        const q = Math.floor(h.q * clamp(m.sellFill, 0.2, 1));
        if (q <= 0) continue;
        const got = q * p * (1 - TAX); S.coin.tax += q * p * TAX * CROWD; const prof = got - q * h.cost; a.coins += got; a.flipProfit += prof; h.q -= q; a._ft = (a._ft || 0) + prof;
        queueFeed(a, 'sold', m, q, p); addFlow(m, 's', q, a);
        if (prof > 10000 * SCALE) { alog(a, 'Flipped ' + q + ' ' + m.it.n.toLowerCase() + ' for ' + fmt(prof) + ' profit'); news(a.name + ' made ' + fmt(prof) + ' coins flipping ' + m.it.n.toLowerCase() + '.', 'flip', a, id); }
        else if (prof < -2000 * SCALE) alog(a, 'Lost ' + fmt(-prof) + ' on ' + m.it.n.toLowerCase());
        if (h.q <= 0) delete a.holds[id];
      }
    }
    // margin flips: buy a little under the going price, sell a little over. Thin markets have wider margins.
    // they look over a few dozen items and pick the ones where the most coins can work at once
    const cand = [];
    for (let k = 0; k < 40; k++) { const m = S.items[Math.floor(rnd() * S.items.length)]; if (m.traded && m.lastHrVol > 2 && !m.it.u) cand.push([m, price(m) * Math.min(limitOf(m) / 2, m.lastHrVol * 0.5)]); }
    cand.sort((x, y) => y[1] - x[1]);
    let budget = a.coins * 0.8;
    for (const [m] of cand.slice(0, 6)) {
      const p = price(m); const spread = 0.02 + 0.08 / Math.sqrt(1 + m.lastHrVol / 200);
      const q = Math.floor(Math.min((budget * 0.4) / p, limitOf(m) / 2, m.lastHrVol * 0.5)); budget -= q * p;
      if (q <= 0) continue;
      const got = q * p * (spread * (0.35 + rnd() * 0.9) - TAX); S.coin.tax += q * p * TAX * CROWD; // some flips don't fill well, the tax always applies
      a.coins += got; a.flipProfit += got; a._ft = (a._ft || 0) + got;
      addFlow(m, 'd', q * 0.5, a); addFlow(m, 's', q * 0.5, a);
      if (rnd() < 0.15) queueFeed(a, rnd() < 0.5 ? 'bought' : 'sold', m, q, p * (1 + (rnd() - 0.5) * spread));
      if (got > 200000) alog(a, 'Flipped ' + q + ' ' + m.it.n.toLowerCase() + ' for ' + fmt(got) + ' profit');
    }
    track(a, 'flip', 'Flipping', 1, 'Trading', a._ft || 0); a._ft = 0;
    // dips: hold until the price comes back
    for (let k = 0; k < 10; k++) {
      const m = S.items[Math.floor(rnd() * S.items.length)]; if (!m.traded || m.lastHrVol <= 0) continue;
      const sig = m.lp - m.ema; if (sig > -0.035 || a.coins < 50000) continue;
      const p = price(m); const q = Math.floor(Math.min((a.coins * 0.25) / p, (m.lastHrVol / CROWD) * 0.5 + 1));
      if (q <= 0) continue;
      a.coins -= q * p; const h = a.holds[m.it.id] || (a.holds[m.it.id] = { q: 0, cost: 0, t: S.t });
      h.cost = (h.cost * h.q + p * q) / (h.q + q); h.q += q; h.t = S.t;
      queueFeed(a, 'bought', m, q, p); addFlow(m, 'd', q, a);
      if (q * p > 2000 * SCALE) alog(a, 'Bought ' + q + ' ' + m.it.n.toLowerCase() + ' on a dip at ' + fmt(p));
    }
  }

  function runHour(a) {
    // buy from shops when the Exchange pays more, sell on the Exchange
    let best = null, bestGain = 0;
    for (const m of S.items) { if (!m.shopP) continue; const g = price(m) * (1 - TAX) - m.shopP; if (g > bestGain && m.traded) { bestGain = g; best = m; } }
    if (!best || bestGain < best.shopP * 0.05) { a.act = { kind: 'gather', act: BY_SK[1].filter((x) => x.lv <= a.lv[1])[0], text: 'Mining (no shop runs worth it)' }; return; }
    const q = Math.floor(Math.min(best.shopFlow * 60 / WORLDS * 0.5, a.coins / best.shopP));
    if (q <= 0) return;
    a.coins -= q * best.shopP; S.coin.shops += q * best.shopP * CROWD; const p = price(best); const got = q * p * (1 - TAX); S.coin.tax += q * p * TAX * CROWD; a.coins += got; a.earned += got - q * best.shopP; a.flipProfit += got - q * best.shopP;
    track(a, 'run:' + best.it.id, 'Shop run: ' + best.it.n.toLowerCase(), 1, 'Trading', got - q * best.shopP);
    queueFeed(a, 'sold', best, q, p); a.act.text = 'Buying out shops for ' + best.it.n.toLowerCase();
    if (got - q * best.shopP > 1500 * SCALE) alog(a, 'Shop run: ' + q + ' ' + best.it.n.toLowerCase() + ', ' + fmt(got - q * best.shopP) + ' profit');
  }

  // the hidden crowd's everyday trading, which only exists once someone can make or use the item
  function baseFlows() {
    const live = S.agents.filter((a) => a.quit < 0 && a.join <= S.t);
    S.magicShare = live.length ? live.filter((a) => a.lv[7] < 70).length / live.length : 0.5;
    for (const m of S.items) {
      const it = m.it, req = REQ[m.i];
      let makers = 0; for (const a of live) if (req.some(([s, l]) => a.lv[s] >= l)) makers++;
      const gear = it.t === 'armour' || it.t === 'weapon' || it.t === 'tool';
      let users = live.length;
      if (gear) { users = 0; for (const a of live) if (a.lv[8] >= it.lv - 4 || a.lv[0] >= it.lv - 4 || a.lv[1] >= it.lv - 4) users++; }
      else if (USES[m.i].length && !(it.t === 'food' || it.t === 'ammo' || it.t === 'glyph')) { users = 0; const u = USES[m.i]; for (const a of live) if (u.some(([s, l]) => a.lv[s] >= l - 3)) users++; }
      else if (it.t === 'food' || it.t === 'ammo' || it.t === 'glyph') { users = 0; for (const a of live) if (a.lv[8] >= (it.lv || 1) - 8) users++; }
      let payers = makers;
      if (REAL) { // only those who can pay for one count as buyers
        const p = price(m); payers = 0; for (const a of live) if (a.coins >= p && req.some(([s, l]) => a.lv[s] >= l)) payers++;
        if (p > 100) { let rich = 0; for (const a of live) if (a.coins >= p) rich++; users = Math.min(users, rich); }
      }
      m.makers = makers; m.users = users;
      const f = (it.v / 60) * 0.5 * Math.min(1, live.length / 150);
      m.baseS = req.length ? f * Math.min(1, makers / 4) : (m.shopP ? 0 : f);
      m.baseD = f * Math.min(1, (users + payers * 0.3) / 6);
      if (REAL && it.well) { m.baseS = 0; if (!S.got[it.id]) m.baseD = 0; } // prizes: only what someone has really won
    }
  }

  // ---------- population ----------
  // The real weekday. S.week holds [server minute, minute of the real week (0 = Sunday 00:00)], one entry when the server starts and one
  // each time its clock has fallen behind (economy.js adds them), so replaying the server gives the same weekends again.
  function weekend() {
    const w = S.week; if (!w.length) return Math.floor(S.t / HR) % 7 >= 5; // no calendar given: days 6 and 7 of each server week
    let e = w[0]; for (const x of w) if (x[0] <= S.t) e = x;
    const d = Math.floor((((e[1] + S.t - e[0]) % 10080) + 10080) % 10080 / 1440); return d === 0 || d === 6;
  }
  function dailyPopulation() {
    const day = Math.floor(S.t / HR) + 1;
    let joins;
    if (POP) { // new faces every day, about as many as leave, so the server stays about the same size
      let live = 0; for (const a of S.agents) if (a.quit < 0) live++;
      joins = Math.max(1, Math.round(POP.live * 0.013 + (POP.live - live) * 0.12 + gauss() * 1.5 + (weekend() ? 2 : 0)));
    } else joins = Math.max(2, Math.round(7 + gauss() * 3 + (day % 7 >= 5 ? 5 : 0)));
    for (let k = 0; k < joins; k++) addAgent(null, S.t + Math.floor(rnd() * HR));
    for (const a of S.agents) {
      if (a.quit >= 0 || a.join > S.t || day < 3 || a.tag) continue;
      const pq = a.hpd <= 2 ? 0.025 : a.hpd >= 7 ? 0.006 : 0.012;
      if (rnd() < pq) { a.quit = S.t; a.online = false; S.stats.quit++; }
    }
    if (S.agents.length > 420) S.agents = S.agents.filter((a) => a.quit < 0 || S.t - a.quit < 3 * HR);
  }

  // ---------- hour boundary ----------
  function hourTick() {
    for (const m of S.items) {
      m.agS = 0; m.agD = 0; m.listings = []; m.wants = [];
      const h = Math.floor(S.t / 60) % 24;
      m.vol24[h] = m.hrTrades; m.lastHrVol = m.hrTrades;
      m.buyFill = m.hrDemand > 0.5 ? clamp(m.hrTrades / m.hrDemand, 0, 1) : (m.traded ? 1 : m.buyFill);
      m.sellFill = m.hrSupply > 0.5 ? clamp(m.hrTrades / m.hrSupply, 0, 1) : (m.traded ? 1 : m.sellFill);
      m.avail = !!m.shopP || m.hrTrades > 0 || m.S > 1;
      m.hrTrades = 0; m.hrDemand = 0; m.hrSupply = 0;
      const hi = Math.floor(S.t / 60) % m.hH.length; m.hH[hi] = m.traded ? price(m) : NaN;
      if (m.traded) { let t = 0, n = 0; for (let k = 0; k < 24; k++) { const v = m.hH[(hi - k + m.hH.length) % m.hH.length]; if (v === v) { t += v; n++; } } m.p24 = n ? t / n : price(m); }
    }
    if (S.t % 360 === 0 || S.t < 9 * 60 + 1) baseFlows();
    S.spotLast = {}; S.spotFull = S.spotFull || {}; for (const k in S.spotUse) { S.spotLast[k] = { used: S.spotUse[k], who: S.spotWho[k] || 0 }; if (SPOT[k] && S.spotUse[k] >= spotCap(SPOT[k], S.spotWho[k] || 1) * 0.95) S.spotFull[k] = (S.spotFull[k] || 0) + 1; }
    S.spotUse = {}; S.spotWho = {};
    for (let k = S.agents.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); const t = S.agents[k]; S.agents[k] = S.agents[j]; S.agents[j] = t; } // who gets to the rock first changes each hour
    if (REAL) { S.rich = 0; for (const a of S.agents) if (a.quit < 0 && a.coins > S.rich) S.rich = a.coins; for (const m of S.items) m.hold = price(m) > S.rich; } // nobody can pay that yet: sellers keep it and wait
    let merch = 0;
    for (const a of S.agents) { if (a.quit >= 0 || a.join > S.t) continue; agentHour(a); if (a.online && a.style === 'merchant') merch++; }
    S.merchOnline = merch;
    for (const m of S.items) { m.fS += (m.agS - m.fS) * 0.3; m.fD += (m.agD - m.fD) * 0.3; }
    if (S.t % HR === 0) dailyPopulation();
  }

  // ---------- events ----------
  const EVENTS = {
    ember: { kind: 'boss', name: 'The Ember King stirs at Cinder Keep', face: 'monsters:cinder_keep_boss', desc: 'Fighters stock up on food, arrows and glyphs for the raid.', hold: 240, demand: 1.9, items: IT.filter((x) => x.ev).map((x) => x.id) },
    gravel: { kind: 'flood', name: 'Gravelhide slain, loot floods in', face: 'monsters:gravelhide', desc: 'Hundreds of raiders sell troll hides, gold ore and steel at once.', hold: 150, supply: 3.5, dump: 25, items: Object.keys(H.mons.find((m) => m.id === 'gravelhide').dr) },
    harvest: { kind: 'flood', name: 'Bumper harvest in the Vale', face: 'people:mira', desc: 'Farms sell far more wheat, flour, flax and wool than usual.', hold: 360, supply: 2.6, dump: 0, items: ['wheat', 'flour', 'flax', 'wool', 'bread'] },
    forge: { kind: 'boss', name: 'Wyrmford forge order', face: 'people:greatforge', desc: 'The great forge buys up bars and ore for the town walls.', hold: 180, demand: 2.2, items: ['iron_ore', 'coal', 'copper_ore', 'tin_ore', 'bronze_bar', 'iron_bar', 'steel_bar'] },
  };
  function fireEvent(key) {
    const E = EVENTS[key];
    const ev = { key, kind: E.kind, name: E.name, start: S.t, end: S.t + E.hold + 180, hold: E.hold, items: E.items.filter((id) => IX[id] !== undefined), demand: E.demand || 1, supply: E.supply || 1 };
    S.events.push(ev);
    if (E.dump) for (const id of ev.items) { const m = S.items[IX[id]]; m.S += Math.max(1, (m.agS + 1) * E.dump); }
    news(E.name + '. ' + E.desc, 'event');
    return ev;
  }
  function envelope(ev) { const dt = S.t - ev.start; if (dt < 0) return 0; const up = 1 - exp(-dt / 25); return dt < ev.hold ? up : up * exp(-(dt - ev.hold) / 55); }
  function applyEvents() {
    for (const m of S.items) { m.evD = 1; m.evS = 1; }
    S.events = S.events.filter((ev) => S.t < ev.end + 600);
    for (const ev of S.events) { const e = envelope(ev); if (e <= 0.001) continue; for (const id of ev.items) { const m = S.items[IX[id]]; m.evD *= 1 + (ev.demand - 1) * e; m.evS *= 1 + (ev.supply - 1) * e; } }
  }

  // ---------- the market, every game minute ----------
  const memo = [];
  function minuteTick() {
    if (S.t % 5 === 0) applyEvents();
    const fk = 0.6 + S.merchOnline * 0.5; // how hard the crowd of flippers leans on prices
    for (const m of S.items) {
      if (m.eaten) settle(m);
      const c = memo[m.i] || (memo[m.i] = { lp: NaN, p: 0, P0: NaN, floor: NaN, l0: 0, lo: 0, hi: 0 }); // sums that only change when the price does
      if (c.lp !== m.lp) { c.lp = m.lp; c.p = exp(m.lp); }
      if (c.P0 !== m.P0 || c.floor !== m.floor) { c.P0 = m.P0; c.floor = m.floor; c.l0 = log(m.P0); c.lo = m.floor > 0 ? log(m.floor) : log(m.P0 * 0.1); c.hi = log(m.P0 * (m.it.u ? 3 : 5) + 1); }
      const p = c.p, P0 = m.P0; let es, ed;
      if (same) { const d = m.lp - c.l0; es = clamp(exp(0.8 * d), 0.25, 3); ed = clamp(d > 0 ? exp(-1.5 * d) : P0 / p, 0.06, 4); } // the same as the line below, with fewer steps
      else { es = clamp(pow(p / P0, 0.8), 0.25, 3); ed = clamp(pow(P0 / p, p > P0 ? 1.5 : 1.0), 0.06, 4); }
      let s = (m.fS + m.baseS) * es * m.evS;
      let b = (m.fD + m.baseD) * ed * m.evD;
      if (m.hold) s = b = 0;
      if (s > 0) s *= 0.75 + rnd() * 0.5; if (b > 0) b *= 0.75 + rnd() * 0.5;
      // flippers buy dips and sell spikes
      const sig = m.lp - m.ema, base = (m.fS + m.fD + m.baseS + m.baseD) * 0.5;
      if (m.traded && base > 0) { if (sig < -0.02) b += base * fk * 0.35 * clamp(-sig / 0.05, 0, 3); else if (sig > 0.02) s += base * fk * 0.35 * clamp(sig / 0.05, 0, 3); }
      // shop runners when the Exchange pays more than shops (limited by shop restock)
      if (m.shopP && p > m.shopP * 1.04) s += m.shopFlow * clamp((p / m.shopP - 1.04) / 0.1, 0, 1);
      // Magic trainers buy cheap gear to burn at the shrine: a soft floor under gear prices
      if (CFG.burn === 'value' && m.traded && burnable(m.it) && p < P0 * CFG.burnR) {
        const add = (m.baseD + m.fD + m.baseS + m.fS) * 0.6 * (S.magicShare || 0.5) * clamp((P0 * CFG.burnR - p) / (P0 * 0.3), 0, 1);
        b += add; const got = Math.min(add, m.S + s) * 0.5; S.sunk[m.it.id] = (S.sunk[m.it.id] || 0) + got; S.burned = (S.burned || 0) + got * p; S.burnBuy = (S.burnBuy || 0) + got * p;
      }
      m.G += m.oneoff; m.oneoff = 0;
      const B = m.B + m.G + b, Sx = m.S + s;
      let effS = Sx, effB = B;
      // player's offers
      const pl = S.player; let may = pl.offers.length ? Math.max(0, pl.limitLeft(m.i)) : 0; // you only push the price with what you may still buy, over all your slots
      for (const o of pl.offers) { if (o.item !== m.i || o.state !== 'active') continue; if (o.side === 'sell' && o.price <= p) effS += o.qty - o.done; if (o.side === 'buy' && o.price >= p) { const w = Math.min(o.qty - o.done, may); may -= w; effB += w; } }
      // price moves with the gap between buyers and sellers
      if (effS > 0.0001 || effB > 0.0001) {
        const eps = (s + b) * 0.5 + 0.02;
        const r = log((effB + eps) / (effS + eps));
        m.lp += K_PRICE * clamp(r, -2.5, 2.5);
      }
      const lo = c.lo, hi = c.hi;
      if (m.lp < lo) m.lp = lo; if (m.lp > hi) m.lp = hi;
      // fills: player first when priced at or better than market, then the crowd
      if (c.lp !== m.lp) { c.lp = m.lp; c.p = exp(m.lp); } let BB = B, SS = Sx; const pp = c.p;
      for (const o of pl.offers) {
        if (o.item !== m.i || o.state !== 'active') continue;
        const rem = o.qty - o.done; if (rem <= 0) continue;
        let q = 0, at = o.price;
        if (o.side === 'sell') {
          if (o.price <= pp) { q = Math.min(rem, BB); at = pp; } else q = Math.min(rem, b * 0.5 * exp(-log(o.price / pp) / 0.02));
          o.acc += q; const whole = Math.floor(o.acc); o.acc -= whole; q = Math.min(whole, rem); if (q <= 0) continue;
          BB = Math.max(0, BB - q); o.done += q; o.coins += q * at; m.hrTrades += q; m.traded = true;
        } else {
          const lim = pl.limitLeft(m.i); if (lim <= 0 || !forSale(m, m.S)) continue;
          if (o.price >= pp) { q = Math.min(rem, SS); at = pp; } else q = Math.min(rem, s * 0.5 * exp(-log(pp / o.price) / 0.02));
          o.acc += q; const whole = Math.floor(o.acc); o.acc -= whole; q = Math.min(whole, rem, lim); if (q <= 0) continue;
          SS = Math.max(0, SS - q); o.done += q; o.spent += q * at; pl.useLimit(m.i, q); m.hrTrades += q; m.traded = true;
        }
        if (o.done >= o.qty) { o.state = 'done'; o.doneT = S.t; }
      }
      const t = Math.min(SS, BB);
      SS -= t; BB -= t; m.hrTrades += t; m.hrDemand += b; m.hrSupply += s;
      if (t > 0) { m.cumTr = (m.cumTr || 0) + t; if (!m.traded && m.cumTr >= 1) { m.traded = true; m.firstT = S.t; } if (t > 0.5) m.lastTr = S.t; }
      // shops: general stores take what nobody buys at the floor; buyers go to shops when the Exchange is dearer
      if (m.floor && pp <= m.floor * 1.03) SS *= 0.8;
      if (m.shopP && pp > m.shopP * 1.5) BB *= 0.97;
      // unfilled buyers: one-off gear wants wait for hours, everyday buyers give up within the hour
      const gLeft = Math.min(m.G, BB); m.G = gLeft * 0.999; m.B = Math.max(0, BB - gLeft) * 0.95; m.S = SS * 0.985;
      m.ema += (m.lp - m.ema) * 0.0029; // about a 4 hour memory
      if (!m.traded) m.ema = m.lp;
      m.h1[S.t % MIN1] = m.traded ? pp : NaN;
    }
    // trades by named NPCs show up over the hour
    if (S.pendingFeed.length) {
      const now = []; S.pendingFeed = S.pendingFeed.filter((f) => (f.t <= S.t ? (now.push(f), false) : true));
      for (const f of now) S.feed.unshift(f);
      if (S.feed.length > 60) S.feed.length = 60;
    }
  }

  function step(minutes) {
    for (let k = 0; k < minutes; k++) {
      S.t++; if (S.rules.length) { setRule(); devotedJoin(); if (ruled(3) && !S.later) addLater(); }
      if (S.t % 60 === 0) hourTick();
      minuteTick();
      if (S.player.log) { workMinute(); playLog(); }
      for (const [t, h] of S.extra) if (t === S.t) keepOn(h);
    }
  }

  // ---------- the player ----------
  function limitOf(m) { const v = m.it.v; return Math.max(10, Math.min(25000, Math.round(v * 0.4 / 10) * 10 || 10)); }
  const yourLimit = (m) => limitOf(m) * (ruled(1) ? 5 : H.buyX || 1); // you may buy more in 4 hours than the flippers do, from list 5 or rules 1 on
  function playerApi() {
    const pl = S.player;
    pl.limitLeft = (i) => { const m = S.items[i]; const u = pl.limitUsed[i]; if (!u || S.t - u.t >= 240) return yourLimit(m); return yourLimit(m) - u.q; };
    pl.useLimit = (i, q) => { const u = pl.limitUsed[i]; if (!u || S.t - u.t >= 240) pl.limitUsed[i] = { t: S.t, q }; else u.q += q; };
  }
  const newOffer = (side, i, qty, pr) => ({ id: Date.now() + Math.random(), side, item: i, qty, price: pr, done: 0, acc: 0, coins: 0, spent: 0, state: 'active', t: S.t, escrow: side === 'buy' ? Math.ceil(qty * pr) : 0, taken: 0, takenCoins: 0 });

  // ---------- your offers, kept ----------
  // A server is rebuilt from its seed each time the game opens. So that what your offers did to it (prices, and players who
  // went to work for you) is still there, S.player.log keeps them, and the rebuild plays them back at the same minutes:
  //   [minute, 0 buy or 1 sell, item, how many, price]   an offer placed
  //   [minute, 2, number]                                 an offer cancelled. Offers are numbered 0, 1, 2... in the order they appear here
  //   [minute, 3, [[side, item, how many, price, done, part], ...], { item: [minute, used] }]   offers and buy limits from before the log began
  // With no log, or an empty one, nothing here runs and the server comes out exactly as it did before there was a log.
  function note(e) { const pl = S.player; if (pl.played < pl.log.length) pl.log.length = pl.played; pl.log.push(e); pl.played = pl.log.length; }
  function number(o) { const m = S.items[o.item]; o.n = S.player.made++; o.normal = Math.max(m.traded && m.p24 ? m.p24 : 0, price(m)); }
  function playLog() {
    const pl = S.player;
    while (pl.played < pl.log.length && pl.log[pl.played][0] <= S.t) {
      const e = pl.log[pl.played++];
      if (e[1] < 2) { const i = IX[e[2]]; if (i === undefined) { pl.made++; continue; } const o = newOffer(e[1] ? 'sell' : 'buy', i, e[3], e[4]); number(o); pl.offers.push(o); instantFill(o); }
      else if (e[1] === 2) { const o = pl.offers.find((x) => x.n === e[2]); if (o) o.state = 'aborted'; }
      else {
        for (const [sd, id, q, pr, done, acc] of e[2]) { const i = IX[id]; if (i === undefined) { pl.made++; continue; } const o = newOffer(sd ? 'sell' : 'buy', i, q, pr); o.done = done; o.acc = acc; number(o); pl.offers.push(o); }
        for (const id in e[3]) if (IX[id] !== undefined) pl.limitUsed[IX[id]] = { t: e[3][id][0], q: e[3][id][1] };
      }
      pl.offers = pl.offers.filter((o) => o.state === 'active');
    }
  }
  // Is this a log playLog can read? For save files, which can be edited by hand.
  function okLog(l) {
    const n = (x, lo, hi) => typeof x === 'number' && x >= lo && x <= hi, w = (x, lo, hi) => Number.isInteger(x) && n(x, lo, hi), id = (x) => typeof x === 'string', obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x); let t = 0;
    return Array.isArray(l) && l.length <= 2e5 && l.every((e) => {
      if (!Array.isArray(e) || !w(e[0], t, 1e9)) return false; t = e[0];
      if (e[1] === 0 || e[1] === 1) return id(e[2]) && w(e[3], 1, 1e10) && n(e[4], 0.01, 1e12);
      if (e[1] === 2) return w(e[2], 0, 1e6);
      return e[1] === 3 && Array.isArray(e[2]) && e[2].length <= 6 && e[2].every((o) => Array.isArray(o) && (o[0] === 0 || o[0] === 1) && id(o[1]) && w(o[2], 1, 1e10) && n(o[3], 0.01, 1e12) && w(o[4], 0, o[2]) && n(o[5], 0, 1)) && obj(e[3]) && Object.values(e[3]).every((x) => Array.isArray(x) && w(x[0], 0, 1e9) && n(x[1], 0, 1e10));
    });
  }
  function okRules(l) { return Array.isArray(l) && l.length <= 100 && l.every((x, i) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && x[0] >= 1 && Number.isInteger(x[1]) && x[1] >= 0 && x[1] <= 1e9 && (!i || (x[0] > l[i - 1][0] && x[1] >= l[i - 1][1]))); }
  // Call once the saved offers and buy limits are back in S.player: any the log doesn't know yet are written into it.
  function keepOffers() {
    const pl = S.player; if (!pl.log) return;
    const l = pl.offers.filter((o) => o.state === 'active' && o.n === undefined); if (!l.length) return;
    const lim = {}; for (const k in pl.limitUsed) if (S.t - pl.limitUsed[k].t < 240) lim[IT[k].id] = [pl.limitUsed[k].t, pl.limitUsed[k].q];
    note([S.t, 3, l.map((o) => [o.side === 'sell' ? 1 : 0, IT[o.item].id, o.qty, o.price, o.done, o.acc]), lim]); l.forEach(number);
  }

  // ---------- players who work for a well-paid offer ----------
  // A buy offer 25% or more above the normal price (the day's average when you placed it) gets some online players to
  // gather, make or hunt the item for you. They need the level and the materials, and it has to beat what they usually earn.
  // They bring what one player can make, a pack at a time, and are paid your price.
  const PAID = 1.25, CREW = 6, CREW_SHARE = 0.25; // at most 6 players for one offer, and a quarter of those online (or 2) for all of them
  // a random stream of its own, so asking around doesn't change anybody else's luck
  function toss() { S.coinToss = (S.coinToss + 0x6D2B79F5) | 0; let t = Math.imul(S.coinToss ^ (S.coinToss >>> 15), 1 | S.coinToss); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const paysWell = (o) => o.side === 'buy' && o.state === 'active' && o.n !== undefined && o.price >= o.normal * PAID;
  const offerNo = (n) => S.player.offers.find((o) => o.n === n);
  const canGet = (m) => Math.floor(m.S) + Math.floor(m.lastHrVol * 0.1); // what one player could buy of it now
  const minutesOn = (a) => Math.max((Math.ceil(dayLength(a)) - sinceOn(a)) * 60 - S.t % 60, (a.until || 0) - S.t); // until they log off
  // the best way this player can get the item: { x or mon, perH: how many an hour, inI: [item, how many for one] }
  function wayTo(a, i) {
    let best = null;
    for (const x of MAKERS[i] || []) {
      if (a.lv[x.s] < x.lv) continue; let q = 0; for (const [ii, n] of x.outI) if (ii === i) q += n;
      const perH = x.ph * q * a.eff; if (perH >= 1 && (!best || perH > best.perH)) best = { x, q, perH, inI: x.inI.map(([ii, n]) => [ii, n / q]) };
    }
    if (best) return best;
    for (const mon of DROPPERS[i] || []) {
      if (mon.boss || a.lv[8] + 2 < mon.lv) continue; const r = mon.drI.find((d) => d[0] === i)[1], perH = mon.kph * a.eff * r;
      if (perH >= 1 && (!best || perH > best.perH)) best = { mon, q: r, perH, inI: [] };
    }
    if (best) { // food, and arrows or glyphs, as on any other hunt
      let food = null, c = Infinity; const slot = ruled(1) ? slotWorth(a, best.mon) : 0;
      for (const f of FOODS) { const m = S.items[IX[f.id]]; if (f.lv > best.mon.lv + 6 || f.heals * 5 < best.mon.lv || canGet(m) < 5) continue; const k = (exp(m.lp) + slot) / f.heals; if (k < c) { c = k; food = f; } }
      if (!food) return null;
      best.inI.push([IX[food.id], (3 + best.mon.lv * 0.3) * 8 / food.heals / best.perH]);
      const shots = a.sub === 'ranged' ? ARROWS : a.sub === 'magic' ? GLYPHS : null; if (shots) { const f = shots.find((x) => x.lv <= a.lv[8]) || shots[shots.length - 1]; best.inI.push([IX[f.id], 70 / best.perH]); }
    }
    return best;
  }
  function willing(a, o, left) {
    if (a.job || !a.online || a.quit >= 0 || a.trip || a.flipping || minutesOn(a) < 30) return null;
    const w = wayTo(a, o.item); if (!w) return null;
    let cost = 0; const some = Math.min(left, 10, Math.max(1, w.perH / 4)); // enough to start on
    for (const [ii, n] of w.inI) { const m = S.items[ii], need = Math.ceil(n * some), have = a.bank[IT[ii].id] || 0, buy = Math.max(0, need - have); if (buy > canGet(m) || buy * price(m) > a.coins) return null; cost += n * price(m); }
    return (o.price * (1 - TAX) - cost) * w.perH > Math.max(0, a.rate) * PAID ? w : null;
  }
  function rockTime(a, w, share) { // rocks and trees go to whoever gets there first, for them as for everybody
    const sp = w.x && SPOT[w.x.id]; if (!sp) return w.perH; const id = w.x.id, rate = w.perH / w.q;
    const left = spotCap(sp, (S.spotWho[id] || 0) + 1) - (S.spotUse[id] || 0), got = clamp(left / share, 0, rate);
    if (got > 0) { S.spotWho[id] = (S.spotWho[id] || 0) + 1; S.spotUse[id] = (S.spotUse[id] || 0) + got * share; } return got * w.q;
  }
  const ing = (v) => v.split(' ').map((x) => (x === 'and' ? x : (/^[^aeiou]*[aeiou][bdgmnpt]$/i.test(x) ? x + x.slice(-1) : x.replace(/e$/, '')) + 'ing')).join(' '); // Mine: Mining, Cut: Cutting
  function hire(a, o, w) {
    const left = 60 - S.t % 60, n = IT[o.item].n.toLowerCase();
    a.owe = (a.owe || 0) + left; // this hour's usual work was already counted when the hour began: they do that much less later
    a.job = { n: o.n, w, now: rockTime(a, w, left / 60), part: 0, stock: 0, since: S.t };
    a.act = { kind: w.mon ? 'fight' : w.x.gather ? 'gather' : 'make', text: (w.mon ? 'Hunting ' + w.mon.n.replace(/^.*: /, '').toLowerCase() : ing(w.x.verb) + ' ' + n) + ' for a well-paid offer', job: 1 }; if (w.mon) a.act.mon = w.mon; else a.act.act = w.x;
    a.actLeft = 0; S.workers.push(a); alog(a, 'Started on ' + n + ' for a well-paid offer');
  }
  function letGo(a) {
    const j = a.job, o = offerNo(j.n), id = j.id || (o && IT[o.item].id); a.job = null; a.act = null; a.actLeft = 0; a.lastW = null; S.workers = S.workers.filter((x) => x !== a);
    const n = Math.floor(j.part); if (n > 0 && id) bankAdd(a, id, n); // what they hadn't handed over stays theirs
    if (a.quit < 0) a.owe = (a.owe || 0) - (60 - S.t % 60) % 60;
  }
  const payBack = (a) => { const k = Math.min(0.9, a.owe / 60); a.owe -= k * 60; return k; };
  function workHour(a, on) { // a new hour: still here? then back to the rocks
    if (!on) { letGo(a); return false; }
    a.job.now = rockTime(a, a.job.w, 1); return true;
  }
  function getStock(a, w, units) { // materials for the next quarter of an hour: their own first, then from the Exchange
    for (const [ii, n] of w.inI) { const m = S.items[ii]; units = Math.min(units, ((a.bank[IT[ii].id] || 0) + Math.min(canGet(m), Math.floor(Math.max(0, a.coins) / price(m)))) / n); }
    if (!(units > 0.01)) return 0;
    for (const [ii, n] of w.inI) {
      const id = IT[ii].id, m = S.items[ii], need = Math.min(Math.ceil(units * n - 1e-9), (a.bank[id] || 0) + canGet(m)), buy = need - bankTake(a, id, need); // whole ones; what's over is lost in the work
      if (buy > 0) { const c = buy * price(m); a.coins -= c; a.spent += c; const off = Math.min(Math.floor(m.S), buy); m.S -= off; m.oneoff += buy - off; m.hrTrades += off; }
    }
    return units;
  }
  function handOver(a, o, n) {
    const m = S.items[o.item], c = n * o.price; a.job.part -= n; a.job.since = S.t;
    o.done += n; o.spent += c; S.player.useLimit(o.item, n); m.hrTrades += n; m.traded = true;
    a.coins += c * (1 - TAX); a.earned += c * (1 - TAX); S.coin.tax += c * TAX; o.brought = (o.brought || 0) + n;
    S.pendingFeed.push({ t: S.t, who: a.id, name: a.name, side: 'sold', item: m.it.id, q: n, p: o.price });
    alog(a, 'Sold ' + n + ' ' + m.it.n.toLowerCase() + ' to a well-paid offer for ' + fmt(c)); if (m.it.lv >= 20) firstMade(a, m.it);
    if (o.done >= o.qty) { o.state = 'done'; o.doneT = S.t; }
  }
  function workMinute() {
    const pl = S.player;
    for (const a of [...S.workers]) {
      const j = a.job, o = offerNo(j.n), w = j.w; if (o) j.id = IT[o.item].id;
      if (a.quit >= 0 || !o || o.state !== 'active') { letGo(a); continue; }
      const can = Math.min(o.qty - o.done, pl.limitLeft(o.item)); if (can <= 0) { letGo(a); continue; }
      let make = Math.min(j.now / 60, Math.max(0, can - j.part));
      if (make > 0) {
        if (w.inI.length && j.stock < make) { j.stock += getStock(a, w, Math.min(Math.max(1, j.now / 4), Math.max(1, can - j.part))); if (j.stock <= 0) { letGo(a); continue; } }
        if (w.inI.length) { make = Math.min(make, j.stock); j.stock -= make; } j.part += make;
        if (w.x) gainXp(a, w.x.s, w.x.xpH * make / (w.x.ph * w.q)); else { const k = make / w.q, c = k * w.mon.coins * SCALE; gainXp(a, 8, w.mon.xpk * k); a.coins += c; a.earned += c; S.coin.monsters += c; }
      }
      const n = Math.floor(j.part + 1e-6); if (n > 0 && (n >= Math.min(28, can) || S.t - j.since >= 15)) handOver(a, o, Math.min(n, can));
    }
    if (S.t % 5) return;
    const paid = pl.offers.filter(paysWell); if (!paid.length) return;
    let on = 0; for (const a of S.agents) if (a.online && a.quit < 0) on++;
    let room = Math.max(2, Math.floor(on * CREW_SHARE)) - S.workers.length;
    for (const o of paid) {
      if (room <= 0) return;
      const mine = S.workers.filter((a) => a.job.n === o.n), keen = clamp((o.price / o.normal - PAID) / 1.75, 0, 1); // 25% over: a little interest; three times the price: all they've got
      let left = Math.min(o.qty - o.done, pl.limitLeft(o.item)); for (const a of S.workers) { const b = offerNo(a.job.n); if (b && b.item === o.item) left -= Math.max(a.job.part, a.job.w.perH / 2); } // half an hour's work each is worth coming for
      if (left < 1 || mine.length >= Math.round(1 + (CREW - 1) * keen) || toss() > 0.3 + 0.5 * keen) continue;
      const l = []; for (const a of S.agents) { const w = willing(a, o, left); if (w) l.push([a, w]); }
      if (!l.length) continue; const [a, w] = l[Math.floor(toss() * l.length)]; hire(a, o, w); room--;
    }
  }
  // For the windows. helpers: who is working on this offer now. wellPaid: would a price like this get players to work for you?
  const helpers = (o) => S.workers.filter((a) => a.job.n === o.n);
  function wellPaid(i, pr) { const m = S.items[i], normal = Math.max(m.traded && m.p24 ? m.p24 : 0, price(m)); return { from: Math.ceil(normal * PAID), well: pr >= normal * PAID, able: S.agents.filter((a) => a.quit < 0 && a.join <= S.t && wayTo(a, i)).length }; }

  function placeOffer(side, id, qty, pr) {
    const pl = S.player; const i = IX[id];
    if (pl.offers.filter((o) => o.state !== 'collected').length >= 6) return 'All 6 offer slots are in use.';
    qty = Math.floor(qty); if (qty <= 0) return 'Pick a quantity.';
    if (side === 'buy' && hidden(id)) return 'Nobody can get one yet, so it isn\'t for sale.';
    if (side === 'sell') { if ((pl.pack[id] || 0) < qty) return 'You don\'t have that many.'; pl.pack[id] -= qty; if (!pl.pack[id]) delete pl.pack[id]; }
    else { const cost = Math.ceil(qty * pr); if (pl.coins < cost) return 'You need ' + fmt(cost) + ' coins.'; pl.coins -= cost; }
    const o = newOffer(side, i, qty, pr);
    if (pl.log) { note([S.t, side === 'buy' ? 0 : 1, id, qty, pr]); number(o); }
    pl.offers.push(o);
    // offers priced past the market fill right away, as far as buyers or sellers allow
    instantFill(o);
    return o;
  }
  // Is there really one to buy? Someone has put one up, or players who make it (or a shop) keep it coming. Without this a
  // buy offer could get an item nobody on the server has made or found yet. Only your own offers use it, so it never
  // changes how a server is rebuilt. slice/game/js/market-depth.js asks it too.
  const forSale = (m, waiting = m.S) => waiting >= 1 || (m.traded && (m.agS + m.baseS > 0 || m.shopP > 0));
  // ---------- the waiting offers (from rules 1 on) ----------
  // Buyers wait at the going price and below it, sellers at the going price and above it. An offer of yours takes all of them
  // at your price or better at once, best price first, each at their own price. What's left of it keeps trading by the minute.
  // How many wait goes by how busy the item is. At the going price: anyone who couldn't be served yet (m.B and m.G, or m.S)
  // and one lot, about two minutes' trade. Then another lot over each 5% further, down to what shops pay or up to the most
  // the item can cost. m.eaten remembers what you took, and new offers fill the gap in about an hour: [how far the buyers'
  // best offer stands below the going price, how many lots of theirs are gone, the same two for the sellers].
  // The other side's offers stay where they are when you push the price, so selling a lot and buying it straight back can't pay.
  const STEP = 0.05, PUSH = 0.15;
  const lot = (m) => Math.max(1, (m.agS + m.agD + m.baseS + m.baseD) * 1.5);
  function settle(m) { const e = m.eaten; for (let k = 0; k < 4; k++) e[k] *= 0.96; if (e[0] + e[1] + e[2] + e[3] < 0.002) m.eaten = null; }
  // What an offer would trade at once, without trading it: { q: how many, coins, last: the last one's price }. The rest is for take and slice/game/js/market-depth.js.
  function book(m, side, pr, qty) {
    const sell = side === 'sell', e = m.eaten || [0, 0, 0, 0], gone = sell ? e[1] : e[3], none = { q: 0, coins: 0, last: 0, w: 0, to: gone, push: 0 };
    let best = price(m) * exp(sell ? -e[0] : e[2]); if (sell && m.hold) best = Math.min(best, S.rich); // nobody has more than that to pay with
    qty = Math.floor(qty); if (!(sell ? pr <= best : pr >= best) || !(qty >= 1) || !(sell || forSale(m))) return none;
    const w = Math.min(qty, Math.floor(sell ? m.B + m.G : m.S)); let q = w, coins = w * best, last = best, to = gone;
    if (w < qty && (sell || (m.traded && (m.agS + m.baseS > 0 || m.shopP > 0)))) {
      const n = lot(m), end = sell ? log(best / (m.floor > 0 ? m.floor : m.P0 * 0.1)) : log((m.P0 * (m.it.u ? 3 : 5) + 1) / best);
      const lots = 1 + Math.max(0, Math.min(end, sell ? log(best / pr) : log(pr / best))) / STEP, k = Math.min(qty - w, Math.floor(n * (lots - gone) + 0.5));
      if (k > 0) { // the sum of their prices: the first lot at the best one, then it falls or climbs evenly
        to = gone + k / n; const a = Math.max(0, gone - 1) * STEP, z = Math.max(0, Math.min(to, lots) - 1) * STEP; last = best * exp(sell ? -z : z);
        const flat = Math.max(0, Math.min(to, 1) - gone) * n, slope = z > a ? best * n / STEP * (sell ? exp(-a) - exp(-z) : exp(z) - exp(a)) : 0;
        q += k; coins += flat * best + slope + Math.max(0, k - flat - (z - a) / STEP * n) * last;
      }
    }
    return q ? { q, coins: sell ? Math.max(coins, q * pr) : Math.min(coins, q * pr), last, w, to, push: PUSH * (q - w) / (lot(m) / STEP + m.B + m.G + m.S) } : none;
  }
  function take(o, m, pl) {
    const sell = o.side === 'sell', b = book(m, o.side, o.price, Math.min(o.qty - o.done, sell ? Infinity : pl.limitLeft(o.item))), push = b.push; if (!b.q) return;
    o.done += b.q; if (sell) { o.coins += b.coins; const n = Math.min(m.B, b.w); m.B -= n; m.G = Math.max(0, m.G - (b.w - n)); } else { o.spent += b.coins; m.S = Math.max(0, m.S - b.w); pl.useLimit(o.item, b.q); }
    m.traded = true; m.hrTrades += b.q; if (b.q === b.w) return;
    const e = m.eaten || (m.eaten = [0, 0, 0, 0]), i = sell ? 0 : 2, near = Math.min(e[i], push);
    m.lp += sell ? -push : push; e[2 - i] += push; e[i] -= near; e[i + 1] = Math.max(Math.min(b.to, 1), b.to - (push - near) / STEP); // the going price follows a little; the offers don't
  }
  function instantFill(o) {
    const m = S.items[o.item]; const pl = S.player;
    if (ruled(1)) { take(o, m, pl); if (o.done >= o.qty) { o.state = 'done'; o.doneT = S.t; } return; }
    // walk into waiting crowd offers at once (up to about 2 minutes of trading plus anyone already waiting)
    let pp = price(m);
    const depth = Math.max(1, (m.agS + m.agD + m.baseS + m.baseD) * 1.5 + (o.side === 'sell' ? m.B + m.G : m.S));
    if (o.side === 'sell' && o.price <= pp) {
      const q = Math.min(o.qty - o.done, Math.floor(depth));
      // average price slides down while the order eats through buyers
      const slide = q / (depth * 8); const avg = pp * (1 - slide / 2);
      o.done += q; o.coins += q * Math.max(o.price, avg); { let left = q; const fromB = Math.min(m.B, left); m.B -= fromB; left -= fromB; m.G = Math.max(0, m.G - left); } m.lp -= Math.min(0.05, slide); m.traded = true;
    } else if (o.side === 'buy' && o.price >= pp && forSale(m)) {
      const q = Math.min(o.qty - o.done, Math.floor(depth), pl.limitLeft(o.item));
      const slide = q / (depth * 8); const avg = pp * (1 + slide / 2);
      o.done += q; o.spent += q * Math.min(o.price, avg); m.S = Math.max(0, m.S - q); m.lp += Math.min(0.05, slide); pl.useLimit(o.item, q); m.traded = true;
    }
    if (o.done >= o.qty) { o.state = 'done'; o.doneT = S.t; }
  }
  function collect(o) {
    const pl = S.player; const id = IT[o.item].id;
    if (o.side === 'sell') { const c = Math.floor(o.coins * (1 - TAX)); const nc = c - o.takenCoins; pl.coins += nc; o.takenCoins = c; }
    else { const n = o.done - o.taken; pl.pack[id] = (pl.pack[id] || 0) + n; o.taken = o.done; }
    if (o.state !== 'active') finish(o);
  }
  function abort(o) { if (o.state === 'active') { o.state = 'aborted'; if (S.player.log && o.n !== undefined) note([S.t, 2, o.n]); } collect(o); }
  function finish(o) {
    const pl = S.player; const id = IT[o.item].id;
    if (o.side === 'sell') { const back = o.qty - o.done; if (back > 0) pl.pack[id] = (pl.pack[id] || 0) + back; }
    else { const refund = o.escrow - Math.ceil(o.spent); if (refund > 0) pl.coins += refund; }
    pl.history.unshift({ t: S.t, side: o.side, item: id, q: o.done, avg: o.done ? (o.side === 'sell' ? o.coins : o.spent) / o.done : 0 });
    o.state = 'collected';
    pl.offers = pl.offers.filter((x) => x.state !== 'collected');
  }
  function playerPull() {
    const pl = S.player; if (pl.coins < CFG.wellCost) return null;
    pl.coins -= CFG.wellCost; S.coin.well += CFG.wellCost;
    const [id, q] = wellPull(CFG.wellCost / 1e6);
    if (id === 'coins') { pl.coins += q; S.coin.wellBack += q; return { coins: q }; }
    pl.pack[id] = (pl.pack[id] || 0) + q; return { item: id, q };
  }
  // straight market sale or purchase by the "test" buttons: no offer slot, hits the crowd at once
  function dump(id, q) { const m = S.items[IX[id]]; const before = price(m); m.S += q; m.traded = true; return before; }
  function buyUp(id, q) { const m = S.items[IX[id]]; const before = price(m); m.B += q; m.traded = true; return before; }

  // ---------- spawn helpers for the lab ----------
  function spawnGroup(kind) {
    if (kind === 'miners') { for (let k = 0; k < 20; k++) { const a = addAgent('gatherer', S.t); SW.gatherer && (a.tag = 'guild'); a.sw = 1; a.style = 'gatherer'; a.xp[1] = XP[29]; a.lv[1] = 30; a.act = { kind: 'gather', act: BY_SK[1].filter((x) => x.lv <= 30)[0], text: 'Mining for the guild' }; a.actLeft = 999; a.hpd = 8; } news('A mining guild of 20 players (and their crowds) sets up at the quarry. Ore is about to get cheaper.', 'event'); }
    if (kind === 'grinder') { const a = addAgent('fighter', S.t, { name: 'Bryn Ironjaw', hpd: 16, weight: 6, foodX: 3, tag: 'grinder' }); a.xp[8] = XP[44]; a.lv[8] = 45; a.sub = 'melee'; news('Bryn Ironjaw starts grinding 16 hours a day and eats three times the usual food. Food will run short.', 'event', a); return a; }
    if (kind === 'newbies') { for (let k = 0; k < 50; k++) addAgent(null, S.t + Math.floor(rnd() * 120)); news('50 new players join after a festival. Beginner gear and supplies are in demand.', 'event'); }
  }

  // ---------- reading ----------
  function fmt(n) { if (n == null || isNaN(n)) return '-'; const a = Math.abs(n); if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M'; if (a >= 1e5) return Math.round(n / 1e3) + 'K'; return Math.round(n).toLocaleString('en-US'); }
  function fmtP(p) { if (p == null || isNaN(p)) return '-'; if (p < 10) return p.toFixed(2); if (p < 100) return p.toFixed(1); return fmt(p); }
  function clock(t) { const x = localMinutes(t == null ? S.t : t, 1), d = Math.floor(x / 1440) + 1, h = Math.floor((x % 1440) / 60), mi = x % 60; return 'Day ' + d + ', ' + (h % 12 || 12) + ':' + String(mi).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); }
  function itemInfo(i) {
    const m = S.items[i]; const p = price(m);
    let v24 = 0; for (const x of m.vol24) v24 += x;
    const makers = S.agents.filter((a) => a.quit < 0 && a.join <= S.t && canMake(a, m.it)).length;
    return { m, p, v24, makers, limit: yourLimit(m), half: 0 };
  }
  function canMake(a, it) {
    const ii = IX[it.id]; const mk = MAKERS[ii]; if (mk && mk.some((x) => a.lv[x.s] >= x.lv)) return true;
    const dr = DROPPERS[ii]; if (dr && dr.some((mo) => a.lv[8] >= mo.lv + (mo.boss ? 6 : -2))) return true;
    return false;
  }
  function history(i, range) {
    const m = S.items[i]; const out = [];
    if (range <= 720) { for (let k = range - 1; k >= 0; k--) { const t = S.t - k; out.push([t, m.h1[((t % MIN1) + MIN1) % MIN1]]); } }
    else { const hrs = Math.floor(range / 60); const nowH = Math.floor(S.t / 60); for (let k = hrs - 1; k >= 0; k--) { const hh = nowH - k; out.push([hh * 60, hh >= 0 ? m.hH[hh % m.hH.length] : NaN]); } }
    return out;
  }
  function serverStats() {
    const live = S.agents.filter((a) => a.quit < 0 && a.join <= S.t);
    const online = live.filter((a) => a.online).length;
    const top = SK.map((s, i) => Math.max(0, ...live.map((a) => a.lv[i])));
    return { live: live.length, online, crowd: live.length * CROWD, top, joined: S.stats.joined, quit: S.stats.quit };
  }

  const api = { addHours, burnable, shrineXp, shrineRef, WELL, playerPull, CHASE, SPOT, CFG, setScale: (k) => (SCALE = k), scale: () => SCALE, SK, SKN, STYLES, CROWD, EVENTS, IT, IX, reset: (o) => { reset(o); playerApi(); if (S.player.log) playLog(); return S; }, step, state: () => S, price, fmt, fmtP, clock, itemInfo, history, fireEvent, spawnGroup, placeOffer, collect, abort, dump, buyUp, forSale, hidden, keepOffers, okLog, okRules, book, wellPaid, helpers, worth, serverStats, limitOf, canMake, envelope, lvOf, TAX, HR };
  return api;
  }

  // one engine per item list, made when first needed. SIM always shows the one that was reset last.
  const made = {}, NEWEST = Math.max(1, ...Object.keys(root.HM.lists || {}).map(Number)), RULES = 4, SIM = {};
  function use(list) {
    const n = list === 1 || (root.HM.lists && root.HM.lists[list]) ? list : 1;
    if (!made[n]) {
      let H = root.HM;
      if (n > 1) { // list 1 as it was, plus what this list adds
        const own = root.HM.lists[n], L = own.like ? { ...root.HM.lists[own.like], ...own } : own, b = JSON.parse(LIST1); // like: the same items as that list
        H = { ...b, items: [...b.items, ...L.items], acts: [...b.acts, ...L.acts].map((a) => (L.xpH && L.xpH[a.id] !== undefined ? { ...a, xpH: L.xpH[a.id] } : a)), chaseP: L.chaseP, moreGear: L.moreGear, joinCap: L.joinCap, pop: L.pop, real: L.real, trueXp: L.trueXp, buyX: L.buyX, shops: L.shops ? Object.fromEntries(Object.entries({ ...b.shops, ...L.shops }).filter((x) => x[1])) : b.shops, sameMath: L.sameMath, later: root.HM.later, icons: root.HM.icons };
      }
      made[n] = engine(H);
    }
    Object.assign(SIM, made[n], { reset, list: n, NEWEST, RULES });
    return made[n];
  }
  // o.log: your offers so far (S.player.log, saved with the game). Without it the server is rebuilt as if you had never traded.
  function reset(o = {}) { return use(o.list || 1).reset(o); }
  const LIST1 = JSON.stringify({ ...root.HM, lists: undefined, later: undefined, faces: undefined, icons: undefined }); // before engine 1 adds its rare drops to it
  use(1);
  root.SIM = SIM;
  if (typeof module !== 'undefined') module.exports = SIM;
})(typeof window !== 'undefined' ? window : globalThis);
