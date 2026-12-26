import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { TopologyViewState } from '../view/useTopologyView';
import type { Theme } from '../types/theme';
import GraphRoot from './GraphRoot';
import TopologyCanvas from './TopologyCanvas';
import CanvasToolbar from './CanvasToolbar';
import FocusBar from './FocusBar';
import NodeDetailPanel from './NodeDetailPanel';
import NetworkBar from './NetworkBar';
import BackBar from './BackBar';

type Props = {
  view: TopologyViewState;
  theme: Theme;
  className?: string;
};

/**
 * 画布 + 工具条 + 聚焦条 + 详情抽屉。
 *
 * 这是「一张拓扑图」的完整视觉，不含产品外壳（顶栏 / 左栏 / 状态栏）。
 * 宿主把它放进自己的布局里即可；它自带 `GraphRoot`，所以外层不需要再包一层。
 */
export default function TopologyCanvasView({ view, theme, className = '' }: Props) {
  // 「居中」是一次性指令：nonce 变化即触发，点同一个按钮也能重复居中。
  const [centerTarget, setCenterTarget] = useState<{
    nodeId: string | null;
    nonce: number;
    inset: number;
  } | null>(null);

  // 详情卡贴着节点弹，所以要量画布与卡片的位置；挪窗口 / 换节点时重新量。
  const stageRef = useRef<HTMLDivElement>(null);
  const [cardBox, setCardBox] = useState<{ id: string; style: CSSProperties } | null>(null);

  // 主机详情与其他节点并回同一套悬浮详情卡（长按 / 快捷操作弹卡）。
  const cardNode = view.cardNode;

  // 主机拓扑可能与当前图不同步（切主机时旧请求还在返回）：只在它真的属于
  // 当前单主机图时才拿来渲染主机卡 / 暴露面信息卡，避免串用旧主机的数据。
  const singleHostNodes = view.graphNodes.filter((node) => node.objectKind === 'HostInventory');
  const activeHostTopology =
    singleHostNodes.length === 1 &&
    view.hostTopology &&
    view.hostTopology.host.id === singleHostNodes[0].objectId
      ? view.hostTopology
      : null;

  const openDetailCard = (nodeId: string) => {
    const node = view.displayGraph?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    view.openCard(nodeId);
  };

  useEffect(() => {
    const node = cardNode;
    const stage = stageRef.current;
    if (!node || !stage) {
      setCardBox(null);
      return;
    }
    const place = () => {
      const box = stage.getBoundingClientRect();
      const card = stage.querySelector<HTMLElement>(
        `[data-node-id="${node.id.replace(/"/g, '\\"')}"]`,
      );
      const rect = card?.getBoundingClientRect();
      const PAD = 12;
      const GAP = 12;
      const CARD_W = 340;
      // 默认在节点右侧；右边放不下就翻到左侧，再不行就贴右边缘。
      let left = rect ? rect.right - box.left + GAP : box.width - CARD_W - PAD;
      if (left + CARD_W > box.width - PAD) {
        left = rect ? rect.left - box.left - CARD_W - GAP : box.width - CARD_W - PAD;
      }
      const top = Math.max(PAD, Math.min(rect ? rect.top - box.top : PAD, box.height - 240));
      setCardBox({
        id: node.id,
        style: {
          left: Math.max(PAD, Math.min(left, box.width - CARD_W - PAD)),
          top,
          maxHeight: Math.max(240, box.height - top - PAD),
        },
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [cardNode]);

  const requestCenter = (nodeId: string | null) => {
    setCenterTarget({
      nodeId,
      nonce: Date.now(),
      // 详情现在是悬浮卡，不占列，居中不需要让位。
      inset: 0,
    });
  };

  // 有下钻路径就出面包屑：每一段都能点回去。
  const drilled = view.path.length > 0;

  return (
    <GraphRoot theme={theme} className={className}>
      <div className="relative min-w-0 flex-1" ref={stageRef}>
        <TopologyCanvas
          graph={view.displayGraph}
          selectedNodeId={view.selectedNodeId}
          onSelectNode={view.selectNode}
          searchQuery={view.searchQuery}
          layerVisibility={view.layerVisibility}
          processFilter={view.processFilter}
          networkFilter={view.networkFilter}
          agentFilter={view.isOverview ? view.agentFilter : 'all'}
          networkFocusId={view.networkFocus?.id ?? null}
          scannedAt={view.scannedAt}
          hostArch={activeHostTopology?.host.arch ?? null}
          hostTopology={activeHostTopology}
          loading={view.loading}
          theme={theme}
          telemetry={view.telemetry}
          focusNodeId={view.focusNodeId}
          onFocusNode={view.focusNode}
          onLongPress={openDetailCard}
          cardOpen={Boolean(cardNode)}
          hostMetrics={view.hostMetrics}
          onOpenHost={view.drillIntoHost}
          centerTarget={centerTarget}
          onRequestCenter={(nodeId) => requestCenter(nodeId)}
          onOpenNetwork={view.openNetwork}
          onOpenService={view.openService}
          onOpenHostServices={view.openHostServices}
          hostServicesOnly={view.isHostServices}
        />

        {/* 顶栏与状态条钉在同一列：它们是一组「当前视图的控制」，不该各自飘在图上。 */}
        <div className="pointer-events-none absolute left-4 top-4 z-20 flex flex-col items-start gap-2">
          <CanvasToolbar
            searchQuery={view.searchQuery}
            onSearchChange={view.setSearch}
            layerVisibility={view.layerVisibility}
            layers={view.layers}
            onToggleLayer={view.toggleLayer}
            matchCount={view.matchCount}
            showProcessFilter={view.kinds.includes('ProcessGroup') || view.kinds.includes('ProcessRuntime')}
            processFilter={view.processFilter}
            onProcessFilterChange={(filter) => {
              view.setProcessFilter(filter);
              // 被过滤掉的节点不该继续占着详情抽屉。
              view.selectNode(null);
            }}
            showNetworkFilter={view.kinds.includes('NetworkSegment')}
            networkFilter={view.networkFilter}
            onNetworkFilterChange={(filter) => {
              view.setNetworkFilter(filter);
              view.selectNode(null);
            }}
            showAgentFilter={view.isOverview}
            agentFilter={view.agentFilter}
            agentCounts={view.agentCounts}
            onAgentFilterChange={(filter) => {
              view.setAgentFilter(filter);
              // 被过滤掉的主机不该继续占着详情卡。
              view.selectNode(null);
            }}
          />

          <div className="flex items-center gap-2">
            {drilled ? <BackBar path={view.path} onGoTo={view.goTo} /> : null}
            {view.hostId ? (
              <button
                type="button"
                onClick={() => view.openHostServices(view.hostId)}
                aria-pressed={view.isHostServices}
                data-active={view.isHostServices}
                title={
                  view.isHostServices
                    ? '当前是服务简化图，点击返回主机拓扑'
                    : '只看这台主机上的服务（主机 → 服务）'
                }
                className="floating-bar pointer-events-auto flex h-9 items-center rounded-[10px] px-2.5 text-[11px] font-medium text-ink-soft transition-colors hover:text-ink"
              >
                服务
              </button>
            ) : null}
          </div>
          {view.focusedNode && (
            <FocusBar
              label={view.focusLabel}
              onExit={view.clearFocus}
              onCenter={() => requestCenter(view.focusNodeId ?? view.selectedNodeId)}
            />
          )}
          {view.networkFocus && (
            <NetworkBar
              label={view.networkFocus.label}
              hostCount={view.networkFocus.hostCount}
              onClear={view.clearNetworkFocus}
            />
          )}
        </div>

        {view.error && (
          <div className="absolute bottom-4 left-4 z-30 flex max-w-md items-start gap-2 rounded-[10px] border border-danger-line bg-danger-soft px-3 py-2 text-[11px] text-danger-strong shadow-[0_8px_24px_-12px_rgba(16,24,40,0.25)]">
            <span className="mt-px shrink-0 font-semibold">出错</span>
            <span className="min-w-0 break-all">{view.error}</span>
            <button
              type="button"
              onClick={view.clearError}
              className="ml-auto shrink-0 rounded px-1 text-danger hover:text-danger-strong"
              aria-label="关闭错误提示"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      <NodeDetailPanel
        variant="card"
        style={cardBox?.style}
        node={cardBox?.id === cardNode?.id ? cardNode : null}
        graph={view.displayGraph}
        hostTopology={view.hostTopology}
        processViewMode={view.processViewMode}
        loadedProcessGroups={view.loadedProcessGroups}
        onClose={view.closeCard}
        onCenter={() => requestCenter(cardNode?.id ?? null)}
        onOpenNetwork={view.openNetwork}
        onOpenService={view.openService}
        onFocusHost={(hostObjectId) => view.setHostId(hostObjectId)}
        status={view.selectedStatus}
        telemetry={view.selectedTelemetry}
        demo={view.telemetry.demo}
        focused={Boolean(cardNode && view.focusNodeId === cardNode.id)}
        onFocus={() => cardNode && view.focusNode(cardNode.id)}
        onExitFocus={view.clearFocus}
      />
    </GraphRoot>
  );
}
