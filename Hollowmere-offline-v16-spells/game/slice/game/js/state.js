// The player's state and saving it in the browser (localStorage). One save slot for now.
import { DATA, lvOf } from './data.js';

const KEY = 'hollowmere-save-v1';
export const SKILLS = ['woodcutting', 'mining', 'fishing', 'smithing', 'cooking', 'fletching', 'crafting', 'melee', 'ranged', 'defence', 'magic', 'vitality'];

const STATS = { logs: 0, ores: 0, fish: 0, kills: 0, sold: 0, bars: 0, smithed: 0, cooked: 0 };

// what everyone starts with: tools, a little bread, 500 coins and a bronze sword
export function starterKit() {
  const inv = new Array(28).fill(null);
  [['bronze_hatchet', 1], ['bronze_pickaxe', 1], ['small_net', 1], ['bread', 1], ['bread', 1], ['bread', 1]].forEach((x, i) => (inv[i] = x));
  inv[27] = ['coins', 500];
  return { inv, bank: [], coinsBank: 0, chest: [], eq: { head: null, neck: null, body: null, legs: null, hands: null, feet: null, ring: null, cape: null, hand: ['bronze_sword', 1], shield: null, ammo: null } };
}
export function newCharacter(start) {
  const xp = {}; for (const k of SKILLS) xp[k] = 0;
  xp.vitality = DATA.xp[9]; // health starts at level 10, like most games of this kind
  return {
    v: 1, world: 1, created: Date.now(), saved: 0,
    name: 'You', xp, ...starterKit(),
    pos: start.slice(), hp: 0, run: 100, running: true, xpOn: true,
    stance: 0, retaliate: true, spell: null, scale: 'm', qty: 1, slipMode: false, bankTab: 'all', bankFind: '', lastX: 0,
    found: [], ways: [], wayAt: 0, tasks: {}, stats: { ...STATS }, make: {}, makeQty: 'All', burnTick: 0, bosses: {},
    simMinutes: 0, simSeed: 0, headStart: 0, offers: [], quality: 'auto', ticks: 0,
  };
}

export const hpMax = (S) => Math.round(10 + 1.4 * lvOf(S.xp.vitality));
export const lv = (S, k) => lvOf(S.xp[k]);
export const newerRules = (S) => Array.isArray(S.exRules) && S.exRules.some((x) => x && x[0] > (window.SIM && window.SIM.RULES || 0)); // its server follows rules (exchange/sim.js) this copy doesn't know
export const combatOf = (l) => Math.floor((l.melee + l.defence + l.vitality + Math.max(l.ranged, l.magic) / 2) / 3); // from a level in each
export const combatLevel = (S) => combatOf({ melee: lv(S, 'melee'), defence: lv(S, 'defence'), vitality: lv(S, 'vitality'), ranged: lv(S, 'ranged'), magic: lv(S, 'magic') });
export const coins = (S) => S.inv.reduce((a, x) => a + (x && x[0] === 'coins' ? x[1] : 0), 0);

// Saves from before the full world had the Hollowmere area's own tile numbers: shift them, and keep a copy of the old save.
function toWorld(s, origin) {
  if (s.world || !origin) return; try { if (!localStorage.getItem(KEY + '-before-world')) localStorage.setItem(KEY + '-before-world', JSON.stringify(s)); } catch (e) { console.warn('no room for a copy of the old save', e); }
  if (s.pos) s.pos = [s.pos[0] + origin[0], s.pos[1] + origin[1]]; s.world = 1;
}
export function load(origin) {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) { toWorld(s, origin); s.stats = { ...STATS, ...s.stats }; s.make = s.make || {}; if (!Number.isFinite(s.run)) s.run = 100; return s; } /* older saves get the newer counters */ } catch (e) { console.warn('save unreadable', e); }
  return null;
}
// A bank spot kept for something you've run out of is [id, 0] while you play. It's stored as a list of the bank's order beside the
// things that are really there, so a copy of the game from before placeholders still reads the save. fixSave() puts them back.
export function toSave(S) { if (S.bankOrder || !S.bank || !S.bank.some((x) => x[1] === 0)) return S; return { ...S, bank: S.bank.filter((x) => x[1] !== 0), bankOrder: S.bank.map((x) => x[0]) }; }
export function save(S) {
  S.saved = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(toSave(S))); return true; } catch (e) { console.warn('save failed', e); return false; }
}
// stores a save exactly as it is, with its own time, so the server knows how long it has been
export function putSave(s) { try { localStorage.setItem(KEY, JSON.stringify(toSave(s))); return true; } catch (e) { console.warn('save failed', e); return false; } }
export function wipe() { try { localStorage.removeItem(KEY); } catch { } }

// ---------- copies kept before something big, so it can be taken back
export function keepCopy(tag, S) { try { localStorage.setItem(KEY + tag, JSON.stringify({ at: Date.now(), save: toSave(S) })); return true; } catch (e) { console.warn('no room for a copy of the save', e); return false; } }
export function copyOf(tag) { try { return JSON.parse(localStorage.getItem(KEY + tag) || 'null'); } catch { return null; } }
export function dropCopy(tag) { try { localStorage.removeItem(KEY + tag); } catch { } }
