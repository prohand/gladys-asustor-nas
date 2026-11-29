// -----------------------------------------------------------------------------
// Device type: ASUSTOR NAS
// One Gladys device per NAS, with read-only sensors refreshed by polling:
// CPU, memory, load, uptime, temperatures, fans and data volumes. The
// temperature, fan and volume features follow what the NAS reports (read at
// discovery): a model without fan sensor shows no fan feature.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'nas';

/**
 * The platform id of the NAS: its MAC address, stable across renames and IP
 * changes. Only a NAS whose agent hides the interfaces falls back to its
 * address, normalized so that the same host gives the same id.
 */
export function platformId(snapshot, config) {
  return snapshot.mac ?? `host-${String(config.host).trim().toLowerCase()}`;
}

const sensor = (fields) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...fields,
});

const percent = (name, externalId) =>
  sensor({
    name,
    external_id: externalId,
    category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
    type: DEVICE_FEATURE_TYPES.UNKNOWN.UNKNOWN,
    unit: DEVICE_FEATURE_UNITS.PERCENT,
    min: 0,
    max: 100,
  });

/**
 * Every feature of the NAS, with the snapshot value it publishes.
 * @returns {Array<{ feature: object, value: number | undefined }>}
 */
function describe(gladys, snapshot, config) {
  const ids = gladys.externalIds(DEVICE_TYPE, platformId(snapshot, config));
  const entries = [
    { feature: percent('CPU usage', ids.feature('cpu_usage')), value: snapshot.cpu_usage },
    {
      feature: percent('Memory usage', ids.feature('memory_usage')),
      value: snapshot.memory_usage,
    },
    {
      feature: sensor({
        name: 'Load average (1 min)',
        external_id: ids.feature('load_1'),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.UNKNOWN.UNKNOWN,
        min: 0,
        max: 100,
      }),
      value: snapshot.load_1,
    },
    {
      feature: sensor({
        name: 'Uptime',
        external_id: ids.feature('uptime'),
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.DAYS,
        min: 0,
        max: 100000,
        keep_history: false,
      }),
      value: snapshot.uptime_days,
    },
  ];
  for (const temperature of snapshot.temperatures ?? []) {
    entries.push({
      feature: sensor({
        name: `Temperature ${temperature.label}`,
        external_id: ids.feature(`temperature_${temperature.key}`),
        category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.CELSIUS,
        min: 0,
        max: 120,
      }),
      value: temperature.value,
    });
  }
  for (const fan of snapshot.fans ?? []) {
    entries.push({
      feature: sensor({
        name: `Fan ${fan.label} (RPM)`,
        external_id: ids.feature(`fan_${fan.key}`),
        category: DEVICE_FEATURE_CATEGORIES.FAN,
        type: DEVICE_FEATURE_TYPES.FAN.SPEED,
        min: 0,
        max: 10000,
      }),
      value: fan.value,
    });
  }
  for (const volume of snapshot.volumes ?? []) {
    entries.push(
      {
        feature: percent(`${volume.label} usage`, ids.feature(`${volume.key}_usage`)),
        value: volume.usage,
      },
      {
        feature: sensor({
          name: `${volume.label} free space`,
          external_id: ids.feature(`${volume.key}_free`),
          category: DEVICE_FEATURE_CATEGORIES.DATA,
          type: DEVICE_FEATURE_TYPES.DATA.SIZE,
          unit: DEVICE_FEATURE_UNITS.GIGABYTE,
          min: 0,
          max: Math.max(1, Math.ceil(volume.total_gb ?? 0)),
        }),
        value: volume.free_gb,
      },
    );
  }
  return entries;
}

export const nas = {
  key: DEVICE_TYPE,

  deviceExternalId(gladys, snapshot, config) {
    return gladys.externalIds(DEVICE_TYPE, platformId(snapshot, config)).device;
  },

  /** Discovery payload of the NAS described by `snapshot` (src/asustor.js). */
  buildDevice(gladys, snapshot, config) {
    return {
      name: snapshot.name,
      external_id: this.deviceExternalId(gladys, snapshot, config),
      // Gladys polls at most once a minute; the user's slower interval is
      // applied by skipping polls (createPoller in ./index.js).
      should_poll: true,
      poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
      features: describe(gladys, snapshot, config).map(({ feature }) => feature),
    };
  },

  /** States to publish for `snapshot`: the values the NAS did report. */
  buildStates(gladys, snapshot, config) {
    return describe(gladys, snapshot, config)
      .filter(({ value }) => Number.isFinite(value))
      .map(({ feature, value }) => ({
        device_feature_external_id: feature.external_id,
        state: value,
      }));
  },
};
