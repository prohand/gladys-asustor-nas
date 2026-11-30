// -----------------------------------------------------------------------------
// Scenes: the triggers the NAS fires and the actions scenes can run
// (manifest `scene_triggers` and `scene_actions`).
//
// The triggers are TRANSITIONS seen by the polling (online -> offline, a volume
// crossing the alert threshold...), never a value: values are the device
// features. Only the polling evaluates them: a read asked by a scene action or
// by the widget updates what the widget shows but fires nothing, so a scene
// bound to a trigger can never loop through one of our actions.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { refreshNas } from './devices/index.js';

const logger = createLogger({ name: 'asustor-nas' });

// Keys of the manifest `scene_triggers`: forever, scenes are keyed on them.
export const SCENE_TRIGGERS = {
  OFFLINE: 'nas_offline',
  BACK_ONLINE: 'nas_back_online',
  REBOOTED: 'nas_rebooted',
  VOLUME_USAGE_HIGH: 'volume_usage_high',
  TEMPERATURE_HIGH: 'temperature_high',
  FAN_STOPPED: 'fan_stopped',
};

// Keys of the manifest `scene_actions`.
export const SCENE_ACTIONS = {
  REFRESH: 'refresh_nas',
  GET_VOLUME: 'get_volume',
};

// An alert re-arms once the value went back this far below its threshold, so
// a volume hovering around 90 % does not fire on every read.
const VOLUME_HYSTERESIS = 2;
const TEMPERATURE_HYSTERESIS = 3;

const round = (value, digits = 0) =>
  Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null;

const highest = (values) => {
  const finite = values.filter(Number.isFinite);
  return finite.length ? Math.max(...finite) : null;
};

/**
 * The state of the NAS as the integration last saw it, and the scene triggers
 * its transitions fire.
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 */
export function createMonitor(gladys, { now = () => Date.now() } = {}) {
  // What the widget shows: the last read, whoever asked for it.
  let latest = { online: undefined, snapshot: undefined, externalId: undefined, readAt: undefined };
  // What the transitions compare against: the last POLLED read.
  let polled = { online: undefined, snapshot: undefined, offlineSince: undefined };
  // Active alerts ("volume:volume1", "temperature:cpu_temp"), re-armed by the
  // hysteresis above.
  const alerts = new Set();

  async function fire(fired, key, data) {
    fired.push(key);
    try {
      await gladys.publishSceneEvent(key, data);
    } catch (err) {
      // A refused event (older core, rate limit) never breaks the polling.
      logger.warn(`Scene event ${key} not published: ${err.message}`);
    }
  }

  // Update an alert; resolves true when it just went on.
  function alert(key, on, off) {
    if (on && !alerts.has(key)) {
      alerts.add(key);
      return true;
    }
    if (off) {
      alerts.delete(key);
    }
    return false;
  }

  return {
    get latest() {
      return latest;
    },

    /** A successful read outside the polling: shown, never evaluated. */
    remember(externalId, snapshot) {
      latest = { online: true, snapshot, externalId, readAt: now(), error: undefined };
    },

    /** A failed read outside the polling. */
    rememberFailure(err) {
      latest = { ...latest, online: false, readAt: now(), error: err.message };
    },

    /**
     * A successful POLL: fire the triggers of what changed since the previous
     * one. The first read only sets the baseline (a volume already full at
     * startup does not fire on every restart of the integration).
     * @returns {Promise<string[]>} keys of the fired triggers
     */
    async observe(externalId, snapshot, config) {
      this.remember(externalId, snapshot);
      const previous = polled;
      const baseline = previous.snapshot === undefined;
      polled = { online: true, snapshot, offlineSince: undefined };
      const base = { nas: externalId, name: snapshot.name };
      const fired = [];

      if (previous.online === false) {
        await fire(fired, SCENE_TRIGGERS.BACK_ONLINE, {
          ...base,
          offline_minutes: round((now() - previous.offlineSince) / 60000),
        });
      }

      const uptime = snapshot.uptime_seconds;
      const previousUptime = previous.snapshot?.uptime_seconds;
      if (Number.isFinite(uptime) && Number.isFinite(previousUptime) && uptime < previousUptime) {
        await fire(fired, SCENE_TRIGGERS.REBOOTED, {
          ...base,
          uptime_minutes: round(uptime / 60),
        });
      }

      const volumeThreshold = config.volume_alert_threshold;
      for (const volume of snapshot.volumes ?? []) {
        const on = volume.usage >= volumeThreshold;
        const off = volume.usage < volumeThreshold - VOLUME_HYSTERESIS;
        if (alert(`volume:${volume.key}`, on, off) && !baseline) {
          await fire(fired, SCENE_TRIGGERS.VOLUME_USAGE_HIGH, {
            ...base,
            volume: volume.key,
            volume_name: volume.label,
            usage: volume.usage,
            free_gb: volume.free_gb,
            threshold: volumeThreshold,
          });
        }
      }

      const temperatureThreshold = config.temperature_alert_threshold;
      for (const sensor of snapshot.temperatures ?? []) {
        const on = sensor.value >= temperatureThreshold;
        const off = sensor.value < temperatureThreshold - TEMPERATURE_HYSTERESIS;
        if (alert(`temperature:${sensor.key}`, on, off) && !baseline) {
          await fire(fired, SCENE_TRIGGERS.TEMPERATURE_HIGH, {
            ...base,
            sensor: sensor.label,
            temperature: sensor.value,
            threshold: temperatureThreshold,
          });
        }
      }

      for (const fan of snapshot.fans ?? []) {
        const before = previous.snapshot?.fans?.find((candidate) => candidate.key === fan.key);
        if (fan.value === 0 && before?.value > 0) {
          await fire(fired, SCENE_TRIGGERS.FAN_STOPPED, { ...base, fan: fan.label });
        }
      }

      return fired;
    },

    /**
     * A failed POLL: fire `nas_offline` once, until a poll succeeds again.
     * @returns {Promise<string[]>} keys of the fired triggers
     */
    async observeFailure(externalId, err) {
      this.rememberFailure(err);
      if (polled.online === false) {
        return [];
      }
      polled = { ...polled, online: false, offlineSince: now() };
      const fired = [];
      await fire(fired, SCENE_TRIGGERS.OFFLINE, {
        nas: externalId,
        name: polled.snapshot?.name ?? latest.snapshot?.name ?? null,
        error: String(err.message).slice(0, 500),
      });
      return fired;
    },
  };
}

/**
 * Outputs of `refresh_nas`: the figures a scene usually gates on. An
 * unreachable NAS is an output (`online: false`), not a failed action: a
 * scene action is never a condition.
 */
export function refreshOutputs(snapshot) {
  if (!snapshot) {
    return { online: false };
  }
  return {
    online: true,
    name: snapshot.name,
    cpu_usage: snapshot.cpu_usage ?? null,
    memory_usage: snapshot.memory_usage ?? null,
    uptime_days: snapshot.uptime_days ?? null,
    temperature_max: highest((snapshot.temperatures ?? []).map((sensor) => sensor.value)),
    volume_usage_max: highest((snapshot.volumes ?? []).map((volume) => volume.usage)),
  };
}

/** Outputs of `get_volume` for the volume key `volumeKey` ("volume1"). */
export function volumeOutputs(snapshot, volumeKey) {
  if (!snapshot) {
    return { online: false, found: false };
  }
  const volume = (snapshot.volumes ?? []).find((candidate) => candidate.key === volumeKey);
  if (!volume) {
    return { online: true, found: false };
  }
  return {
    online: true,
    found: true,
    usage: volume.usage ?? null,
    free_gb: volume.free_gb ?? null,
    total_gb: volume.total_gb ?? null,
  };
}

/**
 * Register the scene action handlers.
 * @param {{ getConfig: () => object, monitor: ReturnType<typeof createMonitor>, send?: Function }} context
 */
export function registerSceneActions(gladys, { getConfig, monitor, send }) {
  // Read the NAS now; resolves undefined when it does not answer.
  const read = async () => {
    try {
      return await refreshNas(gladys, getConfig(), monitor, send);
    } catch (err) {
      logger.warn(`Scene action: cannot read the NAS (${err.message})`);
      return undefined;
    }
  };

  gladys.onSceneAction(SCENE_ACTIONS.REFRESH, async () => refreshOutputs(await read()));

  gladys.onSceneAction(SCENE_ACTIONS.GET_VOLUME, async (fields) =>
    volumeOutputs(await read(), String(fields.volume ?? 'volume1')),
  );
}
