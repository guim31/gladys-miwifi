// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`, Gladys 5.1+):
//
//   - `router`: CPU, memory, WAN rates, connected devices, Internet state and
//     public address, uptime, firmware; when the commands are allowed (and
//     the setting does not hide it), a Reboot button with confirmation;
//   - `presence`: the devices followed as presence sensors, under their name
//     in Gladys, present first, with their band.
//
// Every figure is sent as a value, not bound to a device feature: the widgets
// work before the devices are added to Gladys. Budget of the core: 8
// components, 2 texts, 1 status list (10 rows). (Adapted from
// guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES, parseDeviceId, routerName } from './devices.js';
import { WIDGET_KEYS } from './hub.js';
import { ERROR_KINDS } from './miwifi/errors.js';
import { normalizeMac } from './miwifi/model.js';
import { BAND_TEXT, ERROR_TEXT, pick } from './texts.js';

// Action keys of the buttons: permanent once published.
export const ACTIONS = Object.freeze({ REBOOT: 'reboot' });
const MAX_ROWS = 10;

export const TEXT = {
  noConfig: {
    en: 'Enter the address and the password of your Xiaomi router in the configuration of the integration.',
    fr: "Saisissez l'adresse et le mot de passe de votre routeur Xiaomi dans la configuration de l'intégration.",
    de: 'Gib die Adresse und das Passwort deines Xiaomi-Routers in der Konfiguration der Integration ein.',
    es: 'Introduzca la dirección y la contraseña de su router Xiaomi en la configuración de la integración.',
  },
  waiting: {
    en: 'Waiting for the first reading of the router…',
    fr: 'En attente de la première lecture du routeur…',
    de: 'Warte auf die erste Abfrage des Routers…',
    es: 'Esperando la primera lectura del router…',
  },
  noClient: {
    en: 'No device followed: add them from the Discovery tab of the integration.',
    fr: "Aucun appareil suivi : ajoutez-les depuis l'onglet Découverte de l'intégration.",
    de: 'Kein Gerät verfolgt: Füge sie im Tab „Entdecken“ der Integration hinzu.',
    es: 'Ningún dispositivo seguido: añádalos desde la pestaña Descubrir de la integración.',
  },
  nobody: {
    en: 'No followed device is present.',
    fr: "Aucun appareil suivi n'est présent.",
    de: 'Kein verfolgtes Gerät ist anwesend.',
    es: 'Ningún dispositivo seguido está presente.',
  },
  more: {
    en: 'more devices',
    fr: 'autres appareils',
    de: 'weitere Geräte',
    es: 'dispositivos más',
  },
  cpu: { en: 'CPU', fr: 'Processeur', de: 'CPU', es: 'Procesador' },
  memory: { en: 'Memory', fr: 'Mémoire', de: 'Speicher', es: 'Memoria' },
  download: { en: 'Download', fr: 'Descendant', de: 'Download', es: 'Descarga' },
  upload: { en: 'Upload', fr: 'Montant', de: 'Upload', es: 'Subida' },
  devices: { en: 'Devices', fr: 'Appareils', de: 'Geräte', es: 'Dispositivos' },
  present: { en: 'Present', fr: 'Présents', de: 'Anwesend', es: 'Presentes' },
  internet: { en: 'Internet', fr: 'Internet', de: 'Internet', es: 'Internet' },
  connected: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
  down: { en: 'Down', fr: 'Coupé', de: 'Getrennt', es: 'Cortado' },
  uptime: { en: 'Uptime', fr: 'Allumé depuis', de: 'Betriebszeit', es: 'Encendido desde hace' },
  firmware: { en: 'Firmware', fr: 'Firmware', de: 'Firmware', es: 'Firmware' },
  unreachable: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
  error: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
  isPresent: { en: 'Present', fr: 'Présent', de: 'Anwesend', es: 'Presente' },
  isAway: { en: 'Away', fr: 'Absent', de: 'Abwesend', es: 'Ausente' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
  reboot: { en: 'Reboot', fr: 'Redémarrer', de: 'Neu starten', es: 'Reiniciar' },
};

// Short time units, for "Away · 2 h" and the uptime.
const UNITS = {
  en: { m: 'min', h: 'h', d: 'd' },
  fr: { m: 'min', h: 'h', d: 'j' },
  de: { m: 'min', h: 'h', d: 'T' },
  es: { m: 'min', h: 'h', d: 'd' },
};

// Toast after a tap (≤ 200 characters).
export const DONE_TEXT = {
  reboot: {
    en: 'The router is restarting: the network is back in two to three minutes.',
    fr: 'Le routeur redémarre : le réseau revient dans deux à trois minutes.',
    de: 'Der Router startet neu: Das Netzwerk ist in zwei bis drei Minuten zurück.',
    es: 'El router se está reiniciando: la red vuelve en dos o tres minutos.',
  },
};

const t = (table, language) => pick(table, language);
export const fit = (value, max) =>
  value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;

/** "2 h", "3 j 4 h", "12 min". */
export function shortDuration(seconds, language) {
  const units = UNITS[language] ?? UNITS.en;
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) {
    return `${minutes} ${units.m}`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} ${units.h}`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} ${units.d} ${rest} ${units.h}` : `${days} ${units.d}`;
}

const rate = (value) => (value === null || value === undefined ? '–' : value.toFixed(1));

function message(table, language, ttl = 300) {
  return {
    ttl_seconds: ttl,
    components: [{ type: 'text', variant: 'body', text: t(table, language) }],
  };
}

const ttlOf = (hub) => Math.max(10, Math.min(3600, Math.round(hub.config.pollIntervalMs / 1000)));

const isOff = (value) => value === false || value === 'false';

// --- router ------------------------------------------------------------------------

async function getRouter(hub, { settings = {}, language = 'en' }) {
  if (!hub.ready()) {
    return message(TEXT.noConfig, language);
  }
  if (!hub.router && hub.snapshot.reachable !== false) {
    return message(TEXT.waiting, language, 30);
  }
  if (!hub.snapshot.reachable) {
    const kind = hub.snapshot.error?.kind ?? ERROR_KINDS.UNREACHABLE;
    return {
      ttl_seconds: ttlOf(hub),
      components: [
        { type: 'text', variant: 'body', text: fit(pick(ERROR_TEXT[kind], language), 300) },
        {
          type: 'status',
          items: [
            {
              label: fit(hub.router ? routerName(hub.router) : hub.config.host, 40),
              icon: 'alert-triangle',
              value: t(kind === ERROR_KINDS.UNREACHABLE ? TEXT.unreachable : TEXT.error, language),
              color: WIDGET_COLORS.DANGER,
            },
          ],
        },
      ],
    };
  }

  const { status, wan } = hub.snapshot;
  const components = [];
  const value = (number, label, icon, extra = {}) => {
    if (number !== null && number !== undefined) {
      components.push({ type: 'value', value: number, label: t(label, language), icon, ...extra });
    }
  };
  value(status.cpuLoad, TEXT.cpu, 'cpu', { unit: '%' });
  value(status.memoryUsage, TEXT.memory, 'database', { unit: '%' });
  value(rate(status.download), TEXT.download, 'arrow-down', {
    unit: 'Mbit/s',
    color: WIDGET_COLORS.PRIMARY,
  });
  value(rate(status.upload), TEXT.upload, 'arrow-up', {
    unit: 'Mbit/s',
    color: WIDGET_COLORS.INFO,
  });
  value(status.onlineCount, TEXT.devices, 'monitor');

  const items = [];
  if (wan && wan.up !== null && !hub.snapshot.wanStale) {
    items.push({
      label: t(TEXT.internet, language),
      icon: wan.up ? 'globe' : 'x-circle',
      value: fit(
        wan.up
          ? `${t(TEXT.connected, language)}${wan.ip ? ` · ${wan.ip}` : ''}`
          : t(TEXT.down, language),
        40,
      ),
      color: wan.up ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
    });
  }
  if (status.uptimeSeconds !== null) {
    items.push({
      label: t(TEXT.uptime, language),
      icon: 'clock',
      value: shortDuration(status.uptimeSeconds, language),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (status.firmware) {
    items.push({
      label: fit(`${t(TEXT.firmware, language)} · ${routerName(hub.router)}`, 40),
      icon: 'package',
      value: fit(status.firmware, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (items.length) {
    components.push({ type: 'status', items });
  }
  if (hub.config.allowCommands && !isOff(settings.show_reboot)) {
    components.push({
      type: 'button',
      label: t(TEXT.reboot, language),
      icon: 'refresh-cw',
      style: 'danger',
      action: { key: ACTIONS.REBOOT, confirm: true },
    });
  }
  return { ttl_seconds: ttlOf(hub), components };
}

async function actRouter(hub, { actionKey }) {
  if (actionKey === ACTIONS.REBOOT) {
    await hub.reboot();
    return { message: DONE_TEXT.reboot };
  }
  throw new Error(`Unknown action ${actionKey}`);
}

// --- presence ----------------------------------------------------------------------

/** The followed devices, with their Gladys name, their presence and their band. */
export function presenceRows(hub) {
  const now = hub.now();
  return hub
    .createdDevices(DEVICE_TYPES.CLIENT)
    .map((device) => {
      const mac = normalizeMac(parseDeviceId(hub.gladys, device.external_id).id);
      const record = mac ? hub.presence.get(mac) : null;
      return {
        name: device.name || mac || '?',
        present: record?.present ?? null,
        // Away since it was last seen (nothing when never seen since the start).
        since: record?.present === 0 ? (record.lastSeen ?? null) : null,
        band: mac ? (hub.clients.get(mac)?.band ?? null) : null,
        now,
      };
    })
    .sort(
      (a, b) =>
        (b.present === 1) - (a.present === 1) ||
        (b.present === 0) - (a.present === 0) ||
        a.name.localeCompare(b.name),
    );
}

async function getPresence(hub, { settings = {}, language = 'en' }) {
  if (!hub.ready()) {
    return message(TEXT.noConfig, language);
  }
  const all = presenceRows(hub);
  if (all.length === 0) {
    return message(TEXT.noClient, language);
  }
  const rows = settings.show === 'present' ? all.filter((row) => row.present === 1) : all;
  const presentCount = all.filter((row) => row.present === 1).length;
  const components = [
    {
      type: 'value',
      value: presentCount,
      unit: `/ ${all.length}`.slice(0, 6),
      label: t(TEXT.present, language),
      icon: 'users',
      color: presentCount ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.NEUTRAL,
    },
  ];
  if (hub.snapshot.reachable === false) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: fit(
        `${t(TEXT.unreachable, language)} · ${hub.router ? routerName(hub.router) : hub.config.host}`,
        80,
      ),
    });
  }
  if (rows.length === 0) {
    components.push({ type: 'text', variant: 'body', text: t(TEXT.nobody, language) });
    return { ttl_seconds: 60, components };
  }
  const showBand = !isOff(settings.show_band);
  components.push({
    type: 'status',
    items: rows.slice(0, MAX_ROWS).map((row) => {
      if (row.present === 1) {
        const band = showBand && row.band ? ` · ${t(BAND_TEXT[row.band], language)}` : '';
        return {
          label: fit(row.name, 40),
          icon: 'user-check',
          value: fit(`${t(TEXT.isPresent, language)}${band}`, 40),
          color: WIDGET_COLORS.SUCCESS,
        };
      }
      if (row.present === 0) {
        const ago = row.since ? ` · ${shortDuration((row.now - row.since) / 1000, language)}` : '';
        return {
          label: fit(row.name, 40),
          icon: 'user-x',
          value: fit(`${t(TEXT.isAway, language)}${ago}`, 40),
          color: WIDGET_COLORS.NEUTRAL,
        };
      }
      return {
        label: fit(row.name, 40),
        icon: 'help-circle',
        value: t(TEXT.unknown, language),
        color: WIDGET_COLORS.NEUTRAL,
      };
    }),
  });
  if (rows.length > MAX_ROWS) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: `+${rows.length - MAX_ROWS} ${t(TEXT.more, language)}`,
    });
  }
  return { ttl_seconds: 60, components };
}

async function actPresence(_hub, { actionKey }) {
  throw new Error(`Unknown action ${actionKey}`);
}

export const WIDGETS = {
  [WIDGET_KEYS.ROUTER]: { get: getRouter, action: actRouter },
  [WIDGET_KEYS.PRESENCE]: { get: getPresence, action: actPresence },
};
