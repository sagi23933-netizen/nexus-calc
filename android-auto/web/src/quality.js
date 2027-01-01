/* From the best picture to the fastest. h: lines of the world that are drawn (the screen itself always keeps every pixel); cars, plants: metres of full detail; far: share of the planting distance; cube: frames per reflection face (0 = off); mirror: size of the wet-road reflection; fine: cracks and skid marks. What is least missed goes first: the picture stays sharp and the car itself keeps every detail almost to the end. */
export const LEVELS = [
  { h: 1440, samples: 4, cars: 48, plants: 62, far: 1, cube: 1, mirror: 0.45, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.13 },
  { h: 1200, samples: 4, cars: 42, plants: 52, far: 0.9, cube: 2, mirror: 0.4, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.14 },
  { h: 1080, samples: 4, cars: 34, plants: 40, far: 0.8, cube: 2, mirror: 0.36, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.15 },
  { h: 1080, samples: 4, cars: 26, plants: 28, far: 0.62, cube: 4, mirror: 0.3, trees: false, shadow: 2048, fine: true, hero: 0, sharp: 0.15 },
  { h: 940, samples: 4, cars: 20, plants: 20, far: 0.5, cube: 6, mirror: 0.28, trees: false, shadow: 1024, fine: true, hero: 0, sharp: 0.17 },
  { h: 800, samples: 2, cars: 14, plants: 12, far: 0.4, cube: 12, mirror: 0.25, trees: false, shadow: 1024, fine: false, hero: 1, sharp: 0.18 },
];
const WINDOW = 1.5, SETTLE = 1.2, AGAIN = 20;

/**
 * Keeps the picture moving. It goes by the middle frame of a second and a half, so that a hiccup changes nothing; it drops detail only
 * when that helps, puts it back when it does not (the screen itself may be slow), and keeps trying for the better picture.
 */
export class Quality {
  constructor(start, fixed, apply) { this.level = fixed ?? start; this.fixed = fixed; this.apply = apply; this.hz = 60; this.fps = 0; this.half = false; this.last = 0; this.best = 0; this.#fresh(); this.#clear(4); }
  get now() { return LEVELS[this.level]; }
  /** wall: the pace that a lighter picture did not improve; more: seconds of calm before the next try for a better picture. */
  #fresh() { this.wall = 0; this.trial = null; this.more = AGAIN; this.calm = 0; }
  #clear(wait) { this.t = -wait; this.d = []; }
  #to(level) { this.level = level; this.#clear(SETTLE); this.apply(); }
  set(level) { level = Math.min(LEVELS.length - 1, Math.max(0, level)); if (level === this.level) return; this.half = false; this.calm = 0; this.#to(level); }
  /** null = automatic, otherwise hold this level. */
  hold(level) { this.fixed = level; this.half = false; this.#fresh(); if (level != null) this.set(Math.min(LEVELS.length - 1, Math.max(0, level))); }
  /** The phone runs hot (0 … 6, Android's own scale): spare it before the system slows everything down. */
  heat(n) { this.best = n >= 4 ? 4 : n >= 3 ? 3 : 0; if (this.fixed == null && this.level < this.best) this.set(this.best); }
  /** An even 30 looks smoother than an uneven 40, and costs no sharpness. */
  skip(ms) { if (!this.half || ms - this.last > 1000 / 30 - 6) { this.last = ms; return false; } return true; }
  measure(dt) {
    if (dt <= 0 || dt > 1.5) return; const was = this.t; this.t += dt; if (this.t < 0 || was < 0) return; this.d.push(dt); if (this.t < WINDOW || this.d.length < 5) return;
    const d = this.d.sort((a, b) => a - b), n = Math.ceil(d.length * 0.9); let sum = 0; for (let i = 0; i < n; i++) sum += d[i]; const fps = (this.fps = n / sum), { trial } = this; this.t = 0; this.d = []; this.trial = null; if (this.fixed != null) return; // the slowest tenth are hiccups, not the pace
    if (this.wall && fps > this.wall * 1.25) this.wall = 0; const pace = Math.min(this.hz, 60, this.wall || 60), good = fps >= pace * 0.82, last = LEVELS.length - 1;
    if (trial?.down && fps < trial.fps * 1.12) { this.wall = fps; this.#to(trial.from); return; } // a lighter picture was no faster: something else sets the pace
    if (trial && !trial.down && !good) { this.more = Math.min(600, this.more * 2); this.calm = 0; this.half = trial.half; this.#to(trial.from); return; }
    if (this.half ? fps < 25 : !good) { this.calm = 0; if (!this.half && this.level >= 4 && fps >= 32) { this.half = true; this.#clear(SETTLE); return; } this.half = false; if (this.level < last) { this.trial = { down: true, from: this.level, fps }; this.#to(Math.min(last, this.level + (fps < 14 ? 2 : 1))); } return; }
    this.calm += WINDOW; if (this.calm < (this.half ? 1.5 : this.level > 2 ? 0.3 : 0.5) * this.more || (!this.half && this.level <= this.best)) return;
    this.calm = 0; this.trial = { down: false, from: this.level, fps, half: this.half }; if (this.half) { this.half = false; this.#clear(SETTLE); } else this.#to(this.level - 1);
  }
}
