// -----------------------------------------------------------------------------
// Readers of the MiWiFi answers (src/miwifi/model.js) on the fixtures.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BANDS,
  normalizeMac,
  parseDeviceList,
  parseStatus,
  parseWan,
} from '../src/miwifi/model.js';
import { loadFixture } from './helpers/fakeMiWifi.js';

test('status: percentages, uptime, rates in Mbit/s, identity', () => {
  const data = loadFixture('ax3000-3.0.34-static');
  const status = parseStatus(data.status, data.init_info);
  assert.deepEqual(status, {
    mac: '02:00:5e:00:53:67',
    serial: '00000/A0AA00000',
    platform: 'RA67',
    firmware: '3.0.34',
    routerName: 'Xiaomi_5A2B',
    cpuLoad: 12,
    memoryUsage: 53,
    uptimeSeconds: 29186,
    onlineCount: 3,
    download: 18.01,
    upload: 1.54,
  });
  // Missing or odd values give null, a load above 1 is capped.
  const odd = parseStatus({ cpu: { load: 2.5 }, mem: {}, upTime: 'x', wan: { downspeed: '' } });
  assert.equal(odd.cpuLoad, 100);
  assert.equal(odd.memoryUsage, null);
  assert.equal(odd.uptimeSeconds, null);
  assert.equal(odd.download, null);
  assert.equal(odd.mac, null);
});

test('wan_info: up from the uptime, the IPv4, the type; never the PPPoE credentials', () => {
  const be = parseWan(loadFixture('be3600-1.0.68-pppoe').wan_info);
  assert.deepEqual(be, { up: true, ip: '203.0.113.77', type: 'pppoe' });
  assert.ok(!JSON.stringify(be).includes('password'));
  const ax = loadFixture('ax3000-3.0.34-static').wan_info;
  ax.info.ipv4 = '**REDACTED**';
  assert.deepEqual(parseWan(ax), { up: true, ip: '198.51.100.20', type: 'static' });
  ax.info.uptime = 0;
  assert.deepEqual(parseWan(ax), { up: false, ip: null, type: 'static' });
  assert.equal(parseWan({ code: 0 }), null);
});

test('device list: band from the type, mesh nodes, devices listed but offline', () => {
  const clients = parseDeviceList(loadFixture('be3600-1.0.68-pppoe').devicelist);
  assert.deepEqual(
    [...clients.values()].map((c) => [c.mac, c.name, c.ip, c.band, c.mesh, c.seen]),
    [
      ['02:00:5e:20:00:01', 'Pixel de Léa', '192.168.31.20', BANDS.WIFI_5, false, true],
      ['02:00:5e:20:00:02', 'TV salon', '192.168.31.21', BANDS.WIRED, false, true],
      ['02:00:5e:20:00:03', 'Mesh node', '192.168.31.5', BANDS.WIRED, true, true],
      ['02:00:5e:20:00:04', null, '192.168.31.40', BANDS.GUEST, false, true],
      ['02:00:5e:20:00:05', 'Old tablet', '192.168.31.41', BANDS.WIFI_24, false, false],
    ],
  );
  const game = parseDeviceList({ list: [{ mac: 'AA-BB-CC-00-00-01', type: 6 }, { mac: 'x' }] });
  assert.equal(game.get('aa:bb:cc:00:00:01').band, BANDS.WIFI_5);
  assert.equal(game.size, 1);
  assert.equal(normalizeMac('00:00:00:00:00:00'), null);
  assert.equal(normalizeMac('AABBCC000001'), 'aa:bb:cc:00:00:01');
});
