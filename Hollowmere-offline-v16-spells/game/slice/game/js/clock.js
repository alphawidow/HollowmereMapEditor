// Keeps the game going while its window is minimized, covered or behind another tab. Browsers then stop drawing it and slow its
// timers to one a second, later one a minute. A small worker isn't slowed down, so while the page is hidden it gives the beat.
// Without a worker everything still runs, in bigger steps, on the browser's own timers.
const SRC = "let beat = 0; onmessage = (e) => { const [k, id, ms] = e.data; if (k === 'on') { clearInterval(beat); beat = setInterval(() => postMessage(0), ms); } else if (k === 'off') clearInterval(beat); else setTimeout(() => postMessage(id), ms); }; postMessage(-1);";
export const BEAT = 100;
const own = window.setTimeout.bind(window), ownClear = window.clearTimeout.bind(window), waits = new Map();
let worker = null, alive = false, beat = null, last = 1e9; // ids from here on are the worker's; the browser counts up from 1

export function start(fn) {
  beat = fn; setInterval(() => { if (!document.hidden || !alive) beat(); }, BEAT);
  try {
    const url = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' })); worker = new Worker(url);
    worker.onerror = () => { alive = false; worker = null; for (const [, f] of waits) own(f, 0); waits.clear(); console.warn('no background worker, using slower timers'); };
    worker.onmessage = (e) => { const id = e.data; if (id === -1) { alive = true; URL.revokeObjectURL(url); shown(); } else if (id === 0) { if (document.hidden) beat(); } else { const f = waits.get(id); if (f) { waits.delete(id); f(); } } };
  } catch (e) { worker = null; console.warn('no background worker, using slower timers', e); }
  document.addEventListener('visibilitychange', shown);
  // Waiting for something while hidden (land to load, waking up after dying) goes by the worker too.
  window.setTimeout = (f, ms, ...a) => { if (!alive || !document.hidden || typeof f !== 'function') return own(f, ms, ...a); const id = ++last; waits.set(id, () => f(...a)); worker.postMessage(['wait', id, Math.max(0, +ms || 0)]); return id; };
  window.clearTimeout = (id) => { if (!waits.delete(id)) ownClear(id); };
  // Edge puts tabs to sleep that have been in the background for long, but not while they hold one of these.
  try { if (navigator.locks) navigator.locks.request('hollowmere-open', { mode: 'shared' }, () => new Promise(() => {})).catch(() => {}); } catch (e) { /* not allowed in this frame */ }
}
function shown() { if (alive) worker.postMessage(document.hidden ? ['on', 0, BEAT] : ['off']); }
export const working = () => alive;
