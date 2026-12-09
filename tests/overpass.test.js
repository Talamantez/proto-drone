import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { OVERPASS, overpass, overpassReset } from '../js/overpass.js';

const realFetch = globalThis.fetch;
let calls;
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const stub = fn => { globalThis.fetch = async url => { calls.push(url); return fn(url); }; };
beforeEach(() => { calls = []; overpassReset(); });
afterEach(() => { globalThis.fetch = realFetch; });

test('overpass-api.de is tried last', () => {
  assert.equal(new URL(OVERPASS.at(-1)).host, 'overpass-api.de');
});

test('a good reply returns the elements and identical queries are answered from memory', async () => {
  stub(() => reply(200, { elements: [{ id: 1 }] }));
  assert.deepEqual(await overpass('q1'), [{ id: 1 }]);
  assert.deepEqual(await overpass('q1'), [{ id: 1 }]);
  assert.equal(calls.length, 1);
});

test('one pass over the mirrors, then an error: no retry loop', async () => {
  stub(() => reply(504, {}));
  await assert.rejects(overpass('q2'), /HTTP 504/);
  assert.equal(calls.length, OVERPASS.length);
});

test('a ban arriving as HTTP 200 is a failure, and that mirror is skipped afterwards', async () => {
  const banned = OVERPASS[0];
  stub(url => url === banned ? reply(200, { error: 'You are permanently banned from the server.' }) : reply(200, { elements: [] }));
  assert.deepEqual(await overpass('q3'), []);
  assert.equal(calls[0], banned);
  calls.length = 0;
  await overpass('q4');
  assert.ok(!calls.includes(banned), 'banned mirror not asked again');
});

test('HTTP 429 marks a mirror as refused for the session', async () => {
  stub(url => url === OVERPASS[0] ? reply(429, {}) : reply(200, { elements: [1] }));
  await overpass('q5');
  calls.length = 0;
  await overpass('q6');
  assert.ok(!calls.includes(OVERPASS[0]));
});

test('a refused mirror is asked again after a minute, not never', async () => {
  const realNow = Date.now, t0 = realNow();
  try {
    Date.now = () => t0;
    stub(url => url === OVERPASS[0] ? reply(429, {}) : reply(200, { elements: [] }));
    await overpass('r1');
    calls.length = 0;
    Date.now = () => t0 + 61000;
    await overpass('r2');
    assert.equal(calls[0], OVERPASS[0]);
  } finally { Date.now = realNow; }
});

test('when every mirror has refused, the error says so', async () => {
  stub(() => reply(429, {}));
  await assert.rejects(overpass('s1'), /HTTP 429/);
  calls.length = 0;
  await assert.rejects(overpass('s2'), /refused recently/);
  assert.equal(calls.length, 0);
});

test('a word that merely contains "ban" is not a ban', async () => {
  stub(() => reply(200, { error: 'urban data unavailable' }));
  await assert.rejects(overpass('u1'), /urban data/);
  calls.length = 0;
  await assert.rejects(overpass('u2'), /urban data/);
  assert.equal(calls.length, OVERPASS.length);
});

test('a request that hangs is abandoned and the next mirror is tried', async () => {
  stub((url) => url === OVERPASS[0]
    ? new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('x'), { name: 'AbortError' })), 10))
    : reply(200, { elements: [7] }));
  assert.deepEqual(await overpass('v1', 5), [7]);
});

test('requests go one at a time', async () => {
  let live = 0, peak = 0;
  globalThis.fetch = async () => { peak = Math.max(peak, ++live); await new Promise(r => setTimeout(r, 5)); live--; return reply(200, { elements: [] }); };
  await Promise.all([overpass('a'), overpass('b'), overpass('c')]);
  assert.equal(peak, 1);
});

test('a runtime-error remark is not treated as a result', async () => {
  stub(() => reply(200, { elements: [], remark: 'runtime error: Query timed out' }));
  await assert.rejects(overpass('q7'), /runtime error/);
});
