// -----------------------------------------------------------------------------
// The one function the MiWiFi client uses to reach the network: an HTTP
// request with an optional form body, on node:http. The web interface of a
// Xiaomi router is plain HTTP on the local network. The password never
// travels: only a SHA of a one-time nonce (src/miwifi/client.js).
//
// The client takes this function as a parameter: the tests replace it with an
// in-memory router (test/helpers/fakeMiWifi.js).
// -----------------------------------------------------------------------------

import http from 'node:http';

// A device list of a few hundred entries stays well below this.
const MAX_BODY_BYTES = 4 * 1024 * 1024;

/**
 * @param {string} url absolute http:// URL
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {Record<string, string>} [options.form] body, sent as application/x-www-form-urlencoded
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ status: number, body: string }>}
 */
export function httpRequest(url, { method = 'GET', form, timeoutMs = 10_000 } = {}) {
  const target = new URL(url);
  const payload =
    form === undefined ? undefined : Buffer.from(new URLSearchParams(form).toString());
  const headers = {
    accept: 'application/json',
    ...(payload
      ? {
          'content-type': 'application/x-www-form-urlencoded',
          'content-length': payload.length,
        }
      : {}),
  };

  return new Promise((resolve, reject) => {
    const request = http.request(
      target,
      // Never reuse a socket across routers or passwords.
      { method, headers, timeout: timeoutMs, agent: false },
      (response) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            request.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      },
    );
    request.on('timeout', () => {
      const error = new Error(`Timed out after ${timeoutMs} ms`);
      error.code = 'ETIMEDOUT';
      request.destroy(error);
    });
    request.on('error', reject);
    request.end(payload);
  });
}
