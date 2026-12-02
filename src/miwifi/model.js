// -----------------------------------------------------------------------------
// From the raw answers of the MiWiFi API to plain values. Field names and
// meanings as the firmware sends them (strings for most numbers), checked on
// the answers published by hass-miwifi (Apache-2.0, test fixtures):
//
//   misystem/status   cpu.load (0..1 per core average), mem.usage (0..1),
//                     upTime (seconds, string), count.online(_without_mash), hardware.{mac,
//                     platform, version, sn}, wan.{downspeed, upspeed} (bytes/s)
//   xqnetwork/wan_info info.uptime (seconds, 0 while the WAN is down),
//                     info.ipv4 ([{ ip, mask }]), info.details.wanType. The
//                     details may hold the PPPoE password: never kept.
//   misystem/devicelist list[]: mac, name/oname, ip[0].ip, type (0 cable,
//                     1 2.4 GHz, 2 5 GHz, 3 guest, 6 5 GHz game), isap (a mesh
//                     node), online (1 / 0, missing on some firmware)
// -----------------------------------------------------------------------------

export const BANDS = Object.freeze({
  WIRED: 'wired',
  WIFI_24: 'wifi_2_4',
  WIFI_5: 'wifi_5',
  GUEST: 'guest',
  WIFI: 'wifi',
});

const TYPE_BANDS = {
  0: BANDS.WIRED,
  1: BANDS.WIFI_24,
  2: BANDS.WIFI_5,
  3: BANDS.GUEST,
  6: BANDS.WIFI_5,
};

const MAC =
  /^([0-9a-f]{2})([:-]?)([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})$/i;

/** "AA-BB-CC-DD-EE-FF" or "aabbccddeeff" -> "aa:bb:cc:dd:ee:ff"; null when not a MAC. */
export function normalizeMac(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const match = MAC.exec(value.trim());
  if (!match) {
    return null;
  }
  const mac = [1, 3, 4, 5, 6, 7].map((index) => match[index].toLowerCase()).join(':');
  return mac === '00:00:00:00:00:00' ? null : mac;
}

/** A finite number from a number or a numeric string, else null. */
export function toNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const IPV4 = /^(\d{1,3})(\.\d{1,3}){3}$/;
const ipv4 = (value) =>
  typeof value === 'string' && IPV4.test(value.trim()) ? value.trim() : null;
const clamp = (value, max) => Math.min(max, Math.max(0, value));
const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Bytes per second -> megabits per second. */
const mbps = (bytesPerSecond) =>
  bytesPerSecond === null ? null : round((Math.max(0, bytesPerSecond) * 8) / 1e6, 2);

/**
 * misystem/status (+ init_info for the name and model when present).
 */
export function parseStatus(status = {}, info = {}) {
  const hardware = status.hardware ?? {};
  const cpu = toNumber(status.cpu?.load);
  const memory = toNumber(status.mem?.usage);
  const uptime = toNumber(status.upTime);
  // Mesh nodes aside when the firmware tells them apart.
  const online = toNumber(status.count?.online_without_mash) ?? toNumber(status.count?.online);
  const wanDown = toNumber(status.wan?.downspeed);
  const wanUp = toNumber(status.wan?.upspeed);
  return {
    mac: normalizeMac(hardware.mac),
    serial: text(hardware.sn),
    platform: text(hardware.platform) ?? text(info.hardware),
    firmware: text(hardware.version) ?? text(info.romversion),
    routerName: text(info.routername),
    // The load is an average of the cores, 0..1; a busy router may show more.
    cpuLoad: cpu === null ? null : clamp(Math.round(cpu * 100), 100),
    memoryUsage: memory === null ? null : clamp(Math.round(memory * 100), 100),
    uptimeSeconds: uptime === null ? null : Math.max(0, Math.floor(uptime)),
    onlineCount: online === null ? null : Math.max(0, Math.round(online)),
    download: mbps(wanDown),
    upload: mbps(wanUp),
  };
}

/**
 * xqnetwork/wan_info: { up, ip, type }. Only these three: the details may
 * carry the PPPoE user and password.
 */
export function parseWan(data) {
  const info = data?.info;
  if (!info || typeof info !== 'object') {
    return null;
  }
  const uptime = toNumber(info.uptime);
  const listed = Array.isArray(info.ipv4)
    ? (info.ipv4.map((item) => ipv4(item?.ip)).find(Boolean) ?? null)
    : ipv4(info.ipv4);
  const ip = listed ?? ipv4(info.details?.ipaddr);
  const up = uptime === null ? null : uptime > 0;
  return {
    up,
    ip: up ? ip : null,
    type: text(info.details?.wanType)?.toLowerCase() ?? null,
  };
}

/**
 * misystem/devicelist: the devices the router lists, by MAC address.
 * @returns {Map<string, { mac, name, ip, band, mesh: boolean, seen: boolean }>}
 */
export function parseDeviceList(data) {
  const clients = new Map();
  for (const entry of Array.isArray(data?.list) ? data.list : []) {
    const mac = normalizeMac(entry?.mac);
    if (!mac || clients.has(mac)) {
      continue;
    }
    const addresses = Array.isArray(entry.ip) ? entry.ip : [];
    const address =
      addresses.find((item) => toNumber(item?.active) !== 0 && ipv4(item?.ip)) ??
      addresses.find((item) => ipv4(item?.ip));
    const type = toNumber(entry.type);
    const online = toNumber(entry.online);
    clients.set(mac, {
      mac,
      name: (text(entry.name) ?? text(entry.oname))?.slice(0, 60) ?? null,
      ip: address ? ipv4(address.ip) : null,
      band: type === null ? null : (TYPE_BANDS[type] ?? BANDS.WIFI),
      mesh: toNumber(entry.isap) > 0,
      // The list holds the connected devices; some firmware also lists
      // recent ones with online: 0.
      seen: online !== 0,
    });
  }
  return clients;
}
