import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { readNas } from '../src/asustor.js';
import { createClient } from '../src/devices/index.js';
import { createMonitor } from '../src/scenes.js';
import { WIDGET_ACTIONS, WIDGET_KEY, buildNasWidget, registerWidgets } from '../src/widgets.js';
import { normalizeConfig } from '../src/config.js';
import { AS5304T, createFakeAgent } from './helpers/fakeAgent.js';

const config = normalizeConfig({ host: '192.168.1.20' });
const LANGUAGES = ['en', 'fr', 'de', 'es'];

const snapshotOf = async (table = AS5304T) =>
  readNas(createClient(config, createFakeAgent(table).send));

// Every multi-language text of a content, wherever it sits.
function multiLanguageTexts(value, found = []) {
  if (Array.isArray(value)) {
    value.forEach((item) => multiLanguageTexts(item, found));
  } else if (value && typeof value === 'object') {
    if (typeof value.en === 'string') {
      found.push(value);
    } else {
      Object.values(value).forEach((item) => multiLanguageTexts(item, found));
    }
  }
  return found;
}

test('the widget shows the NAS within the content budget', async () => {
  const snapshot = await snapshotOf();
  const content = buildNasWidget({ online: true, snapshot }, config);
  assert.deepEqual(validateWidgetContent(content), [], 'rendered exactly as sent');
  const types = content.components.map((component) => component.type);
  assert.deepEqual(types, [
    'text',
    'gauge',
    'gauge',
    'value',
    'value',
    'value',
    'status',
    'button',
  ]);
  assert.equal(content.components[0].text, 'nas-salon');
  const [cpu, memory, temperature] = content.components.slice(1, 4);
  assert.equal(cpu.value, 20);
  assert.equal(memory.value, 50);
  assert.equal(temperature.value, 45.5);
  const status = content.components.find((component) => component.type === 'status');
  assert.equal(status.items[0].value.fr, 'En ligne');
  assert.equal(status.items.at(-1).value.fr, '0 % · 1 Go libres');
  const button = content.components.at(-1);
  assert.equal(button.action.key, WIDGET_ACTIONS.REFRESH);
});

test('every widget text exists in English, French, German and Spanish', async () => {
  const snapshot = await snapshotOf();
  const contents = [
    buildNasWidget({ online: true, snapshot }, config),
    buildNasWidget({ online: false, snapshot, error: 'timeout' }, config),
    buildNasWidget({ online: false, error: 'timeout' }, config),
    buildNasWidget({}, normalizeConfig()),
  ];
  for (const text of multiLanguageTexts(contents)) {
    for (const language of LANGUAGES) {
      assert.ok(text[language], `${JSON.stringify(text)} needs a "${language}" text`);
    }
  }
});

test('an unreachable NAS shows offline with the error', async () => {
  const snapshot = await snapshotOf();
  const content = buildNasWidget({ online: false, snapshot, error: 'timeout' }, config);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.ok(content.components.length <= 8);
  assert.ok(content.components.some((c) => c.variant === 'caption' && c.text === 'timeout'));
  const status = content.components.find((component) => component.type === 'status');
  assert.equal(status.items[0].value.en, 'Offline');

  const never = buildNasWidget({ online: false, error: 'timeout' }, config);
  assert.deepEqual(validateWidgetContent(never), []);
});

test('without an address, the widget asks for the configuration', () => {
  const content = buildNasWidget({}, normalizeConfig());
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(content.components[0].text.en, /address of the NAS/);
});

test('a NAS with many volumes keeps the widget within the budget', async () => {
  const table = { ...AS5304T };
  for (let index = 43; index < 49; index += 1) {
    table[`1.3.6.1.2.1.25.2.3.1.3.${index}`] = `/volume${index - 40}`;
    table[`1.3.6.1.2.1.25.2.3.1.4.${index}`] = 4096;
    table[`1.3.6.1.2.1.25.2.3.1.5.${index}`] = 1000;
    table[`1.3.6.1.2.1.25.2.3.1.6.${index}`] = 10 * index;
  }
  const snapshot = await snapshotOf(table);
  assert.equal(snapshot.volumes.length, 8);
  const content = buildNasWidget({ online: true, snapshot }, config);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('the widget reads the NAS on first display, and the refresh button reads it again', async () => {
  const gladys = createFakeGladys();
  const agent = createFakeAgent(AS5304T);
  const monitor = createMonitor(gladys);
  registerWidgets(gladys, { getConfig: () => config, monitor, send: agent.send });

  const ack = await gladys.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  assert.equal(ack.data.content.components[0].text, 'nas-salon');
  const reads = agent.requests;
  assert.ok(reads > 0);

  // A recent read is reused.
  await gladys.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'fr' });
  assert.equal(agent.requests, reads);

  const action = await gladys.fake.widgetAction(
    WIDGET_KEY,
    WIDGET_ACTIONS.REFRESH,
    {},
    {
      settings: {},
    },
  );
  assert.equal(action.success, true);
  assert.equal(action.data.message.fr, 'nas-salon rafraîchi');
  assert.ok(agent.requests > reads);
  assert.deepEqual(gladys.fake.sceneEvents, [], 'the widget never fires a trigger');
});

test('the widget shows an unreachable NAS instead of failing', async () => {
  const gladys = createFakeGladys();
  const monitor = createMonitor(gladys);
  const send = () => Promise.reject(new Error('timeout'));
  registerWidgets(gladys, { getConfig: () => config, monitor, send });
  const ack = await gladys.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'en' });
  assert.equal(ack.success, true);
  const status = ack.data.content.components.find((component) => component.type === 'status');
  assert.equal(status.items[0].value.en, 'Offline');
  const action = await gladys.fake.widgetAction(
    WIDGET_KEY,
    WIDGET_ACTIONS.REFRESH,
    {},
    {
      settings: {},
    },
  );
  // A toast instead of a failed action: the core refetches the content after
  // a successful action only.
  assert.equal(action.success, true);
  assert.equal(action.data.message.en, 'The NAS does not answer.');
  assert.deepEqual(Object.keys(action.data.message).sort(), ['de', 'en', 'es', 'fr']);
  assert.equal(monitor.latest.online, false);
});
