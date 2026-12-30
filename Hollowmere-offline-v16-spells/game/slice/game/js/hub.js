// Shared handles so the modules can reach each other without import loops.
// S = the player's saved state; ui = panels; game = world rules; eco = Exchange; npcs = townsfolk and NPC players.
export const H = { S: null, ui: null, game: null, eco: null, npcs: null, map: null, craft: null };
export const TICK_MS = 500;
export const rnd = Math.random;
export const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const cheb = (ax, az, bx, bz) => Math.max(Math.abs(ax - bx), Math.abs(az - bz));
