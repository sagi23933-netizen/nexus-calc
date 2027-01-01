/** JSON over HTTP; the error carries the status so that the screen can say what went wrong. */
export async function getJson(url, opt) { const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); }
