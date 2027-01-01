export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach. */
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth interpolation through sorted [x, y] control points. */
export function curve(pts) {
  const n = pts.length, m = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    m[i] = (b[1] - a[1]) / (b[0] - a[0]);
  }
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** How fast a wheel is drawn turning. Up to a brisk walk it is the true rate; above it a screen's frames would make the spokes seem to stand still or run backwards, so the picture stays just behind and the blur tells the speed. rad/s. */
export const seenSpin = (w) => (w < 9 ? w : 9 + 9 * (1 - Math.exp(-(w - 9) / 45)));
/** A distance as the screen writes it. */
export const metres = (d) => (d < 950 ? `${Math.max(1, Math.round(d / 10)) * 10} מ׳` : `${(d / 1000).toFixed(1)} ק״מ`);
