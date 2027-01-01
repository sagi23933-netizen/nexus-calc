import { clamp, damp, smooth } from './util.js';
/** Scripted drive for previews: accelerates, cruises, meets traffic and stops. */
export class Demo {
  constructor() { this.t = 0; this.v = 24; this.head = 20; this.o = { speed: 90, load: 0.25, code: null, hour: null, scene: 'highway' }; }
  step(dt, w, road) {
    this.t += dt; const o = this.o, free = o.scene === 'city' ? 50 : 110, cur = free * (1 - 0.94 * o.load), want = Math.min(o.speed, Math.max(cur * 1.08, o.load > 0.9 ? 4 : 0)) / 3.6 * (1 + 0.04 * Math.sin(this.t * 0.35));
    const was = this.v; this.v = Math.max(0, damp(this.v, want, 0.45, dt)); w.speed = this.v; w.accelRaw = dt > 0 ? (this.v - was) / dt : 0;
    if (!this.curv || this.nextS < road.s + 750) { const c = []; for (let i = 0; i < 400; i++) { const s = (Math.floor(road.s / 5) + i) * 5, k = o.scene === 'city' ? 0.0009 : 0.0017; c.push(k * (Math.sin(s * 0.0042) + 0.5 * Math.sin(s * 0.0101 + 1)) * smooth(0, 1, 1)); } road.setGeometry(c); this.nextS = road.s + 1900; this.curv = true; }
    const k = road.curvature(Math.round(road.s / 5)); w.yaw = k * this.v; this.head += (w.yaw * dt * 180) / Math.PI; w.headDeg = this.head; w.source = 'demo';
    w.road = o.scene === 'city' ? { name: 'דרך מנחם בגין', ref: '', cls: 'primary', limit: 50, free, lanes: 2, divided: true, urban: true } : { name: 'נתיבי איילון', ref: '20', cls: 'motorway', limit: 90, free, lanes: 3, divided: true, urban: false };
    w.traffic = { live: false, current: clamp(cur, 3, free), free, demand: 0.2 + o.load * 0.5 };
    if (o.code == null) return; // real weather comes from the feeds
    const C = { 0: [0.08, 0, 30000], 2: [0.45, 0, 25000], 3: [0.95, 0, 14000], 45: [0.8, 0, 260], 61: [0.96, 3, 7000], 95: [1, 7, 4000] }[o.code]; w.weather = { code: o.code, temp: 19, cloud: C[0], rain: C[1], vis: C[2], wind: 3, thunder: o.code === 95 };
  }
}
