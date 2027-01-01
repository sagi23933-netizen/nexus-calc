import { move } from './nav.js';

/* What the car itself is told about the way, for its instrument panel, and how its touches reach the picture. */

/** The next turn and the arrival in plain figures; null while nothing is guided. */
export function trip(v, dest, road = '') {
  if (!v || !dest) return null; const m = move(v.next), s = v.next, far = Math.max(v.left, 1);
  return { text: m.text, street: s.street || s.sign || (s.roads?.[0] ? `כביש ${s.roads[0]}` : ''), icon: m.icon, side: m.side ?? '', exit: m.exit ?? 0, d: Math.round(v.dist), t: Math.round((v.time * Math.min(v.dist, far)) / far), left: Math.round(v.left), time: Math.round(v.time), eta: Math.round(v.eta), to: dest.name || dest.addr || '', road: road || '', off: !!v.off };
}
/** Letters are typed only while the car stands: locked above walking pace, free again after two quiet seconds. */
export class Hands {
  constructor() { this.busy = false; this.still = 0; }
  update(speed, dt) { if (speed > 1.4) { this.busy = true; this.still = 0; } else if (this.busy && speed < 0.6 && (this.still += dt) > 2) this.busy = false; return this.busy; }
}
/** The box under a drag: an open panel scrolls, and only when none is open does the picture move. */
export const scroller = (doc) => { const p = ['go', 'menu', 'steps'].map((k) => doc.getElementById(k)).find((e) => !e.hidden); if (!p) return null; return [...p.querySelectorAll('.list')].find((e) => e.offsetParent && e.scrollHeight > e.clientHeight + 2) ?? p; };
