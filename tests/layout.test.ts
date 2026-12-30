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

test('聚焦版式：暴露面信息卡排在主机带下方，横跨整条卡带', () => {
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
  const hostDims = nodeDims('HostInventory');
  const segmentDims = nodeDims('NetworkSegment');
  assert.equal(
    box.x,
    layout.positions.h1.x - hostDims.width / 2,
    '信息卡左边界与主机卡左边界对齐',
  );
  assert.ok(box.y > layout.positions.h1.y + hostDims.height / 2, '信息卡在主机卡下方');
  assert.ok(
    box.y > layout.positions.net1.y + segmentDims.height / 2,
    '信息卡在网络接口下方',
  );
  assert.equal(box.height, 130);
});

test('聚焦版式：暴露面信息卡的右边界与卡片带对齐，不独自撑满可用宽度', () => {
  const host = node('h1', 'HostInventory');
  const segments = [0, 1, 2, 3].map((index) =>
    node(`net:${index}`, 'NetworkSegment', { cidr: `10.0.${index}.0/24` }),
  );
  const containers = Array.from({ length: 21 }, (_, index) =>
    node(`container:${index}`, 'ContainerRuntime'),
  );
  const nodes = [host, ...segments, ...containers];
  const edges = [
    ...segments.map((item) => edge('h1', item.id, 'host_network_assoc', { ifaceName: item.id })),
    ...containers.map((item) => edge('h1', item.id, 'host_container_assoc')),
  ];
  // 宽画布：1417 下 4 个网段排 3 列、21 个容器排 5 列，两侧都凑不满可用宽度。
  const layout = computeFocusLayout(graph(nodes, edges), 1417, 130);
  assert.ok(layout);
  const box = layout.infoBoxes?.find((item) => item.id === 'host-exposure');
  assert.ok(box, '应包含暴露面信息卡');

  const segmentWidth = nodeDims('NetworkSegment').width;
  const containerWidth = nodeDims('ContainerRuntime').width;
  const bandRight = Math.max(
    ...segments.map((item) => layout.positions[item.id].x + segmentWidth / 2),
    ...containers.map((item) => layout.positions[item.id].x + containerWidth / 2),
  );
  const hostLeft = layout.positions.h1.x - nodeDims('HostInventory').width / 2;
  assert.equal(box.x, hostLeft, '信息卡左边界与卡带左对齐');
  assert.equal(box.x + box.width, bandRight, '信息卡右边界应落在最宽卡带的右边界上');
  assert.ok(box.width < 1417, '信息卡不应撑满可用宽度');
  assert.ok(box.width >= 320, '信息卡至少保留两列的最小宽度');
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

test('聚焦版式：容器带与服务带网格列对齐', () => {
  const host = node('h1', 'HostInventory');
  const containers = [0, 1, 2, 3, 4].map((index) =>
    node(`container:${index}`, 'ContainerRuntime'),
  );
  const services = [0, 1, 2, 3].map((index) => node(`service:${index}`, 'ServiceEntity'));
  const layout = computeFocusLayout(
    graph(
      [host, ...containers, ...services],
      [
        ...containers.map((item) => edge('h1', item.id, 'host_container_assoc')),
        ...services.map((item) => edge('h1', item.id, 'host_service_assoc')),
      ],
    ),
  );
  assert.ok(layout);
  for (const service of services) {
    const serviceX = layout.positions[service.id].x;
    assert.ok(
      containers.some((container) => layout.positions[container.id].x === serviceX),
      `服务卡与容器卡同列对齐：${service.id}`,
    );
  }
});

test('聚焦版式：服务成块排列，实例卡挂在各自服务下方', () => {
  const host = node('h1', 'HostInventory');
  const serviceB = node('svc-b', 'ServiceEntity', { primaryRank: 1 });
  const serviceA = node('svc-a', 'ServiceEntity', { primaryRank: 2 });
  const serviceC = node('svc-c', 'ServiceEntity', {});
  const instB1 = node('inst-b1', 'ServiceInstance', {});
  const instB2 = node('inst-b2', 'ServiceInstance', {});
  const instA1 = node('inst-a1', 'ServiceInstance', {});
  const nodes = [host, serviceB, serviceA, serviceC, instB1, instB2, instA1];
  const edges = [
    edge('h1', serviceB.id, 'host_service_assoc'),
    edge('h1', serviceA.id, 'host_service_assoc'),
    edge('h1', serviceC.id, 'host_service_assoc'),
    edge(instB1.id, serviceB.id, 'service_instance_assoc'),
    edge(instB2.id, serviceB.id, 'service_instance_assoc'),
    edge(instA1.id, serviceA.id, 'service_instance_assoc'),
  ];
  const layout = computeFocusLayout(graph(nodes, edges));
  assert.ok(layout);
  assert.ok(layout.positions[serviceB.id].x < layout.positions[serviceA.id].x, '主服务排前面');
  assert.equal(layout.positions[serviceB.id].y, layout.positions[serviceA.id].y, '服务同一行顶部对齐');
  for (const [instance, service] of [
    [instB1, serviceB],
    [instB2, serviceB],
    [instA1, serviceA],
  ] as const) {
    assert.equal(layout.positions[instance.id].x, layout.positions[service.id].x, '实例与所属服务同列');
    assert.ok(layout.positions[instance.id].y > layout.positions[service.id].y, '实例在服务下方');
  }
  assert.ok(layout.positions[instB2.id].y > layout.positions[instB1.id].y, '多实例上下堆叠');
  assert.notEqual(layout.positions[instA1.id].x, layout.positions[instB1.id].x, '实例不混入其他服务列');
  assert.ok(layout.annotations.some((item) => item.text === '服务' && item.count === '3 服务 · 3 实例'));
});

test('显示图：服务实例折进服务卡，版式按合并后的卡片高度排列', () => {
  const host = node('h1', 'HostInventory');
  const container = node('ctr1', 'ContainerRuntime', { containerName: 'warp' });
  const serviceB = node('svc-b', 'ServiceEntity', { primaryRank: 1, instanceCount: 2 });
  const serviceA = node('svc-a', 'ServiceEntity', { primaryRank: 2, instanceCount: 1 });
  const instB1 = node('inst-b1', 'ServiceInstance', {
    endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 19090 }],
  });
  const instB2 = node('inst-b2', 'ServiceInstance', {
    endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 30092 }],
  });
  const instA1 = node('inst-a1', 'ServiceInstance', {
    endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 8080 }],
  });
  const source = graph(
    [host, container, serviceB, serviceA, instB1, instB2, instA1],
    [
      edge('h1', container.id, 'host_container_assoc'),
      edge(container.id, instB1.id, 'container_service_assoc'),
      edge(container.id, instB2.id, 'container_service_assoc'),
      edge(container.id, instA1.id, 'container_service_assoc'),
      edge(instB1.id, serviceB.id, 'service_instance_assoc'),
      edge(instB2.id, serviceB.id, 'service_instance_assoc'),
      edge(instA1.id, serviceA.id, 'service_instance_assoc'),
      edge('h1', serviceB.id, 'host_service_assoc'),
      edge('h1', serviceA.id, 'host_service_assoc'),
    ],
  );
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  assert.equal(
    display.nodes.filter((item) => item.objectKind === 'ServiceInstance').length,
    0,
    '实例不再单独上画布',
  );
  const foldedB = display.nodes.find((item) => item.id === serviceB.id);
  assert.ok(foldedB);
  assert.equal((foldedB.properties.instances as unknown[]).length, 2, '服务的实例折进 properties.instances');
  const foldedContainer = display.nodes.find((item) => item.id === container.id);
  assert.ok(foldedContainer);
  assert.equal(
    (foldedContainer.properties.instanceLabels as string[]).length,
    3,
    '容器保留里面的监听端点列表',
  );
  assert.ok(
    display.edges.some(
      (item) =>
        item.edgeKind === 'container_service_assoc' &&
        item.source === container.id &&
        item.target === serviceB.id,
    ),
    '容器 → 服务的关系改指向服务，版式连接不断',
  );

  const foldedA = display.nodes.find((item) => item.id === serviceA.id);
  assert.ok(foldedA);
  const mergedDims = nodeDims('ServiceEntity', foldedB.properties);
  const mergedDimsA = nodeDims('ServiceEntity', foldedA.properties);
  assert.ok(mergedDims.height > nodeDims('ServiceEntity').height, '合并后的服务卡更高');
  const layout = computeFocusLayout(display);
  assert.ok(layout);
  assert.ok(layout.positions[serviceB.id].x < layout.positions[serviceA.id].x, '主服务排前面');
  assert.equal(
    layout.positions[serviceB.id].y - mergedDims.height / 2,
    layout.positions[serviceA.id].y - mergedDimsA.height / 2,
    '服务卡顶部对齐（高度不同也不串行）',
  );
  assert.ok(layout.annotations.some((item) => item.text === '服务' && item.count === '2 服务 · 3 实例'));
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

test('显示图：完整主机图里服务全部上画布，不再有溢出卡', () => {
  const host = node('h1', 'HostInventory');
  const summary = node(`${PROCESS_SUMMARY_PREFIX}h1`, 'ProcessSummary', {
    totalProcesses: 10,
    totalPrograms: 1,
  });
  const nodes = [host, summary];
  const edges: HostProcessTopologyEdge[] = [edge('h1', summary.id, 'host_process_assoc')];
  // 一个没有端点的主服务 + 7 个对外监听服务：全部上画布，不因 TopN 被收起。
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
  const services = display.nodes.filter((item) => item.objectKind === 'ServiceEntity');
  assert.equal(services.length, 8, '8 个服务全部上画布');
  assert.ok(
    services.some((item) => item.id === 'service:primary'),
    '主服务在画布上',
  );
  assert.equal(
    services.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX)),
    undefined,
    '不再生成溢出占位卡',
  );
});

test('显示图：主服务优先排在宿主机服务前', () => {
  const host = node('h1', 'HostInventory');
  const nodes = [host];
  const edges: HostProcessTopologyEdge[] = [];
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
  const layout = computeFocusLayout(display);
  assert.ok(layout);
  const primaryPos = layout.positions['service:primary'];
  const primaryTop = primaryPos.y - nodeDims('ServiceEntity').height / 2;
  for (let index = 0; index < 7; index += 1) {
    const pos = layout.positions[`service:${index}`];
    const top = pos.y - nodeDims('ServiceEntity').height / 2;
    assert.ok(
      top > primaryTop || (top === primaryTop && pos.x > primaryPos.x),
      `service:${index} 排在主服务后`,
    );
  }
});

test('显示图：容器带入的服务与宿主机服务全部上画布（无溢出卡）', () => {
  const host = node('h1', 'HostInventory');
  const container = node('ctr1', 'ContainerRuntime', { containerName: 'compose' });
  const nodes = [host, container];
  const edges: HostProcessTopologyEdge[] = [edge('h1', container.id, 'host_container_assoc')];
  for (let index = 0; index < 7; index += 1) {
    const service = node(`ctr-svc:${index}`, 'ServiceEntity', {
      endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 7000 + index }],
    });
    const instance = node(`ctr-inst:${index}`, 'ServiceInstance', {
      endpoints: [{ protocol: 'tcp', address: '0.0.0.0', port: 7000 + index }],
    });
    nodes.push(service, instance);
    edges.push(
      edge(container.id, instance.id, 'container_service_assoc'),
      edge(instance.id, service.id, 'service_instance_assoc'),
      edge('h1', service.id, 'host_service_assoc'),
    );
  }
  for (let index = 0; index < 8; index += 1) {
    const service = node(`host-svc:${index}`, 'ServiceEntity', {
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
  const serviceNodes = display.nodes.filter(
    (item) => item.objectKind === 'ServiceEntity' && item.properties.collapsed !== true,
  );
  assert.equal(serviceNodes.length, 15, '7 个容器服务 + 8 个宿主机服务');
  assert.equal(
    display.nodes.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX)),
    undefined,
    '不再生成溢出占位卡',
  );
  const layout = computeFocusLayout(display);
  assert.ok(layout);
  assert.ok(
    layout.annotations.some((item) => item.text === '服务' && item.count === '15 服务 · 7 实例'),
    '栏标题服务数与实例数正确',
  );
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

test('显示图：宿主机服务全部上画布，不再收进溢出节点', () => {
  const source = hostStarGraph(2, 8);
  const display = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(display);
  const services = display.nodes.filter((item) => item.objectKind === 'ServiceEntity');
  assert.equal(services.length, 8);
  assert.equal(
    services.find((item) => item.id.startsWith(SERVICE_OVERFLOW_PREFIX)),
    undefined,
  );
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

test('显示图：运行时汇总卡不再上画布，也不铺开进程分组', () => {
  const source = hostStarGraph(3);
  const collapsed = buildDisplayGraph(source, new Set(), new Set(), new Set(), {}, {}, {}, {});
  assert.ok(collapsed);
  assert.equal(
    collapsed.nodes.filter((item) => item.objectKind === 'ProcessSummary').length,
    0,
    '运行时汇总卡应从画布移除',
  );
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
  assert.equal(
    expanded.nodes.filter((item) => item.objectKind === 'ProcessSummary').length,
    0,
  );
  assert.equal(expanded.nodes.filter((item) => item.objectKind === 'ProcessGroup').length, 0);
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

test('总览版式：主机按视口宽高比铺成网格，共享网段横铺在主机上方', () => {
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
  const hostNodes = display.nodes.filter((item) => item.objectKind === 'HostInventory');
  const hostXs = hostNodes
    .map((item) => layout.positions[item.id]?.x)
    .filter((value): value is number => typeof value === 'number');
  assert.ok(new Set(hostXs).size >= 3, '5 台主机在宽画布上应至少 3 列');
  const netNodes = display.nodes.filter((item) => item.objectKind === 'NetworkSegment');
  const netYs = netNodes
    .map((item) => layout.positions[item.id]?.y)
    .filter((value): value is number => typeof value === 'number');
  const hostHeight = nodeDims('HostInventory').height;
  const hostTops = hostNodes.map((item) => layout.positions[item.id].y - hostHeight / 2);
  assert.ok(Math.max(...netYs) < Math.min(...hostTops), '共享网段在主机网格上方');
  assert.ok(
    layout.annotations.some((item) => item.id === 'lane-overview-network' && item.text === '共享网络'),
    '仍有「共享网络」栏标题',
  );
});

test('总览版式：网段多时横铺成多列，不会拉成一根长竖列', () => {
  const hosts = ['a', 'b', 'c'].map((name) => node(`host-${name}`, 'HostInventory'));
  const segments = Array.from({ length: 16 }, (_, index) =>
    node(`net-${index}`, 'NetworkSegment', { cidr: `10.${index}.0.0/24` }),
  );
  const edges = [
    ...hosts.flatMap((host) =>
      segments.map((segment) => edge(host.id, segment.id, 'host_network_assoc')),
    ),
  ];
  const layout = computeOverviewLayout(graph([...hosts, ...segments], edges), 1.6, 1417);
  assert.ok(layout);
  const ys = new Set(segments.map((item) => layout.positions[item.id].y));
  const xs = new Set(segments.map((item) => layout.positions[item.id].x));
  assert.ok(xs.size >= 4, `16 个网段应横铺成多列（当前 ${xs.size} 列）`);
  assert.ok(ys.size <= 4, `16 个网段不应拉成 ${ys.size} 行竖排`);
});
