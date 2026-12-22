# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.3.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.3.0] - 2026-11-30

### Added

- Scene triggers: NAS offline, NAS back online, NAS restarted, volume almost full, high temperature and fan stopped, with a NAS filter and scene variables.
- Scene actions: "Refresh the NAS" (reads the NAS now and returns its main figures) and "Read a volume" (usage, free and total space of one volume).
- "NAS status" dashboard widget: CPU and memory gauges, hottest temperature, fullest volumes, state, uptime, free space and a refresh button.
- Alert thresholds of the volume and temperature triggers in the configuration (90 % and 70 °C by default).
- German and Spanish texts everywhere in the manifest, the connection messages, the action messages and the widget.

### Changed

- `SECURITY.md` names the integration and links to the Security tab of the repository.

## [1.2.0] - 2026-11-29

- Maintenance release, no functional change.

## [1.1.0] - 2026-11-29

### Added

- First version of the Asustor NAS integration, created from the Gladys JavaScript template.
- Local monitoring of an Asustor NAS over SNMP v2c (net-snmp agent of ADM), with a built-in SNMP client and no new dependency.
- NAS device: CPU usage, memory usage, load average, uptime, LM-SENSORS temperatures and fans, used and free space of each data volume. The NAS is identified by its MAC address.
- Configuration (address, port, community, refresh interval) and a "Test the connection" action.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).
- Catalog descriptions written in English, French, German and Spanish.

### Removed

- The template examples: demo devices, Open-Meteo weather station, scene trigger and action, dashboard widget.

[Unreleased]: https://github.com/prohand/gladys-asustor-nas/compare/v1.3.1...HEAD
[1.3.1]: https://github.com/prohand/gladys-asustor-nas/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/prohand/gladys-asustor-nas/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/prohand/gladys-asustor-nas/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/prohand/gladys-asustor-nas/releases/tag/v1.1.0
