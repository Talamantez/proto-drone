// Overpass API client. The public mirrors are shared and free, so this is deliberately gentle:
// one request at a time, identical queries answered from memory, a single pass over the mirrors
// (no retry loops), and a mirror that refuses us (429, 403, "banned") is left alone for a while.
// overpass-api.de goes last: it is the busiest, and it permanently bans clients it sees as abusive.
export const OVERPASS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const CACHE_MAX = 20;
const REFUSE_MS = 60000; // a 429 is usually a passing rate limit, so rest the mirror for a minute
const cache = new Map(), refused = new Map(); // url -> time it may be asked again
let queue = Promise.resolve();

export function overpassReset() { cache.clear(); refused.clear(); queue = Promise.resolve(); }

export function overpass(q, ms = 30000) {
  const run = queue.then(() => fetchOnce(q, ms));
  queue = run.catch(() => {});
  return run;
}

async function fetchOnce(q, ms) {
  if (cache.has(q)) return cache.get(q);
  let err = 'every Overpass mirror has refused recently; try again in a minute';
  for (const url of OVERPASS) {
    if ((refused.get(url) || 0) > Date.now()) continue;
    const host = new URL(url).host, ctl = new AbortController(), to = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      if (r.ok) {
        const j = await r.json();
        // A ban or overload can arrive as HTTP 200 with an error body and no elements.
        if (Array.isArray(j.elements) && !/runtime error/i.test(j.remark || '')) {
          if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
          cache.set(q, j.elements);
          return j.elements;
        }
        err = `${host} ${j.error || j.remark || 'sent no elements'}`;
        if (/\bbanned\b|\bblocked\b|\bforbidden\b/i.test(j.error || '')) refused.set(url, Date.now() + REFUSE_MS);
      } else {
        err = `${host} HTTP ${r.status}`;
        if (r.status === 429 || r.status === 403) refused.set(url, Date.now() + REFUSE_MS);
      }
    } catch (e) { err = `${host} ${e.name === 'AbortError' ? 'timed out' : e.message}`; }
    finally { clearTimeout(to); }
  }
  throw new Error(err);
}
