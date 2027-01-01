const $ = (id) => document.getElementById(id);
const WEATHER = [[0, 'בהיר'], [1, 'בהיר ברובו'], [2, 'מעונן חלקית'], [3, 'מעונן'], [45, 'ערפל'], [51, 'טפטוף'], [61, 'גשם'], [71, 'שלג'], [80, 'ממטרים'], [95, 'סופת רעמים']];
export const weatherName = (code) => [...WEATHER].reverse().find((x) => x[0] <= code)[1];
const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
/** What stops the picture from being real right now, in a few words; empty when all is well. */
export const trouble = (w) => (w.perm === false ? 'אין הרשאת מיקום' : w.stale ? 'מחפש לוויינים' : !w.pos ? 'מחפש מיקום' : w.offroad ? 'מחוץ לכביש' : w.road ? '' : 'מאתר את הכביש שלך');

/* ---- The watch: a fine minute track, slim faceted hands with a shadow under them, and a second hand that glides. ---- */
const ray = (a, r0, r1) => { const t = (a * Math.PI) / 180, s = Math.sin(t), c = -Math.cos(t); return `M${(100 + s * r0).toFixed(2)} ${(100 + c * r0).toFixed(2)}L${(100 + s * r1).toFixed(2)} ${(100 + c * r1).toFixed(2)}`; };
const svg = (cls, body) => `<svg class="${cls}" viewBox="0 0 200 200" aria-hidden="true">${body}</svg>`, hand = (n, d) => svg(`hand shade ${n}`, `<path d="${d}"/>`) + svg(`hand ${n}`, `<path d="${d}"/><path class="lit" d="${d.replace(/^M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+).*$/, 'M100 $2L$3 $4L$5 $6Z')}"/>`);
function watch() {
  const minutes = Array.from({ length: 60 }, (_, i) => (i % 5 ? ray(i * 6, 88.5, 92) : '')).join(''), hours = Array.from({ length: 12 }, (_, i) => (i ? ray(i * 30, i % 3 ? 82 : 77, 92) : '')).join('');
  return svg('face', `<circle class="ring" cx="100" cy="100" r="96.5"/><path class="min" d="${minutes}"/><path class="hr" d="${hours}"/><path class="hr" d="M96.200 23V8M103.800 23V8"/>`) + '<b></b>' + hand('hh', 'M98 113L95.800 64L100 52L104.200 64L102 113Z') + hand('mm', 'M98.300 116L96.900 30L100 17L103.100 30L101.700 116Z') + svg('hand ss', '<path d="M99.500 126L99.700 12H100.300L100.500 126Z"/><circle cx="100" cy="126" r="3.400"/><circle cx="100" cy="100" r="4.200"/><circle class="pin" cx="100" cy="100" r="1.500"/>');
}

export class Hud {
  constructor() { this.timer = null; const c = (this.clock = $('clock')); c.innerHTML = watch(); this.time = c.querySelector('b'); this.hands = ['hh', 'mm', 'ss'].map((n) => [...c.querySelectorAll(`.${n}`)]); this.at = []; }
  /** time: Israel's wall clock; ms: the same moment, for the seconds. */
  update(w, time, ms) {
    const kmh = Math.round(w.show * 3.6), lim = w.road?.limit, over = lim && kmh > lim + 3; set('speed', String(kmh)); document.body.classList.toggle('over', !!over); this.#limit(lim); const s = (ms / 1000) % 60, h = time.hour + s / 3600, turn = [(h % 12) * 30, ((h * 60) % 60) * 6, s * 6];
    turn.forEach((a, i) => { const q = a.toFixed(i === 2 ? 2 : 1); if (q !== this.at[i]) { this.at[i] = q; for (const e of this.hands[i]) e.style.transform = e.classList.contains('shade') ? `translate(1.2%,1.8%) rotate(${q}deg)` : `rotate(${q}deg)`; } }); if (this.time.textContent !== time.text) { this.time.textContent = time.text; this.clock.setAttribute('aria-label', time.text); }
    const t = trouble(w); if (t) set('note', t); $('note').hidden = !t; this.#sprint(w, kmh);
  }
  /** A new limit turns the sign over. */
  #limit(v) { const e = $('limit'), t = v ? String(v) : ''; if (t === this.lim) return; const was = this.lim; this.lim = t; e.hidden = !t; if (!was || !t) { e.textContent = t; return; } e.classList.remove('turn'); void e.offsetWidth; e.classList.add('turn'); clearTimeout(this.lt); this.lt = setTimeout(() => { e.textContent = this.lim; }, 260); }
  #sprint(w, v) { // 0-100 timer arms itself at a standstill
    const n = performance.now(); if (w.show < 0.2) this.timer = { t: null }; else if (this.timer && !this.timer.done) { this.timer.t ??= n; const s = (n - this.timer.t) / 1000; if (s > 20) this.timer = null; else if (v >= 100) { this.timer.done = true; set('sprint', `0–100 ב־${s.toFixed(1)} שנ׳`); $('sprint').classList.add('on'); setTimeout(() => $('sprint').classList.remove('on'), 8000); } }
  }
}
