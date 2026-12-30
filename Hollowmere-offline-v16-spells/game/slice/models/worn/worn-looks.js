// What each wearable item looks like: its slot, shapes (worn-pieces.js), paint, and the colours of the cloth and skin
// that stay in sight around it (sleeve, fore, trunk, leg, foot, hand). Colours follow the item icons.
// A paint is '#colour' or ['#colour', sheen, glow].
const m = (b, l, d, t, extra = {}) => ({ b: [b, 0.85], l: [l, 1], d: [d, 0.6], t: [t, 1], ...extra });
export const PAINT = {
  common: { s: ['#4a2c1a', 0.2], u: '#3b352f', a: ['#c9a24a', 0.9], g: ['#ffb347', 0, 1], d: '#2c211a', t: '#6a5238', l: '#b59a72', b: '#7a6248' },
  bronze: m('#b5682c', '#dc9450', '#6e3a18', '#d8a052', { s: ['#54301b', 0.2] }), iron: m('#77706a', '#a39b92', '#443e3a', '#5b534d', { s: ['#54301b', 0.2] }),
  steel: m('#a9aaa8', '#dcdad2', '#6c6b6a', '#d8d2c4', { s: ['#6b2a22', 0.2] }), cobalt: m('#2f55a8', '#6f97dc', '#1b2f66', '#c4ccd6', { s: ['#23263c', 0.2], a: ['#9fd8ff', 0.6, 0.5] }),
  starmetal: m('#dcc877', '#f4e6a8', '#8e7638', '#fff6d8', { s: ['#4a3a6a', 0.3], a: ['#8fd0ff', 0.4, 0.5], g: ['#ffe48a', 0.2, 0.35] }),
  leather: lea('#a05c2e', '#d09a5c', '#5c3116', '#74401c'), boar_leather: lea('#5e3424', '#b8a488', '#351c12', '#a08c70'), troll_leather: lea('#6c7a58', '#a9b08e', '#3e4832', '#525e40'),
  wyrm_leather: lea('#2f6248', '#6fae84', '#173527', '#214a36'), cinder_leather: lea('#3c2926', '#6a4a40', '#1c1312', '#2a1c1a', { g: ['#ff6a24', 0, 1] }),
  wool: clo('#b99660', '#d8bc8a', '#7a5f3a', '#8a5a34', '#7a3a2a'), linen: clo('#e2cf9e', '#f4e8c6', '#a08c5e', '#a8863e', '#5f7a4a'), silk: clo('#aab8d4', '#dfe6f4', '#6c7a98', '#e8c46a', '#5a6fb0', 0.45),
  hag: clo('#4a5e26', '#77893f', '#28341a', '#2f2a1a', '#8a7a3a'), ember: clo('#a82a1c', '#d8543a', '#5a120e', '#ff9a3a', '#ffb347', 0.1, { t: ['#ff8a2a', 0, 0.55], g: ['#ffb040', 0, 1] }),
  apprentice: clo('#2f4a80', '#5a78b4', '#1a294a', '#d8a848', '#d8a848'), angler: clo('#6c6a34', '#e8e0c8', '#403e1e', '#544f28', '#a8502a'),
  wolf: clo('#7d756b', '#a69c8e', '#3a3430', '#e8e0cc', '#e8b040', 0, { a: ['#ffc040', 0, 0.8] }), wraith: clo('#2c2a38', '#4a4860', '#0d0c12', '#3a3850', '#8fd8e8', 0, { g: ['#38c0e0', 0, 0.8] }),
  barrow: { b: ['#8f9a8e', 0.9], l: ['#a8c8a4', 1, 0.12], d: ['#4a5048', 0.6], g: ['#3fe070', 0, 0.8] }, embercrown: { b: ['#d89a34', 0.9], l: ['#ffd06a', 1, 0.2], d: ['#7a4a18', 0.6], g: ['#ff7a24', 0, 1] },
  knight: m('#2a2626', '#4a4444', '#141112', '#3a3434', { a: ['#8a2418', 0.3, 0.4], g: ['#ff5a1e', 0, 1] }), captain: m('#9aa4b4', '#dfe6ee', '#4a5464', '#d6ad48'),
  pitfire: m('#5a2a1a', '#ff8a3a', '#2a1410', '#8a3a1c', { l: ['#ff7a2a', 0.2, 0.8], g: ['#ff8a2a', 0, 1] }), silkweaver: clo('#e6dcc4', '#fbf4e4', '#b8a888', '#c8d4ea', '#c8d4ea', 0.5),
  drowned: lea('#3f5f5c', '#7a9a90', '#22383a', '#6a7a5a'), traveller: lea('#6e4326', '#a87a4a', '#3a2212', '#50301a'), frostwalker: clo('#8ec0dc', '#f0faff', '#4a7a9a', '#e8f6ff', '#bfeaff', 0.4, { l: '#f4fbff' }), wraithstep: clo('#34324a', '#5c5a7c', '#16151f', '#7cc8d8', '#7cc8d8', 0, { t: ['#7cc8d8', 0, 0.6] }),
  goblin: clo('#6a6624', '#8a8438', '#3a3814', '#4a4418', '#a83020'), harpy: clo('#8a5a34', '#c09a6c', '#543218', '#6a4426', '#e0cba0'), frostmaw: clo('#6fb4cc', '#c8eef8', '#38708a', '#e8fbff', '#ffffff', 0.5),
  hollowmere: clo('#2f6a30', '#4f8a48', '#173a1a', '#d8a838', '#e0b040'), wyrmford: clo('#27407c', '#4a68a8', '#141f42', '#b8b0a0', '#e8dcc0'), coldspire: clo('#4c525e', '#747c8c', '#262a32', '#a8d8e8', '#c0ecf8'), driftwood: clo('#2a6a6c', '#4a9090', '#143838', '#e8dcb8', '#ffffff'),
  fur: clo('#7a5a3c', '#d8c4a0', '#46301e', '#e0cfae', '#c9a24a'), embermantle: clo('#5a1410', '#8a2a1a', '#2a0a08', '#ff7a24', '#ff8a2a', 0, { a: ['#ff6a1e', 0, 0.55], g: ['#ffa53a', 0, 1] }), houndpelt: clo('#2e2623', '#5a4a42', '#161110', '#8a3a1c', '#ff7a2a', 0, { a: ['#ff7a2a', 0, 0.9] }), bogwitch: clo('#3f4a30', '#6a7848', '#20281a', '#584a68', '#9a78b8'),
  gravel: { b: '#8d8272', l: '#b0a48e', d: '#544c42', a: '#4a4038' }, buckler: { b: '#8a3f22', s: '#a8552e', d: '#3a1d10', t: ['#8d8a84', 0.9], l: ['#c8c4ba', 1] }, lantern: { b: ['#6a5a48', 0.7], d: ['#3a3028', 0.5], g: ['#ffd24a', 0, 1] },
};
function lea(b, l, d, t, extra = {}) { return { b: [b, 0.3], l: [l, 0.25], d: [d, 0.15], t: [t, 0.3], s: [d, 0.35], a: ['#c9a24a', 0.9], ...extra }; }
function clo(b, l, d, t, a, shine = 0, extra = {}) { return { b: [b, shine], l: [l, shine], d: [d, 0], t: [t, shine], s: [d, 0], a: [a, shine], ...extra }; }

export const LOOKS = {};
const add = (id, slot, kind, paint, pieces, body) => { LOOKS[id] = { slot, kind, paint, pieces, body }; };
const cl = (p) => { const v = PAINT[p].b; return Array.isArray(v) ? v[0] : v; }, dk = (p) => { const v = PAINT[p].d; return Array.isArray(v) ? v[0] : v; };
const mail = [['#5a3c24', 0], ['#4a4440', 0.5], ['#7c7a78', 0.6], ['#3a4870', 0.6], ['#8a7ab0', 0.5]];
['bronze', 'iron', 'steel', 'cobalt', 'starmetal'].forEach((p, rank) => {
  const u = mail[rank]; add(p + '_helm', 'head', 'helm', p, [['helm', { rank }]]); add(p + '_chestplate', 'body', 'plate', p, [['plate', { rank }]], { sleeve: u, trunk: u, ...(rank ? { fore: u } : {}) });
  add(p + '_greaves', 'legs', 'greaves', p, [['greaves', { rank }]], { leg: u }); add(p + '_boots', 'feet', 'boots', p, [['boots', { top: -0.7 + rank * 0.012, cuff: 0.012 + rank * 0.004, toe: rank * 0.008 }]], { foot: dk(p) });
  add(p + '_gauntlets', 'hands', 'bracer', p, [['bracer', { flare: 0.03 + rank * 0.006, spike: rank === 3 ? 1 : 0 }]], { hand: PAINT[p].d }); add(p + '_shield', 'shield', 'heater', p === 'steel' ? 'steel' : p, [['heater', { rank }]]);
});
for (const [p, s] of [['bronze', '#7a3418'], ['iron', '#6a2c1a'], ['steel', '#7a2a20'], ['cobalt', '#c4ccd6'], ['starmetal', '#8a6aa8']]) { PAINT[p + '_shield'] = { ...PAINT[p], s: [s, 0.15] }; LOOKS[p + '_shield'].paint = p + '_shield'; }
['leather', 'boar_leather', 'troll_leather', 'wyrm_leather', 'cinder_leather'].forEach((p, rank) => {
  add(p + '_coif', 'head', 'coif', p, [['coif', { rank }]]); add(p + '_body', 'body', 'jerkin', p, [['jerkin', { rank }]], { sleeve: ['#b59a72', '#9a8a70', '#8a8a6a', '#3a4a44', '#5a2a20'][rank], trunk: cl(p) }); add(p + '_chaps', 'legs', 'chaps', p, [['chaps', { rank }]], { leg: dk(p) });
  add(p + '_vambraces', 'hands', 'bracer', p, [['bracer', { kind: 'leather', flare: 0.012, fingers: 0, spike: rank === 4 ? 2 : rank >= 2 ? 1 : 0 }]]); add(p + '_boots', 'feet', 'boots', p, [['boots', { kind: rank === 1 ? 'fur' : 'leather', top: -0.62, cuff: rank === 1 ? 0.03 : 0.018 }]], { foot: dk(p) });
});
['wool', 'linen', 'silk', 'hag', 'ember'].forEach((p, rank) => {
  const tatter = p === 'hag' ? 1 : 0; add(p + '_hat', 'head', 'hat', p, [rank < 2 ? ['cap', { kind: p }] : ['wizard', { rank, tatter, tall: [0, 0, 0.36, 0.4, 0.46][rank], crook: [0, 0, 0.05, 0.2, 0.12][rank], brim: [0, 0, 0.21, 0.24, 0.24][rank] }]]);
  add(p + '_robe', 'body', 'robe', p, [['robe', { rank, tatter }]], { sleeve: cl(p), trunk: cl(p) }); add(p + '_skirt', 'legs', 'skirt', p, [['skirt', { rank, tatter }]]);
  add(p + '_gloves', 'hands', 'bracer', p, [['bracer', { kind: 'cloth', flare: 0.014, long: 0.35, fingers: 0 }]], { hand: cl(p) }); add(p + '_shoes', 'feet', 'boots', p, [['boots', { kind: 'cloth', top: -0.8, cuff: 0.006, toe: 0.03 }]], { foot: dk(p) });
  add(p + '_cloak', 'cape', 'cape', p, [['cape', { kind: p === 'hag' ? 'rag' : p === 'ember' ? 'ember' : 'plain', tatter }]]);
});
add('silkweaver_gloves', 'hands', 'bracer', 'silkweaver', [['bracer', { kind: 'cloth', flare: 0.016, long: 0.8, fingers: 0 }]], { hand: '#efe6d0' }); add('pitfire_gauntlets', 'hands', 'bracer', 'pitfire', [['bracer', { flare: 0.045, spike: 2 }]], { hand: '#2a1410' });
add('drowned_boots', 'feet', 'boots', 'drowned', [['boots', { kind: 'leather', top: -0.56, cuff: 0.03 }]], { foot: '#22383a' }); add('travellers_boots', 'feet', 'boots', 'traveller', [['boots', { kind: 'leather', top: -0.6, cuff: 0.022 }]], { foot: '#3a2212' });
add('frostwalker_boots', 'feet', 'boots', 'frostwalker', [['boots', { kind: 'fur', top: -0.63, cuff: 0.034 }]], { foot: '#4a7a9a' }); add('knight_sabatons', 'feet', 'boots', 'captain', [['boots', { top: -0.66, cuff: 0.026, toe: 0.045 }]], { foot: '#4a5464' }); add('wraithstep_slippers', 'feet', 'boots', 'wraithstep', [['boots', { kind: 'cloth', top: -0.79, cuff: 0.01, toe: 0.05 }]], { foot: '#16151f' });
add('wolfpelt_hood', 'head', 'hood', 'wolf', [['hood', { kind: 'wolf' }]]); add('wraith_hood', 'head', 'hood', 'wraith', [['hood', { kind: 'wraith', peak: 0.05 }]]); add('knight_greathelm', 'head', 'helm', 'knight', [['greathelm']]);
add('warden_crown', 'head', 'crown', 'barrow', [['crown', { spikes: 8, tall: 0.085 }]]); add('ember_crown', 'head', 'crown', 'embercrown', [['crown', { spikes: 9, tall: 0.075, kind: 'ember' }]]);
add('angler_hat', 'head', 'hat', 'angler', [['brimhat']]); add('apprentice_hat', 'head', 'hat', 'apprentice', [['wizard', { rank: 0, tall: 0.33, crook: 0.16, brim: 0.21 }]]);
add('gravel_shield', 'shield', 'round', 'gravel', [['round', { r: 0.29, kind: 'stone' }]]); add('guard_buckler', 'shield', 'round', 'buckler', [['round', { r: 0.24 }]]); add('miners_lantern', 'shield', 'lantern', 'lantern', [['lantern']]);
add('goblin_banner', 'cape', 'cape', 'goblin', [['cape', { kind: 'rag', tatter: 1, len: 0.95, wide: 0.9, sign: 'skull' }]]); add('harpy_cloak', 'cape', 'cape', 'harpy', [['cape', { kind: 'feather' }]]); add('frostmaw_cape', 'cape', 'cape', 'frostmaw', [['cape', { kind: 'scale' }]]);
for (const [id, sign] of [['hollowmere', 'leaf'], ['wyrmford', 'wyrm'], ['coldspire', 'spire'], ['driftwood', 'gull']]) add(id + '_cape', 'cape', 'cape', id, [['cape', { sign }]]);
add('fur_cloak', 'cape', 'cape', 'fur', [['cape', { kind: 'fur' }]]); add('ember_mantle', 'cape', 'cape', 'embermantle', [['cape', { kind: 'ember', wide: 1.1 }]]); add('houndpelt_cloak', 'cape', 'cape', 'houndpelt', [['cape', { kind: 'fur', tatter: 1 }]]); add('bogwitch_shawl', 'cape', 'cape', 'bogwitch', [['cape', { kind: 'rag', tatter: 1, len: 0.8, wide: 1.1 }]]);
