import assert from 'node:assert/strict';
import test from 'node:test';
import { filterGraphBySearch } from '../src/index';
import type {
  HostProcessTopologyEdge,
  HostProcessTopologyGraph,
  HostProcessTopologyNode,
} from '../src/index';

function hostNode(id: string, label: string): HostProcessTopologyNode {
  return {
    id,
    objectKind: 'HostInventory',
    objectId: `obj-${id}`,
    layer: 'resource',
    label,
    properties: {},
  };
}

function segmentNode(id: string, cidr: string): HostProcessTopologyNode {
  return {
    id,
    objectKind: 'NetworkSegment',
    objectId: `obj-${id}`,
    layer: 'resource',
    label: cidr,
    properties: { cidr },
  };
}

const edge: HostProcessTopologyEdge = {
  id: 'h1->net',
  edgeKind: 'host_network_assoc',
  source: 'h1',
  target: 'net',
  properties: { ifaceName: 'eth0' },
};

const graph: HostProcessTopologyGraph = {
  nodes: [
    hostNode('h1', 'attack01'),
    hostNode('h2', 'attack02'),
    hostNode('h3', 'web-01'),
    segmentNode('net', '10.0.0.0/24'),
  ],
  edges: [edge],
  metadata: { queryTime: '2026-01-01T00:00:00Z' },
};

test('filterGraphBySearch 只保留命中节点，空查询原样返回', () => {
  assert.equal(filterGraphBySearch(graph, '  '), graph);
  const filtered = filterGraphBySearch(graph, 'ATT')!;
  assert.deepEqual(
    filtered.nodes.map((node) => node.id),
    ['h1', 'h2'],
  );
  assert.deepEqual(filtered.edges, []);
  assert.deepEqual(filtered.metadata, graph.metadata);
});

test('filterGraphBySearch 只保留两端都命中的边，并支持边属性命中', () => {
  const byIface = filterGraphBySearch(graph, 'eth0')!;
  assert.deepEqual(
    byIface.nodes.map((node) => node.id),
    ['h1', 'net'],
  );
  assert.deepEqual(byIface.edges, [edge]);
});

test('filterGraphBySearch 无命中返回空图', () => {
  const filtered = filterGraphBySearch(graph, 'no-such-host')!;
  assert.deepEqual(filtered.nodes, []);
  assert.deepEqual(filtered.edges, []);
  assert.equal(filterGraphBySearch(null, 'att'), null);
});
