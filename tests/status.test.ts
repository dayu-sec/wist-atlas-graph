import assert from 'node:assert/strict';
import test from 'node:test';
import { countHealth, freshnessStatus, resolveNodeStatus } from '../src/index';
import type { HostProcessTopologyGraph, HostProcessTopologyNode } from '../src/index';

function host(properties: Record<string, unknown>, label = 'host-a'): HostProcessTopologyNode {
  return {
    id: `host:${label}`,
    objectKind: 'HostInventory',
    objectId: `obj-${label}`,
    layer: 'resource',
    label,
    properties,
  };
}

const NOW = new Date().toISOString();

test('主机状态：没有 agentd 的机器不能因为「查询时刻很新」而显示在线', () => {
  // 回归：以前 scannedAt 传的是整张图的 generatedAt（= 现在），
  // 于是云采集来的主机也全是「在线」。
  const cloudOnly = host({ agentd: false, observationState: 'live', lastInventoryAt: NOW });
  const status = resolveNodeStatus(cloudOnly, { scannedAt: NOW });
  assert.equal(status.tone, 'unknown');
  assert.equal(status.label, '无 Agent');
});

test('主机状态：有 agentd 时按这台机自己的观测分级', () => {
  const live = host({ agentd: true, observationState: 'live' });
  assert.deepEqual(resolveNodeStatus(live, { scannedAt: NOW }), { tone: 'ok', label: '在线' });

  const quiet = host({ agentd: true, observationState: 'quiet' });
  assert.deepEqual(resolveNodeStatus(quiet, { scannedAt: NOW }), { tone: 'warn', label: '静默' });

  const silent = host({ agentd: true, observationState: 'silent' });
  assert.deepEqual(resolveNodeStatus(silent, { scannedAt: NOW }), { tone: 'warn', label: '无心跳' });
});

test('主机状态：已退役优先于其它证据', () => {
  const stale = host({ agentd: true, observationState: 'live', stale: true });
  assert.deepEqual(resolveNodeStatus(stale, { scannedAt: NOW }), {
    tone: 'unknown',
    label: '已退役',
  });
});

test('主机状态：老后端没有 observationState 时用这台机的 lastInventoryAt，而不是全局时间', () => {
  const recent = host({ agentd: true, lastInventoryAt: NOW });
  assert.equal(resolveNodeStatus(recent, { scannedAt: null }).tone, 'ok');

  const old = host({ agentd: true, lastInventoryAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() });
  assert.equal(resolveNodeStatus(old, { scannedAt: NOW }).tone, 'warn');
});

test('健康计数按每台主机自己的状态统计', () => {
  const graph: HostProcessTopologyGraph = {
    nodes: [
      host({ agentd: true, observationState: 'live' }, 'a'),
      host({ agentd: true, observationState: 'quiet' }, 'b'),
      host({ agentd: false, observationState: 'live' }, 'c'),
      host({ agentd: false, observationState: 'quiet' }, 'd'),
    ],
    edges: [],
    metadata: { queryTime: NOW, hostCount: 4, processCount: 0 },
  };
  const counts = countHealth(graph, { scannedAt: NOW });
  assert.deepEqual(counts, { ok: 1, warn: 1, danger: 0, unknown: 2 });
});

test('freshnessStatus 仍是纯数据新鲜度，供进程等无 agent 语义的对象使用', () => {
  assert.deepEqual(freshnessStatus(NOW), { tone: 'ok', label: '在线' });
  assert.deepEqual(freshnessStatus(null), { tone: 'unknown', label: '未采集' });
});
