import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, curve, lerp, seenSpin, smooth } from './util.js';
import { lighter } from './assets.js';
import RIM from './rim.json';
import { EMBLEM, metal, paintWord, wordGeometry } from './lettering.js';

/* Zeekr 7GT. Every number below was measured on photographs of the car (side, front, rear), scaled by its
   2900 mm wheelbase and 1910 mm width. Metres; the car faces -Z, its right side is +X, wheels touch y = 0. */
export const HERO = { L: 4.817, W: 1.91, H: 1.456, axF: -1.45, axR: 1.45, wr: 0.355, tw: 0.245, track: 0.822 };
const AX = 1.45, H = Math.PI / 2;

/* Centre-line profile of nose and tail (height -> z), widest half-width per height, and the roof line (z -> height). */
const nose = curve([[0.17, -2.1], [0.205, -2.2], [0.235, -2.306], [0.256, -2.322], [0.268, -2.305], [0.282, -2.262], [0.32, -2.25], [0.45, -2.268], [0.55, -2.262], [0.6, -2.262], [0.655, -2.282], [0.7, -2.28], [0.735, -2.266], [0.79, -2.22]]);
const tail = curve([[0.17, 2.1], [0.26, 2.22], [0.3, 2.3], [0.325, 2.4], [0.34, 2.468], [0.352, 2.47], [0.366, 2.446], [0.395, 2.452], [0.425, 2.482], [0.5, 2.492], [0.57, 2.486], [0.6, 2.482], [0.63, 2.462], [0.67, 2.436], [0.72, 2.436], [0.8, 2.455], [0.885, 2.475], [0.93, 2.432], [0.965, 2.39], [0.985, 2.38], [1.0, 2.396], [1.03, 2.415], [1.06, 2.432], [1.092, 2.444]]);
const widthAt = curve([[0.17, 0.85], [0.22, 0.89], [0.28, 0.912], [0.36, 0.928], [0.5, 0.938], [0.6, 0.947], [0.72, 0.954], [0.82, 0.952], [0.87, 0.938], [0.92, 0.905], [0.97, 0.852], [1.02, 0.792], [1.06, 0.762], [1.1, 0.745], [1.16, 0.715]]);
function halfWidth(y, z) {
  const w = widthAt(y), q = (z - 0.1) / 1.02, door = clamp(1 - q * q) ** 0.6, yc = 0.565 - 0.13 * q * q, scoop = y > yc ? smooth(0.80, yc, y) ** 1.3 : smooth(0.335, yc, y) ** 1.15, r = Math.hypot((Math.abs(z) - 1.45) / 0.452, (y - 0.355) / 0.466), flare = y > 0.2 ? 0.011 * smooth(1.16, 1.05, r) : 0, haunch = smooth(0.8, 1.55, z);
  return w - door * 0.034 * scoop + flare + haunch * 0.046 * Math.exp(-(((y - 1.0) / 0.068) ** 2)) - 0.075 * smooth(0.52, 0.24, y) * smooth(1.75, 2.2, z);
}
const shoulder = curve([[-2.28, 0.748], [-2.15, 0.757], [-2.0, 0.79], [-1.85, 0.838], [-1.7, 0.88], [-1.5, 0.921], [-1.3, 0.953], [-1.1, 0.985], [-0.95, 1.01], [-0.6, 1.016], [0, 1.027], [0.5, 1.045], [0.9, 1.06], [1.1, 1.083], [1.2, 1.102], [1.5, 1.143], [1.62, 1.15], [1.75, 1.125], [1.9, 1.065], [2.03, 1.036], [2.15, 1.05], [2.3, 1.074], [2.45, 1.092]]);
const floorLine = curve([[-2.3, 0.215], [-2.0, 0.205], [-1.05, 0.18], [1.05, 0.18], [1.9, 0.225], [2.2, 0.27], [2.46, 0.325]]);
const roof = curve([[-2.28, 0.748], [-2.19, 0.778], [-2.09, 0.828], [-1.98, 0.874], [-1.88, 0.913], [-1.77, 0.944], [-1.67, 0.966], [-1.57, 0.981], [-1.46, 0.992], [-1.25, 1.008], [-1.14, 1.014], [-1.1, 1.024], [-1.04, 1.05], [-0.94, 1.106], [-0.84, 1.16], [-0.73, 1.214], [-0.63, 1.263], [-0.52, 1.312], [-0.42, 1.35], [-0.31, 1.38], [-0.2, 1.399], [0, 1.416], [0.3, 1.43], [0.6, 1.433], [1.0, 1.424], [1.4, 1.396], [1.68, 1.356], [1.76, 1.325], [1.84, 1.288], [2.09, 1.196], [2.28, 1.118], [2.36, 1.09], [2.444, 1.094]]);
const cantY = curve([[-0.92, 1.014], [-0.85, 1.07], [-0.7, 1.16], [-0.5, 1.268], [-0.3, 1.35], [-0.1, 1.388], [0.1, 1.402], [0.5, 1.409], [1.0, 1.394], [1.4, 1.362], [1.6, 1.332], [1.74, 1.28], [1.86, 1.205], [2.0, 1.13], [2.12, 1.075]]);
const cantX = curve([[1.0, 0.77], [1.1, 0.735], [1.2, 0.69], [1.3, 0.64], [1.36, 0.595], [1.415, 0.53]]);

const B = 64, KC = 38, S = 136, NF = 2.3, DF = 0.62, DR = 0.66, PHI = 1.08, N = 2 * B + S, ROWS = 84;
/** Point on the outline of the body at loop position i (0 = nose, N = tail) and height y. */
function outline(i, y, out) {
  const zf = nose(y), zr = tail(y); let x, z; const zs = zf + DF * (1 - Math.cos(PHI) ** (2 / NF)), ze = zr - DR * (1 - Math.cos(PHI) ** (2 / NF));
  if (i <= B) { const p = (i / B) * PHI; x = Math.sin(p) ** (2 / NF); z = zf + DF * (1 - Math.cos(p) ** (2 / NF)); }
  else if (i >= B + S) { const p = ((N - i) / B) * PHI; x = Math.sin(p) ** (2 / NF); z = zr - DR * (1 - Math.cos(p) ** (2 / NF)); }
  else { const t = (i - B) / S; z = lerp(zs, ze, t); const c = z < zf + DF ? (zf + DF - z) / DF : z > zr - DR ? (z - zr + DR) / DR : 0; x = (1 - clamp(c) ** NF) ** (1 / NF); }
  x *= halfWidth(y, z); if (z > 2.2) z -= 0.034 * smooth(0.37, 0.33, x) * smooth(0.368, 0.385, y) * smooth(0.572, 0.555, y); // plate recess
  return out.set(x, y, z);
}
const loopZ = (i) => { const v = new THREE.Vector3(); return outline(i, i < N / 2 ? 0.75 : 1.05, v).z; };

function surfaces() {
  const v = new THREE.Vector3(), edge = [], top = [], low = [];
  for (let i = 0; i <= N; i++) { const z = loopZ(i); edge.push(outline(i, shoulder(z), v).clone()); }
  // Openings that are really cut into the bumpers: lower grille, corner intakes and the diffuser.
  const carve = (p) => {
    const ax = Math.abs(p.x), { y } = p;
    if (p.z < -1.7) {
      const lim = lerp(0.74, 0.55, smooth(0.25, 0.385, y)), g = smooth(0.394, 0.378, y) * smooth(0.262, 0.28, y) * smooth(lim + 0.012, lim - 0.012, ax); p.z += 0.042 * g * (ax < 0.1 ? 0.75 : 1);
      const a = lerp(0.865, 0.806, smooth(0.3, 0.5, y)), b = lerp(0.915, 0.868, smooth(0.3, 0.52, y)), i = smooth(a - 0.008, a + 0.012, ax) * smooth(b + 0.008, b - 0.01, ax) * smooth(0.30, 0.34, y) * smooth(0.542, 0.522, y); p.x -= Math.sign(p.x) * 0.05 * i; p.z += 0.03 * i;
    } else if (p.z > 1.9) { const top = lerp(0.372, 0.41, smooth(0.3, 0.4, ax)), d = smooth(0.79, 0.755, ax); p.z -= 0.022 * d * smooth(top + 0.006, top - 0.01, y) * smooth(0.35, 0.37, y) + 0.05 * d * smooth(0.335, 0.27, y); p.z += 0.014 * smooth(0.395, 0.43, y) * smooth(0.575, 0.55, y) * smooth(0.37, 0.4, ax) * smooth(0.82, 0.76, ax); }
    return p;
  };
  // Flanks, nose and tail: the outline at each height between floor and shoulder.
  for (let r = 0; r <= ROWS; r++) for (let i = 0; i <= N; i++) { const y = r === ROWS ? edge[i].y : lerp(floorLine(loopZ(i)), edge[i].y, r / ROWS); r === ROWS ? low.push(edge[i].clone()) : low.push(carve(outline(i, y, v).clone())); }
  // Bonnet, glasshouse and deck: one cross line per station, from the shoulder over the roof edge to the centre.
  const o0 = edge[0].z - edge[B].z, o1 = edge[N].z - edge[B + S].z, offs = curve([[edge[B].z, o0], [-1.5, -0.27], [-0.9, -0.2], [-0.5, -0.15], [-0.1, -0.1], [0.3, -0.03], [1.0, 0], [1.6, 0.1], [1.9, 0.24], [edge[B + S].z, o1]]);
  const row = (j) => {
    const E = edge[B + j], off = offs(E.z), zc = E.z + off, yt = roof(zc), cab = smooth(-0.97, -0.84, E.z) * smooth(2.14, 1.96, E.z), yc = Math.max(cantY(clamp(E.z, -0.92, 2.12)), E.y + 0.002), xc = Math.min(cantX(yc), E.x * 0.97), pts = [];
    for (let k = 0; k <= B; k++) {
      const r = k / B, hx = E.x * r, hy = E.y + (yt - E.y) * (1 - r ** 2.7) + (0.006 * smooth(0.455, 0.425, hx) + 0.006 * smooth(0.64, 0.56, hx)) * smooth(-1.05, -1.25, E.z) * smooth(edge[B].z, edge[B].z + 0.4, E.z); let cx, cy;
      if (k <= KC) { const q = k / KC; cx = xc * q; cy = yc + (yt - yc) * (1 - q ** 2.5); } else { const t = (k - KC) / (B - KC); cx = lerp(xc, E.x, t) + 0.016 * 4 * t * (1 - t) * smooth(0, 0.15, yc - E.y); cy = lerp(yc, E.y, t); }
      const x = lerp(hx, cx, cab), y = lerp(hy, cy, cab); pts.push(new THREE.Vector3(x, y, E.z + off * (1 - (x / E.x) ** 2.5)));
    }
    for (let n = 0; n < 4; n++) { const c = pts.map((p) => p.clone()); for (let k = KC - 3; k <= KC + 3; k++) pts[k].copy(c[k - 1]).add(c[k + 1]).multiplyScalar(0.25).addScaledVector(c[k], 0.5); }
    pts[B].copy(E); return pts;
  };
  const first = row(0), last = row(S), d0 = first.map((p, k) => edge[k].clone().sub(p)), d1 = last.map((p, k) => edge[N - k].clone().sub(p));
  for (let j = 0; j <= S; j++) { const p = row(j), a = smooth(0.16, 0, j / S), b = smooth(0.94, 1, j / S); for (let k = 0; k <= B; k++) top.push(p[k].addScaledVector(d0[k], a).addScaledVector(d1[k], b)); }
  const grid = (pts, w, h, flip) => { const P = [], I = []; for (const m of [1, -1]) { const base = P.length / 3; for (const p of pts) P.push(p.x * m, p.y, p.z); for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const a = base + r * (w + 1) + c, b = a + 1, e = a + w + 1, f = e + 1; (m > 0) !== flip ? I.push(a, e, b, b, e, f) : I.push(a, b, e, b, f, e); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; };
  const lg = grid(low, N, ROWS, false), tg = grid(top, B, S, false), nl = lg.attributes.position.count;
  // Smooth normals across every join, so reflections run on uninterrupted.
  const all = mergeVertices(mergeGeometries([lg, tg]), 2e-4); all.computeVertexNormals(); void nl; return all;
}

/* ---- Surface detail, drawn in photo coordinates ---- */
const AT = 2048, VIEW = { side: [0, 0, 2048, 640, -2.4, 0.05, 4.75, 1.484], front: [0, 640, 1024, 768, -1, 0, 2, 1.5], rear: [1024, 640, 1024, 768, -1, 0, 2, 1.5], top: [0, 1408, 2048, 430, -2.4, 0, 4.9, 1.029] };
function detailMaps() {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = AT; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, AT, AT); g.globalCompositeOperation = 'lighter'; g.lineJoin = g.lineCap = 'round'; return [c, g]; };
  const [mc, mat] = mk(), [lc, lit] = mk();
  const view = (name, fn) => { const [px, py, w, h, x0, y0, sx, sy] = VIEW[name]; for (const g of [mat, lit]) { g.save(); g.beginPath(); g.rect(px, py, w, h); g.clip(); g.translate(px, py + h); g.scale(w / sx, -h / sy); g.translate(-x0, -y0); } fn(); mat.restore(); lit.restore(); };
  const path = (g, p, close) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  const soft = (p, n = 5) => { const q = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); q.push([f(0), f(1)]); } } q.push(p[p.length - 1]); return q; };
  const fill = (g, c, p) => { g.fillStyle = c; path(g, p, true); g.fill(); }, line = (g, c, w, p, s = true) => { g.strokeStyle = c; g.lineWidth = w; path(g, s ? soft(p) : p); g.stroke(); }, rr = (g, c, w, x, y, a, b, r) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.roundRect(x, y, a, b, r); g.stroke(); };
  const GL = '#f00', GAP = '#0f0', TRIM = '#00f', BAR = '#f00', LOW = '#0f0', SIL = '#00f', gap = 0.0055;
  const both = (p) => [p, p.map(([x, y]) => [-x, y])];

  view('side', () => {
    const dlo = [[-0.88, 1.013], [-0.7, 1.1], [-0.6, 1.165], [-0.5, 1.235], [-0.4, 1.283], [-0.3, 1.32], [-0.2, 1.345], [-0.1, 1.362], [0.1, 1.382], [0.3, 1.392], [0.5, 1.395], [0.7, 1.392], [0.9, 1.38], [1.05, 1.36], [1.2, 1.325], [1.35, 1.278], [1.5, 1.215], [1.6, 1.18], [1.7, 1.155], [1.85, 1.145]], belt = [[1.56, 1.152], [1.2, 1.103], [1.0, 1.075], [0.9, 1.061], [0.5, 1.045], [0, 1.028], [-0.5, 1.018], [-0.88, 1.013]];
    fill(mat, TRIM, [...soft(dlo), ...belt]); fill(mat, '#005000', [...soft(dlo), ...belt]);
    fill(mat, GL, [...soft([[-0.6, 1.155], [-0.5, 1.205], [-0.3, 1.293], [-0.1, 1.339], [0.1, 1.36], [0.205, 1.364]]), [0.13, 1.036], [-0.58, 1.021]]);
    fill(mat, GL, [...soft([[0.318, 1.366], [0.5, 1.371], [0.7, 1.366], [0.9, 1.354], [1.05, 1.333], [1.2, 1.298], [1.35, 1.249], [1.5, 1.189], [1.575, 1.158]]), [1.2, 1.108], [1.0, 1.08], [0.6, 1.053], [0.29, 1.044]]);
    line(mat, GAP, 0.006, [[0.975, 1.345], [1.05, 1.235], [1.17, 1.1]]); line(lit, '#000030', 0.005, [[-0.88, 1.012], [-0.5, 1.017], [0, 1.027], [0.5, 1.044], [0.9, 1.06], [1.1, 1.084], [1.2, 1.103], [1.4, 1.13], [1.57, 1.155]]);
    line(mat, GAP, gap, [[-0.905, 1.012], [-0.935, 0.94], [-0.95, 0.86], [-0.952, 0.7], [-0.945, 0.45], [-0.94, 0.27]]); line(mat, GAP, gap, [[0.215, 1.036], [0.195, 0.98], [0.175, 0.9], [0.17, 0.8], [0.168, 0.55], [0.16, 0.39], [0.155, 0.27]]);
    line(mat, GAP, gap, [[1.195, 1.1], [1.225, 1.04], [1.25, 1.0], [1.26, 0.93], [1.265, 0.8], [1.26, 0.7], [1.2, 0.56], [1.1, 0.42], [1.04, 0.3]]); line(mat, GAP, gap, [[-0.94, 0.268], [1.04, 0.268]], false);
    line(mat, GAP, gap, [[-2.12, 0.772], [-1.9, 0.785], [-1.69, 0.8]]); line(mat, GAP, gap, [[-1.3, 0.82], [-0.95, 0.828]]); line(mat, GAP, 0.004, [[-1.06, 0.69], [-0.95, 0.69]]); line(lit, SIL, 0.006, [[-1.062, 0.722], [-1.02, 0.717]]);
    rr(mat, GAP, 0.0045, 1.432, 0.862, 0.245, 0.148, 0.05); rr(mat, GAP, 0.0045, -0.145, 0.853, 0.22, 0.039, 0.014); rr(mat, GAP, 0.0045, 0.885, 0.888, 0.21, 0.041, 0.014);
    line(mat, GAP, gap, [[1.72, 0.77], [1.8, 0.858], [1.89, 0.957]]); line(mat, GAP, gap, [[1.86, 0.635], [2.0, 0.652], [2.07, 0.645], [2.2, 0.565], [2.4, 0.602]]); line(mat, GAP, gap, [[1.92, 1.1], [1.99, 1.02], [2.04, 0.955]]);
    fill(mat, TRIM, [[-2.4, 0.735], [-1.98, 0.735], [-1.75, 0.74], [-1.68, 0.7], [-1.84, 0.688], [-1.95, 0.66], [-2.05, 0.61], [-2.13, 0.608], [-2.4, 0.64]]);
    fill(mat, TRIM, [[1.88, 0.975], [2.05, 1.0], [2.4, 1.02], [2.4, 0.975], [2.05, 0.965]]); line(lit, '#000070', 0.005, [[2.0, 0.967], [2.3, 0.974]], false);
    for (const c of [-AX, AX]) { mat.strokeStyle = '#003a00'; mat.lineWidth = 0.045; mat.beginPath(); mat.ellipse(c, 0.355, 0.452, 0.466, 0, 0, Math.PI); mat.stroke(); mat.strokeStyle = '#008000'; mat.lineWidth = 0.006; mat.beginPath(); mat.ellipse(c, 0.355, 0.474, 0.487, 0, 0, Math.PI); mat.stroke(); }
    fill(mat, '#006000', [[-1.1, 0.05], [1.1, 0.05], [1.1, 0.235], [-1.1, 0.235]]); fill(mat, '#006000', [[1.85, 0.3], [2.3, 0.4], [2.5, 0.34], [2.5, 0.05], [1.85, 0.05]]); line(lit, SIL, 0.004, [[-2.24, 0.256], [-2.0, 0.252], [-1.86, 0.249]], false);
    line(mat, '#0c0', 0.008, [[1.885, 0.522], [1.888, 0.525]], false); line(mat, '#0c0', 0.008, [[-1.885, 0.535], [-1.882, 0.538]], false);
  });
  view('front', () => {
    fill(mat, TRIM, [[-1, 0.79], [-0.7, 0.772], [0, 0.757], [0.7, 0.772], [1, 0.79], [1, 0.66], [0.55, 0.62], [0, 0.622], [-0.55, 0.62], [-1, 0.66]]);
    for (const s of [1, -1]) {
      const m = (p) => p.map(([x, y]) => [x * s, y]);
      line(mat, GAP, gap, m([[0, 0.757], [0.3, 0.759], [0.55, 0.765], [0.7, 0.772], [0.95, 0.793]])); fill(lit, BAR, m([[0.098, 0.6555], [0.329, 0.6555], [0.329, 0.639], [0.112, 0.639]])); line(lit, BAR, 0.0165, m([[0.336, 0.6465], [0.5, 0.647], [0.6, 0.6495], [0.75, 0.6555], [0.85, 0.664], [0.925, 0.673]]));
      fill(mat, GL, m([[0.55, 0.638], [0.6, 0.612], [0.66, 0.6], [0.74, 0.597], [0.82, 0.6], [0.86, 0.617], [0.9, 0.652], [0.75, 0.644]])); line(lit, '#000080', 0.003, m([[0.55, 0.624], [0.6, 0.606], [0.66, 0.596], [0.74, 0.593], [0.82, 0.597], [0.865, 0.615]]));
      for (let i = 0; i < 3; i++) { const x = 0.628 + i * 0.067; lit.fillStyle = LOW; lit.beginPath(); lit.roundRect(Math.min(x * s, (x + 0.052) * s), 0.609 + i * 0.0015, 0.052, 0.024, 0.006); lit.fill(); }
      fill(mat, GAP, m(soft([[0.868, 0.515], [0.85, 0.532], [0.806, 0.534], [0.81, 0.47], [0.83, 0.41], [0.865, 0.355], [0.9, 0.3], [0.89, 0.41], [0.868, 0.515]]))); line(lit, '#000060', 0.004, m([[0.806, 0.53], [0.812, 0.46], [0.832, 0.405], [0.9, 0.3]]));
      fill(mat, '#00a800', m([[0, 0.385], [0.545, 0.385], [0.61, 0.362], [0.69, 0.3], [0.76, 0.246], [0.6, 0.234], [0, 0.224]])); line(mat, '#00c000', 0.005, m([[0, 0.392], [0.545, 0.392], [0.62, 0.368], [0.7, 0.3], [0.77, 0.246]])); line(mat, GAP, 0.006, m([[0.1, 0.382], [0.1, 0.23]]), false); rr(mat, GAP, 0.006, s > 0 ? 0.11 : -0.505, 0.238, 0.395, 0.13, 0.02); line(mat, GAP, 0.006, m([[0.11, 0.303], [0.5, 0.303]]), false);
      line(lit, SIL, 0.005, m([[0.925, 0.243], [0.75, 0.231], [0.5, 0.222], [0, 0.216]])); line(mat, GAP, gap, m([[0.95, 0.56], [0.9, 0.51], [0.87, 0.53], [0.8, 0.543], [0.3, 0.536]]));
      line(mat, '#0c0', 0.008, m([[0.692, 0.495], [0.694, 0.497]]), false);
    }
    line(mat, GAP, 0.004, [[-0.105, 0.625], [-0.062, 0.668], [0.062, 0.668], [0.105, 0.625]], false); line(lit, '#000040', 0.003, [[-0.045, 0.660], [0, 0.650], [0.045, 0.660]], false); mat.fillStyle = GAP; mat.beginPath(); mat.arc(0, 0.642, 0.005, 0, 7); mat.fill(); rr(mat, GAP, 0.004, -0.588, 0.452, 0.068, 0.046, 0.012);
  });
  view('rear', () => {
    for (const s of [1, -1]) {
      const m = (p) => p.map(([x, y]) => [x * s, y]);
      fill(mat, TRIM, m([[0, 1.1], [0.5, 1.088], [0.7, 1.045], [0.82, 1.0], [0.64, 0.985], [0.5, 0.96], [0.25, 0.945], [0, 0.935]]));
      fill(lit, '#500000', m([[0.090, 1.0375], [0.333, 1.0375], [0.333, 1.0175], [0.104, 1.0175]])); line(lit, '#500000', 0.02, m([[0.337, 1.0275], [0.5, 1.0255], [0.6, 1.0215], [0.7, 1.0125], [0.785, 0.9995]])); fill(lit, '#b00000', m([[0.097, 1.0322], [0.330, 1.0322], [0.330, 1.0228], [0.103, 1.0228]])); line(lit, '#b00000', 0.0095, m([[0.337, 1.0275], [0.5, 1.0255], [0.6, 1.0215], [0.7, 1.0125], [0.785, 0.9995]]));
      line(lit, LOW, 0.015, m([[0.108, 0.988], [0.325, 0.988]]), false); line(lit, LOW, 0.013, m([[0.34, 0.988], [0.45, 0.985], [0.55, 0.977]])); line(lit, '#000050', 0.003, m([[0.1, 1.0], [0.33, 1.0], [0.55, 0.998], [0.8, 0.988]]));
      line(mat, GAP, gap, m([[0.812, 1.0], [0.832, 0.88], [0.822, 0.79], [0.785, 0.712], [0.74, 0.676], [0.6, 0.663], [0.4, 0.657], [0, 0.656]]));
      line(mat, GAP, 0.007, m([[0.9, 0.36], [0.88, 0.47], [0.835, 0.552], [0.79, 0.567], [0.6, 0.577], [0.36, 0.581], [0, 0.581]])); line(lit, '#000080', 0.0035, m([[0.79, 0.553], [0.55, 0.556], [0.385, 0.559]]), false); line(lit, '#000050', 0.003, m([[0.78, 0.522], [0.62, 0.53], [0.385, 0.535]]), false); rr(mat, '#0a0', 0.004, s > 0 ? 0.385 : -0.79, 0.528, 0.405, 0.034, 0.006);
      fill(mat, '#006800', m([[0, 0.372], [0.3, 0.379], [0.39, 0.416], [0.6, 0.41], [0.735, 0.402], [0.765, 0.36], [0.77, 0.245], [0.9, 0.2], [0, 0.1]])); line(mat, GAP, 0.007, m([[0, 0.369], [0.3, 0.376], [0.39, 0.416], [0.6, 0.41], [0.735, 0.402], [0.768, 0.36], [0.775, 0.245]])); line(lit, '#000048', 0.004, m([[0, 0.3], [0.5, 0.302], [0.7, 0.295], [0.75, 0.27]])); line(lit, '#006000', 0.022, m([[0.69, 0.376], [0.49, 0.385]]), false);
      for (const [x, y] of [[0.73, 0.463], [0.39, 0.468]]) { mat.strokeStyle = GAP; mat.lineWidth = 0.003; mat.beginPath(); mat.arc(x * s, y, 0.011, 0, 7); mat.stroke(); }
    }
    line(mat, GAP, 0.004, [[-0.108, 1.005], [-0.082, 1.046], [0.082, 1.046], [0.108, 1.005], [0.1, 0.945], [-0.1, 0.945], [-0.108, 1.005]], false); mat.fillStyle = GAP; mat.beginPath(); mat.arc(0, 1.02, 0.009, 0, 7); mat.fill(); fill(mat, GAP, [[-0.045, 0.578], [-0.02, 0.552], [0.02, 0.552], [0.045, 0.578]]);
  });
  view('top', () => { // z along, distance from the centre line across
    fill(mat, TRIM, [[-1.12, 0], [-1.1, 0.35], [-0.99, 0.62], [-0.92, 0.72], [-0.6, 0.655], [-0.3, 0.585], [0, 0.545], [0.5, 0.53], [1.55, 0.53], [1.72, 0.58], [1.9, 0.645], [2.08, 0.66], [2.2, 0.55], [2.24, 0.3], [2.25, 0]]);
    fill(mat, GL, [[-1.07, 0], [-1.05, 0.35], [-0.95, 0.6], [-0.89, 0.665], [-0.6, 0.605], [-0.36, 0.54], [-0.33, 0.4], [-0.36, 0.14], [-0.44, 0.12], [-0.44, 0]]);
    fill(mat, GL, [[-0.2, 0], [-0.2, 0.46], [1.5, 0.46], [1.5, 0]]); fill(mat, GL, [[1.8, 0], [1.8, 0.5], [1.95, 0.6], [2.06, 0.58], [2.16, 0.45], [2.2, 0.25], [2.21, 0]]);
    line(mat, GAP, 0.007, [[-0.25, 0], [-0.25, 0.5]], false); line(mat, GAP, 0.006, [[0.66, 0], [0.66, 0.46]], false); line(mat, GAP, 0.006, [[1.55, 0], [1.56, 0.5]], false); line(mat, '#0c0', 0.012, [[-1.13, 0], [-1.11, 0.35], [-1.0, 0.63], [-0.94, 0.73]]);
    line(mat, GAP, 0.014, [[-1.09, 0.02], [-1.02, 0.5]], false); line(mat, GAP, 0.014, [[-1.075, 0.0], [-1.03, 0.3]], false); line(lit, LOW, 0.009, [[1.79, 0], [1.79, 0.17]], false);
  });
  return [mc, lc].map((c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; });
}
const at = ([px, py, w, h, x0, y0, sx, sy], a, b) => `(vec2(${px.toFixed(1)},${(AT - py - h).toFixed(1)})+clamp(vec2((${a}-(${x0.toFixed(3)}))/${sx.toFixed(4)},(${b}-(${y0.toFixed(3)}))/${sy.toFixed(4)}),.002,.998)*vec2(${w.toFixed(1)},${h.toFixed(1)}))/${AT.toFixed(1)}`;

function bodyMaterial(u, glass = false) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x06080c, metalness: 0, roughness: 0.42, specularIntensity: 0.3, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.1, side: THREE.DoubleSide });
  if (glass) Object.assign(m, { transparent: true, side: THREE.FrontSide, depthWrite: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO,vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position; vON=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO,vON; uniform sampler2D uMat,uLit; uniform vec3 uTail,uBrake,uDrl,uHead; uniform vec2 uInd; uniform samplerCube uCube; uniform float uLive,uCap; vec3 dM,dL; vec2 dH; float hz(vec3 m){ return -m.g*.0011-m.b*(1.-m.r)*.0002; }
      void detail(){ vec3 n=abs(normalize(vON)); float ax=abs(vO.x);
        vec2 us=${at(VIEW.side, '(vO.z/(1.+max(0.,.93-ax)*.047))', 'vO.y')}, uf=${at(VIEW.front, '(-vO.x)', 'vO.y')}, ur=${at(VIEW.rear, 'vO.x', 'vO.y')}, ut=${at(VIEW.top, 'vO.z', 'ax')}; vec2 ue=vO.z<0.?uf:ur;
        vec3 ms=texture2D(uMat,us).rgb, me=texture2D(uMat,ue).rgb, mt=texture2D(uMat,ut).rgb, ls=texture2D(uLit,us).rgb, le=texture2D(uLit,ue).rgb, lt=texture2D(uLit,ut).rgb;
        vec3 hs=vec3(hz(ms),hz(me),hz(mt)), hx=dFdx(hs), hy=dFdy(hs); bool end=n.z*1.0>n.x&&n.y<.80, upper=n.y>.55&&!(n.x>.40&&vO.y>1.02)||(vO.y>1.10&&n.x<.62&&n.z>.15&&!(vO.z<.8&&n.x>.5)); if(vO.y<.80&&vO.z<0.) upper=false; if(vO.y<1.085&&vO.z>2.12) upper=false;
        dH=upper?vec2(hx.z,hy.z):end&&abs(vO.z)>1.6?vec2(hx.y,hy.y):vec2(hx.x,hy.x); if(upper){ dM=mt; dL=lt; } else if(end&&abs(vO.z)>1.6){ dM=me; dL=le; } else { dM=ms; dL=ls; } if(!upper&&abs(vO.z)>1.75) dL.rg=le.rg; if(vO.y>1.36&&n.y>.8&&vO.z>-.28) { dM.g=max(dM.g,0.); dM.b=dM.r; dM.r*=.45; } }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q=vec2(abs(vO.z)-${AX},vO.y-.355); if(abs(vO.x)>.50&&length(q/vec2(.430,.444))<1.) discard; }
      detail(); ${glass ? 'if(dM.r<.5) discard;' : 'if(dM.r>=.5&&vO.y>.985) discard;'} float glassy=dM.r, gap=smoothstep(.45,.75,dM.g), dull=smoothstep(.1,.4,dM.g)*(1.-glassy), trim=dM.b*(1.-glassy), sil=dL.b;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.004,.006,.008),glassy); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.002),trim); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0035),dull); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0008),gap); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.56,.58),sil); diffuseColor.rgb=mix(diffuseColor.rgb,vL0(),0.);`.replace('diffuseColor.rgb=mix(diffuseColor.rgb,vL0(),0.);', ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.06,glassy),.62,max(gap,dull));')
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
      { // Shut lines and edges are bevelled: perturb both the paint and the lacquer normal by the drawn relief.
        vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec3 gr=sign(dt)*(dH.x*r1+dH.y*r2); float lim=length(gr), cap=.9*abs(dt); if(lim>cap) gr*=cap/lim; vec3 bn=normalize(abs(dt)*normal-gr); normal=bn; clearcoatNormal=bn; }`)
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(/clearcoatRadiance \+= getIBLRadiance\([^;]*;/, (q) => `{ vec3 env_=vec3(0.); ${q.replace('clearcoatRadiance +=', 'env_ =')} vec3 rv=inverseTransformDirection(reflect(-geometryViewDir,geometryClearcoatNormal),viewMatrix); clearcoatRadiance+=mix(env_,min(textureCube(uCube,vec3(-rv.x,rv.yz)).rgb,vec3(uCap)),uLive); }`))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.9,sil);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-.9*max(gap,dull*.9);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float nose=step(vO.z,0.), sg=step(0.,vO.x), blink=mix(uInd.x,uInd.y,sg)*smoothstep(.30,.34,abs(vO.x)); float gone=max(uInd.x,uInd.y)>.01?1.-mix(uInd.x,uInd.y,sg)*0.:1.;
        vec3 bar=mix(uTail*vec3(1.,dL.r,dL.r*dL.r),uDrl,nose); bar=mix(bar,vec3(7.,2.3,.08),blink); totalEmissiveRadiance+=bar*dL.r*gone+mix(uBrake,uHead,nose)*dL.g; }`);
  };
  if (glass) { const was = m.onBeforeCompile; m.onBeforeCompile = (sh) => { was(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float pane=(vO.z>.25)?.84:.50; diffuseColor.a=clamp(pane+dot(outgoingLight,vec3(.6)),0.,1.);\n#include <opaque_fragment>'); }; }
  m.customProgramCacheKey = () => `hero${glass}`; return m;
}

/* ---- Wheels: spokes traced from the photo ---- */
const HOLES = [[[-0.0917, 0.2383], [-0.0697, 0.2503], [-0.033, 0.2597], [0.0017, 0.2617], [0.0083, 0.213], [0.0137, 0.163], [0.0057, 0.125], [-0.0017, 0.0997], [-0.0063, 0.0763], [-0.017, 0.0763], [-0.0237, 0.1023], [-0.043, 0.1183], [-0.0597, 0.1397], [-0.0743, 0.1797]], [[0.085, 0.249], [0.1163, 0.2397], [0.1457, 0.2243], [0.127, 0.173], [0.1083, 0.133], [0.0777, 0.097], [0.037, 0.065], [0.0283, 0.0697], [0.0297, 0.113], [0.037, 0.163], [0.0523, 0.1997]]];
function dish(g) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const r = Math.hypot(P.getX(i), P.getY(i)); P.setZ(i, P.getZ(i) - 0.030 * (1 - smooth(0.05, 0.27, r)) - 0.008 * smooth(0.25, 0.276, r)); } g.computeVertexNormals(); return g; }
/* The rim as the eye has it at speed: the same outline, smeared along the turn. One picture of the face, sampled several times round. */
function rimPicture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const q = c.getContext('2d'), K = 256 / 0.28; q.translate(256, 256); q.scale(K, -K);
  const path = (p) => { q.beginPath(); p.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath(); q.fill(); };
  q.fillStyle = '#0b0c0e'; q.beginPath(); q.arc(0, 0, 0.2765, 0, Math.PI * 2); q.fill(); q.globalCompositeOperation = 'destination-out'; for (const h of HOLES) for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5, co = Math.cos(a), s = Math.sin(a); path(h.map(([x, y]) => [x * co - y * s, x * s + y * co])); }
  q.globalCompositeOperation = 'source-over'; q.fillStyle = '#d3d7db'; for (const p of RIM) path(p); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/* Lettering that runs round the sidewall, as raised rubber. */
function sidewall() { const c = document.createElement('canvas'); c.width = 2048; c.height = 96; const q = c.getContext('2d'); q.fillStyle = '#000'; q.fillRect(0, 0, 2048, 96); q.fillStyle = '#fff'; q.textBaseline = 'middle'; q.font = '800 62px "Heebo Variable", sans-serif'; q.letterSpacing = '10px'; q.fillText('255/45 R20', 60, 50); q.font = '600 34px "Heebo Variable", sans-serif'; q.letterSpacing = '5px'; q.fillText('105W  XL   RADIAL  TUBELESS', 640, 50); q.fillText('EV   OUTSIDE   M+S', 1420, 50); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
/** Tread blocks, sidewall lettering and the dust of the road, all in the rubber itself. */
function rubberMaterial(R) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0d0d0e, roughness: 0.86 }), word = { value: sidewall() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBlur = R.uBlur; sh.uniforms.uWord = word; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform float uBlur; uniform sampler2D uWord; float gTread;
      float slot(float x,float w){ float a=max(fwidth(x),.001); x=abs(fract(x)-.5); return (1.-smoothstep(w-a*.5,w+a*.5,x))*(1.-smoothstep(.35,1.,a)); }`)
      .replace('#include <color_fragment>', `float wr=length(vW.xy), wa=atan(vW.y,vW.x)/6.2831853, wz=abs(vW.z), face=smoothstep(.3425,.3465,wr);
      float sh1=slot(wa*62.+vW.z*5.5*sign(vW.z),.13)*step(.060,wz), sh2=slot(wa*62.+.5+vW.z*9.,.07)*step(.020,wz)*step(wz,.055), sh3=slot(wa*124.,.05)*step(wz,.0155); gTread=max(sh1,max(sh2*.85,sh3*.6))*face;
      float soft=mix(gTread,face*.20,uBlur), dust=.5+.5*sin(wa*6.2831853*2.+1.7*sin(wa*6.2831853*3.)), film=face*(.55+.75*dust);
      vec3 rub=diffuseColor.rgb*(1.+film*1.9)+vec3(.010,.009,.007)*film; rub*=1.-.86*soft;
      float tv=(wr-.2955)/.036; if(vW.z>0.&&tv>0.&&tv<1.){ float ink=texture2D(uWord,vec2(-wa*2.,tv)).r; rub+=vec3(.060)*ink*(1.-uBlur*.8); } rub*=1.+.35*(1.-face)*smoothstep(.0016,.0004,abs(wr-.2925))+.5*(1.-face)*smoothstep(.0016,.0004,abs(wr-.3345));
      diffuseColor.rgb=rub;`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float h=-gTread*.0035*(1.-uBlur); vec3 px=dFdx(vViewPosition), py=dFdy(vViewPosition); vec3 r1=cross(py,normal), r2=cross(normal,px); float det=dot(px,r1); vec3 gr=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); normal=normalize(abs(det)*normal+gr); }`);
  }; return m;
}
function smearMaterial(R) {
  const m = new THREE.MeshStandardMaterial({ map: (R.picture ??= rimPicture()), metalness: 0.35, roughness: 0.34, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => { sh.uniforms.uArc = R.uArc; sh.uniforms.uFade = R.uFade; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uArc,uFade;').replace('#include <map_fragment>', `vec4 acc=vec4(0.); vec2 c0=vMapUv-.5; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<12;i++){ float a=uArc*((float(i)+j)/12.-.5), c=cos(a), s=sin(a); vec4 t=texture2D(map,vec2(c0.x*c-c0.y*s,c0.x*s+c0.y*c)+.5); acc+=vec4(t.rgb*t.a,t.a); } acc/=12.; diffuseColor=vec4(acc.rgb/max(acc.a,.001),acc.a*uFade);`); }; return m;
}
function wheel(R) {
  const g = new THREE.Group(), fixed = new THREE.Group(), add = (to, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const rubber = rubberMaterial(R), nave = new THREE.MeshPhysicalMaterial({ color: 0x08090a, roughness: 0.35, metalness: 0.5, clearcoat: 0.6 }), dark = new THREE.MeshPhysicalMaterial({ color: 0x08090a, roughness: 0.35, metalness: 0.5, clearcoat: 0.6 }), cut = new THREE.MeshStandardMaterial({ color: 0xdfe2e5, metalness: 0.35, roughness: 0.3 }), barrel = new THREE.MeshStandardMaterial({ color: 0x111214, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }), steel = new THREE.MeshStandardMaterial({ color: 0x9a9da1, metalness: 0.55, roughness: 0.4 }), cal = new THREE.MeshStandardMaterial({ color: 0xa9acb0, metalness: 0.4, roughness: 0.4 });
  const w = HERO.tw / 2, V = (r, y) => new THREE.Vector2(r, y); // outboard face at +y before rotation
  const tyre = new THREE.LatheGeometry([V(0.276, -w + 0.02), V(0.29, -w + 0.004), V(0.315, -w - 0.004), V(0.338, -w + 0.006), V(0.349, -w + 0.022), V(0.3545, -w + 0.045), ...[-0.06, -0.055, -0.02, -0.015, 0.015, 0.02, 0.055, 0.06].flatMap((y, i) => (i % 2 ? [V(0.348, y - 0.0005), V(0.355, y + 0.0005)] : [V(0.355, y - 0.0005), V(0.348, y + 0.0005)])), V(0.3545, w - 0.045), V(0.349, w - 0.022), V(0.338, w - 0.006), V(0.315, w + 0.004), V(0.29, w - 0.004), V(0.276, w - 0.02)], 72).rotateX(H); add(g, tyre, rubber).castShadow = true;
  add(g, new THREE.LatheGeometry([V(0.277, w - 0.015), V(0.277, w - 0.022), V(0.268, w - 0.03), V(0.255, 0), V(0.25, -w + 0.02)], 72).rotateX(H), barrel);
  const disc = new THREE.Shape(); disc.absarc(0, 0, 0.2765, 0, Math.PI * 2); for (const h of HOLES) for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5, c = Math.cos(a), s = Math.sin(a), q = new THREE.Path(h.map(([x, y]) => V(x * c - y * s, x * s + y * c))); disc.holes.push(q); }
  const opt = (d, b) => ({ depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.7, bevelOffset: -b * 0.7, bevelSegments: 2, curveSegments: 72 }); add(g, dish(new THREE.ExtrudeGeometry(disc, opt(0.03, 0.006))).translate(0, 0, w - 0.05), dark);
  add(g, dish(new THREE.ExtrudeGeometry(RIM.map((p) => new THREE.Shape(p.map(([x, y]) => V(x, y)))), { ...opt(0.006, 0.0016), bevelOffset: 0.0004 })).translate(0, 0, w - 0.0165), cut);
  const hub = w - 0.05; add(g, new THREE.CylinderGeometry(0.031, 0.033, 0.03, 32).rotateX(H), nave, 0, 0, hub + 0.008); for (let k = 0; k < 5; k++) { const a = (k * 2 * Math.PI) / 5 + 1.78; add(g, new THREE.CylinderGeometry(0.0095, 0.0095, 0.022, 6).rotateX(H), steel, Math.cos(a) * 0.055, Math.sin(a) * 0.055, hub + 0.006); }
  const lc = document.createElement('canvas'); lc.width = 128; lc.height = 32; const lg = lc.getContext('2d'); lg.fillStyle = '#dfe3e7'; lg.font = '700 24px "Heebo Variable", sans-serif'; lg.textAlign = 'center'; lg.textBaseline = 'middle'; lg.letterSpacing = '4px'; paintWord(lg, 'ZEEKR', 9, 8, 15); const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; add(g, new THREE.PlaneGeometry(0.042, 0.0105), new THREE.MeshStandardMaterial({ map: lt, transparent: true, metalness: 0.6, roughness: 0.3 }), 0, 0, hub + 0.0245);
  add(fixed, new THREE.CylinderGeometry(0.19, 0.19, 0.026, 56).rotateX(H), steel, 0, 0, 0.0); add(fixed, new THREE.CylinderGeometry(0.085, 0.085, 0.05, 32).rotateX(H), dark, 0, 0, 0.012); const cs = new THREE.Shape(); cs.absarc(0, 0, 0.215, -0.42, 0.42); cs.absarc(0, 0, 0.13, 0.42, -0.42, true); add(fixed, new THREE.ExtrudeGeometry(cs, { depth: 0.07, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }).rotateZ(Math.PI - 0.1), cal, 0, 0, -0.03);
  // The smeared face: drawn in place of the sharp one once the spokes can no longer be followed.
  const P = [], U = [], I = []; for (let i = 0; i <= 6; i++) for (let k = 0; k <= 48; k++) { const r = 0.034 + (0.2765 - 0.034) * (i / 6), a = (k / 48) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r; P.push(x, y, 0); U.push(0.5 + x / 0.56, 0.5 + y / 0.56); if (i && k) { const q = i * 49 + k; I.push(q - 50, q - 1, q - 49, q - 49, q - 1, q); } }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sg.setIndex(I); const smear = add(g, dish(sg).translate(0, 0, w - 0.0075), smearMaterial(R)); smear.visible = false; smear.renderOrder = 1;
  compact(g); compact(fixed); return { g, fixed, main: [rubber, dark, cut], smear, sharp: g.children.filter((m) => m.material === dark || m.material === cut) };
}

/** Join what shares a material: one draw call instead of many, same picture. */
function compact(group) {
  const by = new Map(), list = group.children.filter((m) => m.isMesh && !Array.isArray(m.material) && !m.material.map && !m.children.length && m.renderOrder === 0 && m.layers.mask === 1);
  for (const m of list) { const k = `${m.material.uuid}${m.castShadow}`; by.has(k) ? by.get(k).push(m) : by.set(k, [m]); }
  for (const l of by.values()) if (l.length > 1) {
    const g = mergeGeometries(l.map((m) => { m.updateMatrix(); const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal']) g.setAttribute(a, new THREE.BufferAttribute(Float32Array.from(m.geometry.attributes[a].array), 3)); g.setIndex(m.geometry.index ? Array.from(m.geometry.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i)); return g.applyMatrix4(m.matrix); }));
    const one = new THREE.Mesh(g, l[0].material); one.castShadow = l[0].castShadow; group.add(one); for (const m of l) { group.remove(m); m.geometry.dispose(); }
  }
}

function label(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function plateTexture(text) {
  return label(1024, 300, (c, w, h) => {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (text) { c.fillStyle = '#0a0b0c'; c.fillRect(0, 0, w, h); c.fillStyle = '#f2b705'; c.beginPath(); c.roundRect(12, 38, w - 24, 224, 18); c.fill(); c.fillStyle = '#1b3f94'; c.fillRect(20, 46, 96, 208); c.fillStyle = '#fff'; c.font = '700 44px sans-serif'; c.fillText('IL', 68, 214); c.fillStyle = '#101010'; c.font = '700 176px "Heebo Variable", sans-serif'; c.fillText(text, 566, 160, 840); return; }
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#15191d'); g.addColorStop(1, '#0b0e11'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#e8eaec'; paintWord(c, 'ZEEKR', 118, 112, 75); paintWord(c, '7GT', 737, 112, 75);
  });
}

export function buildHero() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const col = () => ({ value: new THREE.Color(0, 0, 0) }), [tm, tl] = detailMaps(), u = { uMat: { value: tm }, uLit: { value: tl }, uTail: col(), uBrake: col(), uDrl: col(), uHead: col(), uInd: { value: new THREE.Vector2() }, uCube: { value: null }, uLive: { value: 0 }, uCap: { value: 3 } };
  const skin = new THREE.Mesh(surfaces(), bodyMaterial(u)); skin.castShadow = true; body.add(skin); let lod, ghost;
  { const g = skin.geometry, P = g.attributes.position, I = g.index.array, k = []; for (let i = 0; i < I.length; i += 3) if (P.getY(I[i]) > 0.99) k.push(I[i], I[i + 1], I[i + 2]); const w = new THREE.BufferGeometry(); w.setAttribute('position', P); w.setAttribute('normal', g.attributes.normal); w.setIndex(k); const pane = new THREE.Mesh(w, bodyMaterial(u, true)); pane.renderOrder = 1; body.add(pane);
    const lowSkin = lighter(g, 0.3), lowPane = lighter(w, 0.3); lod = (n) => { skin.geometry = n ? lowSkin : g; pane.geometry = n ? lowPane : w; }; ghost = new THREE.Mesh(lowSkin, skin.material); ghost.layers.set(1); body.add(ghost);
    // A shadow needs no creases: the light body casts it, in place of the fine one.
    skin.castShadow = false; const sg = new THREE.BufferGeometry(); sg.setAttribute('position', lowSkin.attributes.position); sg.setIndex(lowSkin.index); const shade = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); shade.castShadow = true; shade.onBeforeRender = () => sg.setDrawRange(0, 0); shade.onBeforeShadow = () => sg.setDrawRange(0, Infinity); body.add(shade); }
  const gloss = new THREE.MeshPhysicalMaterial({ color: 0x050607, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.15, side: THREE.DoubleSide }), satin = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 0.55, side: THREE.DoubleSide }), black = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 1, side: THREE.DoubleSide }), silver = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.25 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); body.add(m); return m; };
  // Floor and wheel housings.
  add(new THREE.BoxGeometry(1.1, 0.34, 3.8), black, 0, 0.45, 0); add(new THREE.BoxGeometry(1.7, 0.06, 1.98), black, 0, 0.215, 0);
  for (const s of [-1, 1]) for (const c of [-AX, AX]) {
    const arc = []; for (let i = 0; i <= 48; i++) { const a = lerp(-0.25, Math.PI + 0.25, i / 48), y = 0.355 + 0.442 * Math.sin(a), z = c + 0.428 * Math.cos(a), W = new THREE.Vector3(); let best = 1e9, x = 0.9; for (let k = B >> 1; k <= N - (B >> 1); k++) { outline(k, y, W); const d = Math.abs(W.z - z); if (d < best) { best = d; x = W.x; } } arc.push([x - 0.004, y, z]); }
    const P = [], I = []; arc.forEach(([x, y, z], i) => { P.push(x * s, y, z, 0.52 * s, y, z); if (i) { const a = i * 2; I.push(a - 2, a - 1, a, a, a - 1, a + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, black);
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc.map(([x, y, z]) => new THREE.Vector3(x * s, y, z))), 64, 0.007, 6), gloss); add(new THREE.CircleGeometry(0.44, 32, 0, Math.PI).rotateY(H), black, 0.52 * s, 0.355, c);
  }
  // Cabin: what you see through the windows.
  {
    const hide = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.75 }), soft = new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.85 }), R = (w, h, d, r = 0.05) => { const q = new THREE.Shape(), a = w / 2 - r, c = h / 2 - r; q.moveTo(-a, -c - r); q.absarc(a, -c, r, -H, 0); q.absarc(a, c, r, 0, H); q.absarc(-a, c, r, H, Math.PI); q.absarc(-a, -c, r, Math.PI, Math.PI * 1.5); return new THREE.ExtrudeGeometry(q, { depth: d - 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelOffset: -0.02, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -(d - 0.04) / 2); };
    for (const s of [-1, 1]) { const back = add(R(0.48, 0.66, 0.13, 0.12), hide, 0.37 * s, 0.86, 0.27); back.rotation.x = -0.34; const hr = add(R(0.27, 0.19, 0.11, 0.07), hide, 0.37 * s, 1.235, 0.375); hr.rotation.x = -0.2; add(R(0.5, 0.16, 0.5, 0.06), hide, 0.37 * s, 0.56, -0.02); const h2 = add(R(0.25, 0.13, 0.09, 0.05), hide, 0.38 * s, 1.17, 1.21); h2.rotation.x = -0.3; }
    const rb = add(R(1.0, 0.6, 0.14, 0.1), hide, 0, 0.84, 1.13); rb.rotation.x = -0.4; add(R(1.36, 0.2, 0.4, 0.07), soft, 0, 0.90, -0.74); add(R(0.38, 0.215, 0.025, 0.02), new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.1, emissive: 0x3b6ea8, emissiveIntensity: 0.25 }), 0, 1.0, -0.5); add(new THREE.BoxGeometry(1.5, 0.02, 2.6), black, 0, 0.5, 0.3); add(new THREE.BoxGeometry(1.1, 0.02, 1.0), black, 0, 0.98, 1.75);
    const rim = add(new THREE.TorusGeometry(0.175, 0.016, 10, 36), soft, -0.37, 0.96, -0.37); rim.rotation.x = -0.42; const hub = add(R(0.17, 0.1, 0.05, 0.04), soft, -0.37, 0.955, -0.39); hub.rotation.x = -0.42; for (const s of [-1, 1]) { const sp = add(new THREE.BoxGeometry(0.09, 0.03, 0.02), soft, -0.37 + s * 0.12, 0.957, -0.38); sp.rotation.x = -0.42; } add(R(0.25, 0.065, 0.04, 0.02), soft, 0, 1.265, -0.36);
  }
  // Roof rails: a slim fin that grows out of the roof and back into it.
  for (const s of [-1, 1]) {
    const top = curve([[-0.24, 1.35], [-0.17, 1.4], [-0.1, 1.427], [0.1, 1.449], [0.5, 1.464], [0.9, 1.459], [1.2, 1.442], [1.4, 1.413], [1.5, 1.38], [1.56, 1.335]]), P = [], I = [], n = 60, ring = 8;
    for (let i = 0; i <= n; i++) { const z = lerp(-0.24, 1.56, i / n), y = top(z), x = lerp(0.565, 0.55, smooth(0, 1.5, z)) - 0.02 * smooth(0.1, -0.24, z), hh = 0.045, t = 0.016; for (let k = 0; k < ring; k++) { const a = (k / ring) * 6.283, ca = Math.cos(a), sa = Math.sin(a); P.push(s * (x + Math.sign(ca) * Math.abs(ca) ** 0.7 * t), y - hh / 2 + Math.sign(sa) * Math.abs(sa) ** 0.7 * hh / 2, z); if (i < n) { const q = i * ring + k, r = i * ring + ((k + 1) % ring); I.push(q, r, q + ring, r, r + ring, q + ring); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, gloss).castShadow = true;
  }
  { // Roof spoiler: a thin blade, longer at both sides, with the two dark pods beneath it.
    const P = [], I = [], nx = 48, nz = 10, tip = (x) => lerp(1.765, 1.875, smooth(0.25, 0.36, Math.abs(x))) - 0.07 * smooth(0.5, 0.63, Math.abs(x)), yT = (x, z) => roof(Math.min(z, 1.68)) - (Math.max(0, z - 1.68)) * 0.16 - 0.026 * Math.abs(x / 0.6) ** 2.6;
    for (const under of [0, 1]) for (let i = 0; i <= nx; i++) { const x = lerp(-0.6, 0.6, i / nx), e = tip(x); for (let j = 0; j <= nz; j++) { const t = j / nz, z = lerp(1.5, e, t); P.push(x, yT(x, z) + 0.004 - under * lerp(0.06, 0.007, t ** 0.7), z); } }
    const c = (nx + 1) * (nz + 1); for (const k of [0, 1]) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = k * c + i * (nz + 1) + j, b = a + nz + 1; k ? I.push(a, b, a + 1, b, b + 1, a + 1) : I.push(a, a + 1, b, b, a + 1, b + 1); } for (let i = 0; i < nx; i++) { const a = i * (nz + 1) + nz, b = a + nz + 1; I.push(a, a + c, b, b, a + c, b + c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const sharp = g.toNonIndexed(); g.computeVertexNormals(); void sharp; add(g, gloss).castShadow = true;
    for (const s of [-1, 1]) { // wing housings: flat-faced, flush with the blade, tapering towards the middle
      const q = new THREE.Shape(); q.moveTo(0.268, 0.004); q.lineTo(0.60, -0.012); q.quadraticCurveTo(0.625, -0.02, 0.612, -0.045); q.quadraticCurveTo(0.59, -0.088, 0.545, -0.094); q.lineTo(0.36, -0.08); q.quadraticCurveTo(0.315, -0.076, 0.297, -0.05); q.closePath();
      const g = new THREE.ExtrudeGeometry(q, { depth: 0.24, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.01, bevelSegments: 3, curveSegments: 10 }); if (s < 0) { g.scale(-1, 1, 1); const I = g.attributes.position.array, N = g.attributes.normal.array; for (let i = 0; i < I.length; i += 9) for (let k = 0; k < 3; k++) { [I[i + k], I[i + 3 + k]] = [I[i + 3 + k], I[i + k]]; [N[i + k], N[i + 3 + k]] = [N[i + 3 + k], N[i + k]]; } }
      const Q = g.attributes.position; for (let i = 0; i < Q.count; i++) { const t = Q.getZ(i) / 0.24; Q.setY(i, Q.getY(i) * lerp(0.35, 1.3, clamp(t)) - 0.03 * t); } g.computeVertexNormals(); add(g, gloss, 0, 1.352, 1.585).castShadow = true;
    }
  }
  // Mirrors.
  for (const s of [-1, 1]) {
    const cap = new THREE.SphereGeometry(1, 40, 24), Q = cap.attributes.position; for (let i = 0; i < Q.count; i++) { const f = (v, e) => Math.sign(v) * Math.abs(v) ** e, x = f(Q.getX(i), 0.75), y = f(Q.getY(i), 0.72), z = f(Q.getZ(i), 0.8), out = x * s * 0.5 + 0.5; Q.setXYZ(i, x * 0.086, y * lerp(0.064, 0.034, out ** 1.4) - 0.012 * out ** 2 + 0.006 * (1 - out), Math.min(z, 0.62) * 0.1 * lerp(1, 0.8, out)); } cap.computeVertexNormals(); add(cap, gloss, 0.932 * s, 1.066, -0.68).castShadow = true;
    const face = new THREE.CircleGeometry(1, 40).scale(0.068, 0.044, 1); add(face, new THREE.MeshStandardMaterial({ color: 0xaab4be, metalness: 1, roughness: 0.03 }), 0.922 * s, 1.062, -0.6155); add(new THREE.BoxGeometry(0.045, 0.03, 0.06), satin, 0.905 * s, 0.996, -0.69);
    const arm = new THREE.BoxGeometry(0.17, 0.036, 0.12, 6, 1, 1), A = arm.attributes.position; for (let i = 0; i < A.count; i++) { const o = (A.getX(i) * s) / 0.17 + 0.5; A.setY(i, A.getY(i) * lerp(1.5, 0.75, o) + 0.008 * o); A.setZ(i, A.getZ(i) * lerp(1.35, 0.85, o)); } arm.computeVertexNormals(); add(arm, satin, 0.872 * s, 0.966, -0.70); add(new THREE.BoxGeometry(0.05, 0.005, 0.1), silver, 0.93 * s, 0.985, -0.70);
  }
  // Number plates, badges and lettering.
  const mats = { plate: new THREE.MeshStandardMaterial({ map: plateTexture(''), roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0 }) }; mats.plate.emissiveMap = mats.plate.map;
  for (const [y, z, r] of [[0.47, tail(0.47) - 0.03, 0], [0.476, nose(0.48) - 0.012, Math.PI]]) { const m = add(new THREE.BoxGeometry(0.515, 0.153, r ? 0.07 : 0.03), [satin, satin, satin, satin, mats.plate, satin], 0, y, z); m.rotation.y = r; }
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe8eaec, metalness: 0.55, roughness: 0.16, envMapIntensity: 1.3 }), v = new THREE.Vector3(), put = (g, x, y, z, fwd, up) => { const m = add(g, chrome, x, y, z), Z = fwd.normalize(), X = up.clone().cross(Z).normalize(); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z)); return m; }, V3 = (x, y, z) => new THREE.Vector3(x, y, z), slope = (z) => (roof(z + 0.04) - roof(z - 0.04)) / 0.08;
  { let best = 1e9; const q = [], find = (x, y) => { best = 1e9; const r = V3(0, 0, 0); for (let i = B + S; i <= N; i++) { outline(i, y, v); if (Math.abs(v.x - x) < best) { best = Math.abs(v.x - x); r.copy(v); } } return r; }; q.push(find(0.598, 0.831), find(0.64, 0.831), find(0.556, 0.831), find(0.598, 0.855)); const X = q[1].clone().sub(q[2]), Y = q[3].clone().sub(q[0]); put(wordGeometry('7GT', 0.039, 0.003), 0.598, 0.831, q[0].z, X.cross(Y), Y.normalize()); }
  const z1 = 2.192, k1 = slope(z1); put(wordGeometry('ZEEKR', 0.0368), 0, roof(z1) + 0.001, z1, V3(0, 1, -k1), V3(0, -k1, -1));
  const zl = -2.128, kl = slope(zl); put(metal(EMBLEM, 0.07, 0.077, 1, 0.003, 0.0008), 0, roof(zl), zl, V3(0, 1, -kl), V3(0, kl, 1));
  for (const s of [-1, 1]) { // upright blades that frame the rear window
    const P = [], I = [], n = 14, ring = [[0, 0.004], [0.085, 0.014], [0.09, 0.004], [0.08, -0.02], [0, -0.02]]; for (let i = 0; i <= n; i++) { const t = i / n, z = lerp(1.79, 2.085, t), x = lerp(0.535, 0.612, t ** 0.9), y = cantY(z) + lerp(0.03, 0.006, t); ring.forEach(([a, h]) => { const k = lerp(1, 0.55, t); P.push(s * (x + a * 0.75 * k), y + h - a * 0.42 * k, z - a * 0.55 * k); }); if (i) for (let k = 0; k < 5; k++) { const a = (i - 1) * 5 + k, b = (i - 1) * 5 + ((k + 1) % 5); s > 0 ? I.push(a, a + 5, b, b, a + 5, b + 5) : I.push(a, b, a + 5, b, b + 5, a + 5); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const f = g.toNonIndexed(); f.computeVertexNormals(); add(f, gloss);
  }
  // Wheels.
  const R = { uArc: { value: 0 }, uFade: { value: 0 }, uBlur: { value: 0 } }; let turned = 0; const wheels = []; for (const s of [-1, 1]) for (const [z, front] of [[-AX, true], [AX, false]]) { const piv = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group(), w = wheel(R); spin.add(w.g); face.add(spin, w.fixed); face.rotation.y = s * H; piv.position.set(s * HERO.track, HERO.wr, z); piv.add(face); root.add(piv); wheels.push({ piv, spin, front, side: s, main: w.main, smear: w.smear, sharp: w.sharp }); if (!front && s > 0) w.fixed.rotation.y = 0; }
  // Soft occlusion on the ground.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.5).rotateX(-H), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 v; void main(){ v=(uv*2.-1.)*vec2(1.25,2.75); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ vec2 d=max(abs(v)-vec2(.70,2.05),0.); float a=.86*pow(max(0.,1.-length(d)/.55),1.8); gl_FragColor=vec4(0.,0.,0.,a); }' })); contact.position.y = 0.016; contact.renderOrder = 2; root.add(contact);
  /** Roll on for dt at v m/s, front wheels steered by `steer` (right is positive). */
  const roll = (v, dt, steer) => {
    const w = Math.abs(v) / HERO.wr, arc = Math.min((Math.PI * 2) / 5, w * 0.011); turned = (turned + Math.sign(v) * seenSpin(w) * dt) % (Math.PI * 2); R.uArc.value = arc; R.uFade.value = smooth(0.1, 0.26, arc); R.uBlur.value = smooth(4, 26, w); const blurred = R.uFade.value > 0.01, sharp = R.uFade.value < 0.99;
    for (const q of wheels) { q.spin.rotation.z = -turned * q.side; if (q.front) q.piv.rotation.y = -steer; q.smear.visible = blurred; for (const m of q.sharp) m.visible = sharp; }
  };
  compact(body); return { root, body, wheels, roll, mats, u, contact, ghost, detail: lod, fixtures: wheels.flatMap((w) => w.spin.children[0].children.filter((m) => w.main.includes(m.material))), setPlate(t) { const n = plateTexture(t); mats.plate.map.dispose(); mats.plate.map = mats.plate.emissiveMap = n; mats.plate.needsUpdate = true; } };
}
