/* From the best picture to the fastest. h: lines rendered; cars, plants: metres of full detail; far: share of the planting distance; cube: frames per reflection face (0 = off); mirror: size of the wet-road reflection; fine: cracks and skid marks. What is least missed goes first: the picture stays sharp and the car itself keeps every detail almost to the end. */
export const LEVELS = [
  { h: 1440, samples: 4, cars: 48, plants: 62, far: 1, cube: 1, mirror: 0.45, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.08 },
  { h: 1200, samples: 4, cars: 42, plants: 52, far: 0.9, cube: 2, mirror: 0.4, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.12 },
  { h: 1080, samples: 4, cars: 34, plants: 40, far: 0.8, cube: 2, mirror: 0.36, trees: true, shadow: 2048, fine: true, hero: 0, sharp: 0.16 },
  { h: 1000, samples: 4, cars: 26, plants: 28, far: 0.62, cube: 4, mirror: 0.3, trees: false, shadow: 2048, fine: true, hero: 0, sharp: 0.22 },
  { h: 860, samples: 4, cars: 20, plants: 20, far: 0.5, cube: 6, mirror: 0.28, trees: false, shadow: 1024, fine: true, hero: 0, sharp: 0.28 },
  { h: 720, samples: 2, cars: 14, plants: 12, far: 0.4, cube: 12, mirror: 0.25, trees: false, shadow: 1024, fine: false, hero: 1, sharp: 0.32 },
];
const WINDOW = 1.5;

/** Keeps the picture moving: drops detail within seconds when frames come late, and wins it back when there is room. */
export class Quality {
  constructor(start, fixed, apply) { this.level = fixed ?? start; this.fixed = fixed; this.apply = apply; this.hz = 60; this.fps = 0; this.worst = -1; this.half = false; this.last = 0; this.#clear(1); }
  get now() { return LEVELS[this.level]; }
  #clear(wait) { this.t = -wait; this.n = 0; this.good = 0; }
  set(level) { level = Math.min(LEVELS.length - 1, Math.max(0, level)); if (level === this.level) return; this.level = level; this.half = false; this.#clear(1); this.apply(); }
  /** null = automatic, otherwise hold this level. */
  hold(level) { this.fixed = level; this.worst = -1; this.half = false; if (level != null) this.set(level); }
  /** An even 30 looks smoother than an uneven 40, and costs no sharpness. */
  skip(ms) { if (!this.half || ms - this.last > 1000 / 30 - 6) { this.last = ms; return false; } return true; }
  measure(dt) {
    if (dt <= 0 || dt > 1.5) return; const was = this.t; this.t += dt; if (this.t < 0) return; if (was < 0) { this.t = 0; this.n = 0; return; } this.n++; if (this.t < WINDOW) return;
    const fps = (this.fps = this.n / this.t), goal = Math.min(this.hz, 60); this.t = this.n = 0; if (this.fixed != null) return;
    if (fps < 25 && this.level < LEVELS.length - 1) { this.worst = this.level; this.set(this.level + (fps < 14 ? 2 : 1)); return; }
    if (!this.half && goal > 40 && fps < 44) { if (this.level < 2) { this.worst = this.level; this.set(this.level + 1); } else this.half = true; return; }
    this.good = !this.half && fps > goal * 0.93 ? this.good + 1 : 0; if (this.good >= 5 && this.level - 1 > this.worst) this.set(this.level - 1);
  }
}
