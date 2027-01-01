import { project } from './geo.js';
import { clamp } from './util.js';
/** Fixes arrive once or twice a second; this moves the car smoothly between them. */
export class Track {
  constructor() { this.here = null; this.last = null; this.cx = this.cy = 0; this.age = 0; this.keep = null; }
  /** road: asks for the heading of the road we are on and how far off its line we are. It steers the car while no fix arrives, as in a tunnel. */
  update(w, dt, road = null) {
    const p = w.pos; if (!p) { this.here = null; return null; } if (!this.here) { this.cx = this.cy = 0; this.last = p; const s = w.saved, same = !!s && Math.hypot(...project(p.lat, p.lon, s)) < 120; return (this.here = { lat: p.lat, lon: p.lon, heading: p.heading || (same ? s.heading : 0), moved: !!p.heading || same }); } // parked where it was left: it still faces the same way
    const h = this.here, v = w.show, fix = p.lat !== this.last.lat || p.lon !== this.last.lon; this.age = fix ? 0 : this.age + dt; const on = this.age > 2.5 && v > 2 ? road?.() : null; if (!on) this.keep = null;
    if (on) { this.keep ??= clamp(on.off, -7, 7); const d = ((on.heading - Math.atan((on.off - this.keep) / 14) * 57.3 - h.heading + 540) % 360) - 180; h.heading = (h.heading + d * (1 - Math.exp(-4 * dt)) + 360) % 360; }
    else if (v > 2) { const d = (((p.heading ?? h.heading) - h.heading + 540) % 360) - 180; h.heading = (h.heading + ((w.yaw || 0) * dt * 180) / Math.PI + d * (1 - Math.exp(-2.5 * dt)) + 360) % 360; }
    const r = (h.heading * Math.PI) / 180; let dx = Math.sin(r) * v * dt, dy = Math.cos(r) * v * dt;
    if (fix) { this.last = p; const [x, y] = project(p.lat, p.lon, h), lead = v * 0.3; this.cx = x + Math.sin(r) * lead; this.cy = y + Math.cos(r) * lead; if (Math.hypot(this.cx, this.cy) > 80 + v * 2) { dx = this.cx; dy = this.cy; this.cx = this.cy = 0; h.heading = p.heading ?? h.heading; } }
    const k = clamp(1 - Math.exp(-1.6 * dt)) * (v < 0.3 && Math.hypot(this.cx, this.cy) < 6 ? 0 : 1); dx += this.cx * k; dy += this.cy * k; this.cx -= this.cx * k; this.cy -= this.cy * k; // standing still, the fix wanders but the car does not
    h.lat += dy / 110574; h.lon += dx / (111320 * Math.cos((h.lat * Math.PI) / 180)); return h;
  }
}
