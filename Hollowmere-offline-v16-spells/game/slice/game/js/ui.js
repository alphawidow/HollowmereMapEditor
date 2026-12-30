// The Oak & iron panels (from the UI mockups, ui/ui.js) wired to the real game state.
// Pack, gear, skills, combat, spells, tasks, collection, Exchange offers, map and settings tabs;
// bank, shop, talk, death chest and skill-guide windows; in-game right-click menus; XP drops.
import { H } from './hub.js';
import { drawFigure, pose } from './worn.js';
import { DATA, G, lvOf, storeBuyPrice, shopRefusal } from './data.js';
import { hpMax, coins as coinsOf, combatLevel, save, putSave, wipe, starterKit, keepCopy, copyOf, dropCopy } from './state.js';
import * as SF from './savefile.js';
import * as V from './view.js';
import { P, W, addItem, removeItem, invCount, isStack, freeSlots, addLoot, refreshHeld, attackInfo, stances, attackMode, chestFee, stockOf, takeStock, takeCoins } from './game.js';
import { mountSkillGuide } from '../../../ui/skill-guide.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const I = DATA.items;
const ui = $('ui');
let atlas = { icons: {} }, portraits = { icons: {} };
const S = () => H.S;
const lv = (k) => lvOf(H.S.xp[k]);

// ---------- icons
// glyphstones: pale stone with a rune that glows, each its own colour, so they never look switched off
const glyph = (c, rune) => '<path d="M20 3.5 36 14l-5 20H9L4 14z" fill="#d8c8a4" stroke="#33240f" stroke-width="2" stroke-linejoin="round"/><path d="M20 3.5 36 14l-16 5L4 14z" fill="#efe3c4" opacity=".75"/><path d="M31 34 36 14l-16 5z" fill="#a58f66" opacity=".55"/><circle cx="20" cy="21" r="10" fill="' + c + '" opacity=".38"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="' + rune + '" stroke="#2b1c0c" stroke-width="6.4"/><path d="' + rune + '" stroke="' + c + '" stroke-width="3.6"/><path d="' + rune + '" stroke="#fff" stroke-width="1.2" opacity=".85"/></g>';
const GLYPH = { spell_freeze: glyph('#7fe4ff', 'M20 10v21M11 15l18 11M29 15 11 26'), spell_leech: glyph('#ff3b63', 'M20 30C6 20 12 9 20 16c8-7 14 4 0 14z'), spark_glyph: glyph('#ffd23c', 'M23 11 15 22h9l-6 9'), travel_glyph: glyph('#35dcef', 'M13 14l14 14M27 14 13 28'), star_glyph: glyph('#9db4ff', 'M20 11v20M12 16l16 10M28 16 12 26'), ember_glyph: glyph('#ff7a2a', 'M20 11c7 7 7 10 5 14-2 4-8 4-10 0-1-4 1-5 2-8 1 3 3 3 3 1z') };
export function ico(id, cls = '') {
  if (id === 'coins') return '<i class="ic coin ' + cls + '"><svg viewBox="0 0 40 40" aria-hidden="true"><g stroke="#3a2408" stroke-width="2"><ellipse cx="15" cy="27" rx="10" ry="6" fill="#d9a63a"/><ellipse cx="25" cy="24" rx="10" ry="6" fill="#e8b84a"/><ellipse cx="20" cy="16" rx="10" ry="6" fill="#f2c95c"/></g><ellipse cx="18" cy="14.5" rx="4" ry="1.6" fill="#fff3c2" opacity=".7"/></svg></i>';
  if (GLYPH[id]) return '<i class="ic coin ' + cls + '"><svg viewBox="0 0 40 40" aria-hidden="true">' + GLYPH[id] + '</svg></i>';
  const p = atlas.icons[id]; if (!p) return '<i class="ic ' + cls + '"></i>';
  return '<i class="ic ' + cls + '" style="--c:' + p[0] / 64 + ';--r:' + p[1] / 64 + '"></i>';
}
function face(key) { const p = portraits.icons[key]; return p ? '<i class="face" style="--c:' + p[0] / 64 + ';--r:' + p[1] / 64 + '"></i>' : ''; }
const SKILL_ICON = { woodcutting: 'steel_hatchet', mining: 'iron_pickaxe', fishing: 'fishing_rod', smithing: 'iron_bar', cooking: 'meat_pie', fletching: 'headless_arrow', crafting: 'wool_ball', melee: 'steel_sword', ranged: 'willow_bow', defence: 'iron_shield', magic: 'spark_glyph', vitality: 'cooked_beef' };

// ---------- tabs (five above the panel, five below)
const TABS = [['combat', 'Combat'], ['skills', 'Skills'], ['tasks', 'Tasks'], ['pack', 'Pack'], ['gear', 'Gear'], ['spells', 'Spells'], ['collect', 'Collection'], ['map', 'Map'], ['exchange', 'Exchange'], ['settings', 'Settings']];
const TAB_ICON = { combat: 'steel_sword', collect: 'lucky_coin' };
const PAINT = {
  gear: '<path d="M16 3.5 27 7v9c0 6.5-5 10.5-11 13C10 26.5 5 22.5 5 16V7z" fill="#c9d2dc" stroke="#2a2018" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 3.5V29C10 26.5 5 22.5 5 16V7z" fill="#eef3f7"/><path d="M16 6.8 24 9.4v6.6c0 4.6-3.6 7.6-8 9.7-4.400-2.100-8-5.100-8-9.700V9.400z" fill="none" stroke="#e2b04a" stroke-width="1.8"/><circle cx="16" cy="15.500" r="3.600" fill="#e8b84a" stroke="#4a3208" stroke-width="1.300"/>',
  spells: '<circle cx="16" cy="16" r="13.500" fill="#a98bff" opacity=".35"/><path d="M16 2.500 19.600 11.600 29 12.500l-7.200 6.200L24 28l-8-5.200L8 28l2.200-9.300L3 12.500l9.400-.9z" fill="#b79cff" stroke="#2c1a55" stroke-width="1.700" stroke-linejoin="round"/><path d="M16 7.500l2.100 5.800 6 .600-4.600 4 1.500 6L16 20.500l-5 3.400 1.500-6-4.600-4 6-.6z" fill="#f4edff"/>',
  map: '<path d="M3 8l8.500-3.500 9 3.500L29 4.500V24l-8.500 3.500-9-3.500L3 27.500z" fill="#8fd06a" stroke="#22301a" stroke-width="1.700" stroke-linejoin="round"/><path d="M11.500 4.500l9 3.500v19.500l-9-3.500z" fill="#6bb7e6"/><path d="M11.500 4.500V24M20.500 8v19.500" stroke="#22301a" stroke-width="1.200"/><path d="M6 21c3-5 6 1 9-4s3-4 6-3" fill="none" stroke="#fff6dc" stroke-width="1.800" stroke-dasharray="2.600 2"/><path d="M23.500 16c-3-3.800-3.300-4.800-3.300-6a3.300 3.300 0 0 1 6.600 0c0 1.200-.3 2.200-3.300 6z" fill="#e2402f" stroke="#4a0e08" stroke-width="1.200"/>',
  skills: '<rect x="5" y="17" width="5" height="10" fill="#d9493a"/><rect x="12" y="11" width="5" height="16" fill="#4caf50"/><rect x="19" y="6" width="5" height="21" fill="#3f7fd6"/><path d="M4 27.5h22" stroke="#1a120a" stroke-width="2"/><g fill="none" stroke="#1a120a" stroke-width="1.4"><rect x="5" y="17" width="5" height="10"/><rect x="12" y="11" width="5" height="16"/><rect x="19" y="6" width="5" height="21"/></g>',
  tasks: '<path d="M8 5h14a3 3 0 0 1 3 3v17a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V6z" fill="#efe0b8" stroke="#3a2610" stroke-width="1.6"/><path d="M11 11h10M11 15h10M11 19h6" stroke="#7a5a30" stroke-width="1.6"/><circle cx="22" cy="23" r="4" fill="#b8322a" stroke="#5a120c" stroke-width="1.2"/>',
  pack: '<path d="M7 12c0-3 3-5 9-5s9 2 9 5l1 13c0 2-2 3-4 3H10c-2 0-4-1-4-3z" fill="#8a5a2e" stroke="#2e1a08" stroke-width="1.6"/><path d="M12 7c0-3 8-3 8 0" fill="none" stroke="#2e1a08" stroke-width="2"/><path d="M7 14h18" stroke="#5e3a18" stroke-width="2"/><rect x="13" y="15" width="6" height="4" rx="1" fill="#e2b04a" stroke="#4a2e08" stroke-width="1"/>',
  exchange: '<path d="M16 5v20M7 10h18" stroke="#3a2a14" stroke-width="2"/><path d="M7 10l-3 7h6zM25 10l-3 7h6z" fill="#e8b84a" stroke="#4a3208" stroke-width="1.4"/><path d="M11 27h10" stroke="#3a2a14" stroke-width="3"/><circle cx="16" cy="5" r="2" fill="#e8b84a" stroke="#4a3208"/>',
  settings: '<path d="M21 4a6 6 0 0 0-6 8L5 22a2.5 2.5 0 0 0 4 4l10-10a6 6 0 0 0 8-6l-4 3-3-1-1-3z" fill="#b8bec6" stroke="#2a2d32" stroke-width="1.6" stroke-linejoin="round"/>',
};
const tabIcon = (k) => (TAB_ICON[k] ? ico(TAB_ICON[k], 'tabic') : '<svg viewBox="0 0 32 32" aria-hidden="true" class="gl paint">' + PAINT[k] + '</svg>');
const tabBtn = ([k, n]) => '<button role="tab" data-u-tab="' + k + '" aria-selected="false" title="' + n + '" aria-label="' + n + '">' + tabIcon(k) + '<span>' + n + '</span></button>';
function renderTabs() { $('tabs').innerHTML = TABS.slice(0, 5).map(tabBtn).join(''); $('tabs2').innerHTML = TABS.slice(5).map(tabBtn).join(''); syncTabs(); }
let tab = 'pack';
function setTab(k) { tab = k; $('panel').classList.remove('shut'); syncTabs(); renderPage(); }
function syncTabs() { for (const b of document.querySelectorAll('#tabs button, #tabs2 button')) b.setAttribute('aria-selected', String(b.dataset.uTab === tab)); }

// ---------- slots
const nm = (id) => (id.startsWith('slip:') ? 'Banker\'s slip: ' + I[id.slice(5)].n : id === 'coins' ? 'Coins' : I[id] ? I[id].n : id);
const fmt = (n) => (n >= 10000000 ? Math.floor(n / 1e6) + 'M' : n >= 100000 ? Math.floor(n / 1000) + 'K' : n.toLocaleString('en-US'));
function slot(it, attrs, opts = {}) {
  if (!it) return '<div class="slot empty"' + (opts.label ? ' data-label="' + (opts.ghost ? '' : opts.label) + '" title="' + opts.label + ': empty"' : '') + '>' + (opts.ghost ? '<span class="ghost">' + ico(opts.ghost) + '</span>' : '') + '</div>';
  const [id, n, wear] = it, slip = id.startsWith('slip:'), base = slip ? id.slice(5) : id;
  const stack = n !== 1 || (I[base] && I[base].st) || id === 'coins' || slip;
  const cnt = stack ? '<b class="' + (n >= 100000 ? 'big' : '') + '">' + fmt(n) + '</b>' : '';
  const w = wear !== undefined ? '<s class="wear" style="--w:' + wear + '"></s>' : '';
  return '<button class="slot' + (slip ? ' slip' : '') + (n === 0 ? ' held' : '') + '" ' + attrs + ' aria-label="' + esc(nm(id) + (n !== 1 ? ', ' + n : '')) + '">' + ico(base) + cnt + w + '</button>';
}

// ---------- pages
const PAGE = {};
PAGE.pack = () => {
  const used = S().inv.filter(Boolean).length;
  return { title: 'Pack <small>' + used + ' of 28</small>', html: '<div class="grid inv">' + S().inv.map((it, i) => slot(it, 'data-u-inv="' + i + '"')).join('') + '</div>' + (U.openWin === 'bank' ? '<p class="hint">Click an item to put it in the bank.</p>' : U.openWin === 'shop' ? '<p class="hint">' + (shopQty === 'Value' ? 'Click an item for its price.' : 'Click an item to sell it.') + '</p>' : U.openWin === 'exchange' ? '<p class="hint">Click an item to sell it on the Exchange.</p>' : '') };
};
const EQ_ORDER = [['', 'head', ''], ['cape', 'neck', 'ammo'], ['hand', 'body', 'shield'], ['', 'legs', ''], ['hands', 'feet', 'ring']];
const EQ_GHOST = { head: 'steel_helm', neck: 'gold_amulet', body: 'steel_chestplate', legs: 'steel_greaves', hands: 'steel_gauntlets', feet: 'steel_boots', ring: 'silver_ring', cape: 'linen_cloak', hand: 'steel_sword', shield: 'steel_shield', ammo: 'steel_arrow' }; // pale shapes in empty slots
const EQ_LABEL = { head: 'Head', neck: 'Neck', body: 'Body', legs: 'Legs', hands: 'Hands', feet: 'Feet', ring: 'Ring', cape: 'Cape', hand: 'Hand', shield: 'Shield', ammo: 'Ammo' };
const STAT_NAMES = [['aM', 'Melee acc.'], ['pM', 'Melee power'], ['aR', 'Ranged acc.'], ['pR', 'Ranged power'], ['aG', 'Magic acc.'], ['pG', 'Magic dmg %'], ['dM', 'Def. melee'], ['dR', 'Def. ranged'], ['dG', 'Def. magic']];
PAGE.gear = () => {
  const s = gearSum();
  const cells = EQ_ORDER.map((row) => row.map((k) => (k ? '<div class="eqcell">' + slot(S().eq[k], 'data-u-eq="' + k + '"', { ghost: EQ_GHOST[k], label: EQ_LABEL[k] }) + '<span>' + EQ_LABEL[k] + '</span></div>' : '<div></div>')).join('')).join('');
  return { title: 'Gear', html: '<div class="eqrow"><canvas id="figure" width="144" height="400" title="Drag to turn"></canvas><div class="eq">' + cells + '</div></div><div class="kv row stats9">' + STAT_NAMES.map(([k, n]) => '<div><span>' + n + '</span><b>' + (s[k] >= 0 ? '+' : '') + s[k] + '</b></div>').join('') + '</div><p class="hint">One hand slot: a weapon or a tool. Click an item here to take it off.</p>' };
};
function gearSum() { const s = {}; for (const [k] of STAT_NAMES) s[k] = 0; for (const k in S().eq) { const it = S().eq[k] && G.item[S().eq[k][0]]; const st = it && it.combat && it.combat.stats; if (st) for (const q in s) s[q] += st[q] || 0; } return s; }
PAGE.skills = () => {
  const rows = DATA.skills.map(([k, n]) => {
    const l = lv(k), lo = DATA.xp[l - 1], hi = DATA.xp[l] ?? lo, pct = hi > lo ? Math.round(((S().xp[k] - lo) / (hi - lo)) * 100) : 100;
    return '<button class="sk" data-u-skill="' + k + '">' + ico(SKILL_ICON[k]) + '<span class="n">' + n + '</span><b>' + l + '</b><span class="bar"><i style="width:' + pct + '%"></i></span></button>';
  }).join('');
  const total = DATA.skills.reduce((a, [k]) => a + lv(k), 0);
  return { title: 'Skills <small data-u-total>Total ' + total + '</small>', html: '<div class="skills">' + rows + '</div><p class="hint">Click a skill to see what every level unlocks.</p>' };
};
PAGE.combat = () => {
  const info = attackInfo(), w = S().eq.hand ? I[S().eq.hand[0]] : null, st = stances(info.mode);
  const modeName = { melee: 'Melee', ranged: 'Ranged', magic: 'Magic: ' + (S().spell || '') }[info.mode];
  return { title: 'Combat <small>Level ' + combatLevel(S()) + '</small>', html: '<div class="wield">' + (w ? ico(S().eq.hand[0]) : '') + '<div><b>' + esc(w ? w.n : 'Fists') + '</b><span>' + esc(modeName) + ' · max hit ' + info.max + ' · every ' + info.spd + ' s</span></div></div><div class="styles">' + st.map((s, i) => '<button data-u-style="' + i + '" aria-pressed="' + ((S().stance || 0) === i) + '"><b>' + esc(s.name) + '</b><span>' + esc(Object.keys(s.xp).map((k) => (s.xp[k] < 1 ? 'half ' : '') + k[0].toUpperCase() + k.slice(1)).join(', ')) + ' XP</span></button>').join('') + '</div><button class="toggle" data-u-retal aria-pressed="' + S().retaliate + '">Fight back when attacked</button>' + (S().spell ? '<button class="toggle" data-u-nospell>Stop casting ' + esc(S().spell) + '</button>' : '') };
};
PAGE.spells = () => {
  const m = lv('magic');
  return { title: 'Spells <small>Magic ' + m + '</small>', html: '<div class="spells">' + DATA.spells.map(([n, l, kind, cost]) => { const g = G.spell[n].icon || cost.split('x')[0]; return '<button class="sp' + (l > m ? ' locked' : '') + (S().spell === n ? ' on' : '') + '" data-u-spell="' + esc(n) + '" title="' + esc(n + ' (level ' + l + '), costs ' + H.ways.costText(G.spell[n]) + (G.spell[n].note ? '. ' + G.spell[n].note : '')) + '">' + ico(g) + '<span>' + esc(n.replace('Teleport: ', '')) + '</span><em>' + 'Lv ' + l + '</em></button>'; }).join('') + '</div><p class="hint">Click a combat spell to cast it when you attack, or a teleport to go there. Moving stops a teleport.</p>' };
};
// starter tasks, checked from what you've done; once done they stay done, whatever you spend later
const allCoins = () => coinsOf(S()) + S().bank.reduce((a, x) => a + (x && x[0] === 'coins' ? x[1] : 0), 0);
const taskDone = (t) => !!(S().tasks && S().tasks[t[0]]) || t[2]();
const TASKS = [
  ['First logs', 'Chop 5 logs', () => S().stats.logs >= 5, () => Math.min(5, S().stats.logs) + '/5'],
  ['Into the rock', 'Mine 5 ores', () => S().stats.ores >= 5, () => Math.min(5, S().stats.ores) + '/5'],
  ['Supper', 'Catch 5 fish', () => S().stats.fish >= 5, () => Math.min(5, S().stats.fish) + '/5'],
  ['From rock to bar', 'Smelt 5 bars at the furnace', () => S().stats.bars >= 5, () => Math.min(5, S().stats.bars) + '/5'],
  ['Hammer and anvil', 'Smith something at the anvil', () => S().stats.smithed >= 1, () => ''],
  ['Home cooking', 'Cook 5 meals on the range', () => S().stats.cooked >= 5, () => Math.min(5, S().stats.cooked) + '/5'],
  ['Pest control', 'Defeat 3 monsters', () => S().stats.kills >= 3, () => Math.min(3, S().stats.kills) + '/3'],
  ['Open for business', 'Place an offer on the Exchange', () => (S().stats.sold || 0) + (S().offers || []).length > 0, () => ''],
  ['Saving up', 'Have 5,000 coins, bank included', () => allCoins() >= 5000, () => Math.min(5000, allCoins()).toLocaleString() + '/5,000'],
];
PAGE.tasks = () => { const done = TASKS.filter(taskDone).length; return { title: 'Tasks <small>' + done + ' of ' + TASKS.length + ' done</small>', html: '<ul class="tasks">' + TASKS.map((t) => [taskDone(t), ...t]).map(([ok, n, w, , p]) => '<li class="' + (ok ? 'done' : '') + '"><b>' + esc(n) + '</b><span>' + esc(w) + (p() && !ok ? ' · ' + p() : '') + '</span></li>').join('') + '</ul>' }; };
export function taskCheck() { const was = S().tasks = S().tasks || {}; let news = false; for (const [n, , d] of TASKS) if (!was[n] && d()) { was[n] = news = true; say('Task complete: ' + n + '!', 'skill', 'lv'); } if (tab === 'tasks') renderPage(); return news; }
// coins and offers come from many places (shops, the Exchange, loot, the bank), so the open tasks are also looked at every couple of seconds
export function taskWatch() { const was = S().tasks || {}; if (TASKS.some((t) => !was[t[0]] && t[2]())) taskCheck(); }
const UNIQUES = () => G.raw.monsters.flatMap((m) => ((m.drops && m.drops.uniques) || []).map((u) => u.item)).filter((v, i, a) => a.indexOf(v) === i && I[v]);
PAGE.collect = () => { const all = UNIQUES(), f = new Set(S().found); return { title: 'Collection <small>' + all.filter((x) => f.has(x)).length + ' of ' + all.length + '</small>', html: '<button class="btn bosslogb" data-u-bosslog="">Boss log</button><div class="colls">' + all.map((id) => '<div class="coll' + (f.has(id) ? '' : ' no') + '" title="' + esc(f.has(id) ? I[id].n : 'Not found yet') + '">' + ico(id) + '<span>' + esc(f.has(id) ? I[id].n : '???') + '</span></div>').join('') + '</div><p class="hint">Rare drops from monsters. Found ones stay here even after you sell them.</p>' }; };
// ---------- the boss log: every monster marked boss in items.json, lowest level first. Dungeon bosses are open when their dungeon is (dungeons.js).
const upper = (s) => s[0].toUpperCase() + s.slice(1);
function bosses() {
  const ix = H.map.index;
  return G.raw.monsters.filter((m) => m.boss).sort((a, b) => a.level - b.level).map((m) => {
    const [who, place] = m.where.split(', in '), d = place && (ix.dungeons || []).find((x) => x.name === place), f = !place && /Field boss of (?:the )?(.+?)\.$/.exec(m.where), r = (S().bosses || {})[m.id] || [0, 0];
    return { id: m.id, name: place ? upper(who) : m.name, place: place || (f ? ((ix.regions || []).find((q) => q.name.toLowerCase().endsWith(f[1].toLowerCase())) || { name: upper(f[1]) }).name : ''), level: m.level, open: !place || !!(d && d.open), kills: r[0], best: r[1], drops: ((m.drops && m.drops.uniques) || []).filter((u) => I[u.item]) };
  });
}
function bossLogHTML() {
  const all = bosses(), b = all.find((x) => x.id === U.bossSel) || all.find((x) => x.kills) || all[0], f = new Set(S().found); U.bossSel = b.id;
  return '<div class="blog"><div class="blist">' + all.map((x) => '<button data-u-bosslog="' + x.id + '" aria-pressed="' + (x === b) + '"><b>' + esc(x.name) + '</b><span>' + (x.open ? x.kills.toLocaleString() : 'Closed') + '</span></button>').join('') + '</div><div class="bshow">'
    + '<div class="bhead">' + face('monsters:' + b.id) + '<div><b>' + esc(b.name) + '</b><span>' + esc(b.place) + ', level ' + b.level + '</span></div></div>'
    + (b.open ? '<div class="kv row bnums"><div><span>Kills</span><b>' + b.kills.toLocaleString() + '</b></div><div><span>Fastest kill</span><b>' + (b.best ? H.game.fightTime(b.best) : 'None yet') + '</b></div><div><span>Rare drops</span><b>' + b.drops.filter((u) => f.has(u.item)).length + ' of ' + b.drops.length + '</b></div></div>' : '<p class="bclosed">' + esc(b.place) + ' isn\'t open yet.</p>')
    + '<ul class="bdrops">' + b.drops.map((u) => '<li class="' + (f.has(u.item) ? '' : 'no') + '">' + ico(u.item) + '<b>' + esc(I[u.item].n) + '</b><span>' + (f.has(u.item) ? '✓ Found' : 'Missing, 1 in ' + Math.round(1 / u.chance).toLocaleString()) + '</span></li>').join('') + '</ul></div></div>'
    + '<p class="hint">' + (S().bossLate ? 'Kills and times count from December 27. Rare drops you found earlier are here too.' : 'The clock runs from the first blow until the boss falls.') + '</p>';
}
export function refreshBossLog() { if (U.openWin === 'bosslog') $('windows').querySelector('.wbody').innerHTML = bossLogHTML(); }
PAGE.exchange = () => {
  const offers = (H.eco && H.eco.ready) ? H.eco.sim.state().player.offers : [];
  // one line for each offer, the same height whether it is empty, busy or done, so long names and big amounts never spill over
  const row = (o) => {
    if (!o) return '<div class="off"><span>Empty offer</span></div>';
    const it = H.eco.sim.IT[o.item], name = it.n, n = (v) => v.toLocaleString('en-US'), text = o.state === 'aborted' ? 'Cancelled' : (o.side === 'buy' ? 'Bought ' : 'Sold ') + n(o.done) + ' of ' + n(o.qty);
    return '<div class="off on' + (o.state !== 'active' ? ' done' : '') + '" title="' + esc(name + ': ' + text + ' at ' + n(o.price) + ' each' + (o.state !== 'active' ? '. Collect at any bank' : '')) + '">' + ico(it.id) + '<span><b>' + esc(name) + '</b><em>' + text + '</em></span><i class="obar" style="--p:' + (100 * o.done / o.qty).toFixed(1) + '%"></i></div>';
  };
  const ready = offers.filter((o) => o && o.state !== 'active').length;
  return { title: 'Exchange', html: '<div class="offers">' + [0, 1, 2, 3, 4, 5].map((i) => row(offers[i])).join('') + '</div><button class="btn ecv-openbtn" data-ecv-open>See the server economy</button><p class="hint">' + (ready ? (ready === 1 ? '1 offer is' : ready + ' offers are') + ' ready to collect at any bank.' : 'Make and collect offers at any bank or the Trading Post.') + '</p>' };
};
PAGE.map = () => ({ title: 'Map', html: '<p class="cool">You are in <b>' + esc(H.game.describeArea() || H.map.name) + '</b>.</p><button class="btn" data-u-worldmap>Open the world map</button><p class="hint">Or press M, or the map button by the minimap. Scroll on the minimap to zoom it.</p>' });
const Q_NAMES = { auto: 'Auto', high: 'High', medium: 'Medium', low: 'Low', lowest: 'Lowest' };
// Fullscreen, from the click. Where the browser allows it, Esc keeps closing windows in the game and holding Esc leaves fullscreen;
// elsewhere Esc leaves fullscreen first and an open window stays open.
async function fullscreen() {
  if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch (e) { /* already out */ } return; }
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { console.warn('fullscreen', e); return say('This page isn\'t allowed to go fullscreen. F11 makes the whole browser window fullscreen instead.', 'game', 'bad'); }
  let held = false; try { await navigator.keyboard.lock(['Escape']); held = true; } catch (e) { /* not offered here */ }
  say(held ? 'Fullscreen is on. Hold Esc to leave.' : 'Fullscreen is on. Press Esc to leave.', 'game', 'sys');
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); if (tab === 'settings') renderPage(); });
export function showFps() { // beside the status box; also keeps the line in Settings fresh
  const t = V.V.fps + ' FPS (' + Q_NAMES[V.V.quality] + ')', b = $('fpsbox'), r = $('fpsread'); b.hidden = !S().fpsOn; if (S().fpsOn) b.textContent = t; if (r) r.textContent = t;
}
const BEAMS = [[1000, '1K+'], [10000, '10K+'], [50000, '50K+'], [250000, '250K+'], [1e6, '1M+'], [0, 'Off']]; // the lowest value that gets a beam (beams.js)
PAGE.settings = () => ({ title: 'Settings', html: '<div class="set"><span>Screen</span><button class="toggle" data-u-full aria-pressed="' + !!document.fullscreenElement + '">' + (document.fullscreenElement ? 'Leave fullscreen' : 'Fullscreen') + '</button><span>Graphics</span><div class="seg">' + ['auto', 'high', 'medium', 'low', 'lowest'].map((q) => '<button data-u-quality="' + q + '" aria-pressed="' + ((S().quality || 'auto') === q) + '">' + Q_NAMES[q] + '</button>').join('') + '</div><span>Show frame rate</span><button class="toggle" data-u-fps aria-pressed="' + !!S().fpsOn + '">' + (S().fpsOn ? 'On' : 'Off') + '</button><span>Roofs</span><button class="toggle" data-u-roofs aria-pressed="' + !S().roofsOff + '">' + (S().roofsOff ? 'Hidden' : 'Shown') + '</button><span>Outline on hover</span><button class="toggle" data-u-outline aria-pressed="' + !S().outlineOff + '">' + (S().outlineOff ? 'Off' : 'On') + '</button><span>Light on drops</span><div class="seg three">' + BEAMS.map(([v, n]) => '<button data-u-beam="' + v + '" aria-pressed="' + ((S().beamMin ?? 10000) === v) + '">' + n + '</button>').join('') + '</div><span>Panel size</span><div class="seg">' + ['s', 'm', 'l'].map((s) => '<button data-u-scale="' + s + '" aria-pressed="' + (S().scale === s) + '">' + s.toUpperCase() + '</button>').join('') + '</div><span>XP orb</span><button class="toggle" data-u-xpdrops aria-pressed="' + S().xpOn + '">' + (S().xpOn ? 'On' : 'Off') + '</button><span>Frame rate</span><b id="fpsread" title="' + esc(V.V.gpu || '') + '">' + V.V.fps + ' FPS (' + Q_NAMES[V.V.quality] + ')</b><span>Progress</span><button class="toggle" data-u-save>Save now</button></div><p class="hint">Progress saves in this browser every few seconds, and when you close the game.</p><h4 class="seth">Your save as a file</h4><div class="setb"><button class="btn small" data-u-saveout>Save to a file</button><button class="btn small" data-u-savein>Load a save file</button>' + (copyOf('-before-load') ? '<button class="btn small" data-u-loadundo>Undo loading</button>' : '') + '</div><h4 class="seth">Start over</h4><div class="setb"><button class="btn small" data-u-ecoreset>Reset the economy</button>' + (copyOf('-before-reset') ? '<button class="btn small" data-u-resetundo>Undo economy reset</button>' : '') + '<button class="btn small danger" data-u-wipe>Start a new character</button></div>' });

export function renderPage() {
  if (!H.S) return; const p = PAGE[tab]();
  if (U.openWin === 'make') H.craft.refresh();
  if (skillTip && tab !== 'skills') hideTip(); $('pagetitle').innerHTML = p.title; $('page').innerHTML = p.html; $('page').dataset.tab = tab; if (tab === 'gear') figure();
}
function figure() {
  const c = $('figure'); if (!c) return; drawFigure(c, S().eq);
  c.onpointerdown = (e) => { let x = e.clientX, due = false; c.setPointerCapture(e.pointerId); c.onpointermove = (q) => { pose.turn += (q.clientX - x) * 0.02; x = q.clientX; if (!due) { due = true; requestAnimationFrame(() => { due = false; if (c.isConnected) drawFigure(c, S().eq); }); } }; c.onpointerup = c.onpointercancel = () => { c.onpointermove = null; }; };
}
const ZOOM = { s: 0.88, m: 1, l: 1.12 };
function fit() {
  const st = ui.style; st.setProperty('--z', 1);
  const p = $('panel').getBoundingClientRect(), m = $('mapbox').getBoundingClientRect();
  const needH = (m.bottom - m.top) + (p.bottom - p.top) + 28;
  const z = Math.max(0.6, Math.min(ZOOM[S().scale] || 1, innerHeight / needH, (innerWidth - 20) / (p.right - p.left + 10)));
  st.setProperty('--z', z.toFixed(3));
  const free = innerWidth - (p.right - p.left) * z - 40;
  st.setProperty('--chatw', Math.max(220, Math.min(460, free / z)) + 'px');
}
addEventListener('resize', () => H.S && fit());

// ---------- status orbs
export function renderStatus() {
  const set = (cls, val, pct) => { const b = ui.querySelector('.stat.' + cls); b.querySelector('b').textContent = val; b.style.setProperty('--p', pct); b.querySelector('.fill i').style.width = pct * 100 + '%'; };
  const hm = hpMax(S()); P.hpMax = hm;
  set('hp', Math.max(0, P.hp), Math.max(0, P.hp) / hm); set('run', Math.floor(S().run), S().run / 100);
  const t = Object.values(S().xp).reduce((a, b) => a + b, 0); set('xp', t >= 100000 ? Math.floor(t / 1000) + 'K' : Math.floor(t).toLocaleString(), 1);
  ui.querySelector('.stat.run').setAttribute('aria-pressed', String(S().running));
  ui.querySelector('.stat.xp').setAttribute('aria-pressed', String(S().xpOn));
}

// ---------- chat
const log = []; let chat = 'all';
export function say(text, kind = 'game', cls = '') { log.push({ text, kind, cls }); if (log.length > 80) log.shift(); renderLog(); }
function renderLog() { const lines = log.filter((l) => chat === 'all' || l.kind === chat).slice(-7); $('log').innerHTML = lines.map((l) => '<p class="' + l.cls + '">' + esc(l.text) + '</p>').join(''); }

// ---------- XP drops and level ups
// an orb per skill at the top middle: icon, a ring for the way to the next level, and "+XP" rising under it. It stays while
// the skill keeps earning and fades a few seconds after. Gains in the same moment count as one; none pile up in a hidden tab.
const RING = 2 * Math.PI * 29, ORB_STAY = 5000, orbs = new Map(); let gains = new Map(), gainTimer = 0;
export function xpDrop(skill, amount) {
  renderStatus(); if (tab === 'skills') renderPage(); if (skillTip) $('tip').innerHTML = skillInfo(skillTip);
  if (!S().xpOn || document.hidden) return;
  gains.set(skill, (gains.get(skill) || 0) + amount);
  if (!gainTimer) gainTimer = setTimeout(() => { gainTimer = 0; const g = gains; gains = new Map(); if (S().xpOn && !document.hidden) for (const [k, n] of g) showOrb(k, n); }, 40);
}
function levelPart(k) { const l = lv(k), lo = DATA.xp[l - 1], hi = DATA.xp[l]; return [l, hi > lo ? Math.max(0, Math.min(1, (S().xp[k] - lo) / (hi - lo))) : 1]; }
function showOrb(k, n) {
  const [l, part] = levelPart(k); let o = orbs.get(k);
  if (!o) {
    const el = document.createElement('div'); el.className = 'orb'; el.innerHTML = '<svg viewBox="0 0 68 68"><circle cx="34" cy="34" r="32.5" class="rim"/><circle cx="34" cy="34" r="29" class="track"/><circle cx="34" cy="34" r="29" class="fill" transform="rotate(-90 34 34)" stroke-dasharray="' + RING + '"/></svg>' + ico(SKILL_ICON[k]);
    $('orbs').appendChild(el); o = { el, ring: el.querySelector('.fill'), l }; orbs.set(k, o);
    const xp = S().xp[k], lo = DATA.xp[l - 1], hi = DATA.xp[l]; o.ring.style.strokeDashoffset = RING * (1 - (hi > lo ? Math.max(0, (xp - n - lo) / (hi - lo)) : 1)); o.ring.getBoundingClientRect(); // starts from before this gain
  }
  clearTimeout(o.gone); clearTimeout(o.off); clearTimeout(o.turn); o.el.classList.remove('out');
  const set = (p) => { o.ring.style.strokeDashoffset = RING * (1 - p); };
  if (l > o.l) { set(1); o.turn = setTimeout(() => { o.ring.style.transition = 'none'; set(0); o.ring.getBoundingClientRect(); o.ring.style.transition = ''; set(part); }, 420); } else set(part); // a new level: fill up, then start over
  o.l = l;
  const d = document.createElement('span'); d.className = 'gain'; d.textContent = '+' + (Math.round(n * 10) / 10).toLocaleString() + ' XP'; o.el.appendChild(d); setTimeout(() => d.remove(), 1700);
  const old = o.el.querySelectorAll('.gain'); if (old.length > 3) old[0].remove();
  o.gone = setTimeout(() => { o.el.classList.add('out'); o.off = setTimeout(() => { o.el.remove(); orbs.delete(k); }, 500); }, ORB_STAY);
}
export function levelUp(skill, l) {
  const name = DATA.skills.find((s) => s[0] === skill)[1];
  say('Level up! Your ' + name + ' is now level ' + l + '.', 'skill', 'lv');
  const b = document.createElement('div'); b.className = 'lvbanner'; b.innerHTML = ico(SKILL_ICON[skill]) + '<span>' + name + ' level <b>' + l + '</b></span>';
  document.body.appendChild(b); setTimeout(() => b.remove(), 3200);
  if (skill === 'vitality') { P.hpMax = hpMax(S()); P.hp = Math.min(P.hpMax, P.hp + 1); }
  renderPage();
}

// ---------- windows
export const U = { openWin: null, winNpc: null };
export function win(name, title, body, opts = {}) {
  closeWin(true);
  U.openWin = name; U.winNpc = opts.npc || null;
  const w = $('windows');
  w.innerHTML = '<section class="win frame ' + name + (opts.cls ? ' ' + opts.cls : '') + '" role="dialog" aria-label="' + esc(opts.label || title.replace(/<[^>]+>/g, '')) + '"><header><h3>' + title + '</h3><button class="close" data-u-close aria-label="Close">✕</button></header><div class="wbody">' + body + '</div></section>';
  w.classList.add('open'); fitWin();
  if (['bank', 'shop', 'exchange', 'excollect'].includes(name)) { tab = 'pack'; $('panel').classList.remove('shut'); }
  syncTabs(); renderPage();
}
function fitWin() {
  const el = $('windows').querySelector('.win'); if (!el) return;
  el.style.zoom = 1; const r = el.getBoundingClientRect();
  const big = /\b(bank|shop|exchange|excollect|make)\b/.test(el.className) ? 1.3 : 1.12;
  el.style.zoom = Math.max(0.6, Math.min(big, (innerHeight - (/\bexchange\b/.test(el.className) ? 24 : 120)) / r.height, (innerWidth - 24) / r.width)).toFixed(3);
}
addEventListener('resize', () => fitWin());
let guide = null;
export function closeWin(quiet) {
  if (!U.openWin) return;
  if (guide) { guide.destroy(); guide = null; }
  U.openWin = null; U.winNpc = null; $('windows').innerHTML = ''; $('windows').classList.remove('open');
  if (!quiet) renderPage();
}

// ---------- starting things over (confirm windows inside the game: the browser's own pop-ups don't work on every page)
const choice = (attr, title, lines, cls = '') => '<button class="choice ' + cls + '" ' + attr + '><b>' + title + '</b>' + lines.map((l) => '<span>' + l + '</span>').join('') + '</button>';
function askNewCharacter() {
  win('confirm', 'Start a new character', '<p>You start again at level 1 with the starter kit, in Hollowmere. This character\'s skills, items and offers are cleared.</p><div class="choices">' + choice('data-u-wipeyes', 'Start a new character', ['Clears everything in this browser\'s save.'], 'danger') + choice('data-u-close', 'Keep playing', ['Nothing changes.']) + '</div>');
}
function askReset() {
  const offers = (S().offers || []).length;
  win('confirm', 'Reset the economy', '<p>This opens a new server: new NPC players who are just starting out, new prices, and no trade history. <b>Your skills, stats and settings stay either way.</b> What about your coins and items?</p><div class="choices">'
    + choice('data-u-resetgo="keep"', 'Keep my coins and items', ['Pack, bank and worn gear stay.', offers ? 'Your ' + offers + ' open offer' + (offers > 1 ? 's come' : ' comes') + ' back to you first.' : 'You have no open offers.'])
    + choice('data-u-resetgo="over"', 'Start those over too', ['Clears your pack, bank, worn gear, coins and offers.', 'You get the starter kit: tools, bread, a bronze sword and 500 coins.'], 'danger')
    + '</div><div class="bbar"><span class="grow"></span><button class="btn small" data-u-close>Cancel</button></div><p class="hint">A copy of your save is kept, so you can undo this in Settings.</p>');
}
async function resetEconomy(over) {
  const s = S(); if (!H.eco.ready || resetting) return; resetting = true; closeWin(true);
  s.hp = H.game.P.hp; const kept = keepCopy('-before-reset', s);
  win('confirm', 'Opening a new server…', '<p>New players are arriving.</p>');
  try {
    H.npcs.clearPlayers(); const back = await H.eco.reset();
    if (over) { Object.assign(s, starterKit()); refreshHeld(); }
    H.game.W.stock = {}; save(s); closeWin(true); renderPage(); renderStatus();
    say('A new server has opened. ' + (over ? 'You start with the starter kit, and your skills are as they were.' : 'Your skills, coins and items are as they were.' + (back ? ' Your open offers came back to you.' : '')) + (kept ? '' : ' (There was no room to keep a copy, so this can\'t be undone.)'), 'game', 'sys');
  } finally { resetting = false; }
}
let resetting = false;
function askUndo() {
  const c = copyOf('-before-reset'); if (!c) return;
  win('confirm', 'Undo the economy reset', '<p>This puts your whole save back to how it was on ' + new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + ', just before the reset. Anything since then is lost, skills included.</p><div class="choices">' + choice('data-u-undoyes', 'Go back to the old server', ['Skills, items, coins and offers from before the reset.'], 'danger') + choice('data-u-close', 'Stay on this one', ['Nothing changes.']) + '</div>');
}

// ---------- the save as a file
let loading = null; // a checked save, waiting for the player's yes
const note = (t, bad) => { const e = $('sfnote'); if (e) { e.textContent = t; e.className = bad ? 'sfnote bad' : 'sfnote'; } };
function askSaveOut() {
  win('confirm', 'Save to a file', '<p>The file holds everything: skills, items, bank, offers and your server. Load it on another computer, or keep it as a backup.</p><div class="choices">' + choice('data-u-outfile', 'Save the file', SF.summary(S())) + choice('data-u-outcopy', 'Copy it as text', ['Paste it somewhere safe, like a note or an email to yourself.', 'Works even where files are blocked.']) + '</div><p id="sfnote" class="sfnote" role="status"></p>');
}
async function saveOut(copy) {
  const s = S(); s.hp = H.game.P.hp; save(s); const text = SF.toText(s);
  if (!copy) { note('Making the file…'); const name = SF.fileName(), r = await SF.download(name, text); if (r === 'saved') return note('Saved as ' + name + '.'); if (r === 'no') return note('The file wasn\'t saved.', true); note('This page can\'t save files right now. Use "Copy it as text" instead.', true); return; }
  try { await navigator.clipboard.writeText(text); note('Copied. Paste it somewhere safe.'); } catch (e) { const box = document.createElement('textarea'); box.className = 'sftext'; box.readOnly = true; box.value = text; const old = document.querySelector('.win.confirm .sftext'); if (old) old.remove(); $('sfnote').before(box); box.focus(); box.select(); note('Press Ctrl+C to copy all of this.'); }
}
function askSaveIn(error) {
  win('confirm', 'Load a save file', '<p>Pick a file you saved from Hollowmere, or paste the text you copied. You\'ll see what\'s in it before anything changes.</p><div class="setb"><label class="btn small sfpick">Choose a file<input type="file" id="sffile" accept=".json,application/json,text/plain"></label></div><textarea class="sftext" id="sfpaste" placeholder="Or paste the text here" aria-label="Paste the text of a save" spellcheck="false"></textarea><div class="bbar"><button class="btn small" data-u-inpaste>Check the pasted text</button><span class="grow"></span><button class="btn small" data-u-close>Cancel</button></div><p id="sfnote" class="sfnote" role="status"></p>');
  if (error) note(error, true);
}
function checkIn(text) {
  const r = SF.fromText(text, [V.V.world.W, V.V.world.D]); if (r.error) return note(r.error, true); loading = r.save;
  const when = new Date(r.made).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  win('confirm', 'Load this save?', '<p>Your game now is swapped for the one in the file. A copy of it is kept, so you can undo this in Settings.</p><div class="choices">' + choice('data-u-inyes', 'Load the save from ' + esc(when), SF.summary(r.save), 'danger') + choice('data-u-close', 'Keep what I have now', SF.summary(S())) + '</div><p id="sfnote" class="sfnote" role="status"></p>');
}
function loadIn() {
  if (!loading) return; const s = S(); s.hp = H.game.P.hp; save(s);
  if (!keepCopy('-before-load', s)) { dropCopy('-old-character'); if (!keepCopy('-before-load', s)) return note('There\'s no room to keep a copy of your game now, so nothing was changed. Save it to a file first.', true); }
  if (!putSave(loading)) return note('The browser wouldn\'t store it, so nothing was changed.', true); H.noSave = true; location.reload();
}
function askLoadUndo() {
  const c = copyOf('-before-load'); if (!c) return;
  win('confirm', 'Undo loading', '<p>This brings back the game you had on ' + esc(new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) + ', just before you loaded a file. Anything since then is lost.</p><div class="choices">' + choice('data-u-loadundoyes', 'Bring that game back', SF.summary(c.save), 'danger') + choice('data-u-close', 'Keep what I have now', SF.summary(S())) + '</div>');
}
document.addEventListener('change', (e) => { if (e.target.id !== 'sffile' || !e.target.files[0]) return; const f = e.target.files[0]; e.target.value = ''; f.text().then(checkIn, () => note('That file couldn\'t be read.', true)); });

// ---------- bank
const BANK_TABS = [['all', 'All'], ['tools', 'Tools'], ['res', 'Resources'], ['food', 'Food'], ['gear', 'Gear'], ['misc', 'Other']];
const bankKind = (id) => { if (id === 'coins') return 'misc'; const t = I[id] ? I[id].t : ''; return t === 'tool' ? 'tools' : ['resource', 'bar', 'part', 'gem', 'supply'].includes(t) ? 'res' : t === 'food' ? 'food' : ['weapon', 'armour', 'jewellery', 'ammo'].includes(t) ? 'gear' : 'misc'; };
const BANK_TAB_ICON = { tools: 'hammer', res: 'oak_logs', food: 'trout', gear: 'iron_helm', misc: 'lucky_coin' };
function bankHTML() {
  const s = S();
  if (U.deposit) {
    const custom = typeof s.qty === 'number' && ![1, 5, 10].includes(s.qty);
    return '<p class="hint big">Click things in your pack to send them to your bank. To take things out, visit a bank or a bank chest.</p><div class="bbar"><span class="lbl">Quantity</span><div class="seg">' + [1, 5, 10].map((q) => '<button data-u-qty="' + q + '" aria-pressed="' + (s.qty === q) + '">' + q + '</button>').join('') + '<button data-u-qty="X" aria-pressed="' + custom + '">' + (custom ? s.qty : 'X') + '</button><button data-u-qty="All" aria-pressed="' + (s.qty === 'All') + '">All</button></div><span class="grow"></span><button class="btn small" data-u-depall title="Put your whole pack in the bank">Pack</button><button class="btn small" data-u-depgear title="Put your worn gear in the bank">Gear</button></div>';
  }
  const list = s.bank.map((it, i) => [it, i]).filter(([it]) => (s.bankTab === 'all' || bankKind(it[0]) === s.bankTab) && (!s.bankFind || nm(it[0]).toLowerCase().includes(s.bankFind)));
  const custom = typeof s.qty === 'number' && ![1, 5, 10].includes(s.qty);
  return '<div class="btop"><div class="btabs">' + BANK_TABS.map(([k, n]) => '<button data-u-btab="' + k + '" aria-pressed="' + (s.bankTab === k) + '" title="' + n + '" aria-label="' + n + '">' + (k === 'all' ? '<b class="allt">All</b>' : ico(BANK_TAB_ICON[k])) + '</button>').join('') + '</div><button class="toggle bkeep" data-u-bkeep aria-pressed="' + keeps() + '" title="' + (keeps() ? 'On: taking the last of an item leaves its spot, with a 0' : 'Off: taking the last of an item closes the gap') + '. Right-click to clear them.">Placeholders</button><input id="bfind" type="search" placeholder="Search" value="' + esc(s.bankFind) + '" aria-label="Search the bank"></div>'
    + '<div class="grid bankgrid">' + list.map(([it, i]) => slot(it, 'draggable="true" data-u-bank="' + i + '"')).join('') + '</div>'
    + '<div class="bbar"><span class="lbl">Take as</span><div class="seg"><button data-u-slipset="0" aria-pressed="' + !s.slipMode + '">Item</button><button data-u-slipset="1" aria-pressed="' + s.slipMode + '" title="One banker\'s slip that fills one slot">Slip</button></div>'
    + '<span class="lbl">Quantity</span><div class="seg">' + [1, 5, 10].map((q) => '<button data-u-qty="' + q + '" aria-pressed="' + (s.qty === q) + '">' + q + '</button>').join('') + '<button data-u-qty="X" aria-pressed="' + custom + '">' + (custom ? s.qty : 'X') + '</button><button data-u-qty="All" aria-pressed="' + (s.qty === 'All') + '">All</button></div>'
    + '<span class="grow"></span><button class="btn small" data-u-depall title="Put your whole pack in the bank">Pack</button><button class="btn small" data-u-depgear title="Put your worn gear in the bank">Gear</button></div>'
    + '<p class="hint">' + s.bank.length + ' of 400 spaces. <span>Drag to <button class="exclink" data-u-bmove title="' + (s.bankInsert ? 'Insert: the item goes in between, and the others move over' : 'Swap: the two items trade places') + '. Click to change.">' + (s.bankInsert ? 'insert' : 'swap') + '</button></span>' + (H.eco && H.eco.ready ? '<span class="exlinks"><button class="exclink" data-u-exopen title="Buy and sell on the Exchange">Exchange offers</button><button class="exclink" data-u-excollect title="Collect what your Exchange offers have for you">' + H.eco.collectLabel() + '</button></span>' : '') + '</p>';
}
export function openBank(npc) { const s = S(); if (s.qty !== 'All' && typeof s.qty !== 'number') s.qty = 1; U.deposit = false; win('bank', esc(npc && (npc.place || (npc.role === 'bank' && !npc.s && npc.name)) || 'Bank'), bankHTML(), { cls: 'big', npc }); }
// a deposit box out in the wild: things go in, nothing comes out
export function openDeposit(npc) { const s = S(); if (s.qty !== 'All' && typeof s.qty !== 'number') s.qty = 1; U.deposit = true; win('bank', 'Deposit box', bankHTML(), { npc }); }
function refreshBank(top) { if (U.openWin !== 'bank') return; const g = $('windows').querySelector('.bankgrid'), y = g && !top ? g.scrollTop : 0, f = document.activeElement && document.activeElement.id === 'bfind'; $('windows').querySelector('.wbody').innerHTML = bankHTML(); if (y) $('windows').querySelector('.bankgrid').scrollTop = y; if (f) { const i = $('bfind'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
export function bankAdd(id, n, wear) { if (id.startsWith('slip:')) id = id.slice(5); const b = S().bank.find((x) => x[0] === id); if (b) { if (!b[1] && wear !== undefined) b[2] = wear; b[1] += n; } else S().bank.push(wear !== undefined ? [id, n, wear] : [id, n]); }
// placeholders: the last of an item leaves its spot behind, with a 0, until you put some back or clear it
const keeps = () => S().bankKeep !== false;
function emptied(bi, keep = keeps()) { const b = S().bank; if (keep) b[bi] = [b[bi][0], 0]; else b.splice(bi, 1); }
function clearHeld(bi) { const s = S(); if (bi === undefined) s.bank = s.bank.filter((x) => x[1] > 0); else if (s.bank[bi] && !s.bank[bi][1]) s.bank.splice(bi, 1); refreshBank(); }
function moveBank(from, to, insert) { const b = S().bank; if (from === to || !b[from] || to < 0) return; if (insert) b.splice(Math.min(to, b.length), 0, b.splice(from, 1)[0]); else [b[from], b[to]] = [b[to], b[from]]; refreshBank(); }
function depositSlot(i, q) {
  const s = S(), it = s.inv[i]; if (!it) return; const [id] = it; q = q ?? s.qty;
  if (isStack(id)) { const n = q === 'All' ? it[1] : Math.min(it[1], q); it[1] -= n; if (it[1] <= 0) s.inv[i] = null; bankAdd(id, n); }
  else { const all = s.inv.map((x, j) => (x && x[0] === id ? j : -1)).filter((j) => j >= 0); const take = q === 'All' ? all : [i, ...all.filter((j) => j !== i)].slice(0, q); for (const j of take) { bankAdd(id, 1); s.inv[j] = null; } }
  refreshBank(); renderPage();
}
function withdraw(bi, q, keep) {
  const s = S(), it = s.bank[bi]; if (!it) return; const [id, have] = it; if (!have) { say('You have no ' + nm(id).toLowerCase() + ' left. Right-click to clear its spot.', 'game'); return; } q = q ?? s.qty;
  const want = q === 'All' ? have : Math.min(have, q); let got;
  if (s.slipMode && !isStack(id) && want > 1) { got = addItem('slip:' + id, want) ? want : 0; if (got) say('You take ' + want + ' ' + I[id].n.toLowerCase() + ' out as one banker\'s slip.', 'game'); }
  else got = addItem(id, want);
  if (!got) { say('Your pack is full.', 'game', 'bad'); return; }
  it[1] -= got; if (it[1] <= 0) emptied(bi, keep);
  refreshBank(); renderPage(); taskCheck();
}
// death chest at the banker
export function openChest(npc) {
  const s = S(), fee = chestFee();
  if (!s.chest || !s.chest.length) { say('Your death chest is empty.', 'game'); return; }
  win('chest', 'Death chest', '<div class="grid bankgrid">' + s.chest.map((it) => slot(it, '')).join('') + '</div><p class="hint">Your gear from when you died. Opening the chest costs ' + fee.toLocaleString() + ' coins (5% of its value, at most 1,000,000). Everything goes to your bank.</p><div class="bbar"><span class="grow"></span><button class="btn" data-u-chestpay>Pay ' + fee.toLocaleString() + ' coins</button></div>', { npc });
}
// shops
let shopId = 'mira', shopQty = 'Value'; // what a left click does: 'Value' says the price; 1, 5, 10, X or 'All' (as many as fit) buys or sells that many
function shop() { return DATA.shops.find((s) => s.id === shopId) || DATA.shops[0]; }
const customQty = () => typeof shopQty === 'number' && ![1, 5, 10].includes(shopQty);
function shopHTML() {
  const sh = shop();
  return '<div class="shopswitch"><b>' + esc(sh.keeper || sh.name) + '</b><span class="grow"></span><span class="purse">' + ico('coins') + '<b>' + coinsOf(S()).toLocaleString() + '</b></span></div>'
    + '<div class="grid shopgrid">' + sh.sells.map(([id, price]) => { const left = stockOf(sh.id, id); return '<button class="slot shop' + (left ? '' : ' out') + '" data-u-buy="' + id + '" data-price="' + price + '" aria-label="' + esc(I[id].n + ', ' + price + ' coins, ' + left + ' in stock') + '">' + ico(id) + '<b>' + left + '</b></button>'; }).join('') + '</div>'
    + '<div class="bbar"><span class="lbl">Click</span><div class="seg"><button data-u-shopqty="Value" aria-pressed="' + (shopQty === 'Value') + '" title="See the price without buying or selling">Value</button>' + [1, 5, 10].map((q) => '<button data-u-shopqty="' + q + '" aria-pressed="' + (shopQty === q) + '">' + q + '</button>').join('') + '<button data-u-shopqty="X" aria-pressed="' + customQty() + '">' + (customQty() ? shopQty : 'X') + '</button><button data-u-shopqty="All" aria-pressed="' + (shopQty === 'All') + '" title="Buy as many as fit in your pack, or sell all you carry of an item">All</button></div></div>'
    + '<p class="hint">' + (shopQty === 'Value' ? 'Click an item here or in your pack to see its price.' : 'Click an item here to buy ' + (shopQty === 1 ? 'one' : shopQty === 'All' ? 'as many as fit' : shopQty) + ', or one in your pack to sell ' + (shopQty === 1 ? 'one' : shopQty === 'All' ? 'all of them' : shopQty) + '.') + ' Right-click for every choice. This shop buys ' + esc(sh.buys) + '.</p>';
}
export function openShop(id, npc) { shopId = id || 'mira'; shopQty = 'Value'; win('shop', esc(shop().name), shopHTML(), { npc }); }
function refreshShop() { if (U.openWin === 'shop') $('windows').querySelector('.wbody').innerHTML = shopHTML(); }
const shopRaw = () => G.shop[shopId];
const sayCost = (id, price) => say(I[id].n + ' costs ' + price.toLocaleString() + ' coins here.', 'game');
function sayOffer(id) { const p = storeBuyPrice(shopRaw(), id); say(p ? shop().keeper.split(',')[0] + ' will pay ' + p.toLocaleString() + (p === 1 ? ' coin' : ' coins') + ' for ' + I[id].n.toLowerCase() + '.' : shopRefusal(shopRaw(), id), 'game', p ? '' : 'bad'); }
function sellN(id, q) {
  const price = storeBuyPrice(shopRaw(), id); if (!price) { say(shopRefusal(shopRaw(), id), 'game', 'bad'); return; }
  const n = removeItem(id, q === 'All' ? 1e9 : q); if (!n) return; addItem('coins', price * n);
  const row = shop().sells.find((x) => x[0] === id); if (row) takeStock(shopId, id, -n);
  say('You sell ' + (n > 1 ? n + ' ' : '') + I[id].n.toLowerCase() + ' for ' + (price * n).toLocaleString() + ' coins.', 'loot', 'loot'); refreshShop(); renderPage();
}
function buy(id, price, q) {
  q = q ?? shopQty; const all = q === 'All', want = all ? Infinity : q; let n = 0;
  while (n < want && coinsOf(S()) >= price && stockOf(shopId, id) > 0) { if (!addItem(id, 1)) break; takeCoins(price); takeStock(shopId, id, 1); n++; }
  const out = stockOf(shopId, id) <= 0, poor = coinsOf(S()) < price;
  if (!n) { say(out ? 'Out of stock. More comes in soon.' : poor ? 'You need ' + price.toLocaleString() + ' coins for that.' : 'Your pack is full.', 'game', 'bad'); return; }
  say('You buy ' + (n > 1 ? n + ' ' : 'a ') + I[id].n.toLowerCase() + ' for ' + (price * n).toLocaleString() + ' coins.' + (n < want ? out ? ' That\'s all the shop had. More comes in soon.' : poor ? ' You can\'t afford any more.' : ' Your pack is full.' : ''), 'loot', 'loot'); refreshShop(); renderPage();
}
// talk
export function openTalk(n) {
  const line = n.says || (n.talk && n.talk.textContent) || 'Good evening.';
  const portrait = n.role === 'shop' ? face('people:' + n.shop) || face('people:mira') : n.role === 'bank' ? face('people:banker') : face('people:villager') || face('people:hero');
  const ans = n.role === 'bank' ? [['bank', 'I\'d like to use the bank.'], ['ex', 'I\'d like to trade on the Exchange.'], ['bye', 'Goodbye.']] : n.role === 'shop' ? [['shop', 'What do you sell?'], ['bye', 'Goodbye.']] : n.role === 'exchange' ? [['ex', 'Show me the board.'], ['bye', 'Goodbye.']] : [['bye', 'Goodbye.']];
  win('talk', esc(n.name), '<div class="talk">' + portrait + '<div><p>"' + esc(line) + '"</p><div class="answers">' + ans.map(([k, t], i) => '<button data-u-answer="' + k + '"><b>' + (i + 1) + '</b> ' + esc(t) + '</button>').join('') + '</div></div></div>', { cls: 'talkwin', npc: n });
}
export function examinePlayer(n) {
  const d = H.npcs.describePlayer(n);
  say(d.name + ': ' + d.doing + '. Combat ' + d.combat + ', best skill ' + d.top + ', worth about ' + H.eco.sim.fmt(d.worth) + ' coins.', 'game');
}
// skill guide
function openSkill(k) {
  const name = DATA.skills.find((s) => s[0] === k)[1];
  win('skillwin', ico(SKILL_ICON[k]) + ' ' + esc(name), '<div id="sgmount" class="sgmount"></div>', { cls: 'big' });
  guide = mountSkillGuide($('sgmount'), { data: G.raw, skill: k, level: lv(k), xp: S().xp[k], icon: (id) => ico(id), monsterIcon: (id) => face('monster:' + id) || face(id) });
  fitWin();
}

// ---------- item tooltip + right-click menu
export function itemInfo(id, n) {
  const slip = id.startsWith('slip:'), b = slip ? id.slice(5) : id;
  if (b === 'coins') return '<b>Coins</b><span>' + n.toLocaleString() + ' coins</span>';
  const d = I[b]; if (!d) return '';
  const bits = [d.t[0].toUpperCase() + d.t.slice(1)];
  if (d.w) bits.push('Needs ' + d.w.replace(/(\w+) (\d+)/, (m, s, x) => s[0].toUpperCase() + s.slice(1) + ' ' + x));
  if (d.h) bits.push('Heals ' + d.h);
  const st = G.item[b].combat && G.item[b].combat.stats; if (st) { const parts = STAT_NAMES.filter(([k]) => st[k]).map(([k, nmm]) => nmm + ' ' + (st[k] > 0 ? '+' : '') + st[k]); if (parts.length) bits.push(parts.join(', ')); }
  const v = H.eco && H.eco.tradeable(b) ? Math.round(H.eco.priceOf(b)) : d.p; if (v) bits.push('Worth about ' + v.toLocaleString() + ' each');
  return '<b>' + esc(nm(id)) + (n > 1 ? ' <em>x' + n.toLocaleString() + '</em>' : '') + '</b><span>' + esc(bits.join(' · ')) + '</span>' + (slip ? '<span>Swap it back at any bank.</span>' : d.note ? '<span>' + esc(d.note) + '</span>' : '');
}
let tipFor = null, skillTip = null; // skillTip: the skill (or 'total') whose box is open, so it keeps counting while you train
const num = (x) => Math.floor(x).toLocaleString('en-US');
function skillInfo(k) {
  if (k === 'total') return '<b>All skills</b><span class="big">' + num(DATA.skills.reduce((a, [q]) => a + S().xp[q], 0)) + ' XP in all</span><span>Total level ' + DATA.skills.reduce((a, [q]) => a + lv(q), 0) + ' of ' + DATA.skills.length * DATA.xp.length + '</span>';
  const n = DATA.skills.find((q) => q[0] === k)[1], l = lv(k), x = S().xp[k], lo = DATA.xp[l - 1], hi = DATA.xp[l], head = '<b>' + n + ' <em>level ' + l + '</em></b>';
  if (hi === undefined) return head + '<span class="big">The top level!</span><span>' + num(x) + ' XP</span><span class="verb">Click for the skill guide</span>';
  const pct = Math.floor((x - lo) / (hi - lo) * 100); return head + '<span class="big">' + Math.ceil(hi - x).toLocaleString('en-US') + ' XP to level ' + (l + 1) + '</span><span class="tbar"><i style="width:' + pct + '%"></i></span><span>' + num(x) + ' XP now · ' + pct + '% of the way</span><span class="verb">Click for the skill guide</span>';
}
function showTip(el, html) {
  const t = $('tip'); t.innerHTML = html; t.classList.add('on');
  const r = el.getBoundingClientRect(), tw = t.offsetWidth, th = t.offsetHeight;
  let x = r.left - tw - 8; if (x < 6) x = r.right + 8; const y = Math.min(innerHeight - th - 6, Math.max(6, r.top));
  t.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
}
const hideTip = () => { $('tip').classList.remove('on'); tipFor = skillTip = null; };
function itemAt(el) {
  if (el.dataset.uInv !== undefined) return S().inv[+el.dataset.uInv];
  if (el.dataset.uEq) return S().eq[el.dataset.uEq];
  if (el.dataset.uBank !== undefined) return S().bank[+el.dataset.uBank];
  if (el.dataset.uBuy) return [el.dataset.uBuy, 1];
  return null;
}
function defaultVerb(it) {
  if (!it) return null; const [id] = it, d = I[id];
  if (id === 'coins' || id.startsWith('slip:') || !d) return 'Examine';
  if (d.h) return 'Eat'; if (d.s && d.s !== 'none') return d.t === 'weapon' || d.s === 'hand' || d.s === 'two-handed' ? 'Wield' : 'Wear';
  return 'Use';
}
let MENU = [], xDo = null;
export function openMenu(e, title, items) {
  if (H.wiki) items = H.wiki.menu(e, items);
  MENU = items.map((x) => x[1]);
  const m = $('menu'); m.innerHTML = '<p>' + title + '</p>' + items.map(([t], k) => '<button role="menuitem" data-u-mi="' + k + '">' + t + '</button>').join('') + '<button role="menuitem" class="cancel" data-u-mi="-1">Cancel</button>';
  placeMenu(e);
}
function placeMenu(e) { const m = $('menu'); m.classList.add('on'); const x = Math.min(e.clientX, innerWidth - m.offsetWidth - 6), y = Math.min(e.clientY, innerHeight - m.offsetHeight - 6); m.style.transform = 'translate(' + Math.max(6, x) + 'px,' + Math.max(6, y) + 'px)'; }
export function askX(e, verb, fn) {
  xDo = fn; const m = $('menu');
  m.innerHTML = '<p>' + esc(verb) + ' how many?</p><form class="xbox" data-u-xform><input id="xamt" type="number" min="1" inputmode="numeric" value="' + (S().lastX || '') + '" aria-label="How many"><button type="submit" class="btn">OK</button></form>';
  placeMenu(e); const f = $('xamt'); if (f) f.focus({ preventScroll: true });
}
export const emph = (v, x) => v + ' <em>' + x + '</em>';
function invMenu(e, i) {
  const it = S().inv[i]; if (!it) return; const [id] = it, name = esc(nm(id));
  if (U.openWin === 'bank') { const put = (q) => () => depositSlot(i, q); return openMenu(e, name, [[emph('Put in', '1'), put(1)], [emph('Put in', '5'), put(5)], [emph('Put in', '10'), put(10)], ...(S().lastX ? [[emph('Put in', S().lastX), put(S().lastX)]] : []), [emph('Put in', 'X'), () => askX(e, 'Put in', (q) => put(q)())], [emph('Put in', 'All'), put('All')], ['Examine', () => useInv(i, 'Examine', true)]]); }
  if (U.openWin === 'shop' && id !== 'coins' && !id.startsWith('slip:')) { const sell = (q) => () => sellN(id, q); return openMenu(e, name, [['Value', () => sayOffer(id)], [emph('Sell', '1'), sell(1)], [emph('Sell', '5'), sell(5)], [emph('Sell', '10'), sell(10)], [emph('Sell', 'X'), () => askX(e, 'Sell', (q) => sellN(id, q))], [emph('Sell', 'All'), sell('All')], ['Examine', () => useInv(i, 'Examine', true)]]); }
  if (U.openWin === 'exchange') return openMenu(e, name, [['Sell on the Exchange', () => H.eco.pickFromPack(id)], ['Examine', () => useInv(i, 'Examine', true)]]);
  const v = defaultVerb(it), list = [[v, () => useInv(i, v)]];
  if (v !== 'Use' && v !== 'Examine') list.push(['Use', () => useInv(i, 'Use')]);
  list.push(['Drop', () => useInv(i, 'Drop')], ['Examine', () => useInv(i, 'Examine')]);
  openMenu(e, name, list);
}
function bankMenu(e, bi) {
  const it = S().bank[bi]; if (!it) return; const [id, have] = it, look = ['Examine', () => say((I[id] && I[id].note) || 'You have ' + have.toLocaleString() + ' in the bank.', 'game')];
  if (!have) return openMenu(e, esc(nm(id)), [['Clear placeholder', () => clearHeld(bi)], ['Clear all placeholders', () => clearHeld()], look]);
  const take = (q, slip) => () => { const sm = S().slipMode; S().slipMode = !!slip; withdraw(bi, q); S().slipMode = sm; };
  const list = [[emph('Take', '1'), take(1)], [emph('Take', '5'), take(5)], [emph('Take', '10'), take(10)]];
  if (S().lastX) list.push([emph('Take', S().lastX), take(S().lastX)]);
  list.push([emph('Take', 'X'), () => askX(e, 'Take', (q) => take(q)())], [emph('Take', 'All'), take('All')]);
  if (have > 1) list.push([emph('Take', 'All but one'), take(have - 1)]);
  if (id !== 'coins' && !isStack(id) && have > 1) list.push([emph('Take all', 'as one slip'), take('All', true)]);
  if (!keeps()) list.push([emph('Take all', 'and keep the spot'), () => withdraw(bi, 'All', true)]);
  list.push(look);
  openMenu(e, esc(nm(id)) + (have > 1 ? ' (' + have.toLocaleString() + ')' : ''), list);
}
function shopMenu(e, id, price) {
  const b = (q) => () => buy(id, price, q);
  openMenu(e, esc(I[id].n), [['Value', () => sayCost(id, price)], [emph('Buy', '1'), b(1)], [emph('Buy', '5'), b(5)], [emph('Buy', '10'), b(10)], [emph('Buy', 'X'), () => askX(e, 'Buy', (q) => b(q)())], [emph('Buy', 'All'), b('All')], ['Examine', () => say(I[id].note || 'A ' + I[id].n.toLowerCase() + '.', 'game')]]);
}
function eqMenu(e, k) { const it = S().eq[k]; if (!it) return; openMenu(e, esc(I[it[0]].n), [[U.openWin === 'bank' ? 'Put in bank' : 'Remove', () => unequip(k)], ['Examine', () => say(I[it[0]].note || 'Your ' + I[it[0]].n.toLowerCase() + '.', 'game')]]); }
function unequip(k) {
  const s = S(), it = s.eq[k]; if (!it) return;
  if (U.openWin === 'bank') { bankAdd(it[0], it[1], it[2]); s.eq[k] = null; }
  else if (addItem(it[0], it[1])) { s.eq[k] = null; say('You take off the ' + I[it[0]].n.toLowerCase() + '.', 'game'); }
  else { say('Your pack is full.', 'game', 'bad'); return; }
  refreshHeld(); refreshBank(); renderPage();
}
const closeMenu = () => $('menu').classList.remove('on');
// like the classic games: the menu closes once the mouse moves away from it (a little slack around the edge)
document.addEventListener('pointermove', (e) => {
  const m = $('menu'); if (!m.classList.contains('on') || m.querySelector('form')) return;
  const r = m.getBoundingClientRect(), pad = 14;
  if (e.clientX < r.left - pad || e.clientX > r.right + pad || e.clientY < r.top - pad || e.clientY > r.bottom + pad) closeMenu();
});

let usingItem = null;
// the item picked with "Use", for clicking it on something in the world (ore on the furnace, fish on the range)
export const usingId = () => { const it = usingItem !== null && H.S.inv[usingItem]; return it ? it[0] : null; };
export function stopUsing() { if (usingItem === null) return; usingItem = null; ui.classList.remove('using'); renderPage(); }
function useInv(i, verb, force) {
  const s = S(), it = s.inv[i]; if (!it) return; const [id] = it, d = I[id] || {};
  const combine = !force && (!verb || verb === 'Use'); verb = verb || defaultVerb(it);
  if (U.openWin === 'bank' && !force) { depositSlot(i); return; }
  if (U.openWin === 'shop' && !force) { if (id === 'coins' || id.startsWith('slip:')) { say('The shop won\'t buy that.', 'game', 'bad'); return; } if (shopQty === 'Value') sayOffer(id); else sellN(id, shopQty); return; }
  if (U.openWin === 'exchange' && !force) { H.eco.pickFromPack(id); return; }
  if (usingItem !== null) { const from = s.inv[usingItem]; usingItem = null; ui.classList.remove('using'); renderPage(); if (combine) { H.craft.useOn(from, it); return; } }
  if (verb === 'Examine') { say(id === 'coins' ? 'Lovely money!' : id.startsWith('slip:') ? 'A slip for ' + it[1] + ' ' + I[id.slice(5)].n.toLowerCase() + '. Swap it back at any bank.' : d.note || 'A ' + d.n.toLowerCase() + '.', 'game'); return; }
  if (verb === 'Eat') {
    if (P.delay > 0) return; s.inv[i] = null; const before = P.hp; P.hp = Math.min(hpMax(s), P.hp + d.h); P.delay = 3; if (P.atkT < 3) P.atkT = 3;
    say('You eat the ' + d.n.toLowerCase() + '.' + (P.hp > before ? ' It heals ' + (P.hp - before) + ' health.' : ''), 'game'); renderStatus(); renderPage(); return;
  }
  if (verb === 'Wield' || verb === 'Wear') {
    const it0 = G.item[id]; if (it0.wear && lv(it0.wear.skill) < it0.wear.level) { say('You need ' + it0.wear.skill[0].toUpperCase() + it0.wear.skill.slice(1) + ' level ' + it0.wear.level + ' to ' + verb.toLowerCase() + ' that.', 'game', 'bad'); return; }
    const two = d.s === 'two-handed'; const sl = two ? 'hand' : d.s === 'none' ? null : d.s; if (!sl) return;
    if (sl === 'ammo') { const old = s.eq.ammo; if (old && old[0] === id) { old[1] += it[1]; s.inv[i] = null; } else { s.eq.ammo = [id, it[1]]; s.inv[i] = old ? [old[0], old[1]] : null; } }
    else {
      const old = s.eq[sl]; s.eq[sl] = [id, 1]; s.inv[i] = old ? [old[0], old[1]] : null;
      if (two && s.eq.shield) { if (!addItem(s.eq.shield[0], 1)) { say('Your pack is too full to take off your shield.', 'game', 'bad'); s.eq[sl] = old; s.inv[i] = it; return; } s.eq.shield = null; }
      if (sl === 'shield' && s.eq.hand && I[s.eq.hand[0]].s === 'two-handed') { addItem(s.eq.hand[0], 1); s.eq.hand = null; }
    }
    say('You ' + verb.toLowerCase() + ' the ' + d.n.toLowerCase() + '.', 'game'); refreshHeld(); renderPage(); return;
  }
  if (verb === 'Drop') { addLoot(P.e.tx, P.e.tz, [[id, it[1]]]); s.inv[i] = null; say('You drop ' + (it[1] > 1 ? it[1].toLocaleString() + ' ' : 'the ') + nm(id).toLowerCase() + '.', 'game'); renderPage(); return; }
  usingItem = i; ui.classList.add('using'); say('Use ' + nm(id).toLowerCase() + ' with…', 'game'); renderPage();
  const b = $('page').querySelector('[data-u-inv="' + i + '"]'); if (b) b.classList.add('sel');
}

// ---------- events
document.addEventListener('click', (e) => {
  if (!H.S) return;
  if (!e.target.closest('#menu')) closeMenu();
  const t = e.target.closest('[data-u-bosslog],[data-u-bkeep],[data-u-bmove],[data-u-exopen],[data-u-excollect],[data-u-saveout],[data-u-outfile],[data-u-outcopy],[data-u-savein],[data-u-inpaste],[data-u-inyes],[data-u-loadundo],[data-u-loadundoyes],[data-u-slipset],[data-u-mi],[data-u-tab],[data-u-inv],[data-u-eq],[data-u-bank],[data-u-buy],[data-u-close],[data-u-stat],[data-u-chat],[data-u-skill],[data-u-style],[data-u-retal],[data-u-nospell],[data-u-spell],[data-u-quality],[data-u-scale],[data-u-xpdrops],[data-u-fps],[data-u-full],[data-u-roofs],[data-u-outline],[data-u-beam],[data-u-btab],[data-u-qty],[data-u-shopqty],[data-u-depall],[data-u-depgear],[data-u-answer],[data-u-chestpay],[data-u-save],[data-u-wipe],[data-u-wipeyes],[data-u-ecoreset],[data-u-resetgo],[data-u-resetundo],[data-u-undoyes],[data-u-worldmap],[data-u-make],[data-u-mkgroup],[data-u-mkqty],#compass');
  if (!t) return;
  const d = t.dataset, s = S(); hideTip();
  if (d.uMi !== undefined) { const f = MENU[+d.uMi]; if (!f || !f.toString().includes('askX')) closeMenu(); if (f) f(); return; }
  if (d.uTab) return setTab(d.uTab);
  if (d.uClose !== undefined) return closeWin();
  if (d.uBosslog !== undefined) { if (d.uBosslog) { U.bossSel = d.uBosslog; refreshBossLog(); } else win('bosslog', 'Boss log', bossLogHTML()); return; }
  if (d.uMake || d.uMkgroup || d.uMkqty) return H.craft.click(d, e);
  if (d.uInv !== undefined) return e.shiftKey && canDrop() ? undefined : useInv(+d.uInv); // with Shift it went when the button was pressed
  if (d.uEq) return unequip(d.uEq);
  if (d.uBank !== undefined) return withdraw(+d.uBank);
  if (d.uBuy) return shopQty === 'Value' ? sayCost(d.uBuy, +d.price) : buy(d.uBuy, +d.price);
  if (d.uStat === 'hp') { const i = s.inv.findIndex((x) => x && I[x[0]] && I[x[0]].h); if (i >= 0) useInv(i, 'Eat', true); else say('You have no food.', 'game', 'bad'); return; }
  if (d.uStat === 'run') { s.running = !s.running; renderStatus(); return; }
  if (d.uStat === 'xp') { s.xpOn = !s.xpOn; renderStatus(); if (tab === 'settings') renderPage(); return; }
  if (d.uChat) { chat = d.uChat; for (const b of ui.querySelectorAll('[data-u-chat]')) b.setAttribute('aria-selected', String(b === t)); renderLog(); return; }
  if (d.uSkill) return openSkill(d.uSkill);
  if (d.uStyle) { s.stance = +d.uStyle; renderPage(); return; }
  if (d.uRetal !== undefined) { s.retaliate = !s.retaliate; renderPage(); return; }
  if (d.uNospell !== undefined) { s.spell = null; renderPage(); return; }
  if (d.uSpell) { const sp = G.spell[d.uSpell]; if (sp.kind === 'teleport') return H.ways.cast(sp.name); if (sp.lv > lv('magic')) { say('You need Magic level ' + sp.lv + ' for ' + sp.name + '.', 'game', 'bad'); return; } s.spell = s.spell === sp.name ? null : sp.name; s.stance = 0; say(s.spell ? 'You\'ll cast ' + sp.name + ' when you attack. It costs ' + sp.cost.map(([id, q]) => q + ' ' + I[id].n.toLowerCase()).join(', ') + '.' + (sp.note ? ' ' + sp.note : '') : 'You stop casting spells.', 'game'); renderPage(); return; }
  if (d.uQuality) { s.quality = d.uQuality; V.V.qualityLock = d.uQuality !== 'auto'; V.setQuality(d.uQuality === 'auto' ? 'medium' : d.uQuality); renderPage(); return; }
  if (d.uScale) { s.scale = d.uScale; fit(); renderPage(); return; }
  if (d.uXpdrops !== undefined) { s.xpOn = !s.xpOn; renderStatus(); renderPage(); return; }
  if (d.uFull !== undefined) return fullscreen();
  if (d.uFps !== undefined) { s.fpsOn = !s.fpsOn; showFps(); renderPage(); return; }
  if (d.uBeam !== undefined) { s.beamMin = +d.uBeam; H.beams.relight(W.loot); renderPage(); return; }
  if (d.uOutline !== undefined) { s.outlineOff = !s.outlineOff; renderPage(); return; }
  if (d.uRoofs !== undefined) { s.roofsOff = !s.roofsOff; V.V.roofsOff = s.roofsOff; renderPage(); return; }
  if (d.uBtab) { s.bankTab = d.uBtab; refreshBank(true); return; }
  if (d.uQty) { if (d.uQty === 'X') { askX(e, 'Take', (n) => { s.qty = n; refreshBank(); }); return; } s.qty = d.uQty === 'All' ? 'All' : +d.uQty; refreshBank(); return; }
  if (d.uShopqty) { if (d.uShopqty === 'X') return askX(e, 'Buy or sell', (n) => { shopQty = n; refreshShop(); renderPage(); }); shopQty = +d.uShopqty || d.uShopqty; refreshShop(); renderPage(); return; }
  if (d.uSlipset !== undefined) { s.slipMode = d.uSlipset === '1'; refreshBank(); return; }
  if (d.uDepall !== undefined) { s.inv.forEach((it, i) => { if (it) { bankAdd(it[0], it[1], it[2]); s.inv[i] = null; } }); say('You put your pack in the bank.', 'game'); refreshBank(); renderPage(); return; }
  if (d.uDepgear !== undefined) { for (const k in s.eq) if (s.eq[k]) { bankAdd(s.eq[k][0], s.eq[k][1], s.eq[k][2]); s.eq[k] = null; } refreshHeld(); say('You put your worn gear in the bank.', 'game'); refreshBank(); renderPage(); return; }
  if (d.uChestpay !== undefined) { const fee = chestFee(); if (!takeCoins(fee)) { const inBank = s.bank.find((x) => x[0] === 'coins'); if (inBank && inBank[1] >= fee) { inBank[1] -= fee; if (!inBank[1]) emptied(s.bank.indexOf(inBank)); } else { say('You need ' + fee.toLocaleString() + ' coins (in your pack or bank).', 'game', 'bad'); return; } } for (const it of s.chest) bankAdd(it[0], it[1], it[2]); s.chest = []; say('You pay ' + fee.toLocaleString() + ' coins. Your gear is in the bank.', 'game'); closeWin(); return; }
  if (d.uAnswer) { const n = U.winNpc, a = d.uAnswer; if (a === 'bank') openBank(n); else if (a === 'shop') openShop(n.shop || 'mira', n); else if (a === 'ex') H.eco.open(n); else closeWin(); return; }
  if (d.uBkeep !== undefined) { s.bankKeep = !keeps(); refreshBank(); return; }
  if (d.uBmove !== undefined) { s.bankInsert = !s.bankInsert; refreshBank(); return; }
  if (d.uExopen !== undefined) return H.eco.open(U.winNpc);
  if (d.uExcollect !== undefined) return H.eco.openCollect(U.winNpc);
  if (d.uSave !== undefined) { if (save(s)) say('Saved.', 'game', 'sys'); return; }
  if (d.uWorldmap !== undefined) return H.openWorldMap && H.openWorldMap();
  if (d.uSaveout !== undefined) return askSaveOut();
  if (d.uOutfile !== undefined) return saveOut(false);
  if (d.uOutcopy !== undefined) return saveOut(true);
  if (d.uSavein !== undefined) return askSaveIn();
  if (d.uInpaste !== undefined) return checkIn($('sfpaste').value);
  if (d.uInyes !== undefined) return loadIn();
  if (d.uLoadundo !== undefined) return askLoadUndo();
  if (d.uLoadundoyes !== undefined) { const c = copyOf('-before-load'); if (!c || !putSave(c.save)) return; H.noSave = true; dropCopy('-before-load'); location.reload(); return; }
  if (d.uWipe !== undefined) return askNewCharacter();
  if (d.uWipeyes !== undefined) { H.noSave = true; keepCopy('-old-character', s); wipe(); location.reload(); return; }
  if (d.uEcoreset !== undefined) return askReset();
  if (d.uResetgo) return resetEconomy(d.uResetgo === 'over');
  if (d.uResetundo !== undefined) return askUndo();
  if (d.uUndoyes !== undefined) { const c = copyOf('-before-reset'); if (!c) return; H.noSave = true; save(c.save); dropCopy('-before-reset'); location.reload(); return; }
  if (t.id === 'compass') { V.faceNorth(); return; }
});
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input, textarea')) return;
  if (e.target.closest('#game')) return; // the world has its own menu (main.js)
  e.preventDefault(); hideTip();
  const ex = e.target.closest('[data-ex-slot]'); if (ex) return H.eco.menuFor(e, +ex.dataset.exSlot);
  if (e.target.closest('[data-u-bkeep]')) { const n = S().bank.filter((x) => !x[1]).length; return openMenu(e, 'Placeholders', [['Turn ' + (keeps() ? 'off' : 'on'), () => { S().bankKeep = !keeps(); refreshBank(); }], ...(n ? [['Clear all placeholders (' + n + ')', () => clearHeld()]] : [])]); }
  const sl = e.target.closest('[data-u-inv],[data-u-bank],[data-u-buy],[data-u-eq],[data-u-make]'); if (!sl) { closeMenu(); return; }
  const d = sl.dataset;
  if (d.uMake) return H.craft.menuFor(e, d.uMake);
  if (d.uInv !== undefined) invMenu(e, +d.uInv); else if (d.uBank !== undefined) bankMenu(e, +d.uBank); else if (d.uBuy) shopMenu(e, d.uBuy, +d.price); else if (d.uEq) eqMenu(e, d.uEq);
});
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-u-xform]')) return; e.preventDefault();
  const n = Math.floor(+$('xamt').value); closeMenu(); if (!(n > 0)) return; S().lastX = n; const f = xDo; xDo = null; if (f) f(n);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if ($('menu').classList.contains('on')) { closeMenu(); return; } if (usingItem !== null) { usingItem = null; ui.classList.remove('using'); renderPage(); return; } if (U.openWin) closeWin(); return; }
  if (U.openWin === 'talk' && /^[123]$/.test(e.key)) { const b = $('windows').querySelectorAll('[data-u-answer]')[+e.key - 1]; if (b) b.click(); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'bfind') { S().bankFind = e.target.value.trim().toLowerCase(); refreshBank(true); } });
document.addEventListener('pointerover', (e) => {
  const s = e.target.closest('.slot[data-u-inv],.slot[data-u-eq],.slot[data-u-bank],.slot[data-u-buy],[data-u-make]');
  const k = e.target.closest('.sk[data-u-skill],[data-u-total]'); if (k) { const id = k.dataset.uSkill || 'total'; if (id !== skillTip) { tipFor = k; skillTip = id; showTip(k, skillInfo(id)); } return; }
  if (!s) { if (tipFor) hideTip(); return; } if (s === tipFor) return; tipFor = s; skillTip = null;
  if (s.dataset.uMake) return showTip(s, H.craft.tipFor(s.dataset.uMake));
  const it = itemAt(s); if (!it) { hideTip(); return; }
  let html = itemInfo(it[0], it[1]);
  if (s.dataset.uBuy) html += '<span>Price ' + (+s.dataset.price).toLocaleString() + ' coins</span>';
  if (s.dataset.uInv !== undefined && !U.openWin) html += '<span class="verb">Click: ' + (e.shiftKey ? 'Drop' : defaultVerb(it)) + '</span>';
  showTip(s, html);
});
// Shift and a left click drops what's in the slot, a whole stack at once. It happens as the button goes down, so quick clicks all count even
// while the pack is being redrawn (every log or ore does that), and no drag or text selection starts. Not while a click means bank, sell or offer.
const canDrop = () => !['bank', 'shop', 'exchange', 'excollect'].includes(U.openWin);
document.addEventListener('mousedown', (e) => {
  if (!e.shiftKey || e.button !== 0 || !H.S || !canDrop()) return; const s = e.target.closest('#page .slot[data-u-inv]'); if (!s) return;
  e.preventDefault(); closeMenu(); hideTip(); useInv(+s.dataset.uInv, 'Drop');
});
// the hint under the mouse follows the Shift key
for (const k of ['keydown', 'keyup']) document.addEventListener(k, (e) => { if (e.key !== 'Shift' || e.repeat || !tipFor || !tipFor.isConnected || tipFor.dataset.uInv === undefined || U.openWin) return; const v = $('tip').querySelector('.verb'), it = itemAt(tipFor); if (v && it) v.textContent = 'Click: ' + (k === 'keydown' ? 'Drop' : defaultVerb(it)); });
let dragFrom = null;
document.addEventListener('dragstart', (e) => { const s = e.target.closest('[data-u-inv]'); if (!s) return; dragFrom = +s.dataset.uInv; e.dataTransfer.effectAllowed = 'move'; hideTip(); });
document.addEventListener('dragover', (e) => { if (dragFrom !== null && e.target.closest('.grid.inv .slot')) e.preventDefault(); });
document.addEventListener('drop', (e) => { const s = e.target.closest('.grid.inv .slot'); if (dragFrom === null || !s) return; e.preventDefault(); const inv = S().inv, to = [...s.parentNode.children].indexOf(s); [inv[dragFrom], inv[to]] = [inv[to], inv[dragFrom]]; dragFrom = null; renderPage(); });
// moving things around in the bank
let bankFrom = null, bankOver = null;
const bankMark = (el) => { if (bankOver === el) return; if (bankOver) bankOver.classList.remove('over', 'ins', 'after'); bankOver = el; if (el) el.classList.add('over', ...(S().bankInsert ? ['ins', ...(+el.dataset.uBank > bankFrom ? ['after'] : [])] : [])); };
const bankEnd = (g, e) => { const l = g.lastElementChild; if (!l) return false; const r = l.getBoundingClientRect(); return e.clientY > r.bottom || (e.clientY > r.top && e.clientX > r.right); }; // past the last thing shown
document.addEventListener('dragstart', (e) => { const s = e.target.closest && e.target.closest('[data-u-bank]'); if (!s) return; bankFrom = +s.dataset.uBank; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); hideTip(); closeMenu(); });
document.addEventListener('dragover', (e) => { if (bankFrom === null) return; const g = e.target.closest('.bankgrid'), s = g && e.target.closest('[data-u-bank]'); bankMark(s && +s.dataset.uBank !== bankFrom ? s : null); if (s || (g && bankEnd(g, e))) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
document.addEventListener('drop', (e) => {
  if (bankFrom === null) return; const g = e.target.closest('.bankgrid'), s = g && e.target.closest('[data-u-bank]'), from = bankFrom; if (!g) return; e.preventDefault(); bankMark(null); bankFrom = null;
  const to = s ? +s.dataset.uBank : bankEnd(g, e) ? +g.lastElementChild.dataset.uBank : -1; setTimeout(() => moveBank(from, to, !s || S().bankInsert)); // once the browser is done with the drag, since this redraws what was dragged
});
document.addEventListener('dragend', () => { dragFrom = bankFrom = null; bankMark(null); });
new MutationObserver(() => { for (const b of $('page').querySelectorAll('[data-u-inv]')) b.draggable = true; }).observe($('page'), { childList: true, subtree: true });

export async function initUI() {
  try { [atlas, portraits] = await Promise.all([fetch('../../ui/icons/items.json').then((r) => r.json()), fetch('../../ui/icons/portraits.json').then((r) => r.json())]); } catch (e) { console.warn('icons', e); }
  renderTabs(); renderStatus(); setTab('pack'); fit();
  try { document.fonts.ready.then(() => fit()); } catch { }
}
export const api = {
  say, xpDrop, showFps, refreshBossLog, levelUp, renderStatus, renderPage, taskCheck, taskWatch, win, closeWin, ico, bankAdd, openBank, openDeposit, openShop, openTalk, openChest, examinePlayer, openMenu,
  get openWin() { return U.openWin; }, get winNpc() { return U.winNpc; },
};
