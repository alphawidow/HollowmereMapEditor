// Repairs to older saves, done as they're read. Gem rocks once gave an item that doesn't exist, called "gem table":
// each one becomes a real uncut gem, picked by the gem rock's own chances.
import { G, DATA } from './data.js';
const BAD = 'gem table';
function gem() { const r = G.actions.find((a) => a.station === 'node:gem'); let k = Math.random(); for (const x of r.outputs) { k -= x.chance; if (k < 0) return x.item; } return r.outputs[0].item; }
export function fixSave(s) {
  if (!s || typeof s !== 'object') return s;
  const bad = (x) => Array.isArray(x) && (x[0] === BAD || x[0] === 'slip:' + BAD), many = (n) => { const got = {}; for (let i = 0; i < Math.min(n, 1e4); i++) { const g = gem(); got[g] = (got[g] || 0) + 1; } return Object.entries(got); };
  if (Array.isArray(s.inv)) s.inv.forEach((x, i) => { if (!bad(x)) return; if (x[0] === BAD) { s.inv[i] = [gem(), 1]; return; } s.inv[i] = null; put(s, many(x[1])); });
  for (const k of ['bank', 'chest']) if (Array.isArray(s[k]) && s[k].some(bad)) { const n = s[k].filter(bad).reduce((a, x) => a + x[1], 0); s[k] = s[k].filter((x) => !bad(x)); if (k === 'bank') put(s, many(n)); else for (const [id, c] of many(n)) for (let i = 0; i < c; i++) s[k].push([id, 1]); }
  if (s.bankOrder !== undefined) order(s);
  if (Array.isArray(s.inv)) { const at = {}; s.inv.forEach((x, i) => { if (!Array.isArray(x) || !(DATA.items[x[0]] || {}).st) return; if (at[x[0]]) { at[x[0]][1] += x[1]; s.inv[i] = null; } else at[x[0]] = x; }); } // something that stacks now but didn't then (aether shards) goes into one slot
  if (s.bosses === undefined) { s.bosses = {}; if (s.stats && s.stats.kills > 0) s.bossLate = true; } // the boss log came later, so it may miss earlier kills and says so
  return s;
}
// the bank's order, with a 0 for each spot kept for something you've run out of (see toSave in state.js)
function order(s) {
  const l = s.bankOrder; delete s.bankOrder; if (!Array.isArray(l) || !Array.isArray(s.bank)) return; const rest = s.bank.slice(), out = [], seen = new Set();
  for (const id of l) { if (typeof id !== 'string' || seen.has(id) || (id !== 'coins' && !DATA.items[id])) continue; seen.add(id); const i = rest.findIndex((x) => Array.isArray(x) && x[0] === id); out.push(i >= 0 ? rest.splice(i, 1)[0] : [id, 0]); }
  s.bank = [...out, ...rest];
}
function put(s, list) { if (!Array.isArray(s.bank)) s.bank = []; for (const [id, n] of list) { const b = s.bank.find((x) => x[0] === id); if (b) b[1] += n; else s.bank.push([id, n]); } }
