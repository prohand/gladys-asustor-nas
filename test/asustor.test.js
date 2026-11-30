import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickMacAddress, readNas, slugify } from '../src/asustor.js';
import { createSnmpClient } from '../src/snmp.js';
import { AS5304T, createFakeAgent } from './helpers/fakeAgent.js';

const read = (table) =>
  readNas(createSnmpClient({ community: 'public', send: createFakeAgent(table).send }));

test('readNas reads the system, CPU, memory and uptime', async () => {
  const nas = await read(AS5304T);
  assert.equal(nas.name, 'nas-salon');
  assert.equal(nas.mac, '107b445a0c11', 'the eth0 card, not docker0');
  assert.equal(nas.cpu_usage, 20, 'average of the cores');
  // (4,000,000 - 1,000,000 free - 200,000 buffers - 800,000 cache) / 4,000,000
  assert.equal(nas.memory_usage, 50);
  assert.equal(nas.load_1, 0.42);
  assert.equal(nas.uptime_days, 3, 'host uptime, not the agent uptime');
  assert.equal(nas.uptime_seconds, 3 * 86400);
});

test('readNas reads the LM-SENSORS temperatures and fans', async () => {
  const nas = await read(AS5304T);
  assert.deepEqual(nas.temperatures, [
    { key: 'cpu_temp', label: 'CPU Temp', value: 45.5 },
    { key: 'system_temp', label: 'System Temp', value: 38 },
  ]);
  assert.deepEqual(nas.fans, [{ key: 'fan1', label: 'fan1', value: 1150 }]);
});

test('readNas keeps the data volumes only', async () => {
  const nas = await read(AS5304T);
  assert.deepEqual(nas.volumes, [
    { key: 'volume1', label: 'Volume 1', usage: 25, free_gb: 3072, total_gb: 4096 },
    { key: 'volume2', label: 'Volume 2', usage: 0, free_gb: 1, total_gb: 1 },
  ]);
});

test('readNas copes with an agent without UCD-SNMP nor sensors', async () => {
  const minimal = Object.fromEntries(
    Object.entries(AS5304T).filter(
      ([oid]) => !oid.startsWith('1.3.6.1.4.1.2021.') && !oid.startsWith('1.3.6.1.2.1.25.3.3.'),
    ),
  );
  const nas = await read(minimal);
  assert.equal(nas.cpu_usage, undefined);
  assert.equal(nas.memory_usage, undefined);
  assert.equal(nas.load_1, undefined);
  assert.deepEqual(nas.temperatures, []);
  assert.deepEqual(nas.fans, []);
  assert.equal(nas.volumes.length, 2);
});

test('readNas falls back on the UCD idle share for the CPU', async () => {
  const table = { ...AS5304T };
  delete table['1.3.6.1.2.1.25.3.3.1.2.196608'];
  delete table['1.3.6.1.2.1.25.3.3.1.2.196609'];
  assert.equal((await read(table)).cpu_usage, 5);
});

test('slugify builds stable feature keys', () => {
  assert.equal(slugify('CPU Temp'), 'cpu_temp');
  assert.equal(slugify('  Température-Système '), 'temperature_systeme');
  assert.equal(slugify('***'), 'sensor');
});

test('pickMacAddress ignores empty and missing addresses', () => {
  assert.equal(pickMacAddress({}, { 1: Buffer.alloc(6) }), undefined);
  assert.equal(
    pickMacAddress(
      { 2: 'eth1' },
      { 1: Buffer.from('aabbccddeeff', 'hex'), 2: Buffer.from('112233445566', 'hex') },
    ),
    '112233445566',
  );
});
