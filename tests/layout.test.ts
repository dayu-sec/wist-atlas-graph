import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDisplayGraph,
  computeFocusLayout,
  computeOverviewLayout,
  computeRuntimeLayout,
  isHostServicesGraph,
  nodeDims,
  PROCESS_GROUP_PREFIX,
  PROCESS_SUMMARY_PREFIX,
  SERVICE_OVERFLOW_PREFIX,
} from '../src/index';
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
    layer: objectKind === 'Subject' ? 'governance' : 'resource',
    label: id,
    properties,
  };
}

function edge(
  source: string,
  target: string,
  edgeKind: HostProcessTopologyEdge['edgeKind'],
  properties: Record<string, unknown> = {},
): HostProcessTopologyEdge {
  seq += 1;
  return { id: `e-${seq}`, edgeKind, source, target, properties };
}

function graph(
  nodes: HostProcessTopologyNode[],
  edges: HostProcessTopologyEdge[],
): HostProcessTopologyGraph {
  return { nodes, edges, metadata: { queryTime: '2026-01-01T00:00:00Z' } };
}

function hostStarGraph(groupCount: number, serviceCount = 0): HostProcessTopologyGraph {
  const host = node('h1', 'HostInventory');
  const summary = node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', {
    totalProcesses: 600,
    totalPrograms: groupCount,
  });
  const nodes = [host, summary];
  const edges = [edge('h1', summary.id, 'host_process_assoc')];
  for (let index = 0; index < groupCount; index += 1) {
    const group = node(`${PROCESS_GROUP_PREFIX}h1:g${index}`, 'ProcessGroup', {
      processCount: groupCount - index,
      executable: `/usr/bin/prog-${index}`,
    });
    nodes.push(group);
    edges.push(edge(summary.id, group.id, 'host_process_assoc'));
  }
  for (let index = 0; index < serviceCount; index += 1) {
    const service = node(`service:${index}`, 'ServiceEntity', {
      endpoints: [{ address: index % 2 === 0 ? '0.0.0.0' : '127.0.0.1', port: 8000 + index }],
    });
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  return graph(nodes, edges);
}

test('运行时版式：分组按网格铺开，不退化成一条竖列', () => {
  const source = hostStarGraph(14);
  const layout = computeRuntimeLayout(source);
  assert.ok(layout, '14 个分组 + 主机应该命中运行时版式');
  const groupXs = source.nodes
    .filter((item) => item.objectKind === 'ProcessGroup')
    .map((item) => layout.positions[item.id]?.x)
    .filter((value): value is number => typeof value === 'number');
  assert.equal(groupXs.length, 14);
  assert.equal(new Set(groupXs).size, 4, '14 个分组应排成 4 列网格');
});

test('运行时版式：给定可用宽度时按宽度收窄列数（不缩放卡片）', () => {
  const source = hostStarGraph(14);
  const narrow = computeRuntimeLayout(source, 816);
  assert.ok(narrow);
  const xs = source.nodes
    .filter((item) => item.objectKind === 'ProcessGroup')
    .map((item) => narrow.positions[item.id]?.x)
    .filter((value): value is number => typeof value === 'number');
  assert.equal(new Set(xs).size, 2, '窄画布下 14 个分组只应排 2 列');
});

test('运行时版式：出现服务节点时当前退回兜底版式（记录现状，后续放开）', () => {
  const source = hostStarGraph(6, 1);
  assert.equal(computeRuntimeLayout(source), null);
});

test('主机服务简化图：主服务单独一排置顶，其他服务网格铺开', () => {
  const host = node('h1', 'HostInventory');
  const nodes = [host];
  const edges: HostProcessTopologyEdge[] = [];
  for (let index = 0; index < 3; index += 1) {
    const service = node(`primary:${index}`, 'ServiceEntity', { primaryRank: index + 1 });
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  for (let index = 0; index < 13; index += 1) {
    const service = node(`other:${index}`, 'ServiceEntity', {});
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  const layout = computeFocusLayout(graph(nodes, edges));
  assert.ok(layout);
  assert.ok(layout.annotations.some((item) => item.text === '主服务' && item.count === 'TOP 3'));
  assert.ok(layout.annotations.some((item) => item.text === '其他服务' && item.count === '13'));
  for (let index = 0; index < 3; index += 1) {
    assert.ok(layout.positions[`primary:${index}`].y < layout.positions['other:0'].y);
  }
  // 13 个其他服务不能排成一根长竖列：至少 3 列。
  const otherXs = new Set(
    Array.from({ length: 13 }, (_, index) => layout.positions[`other:${index}`].x),
  );
  assert.ok(otherXs.size >= 3, `其他服务列数 ${otherXs.size}`);
});

test('聚焦版式：一台主机 + 网段时成立，网段紧跟在主机右侧同一带', () => {
  const host = node('h1', 'HostInventory');
  const segment = node('net1', 'NetworkSegment', { cidr: '10.0.0.0/24' });
  const source = graph(
    [host, segment],
    [edge('h1', 'net1', 'host_network_assoc', { ifaceName: 'en0' })],
  );
  const layout = computeFocusLayout(source);
  assert.ok(layout);
  assert.ok(layout.positions.net1.x > layout.positions.h1.x, '网段在主机右侧');
});

test('聚焦版式：暴露面信息卡排在主机右侧（网络接口下方）', () => {
  const host = node('h1', 'HostInventory');
  const segment = node('net1', 'NetworkSegment', { cidr: '10.0.0.0/24' });
  const source = graph(
    [host, segment],
    [edge('h1', 'net1', 'host_network_assoc', { ifaceName: 'eth0' })],
  );
  const layout = computeFocusLayout(source, 1268, 130);
  assert.ok(layout);
  const box = layout.infoBoxes?.[0];
  assert.ok(box, '应包含暴露面信息卡');
  assert.equal(box.id, 'host-exposure');
  assert.ok(box.x > layout.positions.h1.x, '信息卡在主机右侧');
  assert.ok(box.y > layout.positions.net1.y, '信息卡在网络接口下方');
  assert.equal(box.height, 130);
});

test('聚焦版式：容器与服务各自成带，排在主机带下方', () => {
  const host = node('h1', 'HostInventory');
  const segment = node('net1', 'NetworkSegment', { cidr: '10.0.0.0/24' });
  const summary = node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', {
    totalProcesses: 85,
    totalPrograms: 50,
  });
  const containers = [0, 1, 2, 3, 4].map((index) =>
    node(`container:${index}`, 'ContainerRuntime'),
  );
  const services = [0, 1, 2].map((index) => node(`service:${index}`, 'ServiceEntity'));
  const nodes = [host, segment, summary, ...containers, ...services];
  const edges = [
    edge('h1', 'net1', 'host_network_assoc'),
    edge('h1', summary.id, 'host_process_assoc'),
    ...containers.map((item) => edge('h1', item.id, 'host_container_assoc')),
    ...services.map((item) => edge('h1', item.id, 'host_service_assoc')),
  ];
  const layout = computeFocusLayout(graph(nodes, edges));
  assert.ok(layout);
  const hostY = layout.positions.h1.y;
  const containerYs = containers.map((item) => layout.positions[item.id].y);
  const serviceYs = services.map((item) => layout.positions[item.id].y);
  assert.ok(Math.min(...containerYs) > hostY, '容器带在主机带下方');
  assert.ok(Math.min(...serviceYs) > Math.max(...containerYs), '服务带在容器带下方');
  // 运行时卡片与服务同一带（顶部对齐）。
  assert.ok(
    Math.abs(layout.positions[summary.id].y -
      Math.min(...serviceYs) - (272 - nodeDims('ServiceEntity').height) / 2) < 1,
    '运行时卡与服务卡顶部对齐',
  );
  // 多张容器卡排成网格，而不是一列。
  assert.ok(new Set(containers.map((item) => layout.positions[item.id].x)).size > 1);
});

test('显示图：主机服务简化图不走 TopN，全部服务原样上画布', () => {
  const host = node('h1', 'HostInventory');
  const nodes = [host];
  const edges: HostProcessTopologyEdge[] = [];
  for (let index = 0; index < 8; index += 1) {
    const service = node(`service:${index}`, 'ServiceEntity', {
      endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 8000 + index }],
      primaryRank: index < 3 ? index + 1 : undefined,
    });
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  const source = graph(nodes, edges);
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  const services = display.nodes.filter((item) => item.objectKind === 'ServiceEntity');
  assert.equal(services.length, 8);
  assert.equal(
    services.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX)),
    undefined,
  );
  assert.equal(services.find((item) => item.id === 'service:0')?.properties.primaryRank, 1);
});

test('显示图：完整主机图里主服务优先占 TopN 名额', () => {
  const host = node('h1', 'HostInventory');
  const summary = node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', {
    totalProcesses: 10,
    totalPrograms: 1,
  });
  const nodes = [host, summary];
  const edges: HostProcessTopologyEdge[] = [edge('h1', summary.id, 'host_process_assoc')];
  // 一个没有端点的主服务 + 7 个对外监听服务：主服务必须留在画布上。
  const primary = node('service:primary', 'ServiceEntity', { primaryRank: 1 });
  nodes.push(primary);
  edges.push(edge('h1', primary.id, 'host_service_assoc'));
  for (let index = 0; index < 7; index += 1) {
    const service = node(`service:${index}`, 'ServiceEntity', {
      endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 8000 + index }],
    });
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  const display = buildDisplayGraph(
    graph(nodes, edges),
    new Set(),
    new Set(),
    new Set(),
    {},
    {},
    {},
    {},
  );
  assert.ok(display);
  assert.ok(
    display.nodes.some((item) => item.id === 'service:primary'),
    '主服务不应被 TopN 挤出画布',
  );
  const overflow = display.nodes.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX));
  assert.ok(overflow);
  assert.equal(overflow.properties.hiddenServices, 2);
});

test('主机服务简化图：主服务按 primaryRank 排序，无主服务时不出现主服务栏', () => {
  const host = node('h1', 'HostInventory');
  const nodes = [host];
  const edges: HostProcessTopologyEdge[] = [];
  for (const rank of [3, 1, 2]) {
    const service = node(`primary:${rank}`, 'ServiceEntity', { primaryRank: rank });
    nodes.push(service);
    edges.push(edge('h1', service.id, 'host_service_assoc'));
  }
  const layout = computeFocusLayout(graph(nodes, edges));
  assert.ok(layout);
  assert.ok(layout.positions['primary:1'].x < layout.positions['primary:2'].x);
  assert.ok(layout.positions['primary:2'].x < layout.positions['primary:3'].x);

  const otherHost = node('h2', 'HostInventory');
  const otherServices = [0, 1].map((index) => {
    const service = node(`other:${index}`, 'ServiceEntity', {});
    return service;
  });
  const otherLayout = computeFocusLayout(
    graph(
      [otherHost, ...otherServices],
      otherServices.map((service) => edge('h2', service.id, 'host_service_assoc')),
    ),
  );
  assert.ok(otherLayout);
  assert.ok(otherLayout.annotations.some((item) => item.text === '服务' && item.count === '2'));
  assert.ok(!otherLayout.annotations.some((item) => item.text === '主服务'));
});

test('主机服务简化图判定：只认单主机 + 服务 + host_service_assoc', () => {
  const host = node('h1', 'HostInventory');
  const service = node('s1', 'ServiceEntity', {});
  const simplified = graph([host, service], [edge('h1', 's1', 'host_service_assoc')]);
  assert.equal(isHostServicesGraph(simplified), true);

  // 0 服务的边界：单主机无其他节点，仍按简化图原样返回（与主机图结果一致）。
  const empty = graph([host], []);
  assert.equal(isHostServicesGraph(empty), true);
  assert.equal(
    buildDisplayGraph(empty, new Set(), new Set(), new Set(), {}, {}, {}, {})?.nodes.length,
    1,
  );

  // 多主机 / 带进程汇总 / 其它边型都不是简化图。
  const twoHosts = graph(
    [host, node('h2', 'HostInventory'), service],
    [edge('h1', 's1', 'host_service_assoc')],
  );
  assert.equal(isHostServicesGraph(twoHosts), false);
  const withSummary = graph(
    [host, service, node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', {})],
    [edge('h1', 's1', 'host_service_assoc')],
  );
  assert.equal(isHostServicesGraph(withSummary), false);
  const otherEdge = graph([host, service], [edge('h1', 's1', 'host_process_assoc')]);
  assert.equal(isHostServicesGraph(otherEdge), false);
});

test('显示图：服务走 TopN，超出部分收进溢出节点', () => {
  const source = hostStarGraph(2, 8);
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  const services = display.nodes.filter((item) => item.objectKind === 'ServiceEntity');
  assert.equal(services.filter((item) => !item.id.startsWith(SERVICE_OVERFLOW_PREFIX)).length, 6);
  const overflow = services.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX));
  assert.ok(overflow);
  assert.equal(overflow.properties.hiddenServices, 2);
  assert.equal(overflow.label, '+ 2 个服务');
});

test('显示图：单个分组里只有一个进程时折叠成「主机 → 进程」', () => {
  const host = node('h1', 'HostInventory');
  const summary = node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', { totalProcesses: 1 });
  const group = node(`${PROCESS_GROUP_PREFIX}h1:g0`, 'ProcessGroup', { processCount: 1 });
  const process = node('proc-1', 'ProcessRuntime', { state: 'run' });
  const source = graph(
    [host, summary, group, process],
    [
      edge('h1', summary.id, 'host_process_assoc'),
      edge(summary.id, group.id, 'host_process_assoc'),
      edge(group.id, 'proc-1', 'host_process_assoc'),
    ],
  );
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  assert.deepEqual(
    display.nodes.map((item) => item.objectKind).sort(),
    ['HostInventory', 'ProcessRuntime'],
  );
  assert.equal(display.edges.length, 1);
  assert.equal(display.edges[0].properties?.collapsed, true);
});

test('显示图：展开主机后才铺开进程分组', () => {
  const source = hostStarGraph(3);
  const collapsed = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(collapsed);
  assert.equal(collapsed.nodes.filter((item) => item.objectKind === 'ProcessGroup').length, 0);

  const expanded = buildDisplayGraph(
    source,
    new Set(['h1']),
    new Set(),
    new Set(),
    {},
    {},
    {},
    {},
  );
  assert.ok(expanded);
  assert.equal(expanded.nodes.filter((item) => item.objectKind === 'ProcessGroup').length, 3);
});

function multiHostGraph(): HostProcessTopologyGraph {
  const hosts = ['a', 'b', 'c', 'd', 'e'].map((name) => node(`host-${name}`, 'HostInventory'));
  const lan = node('net-lan', 'NetworkSegment', { cidr: '10.0.0.0/24' });
  const office = node('net-office', 'NetworkSegment', { cidr: '192.168.1.0/24' });
  // 每台主机独有的接口（不同网段）：总览里不该出现。
  const loopbacks = hosts.map((host, index) =>
    node(`net-lo-${index}`, 'NetworkSegment', { cidr: `10.10.${index}.0/24`, host: host.id }),
  );
  const edges = [
    ...hosts.map((host) => edge(host.id, 'net-lan', 'host_network_assoc', { ifaceName: 'eth0' })),
    ...hosts.slice(0, 3).map((host) => edge(host.id, 'net-office', 'host_network_assoc')),
    ...hosts.map((host, index) => edge(host.id, `net-lo-${index}`, 'host_network_assoc')),
  ];
  const summaries = hosts.map((host) =>
    node(`${PROCESS_SUMMARY_PREFIX}${host.id}`, 'ProcessSummary', { totalProcesses: 100 }),
  );
  const summaryEdges = hosts.map((host) =>
    edge(host.id, `${PROCESS_SUMMARY_PREFIX}${host.id}`, 'host_process_assoc'),
  );
  return graph([...hosts, lan, office, ...loopbacks, ...summaries], [...edges, ...summaryEdges]);
}

test('总览装配：多主机只留主机与共享网段，主机内部细节收起', () => {
  const display = buildDisplayGraph(
    multiHostGraph(),
    new Set(),
    new Set(),
    new Set(),
    {},
    {},
    {},
    {},
  );
  assert.ok(display);
  assert.equal(display.nodes.filter((item) => item.objectKind === 'HostInventory').length, 5);
  const nets = display.nodes.filter((item) => item.objectKind === 'NetworkSegment');
  assert.deepEqual(
    nets.map((item) => item.label).sort(),
    ['10.0.0.0/24', '192.168.1.0/24'],
    '只保留被两台以上主机共享的网段',
  );
  assert.equal(display.nodes.filter((item) => item.objectKind === 'ProcessSummary').length, 0);
});

test('总览装配：同一 CIDR 的多个节点合并成一张卡', () => {
  const h1 = node('h1', 'HostInventory');
  const h2 = node('h2', 'HostInventory');
  const seg1 = node('seg1', 'NetworkSegment', { cidr: '10.9.0.0/24' });
  const seg2 = node('seg2', 'NetworkSegment', { cidr: '10.9.0.0/24' });
  const source = graph(
    [h1, h2, seg1, seg2],
    [
      edge('h1', 'seg1', 'host_network_assoc'),
      edge('h2', 'seg2', 'host_network_assoc'),
    ],
  );
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  const nets = display.nodes.filter((item) => item.objectKind === 'NetworkSegment');
  assert.equal(nets.length, 1);
  assert.equal(display.edges.length, 2);
});

test('总览版式：主机按视口宽高比铺成网格，网段单独一条车道', () => {
  const display = buildDisplayGraph(
    multiHostGraph(),
    new Set(),
    new Set(),
    new Set(),
    {},
    {},
    {},
    {},
  );
  assert.ok(display);
  const layout = computeOverviewLayout(display);
  assert.ok(layout, '多主机应命中总览版式');
  const hostXs = display.nodes
    .filter((item) => item.objectKind === 'HostInventory')
    .map((item) => layout.positions[item.id]?.x)
    .filter((value): value is number => typeof value === 'number');
  assert.ok(new Set(hostXs).size >= 3, '5 台主机在宽画布上应至少 3 列');
  const netXs = display.nodes
    .filter((item) => item.objectKind === 'NetworkSegment')
    .map((item) => layout.positions[item.id]?.x)
    .filter((value): value is number => typeof value === 'number');
  assert.ok(Math.max(...netXs) < Math.min(...hostXs), '共享网段在主机网格左侧');
});
