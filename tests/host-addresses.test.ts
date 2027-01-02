import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatHostAddresses,
  hostIpv6Addresses,
  hostPrivateIps,
  hostPublicIps,
} from '../src/index';
import type { HostTopologyHost } from '../src/index';

function host(fields: Partial<HostTopologyHost>): HostTopologyHost {
  return { id: 'host-1', hostName: 'h', ...fields };
}

test('主机内网 IP：优先 host.privateIps，回退 host.ip 与节点属性', () => {
  assert.deepEqual(hostPrivateIps(host({ privateIps: ['10.11.0.12', ' 10.11.0.12 '] })), [
    '10.11.0.12',
  ]);
  assert.deepEqual(hostPrivateIps(host({ ip: '10.11.0.13' })), ['10.11.0.13']);
  assert.deepEqual(hostPrivateIps(host({}), { privateIps: ['10.11.0.14', '', 42] }), [
    '10.11.0.14',
  ]);
  assert.deepEqual(hostPrivateIps(host({}), {}), []);
});

test('主机公网 IP：优先 host.publicIps，回退 publicIp 与 node.properties.publicIps', () => {
  assert.deepEqual(hostPublicIps(host({ publicIps: ['43.135.36.218'] })), ['43.135.36.218']);
  assert.deepEqual(hostPublicIps(host({ publicIp: '43.135.36.219' })), ['43.135.36.219']);
  assert.deepEqual(hostPublicIps(host({}), { publicIps: ['43.135.36.220'] }), [
    '43.135.36.220',
  ]);
  // host topology 已经给出公网地址时，不再回落到节点属性。
  assert.deepEqual(
    hostPublicIps(host({ publicIp: '43.135.36.221' }), { publicIps: ['43.135.36.222'] }),
    ['43.135.36.221'],
  );
});

test('主机 IPv6 与地址摘要格式化', () => {
  assert.deepEqual(hostIpv6Addresses(host({ ipv6Addresses: ['2001:db8::1'] })), ['2001:db8::1']);
  assert.equal(formatHostAddresses([]), '');
  assert.equal(formatHostAddresses(['10.0.0.1']), '10.0.0.1');
  assert.equal(formatHostAddresses(['10.0.0.1', '10.0.0.2', '10.0.0.3']), '10.0.0.1 +2');
  assert.equal(formatHostAddresses(['10.0.0.1', '10.0.0.2'], 2), '10.0.0.1, 10.0.0.2');
});
