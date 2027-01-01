import { metres } from './util.js';

const E = {}, was = {}, $ = (id) => (E[id] ??= document.getElementById(id));
const WEATHER = [[0, 'בהיר'], [1, 'בהיר ברובו'], [2, 'מעונן חלקית'], [3, 'מעונן'], [45, 'ערפל'], [51, 'טפטוף'], [61, 'גשם'], [71, 'שלג'], [80, 'ממטרים'], [95, 'סופת רעמים']];
export const weatherName = (code) => [...WEATHER].reverse().find((x) => x[0] <= code)[1];
/* The page is touched only when something really changes: reading it back sixty times a second costs more than drawing the numbers. */
const once = (key, v, f) => { if (was[key] !== v) { was[key] = v; f(v); } }, set = (id, v) => once(id, v, () => { $(id).textContent = v; }), show = (id, on) => once(`${id}?`, on, () => { $(id).hidden = !on; }), mark = (name, on) => once(`.${name}`, on, () => { document.body.classList.toggle(name, on); });
/** What stops the picture from being real right now, in a few words; empty when all is well. */
export const trouble = (w) => (w.perm === false ? 'אין הרשאת מיקום' : w.stale ? 'מחפש לוויינים' : !w.pos ? 'מחפש מיקום' : w.offroad ? 'מחוץ לכביש' : w.road ? '' : 'מאתר את הכביש שלך');

/* ---- The sky in one small picture. Shape and colours only, no frame: it floats beside the time. ---- */
const CLOUD = 'M13.500 33A8.500 8.500 0 0 1 13 16.020 12 12 0 0 1 35.800 13.600 9.800 9.800 0 0 1 36.500 33Z', SUN = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#wSun)"/>`, MOON = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M4 -9.500A10 10 0 1 0 9.500 4 8 8 0 0 1 4 -9.500Z" fill="url(#wMoon)"/>`, cloud = (id, dy = 0) => `<path d="${CLOUD}"${dy ? ` transform="translate(0 ${dy})"` : ''} fill="url(#${id})"/>`;
const DROPS = (n) => [14, 24, 34].slice(0, n).map((x, i) => `<path d="M${x + 1.5} ${31 + (i % 2)}l-2.600 6.500" stroke="#7fb4ff" stroke-width="2.800" stroke-linecap="round"/>`).join('');
/** Which picture belongs to a weather code. */
export const skyKind = (code, day) => (code >= 95 ? 'storm' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : code >= 61 ? 'rain' : code >= 51 ? 'drizzle' : code >= 45 ? 'fog' : code === 3 ? 'cloud' : `${code === 0 ? 'clear' : 'part'}-${day ? 'day' : 'night'}`);
const SKY = {
  'clear-day': SUN(24, 20, 9) + Array.from({ length: 8 }, (_, i) => `<path d="M24 3.500V7.200" stroke="#ffb43c" stroke-width="2.800" stroke-linecap="round" transform="rotate(${i * 45} 24 20)"/>`).join(''), 'clear-night': MOON(23, 21, 1.35),
  'part-day': SUN(34, 12, 8) + cloud('wCloud', 2), 'part-night': MOON(35, 11, 0.95) + cloud('wCloud', 2), cloud: cloud('wGrey'), fog: cloud('wGrey', -5) + '<path d="M10 33H32M16 38H39" stroke="#c9d3e4" stroke-width="2.600" stroke-linecap="round"/>',
  drizzle: cloud('wGrey', -5) + DROPS(2), rain: cloud('wRain', -5) + DROPS(3), storm: cloud('wRain', -5) + '<path d="M26 24L19.500 33H24.500L21.500 40L30.500 30H25.500L28.500 24Z" fill="#ffc53d"/>', snow: cloud('wGrey', -5) + [14, 24, 34].map((x, i) => `<circle cx="${x}" cy="${34 + (i % 2) * 2.5}" r="2" fill="#fff"/>`).join(''),
};
const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
export const skyPicture = (kind) => `<svg viewBox="0 0 48 40" aria-hidden="true"><defs>${grad('wSun', '#ffd968', '#ff9a2b')}${grad('wMoon', '#ffd3b0', '#f0a07c')}${grad('wCloud', '#eef4ff', '#7fa9f2')}${grad('wGrey', '#f2f5fb', '#a6b4cb')}${grad('wRain', '#d5deee', '#7c8fb0')}</defs>${SKY[kind]}</svg>`;

export class Hud {
  constructor() { this.timer = null; this.kind = ''; }
  /** time: Israel's wall clock; day: is the sun up; lamp: metres to the next traffic light. */
  update(w, time, day, lamp = null) {
    const kmh = Math.round(w.show * 3.6), lim = w.road?.limit, over = lim && kmh > lim + 3; set('speed', String(kmh)); mark('over', !!over); mark('fast', kmh > 99); this.#limit(lim); set('hm', time.text);
    // The weather stands beside the time only once it has really been measured.
    const we = w.weather, live = !!we.live && we.temp != null, kind = live ? skyKind(we.code, day) : ''; if (kind !== this.kind) { this.kind = kind; $('wIcon').innerHTML = kind ? skyPicture(kind) : ''; $('wIcon').setAttribute('aria-label', kind ? weatherName(we.code) : ''); } set('deg', live ? `${Math.round(we.temp)}°C` : '');
    const at = w.road && !w.offroad ? w.where ?? '' : ''; set('street', at); show('where', !!at);
    const e = $('lamp'), on = lamp != null && lamp < (e.classList.contains('on') ? 195 : 170); e.classList.toggle('on', on); if (on) { const m = metres(lamp), q = e.lastElementChild; if (q.textContent !== m) q.textContent = m; }
    const t = trouble(w); if (t) set('note', t); show('note', !!t); this.#sprint(w, kmh);
  }
  /** A new limit turns the sign over. */
  #limit(v) { const e = $('limit'), t = v ? String(v) : ''; if (t === this.lim) return; const was = this.lim; this.lim = t; e.hidden = !t; if (!was || !t) { e.textContent = t; return; } e.classList.remove('turn'); void e.offsetWidth; e.classList.add('turn'); clearTimeout(this.lt); this.lt = setTimeout(() => { e.textContent = this.lim; }, 260); }
  #sprint(w, v) { // 0-100 timer arms itself at a standstill
    const n = performance.now(); if (w.show < 0.2) this.timer = { t: null }; else if (this.timer && !this.timer.done) { this.timer.t ??= n; const s = (n - this.timer.t) / 1000; if (s > 20) this.timer = null; else if (v >= 100) { this.timer.done = true; set('sprint', `0–100 ב־${s.toFixed(1)} שנ׳`); $('sprint').classList.add('on'); setTimeout(() => $('sprint').classList.remove('on'), 8000); } }
  }
}
