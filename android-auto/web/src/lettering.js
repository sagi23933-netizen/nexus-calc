import * as THREE from 'three';
/* Emblem and lettering traced from photographs of the car. x to the right, y down; letters are 1 unit high. */
function ribbon(p, w) { // outline of a stroke with mitred corners
  const L = [], R = []; p.forEach(([x, y], i) => {
    const a = p[i - 1] ?? [2 * x - p[i + 1][0], 2 * y - p[i + 1][1]], b = p[i + 1] ?? [2 * x - a[0], 2 * y - a[1]], u = Math.hypot(x - a[0], y - a[1]), v = Math.hypot(b[0] - x, b[1] - y), n1 = [-(y - a[1]) / u, (x - a[0]) / u], n2 = [-(b[1] - y) / v, (b[0] - x) / v], m = [n1[0] + n2[0], n1[1] + n2[1]], k = w / (m[0] ** 2 + m[1] ** 2 || 1);
    L.push([x + m[0] * k, y + m[1] * k]); R.unshift([x - m[0] * k, y - m[1] * k]);
  }); return [...L, ...R];
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], arc = (cx, cy, rx, ry, a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const t = ((a + ((b - a) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
const T = 0.185;
const GLYPH = {
  Z: [[[0, 0], [1.03, 0], [1.03, 0.04], [0.33, 1 - T], [1.03, 1 - T], [1.03, 1], [0, 1], [0, 0.95], [0.71, T], [0, T]]],
  E: [[[0, 0], [0.9, 0], [0.9, T], [0.22, T], [0.22, 0.415], [0.88, 0.415], [0.88, 0.585], [0.22, 0.585], [0.22, 1 - T], [0.9, 1 - T], [0.9, 1], [0, 1]]],
  K: [rect(0, 0, 0.18, 1), [[0.27, 0.5], [0.86, 0], [1.1, 0], [0.5, 0.5], [1.06, 1], [0.82, 1]]],
  R: [rect(0, 0, 0.18, 1), ribbon([[0.18, 0.0925], [0.72, 0.0925], ...arc(0.74, 0.335, 0.245, 0.243, -80, 90, 12), [0.5, 0.578]], T), [[0.33, 0.49], [0.62, 0.49], [1.09, 0.95], [1.09, 1], [0.86, 1]]],
  7: [[[0, 0.03], [0.57, 0.03], [0.57, 0.13], [0.21, 1], [0.05, 1], [0.38, 0.19], [0, 0.19]]],
  G: [ribbon(arc(0.42, 0.5, 0.345, 0.425, -33, -322, 30), 0.155), rect(0.4, 0.565, 0.77, 0.715), rect(0.62, 0.7, 0.77, 0.95)],
  T: [rect(0, 0.02, 0.68, 0.18), rect(0.26, 0.15, 0.42, 1)],
};
/** Left edge of each letter, in letter heights, as measured. */
export const WORD = { ZEEKR: [['Z', 0], ['E', 1.62], ['E', 3.16], ['K', 4.65], ['R', 6.18]], '7GT': [['7', 0], ['G', 0.57], ['T', 1.42]] }, WIDTH = { ZEEKR: 7.27, '7GT': 2.1 };
export const EMBLEM = [rect(0, 0, 1, 0.074), rect(0, 0.07, 0.086, 0.915), rect(0.918, 0.07, 1, 0.915), rect(0, 0.91, 1, 1), ribbon([[0.381, 0.07], [0.381, 0.355], [0.627, 0.605], [0.627, 0.915]], 0.084)];
const polys = (word) => WORD[word].flatMap(([g, x]) => GLYPH[g].map((p) => p.map(([a, b]) => [a + x, b])));
export function paintWord(c, word, x, y, h) { for (const p of polys(word)) { c.beginPath(); p.forEach(([a, b], i) => (i ? c.lineTo(x + a * h, y + b * h) : c.moveTo(x + a * h, y + b * h))); c.fill(); } }
/** Raised metal letters, centred on the origin and facing +z. */
export function metal(list, sx, sy, w, depth, bevel) {
  const shapes = list.map((p) => { const q = p.map(([a, b]) => new THREE.Vector2((a - w / 2) * sx, (0.5 - b) * sy)); return new THREE.Shape(THREE.ShapeUtils.isClockWise(q) ? q.reverse() : q); });
  return new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 });
}
export const wordGeometry = (word, h, depth = 0.002) => metal(polys(word), h, h, WIDTH[word], depth, h * 0.02);
