// Hollowmere skill guide: click a skill, see what every level unlocks.
// Reusable module (no game state inside). Everything comes from items.json.
//
//   import { mountSkillGuide } from './skill-guide.js';
//   mountSkillGuide(container, {
//     data,                 // the parsed items.json object
//     skill: 'smithing',    // skill id from data.skills
//     level: 25,            // the player's current level in that skill
//     xp: 18200,            // optional, for the progress bar
//     icon: (itemId) => '<i ...>',   // returns the HTML for one item icon (the game's own icon sheet)
//     monsterIcon: (monsterId) => '<i ...>',  // optional, portrait for the Monsters list
//     tab: 'bars',          // optional starting sub-tab id
//   });
//
// Returns { setLevel(n), setTab(id), destroy() }. Styles live in skill-guide.css (all under .sg),
// coloured from the page's theme variables (--acc, --txt, --dim, --card, --slb, --track) with fallbacks.
// Also exported: skillGuideTabs(data, skill) -> [{ id, name, rows }] for anyone who wants the data only.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const COMBAT = ['melee', 'ranged', 'defence', 'magic', 'vitality'];
const GATHER = ['woodcutting', 'mining', 'fishing'];
// what kind of thing a made item is, for the sub-tabs of making skills
const KIND = { bar: ['bars', 'Bars'], weapon: ['weapons', 'Weapons'], armour: ['armour', 'Armour'], tool: ['tools', 'Tools'], ammo: ['ammo', 'Ammo'], part: ['parts', 'Parts'], jewellery: ['jewellery', 'Jewellery'], gem: ['gems', 'Gems'], food: ['food', 'Food'], glyph: ['glyphs', 'Glyphs'] };
const KIND_ORDER = ['bars', 'food', 'gems', 'parts', 'ammo', 'weapons', 'armour', 'tools', 'jewellery', 'glyphs', 'other'];

const cache = new WeakMap();
function index(data) {
  if (cache.has(data)) return cache.get(data);
  const items = Object.fromEntries(data.items.map((i) => [i.id, i]));
  const stations = Object.fromEntries((data.stations || []).map((s) => [s.id, s.name]));
  const ix = { items, stations };
  cache.set(data, ix);
  return ix;
}
const wearLevel = (it, skill) => (it.wear && it.wear.skill === skill ? it.wear.level || 1 : 0);
const xpTxt = (x) => (x ? (Math.round(x * 10) / 10).toLocaleString('en-US') + ' xp' : '');

// One row = { lv, id (item icon), name, xp, needs: [[id, qty]], note }
export function skillGuideTabs(data, skill) {
  const { items, stations } = index(data);
  const nm = (id) => (items[id] ? items[id].name : id.replace(/_/g, ' '));
  const tabs = [];
  const add = (id, name, rows) => { if (rows.length) tabs.push({ id, name, rows: rows.sort((a, b) => a.lv - b.lv || (a.ord ?? 0) - (b.ord ?? 0) || a.name.localeCompare(b.name)) }); };

  if (GATHER.includes(skill)) {
    add('resources', skill === 'fishing' ? 'Fish' : skill === 'mining' ? 'Rocks' : 'Trees', (data.nodes || []).filter((n) => n.skill === skill).map((n) => ({
      lv: n.level, id: n.gives, name: nm(n.gives), xp: n.xp,
      needs: n.tool && items[n.tool] ? [[n.tool, 1]].concat(n.bait && items[n.bait] ? [[n.bait, 1]] : []) : [],
      note: [n.tool && !items[n.tool] ? 'Needs a ' + n.tool : '', [...new Set((n.places || []).map((p) => p.name))].slice(0, 2).join(', ')].filter(Boolean).join(' · '),
    })));
    add('tools', 'Tools', data.items.filter((i) => wearLevel(i, skill)).map((i) => ({ lv: wearLevel(i, skill), id: i.id, name: i.name, xp: 0, needs: [], note: 'Hold it in your hand slot' })));
  }

  // making: every action of this skill, grouped by what it makes (gathering skills skip their "Chop/Mine/Fish" copies of the nodes)
  const acts = (data.actions || []).filter((a) => a.skill === skill && !(GATHER.includes(skill) && (data.nodes || []).some((n) => a.outputs.some((o) => o.item === n.gives))));
  const groups = {};
  for (const a of acts) {
    const out = a.outputs[0], it = (out && items[out.item]) || {};
    const [gid] = out ? KIND[it.type] || ['other'] : ['other'];
    (groups[gid] = groups[gid] || []).push({
      lv: a.level, id: out ? out.item : (a.inputs[0] || {}).item || a.tool, name: out ? (out.qty > 1 ? out.qty + ' x ' : '') + nm(out.item) : a.verb, xp: a.xp,
      needs: a.inputs.map((x) => [x.item, x.qty]),
      note: [out ? a.verb : '', a.station && a.station !== 'anywhere' && !a.station.startsWith('node:') ? 'at ' + (stations[a.station] || a.station).toLowerCase() : '', a.tool && items[a.tool] ? 'with ' + items[a.tool].name.toLowerCase() : ''].filter(Boolean).join(' '),
    });
  }
  if (GATHER.includes(skill)) { // extra gathering spots (e.g. gem rocks) join the main list
    const extra = Object.values(groups).flat(), main = tabs.find((t) => t.id === 'resources');
    if (main) { main.rows.push(...extra); main.rows.sort((a, b) => a.lv - b.lv); } else add('resources', 'Resources', extra);
    for (const g in groups) delete groups[g];
  }
  for (const g of KIND_ORDER) if (groups[g]) add(g, g === 'other' ? 'Other' : (Object.values(KIND).find((k) => k[0] === g) || [g, cap(g)])[1], groups[g]);

  if (skill === 'magic') {
    add('spells', 'Spells', (data.spells || []).map((s) => ({
      lv: s.lv, id: (s.cost && s.cost[0] && s.cost[0][0]) || 'spark_glyph', name: s.name, xp: s.xp,
      needs: (s.cost || []).map(([id, q]) => [id, q]),
      note: s.kind === 'teleport' ? 'Teleport' : 'Max hit ' + s.maxHit,
    })));
  }
  if (COMBAT.includes(skill) && skill !== 'vitality') {
    const gear = data.items.filter((i) => wearLevel(i, skill));
    const row = (i) => ({ lv: wearLevel(i, skill), id: i.id, name: i.name, xp: 0, needs: [], note: gearNote(i) });
    if (skill === 'defence') add('armour', 'Armour', gear.map(row));
    else {
      add('weapons', skill === 'ranged' ? 'Bows & arrows' : skill === 'magic' ? 'Staffs' : 'Weapons', gear.filter((i) => i.type === 'weapon' || i.type === 'ammo').map(row));
      add('armour', skill === 'magic' ? 'Robes' : 'Armour', gear.filter((i) => i.type === 'armour').map(row));
    }
  }
  if (skill === 'vitality') {
    add('food', 'Food', data.items.filter((i) => i.heals).sort((a, b) => a.heals - b.heals).map((i, n) => ({ lv: 1, ord: n, id: i.id, name: i.name, xp: 0, needs: [], note: 'Heals ' + i.heals + (i.skill === 'cooking' ? ' · cook at Cooking ' + (i.level || 1) : '') })));
  }
  if (COMBAT.includes(skill)) {
    add('monsters', 'Monsters', (data.monsters || []).map((m) => ({
      lv: m.level, id: null, mon: m.id, name: m.name, xp: skill === 'vitality' ? m.vitalityXpPerKill : m.xpPerKill, needs: [],
      note: [m.boss ? 'Boss' : '', m.hp ? m.hp + ' health' : '', (m.where || '').replace(/\.$/, '')].filter(Boolean).join(' · '),
    })));
  }
  return tabs;
}
function gearNote(i) {
  const c = i.combat || {}, bits = [];
  if (i.attack) bits.push('Attack +' + i.attack);
  if (c.def != null) bits.push('Armour +' + c.def); else if (i.armour) bits.push('Armour +' + i.armour);
  if (i.slot) bits.push(i.slot === 'two-handed' ? 'Two hands' : cap(i.slot));
  if (i.wears) bits.push('Wears with use');
  return bits.join(' · ');
}

export function mountSkillGuide(el, opts) {
  const { data } = opts, icon = opts.icon || (() => ''), monIcon = opts.monsterIcon || (() => '');
  const sk = (data.skills || []).find((s) => s.id === opts.skill) || { id: opts.skill, name: cap(opts.skill) };
  const tabs = skillGuideTabs(data, sk.id);
  let level = opts.level || 1, tab = tabs.some((t) => t.id === opts.tab) ? opts.tab : (tabs[0] || {}).id;
  const table = (data.xpCurve && data.xpCurve.table) || [];
  const xpAt = (l) => (table[l - 1] ? table[l - 1].xp : 0);

  function rowHTML(r) {
    const locked = r.lv > level;
    return '<li class="sg-row' + (locked ? ' locked' : '') + '"><b class="sg-lv">' + r.lv + '</b>'
      + '<span class="sg-ic">' + (r.id ? icon(r.id) : monIcon(r.mon) || '<i class="sg-mon"></i>') + '</span>'
      + '<span class="sg-txt"><b>' + esc(r.name) + '</b>' + (r.note ? '<em>' + esc(r.note) + '</em>' : '') + '</span>'
      + (r.needs.length ? '<span class="sg-needs">' + r.needs.map(([id, q]) => '<span class="sg-need" title="' + esc((index(data).items[id] || {}).name || id) + '">' + icon(id) + (q > 1 ? '<b>' + q + '</b>' : '') + '</span>').join('') + '</span>' : '<span class="sg-needs"></span>')
      + '<span class="sg-xp">' + xpTxt(r.xp) + '</span>' + (locked ? '<i class="sg-lock" aria-label="Locked"></i>' : '') + '</li>';
  }
  function render() {
    const t = tabs.find((x) => x.id === tab) || { rows: [] };
    const all = tabs.filter((x) => x.id !== 'monsters').flatMap((x) => x.rows), next = all.filter((r) => r.lv > level).sort((a, b) => a.lv - b.lv)[0];
    const lo = xpAt(level), hi = xpAt(level + 1), xp = opts.xp != null ? opts.xp : lo;
    const pct = hi > lo ? Math.max(0, Math.min(100, Math.round(((xp - lo) / (hi - lo)) * 100))) : 100;
    el.innerHTML = '<div class="sg">'
      + '<div class="sg-head"><div><b class="sg-name">' + esc(sk.name) + '</b><span>Level ' + level + ' of ' + ((data.units && data.units.levelCap) || 70) + (hi ? ' · ' + Math.max(0, hi - xp).toLocaleString('en-US') + ' xp to next level' : '') + '</span></div>'
      + '<span class="sg-bar"><i style="width:' + pct + '%"></i></span>'
      + (next ? '<p class="sg-next">Next: <b>' + esc(next.name) + '</b> at level ' + next.lv + '</p>' : '<p class="sg-next">Everything unlocked.</p>') + '</div>'
      + (tabs.length > 1 ? '<div class="sg-tabs" role="tablist">' + tabs.map((x) => '<button role="tab" data-sg-tab="' + x.id + '" aria-selected="' + (x.id === tab) + '">' + esc(x.name) + '</button>').join('') + '</div>' : '')
      + '<ul class="sg-list">' + t.rows.map(rowHTML).join('') + '</ul></div>';
    const cur = el.querySelector('.sg-row.locked'); // open the list near your level
    if (cur && cur.offsetTop > 120) el.querySelector('.sg-list').scrollTop = cur.offsetTop - 120;
  }
  const onClick = (e) => { const b = e.target.closest('[data-sg-tab]'); if (b && el.contains(b)) { tab = b.dataset.sgTab; render(); } };
  el.addEventListener('click', onClick);
  render();
  return { setLevel(n) { level = n; render(); }, setTab(id) { tab = id; render(); }, destroy() { el.removeEventListener('click', onClick); el.innerHTML = ''; } };
}
