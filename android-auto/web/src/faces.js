/** Road sign faces on a 256-unit square: one drawing for the sign at the roadside and for its card on the screen. */
const poly = (c, n, r, a0, fill) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; c.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } c.closePath(); c.fill(); };
const text = (c, t, px, y, ink) => { c.fillStyle = ink; c.font = `800 ${px}px "Heebo Variable", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 128, y); };
const dot = (c, x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
export const LIMITS = [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
export const FACES = {
  stop(c) { poly(c, 8, 127, Math.PI / 8, '#fff'); poly(c, 8, 123, Math.PI / 8, '#c8161d'); poly(c, 8, 113, Math.PI / 8, '#fff'); poly(c, 8, 106, Math.PI / 8, '#c8161d'); c.fillStyle = '#fff'; c.beginPath(); for (const [x, y, w, h] of [[95, 66, 14, 76], [112, 52, 14, 84], [129, 48, 14, 84], [146, 58, 14, 80]]) c.roundRect(x, y, w, h, 7); c.roundRect(95, 112, 65, 66, [6, 6, 22, 26]); c.fill(); c.lineWidth = 15; c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(103, 164); c.lineTo(80, 136); c.lineTo(75, 116); c.stroke(); },
  give_way(c) { poly(c, 3, 126, Math.PI / 2, '#c8161d'); poly(c, 3, 78, Math.PI / 2, '#fff'); },
  crossing(c) {
    c.fillStyle = '#1d3f9f'; c.beginPath(); c.roundRect(4, 4, 248, 248, 16); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.roundRect(13, 13, 230, 230, 10); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(128, 30); c.lineTo(229, 222); c.lineTo(27, 222); c.closePath(); c.fill();
    c.fillStyle = '#111'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(62 + i * 30, 196); c.lineTo(76 + i * 30, 196); c.lineTo(72 + i * 34, 214); c.lineTo(54 + i * 34, 214); c.closePath(); c.fill(); } dot(c, 130, 84, 10, '#111'); c.strokeStyle = '#111'; c.lineCap = c.lineJoin = 'round';
    c.lineWidth = 17; c.beginPath(); c.moveTo(129, 106); c.lineTo(128, 134); c.stroke(); c.lineWidth = 10; c.beginPath(); c.moveTo(127, 138); c.lineTo(114, 162); c.lineTo(104, 188); c.moveTo(129, 138); c.lineTo(143, 160); c.lineTo(150, 188); c.moveTo(124, 104); c.lineTo(108, 124); c.lineTo(104, 138); c.moveTo(134, 104); c.lineTo(147, 124); c.lineTo(158, 130); c.stroke();
  },
  /** The state of the lamps is not known, so none of them is lit more than the others. */
  traffic_signals(c) { c.fillStyle = '#15181c'; c.beginPath(); c.roundRect(72, 6, 112, 244, 34); c.fill(); dot(c, 128, 54, 29, '#e0453c'); dot(c, 128, 128, 29, '#eeb02c'); dot(c, 128, 202, 29, '#36b06b'); },
  /** Symbol S-13 of the official table: a camera on white. */
  speed_camera(c) { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(4, 4, 248, 248, 30); c.fill(); c.strokeStyle = '#15171a'; c.lineWidth = 8; c.beginPath(); c.roundRect(14, 14, 228, 228, 24); c.stroke(); c.fillStyle = '#15171a'; c.beginPath(); c.roundRect(122, 74, 96, 108, 14); c.roundRect(104, 88, 11, 80, 3); c.roundRect(87, 92, 11, 72, 3); c.roundRect(70, 96, 11, 64, 3); c.roundRect(38, 108, 26, 40, 5); c.roundRect(142, 58, 40, 20, 5); c.fill(); },
  danger(c) { poly(c, 3, 128, -Math.PI / 2, '#c8161d'); c.save(); c.translate(0, 4); poly(c, 3, 84, -Math.PI / 2, '#fff'); c.restore(); text(c, '!', 96, 138, '#111'); },
  closed(c) { dot(c, 128, 128, 124, '#c8161d'); c.fillStyle = '#fff'; c.beginPath(); c.roundRect(48, 104, 160, 48, 8); c.fill(); },
  ...Object.fromEntries(LIMITS.map((v) => [`limit${v}`, (c) => { dot(c, 128, 128, 124, '#c8161d'); dot(c, 128, 128, 96, '#fff'); text(c, String(v), v > 99 ? 96 : 124, 136, '#111'); }])),
}; FACES.crossing_sign = FACES.crossing;
