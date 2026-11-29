// A fake SNMP v2c agent: answers GET and GETNEXT from an OID → value table,
// through the injectable transport of src/snmp.js (no network).

import { PDU, decodeMessage, encodeMessage } from '../../src/snmp.js';

const NO_SUCH_INSTANCE = 0x81;
const END_OF_MIB_VIEW = 0x82;

function compareOids(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    if (x[i] !== y[i]) {
      return x[i] - y[i];
    }
  }
  return x.length - y.length;
}

/**
 * @param {Record<string, unknown>} table OID → value (number, string, Buffer or { type, value })
 * @param {{ community?: string }} [options] a wrong community gets no answer
 */
export function createFakeAgent(table, { community = 'public' } = {}) {
  const oids = Object.keys(table).sort(compareOids);
  const agent = {
    requests: 0,
    async send(datagram) {
      agent.requests += 1;
      const request = decodeMessage(datagram);
      if (request.community !== community) {
        throw new Error('timeout (wrong community)');
      }
      const varbinds = request.varbinds.map(({ oid }) => {
        if (request.type === PDU.GET) {
          return { oid, value: oid in table ? table[oid] : { type: NO_SUCH_INSTANCE } };
        }
        const next = oids.find((candidate) => compareOids(candidate, oid) > 0);
        return next ? { oid: next, value: table[next] } : { oid, value: { type: END_OF_MIB_VIEW } };
      });
      return encodeMessage({
        community,
        type: PDU.RESPONSE,
        requestId: request.requestId,
        varbinds,
      });
    },
  };
  return agent;
}

const TIMETICKS = 0x43;
const GAUGE32 = 0x42;

// What the net-snmp agent of an ADM NAS (two volumes, LM-SENSORS) answers.
export const AS5304T = {
  '1.3.6.1.2.1.1.1.0': 'Linux AS5304T 5.13.x #1 SMP x86_64',
  '1.3.6.1.2.1.1.3.0': { type: TIMETICKS, value: 1000 },
  '1.3.6.1.2.1.1.5.0': 'nas-salon',
  '1.3.6.1.2.1.2.2.1.2.1': 'lo',
  '1.3.6.1.2.1.2.2.1.2.2': 'docker0',
  '1.3.6.1.2.1.2.2.1.2.3': 'eth0',
  '1.3.6.1.2.1.2.2.1.6.1': Buffer.alloc(0),
  '1.3.6.1.2.1.2.2.1.6.2': Buffer.from('0242ac110001', 'hex'),
  '1.3.6.1.2.1.2.2.1.6.3': Buffer.from('107b445a0c11', 'hex'),
  // 3 days of uptime, in hundredths of a second.
  '1.3.6.1.2.1.25.1.1.0': { type: TIMETICKS, value: 3 * 86400 * 100 },
  '1.3.6.1.2.1.25.2.3.1.3.1': 'Physical memory',
  '1.3.6.1.2.1.25.2.3.1.3.31': '/',
  '1.3.6.1.2.1.25.2.3.1.3.40': '/volume0',
  '1.3.6.1.2.1.25.2.3.1.3.41': '/volume1',
  '1.3.6.1.2.1.25.2.3.1.3.42': '/volume2',
  '1.3.6.1.2.1.25.2.3.1.4.1': 1024,
  '1.3.6.1.2.1.25.2.3.1.4.31': 4096,
  '1.3.6.1.2.1.25.2.3.1.4.40': 4096,
  '1.3.6.1.2.1.25.2.3.1.4.41': 4096,
  '1.3.6.1.2.1.25.2.3.1.4.42': 4096,
  '1.3.6.1.2.1.25.2.3.1.5.1': 4000000,
  '1.3.6.1.2.1.25.2.3.1.5.31': 100000,
  '1.3.6.1.2.1.25.2.3.1.5.40': 500000,
  // volume1: 4 GiB × 1024 = 4 TiB (1,073,741,824 blocks of 4 KiB), 25 % used.
  '1.3.6.1.2.1.25.2.3.1.5.41': 1073741824,
  '1.3.6.1.2.1.25.2.3.1.5.42': 262144,
  '1.3.6.1.2.1.25.2.3.1.6.1': 2000000,
  '1.3.6.1.2.1.25.2.3.1.6.31': 50000,
  '1.3.6.1.2.1.25.2.3.1.6.40': 100000,
  '1.3.6.1.2.1.25.2.3.1.6.41': 268435456,
  '1.3.6.1.2.1.25.2.3.1.6.42': 0,
  '1.3.6.1.2.1.25.3.3.1.2.196608': 10,
  '1.3.6.1.2.1.25.3.3.1.2.196609': 30,
  '1.3.6.1.4.1.2021.4.5.0': 4000000,
  '1.3.6.1.4.1.2021.4.6.0': 1000000,
  '1.3.6.1.4.1.2021.4.14.0': 200000,
  '1.3.6.1.4.1.2021.4.15.0': 800000,
  '1.3.6.1.4.1.2021.10.1.3.1': '0.42',
  '1.3.6.1.4.1.2021.11.11.0': 95,
  '1.3.6.1.4.1.2021.13.16.2.1.2.1': 'CPU Temp',
  '1.3.6.1.4.1.2021.13.16.2.1.2.2': 'System Temp',
  '1.3.6.1.4.1.2021.13.16.2.1.3.1': { type: GAUGE32, value: 45500 },
  '1.3.6.1.4.1.2021.13.16.2.1.3.2': { type: GAUGE32, value: 38000 },
  '1.3.6.1.4.1.2021.13.16.3.1.2.1': 'fan1',
  '1.3.6.1.4.1.2021.13.16.3.1.3.1': { type: GAUGE32, value: 1150 },
  // Past the walked tables, so a walk must stop at its own subtree.
  '1.3.6.1.4.1.2021.100.1.0': 1,
};
