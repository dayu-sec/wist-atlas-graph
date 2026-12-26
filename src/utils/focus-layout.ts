import type { HostProcessTopologyGraph, HostProcessTopologyNode } from '../types/domain';
import { foldedServiceInstances, nodeDims } from './presentation';

export type GraphPoint = { x: number; y: number };

export type LaneAnnotation = {
  id: string;
  x: number;
  y: number;
  /** 栏宽：给栏标题画一条与卡片同宽的细线，构图才有「分栏」而不是漂浮的标签。 */
  width: number;
  text: string;
  count: string;
};

/** 非图节点的信息卡（如主机暴露面），按 layout 坐标渲染在画布上。 */
export type InfoBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FocusLayout = {
  positions: Record<string, GraphPoint>;
  annotations: LaneAnnotation[];
  infoBoxes?: InfoBox[];
};

/**
 * 焦点版式的叶子数上限。
 *
 * 它现在是**防呆**用的（避免把几百个节点硬套进三栏），不再是版式质量的门槛 ——
 * 数量由网格消化。服务全部上画布后，一台主机 40~60 个服务 + 几十个容器是常态，
 * 卡在 64 会让大主机直接退回 dagre 的一列竖排。
 */
const FOCUS_LEAF_LIMIT = 512;
const LANE_GAP = 132;
/** 总览网格里两张主机卡之间留多少。 */
const OVERVIEW_HOST_GAP = 32;
const OVERVIEW_SEGMENT_GAP = 14;
const CARD_GAP = 16;
/** 同一带内相邻分区/卡列之间的横向间距。 */
const SECTION_GAP = 32;
/** 相邻两条卡带之间的纵向间距。 */
const BAND_GAP = 44;
/** 分区标题相对卡片顶边的高度（与画布标题渲染偏移保持一致）。 */
const LANE_HEADER = 36;
/** 「暴露面」信息卡的最小宽度：监听 / 可达两列再窄就挤成一团了。 */
const EXPOSURE_MIN_WIDTH = 320;
/** 没有任何卡片带可对齐时（只有主机卡）暴露面信息卡的默认宽度。 */
const EXPOSURE_DEFAULT_WIDTH = 720;

/**
 * 「聚焦视图」布局：一台主机 + 一圈直连对象。
 *
 * 旧版把主机摆在正中、两侧排卡，再用连线把关系画出来；节点一多（一台 k8s 节点
 * 动辄 20+ 容器、20+ 服务）连线就变成了一张蛛网，字号还被压到看不清。
 * 现在不画连线，按**从上到下的看板**排：
 *
 *     ① 主机 + 网络接口
 *     ② 容器（横向网格）
 *     ③ 运行时 + 服务（横向网格）
 *
 * 每一带都是左对齐的卡片网格 —— 分组本身就是阅读结构，不再需要线。
 */
export function computeFocusLayout(
  graph: HostProcessTopologyGraph,
  /** 可用宽度（px）。给了就把卡片网格列数收在宽度内，不在横向撑爆页面。 */
  maxWidth?: number,
  /** 主机暴露面信息卡的高度（px）；null / undefined 不放这张卡。 */
  exposureHeight?: number | null,
): FocusLayout | null {
  // 服务焦点图有自己的版式（服务居中，主机在左），先让给它。
  if (isServiceFocusGraph(graph)) return null;

  const hosts = graph.nodes.filter((node) => node.objectKind === 'HostInventory');
  if (hosts.length !== 1) return null;

  const host = hosts[0];
  const leaves = graph.nodes.filter((node) => node.id !== host.id);
  if (leaves.length === 0) return null;
  const hostServicesOnly =
    leaves.every((node) => node.objectKind === 'ServiceEntity') &&
    graph.edges.every((edge) => edge.edgeKind === 'host_service_assoc');
  if (hostServicesOnly) return computeHostServicesLayout(host, leaves, maxWidth);
  if (leaves.length > FOCUS_LEAF_LIMIT) return null;

  const degree = new Map<string, number>();
  const attachedToHost = new Set<string>();
  for (const edge of graph.edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    if (edge.source === host.id) attachedToHost.add(edge.target);
    if (edge.target === host.id) attachedToHost.add(edge.source);
  }

  const containers = leaves
    .filter((node) => node.objectKind === 'ContainerRuntime')
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  const segments = leaves
    .filter((node) => node.objectKind === 'NetworkSegment')
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  const right = leaves.filter(
    (node) => node.objectKind !== 'NetworkSegment' && node.objectKind !== 'ContainerRuntime',
  );

  // 「还是这颗星的内部结构」的判定：
  // 一层：直接挂在主机上（度数 ≤ 1）；容器、服务是有自己的叶子的，单独放行。
  // 两层以内：宿主 → 容器 / 服务 → 服务实例；三层：实例 → 监听进程。
  // 展开后的进程树（汇总 → 分组 → 进程）不在其中 —— 那种层数交给 dagre。
  const reachable = reachableWithinHostStar(graph, host.id);
  const isStar = leaves.every((node) => {
    if (attachedToHost.has(node.id) && (degree.get(node.id) ?? 0) <= 1) return true;
    if (
      attachedToHost.has(node.id) &&
      (node.objectKind === 'ContainerRuntime' || node.objectKind === 'ServiceEntity')
    ) {
      return true;
    }
    return reachable.has(node.id);
  });
  if (!isStar) return null;

  const positions: Record<string, GraphPoint> = {};
  const annotations: LaneAnnotation[] = [];
  const infoBoxes: InfoBox[] = [];

  const hostBand = placeHostBand(
    host,
    segments,
    positions,
    annotations,
    maxWidth,
    infoBoxes,
    exposureHeight,
  );
  // 整张图最宽那条卡带的右边界（不含暴露面信息卡）：信息卡要收到这条边上，
  // 不能独自撑满可用宽度，否则上下卡带右边会空出一竖条。
  let contentRight = hostBand.width;
  let cursorY = hostBand.height + BAND_GAP;

  if (containers.length > 0) {
    const dims = nodeDims('ContainerRuntime');
    const columns = Math.min(
      gridColumns(containers.length, 8, 4),
      columnsFitWidth(dims.width, maxWidth),
    );
    const box = placeGrid(containers, dims, columns, 0, cursorY, positions);
    contentRight = Math.max(contentRight, box.width);
    annotations.push({
      id: 'lane-containers',
      x: 0,
      y: cursorY - LANE_HEADER,
      width: box.width,
      text: '容器',
      count: String(containers.length),
    });
    cursorY += box.height + BAND_GAP;
  }

  if (right.length > 0) {
    const summary = right.find((node) => node.objectKind === 'ProcessSummary');
    const nonSummary = right.filter((node) => node !== summary);
    const services = nonSummary
      .filter((node) => node.objectKind === 'ServiceEntity')
      .sort((left, right) => {
        // 溢出 / 收起占位卡永远排最后：它不是一个服务，不能按名字插进服务卡中间。
        const leftCollapsed = left.properties.collapsed === true;
        const rightCollapsed = right.properties.collapsed === true;
        if (leftCollapsed !== rightCollapsed) return leftCollapsed ? 1 : -1;
        const leftRank = Number(left.properties.primaryRank ?? 0);
        const rightRank = Number(right.properties.primaryRank ?? 0);
        if (leftRank > 0 || rightRank > 0) {
          if (leftRank === 0) return 1;
          if (rightRank === 0) return -1;
          if (leftRank !== rightRank) return leftRank - rightRank;
        }
        return left.label.localeCompare(right.label, 'en');
      });
    const serviceIds = new Set(services.map((node) => node.id));
    const instancesByService = new Map<string, HostProcessTopologyNode[]>();
    const orphanInstances: HostProcessTopologyNode[] = [];
    for (const node of nonSummary) {
      if (node.objectKind !== 'ServiceInstance') continue;
      const edge = graph.edges.find(
        (item) =>
          item.edgeKind === 'service_instance_assoc' &&
          item.source === node.id &&
          serviceIds.has(item.target),
      );
      if (!edge) {
        orphanInstances.push(node);
        continue;
      }
      const bucket = instancesByService.get(edge.target) ?? [];
      bucket.push(node);
      instancesByService.set(edge.target, bucket);
    }
    const otherNodes = [
      ...nonSummary.filter(
        (node) => node.objectKind !== 'ServiceEntity' && node.objectKind !== 'ServiceInstance',
      ),
      ...orphanInstances,
    ];
    const serviceCards = services.filter((node) => node.properties.collapsed !== true);
    const serviceCount = serviceCards.length;
    const instanceCount =
      serviceCards.reduce(
        (sum, service) => sum + foldedServiceInstances(service.properties).length,
        0,
      ) + [...instancesByService.values()].reduce((sum, bucket) => sum + bucket.length, 0);
    const bandTop = cursorY;
    let bandBottom = cursorY;
    let bandWidth = 0;
    let servicesLeft = 0;

    if (summary) {
      const dims = nodeDims(summary.objectKind);
      positions[summary.id] = { x: dims.width / 2, y: bandTop + dims.height / 2 };
      bandWidth = dims.width;
      bandBottom = Math.max(bandBottom, bandTop + dims.height);
      servicesLeft = dims.width + SECTION_GAP;
    }

    // 服务与实例合成一张上下两段的卡片：上半段是服务、下半段是它的实例行。
    // 实例已经在显示装配阶段折进 `properties.instances`；这里仍兼容未折叠的输入（
    // 实例节点单独传入时按旧行为竖排在服务下方）。
    if (services.length > 0) {
      const serviceDims = nodeDims('ServiceEntity');
      const instanceDims = nodeDims('ServiceInstance');
      const INSTANCE_GAP = 10;
      const blocks = services.map((service) => {
        const instances = instancesByService.get(service.id) ?? [];
        const serviceHeight = nodeDims('ServiceEntity', service.properties).height;
        const instancesHeight =
          instances.length > 0
            ? INSTANCE_GAP +
              instances.length * instanceDims.height +
              (instances.length - 1) * INSTANCE_GAP
            : 0;
        return {
          service,
          instances,
          serviceHeight,
          height: serviceHeight + instancesHeight,
        };
      });
      const columns = Math.min(
        gridColumns(blocks.length, 8, 4),
        columnsFitWidth(serviceDims.width, maxWidth == null ? undefined : maxWidth - servicesLeft),
      );
      let rowTop = bandTop;
      for (let start = 0; start < blocks.length; start += columns) {
        const row = blocks.slice(start, start + columns);
        const rowHeight = Math.max(...row.map((block) => block.height));
        row.forEach((block, column) => {
          const left = servicesLeft + column * (serviceDims.width + CARD_GAP);
          const centerX = left + serviceDims.width / 2;
          positions[block.service.id] = {
            x: centerX,
            y: rowTop + block.serviceHeight / 2,
          };
          block.instances.forEach((instance, index) => {
            positions[instance.id] = {
              x: centerX,
              y:
                rowTop +
                block.serviceHeight +
                INSTANCE_GAP +
                index * (instanceDims.height + INSTANCE_GAP) +
                instanceDims.height / 2,
            };
          });
          bandWidth = Math.max(bandWidth, left + serviceDims.width);
        });
        rowTop += rowHeight + CARD_GAP;
      }
      bandBottom = Math.max(bandBottom, rowTop - CARD_GAP);

      annotations.push({
        id: 'lane-runtime',
        x: 0,
        y: bandTop - LANE_HEADER,
        width: bandWidth,
        text: summary ? '运行时与服务' : '服务',
        count: summary
          ? `${summaryCount(summary).toLocaleString('zh-CN')} 进程`
          : instanceCount > 0
            ? `${serviceCount} 服务 · ${instanceCount} 实例`
            : String(serviceCount),
      });
    }

    if (otherNodes.length > 0) {
      const otherTop = services.length > 0 ? bandBottom + BAND_GAP : bandTop;
      const dims = {
        width: Math.max(...otherNodes.map((node) => nodeDims(node.objectKind).width)),
        height: Math.max(...otherNodes.map((node) => nodeDims(node.objectKind).height)),
      };
      const columns = Math.min(
        gridColumns(otherNodes.length, 6, 4),
        columnsFitWidth(dims.width, maxWidth == null ? undefined : maxWidth - servicesLeft),
      );
      const box = placeGrid(otherNodes, dims, columns, servicesLeft, otherTop, positions);
      bandWidth = Math.max(bandWidth, servicesLeft + box.width);
      bandBottom = Math.max(bandBottom, otherTop + box.height);
      annotations.push({
        id: services.length > 0 ? 'lane-runtime-other' : 'lane-runtime',
        x: services.length > 0 ? servicesLeft : 0,
        y: (services.length > 0 ? otherTop : bandTop) - LANE_HEADER,
        width: services.length > 0 ? box.width : bandWidth,
        text: services.length > 0 ? '关联对象' : summary ? '运行时' : '关联对象',
        count: services.length > 0
          ? String(otherNodes.length)
          : summary
            ? `${summaryCount(summary).toLocaleString('zh-CN')} 进程`
            : String(otherNodes.length),
      });
    } else if (services.length === 0) {
      annotations.push({
        id: 'lane-runtime',
        x: 0,
        y: bandTop - LANE_HEADER,
        width: bandWidth,
        text: summary ? '运行时' : '关联对象',
        count: summary ? `${summaryCount(summary).toLocaleString('zh-CN')} 进程` : '0',
      });
    }

    contentRight = Math.max(contentRight, bandWidth);
    cursorY = bandBottom + BAND_GAP;
  }

  if (hostBand.exposure) alignInfoBoxRightEdge(hostBand.exposure, contentRight, maxWidth);

  centerComposition(positions, annotations, graph, infoBoxes);
  return { positions, annotations, infoBoxes };
}

/**
 * 信息卡（暴露面）的右边界与卡片带对齐。
 *
 * 宽度按「最宽卡带的右边界」算而不是可用宽度：卡带是固定宽度的卡片网格，列数凑不满
 * 可用宽度时会短一截，信息卡若单独铺到右边缘，看起来就像布局没对齐。
 * 可用宽度仍是上界；最小宽度是下界（下界优先于上界，太窄时宁可横向滚动）。
 */
function alignInfoBoxRightEdge(box: InfoBox, contentRight: number, maxWidth?: number) {
  const target = Math.max(EXPOSURE_MIN_WIDTH, contentRight - box.x);
  if (maxWidth != null && Number.isFinite(maxWidth)) {
    box.width = Math.max(EXPOSURE_MIN_WIDTH, Math.min(target, maxWidth - box.x));
    return;
  }
  box.width = target;
}

function isPrimaryService(node: HostProcessTopologyNode): boolean {
  return Number(node.properties.primaryRank ?? 0) > 0;
}

/**
 * 主机服务简化图的版式：主机在左；右侧分两层——「主服务 TOP3」单独一排置顶，
 * 其余服务按较宽的网格铺开（而不是一根长竖列），重点和长尾一眼就能分开。
 */
function computeHostServicesLayout(
  host: HostProcessTopologyNode,
  services: HostProcessTopologyNode[],
  maxWidth?: number,
): FocusLayout {
  const hostDims = nodeDims(host.objectKind);
  const serviceDims = nodeDims('ServiceEntity');
  const positions: Record<string, GraphPoint> = {
    [host.id]: { x: hostDims.width / 2, y: hostDims.height / 2 },
  };
  const annotations: LaneAnnotation[] = [];

  const primary = services
    .filter(isPrimaryService)
    .sort((a, b) => Number(a.properties.primaryRank) - Number(b.properties.primaryRank));
  const others = services.filter((node) => !isPrimaryService(node));

  const gapX = CARD_GAP;
  const gapY = CARD_GAP;
  const laneLeft = hostDims.width + SECTION_GAP;
  const primaryWidth =
    primary.length > 0 ? primary.length * (serviceDims.width + gapX) - gapX : 0;
  const othersColumns =
    others.length === 0
      ? 0
      : Math.min(
          others.length === 1
            ? 1
            : Math.min(5, Math.max(2, Math.ceil(Math.sqrt(others.length * 1.7)))),
          columnsFitWidth(
            serviceDims.width,
            maxWidth == null ? undefined : maxWidth - laneLeft,
          ),
        );
  const othersWidth =
    othersColumns > 0 ? othersColumns * (serviceDims.width + gapX) - gapX : 0;
  const primaryHeight = primary.length > 0 ? serviceDims.height : 0;
  const sectionGap = primary.length > 0 && others.length > 0 ? 64 : 0;
  let cursorY = 0;

  if (primary.length > 0) {
    primary.forEach((node, index) => {
      positions[node.id] = {
        x: laneLeft + index * (serviceDims.width + gapX) + serviceDims.width / 2,
        y: cursorY + serviceDims.height / 2,
      };
    });
    annotations.push({
      id: 'lane-primary-services',
      x: laneLeft,
      y: cursorY - LANE_HEADER,
      width: primaryWidth,
      text: '主服务',
      count: `TOP ${primary.length}`,
    });
    cursorY += primaryHeight + sectionGap;
  }

  if (others.length > 0) {
    others.forEach((node, index) => {
      const column = index % othersColumns;
      const row = Math.floor(index / othersColumns);
      positions[node.id] = {
        x: laneLeft + column * (serviceDims.width + gapX) + serviceDims.width / 2,
        y: cursorY + row * (serviceDims.height + gapY) + serviceDims.height / 2,
      };
    });
    annotations.push({
      id: 'lane-other-services',
      x: laneLeft,
      y: cursorY - LANE_HEADER,
      width: Math.max(othersWidth, primaryWidth),
      text: primary.length > 0 ? '其他服务' : '服务',
      count: String(others.length),
    });
  }

  centerComposition(positions, annotations, graphWithNodes(services, host));
  return { positions, annotations };
}

/** centerComposition 只需要可查对象类型；避免为简化图再构造一份完整 graph。 */
function graphWithNodes(
  services: HostProcessTopologyNode[],
  host: HostProcessTopologyNode,
): HostProcessTopologyGraph {
  const nodes = [host, ...services];
  return {
    nodes,
    edges: [],
    metadata: { queryTime: '' },
  };
}

/**
 * 卡片网格列数：少量卡排成一行，多量卡优先用「不超过 4 行」的列数，
 * 避免一列堆几十张把整张图压到看不清。
 */
function gridColumns(count: number, maxColumns: number, targetRows = 4): number {
  if (count <= 0) return 0;
  const spread = Math.ceil(count / Math.max(1, targetRows));
  return Math.max(1, Math.min(maxColumns, Math.max(Math.min(count, 4), spread)));
}

/** 给可用宽度能排下几列卡片（固定 1:1 卡片，不缩放）。没给宽度就不限制。 */
function columnsFitWidth(dimsWidth: number, maxWidth: number | undefined): number {
  if (maxWidth == null || !Number.isFinite(maxWidth)) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.floor((maxWidth + CARD_GAP) / (dimsWidth + CARD_GAP)));
}

/** 把一组同尺寸卡片按行铺成网格，返回包围盒尺寸。 */
function placeGrid(
  nodes: HostProcessTopologyNode[],
  dims: { width: number; height: number },
  columns: number,
  left: number,
  top: number,
  positions: Record<string, GraphPoint>,
): { width: number; height: number } {
  const rows = Math.max(1, Math.ceil(nodes.length / columns));
  const width = columns * dims.width + Math.max(0, columns - 1) * CARD_GAP;
  const height = rows * dims.height + (rows - 1) * CARD_GAP;
  nodes.forEach((node, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    positions[node.id] = {
      x: left + column * (dims.width + CARD_GAP) + dims.width / 2,
      y: top + row * (dims.height + CARD_GAP) + dims.height / 2,
    };
  });
  return { width, height };
}

/**
 * 第一条带：主机卡在左，网络接口在右侧铺成行。
 *
 * 返回这一带的宽高，后续几条带从它的下边继续排。
 */
function placeHostBand(
  host: HostProcessTopologyNode,
  segments: HostProcessTopologyNode[],
  positions: Record<string, GraphPoint>,
  annotations: LaneAnnotation[],
  maxWidth?: number,
  infoBoxes?: InfoBox[],
  exposureHeight?: number | null,
): { width: number; height: number; exposure?: InfoBox } {
  const hostDims = nodeDims(host.objectKind);
  positions[host.id] = { x: hostDims.width / 2, y: hostDims.height / 2 };
  let width = hostDims.width;
  let height = hostDims.height;
  let segmentsBottom = 0;
  let segmentsWidth = 0;

  if (segments.length > 0) {
    const dims = nodeDims('NetworkSegment');
    const left = hostDims.width + SECTION_GAP;
    const columns = Math.min(
      gridColumns(segments.length, 4, 2),
      columnsFitWidth(dims.width, maxWidth == null ? undefined : maxWidth - left),
    );
    const box = placeGrid(segments, dims, columns, left, 0, positions);
    annotations.push({
      id: 'lane-network',
      x: left,
      y: -LANE_HEADER,
      width: box.width,
      text: '网络接口',
      count: String(segments.length),
    });
    width = Math.max(width, left + box.width);
    height = Math.max(height, box.height);
    segmentsBottom = box.height;
    segmentsWidth = box.width;
  }

  // 主机暴露面等附加信息卡放在主机右侧（网络接口下方），不挤在主机卡里。
  // 宽度只给一个占位值：等整张图的卡带都摆完，再由 alignInfoBoxRightEdge 对齐右边界。
  let exposure: InfoBox | undefined;
  if (exposureHeight != null && infoBoxes) {
    const left = hostDims.width + SECTION_GAP;
    const top = segments.length > 0 ? segmentsBottom + 20 : 0;
    exposure = {
      id: 'host-exposure',
      x: left,
      y: top,
      width: Math.max(
        EXPOSURE_MIN_WIDTH,
        segmentsWidth > 0 ? segmentsWidth : EXPOSURE_DEFAULT_WIDTH,
      ),
      height: exposureHeight,
    };
    infoBoxes.push(exposure);
    height = Math.max(height, top + exposureHeight);
  }

  return { width, height, exposure };
}

/**
 * 「服务焦点图」的唯一判据：这张图没有任何主机进程树（`host_process_assoc`），
 * 且恰好一个服务节点挂着实例。主机视图即使只展平成一个进程，也仍然有这条边。
 */
export function isServiceFocusGraph(graph: HostProcessTopologyGraph): boolean {
  if (graph.edges.some((edge) => edge.edgeKind === 'host_process_assoc')) return false;
  const services = graph.nodes.filter(
    (node) => node.objectKind === 'ServiceEntity' && node.properties.collapsed !== true,
  );
  if (services.length !== 1) return false;
  return graph.edges.some(
    (edge) => edge.edgeKind === 'service_instance_assoc' && edge.target === services[0].id,
  );
}

/** 从主机出发、最多三跳、且中间节点只能是 容器 / 服务 / 服务实例 的可达集合。 */
function reachableWithinHostStar(
  graph: HostProcessTopologyGraph,
  hostId: string,
): Set<string> {
  const intermediate = new Set(['ContainerRuntime', 'ServiceEntity', 'ServiceInstance']);
  const kindById = new Map(graph.nodes.map((node) => [node.id, node.objectKind]));
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    adjacency.set(edge.source, [...(adjacency.get(edge.source) ?? []), edge.target]);
    adjacency.set(edge.target, [...(adjacency.get(edge.target) ?? []), edge.source]);
  }

  const reachable = new Set<string>([hostId]);
  let frontier = [hostId];
  for (let depth = 0; depth < 3 && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbor of adjacency.get(id) ?? []) {
        if (reachable.has(neighbor)) continue;
        reachable.add(neighbor);
        next.push(neighbor);
      }
    }
    frontier = next.filter((id) => intermediate.has(kindById.get(id) ?? ''));
  }
  return reachable;
}

/**
 * 展开运行时之后的布局：主机 + 网络接口 → 运行时 + 进程分组 → 容器。
 *
 * 以前同样按「主机居中、左右挂卡」排并画连线；与聚焦版式统一成从上到下的卡带，
 * 不再画线。默认 dagre 会把 12 个分组竖着排成一列，整张图被迫缩到 39%，
 * 分组按横向网格铺开，宽度换高度。
 */
export function computeRuntimeLayout(
  graph: HostProcessTopologyGraph,
  maxWidth?: number,
): FocusLayout | null {
  const hosts = graph.nodes.filter((node) => node.objectKind === 'HostInventory');
  if (hosts.length !== 1) return null;

  const summary = graph.nodes.find((node) => node.objectKind === 'ProcessSummary');
  if (!summary) return null;

  const segments = graph.nodes
    .filter((node) => node.objectKind === 'NetworkSegment')
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  const groups = graph.nodes
    .filter((node) => node.objectKind === 'ProcessGroup')
    .sort((a, b) => Number(b.properties.processCount ?? 0) - Number(a.properties.processCount ?? 0));
  if (groups.length === 0) return null;

  // 出现进程明细/服务/容器时结构更深，交回 dagre，别硬摆。
  const allowed = new Set([
    'HostInventory',
    'NetworkSegment',
    'ProcessSummary',
    'ProcessGroup',
    'ContainerRuntime',
  ]);
  if (graph.nodes.some((node) => !allowed.has(node.objectKind))) return null;

  const host = hosts[0];
  const summaryDims = nodeDims('ProcessSummary');
  const groupDims = nodeDims('ProcessGroup');
  const positions: Record<string, GraphPoint> = {};
  const annotations: LaneAnnotation[] = [];

  const hostBand = placeHostBand(host, segments, positions, annotations, maxWidth);
  let cursorY = hostBand.height + BAND_GAP;

  positions[summary.id] = { x: summaryDims.width / 2, y: cursorY + summaryDims.height / 2 };
  const groupsLeft = summaryDims.width + SECTION_GAP;
  const columns = Math.min(
    gridColumns(groups.length, 4, 4),
    columnsFitWidth(groupDims.width, maxWidth == null ? undefined : maxWidth - groupsLeft),
  );
  const groupBox = placeGrid(groups, groupDims, columns, groupsLeft, cursorY, positions);

  const totalGroups = Number(summary.properties.totalPrograms ?? groups.length);
  // 「+693 个分组」是伪节点，不能算进「已展示 12 组」里。
  const shownGroups = groups.filter(
    (node) => !node.id.startsWith('process-group-overflow:'),
  ).length;
  annotations.push({
    id: 'lane-groups',
    x: groupsLeft,
    y: cursorY - LANE_HEADER,
    width: groupBox.width,
    text: '进程分组',
    count: `${shownGroups} / ${totalGroups.toLocaleString('zh-CN')}`,
  });
  cursorY += Math.max(summaryDims.height, groupBox.height) + BAND_GAP;

  // 容器是主机级事实，与进程分组没有从属关系：单独占一条带。
  const containers = graph.nodes
    .filter((node) => node.objectKind === 'ContainerRuntime')
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  if (containers.length > 0) {
    const dims = nodeDims('ContainerRuntime');
    const containerColumns = Math.min(
      gridColumns(containers.length, 8, 4),
      columnsFitWidth(dims.width, maxWidth),
    );
    const containerBox = placeGrid(containers, dims, containerColumns, 0, cursorY, positions);
    annotations.push({
      id: 'lane-containers',
      x: 0,
      y: cursorY - LANE_HEADER,
      width: containerBox.width,
      text: '容器',
      count: String(containers.length),
    });
    cursorY += containerBox.height + BAND_GAP;
  }

  centerComposition(positions, annotations, graph);
  return { positions, annotations };
}

/**
 * 服务焦点版式：主机（左栏）← 服务（中）→ 实例（右栏）→ 监听进程（最右）。
 *
 * 这张图回答的是「谁在监听、这套服务还跑在哪些主机上」，所以服务必须居中：
 * 左边是它落到哪台机器，右边是实例与持有 socket 的进程。
 * 实例与它的进程按块对齐（而不是两栏各自竖向排），否则连线会全体交叉。
 */
export function computeServiceLayout(graph: HostProcessTopologyGraph): FocusLayout | null {
  // 判据只写一处：`isServiceFocusGraph`。
  if (!isServiceFocusGraph(graph)) return null;

  const service = graph.nodes.find(
    (node) => node.objectKind === 'ServiceEntity' && node.properties.collapsed !== true,
  );
  if (!service) return null;

  const hosts = graph.nodes.filter((node) => node.objectKind === 'HostInventory');
  const instances = graph.nodes.filter((node) => node.objectKind === 'ServiceInstance');
  if (hosts.length === 0 || instances.length === 0) return null;

  const processes = graph.nodes.filter((node) => node.objectKind === 'ProcessRuntime');
  if (hosts.length + instances.length + processes.length > FOCUS_LEAF_LIMIT) return null;

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const processesByInstance = new Map<string, HostProcessTopologyNode[]>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'process_service_assoc') continue;
    const process = nodesById.get(edge.source);
    if (!process) continue;
    const bucket = processesByInstance.get(edge.target) ?? [];
    bucket.push(process);
    processesByInstance.set(edge.target, bucket);
  }
  // 实例跑在哪个容器里：容器与实例同列、上下相临，不单独开一条车道 ——
  // 多一条车道会让「服务 → 实例」的阅读方向多一次拐弯。
  const containerByInstance = new Map<string, HostProcessTopologyNode>();
  for (const edge of graph.edges) {
    if (edge.edgeKind !== 'container_service_assoc') continue;
    const container = nodesById.get(edge.source);
    if (container) containerByInstance.set(edge.target, container);
  }

  const serviceDims = nodeDims(service.objectKind);
  const positions: Record<string, GraphPoint> = { [service.id]: { x: 0, y: 0 } };
  const annotations: LaneAnnotation[] = [];

  // 左栏：主机。数量通常一两位，竖向堆叠足够。
  const hostDims = nodeDims('HostInventory');
  const hostX = -(serviceDims.width / 2 + LANE_GAP + hostDims.width / 2);
  const hostSpan = stackSpan(hosts.length, hostDims.height, 16);
  hosts.forEach((node, index) => {
    positions[node.id] = {
      x: hostX,
      y: -hostSpan / 2 + hostDims.height / 2 + index * (hostDims.height + 16),
    };
  });
  annotations.push({
    id: 'lane-service-hosts',
    x: hostX - hostDims.width / 2,
    y: -hostSpan / 2 - 36,
    width: hostDims.width,
    text: '运行主机',
    count: String(hosts.length),
  });

  // 右栏：实例竖向排，每个实例的监听进程紧贴在它右边。
  const instanceDims = nodeDims('ServiceInstance');
  const processDims = nodeDims('ProcessRuntime');
  const containerDims = nodeDims('ContainerRuntime');
  const instanceX = serviceDims.width / 2 + LANE_GAP + instanceDims.width / 2;
  const processX =
    instanceX + instanceDims.width / 2 + LANE_GAP * 0.6 + processDims.width / 2;
  const blockGap = 24;
  const processGap = 10;
  const containerGap = 12;

  const blocks = instances.map((instance) => {
    const bound = processesByInstance.get(instance.id) ?? [];
    const boundHeight = stackSpan(bound.length, processDims.height, processGap);
    const container = containerByInstance.get(instance.id);
    // 实例 + 容器竖排成一块；容器放在实例下面（同一列），
    // 容器→实例的边短且不穿过进程列。
    const selfHeight = container
      ? instanceDims.height + containerGap + containerDims.height
      : instanceDims.height;
    return { instance, bound, container, selfHeight, height: Math.max(selfHeight, boundHeight) };
  });
  const totalHeight =
    blocks.reduce((sum, block) => sum + block.height, 0) +
    blockGap * Math.max(0, blocks.length - 1);

  let cursor = -totalHeight / 2;
  for (const block of blocks) {
    const center = cursor + block.height / 2;
    const selfTop = center - block.selfHeight / 2;
    positions[block.instance.id] = { x: instanceX, y: selfTop + instanceDims.height / 2 };
    if (block.container) {
      positions[block.container.id] = {
        x: instanceX,
        y: selfTop + instanceDims.height + containerGap + containerDims.height / 2,
      };
    }
    const boundHeight = stackSpan(block.bound.length, processDims.height, processGap);
    let processCursor = center - boundHeight / 2;
    for (const process of block.bound) {
      positions[process.id] = { x: processX, y: processCursor + processDims.height / 2 };
      processCursor += processDims.height + processGap;
    }
    cursor += block.height + blockGap;
  }

  const instanceLaneWidth = Math.max(instanceDims.width, containerDims.width);
  annotations.push({
    id: 'lane-service-instances',
    x: instanceX - instanceLaneWidth / 2,
    y: -totalHeight / 2 - 36,
    width: instanceLaneWidth,
    text: '服务实例',
    count: String(instances.length),
  });
  if (processes.length > 0) {
    annotations.push({
      id: 'lane-service-processes',
      x: processX - processDims.width / 2,
      y: -totalHeight / 2 - 36,
      width: processDims.width,
      text: '监听进程',
      count: String(processes.length),
    });
  }

  centerComposition(positions, annotations, graph);
  return { positions, annotations };
}

function stackSpan(count: number, height: number, gap: number) {
  return count * height + Math.max(0, count - 1) * gap;
}

function summaryCount(summary: HostProcessTopologyNode | undefined): number {
  if (!summary) return 0;
  const total = Number(summary.properties.totalProcesses ?? 0);
  return Number.isFinite(total) ? total : 0;
}

/** 把整组卡片的包围盒挪到 (0,0)，让 fit 之后构图在画布正中，而不是主机在正中。 */
function centerComposition(
  positions: Record<string, GraphPoint>,
  annotations: LaneAnnotation[],
  graph: HostProcessTopologyGraph,
  infoBoxes: InfoBox[] = [],
) {
  const kindById = new Map(graph.nodes.map((node) => [node.id, node.objectKind]));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [id, point] of Object.entries(positions)) {
    const dims = nodeDims(kindById.get(id) ?? 'ProcessGroup');
    minX = Math.min(minX, point.x - dims.width / 2);
    maxX = Math.max(maxX, point.x + dims.width / 2);
    minY = Math.min(minY, point.y - dims.height / 2);
    maxY = Math.max(maxY, point.y + dims.height / 2);
  }
  for (const box of infoBoxes) {
    minX = Math.min(minX, box.x);
    maxX = Math.max(maxX, box.x + box.width);
    minY = Math.min(minY, box.y);
    maxY = Math.max(maxY, box.y + box.height);
  }

  const dx = -((minX + maxX) / 2);
  const dy = -((minY + maxY) / 2);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;

  // 主机跟着一起平移，构图整体居中后它自然仍在两条栏之间。
  for (const point of Object.values(positions)) {
    point.x += dx;
    point.y += dy;
  }
  // 栏标题不在卡片包围盒里，必须一起平移，否则会偏出半张卡片。
  for (const annotation of annotations) {
    annotation.x += dx;
    annotation.y += dy;
  }
  for (const box of infoBoxes) {
    box.x += dx;
    box.y += dy;
  }
}

/**
 * 「全部主机」总览版式：共享网段在上方一条带，主机在下方按视口宽高比铺成网格。
 *
 * 旧版多主机图走 dagre，结果是一条竖列 —— 8 台主机加几十个接口节点会被压到 20% 缩放，
 * 字全糊。总览的信息层级其实只有两层：主机、以及被多台主机共享的网段
 * （只属于某台主机的接口在装配阶段就被收起来了，见 `buildDisplayGraph`）。
 *
 * 网段带放上面而不是左侧竖车道：网段数量一多（十几条共享网段很常见）竖车道会拉到十几行，
 * 把主机网格挤到右侧还撑高整张图；横着铺在上方只占一两行。
 */
export function computeOverviewLayout(
  graph: HostProcessTopologyGraph,
  /** 画布宽高比（宽 / 高）。不传按 16:9 算。 */
  targetAspect = 1.6,
  /** 可用宽度（px）：主机网格列数同样不能超过它。 */
  maxWidth?: number,
): FocusLayout | null {
  const hosts = graph.nodes
    .filter((node) => node.objectKind === 'HostInventory')
    .sort((left, right) => left.label.localeCompare(right.label, 'en'));
  if (hosts.length < 2) return null;

  // 总览只该有主机与共享网段；出现别的类型说明这张图有别的主题，交给兜底版式。
  if (
    graph.nodes.some(
      (node) => node.objectKind !== 'HostInventory' && node.objectKind !== 'NetworkSegment',
    )
  ) {
    return null;
  }

  const segments = graph.nodes
    .filter((node) => node.objectKind === 'NetworkSegment')
    .sort((left, right) =>
      String(left.properties.cidr ?? left.label).localeCompare(
        String(right.properties.cidr ?? right.label),
        'en',
      ),
    );

  const hostDims = nodeDims('HostInventory');
  // 列数按**画布的实际宽高比**算：宽屏多排几列，否则按 16:9 排出来的高网格
  // 只能按高度缩放，左右会白出两大块。首次布局时容器可能还没尺寸，调用方回落 1.6。
  const aspect = Number.isFinite(targetAspect) && targetAspect > 0.4 ? targetAspect : 1.6;
  const OVERVIEW_TARGET_ASPECT = Math.min(2.6, Math.max(1, aspect));
  const columns = Math.min(
    8,
    maxWidth == null || !Number.isFinite(maxWidth)
      ? Number.POSITIVE_INFINITY
      : Math.max(
          1,
          Math.floor((maxWidth + OVERVIEW_HOST_GAP) / (hostDims.width + OVERVIEW_HOST_GAP)),
        ),
    Math.max(
      1,
      Math.ceil(
        Math.sqrt(
          hosts.length * OVERVIEW_TARGET_ASPECT * (hostDims.height / hostDims.width),
        ),
      ),
    ),
  );
  const gridWidth = columns * hostDims.width + (columns - 1) * OVERVIEW_HOST_GAP;

  const positions: Record<string, GraphPoint> = {};
  const annotations: LaneAnnotation[] = [];
  const hostLeft = -gridWidth / 2;
  let cursorY = 0;

  if (segments.length > 0) {
    const dims = nodeDims('NetworkSegment');
    // 网段带横着铺：按可用宽度算列数（上限 8 列）；没给宽度就收在主机网格宽内。
    const bandLimit =
      maxWidth != null && Number.isFinite(maxWidth) ? Math.max(maxWidth, dims.width) : gridWidth;
    const segColumns = Math.min(
      8,
      segments.length,
      Math.max(
        1,
        Math.floor((bandLimit + OVERVIEW_SEGMENT_GAP) / (dims.width + OVERVIEW_SEGMENT_GAP)),
      ),
    );
    const segRows = Math.ceil(segments.length / segColumns);
    const laneWidth = segColumns * dims.width + (segColumns - 1) * OVERVIEW_SEGMENT_GAP;
    const laneHeight = segRows * dims.height + (segRows - 1) * OVERVIEW_SEGMENT_GAP;
    const laneLeft = -laneWidth / 2;

    segments.forEach((node, index) => {
      const column = index % segColumns;
      const row = Math.floor(index / segColumns);
      positions[node.id] = {
        x: laneLeft + dims.width / 2 + column * (dims.width + OVERVIEW_SEGMENT_GAP),
        y: cursorY + dims.height / 2 + row * (dims.height + OVERVIEW_SEGMENT_GAP),
      };
    });

    annotations.push({
      id: 'lane-overview-network',
      x: laneLeft,
      y: cursorY - LANE_HEADER,
      width: laneWidth,
      text: '共享网络',
      count: String(segments.length),
    });
    cursorY += laneHeight + BAND_GAP;
  }

  hosts.forEach((node, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    positions[node.id] = {
      x: hostLeft + hostDims.width / 2 + column * (hostDims.width + OVERVIEW_HOST_GAP),
      y: cursorY + hostDims.height / 2 + row * (hostDims.height + OVERVIEW_HOST_GAP),
    };
  });

  annotations.push({
    id: 'lane-overview-hosts',
    x: hostLeft,
    y: cursorY - LANE_HEADER,
    width: gridWidth,
    text: '主机',
    count: String(hosts.length),
  });

  centerComposition(positions, annotations, graph);
  return { positions, annotations };
}
