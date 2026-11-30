// -----------------------------------------------------------------------------
// Dashboard widget "NAS status" (manifest `widgets`): the state of the NAS,
// its CPU, memory, hottest sensor and fullest volumes, and a refresh button.
//
// The content is built from the last read of the NAS (src/scenes.js monitor),
// so it shows the NAS even before the user adds it as a device. Every text is
// a { en, fr, de, es } object: the core picks the user's language.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, createLogger } from '@gladysassistant/integration-sdk';
import { refreshNas } from './devices/index.js';

const logger = createLogger({ name: 'asustor-nas' });

export const WIDGET_KEY = 'nas_status';
export const WIDGET_ACTIONS = { REFRESH: 'refresh' };

// The content budget of a widget is 8 components and 6 tiles.
const MAX_COMPONENTS = 8;
const MAX_TILES = 6;

const T = {
  cpu: { en: 'CPU', fr: 'CPU', de: 'CPU', es: 'CPU' },
  memory: { en: 'Memory', fr: 'Mémoire', de: 'Speicher', es: 'Memoria' },
  temperature: { en: 'Temperature', fr: 'Température', de: 'Temperatur', es: 'Temperatura' },
  state: { en: 'State', fr: 'État', de: 'Status', es: 'Estado' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  uptime: { en: 'Uptime', fr: 'En service depuis', de: 'Laufzeit', es: 'Tiempo activo' },
  load: { en: 'Load (1 min)', fr: 'Charge (1 min)', de: 'Last (1 Min.)', es: 'Carga (1 min)' },
  refresh: { en: 'Refresh', fr: 'Rafraîchir', de: 'Aktualisieren', es: 'Actualizar' },
  noHost: {
    en: 'Enter the address of the NAS in the configuration of the integration.',
    fr: "Saisissez l'adresse du NAS dans la configuration de l'intégration.",
    de: 'Geben Sie die Adresse des NAS in der Konfiguration der Integration ein.',
    es: 'Introduzca la dirección del NAS en la configuración de la integración.',
  },
  neverRead: {
    en: 'The NAS has not answered yet.',
    fr: "Le NAS n'a pas encore répondu.",
    de: 'Das NAS hat noch nicht geantwortet.',
    es: 'El NAS aún no ha respondido.',
  },
};

const days = (value) => ({
  en: `${value} d`,
  fr: `${value} j`,
  de: `${value} T`,
  es: `${value} d`,
});

const volumeValue = (volume) => ({
  en: `${volume.usage} % · ${volume.free_gb} GB free`,
  fr: `${volume.usage} % · ${volume.free_gb} Go libres`,
  de: `${volume.usage} % · ${volume.free_gb} GB frei`,
  es: `${volume.usage} % · ${volume.free_gb} GB libres`,
});

// Green under `warning`, orange up to `danger`, red beyond.
const colorFor = (value, warning, danger) => {
  if (!Number.isFinite(value)) {
    return WIDGET_COLORS.NEUTRAL;
  }
  if (value >= danger) {
    return WIDGET_COLORS.DANGER;
  }
  return value >= warning ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS;
};

const refreshButton = () => ({
  type: 'button',
  label: T.refresh,
  icon: 'refresh-cw',
  style: 'secondary',
  action: { key: WIDGET_ACTIONS.REFRESH },
});

/**
 * Widget content for the monitor state `latest` (src/scenes.js).
 * @param {{ online?: boolean, snapshot?: object, error?: string }} latest
 * @param {object} config normalized configuration
 */
export function buildNasWidget(latest, config) {
  if (!config.host) {
    return { ttl_seconds: 300, components: [{ type: 'text', variant: 'body', text: T.noHost }] };
  }
  const { snapshot, online } = latest;
  const ttl = Math.min(3600, Math.max(10, config.poll_frequency));
  if (!snapshot) {
    return {
      ttl_seconds: ttl,
      components: [
        { type: 'text', variant: 'body', text: T.neverRead },
        ...(latest.error ? [{ type: 'text', variant: 'caption', text: latest.error }] : []),
        {
          type: 'status',
          items: [{ label: T.state, value: T.offline, color: WIDGET_COLORS.DANGER }],
        },
        refreshButton(),
      ],
    };
  }

  const texts = [{ type: 'text', variant: 'heading', text: snapshot.name }];
  if (online === false && latest.error) {
    texts.push({ type: 'text', variant: 'caption', text: latest.error });
  }

  const tiles = [];
  if (Number.isFinite(snapshot.cpu_usage)) {
    tiles.push({
      type: 'gauge',
      label: T.cpu,
      value: snapshot.cpu_usage,
      min: 0,
      max: 100,
      unit: '%',
      color: colorFor(snapshot.cpu_usage, 75, 90),
    });
  }
  if (Number.isFinite(snapshot.memory_usage)) {
    tiles.push({
      type: 'gauge',
      label: T.memory,
      value: snapshot.memory_usage,
      min: 0,
      max: 100,
      unit: '%',
      color: colorFor(snapshot.memory_usage, 80, 95),
    });
  }
  const hottest = [...(snapshot.temperatures ?? [])].sort((a, b) => b.value - a.value)[0];
  if (hottest) {
    const threshold = config.temperature_alert_threshold;
    tiles.push({
      type: 'value',
      label: T.temperature,
      value: hottest.value,
      unit: '°C',
      icon: 'thermometer',
      color: colorFor(hottest.value, threshold - 10, threshold),
    });
  }
  const volumes = snapshot.volumes ?? [];
  const status = {
    type: 'status',
    items: [
      {
        label: T.state,
        value: online === false ? T.offline : T.online,
        color: online === false ? WIDGET_COLORS.DANGER : WIDGET_COLORS.SUCCESS,
      },
      ...(Number.isFinite(snapshot.uptime_days)
        ? [{ label: T.uptime, value: days(snapshot.uptime_days), icon: 'clock' }]
        : []),
      ...(Number.isFinite(snapshot.load_1) ? [{ label: T.load, value: snapshot.load_1 }] : []),
      ...volumes.slice(0, 7).map((volume) => ({
        label: volume.label,
        value: volumeValue(volume),
        icon: 'hard-drive',
        color: colorFor(
          volume.usage,
          config.volume_alert_threshold - 10,
          config.volume_alert_threshold,
        ),
      })),
    ].slice(0, 10),
  };

  // The fullest volumes get a tile, within the budget left.
  const room = Math.min(MAX_TILES - tiles.length, MAX_COMPONENTS - texts.length - tiles.length - 2);
  const fullest = [...volumes].sort((a, b) => b.usage - a.usage).slice(0, Math.max(0, room));
  for (const volume of fullest) {
    tiles.push({
      type: 'value',
      label: volume.label,
      value: volume.usage,
      unit: '%',
      icon: 'hard-drive',
      color: colorFor(
        volume.usage,
        config.volume_alert_threshold - 10,
        config.volume_alert_threshold,
      ),
    });
  }

  return { ttl_seconds: ttl, components: [...texts, ...tiles, status, refreshButton()] };
}

/**
 * Register the widget handlers.
 * @param {{ getConfig: () => object, monitor: object, send?: Function }} context
 */
export function registerWidgets(gladys, { getConfig, monitor, send }) {
  gladys.onWidgetGet(WIDGET_KEY, async () => {
    const config = getConfig();
    const { readAt } = monitor.latest;
    // Read the NAS when nothing recent is known (first display, polling not
    // started yet because the device is not created).
    if (
      config.host &&
      (readAt === undefined || Date.now() - readAt > config.poll_frequency * 1000)
    ) {
      await refreshNas(gladys, config, monitor, send).catch((err) => {
        logger.warn(`Widget: cannot read the NAS (${err.message})`);
      });
    }
    return buildNasWidget(monitor.latest, config);
  });

  gladys.onWidgetAction(WIDGET_KEY, async (actionKey) => {
    if (actionKey !== WIDGET_ACTIONS.REFRESH) {
      throw new Error(`Unknown widget action "${actionKey}"`);
    }
    // An unreachable NAS resolves a toast instead of failing the action: the
    // core refetches the content only after a successful action, so the
    // widget then shows the NAS offline instead of its last good read.
    let snapshot;
    try {
      snapshot = await refreshNas(gladys, getConfig(), monitor, send);
    } catch (err) {
      logger.warn(`Widget: cannot read the NAS (${err.message})`);
      return {
        en: 'The NAS does not answer.',
        fr: 'Le NAS ne répond pas.',
        de: 'Das NAS antwortet nicht.',
        es: 'El NAS no responde.',
      };
    }
    return {
      en: `${snapshot.name} refreshed`,
      fr: `${snapshot.name} rafraîchi`,
      de: `${snapshot.name} aktualisiert`,
      es: `${snapshot.name} actualizado`,
    };
  });
}
