// -----------------------------------------------------------------------------
// The errors of the MiWiFi (LuCI) API, sorted into a few kinds the rest of the
// code (and the user) can act on. A message never carries the password, its
// hash nor the session token (`stok`): the client builds it from an HTTP
// status, an API code or a socket code.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers at this address and port (refused, timeout, no route).
  UNREACHABLE: 'unreachable',
  // Something answers, but not the MiWiFi web interface.
  NOT_MIWIFI: 'not_miwifi',
  // The router refused the password.
  AUTH: 'auth',
  // Any other refusal or unexpected answer.
  PROTOCOL: 'protocol',
});

export class MiWifiError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message safe to log: never a password nor a token
   */
  constructor(kind, message) {
    super(message);
    this.name = 'MiWifiError';
    this.kind = kind;
  }
}

// Node error codes of a peer that does not answer (or no longer does).
const UNREACHABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EHOSTDOWN',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ECONNABORTED',
]);

/**
 * Turn a socket error into a MiWifiError.
 * @param {Error & { code?: string }} err
 * @param {string} where e.g. "xqsystem/login"
 */
export function networkError(err, where) {
  if (err instanceof MiWifiError) {
    return err;
  }
  const code = err?.code ?? '';
  if (UNREACHABLE_CODES.has(code)) {
    return new MiWifiError(ERROR_KINDS.UNREACHABLE, `${where}: no answer (${code})`);
  }
  if (/^HPE_/.test(code)) {
    return new MiWifiError(ERROR_KINDS.NOT_MIWIFI, `${where}: not an HTTP answer (${code})`);
  }
  return new MiWifiError(
    ERROR_KINDS.UNREACHABLE,
    `${where}: ${code || err?.message || 'connection failed'}`,
  );
}
