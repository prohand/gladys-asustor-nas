// -----------------------------------------------------------------------------
// Entry point of the Asustor NAS integration.
//
// Role of this file: wire the SDK to the NAS (src/devices/), the scenes
// (src/scenes.js) and the dashboard widget (src/widgets.js). It holds no SNMP
// logic; it only registers the handlers BEFORE connect(), then connects.
//
// The SDK reads the environment variables the Gladys supervisor gives the
// container (GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN...):
// `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { createPoller, discover, testConnection } from './src/devices/index.js';
import { createMonitor, registerSceneActions } from './src/scenes.js';
import { WIDGET_KEY, registerWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();
const getConfig = () => config;

// Last state of the NAS: fires the scene triggers, fills the widget.
const monitor = createMonitor(gladys);

// Ask the open dashboards to re-pull the widget (rate-limited by the core).
function refreshWidget() {
  try {
    gladys.requestWidgetRefresh(WIDGET_KEY);
  } catch (err) {
    logger.debug(`Widget refresh not sent: ${err.message}`);
  }
}

// Read the NAS, publish it in the Discovery tab and report the outcome as the
// connection status of the Configuration screen.
async function publishNas() {
  if (!config.host) {
    await gladys.setConnectionStatus(false, {
      en: 'Enter the address of the NAS in the configuration.',
      fr: "Saisissez l'adresse du NAS dans la configuration.",
      de: 'Geben Sie die Adresse des NAS in der Konfiguration ein.',
      es: 'Introduzca la dirección del NAS en la configuración.',
    });
    return;
  }
  try {
    const { snapshot, devices } = await discover(gladys, config);
    monitor.remember(devices[0].external_id, snapshot);
    await gladys.publishDiscoveredDevices(devices);
    logger.info(`NAS "${snapshot.name}" published`);
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.error(`Cannot read the NAS at ${config.host}: ${err.message}`);
    monitor.rememberFailure(err);
    await gladys.setConnectionStatus(false, {
      en: `Cannot reach the NAS over SNMP (${err.message}). Check the address, the community and that SNMP is enabled in ADM.`,
      fr: `Impossible de joindre le NAS en SNMP (${err.message}). Vérifiez l'adresse, la communauté et que SNMP est activé dans ADM.`,
      de: `Das NAS ist per SNMP nicht erreichbar (${err.message}). Prüfen Sie die Adresse, die Community und ob SNMP in ADM aktiviert ist.`,
      es: `No se puede acceder al NAS por SNMP (${err.message}). Compruebe la dirección, la comunidad y que SNMP esté activado en ADM.`,
    });
  }
}

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> reading the NAS');
  await publishNas();
});

// --- Polling: Gladys asks to refresh the NAS ---------------------------------
// A failed read turns the status red; the next successful one turns it back
// green (without re-sending it on every poll). The monitor fires the scene
// triggers of what changed.
const pollDevice = createPoller(undefined, monitor);
let pollFailed = false;
gladys.onPoll(async (device) => {
  try {
    if (!(await pollDevice(gladys, device, config))) {
      logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
      return;
    }
    refreshWidget();
    if (pollFailed) {
      pollFailed = false;
      await gladys.setConnectionStatus(true);
    }
  } catch (err) {
    refreshWidget();
    pollFailed = true;
    await gladys
      .setConnectionStatus(false, {
        en: `The NAS does not answer (${err.message}).`,
        fr: `Le NAS ne répond pas (${err.message}).`,
        de: `Das NAS antwortet nicht (${err.message}).`,
        es: `El NAS no responde (${err.message}).`,
      })
      .catch(() => {});
    throw err;
  }
});

// --- Manifest action: "Test the connection" ----------------------------------
gladys.onAction('test_connection', () => {
  logger.info('Action test_connection');
  return testConnection(config);
});

// --- Scene actions and dashboard widget -------------------------------------
registerSceneActions(gladys, { getConfig, monitor });
registerWidgets(gladys, { getConfig, monitor });

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  config = normalizeConfig(newConfig);
  await publishNas();
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    await publishNas();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Die Initialisierung ist fehlgeschlagen, prüfen Sie die Logs der Integration.',
        es: 'La inicialización ha fallado, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Asustor NAS integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
