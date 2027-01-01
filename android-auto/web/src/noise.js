import * as THREE from 'three';
/** Tileable fractal noise: four independent channels, used for asphalt, puddles, clouds and hills. */
export function noiseTexture(size = 256, seed = 7) {
  let st = seed; const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
  const data = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const f = new Float32Array(size * size); let amp = 1, lo = 9, hi = -9;
    for (let cells = ch === 1 ? 16 : 4; cells <= size / 2; cells *= 2, amp *= 0.6) {
      const g = Float32Array.from({ length: cells * cells }, () => rnd() * Math.PI * 2);
      const dot = (i, j, a, b) => { const t = g[j * cells + i]; return Math.cos(t) * a + Math.sin(t) * b; };
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v);
        const x0 = u - i, y0 = v - j, a = x0 * x0 * x0 * (x0 * (x0 * 6 - 15) + 10), b = y0 * y0 * y0 * (y0 * (y0 * 6 - 15) + 10);
        const i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        f[y * size + x] += amp * ((dot(i, j, x0, y0) * (1 - a) + dot(i1, j, x0 - 1, y0) * a) * (1 - b) + (dot(i, j1, x0, y0 - 1) * (1 - a) + dot(i1, j1, x0 - 1, y0 - 1) * a) * b);
      }
    }
    for (const q of f) { lo = Math.min(lo, q); hi = Math.max(hi, q); }
    for (let i = 0; i < f.length; i++) data[i * 4 + ch] = ((f[i] - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
