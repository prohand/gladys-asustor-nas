import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createPoller, discover } from '../src/devices/index.js';
import {
  SCENE_ACTIONS,
  SCENE_TRIGGERS,
  createMonitor,
  registerSceneActions,
} from '../src/scenes.js';
import { normalizeConfig } from '../src/config.js';
import { AS5304T, createFakeAgent } from './helpers/fakeAgent.js';

const config = normalizeConfig({ host: '192.168.1.20' });
const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

// OIDs of the fake NAS the tests change between two polls.
const VOLUME1_USED = '1.3.6.1.2.1.25.2.3.1.6.41';
const VOLUME1_SIZE = 1073741824;
const CPU_TEMP = '1.3.6.1.4.1.2021.13.16.2.1.3.1';
const FAN1 = '1.3.6.1.4.1.2021.13.16.3.1.3.1';
const UPTIME = '1.3.6.1.2.1.25.1.1.0';
const GAUGE32 = 0x42;
const TIMETICKS = 0x43;

// A NAS whose answers the test edits, and a poller that always reads.
async function setup({ devices = true } = {}) {
  let now = 1_000_000;
  const table = { ...AS5304T };
  let reachable = true;
  const agent = createFakeAgent(table);
  const send = (datagram) =>
    reachable ? createFakeAgent(table).send(datagram) : Promise.reject(new Error('timeout'));
  const gladys = createFakeGladys();
  const { devices: discovered } = await discover(gladys, config, agent.send);
  const device = discovered[0];
  if (devices) {
    gladys.fake.devices = [device];
  }
  const monitor = createMonitor(gladys, { now: () => now });
  const poller = createPoller(send, monitor);
  const always = { ...config, poll_frequency: 60 };
  return {
    gladys,
    device,
    monitor,
    table,
    send,
    setReachable: (value) => {
      reachable = value;
    },
    advance: (minutes) => {
      now += minutes * 60000;
    },
    // A fresh poller state each time, so the refresh interval never skips.
    poll: () => createPoller(send, monitor)(gladys, device, always),
    poller,
  };
}

const events = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);

test('the first poll only sets the baseline', async () => {
  const ctx = await setup();
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.95);
  await ctx.poll();
  assert.deepEqual(ctx.gladys.fake.sceneEvents, []);
});

test('a NAS that stops answering fires nas_offline once, then nas_back_online', async () => {
  const ctx = await setup();
  await ctx.poll();
  ctx.setReachable(false);
  await assert.rejects(ctx.poll(), /timeout/);
  await assert.rejects(ctx.poll(), /timeout/);
  const offline = events(ctx.gladys, SCENE_TRIGGERS.OFFLINE);
  assert.equal(offline.length, 1, 'one event per transition');
  assert.equal(offline[0].data.nas, ctx.device.external_id);
  assert.equal(offline[0].data.name, 'nas-salon');
  assert.match(offline[0].data.error, /timeout/);

  ctx.advance(12);
  ctx.setReachable(true);
  await ctx.poll();
  const back = events(ctx.gladys, SCENE_TRIGGERS.BACK_ONLINE);
  assert.equal(back.length, 1);
  assert.equal(back[0].data.offline_minutes, 12);
  assert.equal(back[0].data.nas, ctx.device.external_id);
});

test('a volume crossing the threshold fires volume_usage_high once, re-armed below it', async () => {
  const ctx = await setup();
  await ctx.poll();
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.92);
  await ctx.poll();
  await ctx.poll();
  let fired = events(ctx.gladys, SCENE_TRIGGERS.VOLUME_USAGE_HIGH);
  assert.equal(fired.length, 1);
  assert.deepEqual(
    { ...fired[0].data, free_gb: undefined },
    {
      nas: ctx.device.external_id,
      name: 'nas-salon',
      volume: 'volume1',
      volume_name: 'Volume 1',
      usage: 92,
      free_gb: undefined,
      threshold: 90,
    },
  );
  // 89 %: within the hysteresis, still active.
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.89);
  await ctx.poll();
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.91);
  await ctx.poll();
  fired = events(ctx.gladys, SCENE_TRIGGERS.VOLUME_USAGE_HIGH);
  assert.equal(fired.length, 1, 'no new event within the hysteresis');
  // 80 %: re-armed, the next crossing fires again.
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.8);
  await ctx.poll();
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.93);
  await ctx.poll();
  assert.equal(events(ctx.gladys, SCENE_TRIGGERS.VOLUME_USAGE_HIGH).length, 2);
});

test('the volume threshold comes from the configuration', async () => {
  const ctx = await setup();
  const strict = { ...config, volume_alert_threshold: 60 };
  const pollWith = (cfg) => createPoller(ctx.send, ctx.monitor)(ctx.gladys, ctx.device, cfg);
  await pollWith(strict);
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.65);
  await pollWith(strict);
  const [event] = events(ctx.gladys, SCENE_TRIGGERS.VOLUME_USAGE_HIGH);
  assert.equal(event.data.threshold, 60);
  assert.equal(event.data.usage, 65);
});

test('a hot sensor fires temperature_high', async () => {
  const ctx = await setup();
  await ctx.poll();
  ctx.table[CPU_TEMP] = { type: GAUGE32, value: 72000 };
  await ctx.poll();
  const [event] = events(ctx.gladys, SCENE_TRIGGERS.TEMPERATURE_HIGH);
  assert.equal(event.data.sensor, 'CPU Temp');
  assert.equal(event.data.temperature, 72);
  assert.equal(event.data.threshold, 70);
});

test('a fan dropping to 0 RPM fires fan_stopped', async () => {
  const ctx = await setup();
  await ctx.poll();
  ctx.table[FAN1] = { type: GAUGE32, value: 0 };
  await ctx.poll();
  await ctx.poll();
  const fired = events(ctx.gladys, SCENE_TRIGGERS.FAN_STOPPED);
  assert.equal(fired.length, 1);
  assert.equal(fired[0].data.fan, 'fan1');
});

test('an uptime going back fires nas_rebooted', async () => {
  const ctx = await setup();
  await ctx.poll();
  ctx.table[UPTIME] = { type: TIMETICKS, value: 5 * 60 * 100 };
  await ctx.poll();
  const [event] = events(ctx.gladys, SCENE_TRIGGERS.REBOOTED);
  assert.equal(event.data.uptime_minutes, 5);
});

test('a refused scene event never breaks the polling', async (t) => {
  const ctx = await setup();
  await ctx.poll();
  t.mock.method(ctx.gladys, 'publishSceneEvent', async () => {
    throw new Error('429');
  });
  ctx.table[CPU_TEMP] = { type: GAUGE32, value: 90000 };
  assert.equal(await ctx.poll(), true);
});

test('refresh_nas reads the NAS, publishes its values and returns its figures', async () => {
  const ctx = await setup();
  registerSceneActions(ctx.gladys, {
    getConfig: () => config,
    monitor: ctx.monitor,
    send: ctx.send,
  });
  const ack = await ctx.gladys.fake.sceneAction(SCENE_ACTIONS.REFRESH, {});
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    online: true,
    name: 'nas-salon',
    cpu_usage: 20,
    memory_usage: 50,
    uptime_days: 3,
    temperature_max: 45.5,
    volume_usage_max: 25,
  });
  assert.equal(ctx.gladys.fake.lastState(`${ctx.device.external_id}:cpu_usage`), 20);
  assert.deepEqual(ctx.gladys.fake.sceneEvents, [], 'an action never fires a trigger');
});

test('refresh_nas reports an unreachable NAS as an output', async () => {
  const ctx = await setup();
  registerSceneActions(ctx.gladys, {
    getConfig: () => config,
    monitor: ctx.monitor,
    send: ctx.send,
  });
  ctx.setReachable(false);
  const ack = await ctx.gladys.fake.sceneAction(SCENE_ACTIONS.REFRESH, {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.online, false);
  assert.equal(ctx.monitor.latest.online, false);
});

test('refresh_nas publishes nothing for a NAS not created in Gladys', async () => {
  const ctx = await setup({ devices: false });
  registerSceneActions(ctx.gladys, {
    getConfig: () => config,
    monitor: ctx.monitor,
    send: ctx.send,
  });
  await ctx.gladys.fake.sceneAction(SCENE_ACTIONS.REFRESH, {});
  assert.equal(ctx.gladys.fake.states.length, 0);
  assert.equal(ctx.monitor.latest.snapshot.name, 'nas-salon');
});

test('get_volume returns the figures of the chosen volume', async () => {
  const ctx = await setup();
  registerSceneActions(ctx.gladys, {
    getConfig: () => config,
    monitor: ctx.monitor,
    send: ctx.send,
  });
  const ack = await ctx.gladys.fake.sceneAction(SCENE_ACTIONS.GET_VOLUME, { volume: 'volume1' });
  assert.deepEqual(ack.data.outputs, {
    online: true,
    found: true,
    usage: 25,
    free_gb: 3072,
    total_gb: 4096,
  });
  const missing = await ctx.gladys.fake.sceneAction(SCENE_ACTIONS.GET_VOLUME, {
    volume: 'volume7',
  });
  assert.deepEqual(missing.data.outputs, { online: true, found: false });
});

test('every event carries the fields and variables its manifest trigger declares', async () => {
  // The core drops every undeclared key, and a declared key absent from the
  // event is null in the scene: both sides must agree.
  const ctx = await setup();
  await ctx.poll();
  ctx.table[VOLUME1_USED] = Math.round(VOLUME1_SIZE * 0.95);
  ctx.table[CPU_TEMP] = { type: GAUGE32, value: 80000 };
  ctx.table[FAN1] = { type: GAUGE32, value: 0 };
  ctx.table[UPTIME] = { type: TIMETICKS, value: 6000 };
  await ctx.poll();
  ctx.setReachable(false);
  await assert.rejects(ctx.poll());
  ctx.setReachable(true);
  await ctx.poll();
  const fired = new Set(ctx.gladys.fake.sceneEvents.map((event) => event.key));
  assert.deepEqual([...fired].sort(), Object.values(SCENE_TRIGGERS).sort());
  for (const event of ctx.gladys.fake.sceneEvents) {
    const trigger = manifest.scene_triggers.find((candidate) => candidate.key === event.key);
    const declared = [...trigger.fields, ...trigger.variables].map((entry) => entry.key).sort();
    assert.deepEqual(Object.keys(event.data).sort(), declared, `event "${event.key}"`);
  }
});
