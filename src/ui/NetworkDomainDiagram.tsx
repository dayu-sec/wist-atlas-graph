import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { HostProcessTopologyGraph, HostProcessTopologyNode, Theme } from '../index';
import {
  computeNetworkDomainLayout,
  getNodeStyle,
  hostWanIpAddresses,
  NETWORK_DOMAIN_TILE,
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
  /** 点子网标题：进入这个网段的焦点视图。 */
  onOpenNetwork?: (segmentObjectId: string) => void;
};

const MARGIN = 24;


/**
 * 主机卡上的一行公网地址：EIP 黄、WanIP 蓝，多地址折叠成 `+N`，完整列表放 title。
 * 公网入口是这张图里唯一「对外」的东西，底色、描边、字色三层强调，
 * 淡底 + 亮框保证在 160px 的小卡里也能一眼看到。
 */
function PublicIpRow({
  addresses,
  accent,
  stroke,
}: {
  addresses: string[];
  accent: string;
  stroke: string;
}) {
  if (addresses.length === 0) return null;
  return (
    <span
      className="flex min-w-0 items-center gap-1 rounded border px-1 py-px text-[10px] font-semibold"
      style={{
        color: accent,
        background: `color-mix(in srgb, ${stroke} 38%, transparent)`,
        borderColor: `color-mix(in srgb, ${stroke} 90%, transparent)`,
      }}
      title={addresses.join(', ')}
    >
      <KindGlyph kind="ElasticIp" className="size-2.5 shrink-0" />
      <span className="truncate">
        {addresses[0]}
        {addresses.length > 1 ? ` +${addresses.length - 1}` : ''}
      </span>
    </span>
  );
}

/**
 * VPC 网络/设备图：VPC 框 → 子网泳道 → 主机小图标块。
 *
 * 借鉴云厂商资源图（AWS VPC Resource Map / Azure Network Watcher）：
 * - 容器只表达归属，一个 VPC 框 + 每子网一条泳道；
 * - 主机是紧凑图标块（图标 / 名字 / 私网 IP / 公网 IP），不是数据卡；
 * - 进程数、agentd 等明细留给点击后的主机视图，不往图里塞；
 * - 没有主机的子网默认折叠成一行摘要，避免空框把画布撑长。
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
  // 空子网默认折叠；展开后重算版式。
  const [showEmpty, setShowEmpty] = useState(false);
  // 换 VPC（或从单 VPC 切到全视角）时回到「折叠空子网」的默认态；同一批域的 60s
  // 刷新不重置 —— 所以比的是**域集合**，不是第一张图的域。
  const domainKey = useMemo(
    () =>
      graph.nodes
        .filter((node) => node.objectKind === 'NetworkDomain')
        .map((node) => node.id)
        .sort()
        .join(','),
    [graph.nodes],
  );
  useEffect(() => setShowEmpty(false), [domainKey]);
  const layout = useMemo(
    () => computeNetworkDomainLayout(graph, { hideEmptySegments: !showEmpty }),
    [graph, showEmpty],
  );
  const nodesById = useMemo(
    () => new Map(graph.nodes.map((node) => [node.id, node])),
    [graph],
  );

  // 多网卡主机卡片上要显示**它所在那条泳道的 IP**，不是随便取第一条网卡地址。
  const hostEndpoint = useMemo(() => {
    const assigned = layout?.segmentByHost ?? {};
    const map = new Map<string, string>();
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'host_network_assoc') continue;
      const ipAddr = edge.properties?.ipAddr;
      if (typeof ipAddr !== 'string' || !ipAddr) continue;
      const current = map.get(edge.source);
      if (!current || assigned[edge.source] === edge.target) {
        map.set(edge.source, ipAddr);
      }
    }
    return map;
  }, [graph.edges, layout]);

  // 多网卡主机：卡片上标「×N 网段」，不再画满屏穿框虚线。
  const nicCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'host_network_assoc') continue;
      map.set(edge.source, (map.get(edge.source) ?? 0) + 1);
    }
    return map;
  }, [graph.edges]);

  // 主机 → 绑在它上面的 EIP，直接作为卡片里的一行。
  const hostEips = useMemo(() => {
    const eipNodes = new Map(
      graph.nodes
        .filter((node) => node.objectKind === 'ElasticIp')
        .map((node) => [node.id, node]),
    );
    const map = new Map<string, HostProcessTopologyNode[]>();
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'eip_host_assoc') continue;
      const eip = eipNodes.get(edge.source);
      if (!eip) continue;
      const list = map.get(edge.target) ?? [];
      list.push(eip);
      map.set(edge.target, list);
    }
    return map;
  }, [graph]);

  if (!layout) {
    return (
      <GraphRoot theme={theme} className={className}>
        <div className="flex min-h-[240px] flex-1 items-center justify-center text-[12px] text-ink-faint">
          这张图不是单个 VPC 的网络视图
        </div>
      </GraphRoot>
    );
  }

  const { positions, containers, emptySegments } = layout;
  // 每个 VPC 框自己的子网数（含折叠的空子网）：全视角里多个框各算各的，
  // 不能像单 VPC 时那样报全图的子网总数。
  const segmentCountByDomain = useMemo(() => {
    const counts = new Map<string, number>();
    const domainIds = new Set(
      graph.nodes.filter((node) => node.objectKind === 'NetworkDomain').map((node) => node.id),
    );
    for (const edge of graph.edges) {
      if (edge.edgeKind !== 'network_domain_assoc') continue;
      if (!domainIds.has(edge.target)) continue;
      counts.set(edge.target, (counts.get(edge.target) ?? 0) + 1);
    }
    // 单个 VPC 的老图没有归属边：整张图的子网都算它的。
    if (counts.size === 0 && domainIds.size === 1) {
      const [only] = [...domainIds];
      counts.set(only, graph.nodes.filter((node) => node.objectKind === 'NetworkSegment').length);
    }
    return counts;
  }, [graph]);

  const minX = Math.min(...containers.map((box) => box.x));
  const minY = Math.min(...containers.map((box) => box.y));
  const maxX = Math.max(...containers.map((box) => box.x + box.width));
  const maxY = Math.max(...containers.map((box) => box.y + box.height));
  const offsetX = MARGIN - minX;
  const offsetY = MARGIN - minY;
  const width = maxX - minX + MARGIN * 2;
  const height = maxY - minY + MARGIN * 2;

  // 画布比容器宽时按比例缩到刚好放下。
  //
  // 全视角把多个 VPC 并成一排后很容易超宽，而横向滚动会把右侧整列 VPC 藏在外面 ——
  // 用户看到的是「少了几个域」。只缩不放（scale ≤ 1）：单 VPC 图保持原尺寸。
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const update = () => {
      // 减掉容器的左右 padding（`p-4`）。
      const available = element.clientWidth - 32;
      if (available <= 0) return;
      setScale(Math.min(1, available / width));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);

  return (
    <GraphRoot theme={theme} className={className}>
      <div ref={hostRef} className="atlas-canvas h-full min-h-0 flex-1 overflow-auto p-4">
        <div className="flex flex-col gap-3">
          <div className="mx-auto" style={{ width: width * scale, height: height * scale }}>
            <div
              className="relative"
              style={{
                width,
                height,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            >
              {containers.map((box) => {
                const node = nodesById.get(box.id);
                const style = getNodeStyle(box.objectKind);
                const isDomain = box.objectKind === 'NetworkDomain';
                const isUnassigned = box.id === 'network-domain:unassigned';
                const cidr =
                  typeof node?.properties.cidr === 'string' ? node.properties.cidr : undefined;
                return (
                  <div
                    key={box.id}
                    className="absolute rounded-xl"
                    style={{
                      left: box.x + offsetX,
                      top: box.y + offsetY,
                      width: box.width,
                      height: box.height,
                      border: `${isDomain ? 2 : 1}px ${isDomain ? 'dashed' : 'solid'} ${style.stroke}`,
                      background: `color-mix(in srgb, ${style.fill} ${isDomain ? 30 : 45}%, transparent)`,
                    }}
                  >
                    <div
                      className="absolute left-3 top-1.5 flex items-center gap-2 text-[11px]"
                      style={{ color: style.accent }}
                    >
                      <span
                        style={{ background: style.fill, color: style.stroke }}
                        className="rounded p-0.5"
                      >
                        <KindGlyph kind={box.objectKind} className="size-3.5" />
                      </span>
                      {isDomain ? (
                        <span className="font-semibold">
                          {box.label}
                          <span className="ml-2 font-normal text-ink-mute">
                            {segmentCountByDomain.get(box.id) ?? 0} 子网 · {box.hostCount} 台主机
                          </span>
                        </span>
                      ) : isUnassigned || !node || !onOpenNetwork ? (
                        <span className="font-semibold">
                          {box.label}
                          <span className="ml-2 font-normal text-ink-mute">
                            {cidr && cidr !== box.label ? `${cidr} · ` : ''}
                            {box.hostCount} 台
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="font-semibold underline-offset-2 hover:underline"
                          onClick={() => onOpenNetwork(node.objectId)}
                        >
                          {box.label}
                          <span className="ml-2 font-normal text-ink-mute">
                            {cidr && cidr !== box.label ? `${cidr} · ` : ''}
                            {box.hostCount} 台
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {graph.nodes.map((node) => {
                if (node.objectKind !== 'HostInventory') return null;
                const point = positions[node.id];
                if (!point) return null;
                const selected = selectedNodeId === node.id;
                const address = hostEndpoint.get(node.id) ?? String(node.properties.ipAddr ?? '');
                const eips = hostEips.get(node.id) ?? [];
                const eipAddresses = eips.map((eip) => eip.label);
                const wanIps = hostWanIpAddresses(node, eipAddresses);
                const nics = nicCount.get(node.id) ?? 0;
                const style = getNodeStyle(node.objectKind);
                const cardStyle: CSSProperties = {
                  left: point.x - NETWORK_DOMAIN_TILE.width / 2 + offsetX,
                  top: point.y - NETWORK_DOMAIN_TILE.height / 2 + offsetY,
                  width: NETWORK_DOMAIN_TILE.width,
                  height: NETWORK_DOMAIN_TILE.height,
                  borderColor: selected ? 'var(--color-brand)' : 'var(--card-border)',
                  boxShadow: selected
                    ? '0 0 0 2px color-mix(in srgb, var(--color-brand) 45%, transparent)'
                    : 'var(--card-shadow)',
                };
                const body = (
                  <>
                    <span className="flex min-w-0 items-center gap-1">
                      <span
                        className="shrink-0 rounded p-0.5"
                        style={{ background: style.fill, color: style.stroke }}
                      >
                        <KindGlyph kind={node.objectKind} className="size-3" />
                      </span>
                      <span className="truncate text-[11px] font-semibold text-ink" title={node.label}>
                        {node.label}
                      </span>
                    </span>
                    <span className="truncate font-mono text-[10px] text-ink-mute">
                      {address || '未上报地址'}
                    </span>
                    <PublicIpRow
                      addresses={eipAddresses}
                      accent="var(--node-eip-accent)"
                      stroke="var(--node-eip-stroke)"
                    />
                    <PublicIpRow
                      addresses={wanIps}
                      accent="var(--node-wanip-accent)"
                      stroke="var(--node-wanip-stroke)"
                    />
                    {nics > 1 ? (
                      <span className="text-[9px] text-ink-faint">×{nics} 网段</span>
                    ) : null}
                  </>
                );

                // 只要调用方能选中或能打开，就不该把卡片画成不可点的 div。
                if (onSelectNode || onOpenHost) {
                  return (
                    <button
                      key={node.id}
                      type="button"
                      className="absolute flex flex-col overflow-hidden rounded-lg border bg-surface p-1.5 text-left"
                      style={cardStyle}
                      onClick={() => onSelectNode?.(node.id)}
                      onDoubleClick={onOpenHost ? () => onOpenHost(node.objectId) : undefined}
                    >
                      {body}
                    </button>
                  );
                }
                return (
                  <div
                    key={node.id}
                    className="absolute flex flex-col overflow-hidden rounded-lg border bg-surface p-1.5 text-left"
                    style={cardStyle}
                  >
                    {body}
                  </div>
                );
              })}
            </div>
          </div>

          {emptySegments.length > 0 ? (
            <div className="flex items-center gap-2 text-[11px] text-ink-faint" style={{ maxWidth: width }}>
              <button
                type="button"
                className="shrink-0 rounded border px-1.5 py-0.5 hover:border-line-strong"
                onClick={() => setShowEmpty((value) => !value)}
              >
                {showEmpty ? '收起' : '展开'} {emptySegments.length} 个空子网
              </button>
              <span className="truncate">
                {emptySegments.map((segment) => segment.cidr ?? segment.label).join(' · ')}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </GraphRoot>
  );
}
