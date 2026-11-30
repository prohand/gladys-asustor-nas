// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys, from the `config_schema` of
// `gladys-assistant-integration.json`. This module provides the defaults and
// normalizes the received object, so the rest of the code never has to deal
// with `undefined` or with numbers typed as strings.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  host: '',
  port: 161,
  community: 'public',
  // Seconds between two reads of the NAS. Gladys polls at most once a minute:
  // slower intervals are applied by skipping polls (createPoller in
  // src/devices/index.js).
  poll_frequency: 60,
  // Alert thresholds of the `volume_usage_high` and `temperature_high` scene
  // triggers (src/scenes.js).
  volume_alert_threshold: 90,
  temperature_alert_threshold: 70,
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const number = (value, fallback) => {
    const parsed = Number(value);
    return value === '' || value === null || !Number.isFinite(parsed) ? fallback : parsed;
  };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    host: String(raw.host ?? DEFAULT_CONFIG.host).trim(),
    port: number(raw.port, DEFAULT_CONFIG.port),
    community: String(raw.community || DEFAULT_CONFIG.community),
    poll_frequency: Math.max(60, number(raw.poll_frequency, DEFAULT_CONFIG.poll_frequency)),
    volume_alert_threshold: clamp(
      number(raw.volume_alert_threshold, DEFAULT_CONFIG.volume_alert_threshold),
      50,
      99,
    ),
    temperature_alert_threshold: clamp(
      number(raw.temperature_alert_threshold, DEFAULT_CONFIG.temperature_alert_threshold),
      40,
      100,
    ),
  };
}
