// The 12 skills of the simulated players, for the highscores and wherever a player's levels are shown.
// The server (exchange/sim.js) gives a player one Combat number, with exactly the XP your own hits would give you for the same
// kills, and a way of fighting. Here it is shared out the way yours is: all of it to the weapon they use and to Defence, by how
// carefully they play, and a third as much again to Vitality, which starts at level 10 as yours did. Magic they earned with
// glyphstones and at the shrine counts too. Combat level is worked out as yours is. It only reads the server.
import { SKILLS, combatOf } from './state.js';
import { DATA, lvOf } from './data.js';

const DEFENCE = { quick: 0.2, steady: 0.35, patient: 0.45 }, WEAPON = { melee: 'melee', ranged: 'ranged', magic: 'magic' };
export const FIGHT = ['melee', 'ranged', 'defence', 'magic', 'vitality'];
export const shareOf = (a, c) => c * (1 - (DEFENCE[a.habit] || 0.35)); // how much of that Combat XP went to their weapon
const kept = new WeakMap(); // worked out again only when their XP changed
export function skillsOf(a, SK) {
  const c = a.xp[8], m = a.xp[7]; let k = kept.get(a), s = 0; for (const x of a.xp) s += x; if (k && k.s === s && k.m === m) return k;
  const xp = {}; SK.forEach((id, i) => { if (id !== 'combat') xp[id] = a.xp[i]; });
  const w = shareOf(a, c); xp.melee = 0; xp.ranged = 0; xp.defence = c - w; xp.vitality = DATA.xp[9] + c / 3; xp[WEAPON[a.sub] || 'melee'] += w;
  k = sheet(xp); k.s = s; k.m = m; k.fights = c >= 1; kept.set(a, k); return k;
}
// levels, total level, combat level and all combat XP, from the XP in each skill
export function sheet(xp) {
  const lv = {}; let total = 0; for (const id of SKILLS) total += lv[id] = lvOf(xp[id] || 0);
  return { xp, lv, total, combat: combatOf(lv), fightXp: FIGHT.reduce((t, id) => t + (xp[id] || 0), 0) - DATA.xp[9] };
}
