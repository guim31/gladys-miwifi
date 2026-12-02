// -----------------------------------------------------------------------------
// The MiWiFi client against the fake router: the nonce login in SHA-1 and
// SHA-256 (chosen from init_info, forced, or tried in turn when init_info is
// missing), the token renewed once, the error kinds, nothing secret on the
// wire but the hash.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MiWifiClient, PUBLIC_KEY, makeNonce, passwordHash } from '../src/miwifi/client.js';
import { ERROR_KINDS, MiWifiError } from '../src/miwifi/errors.js';
import { FakeMiWifi } from './helpers/fakeMiWifi.js';

const PASSWORD = 'secret-MiWiFi-pw';
const client = (router, extra = {}) =>
  new MiWifiClient({
    host: '192.0.2.1',
    password: PASSWORD,
    request: router.request,
    now: () => Date.UTC(2026, 11, 2),
    ...extra,
  });

test('password hash: sha(nonce + sha(password + public key)), hex', () => {
  const nonce = '0_02:00:5e:00:00:01_1764669600_42';
  const inner = createHash('sha1').update(`admin${PUBLIC_KEY}`).digest('hex');
  assert.equal(
    passwordHash('admin', nonce),
    createHash('sha1')
      .update(nonce + inner)
      .digest('hex'),
  );
  assert.equal(passwordHash('admin', nonce, 'sha256').length, 64);
  assert.match(
    makeNonce('02:00:5e:00:00:01', 1764669600123),
    /^0_02:00:5e:00:00:01_1764669600_\d+$/,
  );
});

test('SHA-1 router without newEncryptMode: logs in at the first try, reads everything', async () => {
  const router = new FakeMiWifi();
  const c = client(router);
  const reading = await c.read();
  assert.equal(router.logins.ok, 1);
  assert.equal(router.logins.refused, 0);
  assert.equal(c.algorithm, 'sha1');
  assert.equal(reading.status.hardware.platform, 'RA67');
  assert.equal(reading.devices.list.length, 3);
  assert.equal(reading.wan.info.uptime, 29144);
  assert.deepEqual(reading.gaps, []);
  // The password never travels.
  for (const form of router.forms) {
    assert.ok(!JSON.stringify(form).includes(PASSWORD));
  }
});

test('SHA-256 router (newEncryptMode 1): logs in with SHA-256 directly', async () => {
  const router = new FakeMiWifi({ fixture: 'be3600-1.0.68-pppoe' });
  const c = client(router);
  await c.read();
  assert.deepEqual(router.logins, { ok: 1, refused: 0 });
  assert.equal(c.algorithm, 'sha256');
});

test('no init_info: tries SHA-1 then SHA-256, and keeps the one that worked', async () => {
  const router = new FakeMiWifi({ fixture: 'be3600-1.0.68-pppoe', initInfo: false });
  const c = client(router);
  await c.read();
  assert.deepEqual(router.logins, { ok: 1, refused: 1 });
  router.expireTokens();
  await c.read();
  assert.deepEqual(router.logins, { ok: 2, refused: 1 });
});

test('forced hash: only that one is tried', async () => {
  const router = new FakeMiWifi({ fixture: 'be3600-1.0.68-pppoe' });
  await assert.rejects(client(router, { encryption: 'sha1' }).read(), { kind: ERROR_KINDS.AUTH });
  assert.deepEqual(router.logins, { ok: 0, refused: 1 });
});

test('expired token: one new login, then the call goes through', async () => {
  const router = new FakeMiWifi();
  const c = client(router);
  await c.read();
  router.expireTokens();
  await c.read();
  assert.equal(router.logins.ok, 2);
});

test('errors: wrong password, nobody at the address, not a MiWiFi', async () => {
  const wrong = client(new FakeMiWifi(), { password: 'nope' });
  const error = await wrong.read().catch((err) => err);
  assert.ok(error instanceof MiWifiError);
  assert.equal(error.kind, ERROR_KINDS.AUTH);
  assert.ok(!error.message.includes('nope'));

  const offline = new FakeMiWifi();
  offline.online = false;
  await assert.rejects(client(offline).read(), { kind: ERROR_KINDS.UNREACHABLE });

  const html = async () => ({ status: 200, body: '<html>Some other box</html>' });
  await assert.rejects(client(new FakeMiWifi(), { request: html }).read(), {
    kind: ERROR_KINDS.NOT_MIWIFI,
  });
});

test('wan_info refused: the reading goes on, the gap is listed', async () => {
  const router = new FakeMiWifi();
  router.wan = { code: 1523, msg: 'not supported' };
  const reading = await client(router).read();
  assert.equal(reading.wan, null);
  assert.equal(reading.gaps[0].what, 'wan_info');
});

test('reboot: the API call, with the token', async () => {
  const router = new FakeMiWifi();
  await client(router).reboot();
  assert.equal(router.reboots, 1);
  assert.ok(router.calls.includes('GET /cgi-bin/luci/;stok=…/api/xqsystem/reboot?client=web'));
});
