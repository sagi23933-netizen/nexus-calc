/** Heavy jobs cut into small bites, so that the picture never waits for them. A job is a generator that yields often. */
export class Work {
  constructor() { this.jobs = []; }
  get busy() { return this.jobs.length > 0; }
  /** A job with the same key that has not started yet is replaced; one that runs is finished first. */
  add(key, gen, rank = 1) { const i = this.jobs.findIndex((j) => j.key === key && !j.on); if (i >= 0) this.jobs.splice(i, 1); const j = { key, gen, rank, on: false }; let k = this.jobs.length; while (k > 0 && this.jobs[k - 1].rank > rank && !this.jobs[k - 1].on) k--; this.jobs.splice(k, 0, j); return j; }
  has(key) { return this.jobs.some((j) => j.key === key); }
  run(ms) { const end = performance.now() + ms; while (this.jobs.length) { const j = this.jobs[0]; j.on = true; let r; try { r = j.gen.next(); } catch (e) { console.warn(j.key, e.message); r = { done: true }; } if (r.done) this.jobs.splice(this.jobs.indexOf(j), 1); if (performance.now() >= end) return; } }
}
export const work = new Work();
/** Run a job to its end at once. */
export function finish(gen) { let r; do r = gen.next(); while (!r.done); return r.value; }
