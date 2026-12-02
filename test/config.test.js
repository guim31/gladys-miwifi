// -----------------------------------------------------------------------------
// The configuration (src/config.js): the address typed by the user, the
// defaults, the values cleaned.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseAddress } from '../src/config.js';

test('the address: IP, name, port, URL copied from the browser; never https', () => {
  assert.deepEqual(parseAddress('192.0.2.1'), { host: '192.0.2.1', port: null });
  assert.deepEqual(parseAddress(' miwifi.com '), { host: 'miwifi.com', port: null });
  assert.deepEqual(parseAddress('192.0.2.1:8080'), { host: '192.0.2.1', port: 8080 });
  assert.deepEqual(parseAddress('http://192.0.2.1/cgi-bin/luci/web'), {
    host: '192.0.2.1',
    port: null,
  });
  assert.equal(parseAddress('https://192.0.2.1'), null);
  assert.equal(parseAddress('http://admin:pw@192.0.2.1'), null, 'no credentials in the address');
  assert.equal(parseAddress(''), null);
  assert.equal(parseAddress(42), null);
});

test('the defaults of an empty configuration', () => {
  assert.deepEqual(normalizeConfig({}), {
    host: null,
    port: null,
    invalidHost: false,
    password: '',
    encryption: 'auto',
    pollIntervalMs: 30_000,
    awayDelayMs: 5 * 60_000,
    allowCommands: false,
    language: 'fr',
  });
  assert.equal(DEFAULT_CONFIG.language, 'fr');
});

test('values cleaned: strings, commas, out of range, unknown options', () => {
  const config = normalizeConfig({
    host: 'http://192.0.2.1:81/',
    password: ' with spaces ',
    encryption: 'md5',
    poll_interval: 10,
    away_delay: '2,6',
    allow_commands: 'true',
    language: 'it',
  });
  assert.equal(config.host, '192.0.2.1');
  assert.equal(config.port, 81);
  assert.equal(config.password, ' with spaces ');
  assert.equal(config.encryption, 'auto');
  assert.equal(config.pollIntervalMs, 10_000);
  assert.equal(config.awayDelayMs, 3 * 60_000);
  assert.equal(config.allowCommands, true);
  assert.equal(config.language, 'fr');
  assert.equal(normalizeConfig({ away_delay: 500 }).awayDelayMs, 60 * 60_000);
  assert.equal(normalizeConfig({ host: 'https://x' }).invalidHost, true);
});
