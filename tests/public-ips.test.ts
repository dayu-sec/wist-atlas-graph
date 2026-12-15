import assert from 'node:assert/strict';
import test from 'node:test';
import { hostWanIpAddresses } from '../src/index';
import type { HostProcessTopologyNode } from '../src/index';

function host(properties: Record<string, unknown>): HostProcessTopologyNode {
  return {
    id: 'host:1',
    objectKind: 'HostInventory',
    objectId: 'obj-1',
    layer: 'resource',
    label: 'web-01',
    properties,
  };
}

test('主机 WanIP：从 properties.publicIps 读字符串数组，过滤脏值并去重', () => {
  assert.deepEqual(
    hostWanIpAddresses(
      host({
        publicIps: ['198.51.100.20', '', 42, null, '198.51.100.20', '198.51.100.21'],
      }),
    ),
    ['198.51.100.20', '198.51.100.21'],
  );
});

test('主机 WanIP：缺字段 / 非数组 / 空数组时为空', () => {
  assert.deepEqual(hostWanIpAddresses(host({})), []);
  assert.deepEqual(hostWanIpAddresses(host({ publicIps: '198.51.100.20' })), []);
  assert.deepEqual(hostWanIpAddresses(host({ publicIps: [] })), []);
});

test('主机 WanIP：已经由 ElasticIp 节点展示的地址不再重复成蓝行', () => {
  assert.deepEqual(
    hostWanIpAddresses(
      host({ publicIps: ['203.0.113.10', '198.51.100.20', '203.0.113.10'] }),
      ['203.0.113.10'],
    ),
    ['198.51.100.20'],
  );
});
