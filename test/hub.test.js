// -----------------------------------------------------------------------------
// The hub end to end, against the SDK's fake Gladys and the fake router:
// discovery, states (only the changes, all of them again on creation),
// presence with its departure delay, the scene events, the connection status,
// the configuration action and the reboot command (red on failure).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FakeMiWifi,
  PASSWORD,
  baseConfig,
  createAll,
  createClock,
  createWorld,
  ids,
  later,
} from './helpers/world.js';

const PHONE = '02:00:5E:10:00:01';
const LAPTOP = '02:00:5E:10:00:02';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);

test('discovery: the router and the network devices, with permanent ids', async (t) => {
  const w = await world(t);
  const devices = w.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => [d.name, d.external_id]),
    [
      ['Xiaomi RA67', ids(w.gladys).router().device],
      ['Phone', ids(w.gladys).client(PHONE).device],
      ['Laptop', ids(w.gladys).client(LAPTOP).device],
      ['NAS', ids(w.gladys).client('02:00:5E:10:00:03').device],
    ],
  );
  assert.ok(devices.every((d) => d.should_poll === false));
  assert.equal(w.fake.connectionStatus.connected, true);
  // Nothing published before the devices are added.
  assert.equal(w.fake.states.length, 0);
});

test('states: everything on creation, then only the changes', async (t) => {
  const w = await world(t);
  await createAll(w);
  const router = ids(w.gladys).router();
  const phone = ids(w.gladys).client(PHONE);
  assert.equal(w.fake.lastState(router.feature('cpu_load')), 12);
  assert.equal(w.fake.lastState(router.feature('memory_usage')), 53);
  assert.equal(w.fake.lastState(router.feature('uptime')), 8);
  assert.equal(w.fake.lastState(router.feature('firmware_version')), '3.0.34');
  assert.equal(w.fake.lastState(router.feature('wan_connected')), 1);
  assert.equal(w.fake.lastState(router.feature('wan_ip')), '198.51.100.20');
  assert.equal(w.fake.lastState(router.feature('wan_download')), 18.01);
  assert.equal(w.fake.lastState(router.feature('connected_devices')), 3);
  assert.equal(w.fake.lastState(phone.feature('presence')), 1);
  assert.equal(w.fake.lastState(phone.feature('ip_address')), '192.168.31.2');
  assert.equal(w.fake.lastState(phone.feature('band')), 'Wi-Fi 2.4 GHz');
  const count = w.fake.states.length;
  await later(w, 1);
  assert.deepEqual(w.fake.states.slice(count), [], 'nothing changed, nothing sent');
  w.router.status.cpu.load = 0.5;
  await later(w, 1);
  // The CPU, and the presence of the present devices (refreshed every two minutes).
  assert.deepEqual(
    w.fake.states.slice(count).map((s) => s.device_feature_external_id.split(':').at(-1)),
    ['cpu_load', 'presence', 'presence', 'presence'],
  );
  assert.equal(w.fake.lastState(router.feature('cpu_load')), 50);
});

test('feature names follow the language of the configuration', async (t) => {
  const w = await world(t, { config: baseConfig({ language: 'fr' }) });
  const [router, phone] = w.fake.discoveredDevices;
  assert.equal(router.features[0].name, 'Charge du processeur');
  assert.deepEqual(
    phone.features.map((f) => f.name),
    ['Présence', 'Adresse IP', 'Connexion'],
  );
  await createAll(w);
  assert.equal(w.fake.lastState(ids(w.gladys).client(PHONE).feature('band')), 'Wi-Fi 2,4 GHz');
});

test('presence: away after the delay, events for arrivals, departures, first and last', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w, (d) => d.name === 'Phone' || d.name === 'Laptop');
  const phone = ids(w.gladys).client(PHONE);
  w.router.disconnect(PHONE);
  await later(w, 3);
  assert.equal(w.fake.lastState(phone.feature('presence')), 1, 'still within the delay');
  await later(w, 3);
  assert.equal(w.fake.lastState(phone.feature('presence')), 0);
  assert.deepEqual(events(w, 'device_left')[0].data, { device: phone.device, name: 'Phone' });
  assert.equal(events(w, 'everyone_left').length, 0, 'the laptop is still home');
  // The address and band stay while away.
  assert.equal(w.fake.lastState(phone.feature('ip_address')), '192.168.31.2');

  w.router.disconnect(LAPTOP);
  await later(w, 6);
  assert.deepEqual(events(w, 'everyone_left')[0].data, { last_name: 'Laptop' });

  w.router.connect(PHONE, { name: 'Phone', ip: '192.168.31.50', type: 2 });
  await later(w, 1);
  assert.equal(w.fake.lastState(phone.feature('presence')), 1);
  assert.equal(w.fake.lastState(phone.feature('ip_address')), '192.168.31.50');
  assert.equal(w.fake.lastState(phone.feature('band')), 'Wi-Fi 5 GHz');
  assert.deepEqual(events(w, 'device_arrived')[0].data, {
    device: phone.device,
    name: 'Phone',
    ip: '192.168.31.50',
    connection: 'Wi-Fi 5 GHz',
  });
  assert.deepEqual(events(w, 'first_arrived')[0].data, { device: phone.device, name: 'Phone' });
  w.router.connect(LAPTOP, { name: 'Laptop', ip: '192.168.31.3' });
  await later(w, 1);
  assert.equal(events(w, 'device_arrived').length, 2);
  assert.equal(events(w, 'first_arrived').length, 1, 'only the first one');
});

test('presence: the router down sends nobody away', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.router.online = false;
  await later(w, 30);
  assert.equal(w.fake.lastState(ids(w.gladys).client(PHONE).feature('presence')), 1);
  assert.equal(events(w, 'device_left').length, 0);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.equal(w.fake.connectionStatus.message.fr, 'Le routeur ne répond pas à cette adresse.');
  assert.deepEqual(w.fake.transports.at(-1), {
    device_external_id: ids(w.gladys).router().device,
    transport: 'unreachable',
  });
  w.router.online = true;
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('unknown device: no event for the devices of the first reading, one for a newcomer', async (t) => {
  const w = await world(t);
  assert.equal(events(w, 'unknown_device_connected').length, 0);
  w.router.connect('02:00:5E:10:00:42', { name: 'Visitor', ip: '192.168.31.42', type: 3 });
  await later(w, 1);
  assert.deepEqual(events(w, 'unknown_device_connected')[0].data, {
    mac: '02:00:5e:10:00:42',
    ip: '192.168.31.42',
    name: 'Visitor',
    connection: 'Guest Wi-Fi',
  });
  w.router.disconnect('02:00:5E:10:00:42');
  await later(w, 1);
  w.router.connect('02:00:5E:10:00:42', { name: 'Visitor' });
  await later(w, 1);
  assert.equal(events(w, 'unknown_device_connected').length, 1, 'known since');
});

test('known devices survive a restart (/data)', async (t) => {
  const first = await createWorld();
  await first.app.stop();
  const router = new FakeMiWifi();
  router.connect('02:00:5E:10:00:43');
  const second = await world(t, { dataDir: first.dataDir, router });
  assert.equal(events(second, 'unknown_device_connected').length, 1, 'only the new one');
});

test('Internet down and back: one event each, with the outage length', async (t) => {
  const w = await world(t);
  await createAll(w);
  const wan = ids(w.gladys).router().feature('wan_connected');
  w.router.setWanUp(false);
  await later(w, 1);
  assert.equal(w.fake.lastState(wan), 0);
  await later(w, 1);
  assert.equal(events(w, 'internet_down').length, 1);
  w.router.setWanUp(true);
  await later(w, 10);
  assert.deepEqual(events(w, 'internet_up')[0].data, { down_minutes: 11 });
  assert.equal(w.fake.lastState(wan), 1);
});

test('wrong password: red status, retried only after the pause', async (t) => {
  const clock = createClock();
  const w = await world(t, { clock, config: baseConfig({ password: 'wrong' }) });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /Password refused/);
  const refused = w.router.logins.refused;
  await later(w, 1);
  assert.equal(w.router.logins.refused, refused, 'no new try within the pause');
  await later(w, 5);
  assert.ok(w.router.logins.refused > refused);
  await w.fake.configUpdated(baseConfig({ password: PASSWORD }));
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('missing configuration: a clear status, no request', async (t) => {
  const w = await world(t, { config: { language: 'en' } });
  assert.equal(
    w.fake.connectionStatus.message.en,
    'Enter the address of your Xiaomi router in the configuration.',
  );
  assert.equal(w.requests.length, 0);
  await w.fake.configUpdated({ host: 'https://192.0.2.1' });
  assert.match(w.fake.connectionStatus.message.en, /Address not understood/);
  await w.fake.configUpdated({ host: '192.0.2.1' });
  assert.match(w.fake.connectionStatus.message.en, /administration password/);
});

test('test_connection: a report in green, a failure in red', async (t) => {
  const w = await world(t);
  const ok = await w.fake.action('test_connection');
  assert.equal(ok.success, true);
  assert.match(ok.data.message.en, /Connected to Xiaomi RA67 \(firmware 3\.0\.34\)/);
  assert.match(ok.data.message.fr, /Internet : connecté \(static, 198\.51\.100\.20\)/);
  w.router.online = false;
  const ko = await w.fake.action('test_connection');
  assert.equal(ko.success, false);
  assert.equal(ko.error.fr, 'Le routeur ne répond pas à cette adresse.');
});

test('reboot scene action: refused unless allowed, then sent', async (t) => {
  const w = await world(t);
  const refused = await w.fake.sceneAction('reboot_router');
  assert.equal(refused.success, false);
  assert.match(refused.error.fr, /Autoriser les commandes/);
  assert.equal(w.router.reboots, 0);

  await w.fake.configUpdated(baseConfig({ allow_commands: true }));
  const done = await w.fake.sceneAction('reboot_router');
  assert.equal(done.success, true);
  assert.equal(w.router.reboots, 1);

  w.router.online = false;
  const down = await w.fake.sceneAction('reboot_router');
  assert.equal(down.success, false);
  assert.equal(down.error.fr, 'Le routeur ne répond pas à cette adresse.');
});

test('the internal timer reads the router without any onPoll from Gladys', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = createClock();
  const w = await world(t, { clock, timers: true, config: baseConfig({ poll_interval: '15' }) });
  const polled = t.mock.method(w.hub, 'pollDevice');
  await createAll(w);
  const cpu = ids(w.gladys).router().feature('cpu_load');
  const settle = async () => {
    for (let i = 0; i < 50; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  for (const load of [0.21, 0.22, 0.23]) {
    w.router.status.cpu.load = load;
    clock.advance(15_000);
    t.mock.timers.tick(15_000);
    await settle();
    assert.equal(w.fake.lastState(cpu), Math.round(load * 100));
  }
  assert.equal(polled.mock.callCount(), 0, 'no onPoll involved');
});

test('heartbeat: an unchanged value is sent again after six hours', async (t) => {
  const w = await world(t);
  await createAll(w);
  const firmware = ids(w.gladys).router().feature('firmware_version');
  const count = () => w.fake.states.filter((s) => s.device_feature_external_id === firmware).length;
  const before = count();
  await later(w, 60);
  assert.equal(count(), before);
  await later(w, 6 * 60);
  assert.equal(count(), before + 1);
});

// --- Regressions found in review ------------------------------------------------

test('router outage then back with nobody reconnected yet: the delay starts again', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w);
  w.router.online = false;
  await later(w, 6);
  w.router.online = true;
  for (const mac of [PHONE, LAPTOP, '02:00:5E:10:00:03']) {
    w.router.disconnect(mac);
  }
  await later(w, 1);
  assert.equal(events(w, 'device_left').length, 0, 'nobody sent away at the return');
  assert.equal(events(w, 'everyone_left').length, 0);
  w.router.connect(PHONE, { name: 'Phone' });
  await later(w, 5);
  assert.equal(events(w, 'device_left').length, 2, 'the others, a full delay later');
  assert.equal(events(w, 'everyone_left').length, 0, 'the phone came back');
});

test('adding a device does not swallow the departure of another one', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w, (d) => d.name === 'Phone');
  w.router.disconnect(PHONE);
  await later(w, 4);
  w.clock.advance(2 * 60_000);
  const laptop = w.fake.discoveredDevices.find((d) => d.name === 'Laptop');
  await w.fake.deviceCreated(laptop);
  assert.equal(events(w, 'device_left').length, 0, 'not decided at creation');
  await w.hub.pollAll();
  assert.equal(events(w, 'device_left').length, 1);
});

test('first person home: not when someone leaves as another arrives', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 0 }) });
  await createAll(w, (d) => d.name === 'Phone' || d.name === 'Laptop');
  w.router.disconnect(LAPTOP);
  await later(w, 1);
  w.router.connect(LAPTOP, { name: 'Laptop' });
  w.router.disconnect(PHONE);
  await later(w, 1);
  assert.equal(events(w, 'device_arrived').length, 1);
  assert.equal(events(w, 'first_arrived').length, 0, 'the phone was home before');
});

test('another router at the address: its devices are learned, not unknown', async (t) => {
  const first = await createWorld();
  await first.app.stop();
  const router = new FakeMiWifi({ fixture: 'be3600-1.0.68-pppoe' });
  router.password = PASSWORD;
  const w = await world(t, { dataDir: first.dataDir, router });
  assert.equal(events(w, 'unknown_device_connected').length, 0);
  router.connect('02:00:5E:20:00:42');
  await later(w, 1);
  assert.equal(events(w, 'unknown_device_connected').length, 1);
});

test('wan_info refused once: no false Internet event, and its return is logged', async (t) => {
  const w = await world(t);
  const good = w.router.wan;
  w.router.wan = { code: 1523 };
  await later(w, 1);
  w.router.wan = good;
  w.router.setWanUp(false);
  await later(w, 1);
  assert.equal(events(w, 'internet_down').length, 1, 'the transition is seen');
  assert.ok(!w.hub.warned.has('gap:wan_info'));
});

test('the session survives an outage: the learned hash is kept', async (t) => {
  const router = new FakeMiWifi({ fixture: 'be3600-1.0.68-pppoe', initInfo: false });
  router.password = PASSWORD;
  const w = await world(t, { router });
  assert.equal(router.logins.refused, 1, 'SHA-1 tried once');
  for (let i = 0; i < 3; i += 1) {
    router.online = false;
    await later(w, 1);
    router.online = true;
    router.expireTokens();
    await later(w, 1);
  }
  assert.equal(router.logins.refused, 1, 'never again');
});

test('a reboot asked by Gladys fires no Internet event while the router restarts', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_commands: true }) });
  await w.fake.sceneAction('reboot_router');
  w.router.setWanUp(false);
  await later(w, 2);
  w.router.setWanUp(true);
  await later(w, 2);
  assert.equal(events(w, 'internet_down').length + events(w, 'internet_up').length, 0);
  w.router.setWanUp(false);
  await later(w, 10);
  assert.equal(events(w, 'internet_down').length, 1, 'a real outage later');
});

test('a WAN that stays down after a reboot is reported once the quiet window is over', async (t) => {
  const w = await world(t, { config: baseConfig({ allow_commands: true }) });
  await w.fake.sceneAction('reboot_router');
  w.router.setWanUp(false);
  await later(w, 2);
  assert.equal(events(w, 'internet_down').length, 0);
  await later(w, 10);
  assert.equal(events(w, 'internet_down').length, 1);
  w.router.setWanUp(true);
  await later(w, 1);
  assert.equal(events(w, 'internet_up').length, 1);
});

test('wan_info refused for long: the last WAN state is not republished as current', async (t) => {
  const w = await world(t);
  await createAll(w);
  const wan = ids(w.gladys).router().feature('wan_connected');
  const count = () => w.fake.states.filter((s) => s.device_feature_external_id === wan).length;
  const before = count();
  w.router.wan = { code: 1523 };
  await later(w, 7 * 60);
  assert.equal(count(), before, 'no heartbeat of a stale value');
});
