import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createPoller, discover, testConnection } from '../src/devices/index.js';
import { nas } from '../src/devices/nas.js';
import { normalizeConfig } from '../src/config.js';
import { AS5304T, createFakeAgent } from './helpers/fakeAgent.js';

const config = normalizeConfig({ host: '192.168.1.20' });
const agent = () => createFakeAgent(AS5304T);

test('discovery publishes one NAS keyed on its MAC address', async () => {
  const gladys = createFakeGladys();
  const { devices } = await discover(gladys, config, agent().send);
  assert.equal(devices.length, 1);
  const [device] = devices;
  assert.equal(device.name, 'nas-salon');
  assert.equal(device.external_id, gladys.externalIds('nas', '107b445a0c11').device);
  assert.deepEqual(
    device.features.map((f) => f.external_id.split(':').pop()),
    [
      'cpu_usage',
      'memory_usage',
      'load_1',
      'uptime',
      'temperature_cpu_temp',
      'temperature_system_temp',
      'fan_fan1',
      'volume1_usage',
      'volume1_free',
      'volume2_usage',
      'volume2_free',
    ],
  );
  const temperature = device.features.find((f) => f.external_id.endsWith(':temperature_cpu_temp'));
  assert.equal(temperature.category, DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR);
  assert.equal(temperature.unit, DEVICE_FEATURE_UNITS.CELSIUS);
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does (external_id
  // prefix, known category/type/unit, poll_frequency, NOT NULL columns).
  const gladys = createFakeGladys();
  const { devices } = await discover(gladys, config, agent().send);
  await gladys.publishDiscoveredDevices(devices);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const gladys = createFakeGladys();
  const { devices } = await discover(gladys, config, agent().send);
  for (const feature of devices[0].features) {
    const where = feature.name ?? feature.external_id;
    assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
    assert.ok(Number.isFinite(feature.min), `${where}: min`);
    assert.ok(Number.isFinite(feature.max), `${where}: max`);
    assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
    assert.equal(feature.read_only, true, `${where}: read_only`);
    assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
  }
  assert.equal(devices[0].should_poll, true);
  assert.equal(devices[0].poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
});

test('a NAS hiding its interfaces falls back on its address', () => {
  const gladys = createFakeGladys();
  const snapshot = { name: 'nas', temperatures: [], fans: [], volumes: [] };
  assert.equal(
    nas.deviceExternalId(gladys, snapshot, normalizeConfig({ host: ' NAS.local ' })),
    gladys.externalIds('nas', 'host-nas.local').device,
  );
});

test('the poller publishes the NAS values at the refresh interval', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const gladys = createFakeGladys();
  const fake = agent();
  const { devices } = await discover(gladys, config, fake.send);
  const device = devices[0];
  const pollDevice = createPoller(fake.send);
  const everyFiveMinutes = { ...config, poll_frequency: 300 };

  assert.equal(await pollDevice(gladys, device, everyFiveMinutes), true);
  const id = device.external_id;
  assert.equal(gladys.fake.lastState(`${id}:cpu_usage`), 20);
  assert.equal(gladys.fake.lastState(`${id}:memory_usage`), 50);
  assert.equal(gladys.fake.lastState(`${id}:temperature_cpu_temp`), 45.5);
  assert.equal(gladys.fake.lastState(`${id}:fan_fan1`), 1150);
  assert.equal(gladys.fake.lastState(`${id}:volume1_usage`), 25);
  assert.equal(gladys.fake.lastState(`${id}:volume1_free`), 3072);
  assert.equal(gladys.fake.lastState(`${id}:uptime`), 3);

  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
  assert.equal(await pollDevice(gladys, device, everyFiveMinutes), false, 'not due yet');
  t.mock.timers.tick(4 * DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50);
  assert.equal(await pollDevice(gladys, device, everyFiveMinutes), true, 'read again at 5 min');
});

test('the poller retries a failed read at the next poll', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const gladys = createFakeGladys();
  const { devices } = await discover(gladys, config, agent().send);
  let reachable = false;
  const fake = agent();
  const send = (datagram) =>
    reachable ? fake.send(datagram) : Promise.reject(new Error('timeout'));
  const pollDevice = createPoller(send);
  await assert.rejects(pollDevice(gladys, devices[0], config), /timeout/);
  reachable = true;
  assert.equal(await pollDevice(gladys, devices[0], config), true, 'not delayed by the failure');
});

test('the poller refuses another NAS answering at the same address', async () => {
  const gladys = createFakeGladys();
  const { devices } = await discover(gladys, config, agent().send);
  const other = createFakeAgent({
    ...AS5304T,
    '1.3.6.1.2.1.2.2.1.6.3': Buffer.from('aaaaaaaaaaaa', 'hex'),
  });
  await assert.rejects(createPoller(other.send)(gladys, devices[0], config), /not .* anymore/);
  assert.equal(gladys.fake.lastState(`${devices[0].external_id}:cpu_usage`), undefined);
});

test('test_connection describes the NAS in English and French', async () => {
  const message = await testConnection(config, agent().send);
  assert.match(message.en, /nas-salon: CPU 20 %, memory 50 %, 2 volume/);
  assert.match(message.fr, /nas-salon : CPU 20 %, mémoire 50 %/);
});

test('without an address, nothing is read', async () => {
  const fake = agent();
  await assert.rejects(testConnection(normalizeConfig(), fake.send), /No NAS address/);
  assert.equal(fake.requests, 0);
});
