// -----------------------------------------------------------------------------
// Entry point of the Asustor NAS integration.
//
// Role of this file: wire the SDK to the NAS (src/devices/). It holds no SNMP
// logic; it only registers the handlers BEFORE connect(), then connects.
//
// The SDK reads the environment variables the Gladys supervisor gives the
// container (GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN...):
// `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { createPoller, discover, testConnection } from './src/devices/index.js';

const gladys = new GladysIntegration();

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();

// Read the NAS, publish it in the Discovery tab and report the outcome as the
// connection status of the Configuration screen.
async function publishNas() {
  if (!config.host) {
    await gladys.setConnectionStatus(false, {
      en: 'Enter the address of the NAS in the configuration.',
      fr: "Saisissez l'adresse du NAS dans la configuration.",
    });
    return;
  }
  try {
    const { snapshot, devices } = await discover(gladys, config);
    await gladys.publishDiscoveredDevices(devices);
    logger.info(`NAS "${snapshot.name}" published`);
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.error(`Cannot read the NAS at ${config.host}: ${err.message}`);
    await gladys.setConnectionStatus(false, {
      en: `Cannot reach the NAS over SNMP (${err.message}). Check the address, the community and that SNMP is enabled in ADM.`,
      fr: `Impossible de joindre le NAS en SNMP (${err.message}). Vérifiez l'adresse, la communauté et que SNMP est activé dans ADM.`,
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
// green (without re-sending it on every poll).
const pollDevice = createPoller();
let pollFailed = false;
gladys.onPoll(async (device) => {
  try {
    if (!(await pollDevice(gladys, device, config))) {
      logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
    } else if (pollFailed) {
      pollFailed = false;
      await gladys.setConnectionStatus(true);
    }
  } catch (err) {
    pollFailed = true;
    await gladys
      .setConnectionStatus(false, {
        en: `The NAS does not answer (${err.message}).`,
        fr: `Le NAS ne répond pas (${err.message}).`,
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
