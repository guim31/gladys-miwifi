// -----------------------------------------------------------------------------
// An in-memory Xiaomi router speaking the MiWiFi (LuCI) API as the client
// uses it: init_info without login, the nonce login (SHA-1 or SHA-256, as the
// fixture says), the stok token in the path, { code: 401 } for an unknown or
// expired token, and the three readings plus the reboot. The answers come
// from test/fixtures/miwifi/*.json (shapes of the answers published by
// hass-miwifi, values invented), and the tests change them through the
// helpers below. `serve()` puts the same router behind a real HTTP server
// (the Docker test of the README).
// -----------------------------------------------------------------------------

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { PUBLIC_KEY } from '../../src/miwifi/client.js';

export const loadFixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/miwifi/${name}.json`, import.meta.url), 'utf8'));

const sha = (algorithm, text) => createHash(algorithm).update(text).digest('hex');
const json = (body, status = 200) => ({ status, body: JSON.stringify(body) });

export class FakeMiWifi {
  /**
   * @param {object} [options]
   * @param {string} [options.fixture]
   * @param {string} [options.password]
   * @param {boolean} [options.initInfo] false: init_info answers 404 (old firmware)
   */
  constructor({
    fixture = 'ax3000-3.0.34-static',
    password = 'secret-MiWiFi-pw',
    initInfo = true,
  } = {}) {
    const data = loadFixture(fixture);
    this.encryption = data.encryption;
    this.info = data.init_info;
    this.status = data.status;
    this.wan = data.wan_info;
    this.devices = data.devices ?? data.devicelist;
    this.password = password;
    this.initInfoEnabled = initInfo;
    this.tokens = new Set();
    this.online = true;
    this.logins = { ok: 0, refused: 0 };
    this.reboots = 0;
    this.calls = [];
    this.forms = [];
  }

  // --- Changes driven by the tests --------------------------------------------

  setWanUp(up) {
    this.wan.info.uptime = up ? 3600 : 0;
  }

  /** Remove a device from the list (it disconnected). */
  disconnect(mac) {
    this.devices.list = this.devices.list.filter(
      (item) => item.mac.toLowerCase() !== mac.toLowerCase(),
    );
  }

  /** Add a device to the list (it connected). */
  connect(mac, { name = 'New device', ip = '192.168.31.99', type = 1 } = {}) {
    this.disconnect(mac);
    this.devices.list.push({
      mac,
      name,
      oname: name,
      isap: 0,
      online: 1,
      type,
      ip: [{ ip, active: 1 }],
    });
  }

  expireTokens() {
    this.tokens.clear();
  }

  // --- The protocol ------------------------------------------------------------

  handle(method, path, form) {
    this.calls.push(`${method} ${path.replace(/stok=[^/]+/, 'stok=…')}`);
    if (path === '/cgi-bin/luci/api/xqsystem/init_info') {
      return this.initInfoEnabled ? json(this.info) : { status: 404, body: 'Not Found' };
    }
    if (path === '/cgi-bin/luci/api/xqsystem/login' && method === 'POST') {
      this.forms.push(form);
      const expected = sha(
        this.encryption,
        form.nonce + sha(this.encryption, this.password + PUBLIC_KEY),
      );
      if (form.username !== 'admin' || form.logtype !== '2' || form.password !== expected) {
        this.logins.refused += 1;
        return json({ code: 401, msg: 'not auth' });
      }
      this.logins.ok += 1;
      const token = randomBytes(16).toString('hex');
      this.tokens.add(token);
      return json({ url: `/cgi-bin/luci/;stok=${token}/web/home`, token, code: 0 });
    }
    const match = /^\/cgi-bin\/luci\/;stok=([^/]+)\/api\/(.+)$/.exec(path);
    if (!match) {
      return { status: 404, body: '<html>Not Found</html>' };
    }
    if (!this.tokens.has(match[1])) {
      return json({ code: 401, msg: 'Invalid token' });
    }
    switch (match[2]) {
      case 'misystem/status':
        return json(this.status);
      case 'misystem/devicelist':
        return json(this.devices);
      case 'xqnetwork/wan_info':
        return json(this.wan);
      case 'xqsystem/reboot?client=web':
        this.reboots += 1;
        return json({ code: 0 });
      default:
        return { status: 404, body: '<html>Not Found</html>' };
    }
  }

  /** The `request` seam of the client. */
  request = async (url, { method = 'GET', form } = {}) => {
    if (!this.online) {
      const error = new Error('connect ECONNREFUSED');
      error.code = 'ECONNREFUSED';
      throw error;
    }
    const { pathname, search } = new URL(url);
    // URL() keeps the ";stok=" segment as is.
    return this.handle(method, `${pathname}${search}`, form);
  };
}

/** The router behind a real HTTP server, for the Docker test. */
export function serve(fake, port = 80) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const form = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
      const answer = fake.handle(req.method, req.url, form);
      res.writeHead(answer.status, { 'content-type': 'application/json' });
      res.end(answer.body);
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
