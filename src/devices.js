// -----------------------------------------------------------------------------
// The Gladys devices of the integration (category/type couples of the core
// table, see test/gladys-rules.test.js):
//
//   - the router: CPU load, memory used, uptime, firmware version, WAN
//     connection state, WAN IP address, download and upload rates of the WAN,
//     number of connected devices;
//   - one device per network device the user adds from the Discovery tab:
//     presence (presence-sensor/binary: 1 present, 0 away once the departure
//     delay has passed), IP address and connection band (texts).
//
// Nothing is controllable as a device feature. The one command (reboot) is a
// scene action and a widget button, behind "Allow commands".
//
// Identities (external ids, permanent):
//   - the router: its MAC address (misystem/status hardware.mac), else its
//     serial number. Never the address typed in the configuration;
//   - a network device: its MAC address.
//
// Every device is published with should_poll: false: the integration reads
// the router on its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPES = Object.freeze({
  ROUTER: 'router',
  CLIENT: 'client',
});

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  CPU: 'cpu_load',
  MEMORY: 'memory_usage',
  UPTIME: 'uptime',
  FIRMWARE: 'firmware_version',
  WAN: 'wan_connected',
  WAN_IP: 'wan_ip',
  DOWNLOAD: 'wan_download',
  UPLOAD: 'wan_upload',
  CONNECTED: 'connected_devices',
  PRESENCE: 'presence',
  IP: 'ip_address',
  BAND: 'band',
});

// Feature names, in the language chosen in the configuration (Gladys does not
// tell a device integration the user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.CPU]: 'CPU load',
    [FEATURE_KEYS.MEMORY]: 'Memory used',
    [FEATURE_KEYS.UPTIME]: 'Uptime',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware version',
    [FEATURE_KEYS.WAN]: 'Internet connected',
    [FEATURE_KEYS.WAN_IP]: 'Public IP address',
    [FEATURE_KEYS.DOWNLOAD]: 'Download rate',
    [FEATURE_KEYS.UPLOAD]: 'Upload rate',
    [FEATURE_KEYS.CONNECTED]: 'Connected devices',
    [FEATURE_KEYS.PRESENCE]: 'Presence',
    [FEATURE_KEYS.IP]: 'IP address',
    [FEATURE_KEYS.BAND]: 'Connection',
    client: (mac) => `Device ${mac}`,
  },
  fr: {
    [FEATURE_KEYS.CPU]: 'Charge du processeur',
    [FEATURE_KEYS.MEMORY]: 'Mémoire utilisée',
    [FEATURE_KEYS.UPTIME]: 'Temps de fonctionnement',
    [FEATURE_KEYS.FIRMWARE]: 'Version du firmware',
    [FEATURE_KEYS.WAN]: 'Internet connecté',
    [FEATURE_KEYS.WAN_IP]: 'Adresse IP publique',
    [FEATURE_KEYS.DOWNLOAD]: 'Débit descendant',
    [FEATURE_KEYS.UPLOAD]: 'Débit montant',
    [FEATURE_KEYS.CONNECTED]: 'Appareils connectés',
    [FEATURE_KEYS.PRESENCE]: 'Présence',
    [FEATURE_KEYS.IP]: 'Adresse IP',
    [FEATURE_KEYS.BAND]: 'Connexion',
    client: (mac) => `Appareil ${mac}`,
  },
  de: {
    [FEATURE_KEYS.CPU]: 'CPU-Last',
    [FEATURE_KEYS.MEMORY]: 'Belegter Speicher',
    [FEATURE_KEYS.UPTIME]: 'Betriebszeit',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware-Version',
    [FEATURE_KEYS.WAN]: 'Internet verbunden',
    [FEATURE_KEYS.WAN_IP]: 'Öffentliche IP-Adresse',
    [FEATURE_KEYS.DOWNLOAD]: 'Download-Rate',
    [FEATURE_KEYS.UPLOAD]: 'Upload-Rate',
    [FEATURE_KEYS.CONNECTED]: 'Verbundene Geräte',
    [FEATURE_KEYS.PRESENCE]: 'Anwesenheit',
    [FEATURE_KEYS.IP]: 'IP-Adresse',
    [FEATURE_KEYS.BAND]: 'Verbindung',
    client: (mac) => `Gerät ${mac}`,
  },
  es: {
    [FEATURE_KEYS.CPU]: 'Carga del procesador',
    [FEATURE_KEYS.MEMORY]: 'Memoria usada',
    [FEATURE_KEYS.UPTIME]: 'Tiempo de funcionamiento',
    [FEATURE_KEYS.FIRMWARE]: 'Versión del firmware',
    [FEATURE_KEYS.WAN]: 'Internet conectado',
    [FEATURE_KEYS.WAN_IP]: 'Dirección IP pública',
    [FEATURE_KEYS.DOWNLOAD]: 'Velocidad de descarga',
    [FEATURE_KEYS.UPLOAD]: 'Velocidad de subida',
    [FEATURE_KEYS.CONNECTED]: 'Dispositivos conectados',
    [FEATURE_KEYS.PRESENCE]: 'Presencia',
    [FEATURE_KEYS.IP]: 'Dirección IP',
    [FEATURE_KEYS.BAND]: 'Conexión',
    client: (mac) => `Dispositivo ${mac}`,
  },
};

export const names = (language) => NAMES[language] ?? NAMES.en;

// Display bounds (the core never applies them on write).
const MAX_RATE_MBPS = 100_000;
const MAX_UPTIME_HOURS = 100_000;
const MAX_CLIENTS = 1000;

const sensor = (definition) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...definition,
});

const counter = (definition = {}) =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
    min: 0,
    max: MAX_CLIENTS,
    ...definition,
  });

const textFeature = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    keep_history: false,
    min: 0,
    max: 0,
  });

const rate = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.DATARATE,
    type: DEVICE_FEATURE_TYPES.DATARATE.RATE,
    unit: DEVICE_FEATURE_UNITS.MEGABITS_PER_SECOND,
    min: 0,
    max: MAX_RATE_MBPS,
  });

/** A text usable in an external id: lowercase letters, digits and dashes. */
export function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const routerIds = (gladys, routerId) => gladys.externalIds(DEVICE_TYPES.ROUTER, routerId);
export const clientIds = (gladys, mac) =>
  gladys.externalIds(DEVICE_TYPES.CLIENT, mac.toLowerCase());

/**
 * What kind of device an external id is, and its platform id.
 * @returns {{ type: string, id: string }|null}
 */
export function parseDeviceId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const type of Object.values(DEVICE_TYPES)) {
    const prefix = gladys.externalIds(type, '').device;
    if (externalId.startsWith(prefix) && externalId.length > prefix.length) {
      return { type, id: externalId.slice(prefix.length) };
    }
  }
  return null;
}

/** "Xiaomi RD15": the platform the router gives, else its Wi-Fi name. */
export function routerName(router) {
  if (router.platform) {
    return `Xiaomi ${router.platform}`.slice(0, 60);
  }
  return (router.routerName ?? 'Xiaomi router').slice(0, 60);
}

/** The features of the router device. */
export function routerFeatures(gladys, router, language) {
  const ids = routerIds(gladys, router.id);
  const n = names(language);
  const feature = (key, definition) => ({
    ...definition,
    name: n[key],
    external_id: ids.feature(key),
  });
  return [
    feature(FEATURE_KEYS.CPU, counter({ unit: DEVICE_FEATURE_UNITS.PERCENT, max: 100 })),
    feature(FEATURE_KEYS.MEMORY, counter({ unit: DEVICE_FEATURE_UNITS.PERCENT, max: 100 })),
    feature(
      FEATURE_KEYS.UPTIME,
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
        unit: DEVICE_FEATURE_UNITS.HOURS,
        min: 0,
        max: MAX_UPTIME_HOURS,
        // A counter that only grows: its history says nothing a reboot would not.
        keep_history: false,
      }),
    ),
    feature(FEATURE_KEYS.FIRMWARE, textFeature()),
    feature(
      FEATURE_KEYS.WAN,
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.INPUT,
        type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
        min: 0,
        max: 1,
      }),
    ),
    feature(FEATURE_KEYS.WAN_IP, textFeature()),
    feature(FEATURE_KEYS.DOWNLOAD, rate()),
    feature(FEATURE_KEYS.UPLOAD, rate()),
    feature(FEATURE_KEYS.CONNECTED, counter()),
  ];
}

/** The discovery payload of the router. */
export function buildRouterDevice(gladys, router, language) {
  return {
    name: routerName(router),
    external_id: routerIds(gladys, router.id).device,
    model: router.platform ?? undefined,
    should_poll: false,
    params: [
      { name: 'ROUTER_ADDRESS', value: router.host },
      ...(router.platform ? [{ name: 'MODEL', value: router.platform }] : []),
    ],
    features: routerFeatures(gladys, router, language),
  };
}

/** The name proposed for a network device: its name in the router, else its MAC. */
export function clientName(client, language) {
  return (client.name ?? names(language).client(client.mac)).slice(0, 60);
}

/**
 * The discovery payload of a network device.
 * @param {object} client { mac, name, ip }
 */
export function buildClientDevice(gladys, client, language) {
  const ids = clientIds(gladys, client.mac);
  const n = names(language);
  return {
    name: clientName(client, language),
    external_id: ids.device,
    should_poll: false,
    params: [{ name: 'MAC_ADDRESS', value: client.mac }],
    features: [
      {
        name: n[FEATURE_KEYS.PRESENCE],
        external_id: ids.feature(FEATURE_KEYS.PRESENCE),
        ...sensor({
          category: DEVICE_FEATURE_CATEGORIES.PRESENCE_SENSOR,
          type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
          min: 0,
          max: 1,
        }),
      },
      { name: n[FEATURE_KEYS.IP], external_id: ids.feature(FEATURE_KEYS.IP), ...textFeature() },
      {
        name: n[FEATURE_KEYS.BAND],
        external_id: ids.feature(FEATURE_KEYS.BAND),
        ...textFeature(),
      },
    ],
  };
}
