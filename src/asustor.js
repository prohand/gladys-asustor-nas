// -----------------------------------------------------------------------------
// Reading an Asustor NAS over SNMP.
//
// ADM runs the net-snmp agent, which exposes the standard MIBs: SNMPv2-MIB
// (name, description), IF-MIB (MAC address), HOST-RESOURCES-MIB (uptime,
// processor load, mounted volumes) and UCD-SNMP-MIB (memory, load average,
// LM-SENSORS temperatures and fans when the model exposes them). Only those
// are read here: they are documented and identical on every ADM release.
// -----------------------------------------------------------------------------

export const OID = {
  SYS_DESCR: '1.3.6.1.2.1.1.1.0',
  SYS_UPTIME: '1.3.6.1.2.1.1.3.0',
  SYS_NAME: '1.3.6.1.2.1.1.5.0',
  IF_DESCR: '1.3.6.1.2.1.2.2.1.2',
  IF_PHYS_ADDRESS: '1.3.6.1.2.1.2.2.1.6',
  HR_SYSTEM_UPTIME: '1.3.6.1.2.1.25.1.1.0',
  HR_STORAGE_DESCR: '1.3.6.1.2.1.25.2.3.1.3',
  HR_STORAGE_UNITS: '1.3.6.1.2.1.25.2.3.1.4',
  HR_STORAGE_SIZE: '1.3.6.1.2.1.25.2.3.1.5',
  HR_STORAGE_USED: '1.3.6.1.2.1.25.2.3.1.6',
  HR_PROCESSOR_LOAD: '1.3.6.1.2.1.25.3.3.1.2',
  UCD_MEM_TOTAL: '1.3.6.1.4.1.2021.4.5.0',
  UCD_MEM_AVAIL: '1.3.6.1.4.1.2021.4.6.0',
  UCD_MEM_BUFFER: '1.3.6.1.4.1.2021.4.14.0',
  UCD_MEM_CACHED: '1.3.6.1.4.1.2021.4.15.0',
  UCD_LOAD_1: '1.3.6.1.4.1.2021.10.1.3.1',
  UCD_CPU_IDLE: '1.3.6.1.4.1.2021.11.11.0',
  LM_TEMP_NAME: '1.3.6.1.4.1.2021.13.16.2.1.2',
  LM_TEMP_VALUE: '1.3.6.1.4.1.2021.13.16.2.1.3',
  LM_FAN_NAME: '1.3.6.1.4.1.2021.13.16.3.1.2',
  LM_FAN_VALUE: '1.3.6.1.4.1.2021.13.16.3.1.3',
};

// ADM mounts the data volumes as /volume1, /volume2... (/volume0 is the
// system partition, hidden in ADM too).
const VOLUME_PATH = /^\/(volume[1-9]\d*)$/;

const GIGABYTE = 1024 ** 3;

const text = (value) => (value === undefined || value === null ? undefined : String(value).trim());

const round = (value, digits = 1) =>
  Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : undefined;

/**
 * Turn a sensor label into a stable feature key ("CPU Temp" -> "cpu_temp").
 */
export function slugify(label) {
  return (
    String(label)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'sensor'
  );
}

/**
 * The MAC address of the first physical interface: the stable id of the NAS
 * (its name and IP address can change, its MAC address does not).
 */
export function pickMacAddress(descriptions, addresses) {
  const candidates = Object.entries(addresses)
    .filter(([, value]) => Buffer.isBuffer(value) && value.length === 6 && value.some((b) => b))
    .map(([index, value]) => ({ index, descr: text(descriptions[index]) ?? '', mac: value }))
    // Physical ports first (eth0, eth1...), then any other card.
    .sort(
      (a, b) =>
        Number(!/^eth\d/.test(a.descr)) - Number(!/^eth\d/.test(b.descr)) || a.index - b.index,
    );
  return candidates[0]?.mac.toString('hex');
}

// One sensor per row of an LM-SENSORS table, keyed on its (deduplicated) name.
function sensors(names, values, convert) {
  const seen = new Map();
  return Object.keys(values)
    .sort((a, b) => Number(a) - Number(b))
    .map((index) => {
      const label = text(names[index]) || `#${index}`;
      const base = slugify(label);
      const count = (seen.get(base) ?? 0) + 1;
      seen.set(base, count);
      return { key: count === 1 ? base : `${base}_${count}`, label, value: convert(values[index]) };
    })
    .filter((sensor) => Number.isFinite(sensor.value));
}

function volumes(descriptions, units, sizes, used) {
  return Object.entries(descriptions)
    .map(([index, descr]) => ({ index, match: VOLUME_PATH.exec(text(descr) ?? '') }))
    .filter(({ match, index }) => match && sizes[index] > 0)
    .map(({ index, match }) => {
      const unit = units[index] || 1;
      const total = sizes[index] * unit;
      const usedBytes = (used[index] ?? 0) * unit;
      return {
        key: match[1],
        label: match[1].replace('volume', 'Volume '),
        usage: round((usedBytes / total) * 100),
        free_gb: round((total - usedBytes) / GIGABYTE),
        total_gb: round(total / GIGABYTE),
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }));
}

/**
 * Read everything the integration shows from the NAS.
 * @param {{ get: Function, walk: Function }} client SNMP client (src/snmp.js)
 */
export async function readNas(client) {
  const scalars = await client.get([
    OID.SYS_DESCR,
    OID.SYS_NAME,
    OID.SYS_UPTIME,
    OID.HR_SYSTEM_UPTIME,
    OID.UCD_MEM_TOTAL,
    OID.UCD_MEM_AVAIL,
    OID.UCD_MEM_BUFFER,
    OID.UCD_MEM_CACHED,
    OID.UCD_LOAD_1,
    OID.UCD_CPU_IDLE,
  ]);
  const walk = (oid) => client.walk(oid);
  const [ifDescr, ifPhys, storDescr, storUnits, storSize, storUsed, cpuLoads] = await Promise.all(
    [
      OID.IF_DESCR,
      OID.IF_PHYS_ADDRESS,
      OID.HR_STORAGE_DESCR,
      OID.HR_STORAGE_UNITS,
      OID.HR_STORAGE_SIZE,
      OID.HR_STORAGE_USED,
      OID.HR_PROCESSOR_LOAD,
    ].map(walk),
  );
  const [tempNames, tempValues, fanNames, fanValues] = await Promise.all(
    [OID.LM_TEMP_NAME, OID.LM_TEMP_VALUE, OID.LM_FAN_NAME, OID.LM_FAN_VALUE].map(walk),
  );

  // CPU: the average of the per-core loads (HOST-RESOURCES), else the idle
  // share of UCD-SNMP.
  const loads = Object.values(cpuLoads).filter(Number.isFinite);
  const idle = scalars[OID.UCD_CPU_IDLE];
  const cpuUsage = loads.length
    ? loads.reduce((sum, load) => sum + load, 0) / loads.length
    : Number.isFinite(idle)
      ? 100 - idle
      : undefined;

  // Memory: what the applications hold, buffers and page cache excluded
  // (ADM shows the same figure).
  const total = scalars[OID.UCD_MEM_TOTAL];
  const memoryUsage =
    total > 0
      ? ((total -
          (scalars[OID.UCD_MEM_AVAIL] ?? 0) -
          (scalars[OID.UCD_MEM_BUFFER] ?? 0) -
          (scalars[OID.UCD_MEM_CACHED] ?? 0)) /
          total) *
        100
      : undefined;

  // Uptime of the system (not of the SNMP agent), in hundredths of a second.
  const ticks = scalars[OID.HR_SYSTEM_UPTIME] ?? scalars[OID.SYS_UPTIME];

  return {
    name: text(scalars[OID.SYS_NAME]) || 'Asustor NAS',
    description: text(scalars[OID.SYS_DESCR]),
    mac: pickMacAddress(ifDescr, ifPhys),
    cpu_usage: round(Math.min(100, Math.max(0, cpuUsage))),
    memory_usage: round(Math.min(100, Math.max(0, memoryUsage))),
    load_1: round(Number.parseFloat(text(scalars[OID.UCD_LOAD_1])), 2),
    uptime_days: Number.isFinite(ticks) ? round(ticks / 100 / 86400, 2) : undefined,
    // Exact, for the restart detection of src/scenes.js.
    uptime_seconds: Number.isFinite(ticks) ? Math.floor(ticks / 100) : undefined,
    // LM-SENSORS: thousandths of a degree Celsius; fans in RPM.
    temperatures: sensors(tempNames, tempValues, (value) => round(value / 1000)),
    fans: sensors(fanNames, fanValues, (value) => value),
    volumes: volumes(storDescr, storUnits, storSize, storUsed),
  };
}
