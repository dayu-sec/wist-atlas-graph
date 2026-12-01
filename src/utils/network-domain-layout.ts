import type { HostProcessTopologyGraph, HostProcessTopologyNode } from '../types/domain';
import type { GraphPoint } from './focus-layout';

/**
 * VPC 图里的主机节点是**小图标块**，不是主画布那种数据卡。
 *
 * 云/网络拓扑的经典做法（AWS VPC Resource Map、Azure Network Watcher）：
 * 容器只表达归属，节点只放「图标 + 名字 + 地址」，进程/服务明细放侧栏。
 * 一张 320×176 的数据卡套进子网框里，三层内边距叠起来就是大片空白。
 */
// 160 宽是为了让 `DEV-INT-WarpAxis-02` 这类主机名能显示全；112 会把它们全截成
// `DEV-INT-...`，同子网几台机就分不出来了。
export const NETWORK_DOMAIN_TILE = { width: 160, height: 76 } as const;

const TILE_GAP = 10;
const SEGMENT_HEADER = 28;
const SEGMENT_PAD = 12;
const SEGMENT_MIN_WIDTH = 320;
const SEGMENT_GAP = 14;
const DOMAIN_HEADER = 36;
const DOMAIN_PAD = 20;
const MAX_TILE_COLUMNS = 6;
const TILE_TARGET_ASPECT = 1.6;

/**
 * 一个容器框：VPC 是外层，子网是内层（竖排的「泳道」）。
 *
 * 坐标是**左上角 + 宽高**，与 `positions`（节点中心点）不是同一套约定。
 */
export type NetworkContainerBox = {
  id: string;
  objectKind: 'NetworkDomain' | 'NetworkSegment';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 这个容器里有几台主机（有卡片的）。 */
  hostCount: number;
};

/** 默认折叠的空子网，用于「N 个空子网」摘要。 */
export type EmptySegment = {
  id: string;
  label: string;
  cidr?: string;
};

export type NetworkDomainLayout = {
  /** 主机卡中心点；VPC/子网的节点中心点也在里面。 */
  positions: Record<string, GraphPoint>;
  containers: NetworkContainerBox[];
  /** 主机被摆进哪个子网框（多网卡只进一个，调用方可据此做提示）。 */
  segmentByHost: Record<string, string>;
  /** 没有卡片、默认被折叠的子网。 */
  emptySegments: EmptySegment[];
};

export type NetworkDomainLayoutOptions = {
  /** 默认 true：没有主机的子网不进图，只汇总在 `emptySegments` 里。 */
  hideEmptySegments?: boolean;
};

function compareNodes(left: HostProcessTopologyNode, right: HostProcessTopologyNode): number {
  return left.label.localeCompare(right.label, 'en') || left.id.localeCompare(right.id, 'en');
}

/** 图标块的网格列数：数量越多越宽，最多 6 列。 */
function tileColumns(count: number): number {
  if (count <= 1) return 1;
  return Math.min(
    MAX_TILE_COLUMNS,
    Math.max(1, Math.ceil(Math.sqrt(count * TILE_TARGET_ASPECT))),
  );
}

type RowPlan = {
  id: string;
  label: string;
  objectKind: 'NetworkSegment';
  hosts: HostProcessTopologyNode[];
  width: number;
  height: number;
  positions: Map<string, GraphPoint>;
};

function planRow(id: string, label: string, hosts: HostProcessTopologyNode[]): RowPlan {
  const columns = tileColumns(hosts.length);
  const rows = hosts.length > 0 ? Math.ceil(hosts.length / columns) : 0;
  const gridWidth =
    hosts.length > 0
      ? columns * NETWORK_DOMAIN_TILE.width + (columns - 1) * TILE_GAP
      : 0;
  const gridHeight =
    hosts.length > 0
      ? rows * NETWORK_DOMAIN_TILE.height + (rows - 1) * TILE_GAP
      : 0;

  const positions = new Map<string, GraphPoint>();
  hosts.forEach((host, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    positions.set(host.id, {
      x: SEGMENT_PAD + column * (NETWORK_DOMAIN_TILE.width + TILE_GAP) + NETWORK_DOMAIN_TILE.width / 2,
      y:
        SEGMENT_HEADER +
        SEGMENT_PAD +
        row * (NETWORK_DOMAIN_TILE.height + TILE_GAP) +
        NETWORK_DOMAIN_TILE.height / 2,
    });
  });

  return {
    id,
    label,
    objectKind: 'NetworkSegment',
    hosts,
    width: Math.max(SEGMENT_MIN_WIDTH, SEGMENT_PAD * 2 + gridWidth),
    height: SEGMENT_HEADER + SEGMENT_PAD * 2 + gridHeight,
    positions,
  };
}

/**
 * VPC 网络/设备图版式：外层 VPC 框，内层子网按**竖排泳道**排列，主机是小图标块。
 *
 * 为什么是单列泳道而不是多列网格：
 * - 子网之间是「并列的分段」，单列从上往下扫最符合阅读顺序；
 * - 多列网格必须用统一行高，一个子网有 9 台机就会把只有 1 台机的邻居撑出大片空白；
 * - 子网数量再多也只是纵向滚动，不会把 VPC 框拉成一张横竖都空的大画布。
 *
 * 空子网默认折叠（`hideEmptySegments`），宿主用 `emptySegments` 渲染「N 个空子网」摘要。
 * 没有子网归属的主机会进入一个「未归属子网」伪泳道，不丢节点。
 */
export function computeNetworkDomainLayout(
  graph: HostProcessTopologyGraph,
  options: NetworkDomainLayoutOptions = {},
): NetworkDomainLayout | null {
  const domains = graph.nodes.filter((node) => node.objectKind === 'NetworkDomain');
  if (domains.length !== 1) return null;
  const domain = domains[0];
  const hideEmptySegments = options.hideEmptySegments ?? true;

  const segments = graph.nodes
    .filter((node) => node.objectKind === 'NetworkSegment')
    .sort(compareNodes);
  const hosts = graph.nodes
    .filter((node) => node.objectKind === 'HostInventory')
    .sort(compareNodes);

  const segmentIds = new Set(segments.map((segment) => segment.id));
  const hostIds = new Set(hosts.map((host) => host.id));

  // 主机 → 子网：多网卡时固定取按 label 排序后的第一个子网（布局不能把一张卡放进两个框）。
  const candidatesByHost = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'host_network_assoc') continue;
    if (!hostIds.has(edge.source) || !segmentIds.has(edge.target)) continue;
    const candidates = candidatesByHost.get(edge.source) ?? [];
    candidates.push(edge.target);
    candidatesByHost.set(edge.source, candidates);
  }
  const segmentOrder = new Map(segments.map((segment, index) => [segment.id, index]));
  const segmentByHost = new Map<string, string>();
  for (const [hostId, candidates] of candidatesByHost) {
    const [first] = [...candidates].sort(
      (left, right) =>
        (segmentOrder.get(left) ?? Number.MAX_SAFE_INTEGER) -
        (segmentOrder.get(right) ?? Number.MAX_SAFE_INTEGER),
    );
    if (first) segmentByHost.set(hostId, first);
  }

  const rows: RowPlan[] = [];
  const emptySegments: EmptySegment[] = [];

  for (const segment of segments) {
    const rowHosts = hosts.filter((host) => segmentByHost.get(host.id) === segment.id);
    if (rowHosts.length === 0) {
      emptySegments.push({
        id: segment.id,
        label: segment.label,
        cidr:
          typeof segment.properties.cidr === 'string' ? segment.properties.cidr : undefined,
      });
      if (hideEmptySegments) continue;
    }
    rows.push(planRow(segment.id, segment.label, rowHosts));
  }

  // 没有子网归属的主机：进一个伪泳道，不丢节点。
  const assignedHostIds = new Set(segmentByHost.keys());
  const orphanHosts = hosts.filter((host) => !assignedHostIds.has(host.id));
  if (orphanHosts.length > 0) {
    rows.push(planRow('network-domain:unassigned', '未归属子网', orphanHosts));
  }

  const contentTop = DOMAIN_HEADER + DOMAIN_PAD;
  const maxRowWidth = rows.reduce((max, row) => Math.max(max, row.width), 0);
  const domainWidth = Math.max(SEGMENT_MIN_WIDTH + DOMAIN_PAD * 2, maxRowWidth + DOMAIN_PAD * 2);

  let cursorY = contentTop;
  for (const row of rows) {
    cursorY += row.height + SEGMENT_GAP;
  }
  const rowsHeight = rows.length > 0 ? cursorY - SEGMENT_GAP - contentTop : 0;
  const domainHeight = contentTop + rowsHeight + DOMAIN_PAD;

  const positions: Record<string, GraphPoint> = {};
  const containers: NetworkContainerBox[] = [];

  cursorY = contentTop;
  for (const row of rows) {
    const boxX = DOMAIN_PAD;
    const boxY = cursorY;
    cursorY += row.height + SEGMENT_GAP;

    containers.push({
      id: row.id,
      objectKind: row.objectKind,
      label: row.label,
      x: boxX,
      y: boxY,
      width: row.width,
      height: row.height,
      hostCount: row.hosts.length,
    });
    positions[row.id] = { x: boxX + row.width / 2, y: boxY + row.height / 2 };

    for (const [nodeId, point] of row.positions) {
      positions[nodeId] = { x: boxX + point.x, y: boxY + point.y };
    }
  }

  containers.unshift({
    id: domain.id,
    objectKind: 'NetworkDomain',
    label: domain.label,
    x: 0,
    y: 0,
    width: domainWidth,
    height: domainHeight,
    hostCount: hosts.length,
  });
  positions[domain.id] = { x: domainWidth / 2, y: domainHeight / 2 };

  // 与其它版式一致：以 (0,0) 为图心。
  const dx = -domainWidth / 2;
  const dy = -domainHeight / 2;
  for (const point of Object.values(positions)) {
    point.x += dx;
    point.y += dy;
  }
  for (const box of containers) {
    box.x += dx;
    box.y += dy;
  }

  return {
    positions,
    containers,
    segmentByHost: Object.fromEntries(segmentByHost),
    emptySegments,
  };
}
