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
// 高 96 要容得下标题 + 地址 + EIP 行 + WanIP 行 + 多网卡行，少一行就会裁掉公网地址。
export const NETWORK_DOMAIN_TILE = { width: 160, height: 96 } as const;

const TILE_GAP = 10;
const SEGMENT_HEADER = 28;
const SEGMENT_PAD = 12;
const SEGMENT_MIN_WIDTH = 320;
const SEGMENT_GAP = 14;
const DOMAIN_HEADER = 36;
const DOMAIN_PAD = 20;
/** 多 VPC 图里两个 VPC 框之间的间距（同列纵向）。 */
const DOMAIN_GAP = 24;
/** 多列排布时两列之间的间距。 */
const DOMAIN_COLUMN_GAP = 28;
/** 目标画布宽高比：接近常见视口，不用缩得很小就能一眼看完。 */
const DOMAIN_TARGET_ASPECT = 1.6;
/** 泳道装箱的目标比例：单个 VPC 内部也尽量不拉成长条。 */
const ROW_TARGET_ASPECT = 1.4;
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
 *
 * **多 VPC**：一张图里可以有多个 `NetworkDomain`（全视角）。子网靠
 * `network_domain_assoc` 边归属到各自的 VPC，每个 VPC 一块，用经典的
 * 固定矩形 2D 装箱（MaxRects + bottom-left，宽度搜索到目标宽高比）排到画布上；
 * 单 VPC 的图可以不带这类边 —— 那时整张图的子网都算它的（保持旧行为）。
 */
export function computeNetworkDomainLayout(
  graph: HostProcessTopologyGraph,
  options: NetworkDomainLayoutOptions = {},
): NetworkDomainLayout | null {
  const domains = graph.nodes
    .filter((node) => node.objectKind === 'NetworkDomain')
    .sort(compareNodes);
  if (domains.length === 0) return null;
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

  // 子网 → VPC：多 VPC 图靠归属边；没有归属边的单 VPC 图整张算一个域。
  const domainIds = new Set(domains.map((domain) => domain.id));
  const domainBySegment = new Map<string, string>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'network_domain_assoc') continue;
    if (!domainIds.has(edge.target) || !segmentIds.has(edge.source)) continue;
    domainBySegment.set(edge.source, edge.target);
  }
  const soleDomainId = domains.length === 1 ? domains[0].id : null;
  const domainOf = (segmentId: string): string | null =>
    domainBySegment.get(segmentId) ?? soleDomainId;

  // 主机跟着它的泳道归到 VPC；连不到任何 VPC 的落在第一块，不丢节点。
  const hostsByDomain = new Map<string, HostProcessTopologyNode[]>(
    domains.map((domain) => [domain.id, []]),
  );
  const orphanHosts: HostProcessTopologyNode[] = [];
  for (const host of hosts) {
    const segmentId = segmentByHost.get(host.id);
    const owner = segmentId ? domainOf(segmentId) : null;
    if (owner && hostsByDomain.has(owner)) hostsByDomain.get(owner)?.push(host);
    else orphanHosts.push(host);
  }

  // 每个 VPC 一块。**按列装箱**而不是单列往下排：单列会变成一条又高又窄的带子，
  // 屏幕上大半宽度空着，整张图被迫缩到看不清（现场 5 个域、12+3+3+2+1 台机就是这样）。
  const blocks = domains.map((domain, index) =>
    layoutDomainBlock({
      domain,
      segments: segments.filter((segment) => domainOf(segment.id) === domain.id),
      hosts: hostsByDomain.get(domain.id) ?? [],
      // 未归属主机只进第一块，免得同一台机在几张图里重复出现。
      orphanHosts: index === 0 ? orphanHosts : [],
      segmentByHost,
      hideEmptySegments,
    }),
  );

  const positions: Record<string, GraphPoint> = {};
  const containers: NetworkContainerBox[] = [];
  const emptySegments: EmptySegment[] = [];
  for (const placement of packDomainBlocks(blocks)) {
    const { block, x: dx, y: dy } = placement;
    for (const [id, point] of Object.entries(block.positions)) {
      positions[id] = { x: point.x + dx, y: point.y + dy };
    }
    for (const box of block.containers) {
      containers.push({ ...box, x: box.x + dx, y: box.y + dy });
    }
    emptySegments.push(...block.emptySegments);
  }

  // 与其它版式一致：以整张图的包围盒中心为 (0,0)。
  const minX = Math.min(...containers.map((box) => box.x));
  const maxX = Math.max(...containers.map((box) => box.x + box.width));
  const minY = Math.min(...containers.map((box) => box.y));
  const maxY = Math.max(...containers.map((box) => box.y + box.height));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  for (const point of Object.values(positions)) {
    point.x -= centerX;
    point.y -= centerY;
  }
  for (const box of containers) {
    box.x -= centerX;
    box.y -= centerY;
  }

  return {
    positions,
    containers,
    segmentByHost: Object.fromEntries(segmentByHost),
    emptySegments,
  };
}

type DomainBlock = {
  width: number;
  height: number;
  positions: Record<string, GraphPoint>;
  containers: NetworkContainerBox[];
  emptySegments: EmptySegment[];
};

/**
 * 多 VPC 的经典固定矩形 2D 装箱：MaxRects + bottom-left 选位。
 *
 * 为什么不再用「按列贪心」：VPC 块尺寸差异很大（3 子网 11 主机 vs 1 子网 1 主机），
 * 单纯塞进最矮列会留下大片空洞、列宽不齐。这里用经典 MaxRects：
 * - 按高/宽降序逐块放（FFDH 思路）；
 * - 选位用 BSSF（剩余短边最小），比 bottom-left 更能避免「先把右侧竖列填满、
 *   底部只剩一截」的局部最优；
 * - 候选画布宽度与高度都设上限搜索，每次装箱结束后用目标宽高比 + 面积利用率打分。
 * 无界高度会让 BSSF 退化成只看横向剩余，所以必须有界。
 * - 用 MaxRects 的 split/prune 维护剩余矩形。
 */
function packDomainBlocks(blocks: DomainBlock[]): Array<{ block: DomainBlock; x: number; y: number }> {
  if (blocks.length === 0) return [];
  if (blocks.length === 1) return [{ block: blocks[0], x: 0, y: 0 }];

  // FFDH 的经典排序：高的先放；同高按宽，仍同则保持输入（名称）顺序。
  const ordered = blocks
    .map((block, index) => ({ block, index }))
    .sort(
      (left, right) =>
        right.block.height - left.block.height ||
        right.block.width - left.block.width ||
        left.index - right.index,
    )
    .map((item) => item.block);

  const gapX = DOMAIN_COLUMN_GAP;
  const gapY = DOMAIN_GAP;
  const totalArea = ordered.reduce(
    (sum, block) => sum + block.width * block.height,
    0,
  );
  const maxItemWidth = Math.max(...ordered.map((block) => block.width));
  const totalWidth =
    ordered.reduce((sum, block) => sum + block.width + gapX, -gapX);
  const pitchArea = ordered.reduce(
    (sum, block) => sum + (block.width + gapX) * (block.height + gapY),
    0,
  );
  const maxItemHeight = Math.max(...ordered.map((block) => block.height));

  const candidateWidths = new Set<number>();
  const addWidth = (value: number) => {
    const width = Math.round(value);
    if (width >= maxItemWidth && width <= totalWidth) candidateWidths.add(width);
  };
  addWidth(maxItemWidth);
  addWidth(totalWidth);
  addWidth(Math.sqrt(pitchArea * DOMAIN_TARGET_ASPECT));
  const span = Math.max(0, totalWidth - maxItemWidth);
  for (let index = 1; index < 48; index += 1) {
    addWidth(maxItemWidth + (span * index) / 48);
  }

  let best: {
    placements: Array<{ block: DomainBlock; x: number; y: number }>;
    score: number;
  } | null = null;
  for (const width of candidateWidths) {
    const baseHeight = Math.max(
      maxItemHeight,
      Math.round(width / DOMAIN_TARGET_ASPECT),
    );
    const candidateHeights = new Set<number>();
    for (const offset of [-2, -1, 0, 1, 2]) {
      const height = Math.max(maxItemHeight, baseHeight + offset * gapY);
      candidateHeights.add(height);
    }
    candidateHeights.add(
      Math.max(maxItemHeight, Math.round(Math.sqrt(pitchArea / DOMAIN_TARGET_ASPECT))),
    );
    for (const height of candidateHeights) {
      const placements = packRectsMaxRects(
        ordered,
        width + gapX,
        height + gapY,
        gapX,
        gapY,
      );
      if (!placements) continue;
      const maxX = Math.max(
        ...placements.map((item) => item.x + item.block.width),
      );
      const maxY = Math.max(
        ...placements.map((item) => item.y + item.block.height),
      );
      if (maxX <= 0 || maxY <= 0) continue;
      const occupancy = totalArea / (maxX * maxY);
      const aspect = maxX / maxY;
      const score =
        Math.abs(Math.log(aspect / DOMAIN_TARGET_ASPECT)) +
        (1 - Math.min(1, occupancy)) * 0.4;
      if (!best || score < best.score) {
        best = { placements, score };
      }
    }
  }

  if (best) return best.placements;
  // 理论上不会落到这里；保留确定性兜底：按单列排开。
  let cursorY = 0;
  return ordered.map((block) => {
    const placement = { block, x: 0, y: cursorY };
    cursorY += block.height + gapY;
    return placement;
  });
}

type PackFreeRect = { x: number; y: number; width: number; height: number };

function rectsIntersect(left: PackFreeRect, right: PackFreeRect): boolean {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function pruneFreeRects(rects: PackFreeRect[]): PackFreeRect[] {
  const eps = 1e-6;
  const kept: PackFreeRect[] = [];
  for (let index = 0; index < rects.length; index += 1) {
    const a = rects[index];
    let contained = false;
    for (let other = 0; other < rects.length; other += 1) {
      if (other === index) continue;
      const b = rects[other];
      const inside =
        a.x >= b.x - eps &&
        a.y >= b.y - eps &&
        a.x + a.width <= b.x + b.width + eps &&
        a.y + a.height <= b.y + b.height + eps;
      if (!inside) continue;
      const same =
        Math.abs(a.x - b.x) < eps &&
        Math.abs(a.y - b.y) < eps &&
        Math.abs(a.width - b.width) < eps &&
        Math.abs(a.height - b.height) < eps;
      if (!same || other < index) {
        contained = true;
        break;
      }
    }
    if (!contained) kept.push(a);
  }
  return kept;
}

/** 单次固定箱尺寸下的 MaxRects（BSSF 选位）+ 间隙膨胀。 */
function packRectsMaxRects(
  blocks: DomainBlock[],
  binWidth: number,
  binHeight: number,
  gapX: number,
  gapY: number,
): Array<{ block: DomainBlock; x: number; y: number }> | null {
  let free: PackFreeRect[] = [
    { x: 0, y: 0, width: binWidth, height: binHeight },
  ];
  const placements: Array<{ block: DomainBlock; x: number; y: number }> =
    [];

  for (const block of blocks) {
    const pitchWidth = block.width + gapX;
    const pitchHeight = block.height + gapY;
    let bestIndex = -1;
    let bestX = Number.POSITIVE_INFINITY;
    let bestY = Number.POSITIVE_INFINITY;
    let bestShort = Number.POSITIVE_INFINITY;
    let bestLong = Number.POSITIVE_INFINITY;
    for (let index = 0; index < free.length; index += 1) {
      const rect = free[index];
      if (rect.width + 1e-6 < pitchWidth || rect.height + 1e-6 < pitchHeight) {
        continue;
      }
      const leftoverWidth = rect.width - pitchWidth;
      const leftoverHeight = rect.height - pitchHeight;
      const short = Math.min(leftoverWidth, leftoverHeight);
      const long = Math.max(leftoverWidth, leftoverHeight);
      // BSSF（best short side fit）：先让剩余短边最小；
      // 仍相等时再比长边、靠上、靠左，保证结果确定。
      if (
        short < bestShort - 1e-6 ||
        (Math.abs(short - bestShort) <= 1e-6 &&
          (long < bestLong - 1e-6 ||
            (Math.abs(long - bestLong) <= 1e-6 &&
              (rect.y < bestY - 1e-6 ||
                (Math.abs(rect.y - bestY) <= 1e-6 && rect.x < bestX - 1e-6)))))
      ) {
        bestIndex = index;
        bestX = rect.x;
        bestY = rect.y;
        bestShort = short;
        bestLong = long;
      }
    }
    if (bestIndex < 0) return null;

    const x = bestX;
    const y = bestY;
    placements.push({ block, x, y });
    const used: PackFreeRect = {
      x,
      y,
      width: pitchWidth,
      height: pitchHeight,
    };
    const next: PackFreeRect[] = [];
    for (const rect of free) {
      if (!rectsIntersect(rect, used)) {
        next.push(rect);
        continue;
      }
      if (used.x > rect.x + 1e-6) {
        next.push({
          x: rect.x,
          y: rect.y,
          width: used.x - rect.x,
          height: rect.height,
        });
      }
      if (used.x + used.width < rect.x + rect.width - 1e-6) {
        next.push({
          x: used.x + used.width,
          y: rect.y,
          width: rect.x + rect.width - (used.x + used.width),
          height: rect.height,
        });
      }
      if (used.y > rect.y + 1e-6) {
        next.push({
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: used.y - rect.y,
        });
      }
      if (used.y + used.height < rect.y + rect.height - 1e-6) {
        next.push({
          x: rect.x,
          y: used.y + used.height,
          width: rect.width,
          height: rect.y + rect.height - (used.y + used.height),
        });
      }
    }
    free = pruneFreeRects(next);
  }
  return placements;
}

/**
 * 按列装箱：每块放进当前最矮的一列，再按「列数 → 画布宽高比」挑最接近目标的那种。
 *
 * 列宽不统一（VPC 框有宽有窄、泳道也不一样长），所以不能按行对齐 —— 逐列堆叠、
 * 每列内部居中，既保住顺序也不留大洞。只试到 `maxColumns`，再多就成横条了。
 */
function packColumns<T extends { width: number; height: number }>(
  items: T[],
  gap: number,
  columnGap: number,
  targetAspect: number,
  maxColumns: number,
): T[][] {
  if (items.length <= 1) return [items];

  let best = [items];
  let bestScore = Number.POSITIVE_INFINITY;
  for (let count = 1; count <= Math.min(items.length, maxColumns); count += 1) {
    const buckets: T[][] = Array.from({ length: count }, () => []);
    const heights = new Array<number>(count).fill(0);
    for (const item of items) {
      let target = 0;
      for (let index = 1; index < count; index += 1) {
        if (heights[index] < heights[target]) target = index;
      }
      buckets[target].push(item);
      heights[target] += item.height + gap;
    }
    const filled = buckets.filter((bucket) => bucket.length > 0);
    const widths = filled.map((bucket) => Math.max(...bucket.map((item) => item.width)));
    const columnWidth =
      widths.reduce((sum, width) => sum + width, 0) + columnGap * (filled.length - 1);
    const columnHeight = Math.max(...heights);
    // 用对数距离：宽扁和窄高同样「偏」，不会被某一侧的数目级带偏。
    const score = Math.abs(Math.log(columnWidth / columnHeight / targetAspect));
    if (score < bestScore) {
      bestScore = score;
      best = filled;
    }
  }
  return best;
}

/** 一个 VPC 框：外层框 + 子网泳道 + 主机图标块，坐标以框左上角为原点。 */
function layoutDomainBlock({
  domain,
  segments,
  hosts,
  orphanHosts,
  segmentByHost,
  hideEmptySegments,
}: {
  domain: HostProcessTopologyNode;
  segments: HostProcessTopologyNode[];
  hosts: HostProcessTopologyNode[];
  orphanHosts: HostProcessTopologyNode[];
  segmentByHost: Map<string, string>;
  hideEmptySegments: boolean;
}): DomainBlock {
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

  if (orphanHosts.length > 0) {
    rows.push(planRow('network-domain:unassigned', '未归属子网', orphanHosts));
  }

  const contentTop = DOMAIN_HEADER + DOMAIN_PAD;
  // 泳道也装箱：`default` 兜底域常有十几个「一条泳道一台机」，单列会把 VPC 框拉成
  // 1700px 高的长条，整张图只能缩到看不清。只有两条泳道时仍然是一列。
  const rowColumns = packColumns(rows, SEGMENT_GAP, SEGMENT_GAP, ROW_TARGET_ASPECT, 3);
  const columnWidths = rowColumns.map((column) =>
    Math.max(...column.map((row) => row.width)),
  );
  const rowsWidth =
    columnWidths.length > 0
      ? columnWidths.reduce((sum, width) => sum + width, 0) +
        SEGMENT_GAP * (columnWidths.length - 1)
      : 0;
  const width = Math.max(SEGMENT_MIN_WIDTH + DOMAIN_PAD * 2, rowsWidth + DOMAIN_PAD * 2);
  const rowsHeight = Math.max(
    0,
    ...rowColumns.map(
      (column) =>
        column.reduce((sum, row) => sum + row.height + SEGMENT_GAP, 0) - SEGMENT_GAP,
    ),
  );
  const height = contentTop + rowsHeight + DOMAIN_PAD;

  const positions: Record<string, GraphPoint> = {};
  const containers: NetworkContainerBox[] = [];

  let cursorX = DOMAIN_PAD;
  for (const [columnIndex, column] of rowColumns.entries()) {
    let cursorY = contentTop;
    for (const row of column) {
      const boxX = cursorX;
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
    cursorX += columnWidths[columnIndex] + SEGMENT_GAP;
  }

  containers.unshift({
    id: domain.id,
    objectKind: 'NetworkDomain',
    label: domain.label,
    x: 0,
    y: 0,
    width,
    height,
    hostCount: hosts.length + orphanHosts.length,
  });
  positions[domain.id] = { x: width / 2, y: height / 2 };

  return { width, height, positions, containers, emptySegments };
}
