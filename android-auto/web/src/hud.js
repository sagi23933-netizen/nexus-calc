import { clamp, damp } from './util.js';

const $ = (id) => document.getElementById(id);
const WEATHER = [[0, 'בהיר'], [1, 'בהיר ברובו'], [2, 'מעונן חלקית'], [3, 'מעונן'], [45, 'ערפל'], [51, 'טפטוף'], [61, 'גשם'], [71, 'שלג'], [80, 'ממטרים'], [95, 'סופת רעמים']];
export function trafficLevel(t) { if (!t.closed && t.current == null) return ['אין נתון עומס', '#c3ccd6']; const r = t.closed ? 0 : t.current / Math.max(t.free, 1); return r > 0.82 ? ['זורם', '#4fd08a'] : r > 0.55 ? ['איטי', '#f4b73f'] : r > 0.28 ? ['עמוס', '#ff7a3d'] : ['פקוק', '#f0413f']; }
export const weatherName = (code) => [...WEATHER].reverse().find((x) => x[0] <= code)[1];
const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };

export class Hud {
  constructor() { this.p = 0; this.timer = null; }
  update(dt, w, time, seen) {
    const kmh = Math.round(w.show * 3.6), lim = w.road?.limit, over = lim && kmh > lim + 3; set('speed', String(kmh)); document.body.classList.toggle('over', !!over); $('limit').hidden = !lim; if (lim) set('limit', String(lim));
    const pw = clamp(w.accel / 3.2, -1, 1); this.p = damp(this.p, Math.abs(pw) < 0.03 ? 0 : pw, 7, dt); $('pow').style.transform = `scaleX(${Math.max(0, this.p)})`; $('reg').style.transform = `scaleX(${Math.max(0, -this.p)})`;
    const [lt, lc] = trafficLevel(w.traffic); set('road', w.perm === false ? 'אין הרשאת מיקום' : w.stale ? 'המקום האחרון, מחפש לוויינים' : w.road?.ref && w.road?.name ? `${w.road.ref} · ${w.road.name}` : w.road?.name || w.road?.ref || (w.pos ? (w.road ? 'כביש ללא שם' : w.offroad ? 'מחוץ לכביש' : 'מאתר את הכביש שלך') : 'מחפש מיקום'));
    set('tstate', w.traffic.closed ? 'כביש חסום' : lt); $('tstate').style.color = lc; set('tinfo', w.traffic.current == null ? (w.key ? 'לכביש הזה' : 'חסר מפתח') : `${Math.round(w.traffic.current)} קמ״ש · ${w.traffic.live ? 'עומס חי' : 'לפי המהירות שלך'} · ${seen} רכבים`);
    set('clock', time.text); const we = w.weather; set('wx', we.temp == null ? 'טוען מזג אוויר' : `${Math.round(we.temp)}° ${weatherName(we.code)}${we.live ? ' · עכשיו' : ''}`);
    set('trip', `${(w.trip.dist / 1000).toFixed(1)} ק״מ · ממוצע ${Math.round(w.trip.time > 5 ? (w.trip.dist / w.trip.time) * 3.6 : 0)} · שיא ${Math.round(w.trip.max * 3.6)}`);
    const a = w.alert, cam = a?.kind === 'speed_camera'; $('alert').hidden = !cam; if (cam) set('alert', `מצלמת מהירות · ${Math.round(a.dist / 10) * 10} מ׳`);
    this.#sprint(w, kmh);
  }
  #sprint(w, v) { // 0-100 timer arms itself at a standstill
    const n = performance.now(); if (w.show < 0.2) this.timer = { t: null }; else if (this.timer && !this.timer.done) { this.timer.t ??= n; const s = (n - this.timer.t) / 1000; if (s > 20) this.timer = null; else if (v >= 100) { this.timer.done = true; set('sprint', `0–100 ב־${s.toFixed(1)} שנ׳`); $('sprint').classList.add('on'); setTimeout(() => $('sprint').classList.remove('on'), 8000); } }
  }
}
