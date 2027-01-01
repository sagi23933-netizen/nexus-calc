import { plain } from './gov.js';
import { km } from './nav.js';
import { project } from './geo.js';
import { nearby, search } from './tomtom.js';
import { reason } from './status.js';

const NEAR = { fuel: 'תחנות דלק קרובות', charge: 'עמדות טעינה קרובות', park: 'חניה קרובה', food: 'אוכל קרוב' }, NO_KEY = 'לחיפוש צריך להכניס מפתח TomTom באפליקציה בטלפון.';
/**
 * The search behind the car's own keyboard. The car sends what was typed and shows the lines it gets back; everything is looked up here.
 * send({ list: [{ t, s, k }], hint, busy }): title, second line, kind of each line. done(): a place was chosen.
 */
export class Finder {
  constructor({ world, gov, drive, store, send, done }) { Object.assign(this, { w: world, gov, drive, store, send, done }); this.seq = 0; this.list = []; }
  #far(q) { const p = this.w.pos; return p && q.lat != null ? km(Math.hypot(...project(q.lat, q.lon, p))) : ''; }
  #show(list, hint = '', busy = false) { this.list = list; this.send({ list: list.map((q) => ({ t: q.name || q.addr || 'נקודה במפה', s: [this.#far(q), q.kw && `${Math.round(q.kw)} קילוואט`, q.addr].filter(Boolean).join(' · '), k: q.k ?? (q.lat == null ? 'street' : 'place') })), hint, busy }); }
  /** What to offer before a letter is typed. */
  #start() {
    const { store } = this, own = [['home', 'בית'], ['work', 'עבודה']].flatMap(([k, n]) => { const p = store.get(k); return p ? [{ ...p, k, name: n, addr: [p.name, p.addr].filter(Boolean).join(', '), place: p }] : []; }), near = this.w.key ? ['fuel', 'charge'].map((k) => ({ k, name: NEAR[k], near: k })) : [];
    this.#show([...own, ...near, ...(store.get('recent') ?? []).map((p) => ({ ...p, k: 'recent' }))], this.w.key ? '' : NO_KEY);
  }
  /** Streets of the official list at once, the exact places from TomTom right after them. */
  find(text, now = false) {
    const t = (text ?? '').trim(), n = ++this.seq, { key } = this.w; clearTimeout(this.wait); if (!t) { this.#start(); return; } let got = null;
    const show = (hint, busy) => { const l = got ?? [], have = new Set(l.map((q) => plain(`${q.name} ${q.addr}`))), known = t.length < 2 ? [] : this.gov.suggest(t, this.drive.towns()).filter((q) => !have.has(plain(`${q.name} ${q.addr}`))); this.#show([...l, ...known].slice(0, 10), hint, busy); };
    show(key ? '' : NO_KEY, !!key); if (!this.gov.towns) this.gov.open().then(() => { if (n === this.seq) show(key ? '' : NO_KEY, !!key && !got); }); if (!key) return;
    this.wait = setTimeout(async () => { try { got = await search(t, this.w.pos, key); if (n === this.seq) show(got.length || this.list.length ? '' : 'לא נמצאו תוצאות.'); } catch (e) { if (n === this.seq) { got = []; show(reason(e.status)); } } }, now ? 0 : 250);
  }
  /** A line was touched. */
  async take(i) {
    const q = this.list[i]; if (!q) return; const n = ++this.seq; clearTimeout(this.wait);
    if (q.near) { if (!this.w.pos) { this.#show([], 'מחכה למיקום.'); return; } this.#show([], '', true); try { const l = await nearby(q.near, this.w.pos, this.w.key); if (n === this.seq) this.#show(l, l.length ? '' : 'לא נמצא דבר קרוב.'); } catch (e) { if (n === this.seq) this.#show([], reason(e.status)); } return; }
    let p = q.place ?? q; if (p.lat == null) { if (!this.w.key) { this.#show([], NO_KEY); return; } const t = [p.name, p.addr].filter(Boolean).join(', '); this.#show([], '', true); try { const l = await search(t, this.w.pos, this.w.key); if (n !== this.seq) return; if (!l.length) { this.#show([], 'לא נמצאו תוצאות.'); return; } p = l[0]; } catch (e) { if (n === this.seq) this.#show([], reason(e.status)); return; } } // a street of the official list: the map knows where it is
    const { k: _, place: __, ...clean } = p; this.done(); this.drive.openGo(); this.drive.choose(clean);
  }
}
