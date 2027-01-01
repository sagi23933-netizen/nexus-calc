import { status } from './status.js';
import { weatherName } from './hud.js';

const KEPT = ['camera', 'quality', 'voice', 'tolls', 'motorways'];
const SAVE = 'zeekr-self', load = () => { try { return JSON.parse(localStorage.getItem(SAVE)) ?? {}; } catch { return {}; } };
/** The on-screen menu: what is live right now, and how it looks. */
export class Menu {
  constructor(engine, { onCamera, onQuality, onVoice, onRoute, feeds }) {
    this.e = engine; this.feeds = feeds; this.saved = load(); this.panel = document.getElementById('menu'); this.open = document.getElementById('menuBtn'); this.lines = [...document.querySelectorAll('#live li')].map((li) => li.querySelector('b')); this.rate = document.getElementById('rate');
    this.on = { camera: onCamera, quality: onQuality, voice: onVoice, tolls: (v) => onRoute('tolls', v), motorways: (v) => onRoute('motorways', v) };
    this.open.addEventListener('click', () => this.show(true)); document.getElementById('menuX').addEventListener('click', () => this.show(false)); [...this.panel.children].forEach((e, i) => e.style.setProperty('--n', Math.min(i, 9)));
    this.panel.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-v]'); if (b) this.pick(b.parentElement.dataset.k, b.dataset.v, true); });
    for (const k of KEPT) if (this.saved[k]) this.pick(k, this.saved[k]);
    addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.show(false); });
  }
  show(v) { this.panel.hidden = !v; document.body.classList.toggle('in-menu', v); if (v) { this.update(); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('menuX').focus({ preventScroll: true }))); } }
  back() { if (this.panel.hidden) return false; this.show(false); return true; }
  mark(k, v) { for (const b of this.panel.querySelectorAll(`[data-k="${k}"] button`)) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }
  pick(k, v, save) {
    this.mark(k, v); this.on[k]?.(v);
    if (save && KEPT.includes(k)) this.keep(k, v);
  }
  /** Remember a choice for the next launch. */
  keep(k, v) {
    this.mark(k, v); if (this.saved[k] === v) return; this.saved[k] = v; try { localStorage.setItem(SAVE, JSON.stringify(this.saved)); } catch { /* private mode: nothing to remember */ }
  }
  update() {
    if (this.panel.hidden) return; const w = this.e.world, rows = status(w, this.feeds, Date.now(), weatherName(w.weather.code), this.e.streets);
    rows.forEach(([, s, t], i) => { const b = this.lines[i]; if (b.textContent !== t) b.textContent = t; b.className = s; }); const q = this.e.quality; this.rate.textContent = q.fps ? `${Math.round(q.fps)} תמונות בשנייה, רמה ${6 - q.level} מתוך 6` : '';
  }
}
