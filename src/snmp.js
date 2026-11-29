// -----------------------------------------------------------------------------
// Minimal SNMP v2c client (GET and GETNEXT walks), in plain Node.
//
// ADM, the system of the Asustor NAS, ships the net-snmp agent (Services →
// SNMP). Reading it needs only a handful of BER structures, so the client is
// written here rather than pulling a dependency into the image: the SDK stays
// the integration's only runtime dependency.
//
// The transport is injectable: `createSnmpClient({ send })` takes a function
// that sends one request datagram and resolves with the answer. The tests
// plug a fake agent there, so they never touch the network.
// -----------------------------------------------------------------------------

import dgram from 'node:dgram';

const TAG = {
  INTEGER: 0x02,
  OCTET_STRING: 0x04,
  NULL: 0x05,
  OID: 0x06,
  SEQUENCE: 0x30,
  IP_ADDRESS: 0x40,
  COUNTER32: 0x41,
  GAUGE32: 0x42,
  TIMETICKS: 0x43,
  OPAQUE: 0x44,
  COUNTER64: 0x46,
  NO_SUCH_OBJECT: 0x80,
  NO_SUCH_INSTANCE: 0x81,
  END_OF_MIB_VIEW: 0x82,
  GET_REQUEST: 0xa0,
  GET_NEXT_REQUEST: 0xa1,
  RESPONSE: 0xa2,
};

export const PDU = {
  GET: TAG.GET_REQUEST,
  GET_NEXT: TAG.GET_NEXT_REQUEST,
  RESPONSE: TAG.RESPONSE,
};

// Values the agent returns instead of a value: the OID does not exist there.
const EXCEPTIONS = new Set([TAG.NO_SUCH_OBJECT, TAG.NO_SUCH_INSTANCE, TAG.END_OF_MIB_VIEW]);

const SNMP_VERSION_2C = 1;

// --- BER encoding -------------------------------------------------------------

function encodeLength(length) {
  if (length < 0x80) {
    return Buffer.from([length]);
  }
  const bytes = [];
  for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) {
    bytes.unshift(rest % 256);
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function tlv(tag, content) {
  return Buffer.concat([Buffer.from([tag]), encodeLength(content.length), content]);
}

function encodeInteger(value, tag = TAG.INTEGER) {
  // Two's complement, shortest form (a positive value keeps a 0x00 lead byte
  // when its top bit is set).
  let hex = BigInt.asUintN(64, BigInt(value)).toString(16).padStart(16, '0');
  let bytes = Buffer.from(hex, 'hex');
  const negative = value < 0;
  while (
    bytes.length > 1 &&
    ((bytes[0] === 0x00 && !negative && (bytes[1] & 0x80) === 0) ||
      (bytes[0] === 0xff && negative && (bytes[1] & 0x80) !== 0))
  ) {
    bytes = bytes.subarray(1);
  }
  if (!negative && bytes[0] & 0x80) {
    bytes = Buffer.concat([Buffer.from([0]), bytes]);
  }
  return tlv(tag, bytes);
}

function encodeOid(oid) {
  const parts = oid.split('.').map(Number);
  if (parts.length < 2 || parts.some((part) => !Number.isInteger(part) || part < 0)) {
    throw new Error(`Invalid OID "${oid}"`);
  }
  const bytes = [40 * parts[0] + parts[1]];
  for (const part of parts.slice(2)) {
    const chunk = [part & 0x7f];
    for (let rest = Math.floor(part / 128); rest > 0; rest = Math.floor(rest / 128)) {
      chunk.unshift((rest & 0x7f) | 0x80);
    }
    bytes.push(...chunk);
  }
  return tlv(TAG.OID, Buffer.from(bytes));
}

function encodeValue(value) {
  if (value === null || value === undefined) {
    return tlv(TAG.NULL, Buffer.alloc(0));
  }
  if (typeof value === 'object' && 'type' in value) {
    // { type, value }: an explicit SNMP type (used by the tests' fake agent).
    if (value.type === 'oid') {
      return encodeOid(value.value);
    }
    if (EXCEPTIONS.has(value.type)) {
      return tlv(value.type, Buffer.alloc(0));
    }
    if (value.type === TAG.OCTET_STRING) {
      return tlv(TAG.OCTET_STRING, Buffer.from(value.value));
    }
    return encodeInteger(value.value, value.type);
  }
  if (typeof value === 'number') {
    return encodeInteger(value);
  }
  return tlv(TAG.OCTET_STRING, Buffer.isBuffer(value) ? value : Buffer.from(String(value)));
}

/**
 * Encode an SNMP v2c message.
 * @param {{ community: string, type: number, requestId: number, varbinds: Array<{ oid: string, value?: unknown }>, errorStatus?: number, errorIndex?: number }} message
 */
export function encodeMessage({
  community,
  type,
  requestId,
  varbinds,
  errorStatus = 0,
  errorIndex = 0,
}) {
  const list = varbinds.map(({ oid, value }) =>
    tlv(TAG.SEQUENCE, Buffer.concat([encodeOid(oid), encodeValue(value)])),
  );
  const pdu = tlv(
    type,
    Buffer.concat([
      encodeInteger(requestId),
      encodeInteger(errorStatus),
      encodeInteger(errorIndex),
      tlv(TAG.SEQUENCE, Buffer.concat(list)),
    ]),
  );
  return tlv(
    TAG.SEQUENCE,
    Buffer.concat([
      encodeInteger(SNMP_VERSION_2C),
      tlv(TAG.OCTET_STRING, Buffer.from(community)),
      pdu,
    ]),
  );
}

// --- BER decoding -------------------------------------------------------------

function readTlv(buffer, offset) {
  if (offset + 2 > buffer.length) {
    throw new Error('Truncated SNMP message');
  }
  const tag = buffer[offset];
  let length = buffer[offset + 1];
  let start = offset + 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    length = 0;
    for (let i = 0; i < count; i += 1) {
      length = length * 256 + buffer[start + i];
    }
    start += count;
  }
  const end = start + length;
  if (end > buffer.length) {
    throw new Error('Truncated SNMP message');
  }
  return { tag, content: buffer.subarray(start, end), end };
}

function readChildren(content) {
  const children = [];
  for (let offset = 0; offset < content.length;) {
    const child = readTlv(content, offset);
    children.push(child);
    offset = child.end;
  }
  return children;
}

function decodeInteger(content, signed) {
  let value = 0n;
  for (const byte of content) {
    value = (value << 8n) | BigInt(byte);
  }
  if (signed && content.length > 0 && content[0] & 0x80) {
    value -= 1n << BigInt(content.length * 8);
  }
  return Number(value);
}

function decodeOid(content) {
  const parts = [Math.floor(content[0] / 40), content[0] % 40];
  let current = 0;
  for (const byte of content.subarray(1)) {
    current = current * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      parts.push(current);
      current = 0;
    }
  }
  return parts.join('.');
}

function decodeValue({ tag, content }) {
  switch (tag) {
    case TAG.INTEGER:
      return decodeInteger(content, true);
    case TAG.COUNTER32:
    case TAG.GAUGE32:
    case TAG.TIMETICKS:
    case TAG.COUNTER64:
      return decodeInteger(content, false);
    case TAG.OCTET_STRING:
    case TAG.OPAQUE:
      return Buffer.from(content);
    case TAG.OID:
      return decodeOid(content);
    case TAG.IP_ADDRESS:
      return [...content].join('.');
    case TAG.NULL:
      return null;
    default:
      return EXCEPTIONS.has(tag) ? undefined : Buffer.from(content);
  }
}

/**
 * Decode an SNMP v2c message. A value the agent does not have (noSuchObject,
 * noSuchInstance, endOfMibView) decodes as `undefined`; `endOfMib` flags the
 * last one. OCTET STRING values decode as Buffers.
 */
export function decodeMessage(buffer) {
  const message = readTlv(buffer, 0);
  const [version, community, pdu] = readChildren(message.content);
  if (!pdu) {
    throw new Error('Malformed SNMP message');
  }
  const [requestId, errorStatus, errorIndex, list] = readChildren(pdu.content);
  return {
    version: decodeInteger(version.content, true),
    community: community.content.toString(),
    type: pdu.tag,
    requestId: decodeInteger(requestId.content, true),
    errorStatus: decodeInteger(errorStatus.content, true),
    errorIndex: decodeInteger(errorIndex.content, true),
    varbinds: readChildren(list.content).map((varbind) => {
      const [oid, value] = readChildren(varbind.content);
      return {
        oid: decodeOid(oid.content),
        value: decodeValue(value),
        endOfMib: value.tag === TAG.END_OF_MIB_VIEW,
      };
    }),
  };
}

// --- Transport and client -----------------------------------------------------

/**
 * UDP transport: one socket per request, closed on answer or timeout.
 * @returns {(request: Buffer) => Promise<Buffer>}
 */
export function createUdpTransport({ host, port = 161, timeoutMs = 3000 }) {
  return (request) =>
    new Promise((resolve, reject) => {
      const socket = dgram.createSocket(host.includes(':') ? 'udp6' : 'udp4');
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error(`No SNMP answer from ${host}:${port} within ${timeoutMs} ms`));
      }, timeoutMs);
      socket.once('error', (err) => {
        clearTimeout(timer);
        socket.close();
        reject(err);
      });
      socket.once('message', (answer) => {
        clearTimeout(timer);
        socket.close();
        resolve(answer);
      });
      socket.send(request, port, host);
    });
}

const ERROR_NAMES = {
  1: 'tooBig',
  2: 'noSuchName',
  3: 'badValue',
  5: 'genErr',
  16: 'authorizationError',
};

/**
 * @param {{ community: string, send: (request: Buffer) => Promise<Buffer>, retries?: number }} options
 */
export function createSnmpClient({ community, send, retries = 1 }) {
  let nextRequestId = Math.floor(Math.random() * 0x7fffffff);

  async function request(type, oids) {
    nextRequestId = (nextRequestId + 1) % 0x7fffffff;
    const requestId = nextRequestId;
    const datagram = encodeMessage({
      community,
      type,
      requestId,
      varbinds: oids.map((oid) => ({ oid })),
    });
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const answer = decodeMessage(await send(datagram));
        if (answer.requestId !== requestId) {
          throw new Error('SNMP answer to another request');
        }
        if (answer.errorStatus !== 0) {
          const name = ERROR_NAMES[answer.errorStatus] ?? `error ${answer.errorStatus}`;
          throw new Error(`SNMP agent answered ${name}`);
        }
        return answer.varbinds;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }

  return {
    /**
     * Read scalar OIDs. Resolves `{ [oid]: value }`, `undefined` for an OID
     * the agent does not have.
     */
    async get(oids) {
      const varbinds = await request(PDU.GET, oids);
      return Object.fromEntries(oids.map((oid, i) => [oid, varbinds[i]?.value]));
    },

    /**
     * Walk a table column with GETNEXT. Resolves `{ [index]: value }`, the
     * index being the OID suffix under `base` (e.g. "1" or "3.2").
     */
    async walk(base, { maxRows = 256 } = {}) {
      const rows = {};
      const prefix = `${base}.`;
      let current = base;
      for (let i = 0; i < maxRows; i += 1) {
        const [varbind] = await request(PDU.GET_NEXT, [current]);
        if (!varbind || varbind.endOfMib || !varbind.oid.startsWith(prefix)) {
          break;
        }
        rows[varbind.oid.slice(prefix.length)] = varbind.value;
        current = varbind.oid;
      }
      return rows;
    },
  };
}
