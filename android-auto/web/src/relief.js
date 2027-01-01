const Z = 12, N = 256, SRC = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

/** Real ground heights (open elevation data, about 30 m apart). Nothing is invented: where no answer has come the ground stays flat. */
export class Relief {
  constructor(read = pixels) { this.tiles = new Map(); this.version = 0; this.read = read; }
  /** Ask for the tiles around a point; x and y are fractions of the world, r likewise. */
  want(x, y, r) { const T = 2 ** Z, now = Date.now(); for (let i = Math.floor((x - r) * T); i <= Math.floor((x + r) * T); i++) for (let j = Math.floor((y - r) * T); j <= Math.floor((y + r) * T); j++) { const k = `${i}/${j}`, t = this.tiles.get(k); if (t && (t.h || t.wait || now < t.next)) continue; const q = { h: null, wait: true, next: 0, n: (t?.n ?? 0) + 1 }; this.tiles.set(k, q); this.read(`${SRC}/${Z}/${i}/${j}.png`).then((h) => { q.h = h; this.version++; }, () => { q.next = Date.now() + Math.min(600000, 15000 * 2 ** q.n); }).finally(() => { q.wait = false; }); }
    if (this.tiles.size > 24) for (const k of [...this.tiles.keys()].slice(0, 8)) this.tiles.delete(k); }
  /** Height in metres between four samples, or null. */
  at(x, y) { const T = 2 ** Z * N, a = x * T - 0.5, b = y * T - 0.5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, p = this.#px(i, j), q = this.#px(i + 1, j), r = this.#px(i, j + 1), s = this.#px(i + 1, j + 1); if (p == null || q == null || r == null || s == null) return null; return (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + s * u) * v; }
  #px(i, j) { const t = this.tiles.get(`${i >> 8}/${j >> 8}`); return t?.h ? t.h[(j & 255) * N + (i & 255)] : null; }
}
/** One picture holds 256 x 256 heights: red and green are metres, blue the fraction. Houses in the radar data are smoothed away. */
async function pixels(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0); im.close?.(); return heights(c.getImageData(0, 0, N, N).data);
}
export function heights(d) {
  const h = new Float32Array(N * N), a = new Float32Array(N * N); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; const R = 2;
  for (const [src, dst, s, l] of [[h, a, 1, N], [a, h, N, 1]]) for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { let m = 0, n = 0; for (let q = Math.max(0, i - R); q <= Math.min(N - 1, i + R); q++) { m += src[k * l + q * s]; n++; } dst[k * l + i * s] = m / n; } return h;
}
