import { angDiff, project } from './geo.js';
import { clamp, lerp } from './util.js';
import * as TT from './tomtom.js';

/* ---- Words ---- */
const L = 'left', R = 'right', ORD = ['', 'הראשונה', 'השנייה', 'השלישית', 'הרביעית', 'החמישית', 'השישית'];
/** TomTom's manoeuvre codes: [icon, mirrored to the left, what to do]. */
const MOVES = {
  TURN_RIGHT: ['turn', R, 'פנו ימינה'], TURN_LEFT: ['turn', L, 'פנו שמאלה'], BEAR_RIGHT: ['bear', R, 'פנו קלות ימינה'], BEAR_LEFT: ['bear', L, 'פנו קלות שמאלה'], SHARP_RIGHT: ['sharp', R, 'פנו חדות ימינה'], SHARP_LEFT: ['sharp', L, 'פנו חדות שמאלה'],
  KEEP_RIGHT: ['bear', R, 'היצמדו לימין'], KEEP_LEFT: ['bear', L, 'היצמדו לשמאל'], MAKE_UTURN: ['uturn', L, 'בצעו פניית פרסה'], TRY_MAKE_UTURN: ['uturn', L, 'בצעו פניית פרסה כשאפשר'], STRAIGHT: ['straight', R, 'המשיכו ישר'], FOLLOW: ['straight', R, 'המשיכו ישר'],
  ENTER_MOTORWAY: ['bear', R, 'עלו לכביש המהיר'], ENTER_FREEWAY: ['bear', R, 'עלו לכביש המהיר'], ENTER_HIGHWAY: ['bear', R, 'עלו לכביש המהיר'], ENTRANCE_RAMP: ['bear', R, 'עלו לרמפה'], TAKE_EXIT: ['bear', R, 'צאו ביציאה'], MOTORWAY_EXIT_RIGHT: ['bear', R, 'צאו ביציאה מימין'], MOTORWAY_EXIT_LEFT: ['bear', L, 'צאו ביציאה משמאל'],
  ROUNDABOUT_CROSS: ['round', R, 'בכיכר המשיכו ישר'], ROUNDABOUT_RIGHT: ['round', R, 'בכיכר פנו ימינה'], ROUNDABOUT_LEFT: ['round', R, 'בכיכר פנו שמאלה'], ROUNDABOUT_BACK: ['round', R, 'בכיכר חזרו לאחור'], SWITCH_PARALLEL_ROAD: ['bear', R, 'עברו לכביש המקביל'], SWITCH_MAIN_ROAD: ['bear', L, 'עברו לכביש הראשי'], TAKE_FERRY: ['straight', R, 'עלו למעבורת'],
  ARRIVE: ['pin', R, 'הגעתם ליעד'], ARRIVE_LEFT: ['pin', R, 'הגעתם ליעד, בצד שמאל'], ARRIVE_RIGHT: ['pin', R, 'הגעתם ליעד, בצד ימין'], WAYPOINT_REACHED: ['pin', R, 'הגעתם לעצירה'], WAYPOINT_LEFT: ['pin', R, 'הגעתם לעצירה, בצד שמאל'], WAYPOINT_RIGHT: ['pin', R, 'הגעתם לעצירה, בצד ימין'], DEPART: ['straight', R, 'צאו לדרך'],
};
export function move(step) {
  const [icon, side, text] = MOVES[step.code] ?? ['straight', R, 'המשיכו']; if (icon !== 'round') return { icon, side, text };
  return { icon, side, turn: step.angle ?? 0, exit: step.rb ?? null, text: step.rb ? `בכיכר צאו ביציאה ${ORD[step.rb] ?? `מספר ${step.rb}`}` : text };
}
export const km = (m) => (m >= 9950 ? `${Math.round(m / 1000)} ק״מ` : m >= 950 ? `${(m / 1000).toFixed(1)} ק״מ` : `${Math.max(0, Math.round(m / 10) * 10)} מ׳`);
export const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} דק׳` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} שעות`; };
const spoken = (m) => (m >= 1750 ? `${Math.round(m / 1000)} קילומטר` : m >= 1250 ? 'קילומטר וחצי' : m >= 850 ? 'קילומטר' : `${Math.round(m / 50) * 50 || 50} מטר`);
const onto = (s) => (s.sign ? ` לכיוון ${s.sign}` : s.street ? ` אל ${s.street}` : s.roads?.length ? ` אל כביש ${s.roads[0]}` : '');
export function phrase(step, dist, then) { if (step.code.startsWith('ARRIVE') && dist > 45) return `בעוד ${spoken(dist)} תגיעו ליעד`; const m = move(step).text, tail = then ? `, ואז ${move(then).text}` : ''; return dist > 45 ? `בעוד ${spoken(dist)} ${m}${onto(step)}${tail}` : m + tail; }

/* ---- One route ---- */
export class Route {
  constructor(r) {
    const S = r.summary; this.ll = r.legs.flatMap((l, i) => (i ? l.points.slice(1) : l.points)).map((p) => [p.latitude, p.longitude]); this.o = { lat: this.ll[0][0], lon: this.ll[0][1] };
    this.xy = this.ll.map(([a, b]) => project(a, b, this.o)); this.cum = [0]; for (let i = 1; i < this.xy.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.xy[i][0] - this.xy[i - 1][0], this.xy[i][1] - this.xy[i - 1][1]));
    this.len = this.cum.at(-1); const k = this.len / Math.max(S.lengthInMeters, 1); this.time = S.travelTimeInSeconds; this.delay = S.trafficDelayInSeconds ?? 0;
    let e = 0; this.ends = r.legs.map((l) => (e += l.points.length - 1)).map((i) => this.cum[Math.min(i, this.cum.length - 1)]);
    this.steps = (r.guidance?.instructions ?? []).map((i) => ({ at: i.routeOffsetInMeters * k, t: i.travelTimeInSeconds, code: i.maneuver, street: i.street ?? '', roads: i.roadNumbers ?? [], sign: i.signpostText ?? '', exit: i.exitNumber ?? '', rb: i.roundaboutExitNumber, angle: i.turnAngleInDecimalDegrees }));
    const sec = (t, f) => (r.sections ?? []).filter((s) => s.sectionType === t).map((s) => ({ a: this.cum[s.startPointIndex], b: this.cum[s.endPointIndex], ...f(s) }));
    this.jams = sec('TRAFFIC', (s) => ({ kind: s.simpleCategory, level: s.magnitudeOfDelay ?? 0, delay: s.delayInSeconds ?? 0, v: s.effectiveSpeedInKmh })); this.limits = sec('SPEED_LIMIT', (s) => ({ v: s.maxSpeedLimitInKmh })); this.lanes = sec('LANES', (s) => ({ lanes: (s.lanes ?? []).map((l) => ({ dirs: l.directions ?? [], go: l.follow ?? null })) })); this.toll = sec('TOLL', () => ({})).length > 0;
    const by = new Map(); this.steps.forEach((s, i) => { const n = s.roads[0] ? `כביש ${s.roads[0]}` : s.street; if (n) by.set(n, (by.get(n) ?? 0) + (this.steps[i + 1]?.at ?? this.len) - s.at); }); this.via = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }
  /** Where on the route a position falls: distance along it, distance off it. Looks near `hint` first. */
  locate(p, hint = null, heading = null) {
    const [x, y] = project(p.lat, p.lon, this.o), scan = (a, b) => { let m = { d: 1e9 }; for (let i = a; i < b; i++) { const [ax, ay] = this.xy[i], dx = this.xy[i + 1][0] - ax, dy = this.xy[i + 1][1] - ay, q = dx * dx + dy * dy || 1, t = clamp(((x - ax) * dx + (y - ay) * dy) / q), d = Math.hypot(ax + dx * t - x, ay + dy * t - y), h = (Math.atan2(dx, dy) * 180) / Math.PI, c = d + (heading == null ? 0 : Math.max(0, Math.abs(angDiff(h, heading)) - 60) * 0.5); if (c < (m.c ?? 1e9)) m = { c, d, i, s: this.cum[i] + Math.sqrt(q) * t, h }; } return m; };
    const n = this.xy.length - 1; if (hint == null) return scan(0, n); const m = scan(this.index(hint - 150), Math.min(n, this.index(hint + 1500) + 1)); return m.d < 60 ? m : scan(0, n);
  }
  index(s) { let a = 0, b = this.cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; this.cum[m] <= s ? (a = m) : (b = m); } return a; }
  point(s) { const i = this.index(clamp(s, 0, this.len)), f = clamp((s - this.cum[i]) / Math.max(this.cum[i + 1] - this.cum[i], 1e-6)), a = this.ll[i], b = this.ll[i + 1] ?? a, c = this.xy[i], d = this.xy[i + 1] ?? c; return { lat: lerp(a[0], b[0], f), lon: lerp(a[1], b[1], f), heading: ((Math.atan2(d[0] - c[0], d[1] - c[1]) * 180) / Math.PI + 360) % 360 }; }
  /** The route from s onwards, in metres east and north of `p`. */
  ahead(s, dist, p) { const a = this.point(s), out = [project(a.lat, a.lon, p)]; for (let i = this.index(s) + 1; i < this.ll.length && this.cum[i] < s + dist; i++) if (this.cum[i] > s + 0.5) out.push(project(...this.ll[i], p)); if (s + dist < this.len) { const b = this.point(s + dist); out.push(project(b.lat, b.lon, p)); } return out; }
  timeAt(s) { let a = { at: 0, t: 0 }; for (const q of [...this.steps, { at: this.len, t: this.time }]) { if (q.at > s) return lerp(a.t, q.t, clamp((s - a.at) / Math.max(q.at - a.at, 1))); a = q; } return this.time; }
  in(list, s) { return list.find((q) => s >= q.a && s < q.b); }
  /** True when the other route runs on this one from s on. */
  same(other, s) { for (let i = 1; i <= 24; i++) { const q = other.point((other.len * i) / 25); if (this.locate(q, null).d > 45) return false; } return Math.abs(this.len - s - other.len) < 0.15 * other.len + 200; }
}

/* ---- Guidance ---- */
const QUIET = new Set(['DEPART', 'FOLLOW', 'STRAIGHT']);
/** Destination, alternatives, progress, voice, and a new route when the car leaves the old one or a faster one opens up. */
export class Nav {
  constructor(world, { say = () => {}, note = () => {}, store = null, api = TT } = {}) { Object.assign(this, { w: world, say, note, store, api }); this.stops = []; this.list = []; this.pick = 0; this.route = null; this.on = false; this.s = 0; this.view = null; this.err = undefined; this.opts = { tolls: true, motorways: true }; this.off = 0; this.tried = 0; }
  get dest() { return this.stops.at(-1) ?? null; }
  async #ask(opts) { const p = this.w.here ?? this.w.pos, j = await this.api.routes(p, this.stops, this.w.key, { heading: this.w.speed > 2 ? p.heading : null, ...this.opts, ...opts }); return j.routes.map((r) => new Route(r)); }
  /** Work out the ways to a place without setting off. */
  async plan(stops) {
    this.stops = stops; this.list = []; this.pick = 0; this.err = undefined; this.busy = true; const ask = (this.ask = {});
    try { const l = await this.#ask({}); if (ask === this.ask) this.list = l; } catch (e) { if (ask === this.ask) this.err = e.status ?? 0; } finally { if (ask === this.ask) this.busy = false; } return this.list.length > 0;
  }
  start(i = this.pick) { const r = this.list[i]; if (!r) return; this.#take(r); this.on = true; this.made = Date.now(); this.#save(); this.say(`יוצאים אל ${this.dest.name}`); }
  stop() { this.on = false; this.route = null; this.list = []; this.stops = []; this.view = null; this.ask = null; this.busy = false; this.#save(); }
  /** Insert a stop before the destination of the running route. */
  async via(place) { const was = this.stops; this.stops = [place, ...was]; try { this.#take((await this.#ask({ alternatives: 0 }))[0]); this.#save(); this.note(`נוספה עצירה: ${place.name}`); } catch { this.stops = was; this.note('לא הצלחתי להוסיף את העצירה'); } }
  /** Continue a drive that was cut off, for instance because the screen was closed. */
  async resume() { const j = this.store?.get('drive'); if (!j?.stops?.length || Date.now() - j.t > 6 * 3600e3) return; if (await this.plan(j.stops)) { this.#take(this.list[0]); this.on = true; this.made = Date.now(); } }
  /** Another screen of this app changed the drive: do the same here. */
  async follow() { const j = this.store?.get('drive'), id = (l) => (l ?? []).map((p) => `${p.lat},${p.lon}`).join(); if (!j) { if (this.on) this.stop(); return; } if (!this.on || id(j.stops) !== id(this.stops)) await this.resume(); }
  #save() { this.store?.set('drive', this.on ? { stops: this.stops, t: Date.now() } : null); }
  #take(r) { this.route = r; this.s = 0; this.off = 0; this.told = new Map(); this.view = null; }

  tick(now, dt) {
    const { w, route: r } = this, p = w.here ?? w.pos; if (!this.on || !r || !p) return;
    const m = r.locate(p, this.s, w.speed > 2 ? p.heading : null); this.d = m.d; if (m.d < 60) this.s = Math.max(m.s, this.s - 40);
    // Off the route: ask for a new one from here.
    this.off = m.d > 40 && w.speed > 1 ? this.off + dt : 0; if (this.off > 3 && now - this.tried > 7000) { this.tried = now; this.#again(false); }
    else if (now - this.made > 150000 && now - this.tried > 60000) { this.tried = now; this.#again(true); }
    while (this.stops.length > 1 && r.ends.length > 1 && this.s > r.ends[r.ends.length - this.stops.length] - 25) { this.stops.shift(); this.#save(); }
    const steps = r.steps.filter((q) => q.at > this.s - 4 && !QUIET.has(q.code)), next = steps[0] ?? { at: r.len, code: 'ARRIVE', street: '', roads: [] }, dist = Math.max(0, next.at - this.s), then = steps[1] && steps[1].at - next.at < 260 ? steps[1] : null, left = Math.max(0, r.len - this.s), time = Math.max(0, r.time - r.timeAt(this.s));
    const jam = r.jams.find((j) => j.b > this.s && j.delay > 30), lanes = dist < 900 ? (r.in(r.lanes, Math.max(this.s, next.at - 30)) ?? r.in(r.lanes, this.s))?.lanes ?? null : null, road = [...r.steps].reverse().find((q) => q.at <= this.s + 5);
    this.view = { next, dist, then, steps, left, time, eta: now + time * 1000, delay: r.jams.filter((j) => j.b > this.s).reduce((a, j) => a + j.delay, 0), jam: jam ? { ...jam, dist: Math.max(0, jam.a - this.s), long: jam.b - Math.max(jam.a, this.s) } : null, lanes, limit: r.in(r.limits, this.s)?.v ?? null, road, off: m.d > 40, h: m.h };
    this.#talk(next, dist, then, w.speed); if (left < 30 || (left < 70 && w.speed < 1.5)) { this.say('הגעתם ליעד'); const d = this.dest; this.stop(); this.arrived?.(d); }
  }
  #talk(q, dist, then, v) {
    if (q.code.startsWith('ARRIVE') && dist < 60) return; const far = clamp(v * 40, 350, 2000), mid = clamp(v * 15, 130, 700), near = clamp(v * 4.5, 28, 110), stage = dist < near ? 3 : dist < mid ? 2 : dist < far ? 1 : 0, k = q.at, was = this.told.get(k) ?? 0;
    if (stage > was) { this.told.set(k, stage); this.say(phrase(q, stage === 3 ? 0 : dist, stage > 1 ? then : null)); }
  }
  async #again(refresh) {
    const was = this.route; try {
      const r = (await this.#ask({ alternatives: 0 }))[0]; if (!this.on || this.route !== was) return; this.made = Date.now();
      if (!refresh) { this.#take(r); this.say('מחשב מסלול חדש'); this.note('המסלול עודכן'); return; }
      const left = was.time - was.timeAt(this.s), gain = left - r.time; if (was.same(r, this.s)) { const t = this.told; this.#take(r); this.told = new Map([...t].map(([k, n]) => [[...r.steps].sort((a, b) => Math.abs(a.at - (k - (was.len - r.len))) - Math.abs(b.at - (k - (was.len - r.len))))[0]?.at, n])); } else if (gain > 90) { this.#take(r); this.say(`נמצאה דרך מהירה יותר, שחוסכת ${mins(gain).replace('דק׳', 'דקות')}`); this.note(`דרך מהירה יותר: ${mins(gain)} פחות`); }
    } catch (e) { this.err = e.status ?? 0; }
  }
}
