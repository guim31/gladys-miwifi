// -----------------------------------------------------------------------------
// The dashboard widgets (src/widgets.js): every content passes the SDK
// validator in the four languages; the Reboot button exists only when the
// commands are allowed and the setting does not hide it; the presence widget
// shows the names given in Gladys and follows renames.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { shortDuration } from '../src/widgets.js';
import { baseConfig, createAll, createWorld, later } from './helpers/world.js';

const LANGS = ['en', 'fr', 'de', 'es'];

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, key, { settings = {}, language = 'en' } = {}) {
  const ack = await w.fake.widgetGet(key, { settings, language, units: 'metric' });
  assert.equal(ack.success, true, ack.error);
  const result = ack.data.content;
  assert.deepEqual(validateWidgetContent(result), [], `${key} (${language}) is valid`);
  return result;
}

const types = (result) => result.components.map((component) => component.type);

test('router: tiles, status rows; no button by default', async (t) => {
  const w = await world(t);
  for (const language of LANGS) {
    const result = await content(w, 'router', { language });
    assert.deepEqual(types(result), ['value', 'value', 'value', 'value', 'value', 'status']);
  }
  const result = await content(w, 'router', { language: 'fr' });
  assert.deepEqual(
    result.components[5].items.map((item) => [item.label, item.value]),
    [
      ['Internet', 'Connecté · 198.51.100.20'],
      ['Allumé depuis', '8 h'],
      ['Firmware · Xiaomi RA67', '3.0.34'],
    ],
  );
  assert.equal(result.components[2].value, '18.0');
});

test('router: the Reboot button when allowed, hidden by its setting, and its toast', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_commands: true }) });
  const result = await content(w, 'router');
  const button = result.components.at(-1);
  assert.equal(button.type, 'button');
  assert.deepEqual(button.action, { key: 'reboot', confirm: true });
  const hidden = await content(w, 'router', { settings: { show_reboot: false } });
  assert.ok(!types(hidden).includes('button'));
  const ack = await w.fake.widgetAction('router', 'reboot', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.fr, /redémarre/);
  assert.equal(w.router.reboots, 1);
});

test('router: unreachable and not configured', async (t) => {
  const w = await world(t);
  w.router.online = false;
  await later(w, 1);
  const down = await content(w, 'router', { language: 'fr' });
  assert.equal(down.components[1].items[0].value, 'Injoignable');
  const empty = await world(t, { config: { language: 'en' } });
  const none = await content(empty, 'router');
  assert.match(none.components[0].text, /Enter the address and the password/);
});

test('presence: Gladys names, present first, band, away since', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 0 }) });
  assert.match((await content(w, 'presence')).components[0].text, /No device followed/);
  await createAll(w, (d) => d.name !== 'Xiaomi RA67');
  const laptop = w.gladys.devices.find((d) => d.name === 'Laptop');
  await w.fake.deviceUpdated({ ...laptop, name: 'PC de Léa' });
  w.router.disconnect('02:00:5E:10:00:03');
  await later(w, 1);
  await later(w, 30);
  for (const language of LANGS) {
    await content(w, 'presence', { language });
  }
  const result = await content(w, 'presence', { language: 'fr' });
  assert.equal(result.components[0].value, 2);
  assert.deepEqual(
    result.components[1].items.map((item) => [item.label, item.value]),
    [
      ['PC de Léa', 'Présent · Wi-Fi 5 GHz'],
      ['Phone', 'Présent · Wi-Fi 2,4 GHz'],
      ['NAS', 'Absent · 31 min'],
    ],
  );
  const bare = await content(w, 'presence', {
    language: 'fr',
    settings: { show: 'present', show_band: false },
  });
  assert.deepEqual(
    bare.components[1].items.map((item) => item.value),
    ['Présent', 'Présent'],
  );
});

test('short durations', () => {
  assert.equal(shortDuration(59, 'en'), '0 min');
  assert.equal(shortDuration(3 * 3600, 'de'), '3 h');
  assert.equal(shortDuration(26 * 3600, 'fr'), '1 j 2 h');
});
