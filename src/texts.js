// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the report of the configuration action, the
// errors of the commands, the band names. Four languages, the four of the
// Gladys interface; German says "du", Spanish "usted". test/i18n.test.js
// checks every table. Brand names (Xiaomi, MiWiFi) stay as is.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './miwifi/errors.js';
import { BANDS } from './miwifi/model.js';

/**
 * An action that failed: Gladys shows the thrown message in red, in the
 * user's language (the handler returns only real successes, shown in green).
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  noHost: {
    en: 'Enter the address of your Xiaomi router in the configuration.',
    fr: "Saisissez l'adresse de votre routeur Xiaomi dans la configuration.",
    de: 'Gib die Adresse deines Xiaomi-Routers in der Konfiguration ein.',
    es: 'Introduzca la dirección de su router Xiaomi en la configuración.',
  },
  invalidHost: {
    en: 'Address not understood (local address, without https), e.g. 192.168.31.1',
    fr: 'Adresse incomprise (adresse locale, sans https), ex. 192.168.31.1',
    de: 'Adresse nicht verstanden (lokale Adresse, ohne https), z. B. 192.168.31.1',
    es: 'Dirección no válida (dirección local, sin https), p. ej. 192.168.31.1',
  },
  noPassword: {
    en: 'Enter the administration password of the router in the configuration.',
    fr: "Saisissez le mot de passe d'administration du routeur dans la configuration.",
    de: 'Gib das Administrationspasswort des Routers in der Konfiguration ein.',
    es: 'Introduzca la contraseña de administración del router en la configuración.',
  },
  connecting: {
    en: 'Connecting to the router…',
    fr: 'Connexion au routeur…',
    de: 'Verbindung zum Router…',
    es: 'Conectando con el router…',
  },
};

// One short explanation per error kind (src/miwifi/errors.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'The router does not answer at this address.',
    fr: 'Le routeur ne répond pas à cette adresse.',
    de: 'Der Router antwortet unter dieser Adresse nicht.',
    es: 'El router no responde en esta dirección.',
  },
  [ERROR_KINDS.NOT_MIWIFI]: {
    en: 'No MiWiFi web interface at this address: enter the local address of the Xiaomi router.',
    fr: "Pas d'interface web MiWiFi à cette adresse : saisissez l'adresse locale du routeur Xiaomi.",
    de: 'Keine MiWiFi-Weboberfläche unter dieser Adresse: Gib die lokale Adresse des Xiaomi-Routers ein.',
    es: 'No hay interfaz web MiWiFi en esta dirección: introduzca la dirección local del router Xiaomi.',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'Password refused by the router (check it, or force the login hash in the configuration).',
    fr: 'Mot de passe refusé par le routeur (vérifiez-le, ou forcez le hachage dans la configuration).',
    de: 'Passwort vom Router abgelehnt (prüfe es oder erzwinge das Hash-Verfahren in der Konfiguration).',
    es: 'Contraseña rechazada por el router (compruébela o fuerce el hash en la configuración).',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'Unexpected answer from the router, see the logs.',
    fr: 'Réponse inattendue du routeur, voir les logs.',
    de: 'Unerwartete Antwort des Routers, sieh in den Protokollen nach.',
    es: 'Respuesta inesperada del router, consulte los registros.',
  },
};

// The band of a network device (text feature, widget, scene variables).
export const BAND_TEXT = {
  [BANDS.WIRED]: { en: 'Ethernet', fr: 'Ethernet', de: 'Ethernet', es: 'Ethernet' },
  [BANDS.WIFI_24]: {
    en: 'Wi-Fi 2.4 GHz',
    fr: 'Wi-Fi 2,4 GHz',
    de: 'WLAN 2,4 GHz',
    es: 'Wi-Fi 2,4 GHz',
  },
  [BANDS.WIFI_5]: { en: 'Wi-Fi 5 GHz', fr: 'Wi-Fi 5 GHz', de: 'WLAN 5 GHz', es: 'Wi-Fi 5 GHz' },
  [BANDS.GUEST]: {
    en: 'Guest Wi-Fi',
    fr: 'Wi-Fi invité',
    de: 'Gäste-WLAN',
    es: 'Wi-Fi de invitados',
  },
  [BANDS.WIFI]: { en: 'Wi-Fi', fr: 'Wi-Fi', de: 'WLAN', es: 'Wi-Fi' },
};

// The "Test the connection" report (a success: the failures are thrown).
export const REPORT_TEXT = {
  en: {
    connected: (name, version) => `Connected to ${name} (firmware ${version}).`,
    wanUp: (ip, type) => `Internet: connected (${type}, ${ip}).`,
    wanDown: 'Internet: the WAN connection is down.',
    wanUnknown: 'Internet: state not readable.',
    clients: (count) => `Devices connected now: ${count}.`,
    followed: (count) => `Devices followed in Gladys: ${count}.`,
    commandsOn: 'Commands enabled.',
    commandsOff: 'Commands disabled (read only).',
  },
  fr: {
    connected: (name, version) => `Connecté à ${name} (firmware ${version}).`,
    wanUp: (ip, type) => `Internet : connecté (${type}, ${ip}).`,
    wanDown: 'Internet : la connexion WAN est coupée.',
    wanUnknown: 'Internet : état illisible.',
    clients: (count) => `Appareils connectés maintenant : ${count}.`,
    followed: (count) => `Appareils suivis dans Gladys : ${count}.`,
    commandsOn: 'Commandes activées.',
    commandsOff: 'Commandes désactivées (lecture seule).',
  },
  de: {
    connected: (name, version) => `Verbunden mit ${name} (Firmware ${version}).`,
    wanUp: (ip, type) => `Internet: verbunden (${type}, ${ip}).`,
    wanDown: 'Internet: Die WAN-Verbindung ist getrennt.',
    wanUnknown: 'Internet: Zustand nicht lesbar.',
    clients: (count) => `Gerade verbundene Geräte: ${count}.`,
    followed: (count) => `In Gladys verfolgte Geräte: ${count}.`,
    commandsOn: 'Befehle aktiviert.',
    commandsOff: 'Befehle deaktiviert (nur lesen).',
  },
  es: {
    connected: (name, version) => `Conectado a ${name} (firmware ${version}).`,
    wanUp: (ip, type) => `Internet: conectado (${type}, ${ip}).`,
    wanDown: 'Internet: la conexión WAN está cortada.',
    wanUnknown: 'Internet: estado no legible.',
    clients: (count) => `Dispositivos conectados ahora: ${count}.`,
    followed: (count) => `Dispositivos seguidos en Gladys: ${count}.`,
    commandsOn: 'Órdenes activadas.',
    commandsOff: 'Órdenes desactivadas (solo lectura).',
  },
};

// Errors of the commands (scene actions and widget buttons), shown in Gladys.
export const ACTION_TEXT = {
  disabled: {
    en: 'Commands are disabled: tick "Allow commands" in the configuration.',
    fr: 'Les commandes sont désactivées : cochez « Autoriser les commandes » dans la configuration.',
    de: 'Befehle sind deaktiviert: Aktiviere „Befehle erlauben“ in der Konfiguration.',
    es: 'Las órdenes están desactivadas: marque «Permitir órdenes» en la configuración.',
  },
  rebootFailed: {
    en: 'The router refused the reboot, see the logs.',
    fr: 'Le routeur a refusé le redémarrage, voir les logs.',
    de: 'Der Router hat den Neustart abgelehnt, sieh in den Protokollen nach.',
    es: 'El router ha rechazado el reinicio, consulte los registros.',
  },
};

export const LANGUAGE_FALLBACK = 'en';

export const pick = (table, language) => table?.[language] ?? table?.[LANGUAGE_FALLBACK] ?? '';
