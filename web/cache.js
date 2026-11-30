// Runs fn; if the network is unreachable, returns the last cached data.
// A server answer (an error with `status`) is never masked by the cache.
export async function withCache(key, fn, storage = globalThis.localStorage) {
  try {
    const data = await fn();
    const at = Date.now();
    try { storage.setItem(key, JSON.stringify({ data, at })); } catch { /* quota / indisponible */ }
    return { data, offline: false, at };
  } catch (e) {
    if (typeof e?.status === "number") throw e;
    let c = null;
    try { c = JSON.parse(storage.getItem(key)); } catch { /* cache illisible */ }
    if (!c) throw e;
    return { data: c.data, offline: true, at: c.at };
  }
}

export function readJson(key, storage = globalThis.localStorage) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
