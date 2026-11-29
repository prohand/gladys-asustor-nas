// -----------------------------------------------------------------------------
// Link between the SDK handlers and the NAS: discovery, polling and the
// manifest action. index.js only wires these functions to the SDK.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES, createLogger } from '@gladysassistant/integration-sdk';
import { readNas } from '../asustor.js';
import { createSnmpClient, createUdpTransport } from '../snmp.js';
import { nas } from './nas.js';

const logger = createLogger({ name: 'asustor-nas' });

/**
 * The SNMP client of the configured NAS. `send` replaces the UDP transport
 * (tests).
 */
export function createClient(config, send) {
  if (!config.host) {
    throw new Error('No NAS address configured');
  }
  return createSnmpClient({
    community: config.community,
    send: send ?? createUdpTransport({ host: config.host, port: config.port }),
  });
}

/**
 * Read the NAS and build its discovery payload.
 * @returns {Promise<{ snapshot: object, devices: object[] }>}
 */
export async function discover(gladys, config, send) {
  const snapshot = await readNas(createClient(config, send));
  return { snapshot, devices: [nas.buildDevice(gladys, snapshot, config)] };
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 300 s interval does not slip to 360 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the `onPoll` dispatcher (the NAS is the only device type): read the NAS at the refresh interval the
 * user chose (`poll_frequency`, in seconds) and publish its values. Gladys
 * polls every minute; the polls in between are skipped.
 *
 * Resolves `true` when the NAS was read, `false` when the poll was skipped.
 * A read that throws is retried at the next poll.
 */
export function createPoller(send) {
  const lastReads = new Map();
  return async function pollDevice(gladys, device, config) {
    const now = Date.now();
    const lastRead = lastReads.get(device.external_id);
    if (
      lastRead !== undefined &&
      now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
    ) {
      return false;
    }
    const snapshot = await readNas(createClient(config, send));
    if (nas.deviceExternalId(gladys, snapshot, config) !== device.external_id) {
      // The address now answers for another NAS: never write its values into
      // this one's history.
      throw new Error(`The NAS at ${config.host} is not ${device.external_id} anymore`);
    }
    const states = nas.buildStates(gladys, snapshot, config);
    logger.debug(`Read ${states.length} values from ${snapshot.name}`);
    if (states.length > 0) {
      await gladys.publishStates(states);
    }
    lastReads.set(device.external_id, now);
    return true;
  };
}

/**
 * The `test_connection` manifest action: read the NAS once and describe it.
 */
export async function testConnection(config, send) {
  const snapshot = await readNas(createClient(config, send));
  const volumes = snapshot.volumes.length;
  return {
    en: `Connected to ${snapshot.name}: CPU ${snapshot.cpu_usage ?? '?'} %, memory ${snapshot.memory_usage ?? '?'} %, ${volumes} volume(s).`,
    fr: `Connecté à ${snapshot.name} : CPU ${snapshot.cpu_usage ?? '?'} %, mémoire ${snapshot.memory_usage ?? '?'} %, ${volumes} volume(s).`,
  };
}
