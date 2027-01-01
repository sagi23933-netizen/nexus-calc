/** Road sign faces on a 256-unit square: one drawing for the sign at the roadside and for its card on the screen. */
const poly = (c, n, r, a0, fill) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.closePath(); c.fill(); };
const text = (c, t, px, y, ink) => { c.fillStyle = ink; c.font = `800 ${px}px "Heebo Variable", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 128, y); };
const dot = (c, x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
export const LIMITS = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
export const FACES = {
  stop(c) { poly(c, 8, 126, Math.PI / 8, '#fff'); poly(c, 8, 114, Math.PI / 8, '#c4161c'); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(100, 92, 40, 78, 14); c.roundRect(82, 104, 14, 60, 7); c.roundRect(144, 66, 12, 70, 6); c.roundRect(128, 52, 12, 70, 6); c.roundRect(112, 50, 12, 70, 6); c.roundRect(97, 62, 12, 66, 6); c.fill(); },
  give_way(c) { poly(c, 3, 126, Math.PI / 2, '#c4161c'); poly(c, 3, 78, Math.PI / 2, '#fff'); },
  crossing(c) { c.fillStyle = '#1459b3'; c.beginPath(); c.roundRect(8, 8, 240, 240, 22); c.fill(); poly(c, 3, 108, -Math.PI / 2, '#fff'); dot(c, 128, 84, 11, '#111'); c.lineWidth = 12; c.strokeStyle = '#111'; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 100); c.lineTo(126, 132); c.lineTo(108, 164); c.moveTo(126, 132); c.lineTo(146, 164); c.moveTo(108, 122); c.lineTo(128, 106); c.lineTo(148, 122); c.stroke(); },
  /** The state of the lamps is not known, so none of them is lit more than the others. */
  traffic_signals(c) { c.fillStyle = '#15181c'; c.beginPath(); c.roundRect(72, 6, 112, 244, 34); c.fill(); dot(c, 128, 54, 29, '#e0453c'); dot(c, 128, 128, 29, '#eeb02c'); dot(c, 128, 202, 29, '#36b06b'); },
  speed_camera(c) { c.fillStyle = '#f2b21b'; c.beginPath(); c.roundRect(8, 8, 240, 240, 40); c.fill(); c.fillStyle = '#15181c'; c.beginPath(); c.roundRect(50, 78, 156, 112, 20); c.roundRect(84, 58, 52, 34, 10); c.fill(); dot(c, 128, 134, 40, '#f2b21b'); dot(c, 128, 134, 25, '#15181c'); },
  danger(c) { poly(c, 3, 128, -Math.PI / 2, '#c4161c'); c.save(); c.translate(0, 4); poly(c, 3, 84, -Math.PI / 2, '#fff'); c.restore(); text(c, '!', 96, 138, '#111'); },
  closed(c) { dot(c, 128, 128, 124, '#c4161c'); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(48, 104, 160, 48, 8); c.fill(); },
  ...Object.fromEntries(LIMITS.map((v) => [`limit${v}`, (c) => { dot(c, 128, 128, 124, '#c4161c'); dot(c, 128, 128, 96, '#fff'); text(c, String(v), v > 99 ? 96 : 124, 136, '#111'); }])),
}; FACES.crossing_sign = FACES.crossing;
/** A street's name plate, with an arrow to the side it lies on. */
export function street(c, side) { c.fillStyle = '#123f9e'; c.beginPath(); c.roundRect(8, 8, 240, 240, 56); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 26; c.lineCap = c.lineJoin = 'round'; const d = side < 0 ? -1 : 1; c.beginPath(); c.moveTo(128 - d * 46, 194); c.lineTo(128 - d * 46, 132); c.quadraticCurveTo(128 - d * 46, 104, 128 - d * 18, 104); c.lineTo(128 + d * 58, 104); c.moveTo(128 + d * 24, 66); c.lineTo(128 + d * 62, 104); c.lineTo(128 + d * 24, 142); c.stroke(); }
