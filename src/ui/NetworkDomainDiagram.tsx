import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { HostProcessTopologyGraph, HostProcessTopologyNode, Theme } from '../index';
import {
  computeNetworkDomainLayout,
  getNodeStyle,
  kindLabel,
  nodeDims,
} from '../index';
import GraphRoot from './GraphRoot';
import { KindGlyph } from './icons';

type Props = {
  graph: HostProcessTopologyGraph;
  theme: Theme;
  className?: string;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string | null) => void;
  /** 双击主机卡：进入这台主机的进程/服务视图。 */
  onOpenHost?: (hostObjectId: string) => void;
  /** 点子网框标题：进入这个网段的焦点视图。 */
  onOpenNetwork?: (segmentObjectId: string) => void;
};

const MARGIN = 32;

/**
 * VPC 网络/设备图：外层 VPC 框、内层子网框、主机卡、EIP 引脚。
 *
 * 这是一个**独立的包含式视图**，不走 cytoscape 的力导/网格版式 —— 网络结构本身就是
 * 嵌套的，用框表达归属比用边更直接：子网框套在 VPC 框里，主机卡落在子网框里，
 * EIP 用虚线连到它绑定的主机。
 *
 * 仍然复用内核的领域类型与 `computeNetworkDomainLayout`：坐标算法只写一遍。
 */
export default function NetworkDomainDiagram({
  graph,
  theme,
  className = '',
  selectedNodeId = null,
  onSelectNode,
  onOpenHost,
  onOpenNetwork,
}: Props) {
  const layout = useMemo(() => computeNetworkDomainLayout(graph), [graph]);
  const nodesById = useMemo(
    () => new Map(graph.nodes.map((node) => [node.id, node])),
    [graph],
  );

  const hostEndpoint = useMemo(() => {
    const map = new Map<string, { ipAddr?: string; ifaceName?: string }>();
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'host_network_assoc') continue;
      if (map.has(edge.source)) continue;
      const ipAddr = edge.properties?.ipAddr;
      const ifaceName = edge.properties?.ifaceName;
      map.set(edge.source, {
        ipAddr: typeof ipAddr === 'string' ? ipAddr : undefined,
        ifaceName: typeof ifaceName === 'string' ? ifaceName : undefined,
      });
    }
    return map;
  }, [graph.edges]);

  const eipHost = useMemo(() => {
    const map = new Map<string, string>();
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'eip_host_assoc') continue;
      if (!map.has(edge.source)) map.set(edge.source, edge.target);
    }
    return map;
  }, [graph.edges]);

  if (!layout) {
    return (
      <GraphRoot theme={theme} className={className}>
        <div className="flex min-h-[240px] flex-1 items-center justify-center text-[12px] text-ink-faint">
          这张图不是单个 VPC 的网络视图
        </div>
      </GraphRoot>
    );
  }

  const { positions, containers } = layout;
  const segmentCount = containers.filter((box) => box.objectKind === 'NetworkSegment').length;

  // 画布尺寸按容器外沿算：容器坐标是左上角，节点坐标是中心点。
  const minX = Math.min(...containers.map((box) => box.x));
  const minY = Math.min(...containers.map((box) => box.y));
  const maxX = Math.max(...containers.map((box) => box.x + box.width));
  const maxY = Math.max(...containers.map((box) => box.y + box.height));
  const offsetX = MARGIN - minX;
  const offsetY = MARGIN - minY;
  const width = maxX - minX + MARGIN * 2;
  const height = maxY - minY + MARGIN * 2;

  const cardAt = (node: HostProcessTopologyNode): CSSProperties | null => {
    const point = positions[node.id];
    if (!point) return null;
    const dims = nodeDims(node.objectKind);
    return {
      left: point.x - dims.width / 2 + offsetX,
      top: point.y - dims.height / 2 + offsetY,
      width: dims.width,
      height: dims.height,
    };
  };

  // 多网卡主机只被摆进一个子网框；其余的归属用一条穿框虚线补上，
  // 否则「这台机还接在另一个子网」在图上完全看不出来。
  const crossLinks = graph.edges
    .filter((edge) => edge.edgeKind === 'host_network_assoc')
    .map((edge) => {
      const assigned = layout.segmentByHost[edge.source];
      if (!assigned || assigned === edge.target) return null;
      const from = positions[edge.source];
      const to = positions[edge.target];
      if (!from || !to) return null;
      return {
        id: `cross:${edge.id}`,
        x1: from.x + offsetX,
        y1: from.y + offsetY,
        x2: to.x + offsetX,
        y2: to.y + offsetY,
      };
    })
    .filter((item): item is { id: string; x1: number; y1: number; x2: number; y2: number } =>
      Boolean(item),
    );

  const links = [...eipHost.entries()]
    .map(([eipId, hostId]) => {
      const from = positions[eipId];
      const to = positions[hostId];
      if (!from || !to) return null;
      return {
        id: `${eipId}->${hostId}`,
        x1: from.x + offsetX,
        y1: from.y + offsetY,
        x2: to.x + offsetX,
        y2: to.y + offsetY,
      };
    })
    .filter((item): item is { id: string; x1: number; y1: number; x2: number; y2: number } =>
      Boolean(item),
    );

  return (
    <GraphRoot theme={theme} className={className}>
      <div className="atlas-canvas h-full min-h-0 flex-1 overflow-auto p-4">
        <div className="relative" style={{ width, height, minWidth: width }}>
          <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
            {crossLinks.map((link) => (
              <line
                key={link.id}
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke="var(--node-network-stroke)"
                strokeWidth={1}
                strokeDasharray="2 4"
                opacity={0.5}
              />
            ))}
            {links.map((link) => (
              <line
                key={link.id}
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke="var(--node-eip-stroke)"
                strokeWidth={1.5}
                strokeDasharray="5 5"
                opacity={0.8}
              />
            ))}
          </svg>

          {containers.map((box) => {
            const node = nodesById.get(box.id);
            const style = getNodeStyle(box.objectKind);
            const isDomain = box.objectKind === 'NetworkDomain';
            return (
              <div
                key={box.id}
                className="absolute rounded-2xl"
                style={{
                  left: box.x + offsetX,
                  top: box.y + offsetY,
                  width: box.width,
                  height: box.height,
                  border: `${isDomain ? 2 : 1}px ${isDomain ? 'dashed' : 'solid'} ${style.stroke}`,
                  background: `color-mix(in srgb, ${style.fill} ${isDomain ? 35 : 55}%, transparent)`,
                }}
              >
                <div
                  className="absolute left-3 top-2 flex items-center gap-2 text-[11px]"
                  style={{ color: style.accent }}
                >
                  <span style={{ background: style.fill, color: style.stroke }} className="rounded p-0.5">
                    <KindGlyph kind={box.objectKind} className="size-3.5" />
                  </span>
                  {isDomain ? (
                    <span className="font-semibold">
                      {box.label}
                      <span className="ml-2 font-normal text-ink-mute">
                        {segmentCount} 子网 · {box.hostCount} 台主机
                      </span>
                    </span>
                  ) : node && onOpenNetwork ? (
                    <button
                      type="button"
                      className="font-semibold underline-offset-2 hover:underline"
                      onClick={() => onOpenNetwork(node.objectId)}
                    >
                      {box.label}
                      <span className="ml-2 font-normal text-ink-mute">{box.hostCount} 台</span>
                    </button>
                  ) : (
                    <span className="font-semibold">
                      {box.label}
                      <span className="ml-2 font-normal text-ink-mute">{box.hostCount} 台</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {graph.nodes.map((node) => {
            if (node.objectKind !== 'HostInventory' && node.objectKind !== 'ElasticIp') {
              return null;
            }
            const position = cardAt(node);
            if (!position) return null;
            const style = getNodeStyle(node.objectKind);
            const selected = selectedNodeId === node.id;
            const isHost = node.objectKind === 'HostInventory';
            const selectable = Boolean(onSelectNode);
            // 没有选中回调、也不是能打开的主机时，卡片不该长成一个点了没反应的按钮。
            const interactive = selectable || (isHost && Boolean(onOpenHost));
            const cardClass =
              'absolute flex flex-col overflow-hidden rounded-xl border bg-surface text-left';
            const cardStyle: CSSProperties = {
              ...position,
              borderColor: selected ? 'var(--color-brand)' : 'var(--card-border)',
              boxShadow: selected
                ? '0 0 0 2px color-mix(in srgb, var(--color-brand) 45%, transparent)'
                : 'var(--card-shadow)',
            };
            const body = (
              <>
                <span
                  className="flex items-center gap-2 px-3 pt-3"
                  style={{ color: style.accent }}
                >
                  <span
                    className="rounded p-1"
                    style={{ background: style.fill, color: style.stroke }}
                  >
                    <KindGlyph kind={node.objectKind} className="size-4" />
                  </span>
                  <span className="text-[10px] uppercase tracking-wide">
                    {kindLabel(node.objectKind)}
                  </span>
                </span>
                {isHost ? (
                  <HostCardBody node={node} endpoint={hostEndpoint.get(node.id)} />
                ) : (
                  <ElasticIpCardBody node={node} />
                )}
              </>
            );

            if (!interactive) {
              return (
                <div key={node.id} className={cardClass} style={cardStyle}>
                  {body}
                </div>
              );
            }

            return (
              <button
                key={node.id}
                type="button"
                className={cardClass}
                style={cardStyle}
                onClick={() => {
                  if (selectable) onSelectNode?.(node.id);
                  else if (isHost) onOpenHost?.(node.objectId);
                }}
                onDoubleClick={
                  selectable && isHost && onOpenHost
                    ? () => onOpenHost(node.objectId)
                    : undefined
                }
              >
                {body}
              </button>
            );
          })}
        </div>
      </div>
    </GraphRoot>
  );
}

function HostCardBody({
  node,
  endpoint,
}: {
  node: HostProcessTopologyNode;
  endpoint?: { ipAddr?: string; ifaceName?: string };
}) {
  const processCount = Number(node.properties.processCount ?? 0);
  const agentd = node.properties.agentd === true;
  const address = endpoint?.ipAddr ?? String(node.properties.ipAddr ?? '');
  return (
    <span className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-1">
      <span className="truncate text-[13px] font-semibold text-ink">{node.label}</span>
      <span className="truncate text-[10px] text-ink-mute">
        {address || '未上报地址'}
        {endpoint?.ifaceName ? ` · ${endpoint.ifaceName}` : ''}
      </span>
      <span className="mt-auto flex items-center gap-2 text-[10px] text-ink-faint">
        <span>{processCount} 进程</span>
        <span
          aria-hidden
          className="inline-block size-1.5 rounded-full"
          style={{ background: agentd ? 'var(--color-ok)' : 'var(--color-ink-faint)' }}
        />
        <span>{agentd ? 'agentd' : '无 agent'}</span>
      </span>
    </span>
  );
}

function ElasticIpCardBody({ node }: { node: HostProcessTopologyNode }) {
  const status = String(node.properties.status ?? 'unknown');
  const statusLabel = status === 'bound' ? '已绑定' : status === 'unbound' ? '闲置' : '状态未知';
  return (
    <span className="flex flex-col px-3 pb-2 pt-0.5">
      <span className="truncate font-mono text-[12px] text-ink">{node.label}</span>
      <span className="truncate text-[10px] text-ink-faint">
        {statusLabel}
        {node.properties.bandwidthMbps ? ` · ${node.properties.bandwidthMbps} Mbps` : ''}
      </span>
    </span>
  );
}
