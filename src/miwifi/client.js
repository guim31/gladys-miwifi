// -----------------------------------------------------------------------------
// The local API of the Xiaomi routers (MiWiFi firmware, LuCI):
//
//   GET  /cgi-bin/luci/api/xqsystem/init_info      no login: model, firmware,
//                                                   `newEncryptMode` (1: SHA-256)
//   POST /cgi-bin/luci/api/xqsystem/login          username=admin, logtype=2,
//                                                   nonce, password=hash -> token
//   GET  /cgi-bin/luci/;stok=<token>/api/<path>    every other call
//
// The password never travels: the web interface (and this client) sends
// sha(nonce + sha(password + key)), with the public key of the firmware and a
// nonce "0_<mac>_<unix time>_<random>". Older firmware hashes with SHA-1,
// recent ones (AX, BE) with SHA-256: `newEncryptMode` of init_info tells which.
// A token that expired answers { code: 401 }: the client logs in again once.
//
// Read with this API: misystem/status (CPU, memory, uptime, hardware, WAN
// rates), xqnetwork/wan_info (WAN address and type), misystem/devicelist (the
// devices connected right now). The one command is xqsystem/reboot.
// -----------------------------------------------------------------------------

import { createHash, randomInt } from 'node:crypto';
import { ERROR_KINDS, MiWifiError, networkError } from './errors.js';
import { httpRequest } from './http.js';

// The key of the login page of the MiWiFi firmware (`key: '…'` in its
// JavaScript), the same on every model: it is public, not a secret.
export const PUBLIC_KEY = 'a2ffa5c9be07488bbb04a3a47d3c5f6a';
export const ENCRYPTIONS = Object.freeze(['sha1', 'sha256']);
const BASE = '/cgi-bin/luci';

const sha = (algorithm, text) => createHash(algorithm).update(text).digest('hex');

/** The password field of the login form. */
export function passwordHash(password, nonce, algorithm = 'sha1') {
  return sha(algorithm, nonce + sha(algorithm, password + PUBLIC_KEY));
}

/** A fake MAC address (locally administered) to sign the nonces of this process. */
export function randomMac() {
  const bytes = Array.from({ length: 6 }, () => randomInt(256));
  bytes[0] = (bytes[0] & 0xfc) | 0x02;
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(':');
}

/** "0_<mac>_<unix seconds>_<random>", as the login page builds it. */
export function makeNonce(mac, nowMs) {
  return `0_${mac}_${Math.floor(nowMs / 1000)}_${randomInt(10_000)}`;
}

function parseJson(response, where) {
  try {
    const data = JSON.parse(response.body);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return data;
    }
  } catch {
    // below
  }
  if (response.status === 404) {
    return null;
  }
  throw new MiWifiError(
    ERROR_KINDS.NOT_MIWIFI,
    `${where}: not a MiWiFi answer (HTTP ${response.status})`,
  );
}

export class MiWifiClient {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number|null} [options.port]
   * @param {string} options.password
   * @param {'auto'|'sha1'|'sha256'} [options.encryption]
   * @param {Function} [options.request] network seam (tests): same signature as httpRequest
   * @param {number} [options.timeoutMs]
   * @param {() => number} [options.now]
   */
  constructor({ host, port, password, encryption = 'auto', request, timeoutMs, now }) {
    const name = host.includes(':') ? `[${host}]` : host;
    this.origin = `http://${name}${port ? `:${port}` : ''}`;
    this.password = password;
    this.encryption = encryption;
    this.request = request ?? httpRequest;
    this.timeoutMs = timeoutMs ?? 10_000;
    this.now = now ?? (() => Date.now());
    this.mac = randomMac();
    this.token = null;
    this.info = null;
    /** The hash that worked, kept for the next logins of the session. */
    this.algorithm = null;
  }

  async send(path, where, options = {}) {
    try {
      return await this.request(`${this.origin}${path}`, {
        timeoutMs: this.timeoutMs,
        ...options,
      });
    } catch (err) {
      throw networkError(err, where);
    }
  }

  /** init_info, without login: { hardware, romversion, routername, newEncryptMode… }, or {}. */
  async initInfo() {
    const where = 'xqsystem/init_info';
    const response = await this.send(`${BASE}/api/xqsystem/init_info`, where);
    const data = parseJson(response, where);
    this.info = data && data.code === 0 ? data : {};
    return this.info;
  }

  /** The hashes to try, in order. */
  async algorithms() {
    if (this.algorithm) {
      return [this.algorithm];
    }
    if (this.encryption !== 'auto') {
      return [this.encryption];
    }
    const info = this.info ?? (await this.initInfo());
    if (info.newEncryptMode === undefined || info.newEncryptMode === null) {
      return ['sha1', 'sha256'];
    }
    return Number(info.newEncryptMode) === 1 ? ['sha256'] : ['sha1'];
  }

  async login() {
    const where = 'xqsystem/login';
    this.token = null;
    let lastCode = null;
    for (const algorithm of await this.algorithms()) {
      const nonce = makeNonce(this.mac, this.now());
      const response = await this.send(`${BASE}/api/xqsystem/login`, where, {
        method: 'POST',
        form: {
          username: 'admin',
          logtype: '2',
          nonce,
          password: passwordHash(this.password, nonce, algorithm),
        },
      });
      const data = parseJson(response, where);
      if (!data) {
        throw new MiWifiError(ERROR_KINDS.NOT_MIWIFI, `${where}: no login page (HTTP 404)`);
      }
      if (data.code === 0 && typeof data.token === 'string' && data.token) {
        this.token = data.token;
        this.algorithm = algorithm;
        return;
      }
      lastCode = data.code ?? response.status;
    }
    throw new MiWifiError(ERROR_KINDS.AUTH, `${where}: password refused (code ${lastCode})`);
  }

  /** One authenticated call; logs in again once when the token expired. */
  async api(path, { retry = true, timeoutMs } = {}) {
    if (!this.token) {
      await this.login();
    }
    const response = await this.send(`${BASE}/;stok=${this.token}/api/${path}`, path, {
      ...(timeoutMs ? { timeoutMs } : {}),
    });
    const data = parseJson(response, path);
    if (!data) {
      throw new MiWifiError(ERROR_KINDS.PROTOCOL, `${path}: not offered by this firmware`);
    }
    if (data.code === 401 || response.status === 401) {
      this.token = null;
      if (retry) {
        return this.api(path, { retry: false, timeoutMs });
      }
      throw new MiWifiError(ERROR_KINDS.AUTH, `${path}: session refused`);
    }
    if (data.code !== 0) {
      throw new MiWifiError(ERROR_KINDS.PROTOCOL, `${path}: code ${data.code}`);
    }
    return data;
  }

  /**
   * One reading: the status and the device list (both required), the WAN
   * information (optional: listed in `gaps` when refused).
   */
  async read() {
    const status = await this.api('misystem/status');
    const devices = await this.api('misystem/devicelist');
    const gaps = [];
    let wan = null;
    try {
      wan = await this.api('xqnetwork/wan_info');
    } catch (err) {
      if (!(err instanceof MiWifiError) || err.kind === ERROR_KINDS.UNREACHABLE) {
        throw err;
      }
      gaps.push({ what: 'wan_info', message: err.message });
    }
    return { status, devices, wan, gaps };
  }

  /** Restart the router. It may hang up before answering. */
  async reboot({ timeoutMs } = {}) {
    await this.api('xqsystem/reboot?client=web', { timeoutMs });
  }
}
