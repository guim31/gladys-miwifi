# Xiaomi MiWiFi for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that
follows Xiaomi and Redmi routers with the MiWiFi web interface (AX, BE and mesh
series) over the local network, with the administration password. No Xiaomi
cloud, no account.

> **Developed without the hardware: feedback welcome.** The integration is
> tested against a simulated router that speaks the MiWiFi protocol (nonce
> login in SHA-1 and SHA-256, session token, status, device list, WAN
> information), built from the shapes of the answers published by
> [hass-miwifi](https://github.com/dmamontov/hass-miwifi), with invented
> values, not against a real router. Please report what works and what does
> not in the [issues](https://github.com/guim31/gladys-miwifi/issues).

This project is not affiliated with Xiaomi. Xiaomi and MiWiFi are trademarks of
their owner.

## Features

- **Presence**: each network device you add (phone, laptop, NAS) becomes a
  presence sensor with a departure delay, plus its IP address and its
  connection (Ethernet, Wi-Fi 2.4 GHz, Wi-Fi 5 GHz, guest Wi-Fi).
- **Router**: CPU load, memory used, uptime, firmware version, connected
  devices.
- **Internet**: WAN connection state, public IP address, download and upload
  rates.
- **Scene triggers**: device arrived, device left, first person home, everyone
  left, unknown device connected, Internet down, Internet restored.
- **Scene action** (off by default): reboot the router.
- **Widgets**: the router, and the devices at home.
- Four languages (English, French, German, Spanish).

## Requirements

- A Xiaomi or Redmi router in router mode, with its web interface
  (`http://192.168.31.1` by default) and its administration password.
- Gladys Assistant 5.1 or later, on the same local network.

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the
   address of this repository: `https://github.com/guim31/gladys-miwifi`
   (or install **Xiaomi MiWiFi** from the catalog once it is listed).
2. In **Configuration**, enter the local address of the router and its
   administration password. Save, then click **Test the connection**.
3. Open the **Discovery** tab and add the router and the phones to follow.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

- **Login**: `POST /cgi-bin/luci/api/xqsystem/login` with `username=admin`,
  `logtype=2`, a nonce `0_<mac>_<time>_<random>` and
  `password = sha(nonce + sha(password + key))`, the key being the public one
  of the login page. `newEncryptMode: 1` in `xqsystem/init_info` (no login
  needed) means SHA-256, otherwise SHA-1; without that field both are tried
  once, and the one that worked is kept.
- **Readings**: `misystem/status`, `misystem/devicelist` and
  `xqnetwork/wan_info` under `/cgi-bin/luci/;stok=<token>/api/`, on the
  container's own timer (10 to 60 s); the devices are published with
  `should_poll: false`. An expired token (`code: 401`) means one new login.
- **Presence**: a device is present while the device list has it; away once
  absent for the departure delay. An unreachable router sends nobody away.
- **Storage**: `/data/miwifi-state.json`, the MAC addresses already seen (for
  the unknown-device trigger).

## Development

```bash
npm install
npm test                 # node --test, against the fake Gladys of the SDK and a fake MiWiFi router
npm run lint
npm run format:check
```

## Limits

- One router per integration; mesh nodes are not followed (the devices behind
  them are); the rates are the current WAN traffic as the router reports it;
  plain HTTP on the local network (the password never travels, the readings
  do); no guest Wi-Fi, LED or firmware update control. See the Limits section
  of the user guide.

## Credits

- [dmamontov/hass-miwifi](https://github.com/dmamontov/hass-miwifi)
  (Apache-2.0, Dmitry Mamontov): the login (nonce, public key, SHA-1 /
  SHA-256), the endpoints, the meaning of the connection types, and the shapes
  of the answers the test fixtures follow.
- The Home Assistant
  [`xiaomi`](https://www.home-assistant.io/integrations/xiaomi/) device
  tracker (Apache-2.0), for the device list approach.
- Cover: the Xiaomi logo from
  [Wikimedia Commons](<https://commons.wikimedia.org/wiki/File:Xiaomi_logo_(2021-).svg>)
  (trademark of Xiaomi, used to name the product).
- The structure of [guim31/gladys-keenetic](https://github.com/guim31/gladys-keenetic).

## License

[Apache-2.0](LICENSE)
