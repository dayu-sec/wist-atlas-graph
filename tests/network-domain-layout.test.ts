import assert from 'node:assert/strict';
import test from 'node:test';
import { computeNetworkDomainLayout } from '../src/index';
import type {
  HostProcessTopologyEdge,
  HostProcessTopologyGraph,
  HostProcessTopologyNode,
} from '../src/index';

let seq = 0;
function node(
  id: string,
  objectKind: HostProcessTopologyNode['objectKind'],
  properties: Record<string, unknown> = {},
): HostProcessTopologyNode {
  seq += 1;
  return {
    id,
    objectKind,
    objectId: `obj-${seq}`,
    layer: 'resource',
    label: id,
    properties,
  };
}

function edge(
  source: string,
  target: string,
  edgeKind: HostProcessTopologyEdge['edgeKind'],
): HostProcessTopologyEdge {
  seq += 1;
  return { id: `e-${seq}`, edgeKind, source, target };
}

function graph(
  nodes: HostProcessTopologyNode[],
  edges: HostProcessTopologyEdge[],
): HostProcessTopologyGraph {
  return { nodes, edges, metadata: { queryTime: '2026-01-01T00:00:00Z' } };
}

function inside(
  box: { x: number; y: number; width: number; height: number },
  point: { x: number; y: number },
): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

function baseGraph(): HostProcessTopologyGraph {
  const domain = node('domain:1', 'NetworkDomain', { cidr: '10.0.0.0/16' });
  const segA = node('seg:a', 'NetworkSegment', { cidr: '10.0.1.0/24' });
  const segB = node('seg:b', 'NetworkSegment', { cidr: '10.0.2.0/24' });
  const h1 = node('host:1', 'HostInventory');
  const h2 = node('host:2', 'HostInventory');
  const h3 = node('host:3', 'HostInventory');
  const eip = node('eip:1', 'ElasticIp', { status: 'bound' });
  return graph(
    [domain, segA, segB, h1, h2, h3, eip],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('seg:b', 'domain:1', 'network_domain_assoc'),
      edge('host:1', 'seg:a', 'host_network_assoc'),
      edge('host:2', 'seg:a', 'host_network_assoc'),
      edge('host:3', 'seg:b', 'host_network_assoc'),
      edge('eip:1', 'host:1', 'eip_host_assoc'),
    ],
  );
}

test('VPC 版式：没有域或多于一个域时交给兜底版式', () => {
  assert.equal(computeNetworkDomainLayout(graph([], [])), null);
  const twoDomains = graph(
    [node('domain:1', 'NetworkDomain'), node('domain:2', 'NetworkDomain')],
    [],
  );
  assert.equal(computeNetworkDomainLayout(twoDomains), null);
});

test('VPC 版式：子网框包住主机，EIP 在主机右侧，VPC 框包住所有子网', () => {
  const layout = computeNetworkDomainLayout(baseGraph());
  assert.ok(layout);

  assert.equal(layout.containers.length, 3, 'VPC + 两个子网');
  const domainBox = layout.containers.find((box) => box.objectKind === 'NetworkDomain');
  const segABox = layout.containers.find((box) => box.id === 'seg:a');
  const segBBox = layout.containers.find((box) => box.id === 'seg:b');
  assert.ok(domainBox && segABox && segBBox);

  assert.equal(segABox.hostCount, 2);
  assert.equal(segBBox.hostCount, 1);
  assert.equal(domainBox.hostCount, 3);

  // 与其它版式一致：整张图以原点为图心，画布缩放/聚焦不用自己找偏移。
  assert.ok(Math.abs(domainBox.x + domainBox.width / 2) < 1e-6, 'VPC 框水平居中');
  assert.ok(Math.abs(domainBox.y + domainBox.height / 2) < 1e-6, 'VPC 框垂直居中');

  // 每台主机落在自己的子网框里。
  assert.ok(inside(segABox, layout.positions['host:1']));
  assert.ok(inside(segABox, layout.positions['host:2']));
  assert.ok(inside(segBBox, layout.positions['host:3']));

  // EIP 在子网框内、且排在主机右侧（出口列）。
  assert.ok(inside(segABox, layout.positions['eip:1']));
  assert.ok(layout.positions['eip:1'].x > layout.positions['host:1'].x);
  assert.ok(layout.positions['eip:1'].x > layout.positions['host:2'].x);

  // 子网框都在 VPC 框内，主机也都在 VPC 框内。
  for (const box of [segABox, segBBox]) {
    assert.ok(
      box.x >= domainBox.x &&
        box.y >= domainBox.y &&
        box.x + box.width <= domainBox.x + domainBox.width &&
        box.y + box.height <= domainBox.y + domainBox.height,
    );
  }
  for (const hostId of ['host:1', 'host:2', 'host:3']) {
    assert.ok(inside(domainBox, layout.positions[hostId]));
  }

  // 两个子网框不重叠。
  assert.ok(
    segABox.x + segABox.width <= segBBox.x ||
      segBBox.x + segBBox.width <= segABox.x ||
      segABox.y + segABox.height <= segBBox.y ||
      segBBox.y + segBBox.height <= segABox.y,
  );

  // 所有节点都有坐标：缺一个画布上就会自己找位置，版式等于没生效。
  for (const nodeId of [
    'domain:1',
    'seg:a',
    'seg:b',
    'host:1',
    'host:2',
    'host:3',
    'eip:1',
  ]) {
    assert.ok(layout.positions[nodeId], `${nodeId} 没有坐标`);
  }
});

test('VPC 版式：多网卡主机固定落进字典序最小的子网', () => {
  const domain = node('domain:1', 'NetworkDomain');
  const segA = node('seg:a', 'NetworkSegment');
  const segB = node('seg:b', 'NetworkSegment');
  const multi = node('host:multi', 'HostInventory');
  // 故意先给 seg:b：结果不能依赖边的顺序。
  const source = graph(
    [domain, segA, segB, multi],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('seg:b', 'domain:1', 'network_domain_assoc'),
      edge('host:multi', 'seg:b', 'host_network_assoc'),
      edge('host:multi', 'seg:a', 'host_network_assoc'),
    ],
  );

  const layout = computeNetworkDomainLayout(source);
  assert.ok(layout);
  const segABox = layout.containers.find((box) => box.id === 'seg:a');
  const segBBox = layout.containers.find((box) => box.id === 'seg:b');
  assert.ok(segABox && segBBox);
  assert.ok(inside(segABox, layout.positions['host:multi']));
  assert.ok(!inside(segBBox, layout.positions['host:multi']));
  // 布局要能说出「摆进了哪个框」：调用方靠它补第二条归属的穿框线。
  assert.equal(layout.segmentByHost['host:multi'], 'seg:a');
});

test('VPC 版式：多个子网排成网格且互不重叠', () => {
  const domain = node('domain:1', 'NetworkDomain');
  const names = ['a', 'b', 'c', 'd'];
  const segments = names.map((name) => node(`seg:${name}`, 'NetworkSegment'));
  const hosts = names.map((name) => node(`host:${name}`, 'HostInventory'));
  const edges: HostProcessTopologyEdge[] = [
    ...segments.map((segment) => edge(segment.id, 'domain:1', 'network_domain_assoc')),
    ...hosts.map((host, index) => edge(host.id, segments[index].id, 'host_network_assoc')),
  ];

  const layout = computeNetworkDomainLayout(
    graph([domain, ...segments, ...hosts], edges),
  );
  assert.ok(layout);
  const boxes = layout.containers.filter((box) => box.objectKind === 'NetworkSegment');
  assert.equal(boxes.length, 4);

  const overlaps = (
    left: { x: number; y: number; width: number; height: number },
    right: { x: number; y: number; width: number; height: number },
  ) =>
    left.x < right.x + right.width &&
    right.x < left.x + left.width &&
    left.y < right.y + right.height &&
    right.y < left.y + left.height;

  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      assert.ok(!overlaps(boxes[i], boxes[j]), `${boxes[i].id} 与 ${boxes[j].id} 重叠`);
    }
  }

  // 每个主机仍然落在自己的子网框里。
  hosts.forEach((host, index) => {
    const box = boxes.find((item) => item.id === segments[index].id);
    assert.ok(box && inside(box, layout.positions[host.id]));
  });
});

test('VPC 版式：没有子网归属的主机/EIP 放进 VPC 的未归属区，不丢节点', () => {
  const domain = node('domain:1', 'NetworkDomain');
  const seg = node('seg:a', 'NetworkSegment');
  const known = node('host:known', 'HostInventory');
  const orphan = node('host:orphan', 'HostInventory');
  const orphanEip = node('eip:orphan', 'ElasticIp');
  const source = graph(
    [domain, seg, known, orphan, orphanEip],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('host:known', 'seg:a', 'host_network_assoc'),
      edge('eip:orphan', 'host:orphan', 'eip_host_assoc'),
    ],
  );

  const layout = computeNetworkDomainLayout(source);
  assert.ok(layout);
  const domainBox = layout.containers.find((box) => box.objectKind === 'NetworkDomain');
  const segBox = layout.containers.find((box) => box.objectKind === 'NetworkSegment');
  assert.ok(domainBox && segBox);

  assert.ok(layout.positions['host:orphan']);
  assert.ok(layout.positions['eip:orphan']);
  assert.ok(!inside(segBox, layout.positions['host:orphan']));
  assert.ok(inside(domainBox, layout.positions['host:orphan']));
  assert.ok(inside(domainBox, layout.positions['eip:orphan']));
});
