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

test('VPC 版式：没有域时交给兜底版式', () => {
  assert.equal(computeNetworkDomainLayout(graph([], [])), null);
});

test('VPC 版式：多个域各自成框，子网按归属边分家', () => {
  const source = graph(
    [
      node('domain:1', 'NetworkDomain', { cidr: '10.0.0.0/16' }),
      node('seg:a', 'NetworkSegment', { cidr: '10.0.1.0/24' }),
      node('host:1', 'HostInventory'),
      node('domain:2', 'NetworkDomain', { cidr: '10.1.0.0/16' }),
      node('seg:b', 'NetworkSegment', { cidr: '10.1.1.0/24' }),
      node('host:2', 'HostInventory'),
    ],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('seg:b', 'domain:2', 'network_domain_assoc'),
      edge('host:1', 'seg:a', 'host_network_assoc'),
      edge('host:2', 'seg:b', 'host_network_assoc'),
    ],
  );
  const layout = computeNetworkDomainLayout(source);
  assert.ok(layout);

  const domainBoxes = layout.containers.filter((box) => box.objectKind === 'NetworkDomain');
  assert.equal(domainBoxes.length, 2, '两个 VPC 各一个框');
  const [first, second] = domainBoxes;
  assert.equal(first.hostCount, 1);
  assert.equal(second.hostCount, 1);

  // 不重叠（排布方向由装箱按宽高比决定，不强制上下或左右）。
  const overlap =
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y;
  assert.equal(overlap, false, '两个 VPC 框不应重叠');
  // 主机落在自己那个 VPC 的框里。
  assert.ok(inside(first, layout.positions['host:1']));
  assert.ok(inside(second, layout.positions['host:2']));
});

test('VPC 版式：泳道多时在一个 VPC 内部也分列，不拉成一条长条', () => {
  // 现场形状：`default` 兜底域 12 条「一条泳道一台机」。单列会把 VPC 框拉成 1700px 高，
  // 整张图只能缩到看不清。
  const nodes: HostProcessTopologyNode[] = [node('domain:1', 'NetworkDomain', { cidr: '10.0.0.0/16' })];
  const edges: HostProcessTopologyEdge[] = [];
  for (let index = 0; index < 12; index += 1) {
    const segmentId = `seg:${index}`;
    const hostId = `host:${index}`;
    nodes.push(
      node(segmentId, 'NetworkSegment', { cidr: `10.0.${index}.0/24` }),
      node(hostId, 'HostInventory'),
    );
    edges.push(
      edge(segmentId, 'domain:1', 'network_domain_assoc'),
      edge(hostId, segmentId, 'host_network_assoc'),
    );
  }

  const layout = computeNetworkDomainLayout(graph(nodes, edges));
  assert.ok(layout);
  const domainBox = layout.containers.find((box) => box.objectKind === 'NetworkDomain');
  assert.ok(domainBox);

  const segmentBoxes = layout.containers.filter((box) => box.objectKind === 'NetworkSegment');
  assert.equal(segmentBoxes.length, 12);

  // 多列：至少两条泳道的 x 不同，且分段有重叠（说明是并排而不是上下堆）。
  const xs = new Set(segmentBoxes.map((box) => Math.round(box.x)));
  assert.ok(xs.size > 1, '12 条泳道应该分成多列');
  const topRow = Math.max(...segmentBoxes.map((box) => box.y));
  assert.ok(
    segmentBoxes.filter((box) => box.y < topRow).length > 1,
    '同一高度上应该有多条泳道',
  );

  // 分列后 VPC 框变宽而不是变得很高（12 行单列 = 12 × ~140）。
  assert.ok(domainBox.width > 600, `VPC 框应该变宽：${domainBox.width}`);
  assert.ok(domainBox.height < 1000, `VPC 框不应该拉成长条：${domainBox.height}`);

  // 每台机仍然在自己的泳道里。
  for (let index = 0; index < 12; index += 1) {
    const segmentBox = segmentBoxes.find((box) => box.id === `seg:${index}`);
    assert.ok(segmentBox);
    assert.ok(inside(segmentBox, layout.positions[`host:${index}`]), `host:${index} 跑出泳道`);
  }
});

test('VPC 版式：域多时按经典 2D 装箱铺开，不排成一条长条', () => {
  const nodes: HostProcessTopologyNode[] = [];
  const edges: HostProcessTopologyEdge[] = [];
  for (let index = 0; index < 8; index += 1) {
    const domainId = `domain:${index}`;
    const segmentId = `seg:${index}`;
    const hostId = `host:${index}`;
    nodes.push(
      node(domainId, 'NetworkDomain', { cidr: `10.${index}.0.0/16` }),
      node(segmentId, 'NetworkSegment', { cidr: `10.${index}.1.0/24` }),
      node(hostId, 'HostInventory'),
    );
    edges.push(
      edge(segmentId, domainId, 'network_domain_assoc'),
      edge(hostId, segmentId, 'host_network_assoc'),
    );
  }

  const layout = computeNetworkDomainLayout(graph(nodes, edges));
  assert.ok(layout);
  const domains = layout.containers.filter((box) => box.objectKind === 'NetworkDomain');
  assert.equal(domains.length, 8);

  // 第一列盒子有负 x（居中后），整张图比单个 VPC 宽才说明真的分列了。
  const widest = Math.max(...domains.map((box) => box.width));
  const canvasWidth =
    Math.max(...domains.map((box) => box.x + box.width)) -
    Math.min(...domains.map((box) => box.x));
  assert.ok(canvasWidth > widest * 1.5, `画布应该分成多列（${canvasWidth} vs ${widest}）`);

  // 每台机仍然落在某个 VPC 框里。
  for (let index = 0; index < 8; index += 1) {
    const point = layout.positions[`host:${index}`];
    assert.ok(domains.some((box) => inside(box, point)), `host:${index} 落在图外`);
  }
});

test('VPC 版式：大小不一的多个 VPC 按 2D 装箱互不重叠且填满较小画布', () => {
  const nodes: HostProcessTopologyNode[] = [];
  const edges: HostProcessTopologyEdge[] = [];
  const shapes: Array<{ name: string; segments: number[] }> = [
    { name: 'vpc-dev', segments: [10, 1, 1] },
    { name: 'vpc-hk-ent-lab', segments: [1] },
    { name: 'vpc-hk-ent-service', segments: [3] },
    { name: 'vpc-lab', segments: [3] },
    { name: 'vpc-ops', segments: [2] },
    { name: 'vpc-sec', segments: [2] },
  ];
  for (const shape of shapes) {
    const domainId = `domain:${shape.name}`;
    nodes.push(node(domainId, 'NetworkDomain', { cidr: '10.0.0.0/16' }));
    shape.segments.forEach((hostCount, segmentIndex) => {
      const segmentId = `seg:${shape.name}:${segmentIndex}`;
      nodes.push(
        node(segmentId, 'NetworkSegment', { cidr: `10.0.${segmentIndex}.0/24` }),
      );
      edges.push(edge(segmentId, domainId, 'network_domain_assoc'));
      for (let hostIndex = 0; hostIndex < hostCount; hostIndex += 1) {
        const hostId = `host:${shape.name}:${segmentIndex}:${hostIndex}`;
        nodes.push(node(hostId, 'HostInventory'));
        edges.push(edge(hostId, segmentId, 'host_network_assoc'));
      }
    });
  }

  const layout = computeNetworkDomainLayout(graph(nodes, edges));
  assert.ok(layout);
  const domains = layout.containers.filter((box) => box.objectKind === 'NetworkDomain');
  assert.equal(domains.length, shapes.length);

  // 任意两个 VPC 框不能重叠。
  for (let leftIndex = 0; leftIndex < domains.length; leftIndex += 1) {
    const a = domains[leftIndex];
    for (let rightIndex = leftIndex + 1; rightIndex < domains.length; rightIndex += 1) {
      const b = domains[rightIndex];
      const overlap =
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
      assert.equal(overlap, false, `${a.id} 与 ${b.id} 重叠`);
    }
  }

  const maxX = Math.max(...domains.map((box) => box.x + box.width));
  const minX = Math.min(...domains.map((box) => box.x));
  const maxY = Math.max(...domains.map((box) => box.y + box.height));
  const minY = Math.min(...domains.map((box) => box.y));
  const width = maxX - minX;
  const height = maxY - minY;
  const singleColumnHeight =
    domains.reduce((sum, box) => sum + box.height, 0) +
    24 * (domains.length - 1);
  const singleRowWidth =
    domains.reduce((sum, box) => sum + box.width, 0) +
    28 * (domains.length - 1);
  assert.ok(width < singleRowWidth * 0.8, '多 VPC 不能排成一条横排');
  assert.ok(height < singleColumnHeight * 0.8, '多 VPC 不能排成一条竖列');
  assert.ok(
    width / height > 0.8 && width / height < 2.5,
    `整张图宽高比应接近目标视口：${(width / height).toFixed(2)}`,
  );

  // 大 VPC 与至少一个小 VPC 并排（装箱会利用大块旁边/下方的空间）。
  const large = domains.find((box) => box.width === Math.max(...domains.map((item) => item.width)));
  assert.ok(large);
  const sideBySide = domains.some((other) => {
    if (other === large) return false;
    const apartX =
      large.x + large.width <= other.x || other.x + other.width <= large.x;
    const overlapY =
      large.y < other.y + other.height && other.y < large.y + large.height;
    return apartX && overlapY;
  });
  assert.equal(sideBySide, true, '大 VPC 旁边应能摆下其它 VPC');
});

test('VPC 版式：子网泳道包住主机块，整体以原点居中', () => {
  const layout = computeNetworkDomainLayout(baseGraph());
  assert.ok(layout);

  assert.equal(layout.containers.length, 3, 'VPC + 两个子网泳道');
  const domainBox = layout.containers.find((box) => box.objectKind === 'NetworkDomain');
  const segABox = layout.containers.find((box) => box.id === 'seg:a');
  const segBBox = layout.containers.find((box) => box.id === 'seg:b');
  assert.ok(domainBox && segABox && segBBox);

  assert.equal(segABox.hostCount, 2);
  assert.equal(segBBox.hostCount, 1);
  assert.equal(domainBox.hostCount, 3);

  // 每台主机落在自己的子网泳道里。
  assert.ok(inside(segABox, layout.positions['host:1']));
  assert.ok(inside(segABox, layout.positions['host:2']));
  assert.ok(inside(segBBox, layout.positions['host:3']));

  // 子网泳道都在 VPC 框内。
  for (const box of [segABox, segBBox]) {
    assert.ok(
      box.x >= domainBox.x &&
        box.y >= domainBox.y &&
        box.x + box.width <= domainBox.x + domainBox.width &&
        box.y + box.height <= domainBox.y + domainBox.height,
    );
  }

  // 单列泳道：两个子网上下排列，不重叠。
  assert.ok(
    segABox.y + segABox.height <= segBBox.y || segBBox.y + segBBox.height <= segABox.y,
  );

  // EIP 现在只作为主机块里的一行文字，不占版面。
  assert.equal(layout.positions['eip:1'], undefined);

  // 与其它版式一致：整张图以原点为图心。
  assert.ok(Math.abs(domainBox.x + domainBox.width / 2) < 1e-6, 'VPC 框水平居中');
  assert.ok(Math.abs(domainBox.y + domainBox.height / 2) < 1e-6, 'VPC 框垂直居中');

  for (const nodeId of ['domain:1', 'seg:a', 'seg:b', 'host:1', 'host:2', 'host:3']) {
    assert.ok(layout.positions[nodeId], `${nodeId} 没有坐标`);
  }
});

test('VPC 版式：空子网默认折叠，展开后才有泳道', () => {
  const domain = node('domain:1', 'NetworkDomain');
  const segA = node('seg:a', 'NetworkSegment', { cidr: '10.0.1.0/24' });
  const segB = node('seg:b', 'NetworkSegment', { cidr: '10.0.2.0/24' });
  const host = node('host:1', 'HostInventory');
  const source = graph(
    [domain, segA, segB, host],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('seg:b', 'domain:1', 'network_domain_assoc'),
      edge('host:1', 'seg:a', 'host_network_assoc'),
    ],
  );

  const collapsed = computeNetworkDomainLayout(source);
  assert.ok(collapsed);
  assert.equal(
    collapsed.containers.filter((box) => box.objectKind === 'NetworkSegment').length,
    1,
    '默认只画有主机的子网',
  );
  assert.deepEqual(
    collapsed.emptySegments.map((segment) => segment.id),
    ['seg:b'],
  );

  const expanded = computeNetworkDomainLayout(source, { hideEmptySegments: false });
  assert.ok(expanded);
  assert.equal(
    expanded.containers.filter((box) => box.objectKind === 'NetworkSegment').length,
    2,
    '展开后空子网也占一条泳道',
  );
  assert.equal(expanded.emptySegments.length, 1);
});

test('VPC 版式：多网卡主机固定落进排序最靠前的子网', () => {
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

  // 另一条泳道没有归属主机，默认会被折叠；这里显式展开才能检查「不在 B 框里」。
  const layout = computeNetworkDomainLayout(source, { hideEmptySegments: false });
  assert.ok(layout);
  assert.equal(layout.segmentByHost['host:multi'], 'seg:a');
  const segABox = layout.containers.find((box) => box.id === 'seg:a');
  const segBBox = layout.containers.find((box) => box.id === 'seg:b');
  assert.ok(segABox && segBBox);
  assert.ok(inside(segABox, layout.positions['host:multi']));
  assert.ok(!inside(segBBox, layout.positions['host:multi']));
});

test('VPC 版式：没有子网归属的主机进入「未归属子网」伪泳道，不丢节点', () => {
  const domain = node('domain:1', 'NetworkDomain');
  const seg = node('seg:a', 'NetworkSegment');
  const known = node('host:known', 'HostInventory');
  const orphan = node('host:orphan', 'HostInventory');
  const source = graph(
    [domain, seg, known, orphan],
    [
      edge('seg:a', 'domain:1', 'network_domain_assoc'),
      edge('host:known', 'seg:a', 'host_network_assoc'),
    ],
  );

  const layout = computeNetworkDomainLayout(source);
  assert.ok(layout);
  const domainBox = layout.containers.find((box) => box.objectKind === 'NetworkDomain');
  const orphanBox = layout.containers.find((box) => box.id === 'network-domain:unassigned');
  assert.ok(domainBox && orphanBox);
  assert.equal(orphanBox.hostCount, 1);
  assert.ok(inside(orphanBox, layout.positions['host:orphan']));
  assert.ok(inside(domainBox, layout.positions['host:orphan']));
});
