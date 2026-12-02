// -----------------------------------------------------------------------------
// Presence of the network devices, from one reading of the router.
//
// A device is *seen* when the device list of the router has it connected
// (cable, Wi-Fi of the router or of a mesh node). A seen device is present at once; a device
// no longer seen becomes away only once the departure delay has passed since
// it was last seen: a phone asleep drops off the Wi-Fi for a few minutes
// without leaving home.
//
// When the router cannot be read, nothing changes, and the delay starts again
// when it answers (restart()): an outage or a reboot of the router never sends
// the whole household away. (Adapted from guim31/gladys-keenetic.)
// -----------------------------------------------------------------------------

export class PresenceTracker {
  /**
   * @param {object} options
   * @param {number} options.awayDelayMs
   * @param {() => number} options.now
   */
  constructor({ awayDelayMs, now }) {
    this.awayDelayMs = awayDelayMs;
    this.now = now;
    this.startedAt = now();
    /** @type {Map<string, { present: 0|1|null, lastSeen: number|null, since: number|null }>} */
    this.records = new Map();
  }

  record(mac) {
    let record = this.records.get(mac);
    if (!record) {
      record = { present: null, lastSeen: null, since: null };
      this.records.set(mac, record);
    }
    return record;
  }

  /**
   * Apply one successful reading to the followed devices.
   * @param {string[]} followed MAC addresses of the devices added to Gladys
   * @param {Map<string, { seen: boolean }>} clients collectClients()
   * @returns {{ mac: string, before: 0|1|null, after: 0|1 }[]} the changes
   */
  update(followed, clients) {
    const now = this.now();
    const changed = [];
    for (const mac of followed) {
      const record = this.record(mac);
      const before = record.present;
      if (clients.get(mac)?.seen) {
        record.lastSeen = now;
        record.present = 1;
      } else {
        // Never seen since the start: the delay counts from the start.
        const lastSeen = record.lastSeen ?? this.startedAt;
        if (record.present !== 0 && now - lastSeen >= this.awayDelayMs) {
          record.present = 0;
        }
      }
      if (record.present !== before) {
        record.since = now;
        changed.push({ mac, before, after: record.present });
      }
    }
    return changed;
  }

  /**
   * The router is readable again after an outage or a reboot: the devices not
   * yet back on its Wi-Fi get the whole departure delay from now, instead of
   * being sent away at once.
   */
  restart(now = this.now()) {
    for (const record of this.records.values()) {
      if (record.present !== 0) {
        record.lastSeen = Math.max(record.lastSeen ?? 0, now);
      }
    }
    this.startedAt = Math.max(this.startedAt, now);
  }

  /** 1, 0, or null while unknown (not seen since the start, delay not over). */
  presence(mac) {
    return this.records.get(mac)?.present ?? null;
  }

  get(mac) {
    return this.records.get(mac) ?? null;
  }
}
