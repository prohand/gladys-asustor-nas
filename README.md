# Asustor NAS

Monitor an Asustor NAS from Gladys, locally over SNMP v2c: CPU, memory, load, uptime, temperatures, fans and data volumes.

_Surveillez votre NAS Asustor depuis Gladys, en local via SNMP._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-asustor-nas/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Asustor NAS** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-asustor-nas · Open in a codespace: https://codespaces.new/prohand/gladys-asustor-nas

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-asustor-nas:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
