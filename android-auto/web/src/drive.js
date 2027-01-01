import { plain } from './gov.js';
import { mx, my } from './streets.js';
import { nameOf, nearby, plugs, search } from './tomtom.js';
import { km, mins, move } from './nav.js';
import { svg, tight } from './icons.js';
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
const name = (e, v) => { if (e.getAttribute('aria-label') !== v) e.setAttribute('aria-label', v); };

const X = 'M6 6 18 18M18 6 6 18', BACK = 'M9 5 16 12 9 19';
/** Everything around the map: where to, which way, the next turn, and how the screen is divided. */
export class Drive {
  constructor({ world, nav, city, gov, streets, glass }) {
    Object.assign(this, { w: world, nav, city, gov, streets, glass }); this.#panes(); this.lang = 'he'; this.text = ''; this.seq = 0; this.insets = { l: 0, t: 0, r: 0, b: 0 };
    $('goBtn').addEventListener('click', () => (this.ask ? this.ask() : this.openGo())); $('goX').addEventListener('click', () => this.closeGo()); $('planX').addEventListener('click', () => { if (!nav.on) nav.stop(); this.openGo(); }); $('viewBtn').addEventListener('click', () => { city.toggle(); this.update(); });
    $('endBtn').addEventListener('click', () => this.end());
    $('turn').addEventListener('click', () => this.steps()); $('stepsX').addEventListener('click', () => { $('steps').hidden = true; });
    $('q').addEventListener('input', () => { this.text = $('q').value; this.#typed(); }); $('chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.#chip(b.dataset.c); });
    $('results').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const q = this.list[+b.dataset.i]; if (q.lat != null) { this.choose(q); return; } this.text = $('q').value = [q.name, q.addr].filter(Boolean).join(', '); this.#typed(true); }); $('ways').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { nav.pick = +b.dataset.i; for (const q of $('ways').children) q.setAttribute('aria-pressed', String(q === b)); } });
    $('startBtn').addEventListener('click', () => this.go()); $('addBtn').addEventListener('click', () => { const p = this.place; this.closeGo(); nav.via(p); this.#recent(p); });
    for (const k of ['home', 'work']) $(`${k}Btn`).addEventListener('click', () => { store.set(k, this.place); this.toast(k === 'home' ? 'נשמר כבית' : 'נשמר כעבודה'); });
    city.onPin = async (p) => { if (!world.key) return; this.openGo(); const n = await nameOf(p, world.key).catch(() => ({ name: 'נקודה במפה', addr: '' })); this.choose({ ...p, ...n }); };
    for (const [k, d] of [['goX', X], ['stepsX', X], ['menuX', X], ['planX', BACK]]) $(k).innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    nav.arrived = (d) => { this.toast(`הגעתם: ${d.name}`); city.close(); }; this.#keys();
  }
  /** A double tap reaches us as a zoom at a point: on an open panel it is one more touch there. */
  touch(x, y) { const e = document.elementFromPoint(x, y)?.closest('#go, #menu, #steps'); if (!e) return false; const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 }, t = document.elementFromPoint(x, y); t.dispatchEvent(new PointerEvent('pointerdown', o)); t.dispatchEvent(new PointerEvent('pointerup', o)); t.closest('button')?.dispatchEvent(new MouseEvent('click', o)); return true; }
  /** True while a panel lies over the picture. */
  get open() { return ['go', 'menu', 'steps'].some((k) => !$(k).hidden); }
  /** How every piece of glass comes and goes. */
  #panes() {
    const G = this.glass, free = () => !this.open && !this.planning, seen = () => !this.planning && !(this.open && this.H > this.W), side = { out: { x: -34, z: -46, ry: -64 }, hinge: -0.5 };
    this.p = { clock: G.add($('clock'), { clear: true, out: { x: -6, y: -10, rx: 70, s: 0.7 }, when: free }), pace: G.add($('pace'), { clear: true, out: { y: -20, rx: 80, s: 0.7 }, ax: -0.5, when: seen }), note: G.add($('note'), { out: { y: -8, rx: 88, s: 0.8 }, ax: -0.5, when: seen }), turn: G.add($('turn'), { out: { x: -12, y: -16, rx: 84, z: -20 }, when: free }), eta: G.add($('eta'), { out: { x: -46, ry: -74 }, when: free }), dock: G.add($('dock'), { out: { y: 22, rx: -84, z: -20 }, when: free }), go: G.add($('go'), side), menu: G.add($('menu'), side), steps: G.add($('steps'), side), toast: G.add($('toast'), { out: { y: 12, rx: -86, s: 0.8 }, ax: -0.5, when: () => $('toast').classList.contains('on') }) }; for (const k of ['go', 'menu', 'steps']) this.p[k].lean = 1.1; this.p.clock.lean = 0;
  }
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 4200); }

  /* ---- Screen ---- */
  /** One picture fills the screen; panels tell the city which part of it stays free. */
  layout(W, H) {
    this.W = W; this.H = H; const tall = H > W, I = this.insets, w = W - I.l - I.r, h = H - I.t - I.b, g = Math.max(3.9, Math.min(h, w * 0.62) / 100), S = document.documentElement.style, box = `left:${I.l}px;top:${I.t}px;width:${w}px;height:${h}px`; $('hud').style.cssText = $('nav').style.cssText = box; S.setProperty('--g', `${g}px`); S.setProperty('--u', `${Math.max(3.6, Math.min(h, w * 0.62, tall ? 620 : 1e4) / 100)}px`); document.body.classList.toggle('tall', tall); document.body.classList.toggle('planning', !!this.planning);
    this.g = g; this.#free();
  }
  /** The part of the picture that no panel covers. */
  #free() {
    const { W, H, g, insets: I } = this, tall = H > W, side = Math.min(W, Math.max(330, g * 92) + g * 3.6 + I.l), { open } = this; this.city.open2 = (this.planning || open) && !tall; document.documentElement.style.setProperty('--cx', this.city.open2 ? `${(side + W - I.r) / 2 - I.l}px` : '50%'); this.city.region = this.planning ? (tall ? [I.t + 8, 0, H * 0.54, 0] : [I.t + 8, I.r, I.b + 8, side]) : open && !tall ? [I.t + 8, I.r, I.b + 8, side] : tall ? [I.t + g * (this.nav.on ? 51 : 19), I.r, I.b + g * (this.nav.on ? 31 : 17), I.l] : [I.t + g * 24, I.r, I.b + 8, I.l + g * 50];
  }
  #room() { if (this.W) this.layout(this.W, this.H); }

  /* ---- Where to ---- */
  #keys() {
    const k = $('keys'); k.replaceChildren(); const row = (l) => { const r = el('div'); for (const [t, v, c] of l) { const b = el('button', c, t); b.dataset.v = v; r.append(b); } k.append(r); }; row([...'1234567890'].map((c) => [c, c])); for (const s of LETTERS[this.lang]) row([...s].map((c) => [c, c]));
    row([[this.lang === 'he' ? 'EN' : 'עב', 'lang', 'w'], ['רווח', ' ', 'space'], ['מחק', 'del', 'w'], ['נקה', 'clear', 'w']]);
    // A finger in a car rarely lands on the middle of a key: the nearest one counts, and it answers at the touch, not when the finger leaves.
    const press = (b) => { const v = b.dataset.v; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); if (v === 'lang') { this.lang = this.lang === 'he' ? 'en' : 'he'; this.#keys(); return; } this.text = v === 'del' ? this.text.slice(0, -1) : v === 'clear' ? '' : this.text + v; $('q').value = this.text; this.#typed(); };
    k.onpointerdown = (e) => { let b = e.target.closest('button'), d = 1e9; if (!b) for (const q of k.querySelectorAll('button')) { const r = q.getBoundingClientRect(), n = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (n < d) { d = n; b = q; } } if (b && !document.body.classList.contains('rolling')) { e.preventDefault(); press(b); } }; k.onclick = (e) => { if (e.detail === 0 && e.target.closest('button')) press(e.target.closest('button')); }; // a click without a pointer comes from a key or a reader
  }
  #plan(v) { this.planning = v; this.#room(); }
  openGo() { this.#plan(false); this.#face('find'); $('go').hidden = false; $('steps').hidden = true; document.body.classList.add('in-go'); this.text = $('q').value = ''; $('chips').hidden = false; this.#memory(); this.gov.open(); }
  closeGo() { this.#plan(false); $('go').hidden = true; document.body.classList.remove('in-go'); this.seq++; if (!this.nav.on) this.nav.stop(); this.city.marks = []; this.city.close(); this.#room(); }
  /** Closes whatever is on top; false when nothing was open. */
  back() { if (!$('steps').hidden) { $('steps').hidden = true; return true; } if ($('go').hidden) return false; if (this.face !== 'plan') this.closeGo(); else $('planX').click(); return true; }
  /** The two faces of the destination panel: the search, and the way there on its back. */
  #face(k) { const go = () => { $('find').hidden = k !== 'find'; $('plan').hidden = k !== 'plan'; }; if (this.face === k) { go(); return; } this.face = k; if ($('go').hidden) go(); else this.p.go.flip(go, 'ry'); }
  #memory() { const r = store.get('recent') ?? []; this.#show(r, r.length ? '' : this.w.key ? document.body.classList.contains('car') ? 'כתבו כתובת או שם מקום.' : 'כתבו כתובת או שם מקום. אפשר גם ללחוץ לחיצה ארוכה על המפה.' : 'צריך להכניס מפתח TomTom באפליקציה בטלפון.'); }
  /** Streets from the official list appear at once; the exact places with their distance follow from TomTom. */
  #typed(now = false) {
    clearTimeout(this.wait); const t = this.text.trim(), n = ++this.seq, key = this.w.key; $('chips').hidden = t.length > 0; if (t.length < 2) { this.#memory(); return; } const known = () => this.gov.suggest(t, this.towns()), need = 'לחיפוש צריך להכניס מפתח TomTom באפליקציה בטלפון.'; let got = null;
    const show = (hint) => { const l = got ?? [], have = new Set(l.map((q) => plain(`${q.name} ${q.addr}`))); this.#show([...l, ...known().filter((q) => !have.has(plain(`${q.name} ${q.addr}`))).slice(0, got ? Math.max(0, 8 - l.length) : 8)], hint); }; show(key ? '' : need); if (!this.gov.towns) this.gov.open().then(() => { if (n === this.seq) show(key ? '' : need); }); if (!key) return;
    this.wait = setTimeout(async () => { try { got = await search(t, this.w.pos, key); if (n === this.seq) show(got.length || this.list.length ? '' : 'לא נמצאו תוצאות.'); } catch (e) { if (n === this.seq) show(reason(e.status)); } }, now ? 0 : 350);
  }
  /** The towns around the car, nearest first. */
  towns() { const p = this.w.pos; if (!p) return []; const T = 2 ** 11, x = mx(p.lon) * T, y = my(p.lat) * T, out = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const t = this.streets.get(11, Math.floor(x) + i, Math.floor(y) + j); for (const q of t?.places ?? []) if (q.rank <= 2) out.push([Math.hypot(t.x + q.p.x / t.extent - x, t.y + q.p.y / t.extent - y), q.t]); } return out.sort((a, b) => a[0] - b[0]).map((q) => q[1]); }
  async #chip(c) {
    if (c === 'home' || c === 'work') { const p = store.get(c); if (p) this.choose(p); else this.toast(c === 'home' ? 'חפשו את הכתובת ולחצו ״שמור כבית״' : 'חפשו את הכתובת ולחצו ״שמור כעבודה״'); return; }
    const n = ++this.seq, near = c === 'park' && this.nav.dest ? this.nav.dest : this.w.pos; if (!near || !this.w.key) { this.#show([], this.w.key ? 'מחכה למיקום.' : 'צריך להכניס מפתח TomTom באפליקציה בטלפון.'); return; } this.#show([], 'מחפש בקרבת מקום');
    try { const l = await nearby(c, near, this.w.key); if (n !== this.seq) return; this.city.marks = l.map((p, i) => ({ lat: p.lat, lon: p.lon, tag: String(i + 1) })); if (l.length) this.city.open('fit'); this.#show(l, l.length ? '' : 'לא נמצא דבר קרוב.');
      if (c === 'charge') await Promise.all(l.slice(0, 6).filter((p) => p.ev).map(async (p) => { const q = await plugs(p.ev, this.w.key).catch(() => null); if (q?.all) { p.plugs = q; if (n === this.seq) this.#show(l, ''); } })); } catch (e) { if (n === this.seq) this.#show([], reason(e.status)); }
  }
  #show(list, hint) {
    this.list = list; const p = this.w.pos, box = $('results'); box.replaceChildren(...list.map((q, i) => { const b = el('button'); b.dataset.i = i; const t = el('span', 't'); t.append(el('b', '', q.name), el('small', '', [q.kw && `${Math.round(q.kw)} קילוואט`, q.addr].filter(Boolean).join(' · '))); b.append(t); if (q.plugs) b.append(el('em', q.plugs.free ? 'ok' : 'bad', `${q.plugs.free} מתוך ${q.plugs.all} פנויים`)); if (p && q.lat != null) b.append(el('i', '', km(Math.hypot(...project(q.lat, q.lon, p))))); return b; })); if (hint) box.append(el('p', '', hint));
  }
  async choose(p) {
    this.place = p; this.#face('plan'); put($('pName'), p.name); put($('pAddr'), p.addr ?? ''); $('addBtn').hidden = !this.nav.on; $('startBtn').disabled = true; $('ways').replaceChildren(el('p', '', this.w.pos ? 'מחשב מסלול' : 'מחכה למיקום')); if (!this.w.pos || !this.w.key) return;
    if (this.nav.on) { put($('startBtn'), 'החלף יעד'); $('startBtn').disabled = false; $('ways').replaceChildren(); return; } put($('startBtn'), 'סע'); this.#plan(true); const ok = await this.nav.plan([p]); if (this.place !== p) return; if (!ok) { $('ways').replaceChildren(el('p', '', this.nav.err === 400 ? 'לא נמצאה דרך לשם.' : reason(this.nav.err))); return; }
    this.city.marks = []; this.#ways(); this.city.open('fit'); $('startBtn').disabled = false;
  }
  replan() { if (!$('go').hidden && this.face === 'plan' && !this.nav.on) this.choose(this.place); }
  #ways() {
    const n = this.nav, now = Date.now(); $('ways').replaceChildren(...n.list.map((r, i) => { const b = el('button'); b.dataset.i = i; b.style.setProperty('--n', i); b.setAttribute('aria-pressed', String(i === n.pick)); b.append(el('b', '', mins(r.time)), el('span', '', `${km(r.len)} · הגעה ${israelTime(now + r.time * 1000).text}${r.via ? ` · דרך ${r.via}` : ''}${r.toll ? ' · כביש אגרה' : ''}`), el('em', r.delay > 300 ? 'bad' : r.delay > 60 ? 'wait' : 'ok', r.delay > 60 ? `עיכוב ${mins(r.delay)}` : 'בלי עיכובים')); return b; }));
  }
  #recent(p) { const keep = ({ id, name, addr, lat, lon, drive }) => ({ id, name, addr, lat, lon, drive }); store.set('recent', [keep(p), ...(store.get('recent') ?? []).filter((q) => q.name !== p.name || q.addr !== p.addr)].slice(0, 10)); }
  async go() { const p = this.place, n = this.nav; if (n.on) { n.on = false; if (!(await n.plan([p]))) { this.toast(reason(n.err)); return; } } n.start(); this.#recent(p); this.closeGo(); }
  end() { this.nav.stop(); this.city.close(); this.#room(); }

  /* ---- On the way ---- */
  steps() { const v = this.nav.view; if (!v) return; $('stepsList').replaceChildren(...v.steps.slice(0, 40).map((s, i) => { const m = move(s), li = el('li'), a = el('span', 'a'); a.innerHTML = svg(m, '1.7em'); const t = el('span', 't'); t.append(el('b', '', m.text), el('small', '', s.street || s.sign || s.roads[0] || '')); li.append(a, t, el('i', '', km(s.at - this.nav.s))); if ($('steps').hidden) li.style.setProperty('--n', i); else li.style.animation = 'none'; return li; })); $('steps').hidden = false; }
  #turn(v, m) {
    put($('tDist'), v.off ? 'מחשב מסלול' : v.dist < 18 ? 'עכשיו' : km(v.dist)); put($('tText'), v.next.street || v.next.sign || (v.next.roads?.[0] ? `כביש ${v.next.roads[0]}` : m.text)); put($('tExit'), v.next.exit ? `יציאה ${v.next.exit}` : m.exit ? `יציאה ${m.exit} בכיכר` : '');
    const ln = (v.lanes ?? []).map((l) => `${l.go ?? ''}${l.dirs.join()}`).join('|'); if (ln !== this.lanes) { this.lanes = ln; const D = { STRAIGHT: ['straight', 'right'], SLIGHT_RIGHT: ['bear', 'right'], RIGHT: ['turn', 'right'], SHARP_RIGHT: ['sharp', 'right'], RIGHT_U_TURN: ['uturn', 'right'], SLIGHT_LEFT: ['bear', 'left'], LEFT: ['turn', 'left'], SHARP_LEFT: ['sharp', 'left'], LEFT_U_TURN: ['uturn', 'left'] }; $('tLanes').replaceChildren(...(v.lanes ?? []).map((l) => { const s = el('span', l.go ? 'on' : ''), d = D[l.go ?? l.dirs[0]] ?? D.STRAIGHT; s.innerHTML = tight({ icon: d[0], side: d[1] }); return s; })); } $('tLanes').hidden = !v.lanes?.length || !v.lanes.some((l) => l.go);
  }
  update() {
    if (this.W) this.#free(); const { nav } = this, v = nav.view, on = nav.on && !!v; document.body.classList.toggle('guiding', on); $('turn').hidden = $('eta').hidden = !on; name($('viewBtn'), this.city.want ? 'חזרה לרכב' : on ? 'כל המסלול' : 'מלמעלה'); const tab = !$('menu').hidden ? 2 : this.city.want ? 1 : 0; if (tab !== this.tab) { this.tab = tab; $('dock').style.setProperty('--i', tab); ['goBtn', 'viewBtn', 'menuBtn'].forEach((k, i) => $(k).classList.toggle('on', i === tab)); } document.body.classList.toggle('in-city', !!this.city.want); if (on !== this.wasOn) { this.wasOn = on; this.#room(); } name($('goBtn'), on ? 'עצירה בדרך' : 'לאן נוסעים?'); if (!on) { this.last = ''; return; }
    const m = move(v.next), id = `${v.next.code}${v.next.at}${v.then?.at ?? ''}`, { turn } = this.p, words = () => {
      const v = nav.view; if (!v) return; const m = move(v.next); $('tIcon').innerHTML = tight(m); $('tThen').hidden = !v.then; if (v.then) $('tThenIcon').innerHTML = tight(move(v.then)); this.#turn(v, m);
    }; if (id !== this.last) { const first = !this.last; this.last = id; if (first) words(); else turn.flip(words); } else if (!turn.turning) this.#turn(v, m);
    const low = $('tLanes').hidden; $('tThen').classList.toggle('alone', low); put($('eTime'), israelTime(v.eta).text); put($('eLeft'), `${mins(v.time)} · ${km(v.left)}`); const d = $('eDelay'); put(d, v.jam ? `${v.jam.kind === 'ROAD_WORK' ? 'עבודות' : v.jam.kind === 'ROAD_CLOSURE' ? 'כביש חסום' : 'פקק'} ${v.jam.dist > 100 ? `בעוד ${km(v.jam.dist)}` : mins(v.jam.delay)}` : 'הדרך פנויה'); d.className = v.jam ? (v.jam.delay > 300 ? 'bad' : 'wait') : 'ok';
    if (!$('steps').hidden && performance.now() - (this.st ?? 0) > 2000) { this.st = performance.now(); this.steps(); }
  }
}
