// Making things. At a station: click it, pick what to make, and it keeps going until you stop it or run out. By hand,
// anywhere: use one item on another in your pack (knife on logs, needle on leather, tips on arrows). Levels, XP, ticks,
// ingredients and tools all come from items.json "actions". Fields, sheep, campfires and the boat are in outdoors.js.
import { H, rnd, cheb } from './hub.js';
import { G, DATA, lvOf } from './data.js';
import * as V from './view.js';
import { P, W, addItem, removeItem, invCount, addXp, addLoot, aName, idle, faceTile, refreshHeld, adjacent, setAction } from './game.js';
import { buildingAt } from './view.js';
import { objectTiles } from '../../../editor/mapdata.js';
import { win, ico, U, openMenu, askX, emph, itemInfo } from './ui.js';
import * as Out from './outdoors.js';
import * as Shrine from './shrine.js';
export { alsoFish, gatherRoll } from './outdoors.js';

const S = () => H.S;
const I = DATA.items;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const low = (id) => (I[id] ? I[id].n.toLowerCase() : id.replace(/_/g, ' '));
const say = (t, k = 'game', c = '') => H.ui.say(t, k, c);

// ---------- which map objects are stations
const STATION = {
  furnace: { verb: 'Smelt', name: 'Furnace', groups: [['bars', 'Bars', 'bronze_bar'], ['jewel', 'Jewellery', 'gold_ring']], clip: 'Fish' },
  anvil: { verb: 'Smith', name: 'Anvil', groups: ['bronze', 'iron', 'steel', 'cobalt', 'starmetal'].map((m) => [m, cap(m), m + '_bar']), clip: 'Mine' },
  range: { verb: 'Cook', name: 'Cooking range', groups: [['food', 'Food', 'trout']], clip: 'Fish' },
  greatforge: { verb: 'Smelt', name: 'Great Forge', ask: 'What would you like to smelt?', clip: 'Fish', begin: 'You feed the Great Forge.' },
  windmill: { verb: 'Grind', name: 'Windmill', ask: 'What would you like to grind?', clip: 'Fish', begin: 'You pour the wheat into the hopper.' },
  smokehouse: { verb: 'Smoke', name: 'Smokehouse', ask: 'What would you like to smoke?', clip: 'Fish', begin: 'You hang the fish over the smoke.' },
  potter: { verb: 'Shape clay', name: "Potter's wheel and kiln", ask: 'What would you like to make?', clip: 'Fish', begin: 'You start the wheel turning.' },
  craft: { verb: 'Craft', name: 'Craft hall', ask: 'What would you like to make?', clip: 'Fish', begin: 'You settle down to work.' },
  glyphfont: { verb: 'Bind glyphs', name: 'Glyph font', ask: 'Which glyphs would you like to bind?', clip: 'Fish', begin: 'You reach into the light.' },
  starwatch: { verb: 'Bind glyphs', name: 'Starwatch circle', ask: 'Which glyphs would you like to bind?', clip: 'Fish', begin: 'You reach up to the stars.' },
  fletching: { verb: 'Fletch', name: "Bowyer's bench", groups: [['arrows', 'Arrows', 'bronze_arrow'], ['bows', 'Bows', 'oak_bow'], ['staves', 'Staves', 'oak_staff']], clip: 'Fish' },
  boat: { verb: 'Fish from', name: 'Deep-sea boat', ask: 'What would you like to fish for?', clip: 'Fish' },
  wheat: { verb: 'Pick', name: 'Wheat', groups: [], use: (o) => Out.pick(o, 'wheat') },
  flax: { verb: 'Pick', name: 'Flax', groups: [], use: (o) => Out.pick(o, 'flax') },
  sheep: { verb: 'Shear', name: 'Sheep', groups: [], use: (o) => Out.pick(o, 'sheep') },
  bank_chest: { verb: 'Bank', name: 'Bank chest', groups: [], use: (o, e, use) => { const n = { name: stationName(o), role: 'bank', e }; return use === '@offers' ? H.eco.open(n) : use === '@exchange' ? H.eco.openCollect(n) : H.ui.openBank(n); } },
  deposit_box: { verb: 'Deposit', name: 'Deposit box', groups: [], use: (o, e) => H.ui.openDeposit({ name: stationName(o), role: 'bank', e }) },
  shrine: { verb: 'Burn gear at', name: 'Shrine', groups: [], use: (o, e, use) => Shrine.open(o, e, use) },
  waystone: { verb: 'Travel', name: 'Waystone', groups: [], use: (o) => H.ways.touch(o) },
  water: { verb: 'Fill bucket', name: 'Well', groups: [], clip: 'Fish' },
};
for (const k in STATION) STATION[k].groups = STATION[k].groups || [['all', STATION[k].name, '']];
export const stationKind = (o) => (o && STATION[o.station] ? o.station : o && o.model === 'Well' ? 'water' : o ? Out.kindOf(o) : null);
export const stationVerb = (o) => (o.station === 'waystone' && !H.ways.known(o.id) ? 'Touch' : STATION[stationKind(o)].verb);
export const stationName = (o) => o.name || STATION[stationKind(o)].name;
export function stationTiles(o) {
  if (o._tiles) return o._tiles;
  const t = objectTiles({ ...o, scale: o._scale0 ?? o.scale }, o._cat, V.V.world.sizes[o._model0 || o.model]); if (!t.length) t.push([Math.floor(o.x), Math.floor(o.z)]);
  return (o._tiles = t);
}
// next to the station, and on the same side of the wall as it
export function atStation(o) {
  if (!o) return () => true; // by hand: wherever you stand
  const T = stationTiles(o), B = buildingAt(null, T[0][0], T[0][1]);
  const near = Out.FIELD[stationKind(o)] ? (a, b, x, z) => cheb(a, b, x, z) <= 1 : adjacent; // you can stand among the flax
  return (a, b) => T.some(([x, z]) => near(a, b, x, z)) && buildingAt(null, a, b) === B;
}

// one solid click box around each station, so gaps in the model (the furnace mouth, the well's frame) still count
const placed = new Map(); // station object -> its click box
export const stations = () => [...placed.keys()];
export function place(o) { const h = V.hitBoxFor(o); if (Out.FIELD[stationKind(o)]) for (const x of [h, h.parent]) if (x) x.matrixAutoUpdate = x.matrixWorldAutoUpdate = false; V.pickables.set(h, { kind: 'object', ref: o }); placed.set(o, h); }
export function unplace(o) { if (!placed.has(o)) return; V.dropHitBox(placed.get(o)); placed.delete(o); }
export function addPiece(piece) { for (const o of piece.objects) if (stationKind(o)) { if (o.travel) o._tiles = Out.boatTiles(o); place(o); if (o.station === 'shrine') Shrine.light(o); } }
export function removePiece(piece) { for (const o of piece.objects) { unplace(o); Out.forget(o); Shrine.douse(o); } }

// ---------- recipes
const byHand = (r) => r.station === 'anywhere' || r.station === 'water';
const groupOf = (r) => (r.station === 'furnace' ? (r.skill === 'crafting' ? 'jewel' : 'bars') : r.station === 'anvil' ? r.inputs[0].item.replace(/_bar$/, '') : r.station === 'range' ? 'food'
  : r.skill === 'fletching' ? (/_staff$/.test(out(r)) ? 'staves' : /_bow(_u)?$/.test(out(r)) ? 'bows' : 'arrows') : r.station === 'anywhere' ? (r.tool === 'chisel' ? 'gems' : r.inputs[0].item) : 'all');
const cache = {}, STATION_FOR = { fletching: (r) => r.station === 'anywhere' && r.skill === 'fletching', boat: (r) => /^node:(halibut|squid)$/.test(r.station) };
// what can be made by using one item on another: everything "anywhere" with ingredients, and water on clay
const hand = () => (cache.hand = cache.hand || G.actions.filter((r) => byHand(r) && r.skill !== 'general' && r.inputs.length && r.outputs.length && I[out(r)]).sort((a, b) => a.level - b.level));
// Repairs are left out for now: nothing in this area wears down yet.
export function recipes(kind) {
  return (cache[kind] = cache[kind] || G.actions.filter((r) => (STATION_FOR[kind] ? STATION_FOR[kind](r) : r.station === kind) && r.outputs.length && I[r.outputs[0].item]).sort((a, b) => a.level - b.level));
}
const recipe = (id) => G.actions.find((r) => r.id === id);
const out = (r) => r.outputs[0].item;
const level = (r) => (r.skill === 'general' ? 99 : lvOf(S().xp[r.skill] || 0));
// Arrows are made ten at a time, but a smaller heap works too: 7 shafts and 7 feathers make 7, for 7 tenths of the XP.
const loose = (r) => r.inputs.length > 0 && r.outputs.length === 1 && r.outputs[0].qty > 1 && r.inputs.every((x) => x.qty === r.outputs[0].qty);
const least = (r) => Math.min(...r.inputs.map((x) => invCount(x.item)));
const canMake = (r) => (!r.inputs.length ? Infinity : loose(r) ? Math.ceil(least(r) / r.outputs[0].qty) : Math.min(...r.inputs.map((x) => Math.floor(invCount(x.item) / x.qty))));
const yields = (r) => (loose(r) ? least(r) : canMake(r) * r.outputs[0].qty); // how many you'd end up with
const short = (r) => r.inputs.filter((x) => invCount(x.item) < (loose(r) ? 1 : x.qty));
const hasTool = (r) => !r.tool || invCount(r.tool) > 0 || (S().eq.hand && S().eq.hand[0] === r.tool);
// Burning: 2 in 5 at the level you first can cook something, easing to never at its "stops burning" level.
// A campfire is harder to cook on than a range: burning stops 5 levels later there.
export function burnChance(r, lv = level(r), o = null) { const stops = r.burnStops && r.burnStops + (o && o._fire ? 5 : 0); return stops && lv < stops ? 0.4 * (stops - lv) / Math.max(1, stops - r.level) : 0; }
function toolHint(r, one = false) {
  for (const sh of DATA.shops) { const row = sh.sells.find((x) => x[0] === r.tool); if (row) return ' ' + (sh.keeper || sh.name).split(',')[0] + (sh.town && sh.town !== 'Hollowmere' ? ' in ' + sh.town : '') + ' sells ' + (one ? 'it' : 'them') + ' for ' + row[1].toLocaleString() + ' coins.'; }
  return '';
}
// why you can't make this right now, or ''
function whyNot(r) {
  if (level(r) < r.level) return 'You need ' + cap(r.skill) + ' level ' + r.level + ' to ' + r.verb.toLowerCase() + ' ' + (r.station === 'range' ? 'that' : aName(out(r))) + '.';
  if (!hasTool(r)) return 'You need ' + aName(r.tool) + ' for that.' + toolHint(r);
  const miss = short(r);
  if (miss.length) return 'You need ' + miss.map((x) => (loose(r) ? 'some ' + plural(x.item) : x.qty > 1 ? x.qty + ' ' + plural(x.item) : some(x.item))).join(' and ') + ' for that.' + (miss.length === 1 && miss[0].item === 'linen_thread' ? toolHint({ tool: 'linen_thread' }, true) : '');
  return '';
}
const some = (id) => (/(thread|cloth|weave|leather|clay|coal|ore|water)$/.test(low(id)) ? 'some ' + low(id) : aName(id));
const plural = (id) => { const n = low(id); if (/^\w+ of /.test(n)) return n.replace(/^(\w+)/, '$1s'); return /(s|ore|coal|water|flour|bread|beef|meat|clay|flax|wheat|wool|bait|thread|cloth|weave|leather|ash)$/.test(n) ? n : n + 's'; };

// ---------- the window
let cur = null; // { o, kind, key, list, groups, group }: o is the station, or null when you're working by hand
const memory = () => (S().make = S().make || {});
export function openStation(o, useId) {
  const kind = stationKind(o); if (STATION[kind].use) { const [tx, tz] = stationTiles(o)[0]; return STATION[kind].use(o, { tx, tz }, useId); }
  const list = recipes(kind), m = memory();
  if (kind === 'water' && useId === 'clay') { const wet = hand().find((r) => out(r) === 'soft_clay'); if (invCount('bucket_water') || !invCount('bucket')) return start(wet, 'All', null); say('Fill your bucket here first, then use the water on the clay.', 'game'); return; }
  if (kind === 'water') { const r = list[0]; if (!invCount('bucket')) { say('You need an empty bucket to fill.' + toolHint({ tool: 'bucket' }), 'game', 'bad'); return; } return start(r, 'All', o); }
  const st = STATION[kind], has = (g) => list.some((r) => groupOf(r) === g);
  const groups = st.groups.filter(([g]) => has(g));
  let group = null;
  if (useId) { // an item used on the station: open where it belongs
    const fit = list.filter((r) => r.inputs.some((x) => x.item === useId) || (useId === r.tool));
    if (!fit.length) { say('That\'s no use here.', 'game'); return; }
    if (useId !== 'hammer') { const best = fit.find((r) => !whyNot(r)) || fit[0]; group = groupOf(best); if (!whyNot(best) && !(recipe(m[kind]) && fit.includes(recipe(m[kind])))) m[kind] = best.id; }
  }
  // otherwise the tab you have materials for, best metal first, or the one you used last
  if (!group) { const able = list.filter((r) => canMake(r) > 0 && level(r) >= r.level); const lastR = recipe(m[kind]); group = lastR && canMake(lastR) > 0 ? groupOf(lastR) : able.length ? groupOf(able[able.length - 1]) : lastR ? groupOf(lastR) : groups[0][0]; }
  cur = { o, kind, key: keyOf(o, list[0]), list, group, groups };
  win('make', esc(stationName(o)), html(), { cls: 'big', label: stationName(o) });
}
// your last choice is remembered per station, and per skill for work done by hand (shared with the bowyer's bench)
const keyOf = (o, r) => { const k = o && stationKind(o); return k && k !== 'fletching' ? k : r.skill; };

// ---------- one item used on another, in either order
const LOGS = /_logs$/, TOOL_USE = { knife: 'You use a knife on logs.', needle: 'You use a needle on leather or cloth, with linen thread.', chisel: 'You use a chisel on uncut gems.', shears: 'You use shears on a sheep.', tinderbox: 'You use a tinderbox on logs.', hammer: 'You use a hammer at an anvil, with metal bars.' };
export function useOn(a, b) {
  if (!a || !b || a === b) return; const [x, y] = [a[0], b[0]];
  if (x === y) return say('Nothing interesting happens.', 'game');
  if (x.startsWith('slip:') || y.startsWith('slip:')) return say('Swap the banker\'s slip back at a bank first.', 'game');
  const has = (t) => x === t || y === t, other = (t) => (x === t ? y : x);
  if (has('tinderbox') && LOGS.test(other('tinderbox'))) return Out.lightFire(other('tinderbox'));
  let fit = hand().filter((r) => [x, y].every((i) => i === r.tool || r.inputs.some((q) => q.item === i)));
  if (fit.length && has('needle') && has('linen_thread')) { fit = fit.filter((r) => invCount(r.inputs[0].item)); if (!fit.length) return say('You need some leather or cloth to sew.', 'game'); }
  if (!fit.length) {
    const tool = [x, y].find((i) => TOOL_USE[i]);
    if (has('arrow_shaft') && /_arrowheads$/.test(other('arrow_shaft'))) return say('The shafts need feathers before the arrowheads go on.', 'game');
    return say(tool ? TOOL_USE[tool] : x === 'coins' || y === 'coins' ? 'Nothing interesting happens.' : 'The ' + plural(x) + ' and the ' + plural(y) + ' don\'t go together.', 'game');
  }
  if (fit.length === 1) return start(fit[0], S().makeQty ?? 'All', null);
  openHand(fit);
}
const MAT = { gems: ['Gems', 'uncut_agate'] };
function openHand(list) {
  const groups = [...new Set(list.map(groupOf))].slice(-8).map((g) => MAT[g] ? [g, ...MAT[g]] : list[0].skill === 'fletching' ? [g, cap(g), out(list.find((r) => groupOf(r) === g))] : [g, I[g] ? I[g].n.replace(/ cloth$/, '') : cap(g), g]);
  const lastR = recipe(memory()[list[0].skill]), able = list.filter((r) => !whyNot(r)), first = list.includes(lastR) && !whyNot(lastR) ? lastR : able[able.length - 1] || list[0];
  // one kind of log makes shafts, a bow and a staff: that's one page, not three tabs
  const flat = groups.length < 2 || list[0].skill === 'fletching'; cur = { o: null, kind: 'hand', key: list[0].skill, list, groups: flat ? [['all', '', '']] : groups, group: flat ? 'all' : groupOf(first) };
  const t = cap(list[0].skill); win('make', t, html(), { cls: 'big', label: t });
}
function html() {
  const s = S(), { kind, group, groups } = cur, list = cur.list.filter((r) => group === 'all' || groupOf(r) === group), boat = kind === 'boat';
  const q = s.makeQty ?? 'All', custom = typeof q === 'number' && ![1, 5, 10].includes(q), last = memory()[cur.key];
  const sk = list[0] ? list[0].skill : 'smithing', lv = level(list[0]), needsTool = list.find((r) => !hasTool(r));
  return '<div class="mktop"><div class="btabs">' + (groups.length > 1 ? groups.map(([g, n, icon]) => '<button data-u-mkgroup="' + g + '" aria-pressed="' + (g === group) + '" title="' + n + '">' + ico(icon) + (groups.length * 46 + groups.map((x) => x[1]).join('').length * 6.7 > 420 ? '' : '<span>' + n + '</span>') + '</button>').join('') : '<b class="mkone">' + ((STATION[kind] || {}).ask || (kind === 'range' ? 'What would you like to cook?' : 'What would you like to make' + (list.length && list.every((r) => r.verb === 'Sew') ? ' from ' + esc(low(list[0].inputs[0].item)) : '') + '?')) + '</b>') + '</div><span class="mklv">' + cap(sk) + ' <b>' + lv + '</b></span></div>'
    + '<div class="mkgrid">' + list.map((r) => {
      const id = out(r), locked = lv < r.level, n = boat ? 0 : canMake(r), qty = r.outputs[0].qty;
      const need = r.inputs.map((x) => '<span class="' + (short(r).includes(x) ? 'no' : 'ok') + '">' + x.qty + ' ' + esc(shortName(x, r)) + '</span>').join(', ') || (hasTool(r) ? 'Harpoon' : '<span class="no">Harpoon</span>');
      return '<button class="mk' + (locked ? ' locked' : n > 0 || boat ? '' : ' short') + (r.id === last ? ' last' : '') + '" data-u-make="' + r.id + '" aria-label="' + esc(r.verb + ' ' + I[id].n + (locked ? ', needs level ' + r.level : boat ? '' : ', you can make ' + (n > 0 ? yields(r) : 0))) + '">' + ico(id) + (qty > 1 ? '<i class="x">x' + qty + '</i>' : '') + (n > 0 && !locked ? '<i class="n">' + yields(r).toLocaleString() + '</i>' : '') + '<b>' + esc(shortOut(r)) + '</b><em>' + (locked ? 'Level ' + r.level : need) + '</em></button>';
    }).join('') + '</div>'
    + (boat ? '<div class="bbar"><span class="mknote">' + (needsTool ? '<span class="no">You need a harpoon in your pack or hand.</span>' : 'You keep fishing until your pack is full.') + '</span></div>' : '<div class="bbar"><span class="lbl">How many</span><div class="seg">' + [1, 5, 10].map((v) => '<button data-u-mkqty="' + v + '" aria-pressed="' + (q === v) + '">' + v + '</button>').join('') + '<button data-u-mkqty="X" aria-pressed="' + custom + '">' + (custom ? q : 'X') + '</button><button data-u-mkqty="All" aria-pressed="' + (q === 'All') + '">All</button></div><span class="grow"></span><span class="mknote">' + (needsTool ? '<span class="no">You need ' + aName(needsTool.tool) + ' in your pack.</span>' : recipe(last) && list.includes(recipe(last)) ? 'Space: ' + esc(low(out(recipe(last)))) + ' again' : '') + '</span></div>');
}
// inside a tab the metal is already clear, so names stay short enough to read
const shortOut = (r) => { const n = I[out(r)].n; return r.station === 'anvil' || r.verb === 'Sew' ? cap(n.replace(/^\w+ /, '')) : /_bow_u$/.test(out(r)) ? n.replace(/ bow \(unstrung\)$/, ', unstrung') : out(r) === 'arrow_shaft' ? cap(low(r.inputs[0].item).replace(/ logs$/, '')) + ' shafts' : n; };
const shortName = (x, r) => (byHand(r) ? (x.item === 'linen_thread' ? 'thread' : x.item === 'headless_arrow' ? 'headless' : /_bow_u$/.test(x.item) ? 'unstrung' : x.item === 'arrow_shaft' ? 'shafts' : x.item === 'feather' ? 'feathers' : LOGS.test(x.item) ? (x.qty > 1 ? 'logs' : 'log') : low(x.item).replace(/^.* (cloth|leather|arrowheads)$/, (m, w) => (w === 'arrowheads' ? 'heads' : w))) : r.station === 'anvil' ? (x.qty > 1 ? 'bars' : 'bar') : low(x.item).replace(/^raw /, '').replace(/ (ore|bar)$/, r.station === 'furnace' ? '' : ' $1').replace('bucket of ', ''));
export function refresh() {
  if (U.openWin !== 'make' || !cur) return; const b = document.querySelector('#windows .wbody'); if (b) b.innerHTML = html();
}
export function tipFor(id) { // hover text for one recipe
  const r = recipe(id), o = out(r), lv = level(r), b = burnChance(r, lv, cur && cur.o);
  let t = itemInfo(o, r.outputs[0].qty);
  if (r.inputs.length) t += '<span>Uses ' + r.inputs.map((x) => x.qty + ' ' + esc(x.qty > 1 ? plural(x.item) : low(x.item)) + ' (you have ' + invCount(x.item).toLocaleString() + ')').join(', ') + '</span>';
  t += '<span class="verb">' + cap(r.skill) + ' level ' + r.level + ' · ' + r.xp + ' XP ' + (loose(r) ? 'for ' + r.outputs[0].qty : 'each') + (r.burnStops ? lv < r.level ? '' : b > 0 ? ' · burns about ' + Math.max(1, Math.round(b * 100)) + '% until level ' + (r.burnStops + (cur && cur.o && cur.o._fire ? 5 : 0)) : ' · never burns' : '') + '</span>';
  return t;
}
export function menuFor(e, id) {
  const r = recipe(id), m = (q) => () => start(r, q, cur.o), v = r.verb;
  if (cur.kind === 'boat') return openMenu(e, esc(I[out(r)].n), [['Fish for ' + esc(low(out(r))), m('All')], ['Examine', () => say(I[out(r)].note || cap(aName(out(r))) + '.', 'game')]]);
  const list = [[emph(v, '1'), m(1)], [emph(v, '5'), m(5)], [emph(v, '10'), m(10)]];
  if (S().lastX) list.push([emph(v, S().lastX), m(S().lastX)]);
  list.push([emph(v, 'X'), () => askX(e, v, (q) => start(r, q, cur.o))], [emph(v, 'All'), m('All')], ['Examine', () => say(I[out(r)].note || cap(aName(out(r))) + '.', 'game')]);
  openMenu(e, esc(I[out(r)].n), list);
}
export function click(d, e) { // clicks inside the window
  if (d.uMkgroup) { cur.group = d.uMkgroup; return refresh(); }
  if (d.uMkqty) { if (d.uMkqty === 'X') return askX(e, 'Make', (n) => { S().makeQty = n; refresh(); }); S().makeQty = d.uMkqty === 'All' ? 'All' : +d.uMkqty; return refresh(); }
  if (d.uMake) start(recipe(d.uMake), S().makeQty ?? 'All', cur.o);
}
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || U.openWin !== 'make' || !cur || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  e.preventDefault(); const r = recipe(memory()[cur.key]); if (r && cur.list.includes(r)) start(r, S().makeQty ?? 'All', cur.o);
}, true);

// ---------- doing it, on the game tick
export function start(r, q, o) {
  const why = whyNot(r); if (why) { say(why, 'game', 'bad'); return; }
  const kind = o && stationKind(o); if (!Out.FIELD[kind]) memory()[keyOf(o, r)] = r.id;
  if (kind === 'boat') return Out.fishFrom(o, r);
  setAction({ type: 'make', r, o, left: q === 'All' ? Infinity : q, made: 0, burnt: 0 });
}
const HELD = { anvil: 'hammer' };
const BEGIN = { furnace: (r) => (r.skill === 'crafting' ? 'You set to work on the ' + low(out(r)) + '.' : 'You put the ore in the furnace.'), anvil: () => 'You lay the metal on the anvil and start hammering.', range: () => 'You put the food on to cook.', water: () => 'You lower your bucket into the well.' };
const HAND_BEGIN = { Carve: 'You start carving.', Fletch: 'You start fixing feathers to the shafts.', Tip: 'You start fitting the arrowheads.', String: 'You start stringing.', Sew: 'You thread your needle and start sewing.', Cut: 'You start cutting the gems.', Wet: 'You work the water into the clay.', Light: 'You try to light the logs.' };
function made(r, n) { // what one round of work by hand says
  const id = out(r); if (id === 'soft_clay') return 'You soften the clay.';
  return 'You ' + ({ Carve: 'carve', Fletch: 'make', Tip: 'make', String: 'string', Sew: 'sew', Cut: 'cut' }[r.verb] || 'make') + ' ' + (n > 1 ? n + ' ' + plural(id) : /(vambraces|chaps|boots|gloves|shoes)$/.test(id) ? 'a pair of ' + low(id) : aName(id)) + '.';
}
export function makeTick(a) {
  const { r, o } = a, kind = o ? stationKind(o) : null, byhand = r.station === 'anywhere' || !kind;
  if (W.near.some((m) => m.target === P && !m.dead && cheb(m.e.tx, m.e.tz, P.e.tx, P.e.tz) <= 1)) return finish(a, 'Something is attacking you, so you stop.');
  if (Out.FIELD[kind]) return Out.fieldTick(a, finish);
  if (o) { const t = stationTiles(o)[0]; faceTile(P.e, t[0], t[1]); }
  if (!a.started) {
    a.started = true; a.next = r.ticks; say(byhand ? HAND_BEGIN[r.verb.split(' ')[0]] : BEGIN[kind] ? BEGIN[kind](r) : STATION[kind].begin, 'skill');
    V.setHeld(P.actor, HELD[kind] || (byhand && r.tool) || null); P.borrowed = true; // hammer in hand at the anvil, empty hands elsewhere
  }
  P.actor.play(kind ? STATION[kind].clip : 'Fish', false, kind === 'anvil' ? 1 : 0.8);
  if (--a.next > 0) return;
  a.next = r.ticks;
  const why = whyNot(r); if (why) return finish(a, why); // something changed: you dropped the ore, or put the hammer away
  if (a.fire) { removeItem(a.fire, 1); finish(a, ''); return Out.placeFire(); }
  const full = r.outputs[0].qty, part = loose(r) ? Math.min(full, least(r)) / full : 1; // a last handful of arrows counts for its share
  for (const x of r.inputs) removeItem(x.item, Math.round(x.qty * part));
  const s = S(), st = s.stats, id = out(r);
  if (rnd() < burnChance(r, undefined, o)) {
    give('burnt_food', 1); a.burnt++; say('You burn the ' + low(r.inputs[0].item).replace(/^raw /, '') + '.', 'skill', 'bad');
  } else {
    give(id, Math.round(full * part)); for (const x of r.outputs.slice(1)) if (!x.chance) give(x.item, x.qty);
    a.made++; if (kind === 'furnace' && r.skill === 'smithing') st.bars++; if (kind === 'anvil') st.smithed++; if (kind === 'range') st.cooked++;
    if (byhand) say(made(r, Math.round(full * part)), 'skill'); else if (kind !== 'water') say({ furnace: r.skill === 'crafting' ? 'You make ' + aName(id) + '.' : 'You get ' + aName(id) + '.', anvil: 'You hammer out ' + aName(id) + '.', range: r.verb === 'Bake' ? 'You bake the ' + low(id) + '.' : 'You cook the ' + low(id) + '.' }[kind] || 'You ' + r.verb.toLowerCase() + ' ' + aName(id) + '.', 'skill');
    if (r.xp && s.xp[r.skill] !== undefined) addXp(r.skill, r.xp * part);
  }
  H.ui.renderPage(); H.ui.taskCheck();
  if (--a.left <= 0) return finish(a, '');
  if (canMake(r) < 1) finish(a, 'out');
}
function give(id, n) { const got = addItem(id, n); if (got < n) addLoot(P.e.tx, P.e.tz, [[id, n - got]]); }
function finish(a, why) {
  const kind = a.o ? stationKind(a.o) : null; P.act = null; endMake(); idle();
  if (why === 'out') {
    if (kind === 'water') return say('Your bucket' + (a.made > 1 ? 's are' : ' is') + ' full.', 'game');
    const gone = short(a.r).map((x) => plural(x.item)); say('You have run out of ' + gone.join(' and ') + '.', 'game');
  } else if (why) say(why, 'game', 'bad');
}
// your own weapon or tool goes back in your hand once you stop (called every tick)
export function endMake() { if (P.borrowed && !(P.act && P.act.type === 'make')) { P.borrowed = false; refreshHeld(); } }
// every game tick: fields and fleeces grow back, campfires burn out
export function tick(t) { Out.tick(t); }
