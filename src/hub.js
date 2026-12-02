// -----------------------------------------------------------------------------
// The MiWiFi hub: one session on the Xiaomi router, read on a timer of the
// container (the interval chosen in the configuration), its states published
// to Gladys when they change, its scene events fired on transitions, and the
// reboot command of the scene action and the widget.
//
// Gladys never polls these devices (should_poll: false): Gladys 5.2 does not
// reliably poll external devices (GladysAssistant/Gladys#3198), and the scene
// events must fire even for devices that were not added.
// (Adapted from guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import {
  DEVICE_TYPES,
  FEATURE_KEYS,
  buildClientDevice,
  buildRouterDevice,
  clientIds,
  clientName,
  parseDeviceId,
  routerIds,
  routerName,
  slugify,
} from './devices.js';
import { PresenceTracker } from './presence.js';
import { MiWifiClient } from './miwifi/client.js';
import { ERROR_KINDS, MiWifiError } from './miwifi/errors.js';
import { normalizeMac, parseDeviceList, parseStatus, parseWan } from './miwifi/model.js';
import {
  ACTION_TEXT,
  ActionFailure,
  BAND_TEXT,
  CONNECTION_TEXT,
  ERROR_TEXT,
  REPORT_TEXT,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'miwifi-hub' });

export const WIDGET_KEYS = Object.freeze({
  ROUTER: 'router',
  PRESENCE: 'presence',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  ARRIVED: 'device_arrived',
  LEFT: 'device_left',
  FIRST_ARRIVED: 'first_arrived',
  EVERYONE_LEFT: 'everyone_left',
  UNKNOWN_DEVICE: 'unknown_device_connected',
  INTERNET_DOWN: 'internet_down',
  INTERNET_UP: 'internet_up',
});

export const HUB_TIMINGS = {
  // The discovery list follows the devices seen, at most this often.
  discoveryMs: 5 * 60_000,
  // A refused password is tried again this late, not at every reading: each
  // try is a failed login for the router.
  authRetryMs: 5 * 60_000,
  // A present device is published again this often: the "Check presence"
  // scene action of Gladys reads the date of the last value received.
  presentRefreshMs: 2 * 60_000,
  // Any other unchanged value is published again this often, so Gladys never
  // shows it as "no recent value".
  heartbeatMs: 6 * 60 * 60_000,
  // A device seen this long ago leaves the discovery list.
  clientMemoryMs: 7 * 24 * 60 * 60_000,
  // A reboot answers before restarting, or hangs up: never wait long.
  commandTimeoutMs: 15_000,
  // After a reboot asked by Gladys, the WAN going down and up again is not
  // an Internet outage worth a scene.
  rebootQuietMs: 10 * 60_000,
};

const MAX_STATES_PER_REQUEST = 100;
const MAX_DISCOVERED_CLIENTS = 250;
const MAX_KNOWN_MACS = 5000;
// "Unknown device connected" events per reading at most: a reset of the
// router never floods the scenes.
const MAX_UNKNOWN_EVENTS = 5;

const sessionSignature = (config) =>
  JSON.stringify([config.host, config.port, config.password, config.encryption]);

export class MiWifiHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} options.store persistence (src/store.js)
   * @param {object} [options.seams] { request, timeoutMs } network seams (tests)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, store, seams = {}, timers = true, timings, now }) {
    this.gladys = gladys;
    this.store = store;
    this.seams = seams;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.signature = null;
    this.router = null;
    this.resetReading();
    this.saved = { routerId: null, knownMacs: {}, baselined: false };
    this.quietUntil = 0;
    this.silentOutage = false;
    /** Last value published per feature external id: { key, at }. */
    this.published = new Map();
    this.transports = new Map();
    this.connection = null;
    this.discoveryKey = null;
    this.discoveryAt = 0;
    this.pollTimer = null;
    this.polling = null;
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  /** Forget what was read from the router (a new router, a new password). */
  resetReading() {
    this.snapshot = { reachable: null, error: null, status: null, wan: null, gaps: [] };
    this.wanDownSince = null;
    /** Every device listed lately, by MAC: { mac, name, ip, band, lastSeenAt, listedAt }. */
    this.clients = new Map();
    this.lastSeen = new Map();
    this.retryAfter = 0;
    this.presence = new PresenceTracker({
      awayDelayMs: this.config?.awayDelayMs ?? 0,
      now: () => this.now(),
    });
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (router connected, lost, back, user
  // commands). A problem that repeats every reading is logged once, then at
  // debug until it clears. Never a password, its hash nor the token.

  problem(key, message, level = 'warn') {
    if (this.warned.has(key)) {
      logger.debug(message);
      return;
    }
    this.warned.add(key);
    logger[level](message);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    this.saved = {
      knownMacs:
        saved.knownMacs && typeof saved.knownMacs === 'object' && !Array.isArray(saved.knownMacs)
          ? saved.knownMacs
          : {},
      baselined: saved.baselined === true,
      routerId: typeof saved.routerId === 'string' ? saved.routerId : null,
    };
    await this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transports.clear();
    this.connection = null;
    this.discoveryKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const signature = sessionSignature(config);
    if (signature !== this.signature) {
      this.signature = signature;
      await this.polling?.catch(() => {});
      this.client = null;
      if (previous?.host !== config.host) {
        this.router = null;
      }
      this.resetReading();
      this.warned.clear();
    }
    this.presence.awayDelayMs = config.awayDelayMs;
    // The names may have changed language.
    this.discoveryKey = null;
    await this.pollAll();
    this.schedulePoll();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.polling?.catch(() => {});
    this.client = null;
    await this.store.flush();
  }

  ready() {
    return Boolean(this.config?.host && this.config.password);
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.ready()) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', `Reading failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  // --- Reading the router ------------------------------------------------------

  /** One reading; concurrent calls share it. */
  pollAll() {
    this.polling ??= this.poll().finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** Gladys asks for a refresh (onPoll): a reading covers every device. */
  async pollDevice() {
    if (!this.timersEnabled || !this.pollTimer) {
      await this.pollAll();
    }
  }

  async poll() {
    if (!this.ready()) {
      await this.publishConnectionStatus();
      return;
    }
    if (this.now() < this.retryAfter) {
      return;
    }
    let reading;
    try {
      this.client ??= new MiWifiClient({
        host: this.config.host,
        port: this.config.port,
        password: this.config.password,
        encryption: this.config.encryption,
        request: this.seams.request,
        timeoutMs: this.seams.timeoutMs,
        now: this.now,
      });
      reading = await this.client.read();
      reading.info = this.client.info ?? {};
      reading.at = this.now();
    } catch (err) {
      if (!(err instanceof MiWifiError)) {
        throw err;
      }
      await this.applyFailure(err);
      return;
    }
    await this.applyReading(reading);
  }

  /** Forget the token (and, if asked, the hash learned) but keep the client. */
  dropSession(relearn = false) {
    if (!this.client) {
      return;
    }
    this.client.token = null;
    if (relearn) {
      this.client.algorithm = null;
      this.client.info = null;
    }
  }

  label() {
    return this.router ? `Router ${routerName(this.router)}` : `Router ${this.config.host}`;
  }

  async applyFailure(err) {
    const wasError = this.snapshot.error?.kind;
    const wasReachable = this.snapshot.reachable;
    this.snapshot.error = { kind: err.kind, message: err.message };
    this.snapshot.reachable = false;
    // One warning when the problem starts (or changes), not one per reading.
    if (wasError !== err.kind) {
      logger.warn(`${this.label()}: ${err.message}`);
    } else {
      logger.debug(`${this.label()}: ${err.message} (again)`);
    }
    if (err.kind === ERROR_KINDS.AUTH) {
      this.retryAfter = this.now() + this.timings.authRetryMs;
    }
    // A new login next time (the router may have restarted), with the hash
    // already learned; a refused password asks the router again.
    this.dropSession(err.kind === ERROR_KINDS.AUTH);
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (wasReachable !== false) {
      this.refreshWidgets();
    }
  }

  async applyReading(reading) {
    const now = reading.at;
    const status = parseStatus(reading.status, reading.info);
    const routerId = status.mac
      ? slugify(status.mac)
      : status.serial
        ? `sn-${slugify(status.serial)}`
        : `host-${slugify(this.config.host)}`;
    if (this.router && this.router.id !== routerId) {
      // Another router at the same address: start over.
      this.resetReading();
    }
    if (this.saved.routerId !== routerId) {
      // The MAC addresses known on another router say nothing about this one.
      if (this.saved.routerId !== null) {
        this.saved.knownMacs = {};
        this.saved.baselined = false;
      }
      this.saved.routerId = routerId;
      this.store.save(this.saved);
    }
    const recovered = this.snapshot.reachable === false;
    this.router = {
      id: routerId,
      host: this.config.host,
      platform: status.platform,
      firmware: status.firmware,
      routerName: status.routerName,
    };
    if (this.snapshot.error || this.snapshot.reachable !== true) {
      logger.info(
        this.snapshot.error
          ? `${this.label()}: connection restored`
          : `${this.label()}: connected (firmware ${status.firmware ?? '?'}, ${this.client.algorithm} login)`,
      );
    }
    this.snapshot.error = null;
    this.snapshot.reachable = true;
    this.retryAfter = 0;
    if (recovered) {
      this.presence.restart(now);
    }
    for (const gap of reading.gaps) {
      this.problem(`gap:${gap.what}`, `${this.label()}: ${gap.message}`);
    }
    if (!reading.gaps.some((gap) => gap.what === 'wan_info')) {
      this.resolved('gap:wan_info', `${this.label()}: WAN information readable again`);
    }
    this.snapshot.gaps = reading.gaps;
    this.snapshot.status = status;

    const widgetsChanged = new Set();
    // WAN information refused this time: the last one stands (no false transition).
    const wan = reading.wan ? parseWan(reading.wan) : this.snapshot.wan;
    // A last value kept for the transitions, never shown nor published as current.
    this.snapshot.wanStale = !reading.wan;
    await this.applyWan(wan, now, widgetsChanged);

    const listed = parseDeviceList(reading.devices);
    const seen = new Map([...listed].filter(([, client]) => client.seen));
    this.lastSeen = seen;
    for (const client of listed.values()) {
      const known = this.clients.get(client.mac);
      this.clients.set(client.mac, {
        ...known,
        ...Object.fromEntries(Object.entries(client).filter(([, value]) => value !== null)),
        lastSeenAt: client.seen ? now : (known?.lastSeenAt ?? null),
        listedAt: now,
      });
    }
    for (const [mac, client] of this.clients) {
      if (now - (client.listedAt ?? 0) > this.timings.clientMemoryMs) {
        this.clients.delete(mac);
      }
    }
    // The router counts the connected devices (mesh nodes aside); the list as a fallback.
    status.onlineCount ??= [...seen.values()].filter((client) => !client.mesh).length;

    const changes = this.presence.update(this.followedClients(), seen);
    if (changes.length > 0) {
      widgetsChanged.add(WIDGET_KEYS.PRESENCE);
    }
    await this.firePresence(changes);
    await this.detectUnknownDevices(seen, now);
    await this.publishDevices();
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    for (const key of widgetsChanged) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  /** The WAN connection, its transitions. */
  async applyWan(wan, now, widgetsChanged) {
    const before = this.snapshot.wan;
    this.snapshot.wan = wan;
    if (!wan || wan.up === null) {
      return;
    }
    if (!before || before.up === null) {
      if (wan.up === false) {
        this.wanDownSince = now;
      }
      return;
    }
    // Transitions: one event each, never on the first reading, nor while the
    // router restarts after a reboot asked by Gladys.
    const quiet = now < this.quietUntil;
    if (before.up && !wan.up) {
      this.wanDownSince = now;
      logger.info(`${this.label()}: Internet is down`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      this.silentOutage = quiet;
      if (!quiet) {
        await this.fire(TRIGGERS.INTERNET_DOWN, {});
      }
    } else if (!before.up && wan.up) {
      const downMinutes = Math.round((now - (this.wanDownSince ?? now)) / 60_000);
      this.wanDownSince = null;
      logger.info(`${this.label()}: Internet is back after ${downMinutes} min`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      // An outage that started silently ends silently.
      if (!quiet && !this.silentOutage) {
        await this.fire(TRIGGERS.INTERNET_UP, { down_minutes: downMinutes });
      }
      this.silentOutage = false;
    } else if (!wan.up && this.silentOutage && !quiet) {
      // Still down once the reboot window is over: a real outage after all.
      this.silentOutage = false;
      await this.fire(TRIGGERS.INTERNET_DOWN, {});
    }
  }

  /** The name of a followed device: its name in Gladys, else in the router. */
  deviceName(mac) {
    const externalId = clientIds(this.gladys, mac).device;
    const device = (this.gladys.devices ?? []).find((item) => item.external_id === externalId);
    return (
      device?.name || clientName({ mac, name: this.clients.get(mac)?.name }, this.config.language)
    );
  }

  bandLabel(band) {
    return band ? pick(BAND_TEXT[band], this.config.language) : null;
  }

  /** Arrival and departure events of the followed devices (never on the first reading). */
  async firePresence(changes) {
    const real = changes.filter((change) => change.before !== null);
    if (real.length === 0) {
      return;
    }
    const followed = this.followedClients();
    const presentNow = followed.filter((mac) => this.presence.presence(mac) === 1).length;
    const changed = new Map(changes.map((change) => [change.mac, change]));
    // Present before this reading: the unchanged present ones, and the changed ones that were.
    const presentBefore = followed.filter((mac) =>
      changed.has(mac) ? changed.get(mac).before === 1 : this.presence.presence(mac) === 1,
    ).length;
    for (const { mac, after } of real) {
      const client = this.clients.get(mac);
      const data = { device: clientIds(this.gladys, mac).device, name: this.deviceName(mac) };
      if (after === 1) {
        logger.info(`${this.label()}: ${mac} arrived`);
        await this.fire(TRIGGERS.ARRIVED, {
          ...data,
          ip: client?.ip ?? null,
          connection: this.bandLabel(client?.band),
        });
      } else {
        logger.info(`${this.label()}: ${mac} left`);
        await this.fire(TRIGGERS.LEFT, data);
      }
    }
    const arrivals = real.filter((change) => change.after === 1);
    const departures = real.filter((change) => change.after === 0);
    // Nobody was home before this reading, and someone is now.
    if (arrivals.length > 0 && presentBefore === 0) {
      const first = arrivals[0].mac;
      await this.fire(TRIGGERS.FIRST_ARRIVED, {
        device: clientIds(this.gladys, first).device,
        name: this.deviceName(first),
      });
    }
    // The last followed device present has just left.
    if (departures.length > 0 && presentNow === 0) {
      const last = departures[departures.length - 1].mac;
      await this.fire(TRIGGERS.EVERYONE_LEFT, { last_name: this.deviceName(last) });
    }
  }

  /** Fire "unknown device connected" for a MAC address never seen before. */
  async detectUnknownDevices(seen, now) {
    const known = this.saved.knownMacs;
    let changed = false;
    let fired = 0;
    for (const client of seen.values()) {
      if (client.mac in known) {
        continue;
      }
      known[client.mac] = now;
      changed = true;
      if (!this.saved.baselined) {
        continue; // the first reading learns the network as it is
      }
      logger.info(`${this.label()}: new device on the network (${client.band ?? '?'})`);
      if (fired < MAX_UNKNOWN_EVENTS) {
        fired += 1;
        await this.fire(TRIGGERS.UNKNOWN_DEVICE, {
          mac: client.mac,
          ip: client.ip ?? null,
          name: client.name ?? null,
          connection: this.bandLabel(client.band),
        });
      }
    }
    if (!this.saved.baselined && seen.size > 0) {
      this.saved.baselined = true;
      changed = true;
    }
    const macs = Object.keys(known);
    if (macs.length > MAX_KNOWN_MACS) {
      // The oldest first.
      macs
        .sort((a, b) => known[a] - known[b])
        .slice(0, macs.length - MAX_KNOWN_MACS)
        .forEach((mac) => delete known[mac]);
    }
    if (changed) {
      this.store.save(this.saved);
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Devices -------------------------------------------------------------------

  /** The devices the user added to Gladys, by type. */
  createdDevices(type) {
    return (this.gladys.devices ?? []).filter(
      (device) => parseDeviceId(this.gladys, device.external_id)?.type === type,
    );
  }

  /** MAC addresses of the network devices added to Gladys. */
  followedClients() {
    const macs = [];
    for (const device of this.createdDevices(DEVICE_TYPES.CLIENT)) {
      const mac = normalizeMac(parseDeviceId(this.gladys, device.external_id).id);
      if (mac && !macs.includes(mac)) {
        macs.push(mac);
      }
    }
    return macs;
  }

  discoveredClients() {
    const followed = new Set(this.followedClients());
    // Mesh nodes are part of the router network, not devices to follow.
    const list = [...this.clients.values()].filter((client) => !client.mesh);
    // The followed ones first (always listed), then the most recently seen.
    list.sort(
      (a, b) =>
        Number(followed.has(b.mac)) - Number(followed.has(a.mac)) ||
        (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) ||
        a.mac.localeCompare(b.mac),
    );
    const result = list.slice(0, MAX_DISCOVERED_CLIENTS);
    for (const mac of followed) {
      if (!result.some((client) => client.mac === mac)) {
        result.push({ mac, name: null });
      }
    }
    return result;
  }

  async publishDevices({ force = false } = {}) {
    const language = this.config.language;
    const devices = [];
    if (this.router) {
      devices.push(buildRouterDevice(this.gladys, this.router, language));
    }
    const clients = this.discoveredClients();
    devices.push(...clients.map((client) => buildClientDevice(this.gladys, client, language)));

    // The router publishes at once; the device list at most every few minutes.
    const structure = JSON.stringify(devices.slice(0, devices.length - clients.length));
    const members = clients
      .map((client) => `${client.mac}=${client.name ?? ''}`)
      .sort()
      .join(',');
    const key = `${structure}|${members}`;
    if (!force && key === this.discoveryKey) {
      return;
    }
    const structureChanged = !this.discoveryKey?.startsWith(`${structure}|`);
    if (!force && !structureChanged && this.now() - this.discoveryAt < this.timings.discoveryMs) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discoveryKey = key;
      this.discoveryAt = this.now();
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the router, publish everything again. */
  async rediscover() {
    await this.pollAll();
    await this.publishDevices({ force: true });
  }

  /** The user added a device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    for (const feature of device.features ?? []) {
      this.published.delete(feature.external_id);
    }
    const parsed = parseDeviceId(this.gladys, device.external_id);
    if (parsed?.type === DEVICE_TYPES.CLIENT && this.snapshot.reachable) {
      // Follow it at once, from the last reading (no event: it was unknown).
      // Only this one: the others change at the next reading, with their events.
      const mac = normalizeMac(parsed.id);
      if (mac) {
        this.presence.update([mac], this.lastSeen);
      }
    }
    await this.publishStates();
    if (parsed) {
      this.gladys.requestWidgetRefresh(
        parsed.type === DEVICE_TYPES.CLIENT ? WIDGET_KEYS.PRESENCE : WIDGET_KEYS.ROUTER,
      );
    }
  }

  /** A device renamed or deleted in Gladys: the widgets show the Gladys names. */
  onDeviceChanged() {
    this.gladys.requestWidgetRefresh(WIDGET_KEYS.PRESENCE);
  }

  // --- Publishing to Gladys ------------------------------------------------------------

  /** Every value to publish: { externalId, value, heartbeat }. */
  stateEntries() {
    const entries = [];
    const add = (externalId, value, heartbeat = this.timings.heartbeatMs) => {
      if (value === null || value === undefined) {
        return;
      }
      entries.push({ externalId, value, heartbeat });
    };
    const text = (value) => (value ? { text: String(value) } : null);
    if (this.router && this.snapshot.reachable) {
      const ids = routerIds(this.gladys, this.router.id);
      const { status, wan } = this.snapshot;
      add(ids.feature(FEATURE_KEYS.CPU), status.cpuLoad);
      add(ids.feature(FEATURE_KEYS.MEMORY), status.memoryUsage);
      if (status.uptimeSeconds !== null) {
        add(ids.feature(FEATURE_KEYS.UPTIME), Math.floor(status.uptimeSeconds / 3600));
      }
      add(ids.feature(FEATURE_KEYS.FIRMWARE), text(status.firmware));
      add(ids.feature(FEATURE_KEYS.DOWNLOAD), status.download);
      add(ids.feature(FEATURE_KEYS.UPLOAD), status.upload);
      add(ids.feature(FEATURE_KEYS.CONNECTED), status.onlineCount);
      if (wan && wan.up !== null && !this.snapshot.wanStale) {
        add(ids.feature(FEATURE_KEYS.WAN), wan.up ? 1 : 0);
      }
      add(ids.feature(FEATURE_KEYS.WAN_IP), text(this.snapshot.wanStale ? null : wan?.ip));
    }
    for (const mac of this.followedClients()) {
      const ids = clientIds(this.gladys, mac);
      const present = this.presence.presence(mac);
      add(
        ids.feature(FEATURE_KEYS.PRESENCE),
        present,
        present === 1 ? this.timings.presentRefreshMs : this.timings.heartbeatMs,
      );
      // The last address and band known, kept while the device is away.
      const client = this.clients.get(mac);
      add(ids.feature(FEATURE_KEYS.IP), text(client?.ip));
      add(ids.feature(FEATURE_KEYS.BAND), text(this.bandLabel(client?.band)));
    }
    return entries;
  }

  /** Publish the values that changed (or whose heartbeat is due), for the added devices only. */
  async publishStates() {
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const now = this.now();
    const keyOf = (value) => (typeof value === 'object' ? `text:${value.text}` : value);
    const due = this.stateEntries().filter(({ externalId, value, heartbeat }) => {
      if (!created.has(externalId)) {
        return false; // Gladys would drop it, and count it in its quota
      }
      const last = this.published.get(externalId);
      return !last || last.key !== keyOf(value) || now - last.at >= heartbeat;
    });
    for (let at = 0; at < due.length; at += MAX_STATES_PER_REQUEST) {
      const batch = due.slice(at, at + MAX_STATES_PER_REQUEST);
      try {
        await this.gladys.publishStates(
          batch.map(({ externalId, value }) =>
            typeof value === 'object'
              ? { device_feature_external_id: externalId, text: value.text }
              : { device_feature_external_id: externalId, state: value },
          ),
        );
        for (const { externalId, value } of batch) {
          this.published.set(externalId, { key: keyOf(value), at: now });
        }
        this.resolved('states');
      } catch (err) {
        this.problem('states', `States refused by Gladys: ${err.message}`);
      }
    }
  }

  async publishTransports() {
    if (this.snapshot.reachable === null || !this.router) {
      return;
    }
    const transport = this.snapshot.reachable
      ? DEVICE_TRANSPORTS.LOCAL
      : DEVICE_TRANSPORTS.UNREACHABLE;
    const id = routerIds(this.gladys, this.router.id).device;
    if (this.transports.get(id) === transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([{ external_id: id, transport }]);
      this.transports.set(id, transport);
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The status under the integration name. */
  connectionStatus() {
    if (!this.config.host) {
      return {
        connected: false,
        message: this.config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost,
      };
    }
    if (!this.config.password) {
      return { connected: false, message: CONNECTION_TEXT.noPassword };
    }
    if (this.snapshot.error) {
      return { connected: false, message: ERROR_TEXT[this.snapshot.error.kind] };
    }
    if (this.snapshot.reachable) {
      return { connected: true };
    }
    return { connected: false, message: CONNECTION_TEXT.connecting };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Commands --------------------------------------------------------------------------

  /** Restart the router (scene action and widget button). */
  async reboot() {
    if (!this.config?.allowCommands) {
      throw new ActionFailure(ACTION_TEXT.disabled);
    }
    if (!this.ready()) {
      throw new ActionFailure(this.connectionStatus().message);
    }
    // A fresh reading first: a router that no longer answers would hang up on
    // the reboot too, and that must not pass for "restarting".
    this.retryAfter = 0;
    await this.pollAll();
    if (!this.client || !this.snapshot.reachable) {
      throw new ActionFailure(
        ERROR_TEXT[this.snapshot.error?.kind] ?? ERROR_TEXT[ERROR_KINDS.UNREACHABLE],
      );
    }
    try {
      await this.client.reboot({ timeoutMs: this.timings.commandTimeoutMs });
    } catch (err) {
      // The router may hang up before answering: it is restarting.
      if (!(err instanceof MiWifiError && err.kind === ERROR_KINDS.UNREACHABLE)) {
        logger.warn(`Reboot refused: ${err.message}`);
        throw new ActionFailure(
          err instanceof MiWifiError && err.kind === ERROR_KINDS.AUTH
            ? ERROR_TEXT[ERROR_KINDS.AUTH]
            : ACTION_TEXT.rebootFailed,
        );
      }
    }
    logger.info(`${this.label()}: reboot requested`);
    this.quietUntil = this.now() + this.timings.rebootQuietMs;
    this.dropSession();
    return { rebooting: true };
  }

  // --- Report ----------------------------------------------------------------------------

  /** "Test the connection": log in again, then read everything. Throws on failure. */
  async testConnection() {
    await this.polling?.catch(() => {});
    this.dropSession();
    this.retryAfter = 0;
    await this.pollAll();
    if (!this.ready() || !this.snapshot.reachable) {
      throw new ActionFailure(this.connectionStatus().message ?? ERROR_TEXT.unreachable);
    }
    const message = {};
    for (const language of Object.keys(REPORT_TEXT)) {
      message[language] = this.report(language);
    }
    return message;
  }

  report(language) {
    const text = REPORT_TEXT[language];
    const { status, wan } = this.snapshot;
    const lines = [text.connected(routerName(this.router), status.firmware ?? '?')];
    if (wan?.up === true) {
      lines.push(text.wanUp(wan.ip ?? '?', wan.type ?? '?'));
    } else if (wan?.up === false) {
      lines.push(text.wanDown);
    } else {
      lines.push(text.wanUnknown);
    }
    lines.push(text.clients(status.onlineCount ?? '–'));
    lines.push(text.followed(this.followedClients().length));
    lines.push(this.config.allowCommands ? text.commandsOn : text.commandsOff);
    return lines.join('\n');
  }
}
