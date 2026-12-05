import assert from 'node:assert/strict';
import test from 'node:test';
import { passesAgentFilter } from '../src/index';
import type { HostProcessTopologyNode } from '../src/index';

function host(label: string, properties: Record<string, unknown> = {}): HostProcessTopologyNode {
  return {
    id: `host:${label}`,
    objectKind: 'HostInventory',
    objectId: `obj-${label}`,
    layer: 'resource',
    label,
    properties,
  };
}

const segment: HostProcessTopologyNode = {
  id: 'segment:10.0.0.0/24',
  objectKind: 'NetworkSegment',
  objectId: 'obj-segment',
  layer: 'resource',
  label: '10.0.0.0/24',
  properties: { cidr: '10.0.0.0/24' },
};

test('agent 过滤：全部时原样放行', () => {
  for (const node of [host('a', { agentd: true }), host('b', { agentd: false }), segment]) {
    assert.equal(passesAgentFilter(node, 'all'), true);
  }
});

test('agent 过滤：只看装了 agentd 的主机', () => {
  assert.equal(passesAgentFilter(host('with', { agentd: true }), 'agent'), true);
  assert.equal(passesAgentFilter(host('without', { agentd: false }), 'agent'), false);
  // 字段缺失不能当成「有 agent」：与状态口径一致。
  assert.equal(passesAgentFilter(host('missing'), 'agent'), false);
});

test('agent 过滤：只看没装 agentd 的主机', () => {
  assert.equal(passesAgentFilter(host('with', { agentd: true }), 'none'), false);
  assert.equal(passesAgentFilter(host('without', { agentd: false }), 'none'), true);
  assert.equal(passesAgentFilter(host('missing'), 'none'), true);
});

test('agent 过滤：不碰非主机节点', () => {
  assert.equal(passesAgentFilter(segment, 'agent'), true);
  assert.equal(passesAgentFilter(segment, 'none'), true);
});
