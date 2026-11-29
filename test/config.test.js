import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults for an empty config', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG);
});

test('normalizeConfig converts the form strings', () => {
  const config = normalizeConfig({ host: ' 192.168.1.20 ', port: '1161', poll_frequency: '120' });
  assert.equal(config.host, '192.168.1.20');
  assert.equal(config.port, 1161);
  assert.equal(config.poll_frequency, 120);
});

test('normalizeConfig falls back on the defaults for empty or invalid values', () => {
  const config = normalizeConfig({ port: '', community: '', poll_frequency: 'abc' });
  assert.equal(config.port, 161);
  assert.equal(config.community, 'public');
  assert.equal(config.poll_frequency, 60);
});

test('the refresh interval never goes below one minute', () => {
  assert.equal(normalizeConfig({ poll_frequency: 10 }).poll_frequency, 60);
});
