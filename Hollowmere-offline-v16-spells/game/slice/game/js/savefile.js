// Your save as a file: writing one out, and checking one before it replaces anything. The same file works on the web
// page and in a downloaded copy of the game. It holds the whole save: character, pack, bank, offers and the server
// (which is replayed from its number and how long it has run).
import { DATA, lvOf } from './data.js';
import { SKILLS, combatLevel, newerRules, toSave } from './state.js';
import { fixSave } from './fixes.js';

const KIND = 'hollowmere-save';
// format 2: the server's rules are in it (S.exRules). Copies from before that don't look for them, but do refuse a higher format.
export function toText(S) { return JSON.stringify({ kind: KIND, format: 2, made: new Date().toISOString(), save: toSave(S) }); }
export function fileName() { const d = new Date(), two = (n) => String(n).padStart(2, '0'); return 'hollowmere-save-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes()) + '.json'; }

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// nothing in a save is ever markup, so text with < or & in it didn't come from the game
const plain = (v, depth = 0) => (typeof v === 'string' ? v.length < 200 && !/[<>&"]/.test(v) : v && typeof v === 'object' ? depth < 8 && Object.entries(v).every(([k, x]) => plain(k) && plain(x, depth + 1)) : v === null || ['number', 'boolean'].includes(typeof v));
const known = (id) => typeof id === 'string' && (id === 'coins' || !!DATA.items[id.replace(/^slip:/, '')]);
const stack = (x) => Array.isArray(x) && known(x[0]) && int(x[1], 1, 1e13), slot = (x) => x === null || x === undefined || stack(x);

// { save, made } or { error } in words for the player
export function fromText(text, world) {
  let j; if (!text || !text.trim()) return { error: 'There is nothing in it.' }; if (text.length > 6e6) return { error: 'That file is too big to be a Hollowmere save.' };
  try { j = JSON.parse(text); } catch (e) { return { error: /^\s*\{/.test(text) ? 'It looks cut off. Copy or save it again, the whole of it.' : 'That isn\'t a Hollowmere save.' }; }
  if (!obj(j) || j.kind !== KIND || !obj(j.save)) return { error: 'That isn\'t a Hollowmere save.' };
  if (j.format > 2) return { error: 'It comes from a newer version of the game. Update this copy first.' };
  const s = fixSave(j.save), bad = (what) => ({ error: 'Its ' + what + ' can\'t be read, so nothing was changed.' });
  if (s.v !== 1 || !plain(s)) return bad('contents');
  if (!obj(s.xp) || !SKILLS.every((k) => num(s.xp[k], 0, 1e10))) return bad('skills');
  if (!Array.isArray(s.inv) || s.inv.length !== 28 || !s.inv.every(slot)) return bad('pack');
  if (!Array.isArray(s.bank) || !s.bank.every((x) => stack(x) || (Array.isArray(x) && known(x[0]) && x[1] === 0))) return bad('bank');
  if (!obj(s.eq) || !Object.values(s.eq).every(slot)) return bad('worn gear');
  if (s.chest && !(Array.isArray(s.chest) && s.chest.every(stack))) return bad('death chest');
  if (!Array.isArray(s.pos) || !int(s.pos[0], 0, world[0] - 1) || !int(s.pos[1], 0, world[1] - 1)) return bad('position');
  if (!(s.ways === undefined || Array.isArray(s.ways) && s.ways.every((w) => typeof w === 'string')) || !(s.wayAt === undefined || num(s.wayAt, 0, 1e14))) return bad('waystones');
  if (!(s.exList === undefined || int(s.exList, 1, 99))) return bad('server');
  if ((s.exList || 1) > (window.SIM && window.SIM.NEWEST || 1)) return { error: 'It comes from a newer version of the game. Update this copy first.' };
  if (!(s.exRules === undefined || window.SIM && window.SIM.okRules(s.exRules))) return bad('server');
  if (newerRules(s)) return { error: 'It comes from a newer version of the game. Update this copy first.' };
  if (!(s.burnTick === undefined || num(s.burnTick, 0, 1e13))) return bad('shrine');
  if (!(s.bosses === undefined || obj(s.bosses) && Object.values(s.bosses).every((r) => Array.isArray(r) && r.length === 2 && int(r[0], 0, 1e9) && int(r[1], 0, 1e9)))) return bad('boss log');
  if (!int(s.simSeed, 0, 1e9) || !int(s.simMinutes, 0, 1e8) || !(s.headStart === undefined || int(s.headStart, 0, 1e5)) || !num(s.saved, 0, 1e14)) return bad('server');
  if (!(s.exWeek === undefined || Array.isArray(s.exWeek) && s.exWeek.length <= 1000 && s.exWeek.every((x, i, a) => Array.isArray(x) && x.length === 2 && int(x[0], 0, 1e9) && int(x[1], 0, 10079) && (!i || x[0] >= a[i - 1][0])))) return bad('server');
  if (!(s.exLog === undefined || window.SIM && window.SIM.okLog(s.exLog))) return bad('Exchange history');
  if (!Array.isArray(s.offers) || s.offers.length > 6 || !s.offers.every((o) => obj(o) && ['buy', 'sell'].includes(o.side) && int(o.item, 0, 1e5) && int(o.qty, 1, 1e10) && num(o.done, 0, o.qty) && num(o.price, 0, 1e12) && num(o.coins, 0, 1e15))) return bad('Exchange offers');
  return { save: s, made: Date.parse(j.made) || s.saved };
}
// a few plain facts to tell two saves apart
export function summary(S) {
  const total = SKILLS.reduce((a, k) => a + lvOf(S.xp[k]), 0), coins = [...S.inv, ...S.bank].reduce((a, x) => a + (x && x[0] === 'coins' ? x[1] : 0), 0), mins = (S.headStart === undefined ? 1440 : S.headStart) + S.simMinutes + 480;
  return ['Total level ' + total + ', combat ' + combatLevel(S), coins.toLocaleString() + ' coins and ' + S.bank.filter((x) => x[1] > 0).length + ' kinds of item in the bank', 'Server day ' + (Math.floor(mins / 1440) + 1) + ', ' + (S.offers.length === 1 ? '1 open offer' : S.offers.length + ' open offers')];
}

// Gets the file to the player. 'saved', 'no' (they said no) or 'blocked' (this page can't hand out files: copy the text instead)
export async function download(name, text) {
  const c = window.claude;
  if (c && c.use) { // the claude.ai page: files go through its own save box
    try { const d = await Promise.race([c.use('downloads'), new Promise((r) => setTimeout(() => r(null), 8000))]); if (!d) return 'blocked'; await d.save({ filename: name, data: text }); return 'saved'; } catch (e) { console.warn('save to file', e); return /declin|cancel|denied|abort/i.test((e && (e.code || '')) + ' ' + (e && e.message)) ? 'no' : 'blocked'; }
  }
  if (window.top !== window) return 'blocked';
  const u = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); return 'saved';
}
