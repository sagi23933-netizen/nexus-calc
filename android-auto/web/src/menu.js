import { status } from './status.js';
import { weatherName } from './hud.js';

const SAVE = 'zeekr-self', load = () => { try { return JSON.parse(localStorage.getItem(SAVE)) ?? {}; } catch { return {}; } };
/** The on-screen menu: what is live right now, how it looks, and an optional test drive that is always off at launch. */
export class Menu {
  constructor(engine, { onTest, onCamera, onQuality, feeds }) {
    this.e = engine; this.feeds = feeds; this.saved = load(); this.panel = document.getElementById('menu'); this.open = document.getElementById('menuBtn'); this.lines = [...document.querySelectorAll('#live li')].map((li) => li.querySelector('b')); this.rate = document.getElementById('rate'); this.test = document.getElementById('test');
    this.on = { camera: onCamera, quality: onQuality, test: (v) => { this.test.hidden = v !== 'on'; onTest(v === 'on'); } };
    this.open.addEventListener('click', () => this.show(true)); document.getElementById('menuX').addEventListener('click', () => this.show(false)); document.getElementById('zero').addEventListener('click', () => { engine.resetTrip(); this.show(false); });
    this.panel.addEventListener('click', (ev) => { const b = ev.target.closest('button[data-v]'); if (b) this.pick(b.parentElement.dataset.k, b.dataset.v, true); });
    for (const k of ['camera', 'quality']) if (this.saved[k]) this.pick(k, this.saved[k]);
    addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.show(false); });
  }
  show(v) { this.panel.hidden = !v; this.open.hidden = v; document.body.classList.toggle('in-menu', v); if (v) { this.update(); document.getElementById('menuX').focus({ preventScroll: true }); } }
  mark(k, v) { for (const b of this.panel.querySelectorAll(`[data-k="${k}"] button`)) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }
  pick(k, v, save) {
    this.mark(k, v); if (this.on[k]) this.on[k](v); else this.e.demo[k] = k === 'scene' ? v : v === 'real' ? null : +v; if (k === 'scene') this.e.replant();
    if (save && (k === 'camera' || k === 'quality')) { this.saved[k] = v; try { localStorage.setItem(SAVE, JSON.stringify(this.saved)); } catch { /* private mode: nothing to remember */ } }
  }
  update() {
    if (this.panel.hidden) return; const w = this.e.world, rows = status(w, this.feeds, Date.now(), weatherName(w.weather.code));
    rows.forEach(([, s, t], i) => { const b = this.lines[i]; if (b.textContent !== t) b.textContent = t; b.className = s; }); const q = this.e.quality; this.rate.textContent = q.fps ? `${Math.round(q.fps)} תמונות בשנייה, רמה ${6 - q.level} מתוך 6` : '';
  }
}
