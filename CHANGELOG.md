# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-02

### Added

- Xiaomi routers with the MiWiFi web interface (AX, BE, Redmi, mesh), read
  locally with the administration password: SHA-1 or SHA-256 login, chosen
  automatically.
- A router device: CPU load, memory used, uptime, firmware version, Internet
  connected, public IP address, download and upload rates, connected devices.
- A presence sensor for each network device you add, with its IP address and
  its connection (Ethernet, Wi-Fi 2.4 GHz, Wi-Fi 5 GHz, guest Wi-Fi), and a
  departure delay.
- Scene triggers: device arrived, device left, first person home, everyone
  left, unknown device connected, Internet down, Internet restored.
- Scene action and widget button to reboot the router, behind "Allow
  commands" (off by default).
- Widgets: the router, and the devices at home.
- Documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-miwifi/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-miwifi/releases/tag/v1.0.0
