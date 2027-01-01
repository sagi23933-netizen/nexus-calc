/* Direction signs drawn to the Ministry of Transport's own manual ("הנחיות לתכנון שילוט בדרכים בין-עירוניות", 2016, chapters 4 and 8).
   Every measure is in units of h, the height of a letter, as in the manual. */
const MARGIN = 0.2, LINE = 0.2, EDGE = MARGIN + LINE, PAD = 1, GAP = 0.75, LEAD = 0.8, SHIELD = [3.43, 2.5], ARROW = 2.9, SYMBOL = 2.2, T = 0.2;
export const INK = { blue: '#1d3f9f', green: '#15713f', red: '#c8161d', black: '#15171a', yellow: '#f7c600', white: '#ffffff' };

/* The Hebrew letters of Israeli road signs: even strokes, square corners. [width, strokes…]; "~" marks slanted ends that are cut level. */
const G = {
  א: [0.8, '~', [0.03, 1.12, 0.77, -0.12], [0.7, 1.1, 0.7, 0.53, 0.48, 0.38], [0.1, -0.1, 0.1, 0.47, 0.32, 0.62]], ב: [0.7, [0.03, 0.9, 0.52, 0.9, 0.52, 0.1], [0, 0.1, 0.7, 0.1]], ג: [0.57, '~', [0.08, 0.9, 0.45, 0.9], [0.385, 1.1, 0.49, -0.1], [0.43, 0.36, 0.06, -0.1]], ד: [0.69, [0, 0.9, 0.69, 0.9], [0.5, 0.9, 0.5, 0]], ה: [0.68, [0, 0.9, 0.58, 0.9, 0.58, 0], [0.1, 0.55, 0.1, 0]],
  ו: [0.34, [0, 0.9, 0.24, 0.9, 0.24, 0]], ז: [0.39, [0, 0.9, 0.39, 0.9], [0.18, 0.9, 0.17, 0.64, 0.24, 0.34, 0.22, 0]], ח: [0.75, [0, 0.9, 0.65, 0.9, 0.65, 0], [0.18, 0.9, 0.18, 0]], ט: [0.9, [0.1, 1, 0.1, 0.1, 0.72, 0.1, 0.8, 0.2, 0.8, 0.9, 0.46, 0.9, 0.46, 0.69]], י: [0.34, [0, 0.9, 0.24, 0.9, 0.24, 0.5]],
  כ: [0.6, [0, 0.9, 0.5, 0.9, 0.5, 0.2, 0.42, 0.1, 0, 0.1]], ך: [0.68, [0, 0.9, 0.58, 0.9, 0.58, -0.2]], ל: [0.65, [0.1, 1.2, 0.1, 0.9, 0.55, 0.9, 0.55, 0.34, 0.43, 0.15, 0.2, 0.09]], מ: [0.8, [0, 0.9, 0.18, 0.9], [0.18, 1, 0.18, 0], [0.18, 0.82, 0.4, 0.9, 0.7, 0.9, 0.7, 0.1, 0.46, 0.1]], ם: [0.72, [0, 0.9, 0.62, 0.9, 0.62, 0.1, 0.15, 0.1, 0.15, 0.9]],
  נ: [0.46, [0.08, 0.9, 0.36, 0.9, 0.36, 0.2, 0.29, 0.1, 0, 0.1]], ן: [0.35, [0, 0.9, 0.25, 0.9, 0.25, -0.2]], ס: [0.79, [0, 0.9, 0.79, 0.9], [0.17, 0.9, 0.24, 0.1, 0.55, 0.1, 0.61, 0.2, 0.69, 0.95]], ע: [0.74, '~', [0.09, 1.1, 0.27, 0.05], [0, 0.1, 0.5, 0.1, 0.57, 0.22, 0.65, 1.1]], פ: [0.74, [0, 0.1, 0.57, 0.1, 0.64, 0.18, 0.64, 0.9, 0.1, 0.9, 0.1, 0.53, 0.3, 0.53]], ף: [0.7, [0.6, -0.2, 0.6, 0.9, 0.1, 0.9, 0.1, 0.53, 0.31, 0.53]],
  צ: [0.8, '~', [0.04, 1.1, 0.76, 0.02], [0, 0.1, 0.8, 0.1], [0.75, 1.1, 0.58, 0.47]], ץ: [0.68, [0, 0.9, 0.18, 0.9, 0.18, -0.2], [0.58, 1, 0.58, 0.62, 0.18, 0.24]], ק: [0.7, [0, 0.9, 0.6, 0.9, 0.6, 0.34, 0.5, 0.15, 0.31, 0.09], [0.1, 0.55, 0.1, -0.2]], ר: [0.6, [0, 0.9, 0.42, 0.9, 0.5, 0.8, 0.5, 0]], ש: [1, '~', [0.09, 1.1, 0.3, 0], [0.56, 1.1, 0.44, 0.48], [0.24, 0.1, 0.5, 0.1, 0.68, 0.24, 0.76, 0.42, 0.91, 1.1]], ת: [0.71, [0.04, 0.9, 0.61, 0.9, 0.61, 0], [0.18, 0.9, 0.18, 0.1, 0, 0.1]],
  '-': [0.42, [0, 0.5, 0.42, 0.5]], '׳': [0.2, [0.12, 1.2, 0.08, 0.78]], '״': [0.52, [0.12, 1.2, 0.08, 0.78], [0.44, 1.2, 0.4, 0.78]], '.': [0.2, [0, 0.1, 0.2, 0.1]],
}; G["'"] = G['׳']; G['"'] = G['״']; G['–'] = G['־'] = G['-'];
const LATIN = (h) => `700 ${h / 0.716}px Arimo, "Heebo Variable", sans-serif`, ARABIC = (h) => `700 ${h * 1.24}px "Noto Sans Arabic", "Noto Naskh Arabic", sans-serif`, SIGHT = 0.13; // extra air between Latin letters: the face already brings some of the 0.3 h
/** A Hebrew line as it is read: letters right to left, numbers and foreign words inside it left to right. */
export function pieces(s) { const out = []; for (const m of s.matchAll(/([0-9A-Za-z][0-9A-Za-z.,/]*)|([^])/gu)) out.push(m[1] ? { ltr: m[1] } : { ch: m[2] }); return out; }

/* One measuring canvas for the whole app. */
let ruler = null; const pen = () => (ruler ??= document.createElement('canvas').getContext('2d'));
const spread = (c, s) => { let w = 0; for (const ch of s) w += c.measureText(ch).width + SIGHT * 100; return (w - SIGHT * 100) / 100; };
function width(s, lang) {
  const c = pen(); if (lang === 'ar') { c.font = ARABIC(100); return c.measureText(s).width / 100; } c.font = LATIN(100); if (lang === 'en') return spread(c, s);
  let w = 0; for (const p of pieces(s)) w += p.ch === ' ' ? 0.7 : p.ch && G[p.ch] ? G[p.ch][0] + 0.3 : spread(c, p.ltr ?? p.ch) + 0.3; return Math.max(0, w - 0.3);
}
/** Draw a line centred on x with its letters standing on y; h is the letter height in pixels. */
function write(c, s, lang, x, y, h, ink, squeeze = 1) {
  c.save(); c.translate(x, y); c.scale(squeeze, 1); c.fillStyle = c.strokeStyle = ink; c.textBaseline = 'alphabetic'; const w = width(s, lang) * h;
  if (lang === 'ar') { c.font = ARABIC(h); c.direction = 'rtl'; c.textAlign = 'center'; c.fillText(s, 0, 0); c.restore(); return; }
  c.font = LATIN(h); c.direction = 'ltr'; c.textAlign = 'left'; const latin = (t, at) => { for (const ch of t) { c.fillText(ch, at, 0); at += c.measureText(ch).width + SIGHT * h; } };
  if (lang === 'en') { latin(s, -w / 2); c.restore(); return; }
  c.lineWidth = T * h; c.lineJoin = 'miter'; c.miterLimit = 3; c.lineCap = 'butt'; let at = w / 2; for (const p of pieces(s)) {
    if (p.ch === ' ') { at -= 0.7 * h; continue; } const g = p.ch && G[p.ch]; if (!g) { const t = p.ltr ?? ({ '(': ')', ')': '(' }[p.ch] ?? p.ch), n = spreadPx(c, t, h); latin(t, at - n); at -= n + 0.3 * h; continue; }
    const x0 = at - g[0] * h; c.save(); if (g[1] === '~') { c.beginPath(); c.rect(x0 - h * 0.1, -h, (g[0] + 0.2) * h, h); c.clip(); } for (const q of g.slice(g[1] === '~' ? 2 : 1)) { c.beginPath(); for (let i = 0; i < q.length; i += 2) c.lineTo(x0 + q[i] * h, -q[i + 1] * h); c.stroke(); } c.restore(); at = x0 - 0.3 * h;
  } c.restore();
}
const spreadPx = (c, s, h) => { let w = 0; for (const ch of s) w += c.measureText(ch).width + SIGHT * h; return w - SIGHT * h; };

/* ---- Parts ---- */
/** Road class from its number, as the manual colours it; a motorway is known from the map. */
export const shieldInk = (ref, motorways) => (motorways?.has(ref) ? INK.blue : ref.length < 3 ? INK.red : ref.length === 3 ? INK.green : INK.black);
function shield(c, ref, cx, cy, h, ink) {
  const [w, t] = SHIELD; c.fillStyle = '#fff'; c.beginPath(); c.roundRect(cx - (w / 2) * h, cy - (t / 2) * h, w * h, t * h, 0.4 * h); c.fill(); c.fillStyle = ink; c.beginPath(); c.roundRect(cx - 1.575 * h, cy - 1.11 * h, 3.15 * h, 2.22 * h, 0.28 * h); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); for (const [x, y] of [[-1.2, -0.765], [0, -0.915], [1.2, -0.765], [1.375, 0], [1.2, 0.765], [0, 0.915], [-1.2, 0.765], [-1.375, 0]]) c.lineTo(cx + x * h, cy + y * h); c.closePath(); c.fill(); write(c, ref, 'en', cx, cy + 0.5 * h, h, ink, ref.length > 3 ? 0.62 : ref.length > 2 ? 0.92 : 1);
}
/** The manual's arrow, tip at the front: a = 0 points right, in radians clockwise. len in h. */
function pointer(c, cx, cy, a, h, ink, len = 3.1) {
  const s = len / 3.1, H = h * (s < 1 ? Math.sqrt(s) : 1), L = len * h; c.save(); c.translate(cx, cy); c.rotate(a); c.fillStyle = ink; c.beginPath(); for (const [x, y] of [[L / 2, 0], [L / 2 - 1.36 * H, -1.1 * H], [L / 2 - 1.24 * H, -0.42 * H], [-L / 2, -0.32 * H], [-L / 2, 0.32 * H], [L / 2 - 1.24 * H, 0.42 * H], [L / 2 - 1.36 * H, 1.1 * H]]) c.lineTo(x, y); c.closePath(); c.fill(); c.lineJoin = 'round'; c.lineWidth = 0.1 * h; c.strokeStyle = ink; c.stroke(); c.restore();
}
function symbol(c, kind, cx, cy, h) {
  const s = SYMBOL * h; c.fillStyle = '#fff'; c.beginPath(); c.roundRect(cx - s / 2, cy - s / 2, s, s, 0.2 * h); c.fill(); c.fillStyle = INK.black; c.save(); c.translate(cx, cy); c.scale(s / 24, s / 24);
  if (kind === 'airport') { c.rotate(Math.PI / 4); c.fill(new Path2D('M0-10c1 0 1.6 1.600 1.600 3.400V-2.400L10 3v2.300L1.600 2.800V7L4 8.800V10.400L0 9.300-4 10.400V8.800L-1.600 7V2.800L-10 5.300V3L-1.600-2.400V-6.600C-1.600-8.400-1-10 0-10Z')); } else { c.fillStyle = INK.red; c.fillRect(-3, -9, 6, 18); c.fillRect(-9, -3, 18, 6); } c.restore();
}
function frame(c, x, y, w, t, h, fill, ink) { c.fillStyle = fill; c.fillRect(x * h, y * h, w * h, t * h); c.strokeStyle = ink; c.lineWidth = LINE * h; c.beginPath(); c.roundRect((x + MARGIN + LINE / 2) * h, (y + MARGIN + LINE / 2) * h, (w - EDGE * 2 + LINE) * h, (t - EDGE * 2 + LINE) * h, 0.5 * h); c.stroke(); }

/* ---- Whole signs ---- */
/** All the lines of a sign's destinations: Hebrew from the top, then Arabic and Latin with the nearest line to the Hebrew one first, as the manual stacks them. */
export const lines = (to) => [...to.map((q) => [q.he, 'he']), ...to.toReversed().filter((q) => q.ar).map((q) => [q.ar, 'ar']), ...to.toReversed().filter((q) => q.en).map((q) => [q.en, 'en'])];
const stack = (n) => n + (n - 1) * LEAD;
/** Measure a sign. spec: { kind: 'exit' | 'ahead' | 'gore', to: [{ he, ar, en }], ref: [], air, med, side, flat, blue, lanes, pitch }; flat: a turn at a junction rather than a ramp, so the arrow lies level. Returns its size in h and how to draw it. */
export function plan(spec, measure = width) {
  if (spec.kind === 'gore') return { w: 7.6, t: 11.2, fill: INK.yellow };
  const fill = spec.blue ? INK.blue : INK.green; if (spec.kind === 'exit') {
    const rows = lines(spec.to), text = Math.max(0, ...rows.map(([s, l]) => measure(s, l))), refs = spec.ref.length, syms = (spec.air ? 1 : 0) + (spec.med ? 1 : 0), side = Math.max(ARROW, refs ? SHIELD[0] : 0), tall = ARROW + refs * (SHIELD[1] + GAP) + syms * (SYMBOL + GAP);
    return { w: EDGE * 2 + GAP + side + (rows.length ? GAP + text + PAD : GAP), t: EDGE * 2 + Math.max(rows.length ? stack(rows.length) + 2 * PAD : 0, tall + 2 * GAP), rows, text, side, fill };
  }
  const cols = spec.to.map((q) => ({ rows: lines([q]), w: Math.max(0, ...lines([q]).map(([s, l]) => measure(s, l))) })), text = cols.reduce((a, q) => a + q.w, 0) + 2 * Math.max(0, cols.length - 1), n = spec.lanes ?? 1, pitch = spec.pitch ?? 6.2, deep = Math.max(0, ...cols.map((q) => q.rows.length));
  return { w: EDGE * 2 + Math.max(text + 2 * PAD, (n - 1) * pitch + 2 * (GAP + 1.15), n === 1 && spec.ref.length ? 2 * (GAP * 2 + SHIELD[0] + 1.1) : 0), t: EDGE * 2 + PAD + (deep ? stack(deep) + GAP : 0) + SHIELD[1] + GAP, cols, text, n, pitch, deep, fill };
}
/** Draw a sign on a canvas that fits it exactly; h is the letter height in pixels. */
export function draw(cv, spec, h, p = plan(spec)) {
  cv.width = Math.round(p.w * h); cv.height = Math.round(p.t * h); const c = cv.getContext('2d'), W = p.w;
  if (spec.kind === 'gore') { frame(c, 0, 0, p.w, p.t, h, p.fill, INK.black); [['יציאה', 'he'], ['خروج', 'ar'], ['EXIT', 'en']].forEach(([s, l], i) => write(c, s, l, (W / 2) * h, (EDGE + PAD + 1 + i * (1 + LEAD)) * h, h, INK.black)); pointer(c, (W / 2) * h, (p.t - EDGE - GAP - ARROW / 2) * h, spec.side < 0 ? (-3 * Math.PI) / 4 : -Math.PI / 4, h, INK.black); return p; }
  frame(c, 0, 0, p.w, p.t, h, p.fill, '#fff');
  if (spec.kind === 'exit') {
    const right = spec.side >= 0, sx = right ? W - EDGE - GAP - p.side / 2 : EDGE + GAP + p.side / 2, tx = right ? EDGE + PAD + p.text / 2 : W - EDGE - PAD - p.text / 2, top = (p.t - stack(p.rows.length)) / 2; p.rows.forEach(([s, l], i) => write(c, s, l, tx * h, (top + 1 + i * (1 + LEAD)) * h, h, '#fff'));
    let y = EDGE + GAP; pointer(c, sx * h, (y + ARROW / 2) * h, spec.flat ? (right ? 0 : Math.PI) : right ? -Math.PI / 4 : (-3 * Math.PI) / 4, h, '#fff'); y += ARROW + GAP; for (const r of spec.ref) { shield(c, r, sx * h, (y + SHIELD[1] / 2) * h, h, shieldInk(r, spec.motorways)); y += SHIELD[1] + GAP; } for (const k of [spec.air && 'airport', spec.med && 'hospital'].filter(Boolean)) { symbol(c, k, sx * h, (y + SYMBOL / 2) * h, h); y += SYMBOL + GAP; } return p;
  }
  let x = (W + p.text) / 2; for (const q of p.cols) { q.rows.forEach(([s, l], i) => write(c, s, l, (x - q.w / 2) * h, (EDGE + PAD + 1 + i * (1 + LEAD)) * h, h, '#fff')); x -= q.w + 2; } const y = (p.t - EDGE - GAP - SHIELD[1] / 2) * h, a0 = W / 2 - ((p.n - 1) * p.pitch) / 2, r = spec.ref[0];
  for (let i = 0; i < p.n; i++) { pointer(c, (a0 + i * p.pitch) * h, y, Math.PI / 2, h, '#fff', 2.3); if (r && i) shield(c, r, (a0 + (i - 0.5) * p.pitch) * h, y, h, shieldInk(r, spec.motorways)); } if (r && p.n === 1) shield(c, r, (W / 2 - 1.1 - GAP - SHIELD[0] / 2) * h, y, h, shieldInk(r, spec.motorways)); return p;
}
/** The blue name plate of a street, with the side it lies on. Size in units of h, then the drawing. */
export function plateSize(q, measure = width) { const rows = [[q.he, 'he', 1], [q.ar, 'ar', 0.72], [q.en, 'en', 0.62]].filter((r) => r[0]), text = Math.max(...rows.map(([s, l, k]) => measure(s, l) * k)), deep = rows.reduce((a, r) => a + r[2] + 0.5, -0.5); return { rows, text, deep, w: text + 5.4, t: Math.max(deep, 1.9) + 1.7 }; }
export function namePlate(cv, q, side, h) {
  const { rows, text, deep, w, t } = plateSize(q); cv.width = Math.round(w * h); cv.height = Math.round(t * h); const c = cv.getContext('2d'), ax = side < 0 ? 2 : w - 2, tx = side < 0 ? w - 0.9 - text / 2 : 0.9 + text / 2;
  c.fillStyle = '#fff'; c.beginPath(); c.roundRect(0, 0, cv.width, cv.height, 0.5 * h); c.fill(); c.fillStyle = INK.blue; c.beginPath(); c.roundRect(0.14 * h, 0.14 * h, cv.width - 0.28 * h, cv.height - 0.28 * h, 0.4 * h); c.fill(); let y = (t - deep) / 2; for (const [s, l, k] of rows) { y += k; write(c, s, l, tx * h, y * h, k * h, '#fff'); y += 0.5; } pointer(c, ax * h, (t / 2) * h, side < 0 ? Math.PI : 0, h, '#fff', 2.3); 
}
