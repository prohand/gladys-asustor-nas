import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDU, createSnmpClient, decodeMessage, encodeMessage } from '../src/snmp.js';
import { createFakeAgent } from './helpers/fakeAgent.js';

test('a GET request encodes like net-snmp does', () => {
  // snmpget -v2c -c public host 1.3.6.1.2.1.1.5.0, request id 1.
  const datagram = encodeMessage({
    community: 'public',
    type: PDU.GET,
    requestId: 1,
    varbinds: [{ oid: '1.3.6.1.2.1.1.5.0' }],
  });
  assert.equal(
    datagram.toString('hex'),
    '302602010104067075626c6963a019020101020100020100300e300c06082b060102010105000500',
  );
});

test('messages round-trip, large integers and OID arcs included', () => {
  const varbinds = [
    { oid: '1.3.6.1.4.1.44738.2.1.0', value: 'AS5304T' },
    { oid: '1.3.6.1.2.1.1.3.0', value: { type: 0x43, value: 4294967295 } },
    { oid: '1.3.6.1.2.1.25.3.3.1.2.196608', value: -5 },
    { oid: '1.3.6.1.2.1.25.2.3.1.6.41', value: 268435456 },
  ];
  const decoded = decodeMessage(
    encodeMessage({ community: 'c', type: PDU.RESPONSE, requestId: 123456, varbinds }),
  );
  assert.equal(decoded.requestId, 123456);
  assert.equal(decoded.type, PDU.RESPONSE);
  assert.deepEqual(
    decoded.varbinds.map(({ oid }) => oid),
    varbinds.map(({ oid }) => oid),
  );
  assert.equal(decoded.varbinds[0].value.toString(), 'AS5304T');
  assert.equal(decoded.varbinds[1].value, 4294967295);
  assert.equal(decoded.varbinds[2].value, -5);
  assert.equal(decoded.varbinds[3].value, 268435456);
});

test('long values use the long BER length form', () => {
  const long = 'x'.repeat(300);
  const decoded = decodeMessage(
    encodeMessage({
      community: 'public',
      type: PDU.RESPONSE,
      requestId: 7,
      varbinds: [{ oid: '1.3.6.1.2.1.1.1.0', value: long }],
    }),
  );
  assert.equal(decoded.varbinds[0].value.toString(), long);
});

test('get resolves undefined for an OID the agent does not have', async () => {
  const agent = createFakeAgent({ '1.3.6.1.2.1.1.5.0': 'nas' });
  const client = createSnmpClient({ community: 'public', send: agent.send });
  const values = await client.get(['1.3.6.1.2.1.1.5.0', '1.3.6.1.2.1.1.6.0']);
  assert.equal(values['1.3.6.1.2.1.1.5.0'].toString(), 'nas');
  assert.equal(values['1.3.6.1.2.1.1.6.0'], undefined);
});

test('walk stops at the end of its subtree', async () => {
  const agent = createFakeAgent({
    '1.3.6.1.2.1.2.2.1.2.1': 'lo',
    '1.3.6.1.2.1.2.2.1.2.2': 'eth0',
    '1.3.6.1.2.1.2.2.1.3.1': 24,
  });
  const client = createSnmpClient({ community: 'public', send: agent.send });
  const rows = await client.walk('1.3.6.1.2.1.2.2.1.2');
  assert.deepEqual(Object.keys(rows), ['1', '2']);
  assert.equal(rows['2'].toString(), 'eth0');
  assert.deepEqual(await client.walk('1.3.6.1.2.1.2.2.1.3'), { 1: 24 });
  assert.deepEqual(await client.walk('1.3.6.1.2.1.2.2.1.4'), {}, 'end of the MIB');
});

test('a silent agent is retried once, then the error surfaces', async () => {
  const agent = createFakeAgent({}, { community: 'secret' });
  const client = createSnmpClient({ community: 'public', send: agent.send });
  await assert.rejects(client.get(['1.3.6.1.2.1.1.5.0']), /timeout/);
  assert.equal(agent.requests, 2);
});

test('an agent error status rejects', async () => {
  const send = async (datagram) => {
    const { requestId } = decodeMessage(datagram);
    return encodeMessage({
      community: 'public',
      type: PDU.RESPONSE,
      requestId,
      errorStatus: 16,
      varbinds: [],
    });
  };
  const client = createSnmpClient({ community: 'public', send, retries: 0 });
  await assert.rejects(client.get(['1.3.6.1.2.1.1.5.0']), /authorizationError/);
});
