import { nameOf, nearby, plugs, search } from './tomtom.js';
import { km, mins, move } from './nav.js';
import { svg } from './icons.js';
import { project } from './geo.js';
import { israelTime } from './sun.js';
import { reason } from './status.js';

const $ = (id) => document.getElementById(id), KEY = 'zeekr-self-nav';
/** Small facts that outlive the app: home, work, recent places, the drive in progress. */
export const store = {
  all() { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } }, get(k) { return this.all()[k] ?? null; },
  set(k, v) { try { localStorage.setItem(KEY, JSON.stringify({ ...this.all(), [k]: v })); } catch { /* nothing to remember with */ } },
};
const LETTERS = { he: ['קראטוןםפ', 'שדגכעיחלךף', 'זסבהנמצתץ'], en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const put = (e, v) => { if (e.textContent !== v) e.textContent = v; };

/** Everything around the map: where to, which way, the next turn, and how the screen is divided. */
export class Drive {
  constructor({ world, nav, map, resize }) {
    Object.assign(this, { w: world, nav, map, resize }); this.layout = 'split'; this.lang = 'he'; this.text = ''; this.seq = 0; this.insets = { l: 0, t: 0, r: 0, b: 0 };
    $('goBtn').addEventListener('click', () => this.openGo()); $('goX').addEventListener('click', () => this.closeGo()); $('planX').addEventListener('click', () => { if (!nav.on) nav.stop(); this.openGo(); }); $('viewBtn').addEventListener('click', () => this.setLayout({ split: 'world', world: 'map', map: 'split' }[this.layout], true));
    $('endBtn').addEventListener('click', () => this.end()); $('overBtn').addEventListener('click', () => map.overview(null)); $('hereBtn').addEventListener('click', () => map.follow()); $('inBtn').addEventListener('click', () => map.zoomBy(0.8)); $('outBtn').addEventListener('click', () => map.zoomBy(-0.8));
    $('turn').addEventListener('click', () => this.steps()); $('stepsX').addEventListener('click', () => { $('steps').hidden = true; });
    $('q').addEventListener('input', () => { this.text = $('q').value; this.#typed(); }); $('chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.#chip(b.dataset.c); });
    $('results').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) this.choose(this.list[+b.dataset.i]); }); $('ways').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { nav.pick = +b.dataset.i; this.#ways(); } });
    $('startBtn').addEventListener('click', () => this.go()); $('addBtn').addEventListener('click', () => { const p = this.place; this.closeGo(); nav.via(p); this.#recent(p); });
    for (const k of ['home', 'work']) $(`${k}Btn`).addEventListener('click', () => { store.set(k, this.place); this.toast(k === 'home' ? 'נשמר כבית' : 'נשמר כעבודה'); });
    map.onPin = async (p) => { if (!world.key) return; this.openGo(); const n = await nameOf(p, world.key).catch(() => ({ name: 'נקודה במפה', addr: '' })); this.choose({ ...p, ...n }); };
    nav.arrived = (d) => { this.toast(`הגעתם: ${d.name}`); map.follow(); }; this.#keys();
  }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 4200); }

  /* ---- Screen ---- */
  setLayout(v, tell) { this.layout = v; this.onLayout?.(v); this.resize(); if (tell) this.toast({ split: 'עולם ומפה', world: 'עולם מלא', map: 'מפה מלאה' }[v]); }
  /** Divide the window; returns the part that the 3D world gets. */
  divide(W, H) {
    const tall = H > W, I = this.insets, v = this.layout, g = Math.max(3.9, Math.min(H - I.t - I.b, (W - I.l - I.r) * 0.62) / 100), side = Math.min(W, Math.max(330, g * 92) + I.r), pl = this.planning, stage = pl ? [0, 0, 0, 0] : v === 'world' ? [0, 0, W, H] : v === 'map' ? [0, 0, 0, 0] : tall ? [0, 0, W, Math.round(H * 0.5)] : [0, 0, Math.round(W * 0.54), H], m = pl ? (tall ? [0, 0, W, Math.round(H * 0.46)] : [0, 0, W - side, H]) : v === 'world' ? [0, 0, 0, 0] : v === 'map' ? [0, 0, W, H] : tall ? [0, stage[3], W, H - stage[3]] : [stage[2], 0, W - stage[2], H];
    const box = (e, [l, t, w, h]) => { e.style.cssText = w ? `left:${l}px;top:${t}px;width:${w}px;height:${h}px` : 'display:none'; }; box($('view'), stage); box($('map'), m); const hud = v === 'map' ? m : stage, S = document.documentElement.style, edge = (x, y, w, h) => [Math.max(I.l - x, 0), Math.max(I.t - y, 0), Math.max(I.r - (W - x - w), 0), Math.max(I.b - (H - y - h), 0)];
    const e = edge(...hud); $('hud').style.cssText = `left:${hud[0] + e[0]}px;top:${hud[1] + e[1]}px;width:${hud[2] - e[0] - e[2]}px;height:${hud[3] - e[1] - e[3]}px`; const n = v === 'split' ? m : [0, 0, W, H], q = edge(...n); $('nav').style.cssText = `left:${n[0] + q[0]}px;top:${n[1] + q[1]}px;width:${n[2] - q[0] - q[2]}px;height:${n[3] - q[1] - q[3]}px`;
    S.setProperty('--g', `${g}px`); S.setProperty('--u', `${Math.max(3.6, Math.min(hud[3] - e[1] - e[3], (hud[2] - e[0] - e[2]) * (v === 'split' ? 0.8 : 0.62), v === 'split' && tall ? 560 : 1e4) / 100)}px`); document.body.dataset.layout = v; document.body.classList.toggle('tall', tall); document.body.classList.toggle('planning', !!pl);
    if (m[2]) { this.map.resize(m[2], m[3], Math.min(devicePixelRatio, 1.5)); this.map.pad = pl ? [g * 10, g * 8, g * 8, g * 8] : [g * 28, g * 14, g * 34, g * 14]; } this.shown = stage[2] > 0; return stage;
  }

  /* ---- Where to ---- */
  #keys() {
    const k = $('keys'); k.replaceChildren(); const row = (l) => { const r = el('div'); for (const [t, v, c] of l) { const b = el('button', c, t); b.dataset.v = v; r.append(b); } k.append(r); }; row([...'1234567890'].map((c) => [c, c])); for (const s of LETTERS[this.lang]) row([...s].map((c) => [c, c]));
    row([[this.lang === 'he' ? 'EN' : 'עב', 'lang', 'w'], ['רווח', ' ', 'space'], ['מחק', 'del', 'w'], ['נקה', 'clear', 'w']]);
    k.onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v == null) return; if (v === 'lang') { this.lang = this.lang === 'he' ? 'en' : 'he'; this.#keys(); return; } this.text = v === 'del' ? this.text.slice(0, -1) : v === 'clear' ? '' : this.text + v; $('q').value = this.text; this.#typed(); };
  }
  #plan(v) { if (!!this.planning === v) return; this.planning = v; this.resize(); }
  openGo() { this.#plan(false); $('go').hidden = false; $('plan').hidden = true; $('find').hidden = false; $('steps').hidden = true; document.body.classList.add('in-go'); this.text = $('q').value = ''; this.#memory(); }
  closeGo() { this.#plan(false); $('go').hidden = true; document.body.classList.remove('in-go'); this.seq++; if (!this.nav.on) { this.nav.stop(); this.map.follow(); } else this.map.follow(); this.map.marks = []; }
  #memory() { const r = store.get('recent') ?? []; this.#show(r, r.length ? '' : this.w.key ? 'כתבו כתובת או שם מקום. אפשר גם ללחוץ לחיצה ארוכה על המפה.' : 'צריך להכניס מפתח TomTom באפליקציה בטלפון.'); }
  #typed() {
    clearTimeout(this.wait); const t = this.text.trim(), n = ++this.seq; if (t.length < 2) { this.#memory(); return; } if (!this.w.key) { this.#show([], 'צריך להכניס מפתח TomTom באפליקציה בטלפון.'); return; }
    this.wait = setTimeout(async () => { try { const l = await search(t, this.w.pos, this.w.key); if (n === this.seq) this.#show(l, l.length ? '' : 'לא נמצאו תוצאות.'); } catch (e) { if (n === this.seq) this.#show([], reason(e.status)); } }, 350);
  }
  async #chip(c) {
    if (c === 'home' || c === 'work') { const p = store.get(c); if (p) this.choose(p); else this.toast(c === 'home' ? 'חפשו את הכתובת ולחצו ״שמור כבית״' : 'חפשו את הכתובת ולחצו ״שמור כעבודה״'); return; }
    const n = ++this.seq, near = c === 'park' && this.nav.dest ? this.nav.dest : this.w.pos; if (!near || !this.w.key) { this.#show([], this.w.key ? 'מחכה למיקום.' : 'צריך להכניס מפתח TomTom באפליקציה בטלפון.'); return; } this.#show([], 'מחפש בקרבת מקום');
    try { const l = await nearby(c, near, this.w.key); if (n !== this.seq) return; this.map.marks = l.map((p, i) => ({ lat: p.lat, lon: p.lon, tag: String(i + 1) })); this.#show(l, l.length ? '' : 'לא נמצא דבר קרוב.');
      if (c === 'charge') await Promise.all(l.slice(0, 6).filter((p) => p.ev).map(async (p) => { const q = await plugs(p.ev, this.w.key).catch(() => null); if (q?.all) { p.plugs = q; if (n === this.seq) this.#show(l, ''); } })); } catch (e) { if (n === this.seq) this.#show([], reason(e.status)); }
  }
  #show(list, hint) {
    this.list = list; const p = this.w.pos, box = $('results'); box.replaceChildren(...list.map((q, i) => { const b = el('button'); b.dataset.i = i; const t = el('span', 't'); t.append(el('b', '', q.name), el('small', '', [q.kw && `${Math.round(q.kw)} קילוואט`, q.addr].filter(Boolean).join(' · '))); b.append(t); if (q.plugs) b.append(el('em', q.plugs.free ? 'ok' : 'bad', `${q.plugs.free} מתוך ${q.plugs.all} פנויים`)); if (p) b.append(el('i', '', km(Math.hypot(...project(q.lat, q.lon, p))))); return b; })); if (hint) box.append(el('p', '', hint));
  }
  async choose(p) {
    this.place = p; $('find').hidden = true; $('plan').hidden = false; put($('pName'), p.name); put($('pAddr'), p.addr ?? ''); $('addBtn').hidden = !this.nav.on; $('startBtn').disabled = true; $('ways').replaceChildren(el('p', '', this.w.pos ? 'מחשב מסלול' : 'מחכה למיקום')); if (!this.w.pos || !this.w.key) return;
    if (this.nav.on) { put($('startBtn'), 'החלף יעד'); $('startBtn').disabled = false; $('ways').replaceChildren(); return; } put($('startBtn'), 'סע'); this.#plan(true); const ok = await this.nav.plan([p]); if (this.place !== p) return; if (!ok) { $('ways').replaceChildren(el('p', '', this.nav.err === 400 ? 'לא נמצאה דרך לשם.' : reason(this.nav.err))); return; }
    this.#ways(); this.map.overview(null); $('startBtn').disabled = false;
  }
  replan() { if (!$('go').hidden && !$('plan').hidden && !this.nav.on) this.choose(this.place); }
  #ways() {
    const n = this.nav, now = Date.now(); $('ways').replaceChildren(...n.list.map((r, i) => { const b = el('button'); b.dataset.i = i; b.setAttribute('aria-pressed', String(i === n.pick)); b.append(el('b', '', mins(r.time)), el('span', '', `${km(r.len)} · הגעה ${israelTime(now + r.time * 1000).text}${r.via ? ` · דרך ${r.via}` : ''}${r.toll ? ' · כביש אגרה' : ''}`), el('em', r.delay > 300 ? 'bad' : r.delay > 60 ? 'wait' : 'ok', r.delay > 60 ? `עיכוב ${mins(r.delay)}` : 'בלי עיכובים')); return b; })); this.map.follow(); this.map.overview(null);
  }
  #recent(p) { const keep = ({ id, name, addr, lat, lon, drive }) => ({ id, name, addr, lat, lon, drive }); store.set('recent', [keep(p), ...(store.get('recent') ?? []).filter((q) => q.name !== p.name || q.addr !== p.addr)].slice(0, 10)); }
  async go() { const p = this.place, n = this.nav; if (n.on) { n.on = false; if (!(await n.plan([p]))) { this.toast(reason(n.err)); return; } } n.start(); this.#recent(p); this.closeGo(); if (this.layout === 'world') this.setLayout('split'); }
  end() { this.nav.stop(); this.map.follow(); }

  /* ---- On the way ---- */
  steps() { const v = this.nav.view; if (!v) return; $('stepsList').replaceChildren(...v.steps.slice(0, 40).map((s) => { const m = move(s), li = el('li'), a = el('span', 'a'); a.innerHTML = svg(m, '1.7em'); const t = el('span', 't'); t.append(el('b', '', m.text), el('small', '', s.street || s.sign || s.roads[0] || '')); li.append(a, t, el('i', '', km(s.at - this.nav.s))); return li; })); $('steps').hidden = false; }
  update() {
    const { nav, map } = this, v = nav.view, on = nav.on && !!v; document.body.classList.toggle('guiding', on); $('turn').hidden = $('eta').hidden = !on; $('hereBtn').hidden = map.mode === 'follow' || this.layout === 'world'; $('overBtn').hidden = !on || this.layout === 'world' || map.mode !== 'follow'; put($('goBtn'), on ? 'עצירה בדרך' : 'לאן נוסעים?'); if (!on) { this.last = ''; return; }
    const m = move(v.next), id = `${v.next.code}${v.next.at}${v.then?.at ?? ''}`; if (id !== this.last) { this.last = id; $('tIcon').innerHTML = svg(m); $('tThen').hidden = !v.then; if (v.then) $('tThenIcon').innerHTML = svg(move(v.then)); }
    put($('tDist'), v.off ? 'מחשב מסלול' : km(v.dist)); put($('tText'), v.next.street || v.next.sign || (v.next.roads?.[0] ? `כביש ${v.next.roads[0]}` : m.text)); put($('tExit'), v.next.exit ? `יציאה ${v.next.exit}` : m.exit ? `יציאה ${m.exit} בכיכר` : '');
    const ln = (v.lanes ?? []).map((l) => `${l.go ?? ''}${l.dirs.join()}`).join('|'); if (ln !== this.lanes) { this.lanes = ln; const D = { STRAIGHT: ['straight', 'right'], SLIGHT_RIGHT: ['bear', 'right'], RIGHT: ['turn', 'right'], SHARP_RIGHT: ['sharp', 'right'], RIGHT_U_TURN: ['uturn', 'right'], SLIGHT_LEFT: ['bear', 'left'], LEFT: ['turn', 'left'], SHARP_LEFT: ['sharp', 'left'], LEFT_U_TURN: ['uturn', 'left'] }; $('tLanes').replaceChildren(...(v.lanes ?? []).map((l) => { const s = el('span', l.go ? 'on' : ''), d = D[l.go ?? l.dirs[0]] ?? D.STRAIGHT; s.innerHTML = svg({ icon: d[0], side: d[1] }); return s; })); } $('tLanes').hidden = !v.lanes?.length || !v.lanes.some((l) => l.go);
    put($('eTime'), israelTime(v.eta).text); put($('eLeft'), `${mins(v.time)} · ${km(v.left)}`); const d = $('eDelay'); put(d, v.jam ? `${v.jam.kind === 'ROAD_WORK' ? 'עבודות' : v.jam.kind === 'ROAD_CLOSURE' ? 'כביש חסום' : 'פקק'} ${v.jam.dist > 100 ? `בעוד ${km(v.jam.dist)}` : 'כאן'}, ${mins(v.jam.delay)}` : 'הדרך פנויה'); d.className = v.jam ? (v.jam.delay > 300 ? 'bad' : 'wait') : 'ok';
    if (!$('steps').hidden && performance.now() - (this.st ?? 0) > 2000) { this.st = performance.now(); this.steps(); }
  }
}
