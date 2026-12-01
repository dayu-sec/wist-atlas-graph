import type { HostProcessTopologyGraph, HostProcessTopologyNode } from '../types/domain';
import type { GraphPoint } from './focus-layout';
import { nodeDims } from './presentation';

/**
 * 一个容器框：VPC 是外层，子网是内层。
 *
 * 坐标是**左上角 + 宽高**（画矩形），与 `positions`（卡片中心点）不是同一套约定，
 * 调用方画框时别把它当中心点。
 */
export type NetworkContainerBox = {
  id: string;
  objectKind: 'NetworkDomain' | 'NetworkSegment';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 这个容器里有几台主机：卡片/框标题上的角标。 */
  hostCount: number;
};

export type NetworkDomainLayout = {
  /** 所有节点的中心点（主机、EIP、以及 VPC/子网的节点本身）。 */
  positions: Record<string, GraphPoint>;
  containers: NetworkContainerBox[];
  /**
   * 主机实际被摆进哪个子网框（node id）。多网卡主机只进一个框，
   * 其余归属由调用方画「穿框线」补上，别让第二条网卡归属凭空消失。
   */
  segmentByHost: Record<string, string>;
};

/** 主机网格：两张卡之间的间距。 */
const HOST_GAP_X = 24;
const HOST_GAP_Y = 24;
/** 子网框内边距与标题条高度。 */
const SEGMENT_PAD = 24;
const SEGMENT_HEADER = 40;
const SEGMENT_MIN_WIDTH = 320;
/** 子网框之间。 */
const SEGMENT_GAP_X = 40;
const SEGMENT_GAP_Y = 40;
/** VPC 框内边距与标题条高度。 */
const DOMAIN_PAD = 48;
const DOMAIN_HEADER = 48;
/** 子网里 EIP 那一列：与主机网格分开，避免卡片压在线上。 */
const EIP_COL_GAP = 32;
const EIP_GAP = 12;

function compareNodes(left: HostProcessTopologyNode, right: HostProcessTopologyNode): number {
  return left.label.localeCompare(right.label, 'en') || left.id.localeCompare(right.id, 'en');
}

/**
 * 按目标宽高比算网格列数。
 *
 * `cardAspect = 卡高 / 卡宽`：同样面积下，扁卡需要更多列才接近目标比例；
 * 这不是审美参数，是「别把 12 台机排成一列」的硬约束。
 */
function gridColumns(
  count: number,
  targetAspect: number,
  cardAspect: number,
  cap: number,
): number {
  if (count <= 1) return 1;
  // 与 `computeOverviewLayout` 同一口径：把画布宽高比夹在 1~2.6，避免极端值把
  // 网格算成一条很宽的空行。列数也要夹到 `count`：2 台机不该铺出 4 个空列。
  const aspect = Number.isFinite(targetAspect)
    ? Math.min(2.6, Math.max(1, targetAspect))
    : 1.6;
  const columns = Math.ceil(Math.sqrt(count * aspect * cardAspect));
  return Math.min(cap, count, Math.max(1, columns));
}

type BlockPlan = {
  width: number;
  height: number;
  /** 节点 id → 块内坐标中心点。 */
  positions: Map<string, GraphPoint>;
};

type BlockOptions = {
  padLeft: number;
  padTop: number;
  padRight: number;
  padBottom: number;
  minWidth: number;
  maxHostColumns: number;
  targetAspect: number;
};

/**
 * 一个块 = 一组主机 + 挂在它们右边的 EIP 列。
 *
 * 子网框和「未归属主机」区共用这一套：两者都是「主机网格 + 右侧出口列」，
 * 各写一遍必定漂（一个是框内坐标、一个是绝对坐标，最容易算错偏移）。
 */
function planBlock(
  hosts: HostProcessTopologyNode[],
  elasticIps: HostProcessTopologyNode[],
  options: BlockOptions,
): BlockPlan {
  const hostDims = nodeDims('HostInventory');
  const eipDims = nodeDims('ElasticIp');

  const columns = gridColumns(
    hosts.length,
    options.targetAspect,
    hostDims.height / hostDims.width,
    options.maxHostColumns,
  );
  const rows = hosts.length > 0 ? Math.ceil(hosts.length / columns) : 0;
  const gridWidth =
    hosts.length > 0 ? columns * hostDims.width + (columns - 1) * HOST_GAP_X : 0;
  const gridHeight = hosts.length > 0 ? rows * hostDims.height + (rows - 1) * HOST_GAP_Y : 0;
  const eipHeight =
    elasticIps.length > 0
      ? elasticIps.length * eipDims.height + (elasticIps.length - 1) * EIP_GAP
      : 0;

  const eipWidth = elasticIps.length > 0 ? eipDims.width : 0;
  const eipGap = elasticIps.length > 0 && hosts.length > 0 ? EIP_COL_GAP : 0;
  const contentWidth = gridWidth + eipGap + eipWidth;
  const contentHeight = Math.max(gridHeight, eipHeight);

  const width = Math.max(options.minWidth, options.padLeft + contentWidth + options.padRight);
  const height = options.padTop + contentHeight + options.padBottom;

  const positions = new Map<string, GraphPoint>();
  hosts.forEach((host, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    positions.set(host.id, {
      x:
        options.padLeft +
        column * (hostDims.width + HOST_GAP_X) +
        hostDims.width / 2,
      y:
        options.padTop +
        row * (hostDims.height + HOST_GAP_Y) +
        hostDims.height / 2,
    });
  });

  const eipX = options.padLeft + gridWidth + eipGap + eipDims.width / 2;
  elasticIps.forEach((ip, index) => {
    positions.set(ip.id, {
      x: eipX,
      y: options.padTop + index * (eipDims.height + EIP_GAP) + eipDims.height / 2,
    });
  });

  return { width, height, positions };
}

/**
 * VPC 网络/设备图版式：外层 VPC 框，内层若干子网框，子网里排主机卡，EIP 挂在右侧。
 *
 * 只认一张 VPC（这张图的主题就是一个地址空间）；没有域或多于一个域时返回 `null`，
 * 交给调用方的兜底版式 —— 不要用这张图的规则去解一张多 VPC 的图。
 *
 * 多网卡主机在布局上只能落进一个框：固定取**按 label 排序后的第一个子网**。跨框的
 * 关联边仍然保留，视觉上表现为一条穿框线 —— 这比把同一台机画两次诚实。
 */
export function computeNetworkDomainLayout(
  graph: HostProcessTopologyGraph,
  targetAspect = 1.6,
): NetworkDomainLayout | null {
  const domains = graph.nodes.filter((node) => node.objectKind === 'NetworkDomain');
  if (domains.length !== 1) return null;
  const domain = domains[0];

  const segments = graph.nodes
    .filter((node) => node.objectKind === 'NetworkSegment')
    .sort(compareNodes);
  const hosts = graph.nodes
    .filter((node) => node.objectKind === 'HostInventory')
    .sort(compareNodes);
  const elasticIps = graph.nodes
    .filter((node) => node.objectKind === 'ElasticIp')
    .sort(compareNodes);

  const segmentIds = new Set(segments.map((segment) => segment.id));
  const hostIds = new Set(hosts.map((host) => host.id));

  // 主机 → 子网：多网卡时固定取字典序最小的子网（布局不能把一张卡放进两个框）。
  const candidatesByHost = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'host_network_assoc') continue;
    if (!hostIds.has(edge.source) || !segmentIds.has(edge.target)) continue;
    const candidates = candidatesByHost.get(edge.source) ?? [];
    candidates.push(edge.target);
    candidatesByHost.set(edge.source, candidates);
  }
  // 段的顺序就是渲染顺序（上面按 label 排过）；多网卡主机落进排序最靠前的那个段。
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

  // EIP → 主机（后端保证绑定目标可解析；解析不到的主机走「未归属」区）。
  const hostByElasticIp = new Map<string, string>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'eip_host_assoc') continue;
    if (!hostByElasticIp.has(edge.source)) hostByElasticIp.set(edge.source, edge.target);
  }

  const plans = segments.map((segment) => {
    const segmentHosts = hosts.filter((host) => segmentByHost.get(host.id) === segment.id);
    const segmentHostIds = new Set(segmentHosts.map((host) => host.id));
    const segmentEips = elasticIps.filter((ip) => {
      const hostId = hostByElasticIp.get(ip.id);
      return hostId !== undefined && segmentHostIds.has(hostId);
    });
    return {
      segment,
      hosts: segmentHosts,
      plan: planBlock(segmentHosts, segmentEips, {
        padLeft: SEGMENT_PAD,
        padTop: SEGMENT_HEADER + SEGMENT_PAD,
        padRight: SEGMENT_PAD,
        padBottom: SEGMENT_PAD,
        minWidth: SEGMENT_MIN_WIDTH,
        maxHostColumns: 3,
        targetAspect,
      }),
    };
  });

  const orphanHosts = hosts.filter((host) => !segmentByHost.has(host.id));
  const assignedEipIds = new Set(
    elasticIps
      .filter((ip) => {
        const hostId = hostByElasticIp.get(ip.id);
        return hostId !== undefined && segmentByHost.has(hostId);
      })
      .map((ip) => ip.id),
  );
  const orphanEips = elasticIps.filter((ip) => !assignedEipIds.has(ip.id));
  const orphanPlan = planBlock(orphanHosts, orphanEips, {
    padLeft: 0,
    padTop: 0,
    padRight: 0,
    padBottom: 0,
    minWidth: 0,
    maxHostColumns: 4,
    targetAspect,
  });
  const hasOrphans = orphanHosts.length + orphanEips.length > 0;

  const cellWidth = plans.length > 0 ? Math.max(...plans.map((item) => item.plan.width)) : 0;
  const cellHeight = plans.length > 0 ? Math.max(...plans.map((item) => item.plan.height)) : 0;
  const segmentColumns =
    plans.length > 0
      ? gridColumns(plans.length, targetAspect, cellHeight / cellWidth, 3)
      : 0;
  const segmentRows = plans.length > 0 ? Math.ceil(plans.length / segmentColumns) : 0;
  const segmentContentWidth =
    plans.length > 0
      ? segmentColumns * cellWidth + (segmentColumns - 1) * SEGMENT_GAP_X
      : 0;
  const segmentContentHeight =
    plans.length > 0 ? segmentRows * cellHeight + (segmentRows - 1) * SEGMENT_GAP_Y : 0;

  const contentTop = DOMAIN_HEADER + DOMAIN_PAD;
  const orphanGap = plans.length > 0 && hasOrphans ? SEGMENT_GAP_Y : 0;
  const orphanTop = contentTop + segmentContentHeight + orphanGap;
  const contentWidth = Math.max(segmentContentWidth, orphanPlan.width);
  const contentHeight =
    segmentContentHeight + orphanGap + (hasOrphans ? orphanPlan.height : 0);

  const domainWidth = DOMAIN_PAD * 2 + contentWidth;
  const domainHeight = contentTop + contentHeight + DOMAIN_PAD;

  const positions: Record<string, GraphPoint> = {};
  const containers: NetworkContainerBox[] = [];

  plans.forEach((item, index) => {
    const column = index % segmentColumns;
    const row = Math.floor(index / segmentColumns);
    const boxX =
      DOMAIN_PAD +
      column * (cellWidth + SEGMENT_GAP_X) +
      (cellWidth - item.plan.width) / 2;
    const boxY =
      contentTop +
      row * (cellHeight + SEGMENT_GAP_Y) +
      (cellHeight - item.plan.height) / 2;

    containers.push({
      id: item.segment.id,
      objectKind: 'NetworkSegment',
      label: item.segment.label,
      x: boxX,
      y: boxY,
      width: item.plan.width,
      height: item.plan.height,
      hostCount: item.hosts.length,
    });
    positions[item.segment.id] = {
      x: boxX + item.plan.width / 2,
      y: boxY + item.plan.height / 2,
    };

    for (const [nodeId, point] of item.plan.positions) {
      positions[nodeId] = { x: boxX + point.x, y: boxY + point.y };
    }
  });

  for (const [nodeId, point] of orphanPlan.positions) {
    positions[nodeId] = { x: DOMAIN_PAD + point.x, y: orphanTop + point.y };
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

  // 居中：与其它版式一致，以 (0,0) 为图心，画布缩放/聚焦不用再找偏移。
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

  return { positions, containers, segmentByHost: Object.fromEntries(segmentByHost) };
}
