// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal reading writes nothing, a failure that repeats is logged
// once, and its end once. Never the password, its hash nor the token, even at
// debug. (Adapted from guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, createAll, createWorld, later } from './helpers/world.js';

/** Capture the lines of the SDK logger at the given LOG_LEVEL. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record = (...args) =>
    lines.push(args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  return { lines, clear: () => lines.splice(0) };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('a normal reading cycle writes nothing at info', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  assert.ok(logs.lines.some((line) => line.includes('connected (firmware 3.0.34, sha1 login)')));
  await createAll(w);
  logs.clear();
  for (let i = 0; i < 5; i += 1) {
    w.router.status.cpu.load = i / 10;
    w.router.status.wan.downspeed = String(1_000_000 * i);
    await later(w, 1);
  }
  assert.deepEqual(logs.lines, []);
});

test('an outage: one line when it starts, one when it ends', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.router.online = false;
  for (let i = 0; i < 4; i += 1) {
    await later(w, 1);
  }
  assert.equal(logs.lines.length, 1);
  assert.match(logs.lines[0], /no answer \(ECONNREFUSED\)/);
  w.router.online = true;
  await later(w, 1);
  assert.equal(logs.lines.length, 2);
  assert.match(logs.lines[1], /connection restored/);
});

test('no secret in the logs, even at debug', async (t) => {
  const logs = captureLogs(t, 'debug');
  const w = await world(t);
  await createAll(w);
  w.router.expireTokens();
  await later(w, 1);
  await w.fake.action('test_connection');
  const all = logs.lines.join('\n');
  assert.ok(!all.includes(PASSWORD));
  for (const form of w.router.forms) {
    assert.ok(!all.includes(form.password), 'no password hash');
  }
  assert.ok(!/stok=[0-9a-f]{8}/.test(all), 'no token');
  assert.ok(!all.includes('not-a-real-password'));
});
