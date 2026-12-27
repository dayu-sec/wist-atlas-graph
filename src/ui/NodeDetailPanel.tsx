import type { CSSProperties } from 'react';
import type {
  HostExposureFact,
  HostProcessTopologyGraph,
  HostProcessTopologyNode,
  HostTopologyDto,
  LoadedProcessGroupsState,
} from '../index';
import { getNodeStyle } from '../index';
import { hasAgentd } from '../index';
import { formatAddressFamily, foldedServiceInstances, parseTopPrograms } from '../index';
import { basename, formatCount, formatRelative, truncate } from '../index';
import { formatMbps, type NodeTelemetry } from '../index';
import {
  EXPOSURE_ATTRIBUTION_LABELS,
  EXPOSURE_DIRECTION_LABELS,
  EXPOSURE_LEVEL_LABELS,
  EXPOSURE_OUTCOME_META,
  EXPOSURE_SCOPE_LABELS,
  EXPOSURE_SCOPE_ORDER,
  EXPOSURE_THREAT_META,
} from '../index';
import type { NodeStatus } from '../index';
import { ArrowRightIcon, CenterIcon, ChevronRight, CloseIcon, FocusIcon, KindGlyph } from './icons';
import Sparkline from './Sparkline';
import { StatusPill } from './StatusDot';

/** 容器详情里最多列多少个进程。节点上几十个进程是常态，面板不是清单。 */
const CONTAINER_PROCESS_LIMIT = 8;
/** 主机详情里暴露面监听的展示上限（完整集合看接口返回）。 */
const EXPOSURE_LISTENER_LIMIT = 12;
const EXPOSURE_REACHABILITY_LIMIT = 12;

type Props = {
  node: HostProcessTopologyNode | null;
  graph: HostProcessTopologyGraph | null;
  hostTopology: HostTopologyDto | null;
  processViewMode: 'overview' | 'expanded' | 'loading' | null;
  loadedProcessGroups: LoadedProcessGroupsState | null;
  onClose: () => void;
  /** 把当前卡片放回画布中心（详情抽屉会盖住右侧，居中要按抽屉宽度让位）。 */
  onCenter?: () => void;
  /** 网段节点：切到「这个网段里有哪些机器」。 */
  onOpenNetwork?: (segmentObjectId: string) => void;
  /** 服务节点：切到「这个服务跑在哪些主机上」。 */
  onOpenService?: (serviceObjectId: string) => void;
  /** 主机节点：在网段视图里反着切回那台主机的聚焦图。 */
  onFocusHost?: (hostObjectId: string) => void;
  status: NodeStatus | null;
  telemetry?: NodeTelemetry;
  demo: boolean;
  focused: boolean;
  onFocus: () => void;
  onExitFocus: () => void;
  /** 展示形态：`drawer` = 贴右边整高（默认）；`card` = 浮在节点旁的卡片。 */
  variant?: 'drawer' | 'card';
  /** 卡片模式下由画布给的位置 / 最大高度。 */
  style?: CSSProperties;
};

export default function NodeDetailPanel({
  node,
  graph,
  hostTopology,
  processViewMode,
  loadedProcessGroups,
  onClose,
  onCenter,
  onOpenNetwork,
  onOpenService,
  onFocusHost,
  status,
  telemetry,
  demo,
  focused,
  onFocus,
  onExitFocus,
  variant = 'drawer',
  style: boxStyle,
}: Props) {
  if (!node) return null;

  const style = getNodeStyle(node.objectKind);
  const title =
    node.objectKind === 'ProcessGroup'
      ? basename(String(node.properties.executable ?? node.label))
      : node.objectKind === 'ProcessSummary'
        ? '运行时'
        : node.label;

  return (
    <aside
      style={boxStyle}
      className={
        variant === 'card'
          ? 'node-detail-card bg-shell absolute z-30 flex w-[340px] flex-col overflow-hidden rounded-xl border'
          : 'bg-shell absolute inset-y-0 right-0 z-30 flex w-[336px] flex-col border-l border-line shadow-[-12px_0_32px_-24px_rgba(0,0,0,0.45)]'
      }
    >
      <header className="flex items-start gap-2.5 border-b border-line px-4 py-3.5">
        <span
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[8px]"
          style={{ backgroundColor: style.fill, color: style.stroke }}
          aria-hidden
        >
          <KindGlyph kind={node.objectKind} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[9.5px] font-medium uppercase leading-none tracking-[0.08em] text-ink-faint">
            {style.label}
          </div>
          <h3 className="mt-1 truncate text-[13px] font-semibold leading-4 text-ink" title={title}>
            {title}
          </h3>
          <div className="mt-1.5 flex items-center gap-2">
            {status ? <StatusPill status={status} /> : null}
            {focused ? (
              <span className="rounded-full border border-brand-line bg-brand-soft px-2 py-0.5 text-[9.5px] font-medium text-brand-strong">
                聚焦中
              </span>
            ) : null}
          </div>
        </div>
        {onCenter ? (
          <button
            type="button"
            onClick={onCenter}
            aria-label="居中显示"
            title="把这张卡片放回画布中心"
            className="flex size-7 shrink-0 items-center justify-center rounded-[7px] text-ink-faint transition-colors hover:bg-subtle hover:text-ink-soft"
          >
            <CenterIcon className="size-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="-mr-1 flex size-7 shrink-0 items-center justify-center rounded-[7px] text-ink-faint transition-colors hover:bg-subtle hover:text-ink-soft"
        >
          <CloseIcon className="size-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <TelemetrySection node={node} telemetry={telemetry} demo={demo} />

        {node.objectKind === 'HostInventory' && hostTopology?.host.id === node.objectId ? (
          <HostDetail topology={hostTopology} node={node} onOpenService={onOpenService} />
        ) : node.objectKind === 'NetworkSegment' ? (
          <NetworkDetail node={node} graph={graph} />
        ) : node.objectKind === 'ServiceEntity' ? (
          <ServiceDetail node={node} graph={graph} />
        ) : node.objectKind === 'ContainerRuntime' ? (
          <ContainerDetail node={node} graph={graph} hostTopology={hostTopology} />
        ) : node.objectKind === 'ProcessSummary' ? (
          <RuntimeDetail node={node} />
        ) : node.objectKind === 'ProcessGroup' ? (
          <ProcessGroupDetail
            node={node}
            processViewMode={processViewMode}
            loadedProcessGroups={loadedProcessGroups}
          />
        ) : (
          <PropertiesDetail node={node} />
        )}

        {node.objectKind === 'NetworkSegment' && onOpenNetwork ? (
          <DrillButton onClick={() => onOpenNetwork(node.objectId)}>
            查看该网段里的主机
          </DrillButton>
        ) : null}
        {node.objectKind === 'ServiceEntity' && onOpenService ? (
          <DrillButton onClick={() => onOpenService(node.objectId)}>
            查看监听详情
          </DrillButton>
        ) : null}
        {node.objectKind === 'HostInventory' && onFocusHost ? (
          <DrillButton onClick={() => onFocusHost(node.objectId)}>
            聚焦这台主机
          </DrillButton>
        ) : null}
      </div>

      <div className="border-t border-line px-4 py-3">
        <button
          type="button"
          onClick={focused ? onExitFocus : onFocus}
          className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-colors ${
            focused
              ? 'border border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-elevated'
              : 'bg-brand text-white hover:bg-brand-strong'
          }`}
        >
          <FocusIcon className="size-3.5" />
          {focused ? '退出聚焦' : '在图中聚焦'}
        </button>
      </div>
    </aside>
  );
}

function DrillButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-4 flex w-full items-center justify-between rounded-lg border border-line bg-elevated px-3 py-2 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-brand/40 hover:bg-surface hover:text-brand"
    >
      {children}
      <ArrowRightIcon className="size-3.5" />
    </button>
  );
}

/**
 * 详情面板顶部的遥测区：主机/网段给吞吐，运行时给进程状态分布和趋势。
 * 没有遥测时只留一行说明，不画空图。
 */
export function TelemetrySection({
  node,
  telemetry,
  demo,
}: {
  node: HostProcessTopologyNode;
  telemetry?: NodeTelemetry;
  demo: boolean;
}) {
  const relevant =
    node.objectKind === 'HostInventory' ||
    node.objectKind === 'NetworkSegment' ||
    node.objectKind === 'ProcessSummary';
  if (!relevant) return null;

  if (!telemetry) {
    return (
      <div className="mb-4 rounded-lg border border-dashed border-line px-3 py-2 text-[10px] text-ink-faint">
        遥测未接入 · 流量与趋势暂不可用
      </div>
    );
  }

  if (node.objectKind === 'ProcessSummary' && telemetry.state) {
    const total =
      telemetry.state.running + telemetry.state.sleeping + telemetry.state.other || 1;
    const pct = (value: number) => `${Math.max(0, (value / total) * 100)}%`;
    return (
      <section className="mb-4">
        <h4 className="mb-2 flex items-center gap-1.5 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
          进程状态{demo ? <span className="text-warn-strong">· 示例</span> : null}
        </h4>
        <div className="flex h-[7px] overflow-hidden rounded-full bg-subtle">
          <i className="bg-ok" style={{ width: pct(telemetry.state.running) }} />
          <i className="bg-info" style={{ width: pct(telemetry.state.sleeping) }} />
          <i className="bg-warn" style={{ width: pct(telemetry.state.other) }} />
        </div>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[9px] text-ink-mute">
          <span className="flex items-center gap-1">
            <i className="size-1 rounded-full bg-ok" /> 运行 {formatCount(telemetry.state.running)}
          </span>
          <span className="flex items-center gap-1">
            <i className="size-1 rounded-full bg-info" /> 休眠 {formatCount(telemetry.state.sleeping)}
          </span>
          <span className="flex items-center gap-1">
            <i className="size-1 rounded-full bg-warn" /> 其他 {formatCount(telemetry.state.other)}
          </span>
        </div>
        {telemetry.stateHistory && telemetry.stateHistory.length > 1 ? (
          <div className="mt-2.5 rounded-lg border border-line bg-elevated px-2.5 pb-1.5 pt-2">
            <div className="flex items-baseline justify-between text-[9px] text-ink-faint">
              <span>进程数 · 近 15 分钟</span>
              <span>{demo ? '示例' : ''}</span>
            </div>
            <Sparkline values={telemetry.stateHistory} height={38} className="mt-1" />
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section className="mb-4">
      <h4 className="mb-2 flex items-center gap-1.5 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
        吞吐{demo ? <span className="text-warn-strong">· 示例</span> : null}
      </h4>
      <div className="rounded-lg border border-line bg-elevated px-3 py-2.5">
        <div className="flex items-baseline gap-3">
          <span className="tnum text-[18px] font-semibold leading-6 text-ink">
            {formatMbps(telemetry.inMbps)}
            <span className="ml-0.5 text-[9px] font-normal text-ink-faint">MB/s ↓</span>
          </span>
          <span className="tnum text-[11px] text-ink-mute">
            {formatMbps(telemetry.outMbps)} ↑
          </span>
          {telemetry.latencyMs != null ? (
            <span className="ml-auto text-[9.5px] text-ink-faint">延迟 {telemetry.latencyMs}ms</span>
          ) : null}
        </div>
        {telemetry.history && telemetry.history.length > 1 ? (
          <Sparkline values={telemetry.history} height={42} className="mt-1.5" />
        ) : null}
      </div>
    </section>
  );
}

export function HostDetail({
  topology,
  node,
  onOpenService,
  /** 宽版（主机页下方常驻块）：两列卡片布局；默认窄版给悬浮详情卡用。 */
  wide = false,
}: {
  topology: HostTopologyDto
  /** 节点的 `properties` 里带端侧标记（`agentd` / `agentdHealth` / `agentdObservedAt`）。 */
  node: HostProcessTopologyNode
  onOpenService?: (serviceObjectId: string) => void
  wide?: boolean
}) {
  const os = [topology.host.osName, topology.host.osVersion].filter(Boolean).join(' ');
  const containers = topology.containers ?? [];
  const services = topology.services ?? [];
  const segments = topology.networkSegments ?? [];
  const processGroups = topology.processGroups ?? [];

  const basicSection = (
    <Section title="基本信息">
      <Field label="系统">{os || '未采集'}</Field>
      <Field label="架构">{topology.host.arch ?? '未采集'}</Field>
      <Field label="机器 ID">
        <span className="font-mono text-[10px] break-all">{topology.host.machineId ?? '—'}</span>
      </Field>
      <Field label="云实例">
        {topology.host.cloudInstanceId ? (
          <span className="font-mono text-[10px] break-all">
            {topology.host.cloudInstanceId}
            {topology.host.cloudAccount ? (
              <span className="text-ink-faint"> · {topology.host.cloudAccount}</span>
            ) : null}
          </span>
        ) : (
          '未归并到云账号'
        )}
      </Field>
      <Field label="端侧">
        {hasAgentd(node) ? (
          <span>
            agentd
            {typeof node.properties.agentdHealth === 'string' ? (
              <span className="text-ink-faint"> · {node.properties.agentdHealth}</span>
            ) : null}
            {typeof node.properties.agentdObservedAt === 'string' ? (
              <span className="text-ink-faint">
                {' '}
                · 最近 {formatRelative(node.properties.agentdObservedAt)}
              </span>
            ) : null}
          </span>
        ) : (
          <span className="text-ink-faint">未检测到 agentd（只有云采集）</span>
        )}
      </Field>
    </Section>
  );

  const scaleSection = (
    <Section title="规模">
      <div className="atlas-grid grid-cols-2 gap-2">
        <Metric label="网段" value={segments.length} />
        <Metric label="进程" value={topology.processes.length} />
        <Metric label="容器" value={containers.length} />
        <Metric label="服务" value={services.length} />
      </div>
    </Section>
  );

  const exposureSection = (
    <Section title="暴露面">
      <ExposureDetail exposure={topology.exposureFact} wide={wide} />
    </Section>
  );

  const interfacesSection = (
    <FoldSection title={`网络接口（${segments.length}）`} defaultOpen>
      {segments.length === 0 ? (
        <p className="text-[11px] text-ink-faint">没有采集到网络接口</p>
      ) : (
        <ul className={wide ? 'atlas-grid grid-cols-2 gap-1.5' : 'space-y-1'}>
          {segments.map((segment, index) => {
            const name = String(segment.name ?? segment.cidr ?? '-');
            const family = formatAddressFamily(segment.address_family);
            return (
              <li
                key={`${String(segment.network_segment_id ?? index)}`}
                className="flex items-center justify-between gap-2 rounded-[8px] bg-elevated px-2.5 py-1.5"
              >
                <span className="truncate font-mono text-[10.5px] text-ink-soft" title={name}>
                  {truncate(name, 30)}
                </span>
                {family && (
                  <span className="shrink-0 text-[9px] font-medium uppercase tracking-[0.06em] text-ink-faint">
                    {family}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </FoldSection>
  );

  const containersSection = (
    <FoldSection title={`容器（${containers.length}）`} defaultOpen>
      {containers.length === 0 ? (
        <p className="text-[11px] text-ink-faint">没有采集到这个主机上的容器</p>
      ) : (
        <ul className={wide ? 'atlas-grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
          {containers.map((container) => {
            const shortId = container.container_id.slice(0, 12);
            const rawName = container.container_name ?? container.container_id;
            const title = container.pod_name ?? (rawName.length > 24 ? shortId : rawName);
            const meta = [container.k8s_namespace, container.runtime_type]
              .filter(Boolean)
              .join(' · ');
            return (
              <li
                key={container.container_id}
                className="rounded-[8px] border border-line-soft bg-elevated px-2.5 py-1.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className="truncate text-[11px] font-medium text-ink-soft"
                    title={container.pod_name ?? rawName}
                  >
                    {title}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[9.5px] text-ink-faint"
                    title={container.container_id}
                  >
                    {title === shortId ? container.runtime_type : shortId}
                  </span>
                </div>
                {meta ? (
                  <div className="mt-0.5 truncate text-[9.5px] leading-3 text-ink-mute">{meta}</div>
                ) : null}
                {container.image_ref ? (
                  <div
                    className="mt-0.5 truncate font-mono text-[9.5px] leading-3 text-ink-faint"
                    title={container.image_ref}
                  >
                    {container.image_ref}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </FoldSection>
  );

  const servicesSection = (
    <FoldSection title={`服务（${services.length}）`} defaultOpen>
      {services.length === 0 ? (
        <p className="text-[11px] text-ink-faint">没有采集到这个主机上的服务</p>
      ) : (
        <ul className={wide ? 'atlas-grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
          {services.map((item, index) => {
            const serviceId = asString(item.service?.service_id);
            const name = asString(item.service?.name) ?? '未命名服务';
            const serviceType = asString(item.service?.service_type);
            const endpoints = serviceEndpoints(item);
            const instanceCount = item.instances?.length ?? 0;
            const primaryRank = typeof item.primary_rank === 'number' ? item.primary_rank : 0;
            const primaryReasons = Array.isArray(item.primary_reasons)
              ? item.primary_reasons.filter((reason): reason is string => typeof reason === 'string')
              : [];
            const primaryTitle =
              primaryRank > 0
                ? [
                    `主服务 TOP${primaryRank}`,
                    primaryReasons.length > 0 ? primaryReasons.join(' · ') : null,
                  ]
                    .filter(Boolean)
                    .join('：')
                : undefined;
            const body = (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[11px] font-medium text-ink-soft" title={name}>
                      {name}
                    </span>
                    {primaryRank > 0 ? (
                      <span
                        className="shrink-0 rounded-[4px] bg-brand px-1.5 py-0.5 text-[8.5px] font-semibold leading-none text-white"
                        title={primaryTitle}
                      >
                        主服务 TOP{primaryRank}
                      </span>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[9.5px] text-ink-faint">
                    {instanceCount > 0 ? `${instanceCount} 个实例` : '无实例'}
                  </span>
                </div>
                {serviceType ? (
                  <div className="mt-0.5 text-[9.5px] leading-3 text-ink-faint">{serviceType}</div>
                ) : null}
                {endpoints.length > 0 ? (
                  <div className="mt-0.5 font-mono text-[9.5px] leading-3 text-ink-mute">
                    {endpoints.join(' · ')}
                  </div>
                ) : (
                  <div className="mt-0.5 text-[9.5px] leading-3 text-ink-faint">未采集到监听端口</div>
                )}
              </>
            );
            return serviceId && onOpenService ? (
              <li key={serviceId}>
                <button
                  type="button"
                  onClick={() => onOpenService(serviceId)}
                  title="查看服务监听详情"
                  className={`w-full rounded-[8px] border px-2.5 py-1.5 text-left transition-colors ${
                    primaryRank > 0
                      ? 'border-brand/40 bg-brand-soft hover:bg-surface'
                      : 'border-line-soft bg-elevated hover:border-brand/40 hover:bg-surface'
                  }`}
                >
                  {body}
                </button>
              </li>
            ) : (
              <li
                key={serviceId ?? `${name}-${index}`}
                className={`rounded-[8px] border px-2.5 py-1.5 ${
                  primaryRank > 0
                    ? 'border-brand/40 bg-brand-soft'
                    : 'border-line-soft bg-elevated'
                }`}
              >
                {body}
              </li>
            );
          })}
        </ul>
      )}
    </FoldSection>
  );

  const groupsSection =
    processGroups.length > 0 ? (
      <FoldSection title="进程分组 Top 5" defaultOpen>
        <ul className={wide ? 'atlas-grid grid-cols-2 gap-1.5' : 'space-y-1.5'}>
          {processGroups.slice(0, 5).map((group, index) => (
            <li
              key={`${String(group.display_name)}-${index}`}
              className={
                wide
                  ? 'flex items-baseline justify-between gap-2 rounded-[8px] bg-elevated px-2.5 py-1.5'
                  : 'flex items-baseline justify-between gap-2'
              }
            >
              <span className="truncate text-[11px] text-ink-soft" title={String(group.display_name)}>
                {String(group.display_name ?? '-')}
              </span>
              <span className="tnum shrink-0 text-[10.5px] text-ink-faint">
                {String(group.process_count ?? '-')}
              </span>
            </li>
          ))}
        </ul>
      </FoldSection>
    ) : null;

  const identSection = (
    <FoldSection title="标识" defaultOpen>
      <Field label="对象 ID">
        <span className="font-mono text-[10px] break-all">{topology.host.id}</span>
      </Field>
    </FoldSection>
  );

  if (wide) {
    const card = 'rounded-[10px] border border-line-soft px-3 py-2.5';
    return (
      <div className="space-y-3">
        <div className="atlas-grid grid-cols-2 gap-3">
          <section className={card}>{basicSection}</section>
          <section className={card}>{scaleSection}</section>
        </div>
        <section className={card}>{exposureSection}</section>
        <section className={card}>{interfacesSection}</section>
        <section className={card}>{containersSection}</section>
        <section className={card}>{servicesSection}</section>
        {groupsSection ? <section className={card}>{groupsSection}</section> : null}
        <section className={card}>{identSection}</section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {basicSection}
      {scaleSection}
      {exposureSection}
      {interfacesSection}
      {containersSection}
      {servicesSection}
      {groupsSection}
      {identSection}
    </div>
  );
}

/**
 * 网段自己只有 CIDR 和地址族；「哪个接口、哪个 IP」在 host_network_assoc 边上。
 * 详情面板要把这条边上的信息读出来，否则用户点开网段还是不知道它是怎么接进来的。
 */
function NetworkDetail({ node, graph }: { node: HostProcessTopologyNode; graph: HostProcessTopologyGraph | null }) {
  const association = graph?.edges.find(
    (edge) =>
      edge.edgeKind === 'host_network_assoc' &&
      (edge.target === node.id || edge.source === node.id),
  );
  const iface = association?.properties?.ifaceName;
  const ip = association?.properties?.ipAddr;
  const family = formatAddressFamily(node.properties.addressFamily);
  const name = String(node.properties.cidr ?? node.label);

  return (
    <div className="space-y-5">
      <Section title="接入">
        <Field label="接口">{typeof iface === 'string' ? iface : '—'}</Field>
        <Field label="地址">{typeof ip === 'string' ? ip : '—'}</Field>
        <Field label="地址族">{family || '—'}</Field>
      </Section>

      <Section title="网段">
        <Field label="CIDR">
          <span className="font-mono text-[10.5px]">{name}</span>
        </Field>
        <Field label="展示名">{node.label}</Field>
      </Section>

      <Section title="标识">
        <Field label="对象 ID">
          <span className="font-mono text-[10px] break-all">{node.objectId}</span>
        </Field>
      </Section>
    </div>
  );
}

function ServiceDetail({
  node,
  graph,
}: {
  node: HostProcessTopologyNode;
  graph: HostProcessTopologyGraph | null;
}) {
  const endpoints = endpointStrings(node.properties);
  const instanceCount = asNumber(node.properties.instanceCount);

  // 实例优先取显示装配折进服务的 `properties.instances`；未折叠的图仍从边反查。
  const instanceIds = new Set(
    (graph?.edges ?? [])
      .filter((edge) => edge.edgeKind === 'service_instance_assoc' && edge.target === node.id)
      .map((edge) => edge.source),
  );
  const folded = foldedServiceInstances(node.properties);
  const instances: { id: string; label: string; properties: Record<string, unknown> }[] =
    folded.length > 0
      ? folded
      : (graph?.nodes ?? []).filter((item) => instanceIds.has(item.id));
  const hostCount = (graph?.nodes ?? []).filter((item) => item.objectKind === 'HostInventory').length;

  return (
    <div className="space-y-5">
      <Section title="服务">
        <Field label="类型">{asString(node.properties.serviceType) ?? '—'}</Field>
        <Field label="边界">{asString(node.properties.boundary) ?? '—'}</Field>
        <Field label="外部引用">
          <span className="font-mono text-[10px] break-all">
            {asString(node.properties.externalRef) ?? '—'}
          </span>
        </Field>
      </Section>

      <Section title="规模">
        <div className="atlas-grid grid-cols-2 gap-2">
          <Metric label="实例" value={instanceCount ?? instances.length} />
          <Metric label="主机" value={hostCount} />
        </div>
      </Section>

      <Section title="监听端点">
        {endpoints.length === 0 ? (
          <p className="text-[11px] text-ink-faint">没有采集到监听地址</p>
        ) : (
          <ul className="space-y-1">
            {endpoints.map((endpoint) => (
              <li key={endpoint} className="font-mono text-[10.5px] text-ink-soft">
                {endpoint}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`运行主机（${instances.length}）`}>
        {instances.length === 0 ? (
          <p className="text-[11px] text-ink-faint">没有实例，可能已停止监听</p>
        ) : (
          <ul className="space-y-1.5">
            {instances.map((instance) => {
              const hostName = asString(instance.properties.hostName);
              const instanceEndpoints = endpointStrings(instance.properties);
              const lastSeenAt = asString(instance.properties.lastSeenAt);
              return (
                <li
                  key={instance.id}
                  className="rounded-[8px] border border-line-soft bg-elevated px-2.5 py-1.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="truncate text-[11px] font-medium text-ink-soft"
                      title={hostName ?? undefined}
                    >
                      {hostName ?? '未知主机'}
                    </span>
                    <span className="shrink-0 text-[9.5px] text-ink-faint">
                      {formatRelative(lastSeenAt)}
                    </span>
                  </div>
                  {instanceEndpoints.length > 0 && (
                    <div className="mt-0.5 font-mono text-[9.5px] leading-3 text-ink-faint">
                      {instanceEndpoints.join(' · ')}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="标识">
        <Field label="对象 ID">
          <span className="font-mono text-[10px] break-all">{node.objectId}</span>
        </Field>
      </Section>

      <GraphId id={node.id} />
    </div>
  );
}

/** 容器详情：它自己是什么（运行时/镜像/K8s 位置），里面挂了哪些服务实例与进程。 */
function ContainerDetail({
  node,
  graph,
  hostTopology,
}: {
  node: HostProcessTopologyNode;
  graph: HostProcessTopologyGraph | null;
  hostTopology: HostTopologyDto | null;
}) {
  const runtimeType = asString(node.properties.runtimeType);
  const imageRef = asString(node.properties.imageRef);
  const podName = asString(node.properties.podName);
  const k8sNamespace = asString(node.properties.k8sNamespace);
  const runtimeNamespace = asString(node.properties.runtimeNamespace);
  const externalRef = asString(node.properties.externalRef);

  const instanceIds = new Set(
    (graph?.edges ?? [])
      .filter(
        (edge) => edge.edgeKind === 'container_service_assoc' && edge.source === node.id,
      )
      .map((edge) => edge.target),
  );
  const instances = (graph?.nodes ?? []).filter((item) => instanceIds.has(item.id));
  // 实例已折进服务卡时，端点列表由显示装配挂在容器属性上。
  const foldedLabels = Array.isArray(node.properties.instanceLabels)
    ? node.properties.instanceLabels.filter((item): item is string => typeof item === 'string')
    : [];
  const endpointLabels = foldedLabels.length > 0 ? foldedLabels : instances.map((item) => item.label);

  // 进程不从图上找：进程节点只有展开分组后才上画布。
  // 主机的进程表已经在内存里（`process_runtime_state.container_id`），直接筛就行。
  const processes = (hostTopology?.processes ?? []).flatMap((item) => {
    const record = item as Record<string, unknown>;
    if (record.container_id !== node.objectId) return [];
    return [
      {
        pid: typeof record.pid === 'number' ? record.pid : null,
        executable: typeof record.executable === 'string' ? record.executable : '',
      },
    ];
  });

  return (
    <div className="space-y-5">
      <Section title="容器">
        <Field label="运行时">{runtimeType ?? '—'}</Field>
        <Field label="镜像">
          <span className="font-mono text-[10px] break-all">{imageRef ?? '—'}</span>
        </Field>
        {runtimeNamespace && <Field label="命名空间">{runtimeNamespace}</Field>}
      </Section>

      {(podName || k8sNamespace) && (
        <Section title="K8s">
          <Field label="Pod">{podName ?? '—'}</Field>
          <Field label="Namespace">{k8sNamespace ?? '—'}</Field>
        </Section>
      )}

      <Section title={`监听端点（${endpointLabels.length}）`}>
        {endpointLabels.length === 0 ? (
          <p className="text-[11px] text-ink-faint">这个容器没有采集到监听端口</p>
        ) : (
          <ul className="space-y-1">
            {endpointLabels.map((label, index) => (
              <li key={`${label}-${index}`} className="font-mono text-[10.5px] text-ink-soft">
                {label}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {processes.length > 0 && (
        <Section title={`进程（${processes.length}）`}>
          <ul className="space-y-1">
            {processes.slice(0, CONTAINER_PROCESS_LIMIT).map((process, index) => (
              <li
                key={`${process.pid ?? 'unknown'}-${index}`}
                className="flex items-baseline justify-between gap-2"
              >
                <span
                  className="truncate font-mono text-[10.5px] text-ink-soft"
                  title={process.executable}
                >
                  {process.executable ? basename(process.executable) : '—'}
                </span>
                <span className="tnum shrink-0 text-[9.5px] text-ink-faint">
                  {process.pid ?? '—'}
                </span>
              </li>
            ))}
          </ul>
          {processes.length > CONTAINER_PROCESS_LIMIT && (
            <p className="mt-1 text-[9.5px] text-ink-faint">
              还有 {processes.length - CONTAINER_PROCESS_LIMIT} 个进程未列出
            </p>
          )}
        </Section>
      )}

      <Section title="标识">
        <Field label="对象 ID">
          <span className="font-mono text-[10px] break-all">{node.objectId}</span>
        </Field>
        {externalRef && (
          <Field label="容器 ID">
            <span className="font-mono text-[10px] break-all">{externalRef}</span>
          </Field>
        )}
      </Section>

      <GraphId id={node.id} />
    </div>
  );
}

function RuntimeDetail({ node }: { node: HostProcessTopologyNode }) {
  const totalProcesses = Number(node.properties.totalProcesses ?? 0);
  const totalPrograms = Number(node.properties.totalPrograms ?? 0);
  const programs = parseTopPrograms(node.properties.topPrograms);

  return (
    <div className="space-y-5">
      <Section title="规模">
        <div className="atlas-grid grid-cols-2 gap-2">
          <Metric label="进程" value={totalProcesses} />
          <Metric label="程序" value={totalPrograms} />
        </div>
      </Section>

      <Section title="高频程序">
        {programs.length > 0 ? (
          <ul className="space-y-1.5">
            {programs.map((program) => (
              <li key={program.name} className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[11px] text-ink-soft" title={program.name}>
                  {program.name}
                </span>
                <span className="tnum shrink-0 text-[10.5px] text-ink-faint">{program.count}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-ink-faint">暂无程序摘要</p>
        )}
      </Section>

      <Section title="标识">
        <Field label="对象 ID">
          <span className="font-mono text-[10px] break-all">{node.objectId}</span>
        </Field>
      </Section>
    </div>
  );
}

function ProcessGroupDetail({
  node,
  processViewMode,
  loadedProcessGroups,
}: {
  node: HostProcessTopologyNode;
  processViewMode: 'overview' | 'expanded' | 'loading' | null;
  loadedProcessGroups: LoadedProcessGroupsState | null;
}) {
  const processCount = asNumber(node.properties.processCount);
  const totalMemoryRssKiB = asNumber(node.properties.totalMemoryRssKiB);
  const totalMemoryRssMiB = asNumber(node.properties.totalMemoryRssMiB);
  const dominantState = asString(node.properties.dominantState);
  const executable = asString(node.properties.executable);
  const states = asString(node.properties.states);
  const hiddenGroups = asNumber(node.properties.hiddenGroups);
  const hiddenProcesses = asNumber(node.properties.hiddenProcesses);
  const displayLimit = asNumber(node.properties.displayLimit);
  const isOverflow = Boolean(node.properties.collapsed) && hiddenGroups != null;

  if (isOverflow) {
    return (
      <div className="space-y-5">
        <Section title="收起的分组">
          <div className="atlas-grid grid-cols-2 gap-2">
            <Metric label="隐藏分组" value={hiddenGroups ?? 0} />
            <Metric label="隐藏进程" value={hiddenProcesses ?? 0} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            当前只显示进程数最多的前 {displayLimit ?? '-'} 组。点这个节点可以继续加载更多分组。
          </p>
        </Section>
        <ViewModeBadge mode={processViewMode} />
        {processViewMode === 'loading' && <Notice tone="warn">正在加载下一批分组…</Notice>}
        {loadedProcessGroups && (
          <Notice tone="info">
            已追加 {loadedProcessGroups.groups.length} 组
            {loadedProcessGroups.totalGroups > 0 ? ` / ${loadedProcessGroups.totalGroups}` : ''}
            {loadedProcessGroups.hasMore
              ? `，还有 ${loadedProcessGroups.totalGroups - loadedProcessGroups.offset} 组未加载`
              : '，已全部加载'}
          </Notice>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Section title="进程分组">
        <Field label="可执行文件">
          <span className="font-mono text-[10px] break-all">{executable ?? '—'}</span>
        </Field>
        <div className="atlas-grid grid-cols-2 gap-2 pt-1">
          <Metric label="进程数" value={processCount ?? 0} />
          <Metric label="RSS" value={totalMemoryRssMiB ?? 0} suffix="MiB" />
        </div>
      </Section>

      <Section title="状态">
        <Field label="主导状态">{dominantState ?? '—'}</Field>
        <Field label="分布">{states ?? '—'}</Field>
        <Field label="内存">{totalMemoryRssKiB != null ? `${formatCount(totalMemoryRssKiB)} KiB` : '—'}</Field>
      </Section>

      <ViewModeBadge mode={processViewMode} />
      <GraphId id={node.id} />
    </div>
  );
}

function PropertiesDetail({ node }: { node: HostProcessTopologyNode }) {
  const entries = Object.entries(node.properties);
  return (
    <div className="space-y-5">
      <Section title="属性">
        {entries.length === 0 ? (
          <p className="text-[11px] text-ink-faint">没有属性</p>
        ) : (
          <dl className="space-y-1.5">
            {entries.map(([key, value]) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="shrink-0 text-[10px] text-ink-faint">{key}</dt>
                <dd className="min-w-0 text-right font-mono text-[10px] break-all text-ink-soft">
                  {formatValue(value)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Section>

      <Section title="标识">
        <Field label="对象 ID">
          <span className="font-mono text-[10px] break-all">{node.objectId}</span>
        </Field>
      </Section>

      <GraphId id={node.id} />
    </div>
  );
}

function GraphId({ id }: { id: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-[10px] text-ink-faint transition-colors hover:text-ink-soft">
        图元素 ID
      </summary>
      <p className="mt-1 font-mono text-[10px] break-all text-ink-faint">{id}</p>
    </details>
  );
}

/**
 * 主机详情里的「暴露面」区：最近一次暴露面调查的扩展事实（`hostTopology.exposureFact`）。
 *
 * 只陈述上次调查看到了什么；威胁等级是网关声明的映射，不是实测判定。
 */
function ExposureDetail({
  exposure,
  wide = false,
}: {
  exposure?: HostExposureFact | null
  wide?: boolean
}) {
  if (!exposure) {
    return <p className="text-[11px] text-ink-faint">未做过暴露面调查</p>;
  }
  const threat = EXPOSURE_THREAT_META[exposure.threat_level] ?? EXPOSURE_THREAT_META.unknown;
  const level =
    typeof exposure.network_exposure_level === 'number' ? exposure.network_exposure_level : null;
  const listeners = [...exposure.listeners].sort(
    (left, right) =>
      (EXPOSURE_SCOPE_ORDER[left.bind_scope] ?? 9) - (EXPOSURE_SCOPE_ORDER[right.bind_scope] ?? 9),
  );
  const reachability = [...exposure.reachability].sort(
    (left, right) => Number(right.outcome === 'reachable') - Number(left.outcome === 'reachable'),
  );
  const reachableCount = reachability.filter((row) => row.outcome === 'reachable').length;
  const directionByVantage = new Map(
    (exposure.reachability_directions ?? []).map((row) => [row.vantage_id, row]),
  );

  const header = (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none ${threat.badge}`}
        title="网关声明的网络威胁等级（声明映射，不是实测危险判定）"
      >
        威胁 {threat.label}
      </span>
      <span className="text-[10px] text-ink-mute">
        {level !== null
          ? `L${level}${EXPOSURE_LEVEL_LABELS[level] ? ` ${EXPOSURE_LEVEL_LABELS[level]}` : ''}`
          : '未设置网络等级'}
      </span>
      {wide ? (
        <span className="text-[10px] text-ink-faint">
          监听 {formatCount(listeners.length)} · 实测可达 {formatCount(reachableCount)}
        </span>
      ) : null}
      <span className="ml-auto text-[9.5px] text-ink-faint" title={exposure.observed_at}>
        调查于 {formatRelative(exposure.observed_at)}
      </span>
    </div>
  );

  const listenersList =
    listeners.length > 0 ? (
      <ul className="space-y-1">
        {listeners.slice(0, EXPOSURE_LISTENER_LIMIT).map((listener, index) => (
          <li
            key={`${listener.proto}:${listener.address}:${listener.port}:${index}`}
            className="flex items-baseline justify-between gap-2 text-[10px]"
          >
            <span
              className="truncate font-mono text-[9.5px] text-ink-soft"
              title={`${listener.proto} ${listener.address}:${listener.port}`}
            >
              {listener.proto} {listener.address}:{listener.port}
            </span>
            <span className="shrink-0 text-ink-faint">
              {EXPOSURE_SCOPE_LABELS[listener.bind_scope] ?? listener.bind_scope}
              {listener.process_names?.length ? ` · ${listener.process_names[0]}` : ''}
            </span>
          </li>
        ))}
        {listeners.length > EXPOSURE_LISTENER_LIMIT ? (
          <li className="text-[9.5px] text-ink-faint">
            … 另有 {formatCount(listeners.length - EXPOSURE_LISTENER_LIMIT)} 条监听
          </li>
        ) : null}
      </ul>
    ) : (
      <p className="text-[10px] text-ink-faint">本次调查没有采到监听记录</p>
    );

  const reachabilityList =
    reachability.length > 0 ? (
      <ul className="space-y-1">
        {reachability.slice(0, EXPOSURE_REACHABILITY_LIMIT).map((row, index) => {
          const outcome = EXPOSURE_OUTCOME_META[row.outcome] ?? {
            label: row.outcome,
            tone: 'text-ink-mute',
          };
          const direction =
            directionByVantage.get(row.vantage_id) ??
            (row.direction ? { direction: row.direction } : undefined);
          const note = row.egress_attribution
            ? (EXPOSURE_ATTRIBUTION_LABELS[row.egress_attribution] ?? row.egress_attribution)
            : row.binding_outcome
              ? row.binding_outcome === 'verified'
                ? '已验证路径'
                : `绑定 ${row.binding_outcome}`
              : null;
          const directionLabel = direction
            ? (EXPOSURE_DIRECTION_LABELS[direction.direction] ?? direction.direction)
            : null;
          const directionNetwork =
            direction && 'vantage_network' in direction ? direction.vantage_network : null;
          return (
            <li
              key={`${row.vantage_id}:${row.proto}:${row.family}:${row.port}:${index}`}
              className="flex items-baseline justify-between gap-2 text-[10px]"
              title={
                [
                  directionLabel ? `方向：${directionLabel}` : null,
                  directionNetwork ? `灯塔侧网段 ${directionNetwork}` : null,
                  row.observed_source_ip ? `灯塔观测源 IP ${row.observed_source_ip}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
            >
              <span className="truncate text-ink-soft">
                <span className="text-ink-faint">{row.vantage_id} · </span>
                <span className="font-mono text-[9.5px]">
                  {row.proto}/{row.family}/{row.port}
                </span>
              </span>
              <span className="shrink-0">
                <span className={outcome.tone}>{outcome.label}</span>
                {note ? <span className="text-ink-faint"> · {note}</span> : null}
              </span>
            </li>
          );
        })}
        {reachability.length > EXPOSURE_REACHABILITY_LIMIT ? (
          <li className="text-[9.5px] text-ink-faint">
            … 另有 {formatCount(reachability.length - EXPOSURE_REACHABILITY_LIMIT)} 条实测结果
          </li>
        ) : null}
      </ul>
    ) : (
      <p className="text-[10px] text-ink-faint">未执行灯塔回连实测（只有主机监听数据）</p>
    );

  if (wide) {
    return (
      <div className="space-y-2">
        {header}
        <div className="atlas-grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
              监听（{formatCount(listeners.length)}）
            </div>
            {listenersList}
          </div>
          <div className="border-l border-line-soft pl-3">
            <div className="mb-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
              可达性（{formatCount(reachableCount)}/{formatCount(reachability.length)}）
            </div>
            {reachabilityList}
          </div>
        </div>
        <p className="text-[9px] leading-3 text-ink-faint">
          威胁等级是网关声明的映射，不是实测危险判定
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {header}
      <div className="text-[9.5px] text-ink-faint">
        监听 {formatCount(listeners.length)} · 实测可达 {formatCount(reachableCount)}
      </div>
      {listenersList}
      {reachability.length > 0 ? (
        <div className="border-t border-line-soft pt-1.5">{reachabilityList}</div>
      ) : (
        reachabilityList
      )}
      <p className="text-[9px] leading-3 text-ink-faint">
        威胁等级是网关声明的映射，不是实测危险判定
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">{title}</h4>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

/** 可折叠的分区：主机页的列表类信息多时先收起来，只留分类标题与计数。 */
function FoldSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group" open={defaultOpen}>
      <summary className="mb-2 flex cursor-pointer list-none items-center gap-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint transition-colors hover:text-ink-soft">
        <ChevronRight className="size-3 transition-transform group-open:rotate-90" />
        {title}
      </summary>
      <div className="space-y-1.5">{children}</div>
    </details>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[11px]">
      <span className="shrink-0 text-ink-faint">{label}</span>
      <span className="min-w-0 text-right text-ink-soft">{children}</span>
    </div>
  );
}

function Metric({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="rounded-[8px] border border-line-soft bg-elevated px-2.5 py-2">
      <div className="text-[9.5px] uppercase tracking-[0.06em] text-ink-faint">{label}</div>
      <div className="tnum mt-0.5 text-[15px] font-semibold leading-tight text-ink">
        {formatCount(value)}
        {suffix && <span className="ml-0.5 text-[10px] font-normal text-ink-faint">{suffix}</span>}
      </div>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'info' | 'warn'; children: React.ReactNode }) {
  const className =
    tone === 'warn'
      ? 'border-warn-line bg-warn-soft text-warn-strong'
      : 'border-brand/25 bg-brand-soft text-brand';
  return <div className={`rounded-[8px] border px-3 py-2 text-[11px] leading-4 ${className}`}>{children}</div>;
}

function ViewModeBadge({ mode }: { mode: 'overview' | 'expanded' | 'loading' | null }) {
  if (!mode) return null;

  const text =
    mode === 'loading' ? '正在加载更多分组' : mode === 'expanded' ? '已展开分组' : '概览视图';
  const className =
    mode === 'loading'
      ? 'border-warn-line bg-warn-soft text-warn-strong'
      : mode === 'expanded'
        ? 'border-brand/25 bg-brand-soft text-brand'
        : 'border-line bg-elevated text-ink-soft';

  return <div className={`rounded-[8px] border px-3 py-2 text-[11px] ${className}`}>{text}</div>;
}

function formatValue(value: unknown) {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value == null) return '—';
  return String(value);
}

function asString(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  return value;
}

/** `endpoints` 是后端摊平后的 `{protocol, address, port}` 全集。 */
function endpointStrings(properties: Record<string, unknown>): string[] {
  const raw = properties.endpoints;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) =>
      typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : null,
    )
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) =>
      `${String(item.protocol ?? 'tcp')}/${String(item.port ?? '')} ${String(item.address ?? '')}`.trim(),
    )
    .filter((label) => label.length > 0);
}

/** 单机服务清单里的监听端点：实例端点并集去重，按 `protocol/port address` 展示。 */
function serviceEndpoints(service: HostTopologyDto['services'][number]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const item of service.instances ?? []) {
    for (const endpoint of item.endpoints ?? []) {
      if (!endpoint) continue;
      const label = `${String(endpoint.protocol ?? 'tcp')}/${String(endpoint.port ?? '')} ${String(endpoint.address ?? '')}`.trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      labels.push(label);
    }
  }
  return labels.sort();
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
