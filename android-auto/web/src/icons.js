/** Manoeuvre arrows on a 24-unit square; the same drawing serves the screen and the signs in the 3D world. */
const PATH = { straight: 'M12 21V5M6.5 10.2 12 4.6l5.5 5.6', turn: 'M7 21v-8.5A3.5 3.5 0 0 1 10.500 9H18M13.400 4.200 18.300 9l-4.900 4.800', bear: 'M8 21v-5.400a4 4 0 0 1 1.200-2.850L17 5M10.600 4.700h6.700v6.700', sharp: 'M7 21V5.800L16.800 15.600M17 8.800v7H10', uturn: 'M17 21V9.500a4.500 4.500 0 0 0-9 0v8M3.800 13.600 8 17.800l4.200-4.200', pin: 'M12 21.500C7.400 16 5.500 12.900 5.500 9.700a6.500 6.500 0 0 1 13 0c0 3.200-1.900 6.300-6.500 11.800ZM12 7.400a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Z' };
const cache = new Map();
/** SVG path data for a manoeuvre. */
export function arrow({ icon, side, turn }) {
  if (icon !== 'round') return { d: PATH[icon] ?? PATH.straight, flip: side === 'left' };
  const a = Math.round((((turn % 360) + 360) % 360) / 15) * 15, k = a; if (!cache.has(k)) { const t = (a * Math.PI) / 180, P = (r, o = 0) => { const q = t + o; return `${(12 + Math.sin(q) * r).toFixed(2)} ${(10.5 - Math.cos(q) * r).toFixed(2)}`; }; cache.set(k, `M12 22v-7.500M12 14.500a4 4 0 1 1 .01 0M${P(4)}L${P(9.300)}M${P(6.600, 0.42)}L${P(9.300)}L${P(6.600, -0.42)}`); }
  return { d: cache.get(k), flip: false };
}
export function svg(m, size = '1em') { const a = arrow(m); return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${a.flip ? ' style="transform:scaleX(-1)"' : ''}><path d="${a.d}"/></svg>`; }
/** The same arrow without the empty space around it, so that it stands exactly on the lines of the screen; its height is set by the style sheet. */
const EDGE = { straight: [5.15, 18.85], turn: [5.65, 19.65], bear: [6.65, 18.65], sharp: [5.65, 18.35], uturn: [2.45, 18.35] };
export function tight(m) { const a = arrow(m), [x, r] = EDGE[m.icon] ?? [2, 22]; return `<svg viewBox="${x} 2.8 ${(r - x).toFixed(2)} 19.6" fill="none" stroke="currentColor" stroke-width="2.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${a.flip ? ' style="transform:scaleX(-1)"' : ''}><path d="${a.d}"/></svg>`; }
export function paint(c, m, x, y, size) { const a = arrow(m); c.save(); c.translate(x, y); c.scale((size / 24) * (a.flip ? -1 : 1), size / 24); c.translate(-12, -12); c.lineWidth = 2.7; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(a.d)); c.restore(); }
