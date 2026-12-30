// Game data, read from items/items.json at start (the one shared item list; this file never changes it).
// DATA keeps the short shape the Oak & iron UI was written for; G keeps the full records for game rules.
export const PRICE_SCALE = 20; // every coin amount in items.json x20, the same numbers the Exchange and the wiki show
export const DATA = { items: {}, skills: [], xp: [], shops: [], spells: [], styles: [], equipment: [] };
export const G = { raw: null, item: {}, node: {}, nodeByItem: {}, monster: {}, shop: {}, spell: {}, rules: null, actions: [] };

export async function loadData(url) {
  const j = await (await fetch(url)).json();
  G.raw = j; G.rules = j.combatRules || {}; G.actions = j.actions || [];
  for (const i of j.items) {
    G.item[i.id] = i;
    const c = i.combat || {};
    DATA.items[i.id] = {
      n: i.name, t: i.type, s: i.slot || null, l: i.level || 0, p: Math.round((i.price || 0) * PRICE_SCALE), st: !!i.stackable,
      h: i.heals || 0, a: (c.stats && (c.stats.aM || c.stats.aR || c.stats.aG)) || i.attack || 0,
      w: i.wear ? i.wear.skill + ' ' + i.wear.level : '', note: i.examine || i.note || '', wears: !!i.wears, k: i.skill || '',
      tool: i.heldTool ? toolKind(i) : null,
    };
  }
  for (const n of j.nodes) { G.node[n.id] = n; G.nodeByItem[n.gives] = n; }
  for (const m of j.monsters) G.monster[m.id] = m;
  for (const s of j.shops) G.shop[s.id] = s;
  for (const s of j.spells) G.spell[s.name] = s;
  DATA.skills = j.skills.map((s) => [s.id, s.name, s.group]);
  DATA.xp = j.xpCurve.table.map((r) => r.xp);
  DATA.shops = j.shops.map((s) => ({ id: s.id, town: s.town, name: s.name, keeper: s.keeper, buys: s.buys, sells: s.sells.map((x) => [x.item, Math.round(x.price * PRICE_SCALE), x.stock, x.restockSeconds || 120]) }));
  DATA.spells = j.spells.map((s) => [s.name, s.lv, s.kind, s.cost.map((c) => c.join('x')).join(', ')]);
  DATA.styles = j.combat.styles.map((s) => [s.style, s.gives]);
  DATA.equipment = j.inventory.equipment.map((e) => e.slot);
  return j;
}

// hatchet / pickaxe / small_net / fishing_rod ... (what a node's "tool" field names)
function toolKind(i) {
  if (/hatchet/.test(i.id)) return 'hatchet';
  if (/pickaxe/.test(i.id)) return 'pickaxe';
  return i.id;
}

// What a shop pays: general stores take anything at 40%; the others only their own kind of goods (and what they sell) at 55%.
const isFish = (it) => it.skill === 'fishing' && it.type === 'resource' || it.type === 'food' && (!!G.item['raw_' + it.id] || it.id === 'smoked_eel');
const isLog = (it) => /_logs$/.test(it.id);
const weaponKind = (it) => (it.combat && it.combat.weapon && it.combat.weapon.kind) || '';
const OWN_GOODS = {
  smith: (it) => it.type === 'bar' || ['weapon', 'armour', 'tool'].includes(it.type) && (it.skill === 'smithing' || it.type === 'weapon' && weaponKind(it) === 'melee' || /(helm|shield|buckler|gauntlets|sabatons|crown)$/.test(it.id)),
  magic: (it) => it.type === 'glyph' || weaponKind(it) === 'staff' || it.type === 'armour' && /^(wool|linen|silk|hag|ember)_(hat|robe|skirt|gloves|shoes|cloak)$/.test(it.id),
  craft: (it) => it.type === 'armour' && it.skill === 'crafting' || ['resource', 'part'].includes(it.type) && /(hide|leather|cloth|weave|thread|wool|flax|silk|wool_ball)$/.test(it.id),
  fletch: (it) => isLog(it) || weaponKind(it) === 'bow' || /_bow_u$/.test(it.id) || ['arrow_shaft', 'headless_arrow'].includes(it.id) || it.type === 'ammo',
  fish: isFish,
};
export function storeBuyPrice(shop, id) {
  const it = G.item[id]; if (!shop || !it || it.tradeable === false) return 0;
  const own = OWN_GOODS[shop.kind], sells = (shop.sells || []).some((x) => x.item === id);
  if (own && !own(it) && !sells) return 0;
  const pct = own || /^fish and logs/.test(shop.buys || '') && (isFish(it) || isLog(it)) ? 0.55 : 0.4;
  return Math.max(1, Math.floor((it.price || 0) * PRICE_SCALE * pct));
}
export function shopRefusal(shop, id) {
  const it = G.item[id]; if (!it || it.tradeable === false) return 'Nobody will buy that.';
  return 'This shop only buys ' + String(shop.buys).replace(/ at \d+%.*/, '') + '. A general store buys almost anything.';
}

export const XP_FOR = (l) => DATA.xp[Math.max(0, Math.min(DATA.xp.length - 1, l - 1))];
export function lvOf(xp) { const t = DATA.xp; let l = 1; while (l < t.length && xp >= t[l]) l++; return l; }
