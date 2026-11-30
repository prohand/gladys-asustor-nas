// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { DEFAULT_CONFIG, normalizeConfig } from '../src/config.js';
import {
  SCENE_ACTIONS,
  SCENE_TRIGGERS,
  createMonitor,
  registerSceneActions,
} from '../src/scenes.js';
import { WIDGET_KEY, registerWidgets } from '../src/widgets.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

// Every list of form fields the manifest can declare (same field grammar).
const allFields = [
  ...(manifest.config_schema ?? []),
  ...(manifest.contact_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

// Actions index.js registers with gladys.onAction.
const REGISTERED_ACTIONS = ['test_connection'];

// Manifest fields older Gladys releases reject as unknown, with the first
// release accepting them. The store validator refuses a manifest whose
// `gladys_version` minimum is lower: these tests catch it before a release.
const CAPABILITY_FIELDS = ['scene_triggers', 'scene_actions', 'widgets'];
const CAPABILITY_MIN_GLADYS_VERSION = [5, 1, 0];
const CATEGORIES_MIN_GLADYS_VERSION = [4, 86, 0];

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

// Minimum version of the manifest `gladys_version` range, e.g. [5, 1, 0].
function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

function isAtLeast(version, required) {
  for (let i = 0; i < required.length; i += 1) {
    if (version[i] !== required[i]) {
      return version[i] > required[i];
    }
  }
  return true;
}

test('every manifest action has a registered handler, and vice versa', async () => {
  const source = await readFile(new URL('../index.js', import.meta.url), 'utf8');
  const registered = [...source.matchAll(/onAction\('([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(registered.sort(), [...REGISTERED_ACTIONS].sort());
  assert.deepEqual(keysOf(manifest.actions).sort(), [...REGISTERED_ACTIONS].sort());
});

test('declaring scene triggers, scene actions or widgets requires Gladys >= 5.1.0', () => {
  const declared = CAPABILITY_FIELDS.filter((field) => manifest[field] !== undefined);
  if (declared.length > 0) {
    assert.ok(
      isAtLeast(minGladysVersion(), CAPABILITY_MIN_GLADYS_VERSION),
      `${declared.join(', ')} requires gladys_version >= 5.1.0, got "${manifest.gladys_version}"`,
    );
  }
});

test('the integration reads the NAS locally only', () => {
  assert.deepEqual(manifest.transports, ['local']);
});

test('the integration works in every country', () => {
  // An Asustor NAS on the home network depends on no national service.
  assert.equal(manifest.countries, undefined);
});

test('the manifest scene triggers are the ones the code fires', () => {
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), Object.values(SCENE_TRIGGERS).sort());
  for (const trigger of manifest.scene_triggers) {
    assert.ok(trigger.fields?.length > 0, `trigger "${trigger.key}" has filter fields`);
    assert.ok(trigger.variables?.length > 0, `trigger "${trigger.key}" exposes variables`);
  }
});

test('every manifest scene action and widget has a registered handler', async () => {
  assert.deepEqual(keysOf(manifest.scene_actions).sort(), Object.values(SCENE_ACTIONS).sort());
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);

  const gladys = createFakeGladys();
  const context = {
    getConfig: () => normalizeConfig({ host: '192.0.2.1' }),
    monitor: createMonitor(gladys),
    send: () => Promise.reject(new Error('timeout')),
  };
  registerSceneActions(gladys, context);
  registerWidgets(gladys, context);
  for (const action of manifest.scene_actions) {
    const ack = await gladys.fake.sceneAction(action.key, { volume: 'volume1' });
    assert.equal(ack.success, true, `scene action "${action.key}"`);
    const declared = keysOf(action.outputs);
    for (const key of Object.keys(ack.data.outputs)) {
      assert.ok(declared.includes(key), `scene action "${action.key}": output "${key}" declared`);
    }
  }
  for (const widget of manifest.widgets) {
    const ack = await gladys.fake.widgetGet(widget.key, { settings: {}, language: 'en' });
    assert.equal(ack.success, true, `widget "${widget.key}"`);
  }
});

test('every manifest text exists in English, French, German and Spanish', () => {
  const missing = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${path}.${index}`));
    } else if (value && typeof value === 'object') {
      if (typeof value.en === 'string') {
        for (const language of ['en', 'fr', 'de', 'es']) {
          if (!value[language]) {
            missing.push(`${path}.${language}`);
          }
        }
      } else {
        for (const [key, item] of Object.entries(value)) {
          walk(item, `${path}.${key}`);
        }
      }
    }
  };
  walk(manifest, 'manifest');
  assert.deepEqual(missing, []);
});

test('declaring catalog categories requires Gladys >= 4.86.0', () => {
  // The store vocabulary itself is checked by the store validator (unknown
  // keys are dropped with a warning there) — what this test pins is the
  // coupling rule: older cores reject any unknown manifest field, so a
  // manifest declaring `categories` must not claim compatibility below the
  // first release that accepts it.
  assert.ok(manifest.categories.length >= 1 && manifest.categories.length <= 3);
  assert.ok(
    isAtLeast(minGladysVersion(), CATEGORIES_MIN_GLADYS_VERSION),
    `categories requires gladys_version >= 4.86.0, got "${manifest.gladys_version}"`,
  );
});

test('config_schema defaults stay consistent with DEFAULT_CONFIG', () => {
  for (const field of manifest.config_schema) {
    if (field.default !== undefined) {
      assert.equal(
        DEFAULT_CONFIG[field.key],
        field.default,
        `DEFAULT_CONFIG.${field.key} must match the manifest default`,
      );
    }
  }
});

test('section fields are purely presentational', () => {
  const sections = manifest.config_schema.filter((f) => f.type === 'section');
  assert.ok(sections.length > 0, 'the configuration opens with a section block');
  for (const section of sections) {
    // A section stores NO value: declaring `required`, `default` or
    // `placeholder` on it rejects the manifest, and its key must never leak
    // into the config the code manipulates.
    assert.equal(section.required, undefined, `section "${section.key}" must not be required`);
    assert.equal(section.default, undefined, `section "${section.key}" must not have a default`);
    assert.equal(
      section.placeholder,
      undefined,
      `section "${section.key}" must not have a placeholder`,
    );
    assert.ok(section.label?.en, `section "${section.key}" needs an English label`);
    assert.ok(
      !(section.key in DEFAULT_CONFIG),
      `section "${section.key}" stores no value and must not appear in DEFAULT_CONFIG`,
    );
    for (const link of section.links ?? []) {
      assert.match(link.url, /^https:\/\//, 'section links must be https');
    }
  }
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  // The Release workflow writes all three: a mismatch means one was edited by
  // hand, and Gladys would offer a version whose image is another one.
  assert.equal(manifest.version, pkg.version, 'manifest version must match package.json');
  assert.ok(
    manifest.docker_image.endsWith(`:${manifest.version}`),
    `docker_image must be tagged :${manifest.version}, got "${manifest.docker_image}"`,
  );
});

test('the catalog description holds 10 to 100 characters per language', () => {
  // A store rule (the catalog card is short): a longer text rejects the
  // manifest.
  assert.ok(manifest.description.en, 'the description needs an English text');
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(
      text.length >= 10 && text.length <= 100,
      `description.${lang} has ${text.length} characters (10 to 100 allowed)`,
    );
  }
});

test('field placeholders are multi-language objects', () => {
  // Like `label` and `description`: a plain string rejects the manifest.
  const withPlaceholder = allFields.filter((f) => f.placeholder !== undefined);
  assert.ok(withPlaceholder.length > 0, 'the address field shows an example');
  for (const field of withPlaceholder) {
    assert.equal(typeof field.placeholder, 'object', `field "${field.key}": placeholder`);
    assert.ok(field.placeholder.en, `field "${field.key}": placeholder needs an English text`);
  }
});
