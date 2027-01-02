import type { HostProcessTopologyNode, HostTopologyDto } from '../index';
import {
  foldedServiceInstances,
  formatAddressFamily,
  kindLabel,
  NODE_DIMS,
  numericProperty,
  parseTopPrograms,
  SERVICE_CARD_INSTANCE_LIMIT,
  SERVICE_CARD_INSTANCE_PAD,
  SERVICE_CARD_INSTANCE_ROW_HEIGHT,
  shortCidr,
} from '../index';
import { KindGlyph, TerminalGlyph } from './icons';
import { basename, formatCount, formatRelative } from '../index';
import { hasAgentd } from '../index';
import { formatHostAddresses, hostIpv6Addresses, hostPrivateIps, hostPublicIps } from '../index';
import { formatMbps, type NodeTelemetry } from '../index';
import type { NodeStatus } from '../index';
import Sparkline from './Sparkline';
import StatusDot from './StatusDot';

export type GraphNodeHint = {
  ifaceName?: string;
  ipAddr?: string;
};

export type HostStats = {
  segments: number;
  processes: number;
  containers?: number;
  groups?: number;
  /** 简化服务图没有进程汇总节点，第三格改显示服务数。 */
  services?: number;
  arch?: string | null;
  scannedAt?: string | null;
};

type Props = {
  node: HostProcessTopologyNode;
  hint?: GraphNodeHint;
  hostStats?: HostStats;
  /** 多主机总览：这时每张卡都是「资产列表里的一台」，不是当前聚焦的「本机」。 */
  overview?: boolean;
  selected: boolean;
  focused: boolean;
  dimmed: boolean;
  status: NodeStatus;
  telemetry?: NodeTelemetry;
  /** 主机的完整拓扑：主机卡合并展示基本信息与暴露面摘要。 */
  hostTopology?: HostTopologyDto | null;
  onSelect: (nodeId: string) => void;
  /** 双击 / 回车以外的「进入」：总览里是进主机，其余回退成聚焦。 */
  onActivate?: (nodeId: string) => void;
  onFocus: (nodeId: string) => void;
  onHover: (nodeId: string | null) => void;
};

/**
 * 图上的节点不再是一个「几何形状 + 漂浮标签」，而是一张真正的信息卡：
 * 图标、主标题、副标题、角标各就各位。边只画在卡片之间，标签不再需要白底纸片。
 */
export default function NodeCard({
  node,
  hint,
  hostStats,
  overview = false,
  selected,
  focused,
  dimmed,
  status,
  telemetry,
  hostTopology = null,
  onSelect,
  onActivate,
  onFocus,
  onHover,
}: Props) {
  const isPrimaryService =
    node.objectKind === 'ServiceEntity' && Number(node.properties.primaryRank ?? 0) > 0;
  const className = [
    'node-card flex h-full w-full flex-col overflow-hidden rounded-xl border bg-surface text-left',
    isPrimaryService ? 'node-card-primary' : '',
    selected ? 'node-card-selected' : '',
    dimmed ? 'node-card-dimmed' : '',
  ].join(' ');

  return (
    <div
      className={className}
      role="button"
      tabIndex={0}
      aria-label={`${kindLabel(node.objectKind)} ${node.label}`}
      data-node-id={node.id}
      data-selected={selected || undefined}
      data-focused={focused || undefined}
      data-dimmed={dimmed || undefined}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(node.id);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        // 双击是「进入下一层」：总览里进主机 / 只看这个网段，其它节点才是聚焦。
        // 以前这里直接调 `onFocus`，把外层「双击进入主机」的意图盖掉了。
        (onActivate ?? onFocus)(node.id);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect(node.id);
      }}
      onPointerEnter={() => onHover(node.id)}
      onPointerLeave={() => onHover(null)}
    >
      <CardBody
        node={node}
        hint={hint}
        hostStats={hostStats}
        overview={overview}
        status={status}
        telemetry={telemetry}
        hostTopology={hostTopology}
      />
    </div>
  );
}

function CardBody({
  node,
  hint,
  hostStats,
  overview,
  status,
  telemetry,
  hostTopology,
}: Pick<
  Props,
  'node' | 'hint' | 'hostStats' | 'overview' | 'status' | 'telemetry' | 'hostTopology'
>) {
  switch (node.objectKind) {
    case 'HostInventory':
      return (
        <HostCard
          node={node}
          stats={hostStats}
          overview={overview}
          status={status}
          telemetry={telemetry}
          hostTopology={hostTopology}
        />
      );
    case 'NetworkSegment':
      return <NetworkCard node={node} hint={hint} status={status} telemetry={telemetry} />;
    case 'ProcessSummary':
      return (
        <RuntimeCard node={node} status={status} telemetry={telemetry} />
      );
    case 'ProcessGroup':
      return <ProcessGroupCard node={node} status={status} />;
    case 'ServiceEntity':
      return <ServiceCard node={node} status={status} />;
    case 'ContainerRuntime':
      return <ContainerCard node={node} status={status} />;
    case 'Subject':
      return <SubjectCard node={node} status={status} />;
    default:
      return <RuntimeProcessCard node={node} status={status} />;
  }
}

/**
 * 「这台机上有 agentd」的角标。
 *
 * 判据在后端：主机有运行时报文（启动时间 / 负载 / 内存只有 agent 能采）。云 API 只给
 * 静态资产属性，所以「有运行时」= 端侧在报。
 *
 * 三种读法对应三种颜色：
 * - `healthy` → 绿：正在报；
 * - `degraded` / `protect` → 黄：在报，但自己想要人看一眼；
 * - `unavailable` → 红：装过但报不上来（这也解释了为什么这台机没有进程树）。
 *
 * 悬停给最近观测时刻：`agentd` 标记只说「装过」，说不说「还在报」得靠时间。
 */
function AgentdBadge({ node }: { node: HostProcessTopologyNode }) {
  const health = typeof node.properties.agentdHealth === 'string' ? node.properties.agentdHealth : '';
  const observedAt =
    typeof node.properties.agentdObservedAt === 'string' ? node.properties.agentdObservedAt : '';
  const tone =
    health === 'unavailable'
      ? { fill: 'var(--color-danger-soft)', stroke: 'var(--color-danger-strong)' }
      : health === 'degraded' || health === 'protect'
        ? { fill: 'var(--color-warn-soft)', stroke: 'var(--color-warn-strong)' }
        : { fill: 'var(--color-ok-soft)', stroke: 'var(--color-ok-strong)' };
  const title = [
    '边缘采集：这台机上有 agentd 在报',
    health ? `状态 ${health}` : null,
    observedAt ? `最近观测 ${formatRelative(observedAt)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[9.5px] font-medium leading-none"
      style={{ backgroundColor: tone.fill, color: tone.stroke }}
      title={title}
    >
      <TerminalGlyph className="size-2.5" />
      agentd
    </span>
  );
}

function MicroLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[9.5px] font-medium uppercase leading-none tracking-[0.08em] text-ink-faint">
      {children}
    </span>
  );
}

/** 主机是这张图的锚点：身份、系统、暴露面、规模都在这一张卡里。 */
function HostCard({
  node,
  stats,
  overview = false,
  status,
  telemetry,
  hostTopology = null,
}: {
  node: HostProcessTopologyNode;
  stats?: HostStats;
  overview?: boolean;
  status: NodeStatus;
  telemetry?: NodeTelemetry;
  hostTopology?: HostTopologyDto | null;
}) {
  const os = [node.properties.osName, node.properties.osVersion].filter(Boolean).join(' ');
  const arch =
    stats?.arch ?? (typeof node.properties.arch === 'string' ? node.properties.arch : '');
  // 「最近一次观测」优先用**这台机自己的** `lastInventoryAt`；
  // `stats.scannedAt` 是整张图的生成时间（单主机时才有），只能当兵底。
  const observedAt =
    typeof node.properties.lastInventoryAt === 'string'
      ? node.properties.lastInventoryAt
      : (stats?.scannedAt ?? null);
  const segments =
    hostTopology?.networkSegments.length ?? stats?.segments ?? optionalNumber(node.properties, 'segmentCount');
  const processes =
    hostTopology?.processes.length ?? stats?.processes ?? optionalNumber(node.properties, 'processCount');
  const containers = hostTopology?.containers.length ?? stats?.containers;
  const services = hostTopology?.services.length ?? stats?.services;

  const machineId = typeof node.properties.machineId === 'string' ? node.properties.machineId : '';
  const privateIps = hostPrivateIps(hostTopology?.host, node.properties);
  const publicIps = hostPublicIps(hostTopology?.host, node.properties);
  const ipv6Addresses = hostIpv6Addresses(hostTopology?.host, node.properties);
  const privateIpLine = formatHostAddresses(privateIps) || '—';
  const publicIpLine = formatHostAddresses(publicIps) || '—';
  const privateIpTitle = [privateIps.join(', '), ipv6Addresses.join(', ')]
    .filter(Boolean)
    .join(' · ');
  const cloudInstance = hostTopology?.host.cloudInstanceId ?? '';
  const cloudAccount = hostTopology?.host.cloudAccount ?? '';
  const cloudLine = cloudInstance
    ? `${cloudInstance}${cloudAccount ? ` · ${cloudAccount}` : ''}`
    : hostTopology
      ? '未归并到云账号'
      : '—';
  const agentdHealth =
    typeof node.properties.agentdHealth === 'string' ? node.properties.agentdHealth : '';
  const agentdObservedAt =
    typeof node.properties.agentdObservedAt === 'string' ? node.properties.agentdObservedAt : '';
  const agentdLine = hasAgentd(node)
    ? [
        'agentd',
        agentdHealth || null,
        agentdObservedAt ? `最近 ${formatRelative(agentdObservedAt)}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '未检测到 agentd（只有云采集）';

  return (
    <div className="flex h-full flex-col px-4 pb-3 pt-3.5">
      <div className="flex items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-[11px]"
          style={{ backgroundColor: 'var(--node-host-fill)', color: 'var(--node-host-stroke)' }}
          aria-hidden
        >
          <KindGlyph kind="HostInventory" className="size-5" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center gap-2">
            <h3
              className="truncate text-[14px] font-semibold leading-5 tracking-[-0.01em] text-ink"
              title={node.label}
            >
              {node.label}
            </h3>
            {overview ? null : (
              <span className="shrink-0 rounded-[5px] bg-subtle px-1.5 py-0.5 text-[9.5px] font-medium leading-none text-ink-soft">
                本机
              </span>
            )}
            {hasAgentd(node) ? (
              <AgentdBadge node={node} />
            ) : (
              <span className="shrink-0 text-[9px] text-ink-faint">无 agentd</span>
            )}
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[9.5px] leading-3 text-ink-mute">
              <StatusDot tone={status.tone} label={status.label} />
              {status.label}
            </span>
          </div>
          <p
            className="mt-1 truncate text-[11px] leading-4 text-ink-mute"
            title={[os, arch].filter(Boolean).join(' · ')}
          >
            {os || '系统信息未采集'}
            {arch ? <span className="font-mono text-[10.5px] text-ink-faint"> · {arch}</span> : null}
          </p>
          {observedAt ? (
            <p className="mt-0.5 text-[9.5px] leading-3 text-ink-faint">
              盘点于 {formatRelative(observedAt)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-2 space-y-0.5 text-[9.5px] leading-3">
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">机器 ID</span>
          <span
            className="min-w-0 flex-1 truncate font-mono text-[9px] text-ink-soft"
            title={machineId}
          >
            {machineId || '—'}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">内网 IP</span>
          <span
            className={`min-w-0 flex-1 truncate font-mono text-[9px] ${privateIps.length > 0 ? 'text-ink-soft' : 'text-ink-faint'}`}
            title={privateIpTitle || '未采集内网地址'}
          >
            {privateIpLine}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">公网 IP</span>
          <span
            className={`min-w-0 flex-1 truncate font-mono text-[9px] ${publicIps.length > 0 ? 'text-ink-soft' : 'text-ink-faint'}`}
            title={publicIps.join(', ') || '未采集公网地址'}
          >
            {publicIpLine}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">云实例</span>
          <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-ink-soft" title={cloudLine}>
            {cloudLine}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">端侧</span>
          <span className="min-w-0 flex-1 truncate text-ink-soft" title={agentdLine}>
            {agentdLine}
          </span>
        </div>
        <div className="flex gap-2">
          <span className="w-[46px] shrink-0 text-ink-faint">对象 ID</span>
          <span
            className="min-w-0 flex-1 truncate font-mono text-[9px] text-ink-soft"
            title={hostTopology?.host.id ?? node.objectId}
          >
            {hostTopology?.host.id ?? node.objectId}
          </span>
        </div>
      </div>

      <div className="mt-auto">
        <div className="atlas-grid grid-cols-4 gap-2 border-t border-line-soft pt-2">
          <HostStat value={segments} label="网段" />
          <HostStat value={processes} label="进程" />
          <HostStat value={containers} label="容器" />
          <HostStat value={services} label="服务" />
        </div>
        {telemetry ? (
          <div className="mt-1 flex items-center gap-2">
            <span className="text-[8.5px] uppercase tracking-[0.06em] text-ink-faint">吞吐</span>
            <span className="tnum text-[11px] font-semibold leading-4 text-ink">
              {formatMbps(telemetry.inMbps)}
              <span className="ml-0.5 text-[8px] font-normal text-ink-faint">MB/s</span>
            </span>
            <span className="ml-auto w-[88px] shrink-0">
              <Sparkline values={telemetry.history ?? []} height={18} />
            </span>
          </div>
        ) : (
          <div className="mt-1 text-[8.5px] leading-3 text-ink-faint">遥测未接入</div>
        )}
      </div>
    </div>
  );
}

/** 节点属性里的可选数字：没有这个键就返回 undefined（而不是 0）——
 * 「没测」和「测出来是 0」在资产界面上是两件事。 */
function optionalNumber(properties: Record<string, unknown>, key: string): number | undefined {
  const raw = properties[key];
  if (raw === undefined || raw === null) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function HostStat({ value, label }: { value?: number; label: string }) {
  return (
    <div className="min-w-0">
      <div className="tnum truncate text-[14px] font-semibold leading-5 text-ink">
        {formatCount(value)}
      </div>
      <div className="mt-0.5 text-[9.5px] uppercase leading-none tracking-[0.08em] text-ink-faint">
        {label}
      </div>
    </div>
  );
}

/**
 * 网段卡片的高价值信息不是「它是一个网段」，而是「哪个接口、哪个地址段」。
 * 接口名在边上（host_network_assoc.properties.ifaceName），所以由画布作为 hint 传进来。
 */
function NetworkCard({
  node,
  hint,
  status,
  telemetry,
}: {
  node: HostProcessTopologyNode;
  hint?: GraphNodeHint;
  status: NodeStatus;
  telemetry?: NodeTelemetry;
}) {
  const cidr = String(node.properties.cidr ?? node.label);
  const family = formatAddressFamily(node.properties.addressFamily);
  const iface = hint?.ifaceName;
  const hostIp = hint?.ipAddr;
  const gateway = typeof node.properties.gatewayIp === 'string' ? node.properties.gatewayIp : '';
  const networkTitle = [
    iface ?? '网络接口',
    hostIp ? `主机 ${hostIp}` : null,
    cidr,
    gateway ? `网关 ${gateway}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full items-center gap-2.5 px-3.5">
      <span
        className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px]"
        style={{ backgroundColor: 'var(--node-network-fill)', color: 'var(--node-network-stroke)' }}
        aria-hidden
      >
        <KindGlyph kind="NetworkSegment" className="size-[16px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`truncate text-[12px] font-semibold leading-4 ${iface ? 'text-ink' : 'text-ink-mute'}`}
            title={networkTitle}
          >
            {iface ?? '网络接口'}
          </span>
          <StatusDot tone={status.tone} label={status.label} />
        </div>
        <div className="mt-1 flex min-w-0 items-baseline gap-1.5">
          {hostIp ? (
            <span
              className="shrink-0 truncate font-mono text-[10.5px] leading-4 text-ink-soft"
              title={`主机地址 ${hostIp}`}
            >
              {hostIp}
            </span>
          ) : null}
          <span
            className={`min-w-0 truncate font-mono leading-4 ${hostIp ? 'text-[9.5px] text-ink-faint' : 'text-[10.5px] text-ink-soft'}`}
            title={networkTitle}
          >
            {shortCidr(cidr)}
          </span>
          {!telemetry && family ? (
            <span className="shrink-0 text-[8.5px] text-ink-faint">{family}</span>
          ) : null}
        </div>
      </div>
      {telemetry ? (
        <div className="shrink-0 text-right leading-none">
          <div
            className={`tnum whitespace-nowrap text-[11px] font-semibold ${
              telemetry.status === 'warn' ? 'text-warn-strong' : 'text-ink'
            }`}
          >
            {formatMbps(telemetry.inMbps)}
            <span className="ml-0.5 text-[8px] font-normal text-ink-faint">MB/s ↓</span>
          </div>
          <div className="tnum mt-1.5 text-[9px] text-ink-mute">{formatMbps(telemetry.outMbps)} ↑</div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 运行时卡片把「1,120 个进程 / 705 个程序」和「谁在跑」放进同一张卡。
 */
function RuntimeCard({
  node,
  status,
  telemetry,
}: {
  node: HostProcessTopologyNode;
  status: NodeStatus;
  telemetry?: NodeTelemetry;
}) {
  const totalProcesses = numericProperty(node.properties, 'totalProcesses');
  const totalPrograms = numericProperty(node.properties, 'totalPrograms');
  const topPrograms = parseTopPrograms(node.properties.topPrograms).slice(0, 3);

  return (
    <div className="flex h-full flex-col px-4 pb-3.5 pt-4">
      <div className="flex items-center gap-2">
        <span
          className="flex size-[26px] shrink-0 items-center justify-center rounded-[8px]"
          style={{ backgroundColor: 'var(--node-summary-fill)', color: 'var(--node-summary-stroke)' }}
          aria-hidden
        >
          <KindGlyph kind="ProcessSummary" className="size-[15px]" />
        </span>
        <span className="text-[12px] font-semibold leading-4 text-ink">运行时</span>
        <StatusDot tone={status.tone} label={status.label} />
      </div>

      <div className="mt-3.5 flex items-end gap-4">
        <div>
          <div className="tnum text-[26px] font-semibold leading-8 tracking-[-0.02em] text-ink">
            {formatCount(totalProcesses)}
          </div>
          <MicroLabel>进程</MicroLabel>
        </div>
        <div className="mb-1 h-7 w-px bg-line" aria-hidden />
        <div>
          <div className="tnum text-[15px] font-semibold leading-8 text-ink-soft">
            {formatCount(totalPrograms)}
          </div>
          <MicroLabel>程序</MicroLabel>
        </div>
      </div>

      {telemetry?.state ? (
        (() => {
          const total = telemetry.state.running + telemetry.state.sleeping + telemetry.state.other || 1;
          const pct = (value: number) => `${Math.max(0, (value / total) * 100)}%`;
          return (
            <>
              <div className="mt-2.5 flex h-[5px] overflow-hidden rounded-full bg-subtle">
                <i className="bg-ok" style={{ width: pct(telemetry.state.running) }} />
                <i className="bg-info" style={{ width: pct(telemetry.state.sleeping) }} />
                <i className="bg-warn" style={{ width: pct(telemetry.state.other) }} />
              </div>
              <div className="mt-1 flex gap-2 text-[8.5px] leading-3 text-ink-faint">
                <span className="flex items-center gap-1">
                  <i className="size-1 rounded-full bg-ok" /> 运行 {telemetry.state.running}
                </span>
                <span className="flex items-center gap-1">
                  <i className="size-1 rounded-full bg-info" /> 休眠 {telemetry.state.sleeping}
                </span>
                <span className="flex items-center gap-1">
                  <i className="size-1 rounded-full bg-warn" /> 其他 {telemetry.state.other}
                </span>
              </div>
            </>
          );
        })()
      ) : null}

      <div className="mt-2.5 border-t border-line-soft pt-2.5">
        <MicroLabel>高频程序</MicroLabel>
        <ul className="mt-1.5 space-y-1">
          {topPrograms.map((program) => (
            <li key={program.name} className="flex items-baseline gap-2 text-[10.5px] leading-4">
              <span className="min-w-0 flex-1 truncate text-ink-soft" title={program.name}>
                {program.name}
              </span>
              <span className="tnum shrink-0 text-ink-faint">{program.count}</span>
            </li>
          ))}
          {topPrograms.length === 0 && (
            <li className="text-[10.5px] leading-4 text-ink-faint">暂无程序摘要</li>
          )}
        </ul>
      </div>
    </div>
  );
}

function ProcessGroupCard({ node, status }: { node: HostProcessTopologyNode; status: NodeStatus }) {
  const isOverflow = Boolean(node.properties.collapsed) && node.properties.hiddenGroups != null;
  if (isOverflow) {
    const hiddenGroups = numericProperty(node.properties, 'hiddenGroups');
    const loading = Boolean(node.properties.fullGroupsLoading);
    return (
      <div className="flex h-full flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-line-strong bg-elevated/90 px-3 text-center">
        <span className="tnum text-[11px] font-medium leading-4 text-ink-soft">
          {loading ? '正在加载…' : `+ ${formatCount(hiddenGroups)} 个分组`}
        </span>
        <span className="text-[9.5px] leading-3 text-ink-faint">点击继续加载</span>
      </div>
    );
  }

  const executable = String(node.properties.executable ?? '');
  const displayName = executable ? basename(executable) : node.label;
  const processCount = numericProperty(node.properties, 'processCount');
  const memory = numericProperty(node.properties, 'totalMemoryRssMiB');

  return (
    <div className="flex h-full items-center gap-2.5 px-3">
      <span
        className="flex size-[26px] shrink-0 items-center justify-center rounded-[8px]"
        style={{ backgroundColor: 'var(--node-group-fill)', color: 'var(--node-group-stroke)' }}
        aria-hidden
      >
        <KindGlyph kind="ProcessGroup" className="size-[14px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[11.5px] font-medium leading-4 text-ink" title={executable || displayName}>
            {displayName}
          </span>
          <StatusDot tone={status.tone} label={status.label} />
        </div>
        <div className="tnum mt-0.5 truncate text-[9.5px] leading-3 text-ink-mute">
          {formatCount(processCount)} 个进程
          {memory > 0 ? ` · ${memory.toFixed(0)} MiB` : ''}
        </div>
      </div>
    </div>
  );
}

function RuntimeProcessCard({ node, status }: { node: HostProcessTopologyNode; status: NodeStatus }) {
  const pid = node.properties.pid;

  return (
    <div className="flex h-full items-center gap-2 px-3">
      <StatusDot tone={status.tone} label={status.label} className="size-1.5" />
      <span className="min-w-0 flex-1 truncate text-[10.5px] font-medium text-ink-soft" title={node.label}>
        {node.label}
      </span>
      {pid != null && <span className="tnum shrink-0 text-[9px] text-ink-faint">{String(pid)}</span>}
    </div>
  );
}

function ServiceCard({ node, status }: { node: HostProcessTopologyNode; status: NodeStatus }) {
  const instanceCount = numericProperty(node.properties, 'instanceCount');
  const primaryRank = numericProperty(node.properties, 'primaryRank');
  const primaryReasons = Array.isArray(node.properties.primaryReasons)
    ? node.properties.primaryReasons.filter((item): item is string => typeof item === 'string')
    : [];
  const name = String(node.properties.name ?? node.properties.serviceName ?? node.label);
  const instances = foldedServiceInstances(node.properties);
  const endpoints = endpointLabels(node.properties);
  const serviceType = typeof node.properties.serviceType === 'string' ? node.properties.serviceType : '';
  const serviceDetailTitle = [
    name,
    serviceType || null,
    instanceCount ? `${instanceCount} 个实例` : null,
    endpoints.map((endpoint) => endpoint.label).join(' · ') || null,
  ]
    .filter(Boolean)
    .join(' · ');

  // 溢出节点：图只放 TopN，剩下的一起用这一张卡表示。
  if (node.properties.collapsed === true) {
    const hidden = numericProperty(node.properties, 'hiddenServices');
    const total = numericProperty(node.properties, 'totalServices');
    return (
      <div className="flex h-full items-center gap-2.5 px-3.5">
        <span
          className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] border border-dashed"
          style={{ borderColor: 'var(--node-service-stroke)', color: 'var(--node-service-stroke)' }}
          aria-hidden
        >
          <KindGlyph kind="ServiceEntity" className="size-[16px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-semibold leading-4 text-ink">
            {name}
          </div>
          <div className="mt-1 truncate text-[9.5px] leading-3 text-ink-mute">
            {hidden > 0 ? `共 ${total} 个服务 · 点开查看` : `共 ${total} 个服务 · 点收起`}
          </div>
        </div>
      </div>
    );
  }

  // 副标题优先给「在哪儿听」。多个端点挤不下：只展示对外暴露的那个（没有就取第一个），
  // 剩下的折成 `+N`，完整列表放 tooltip。
  const primaryEndpoint =
    endpoints.find((endpoint) => endpoint.external) ?? endpoints[0] ?? null;
  const subtitle = primaryEndpoint
    ? endpoints.length > 1
      ? `${primaryEndpoint.label} +${endpoints.length - 1}`
      : primaryEndpoint.label
    : instanceCount > 0
      ? `${instanceCount} 个实例`
      : '服务';
  const meta = [serviceType || null, instanceCount > 0 ? `${instanceCount} 个实例` : null]
    .filter(Boolean)
    .join(' · ');
  const subtitleTitle = endpoints.map((endpoint) => endpoint.label).join(' · ') || subtitle;
  const primaryTitle =
    primaryRank && primaryRank > 0
      ? [
          `主服务 TOP${primaryRank}`,
          primaryReasons.length > 0 ? primaryReasons.join(' · ') : null,
        ]
          .filter(Boolean)
          .join('：')
      : undefined;

  const top = (
    <div
      className={
        instances.length > 0
          ? 'flex shrink-0 items-center gap-2.5 px-3.5'
          : 'flex h-full items-center gap-2.5 px-3.5'
      }
      style={instances.length > 0 ? { height: NODE_DIMS.ServiceEntity.height } : undefined}
    >
      <span
        className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px]"
        style={{ backgroundColor: 'var(--node-service-fill)', color: 'var(--node-service-stroke)' }}
        aria-hidden
      >
        <KindGlyph kind="ServiceEntity" className="size-[16px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className="min-w-0 flex-1 truncate text-[12px] font-semibold leading-4 text-ink"
            title={serviceDetailTitle}
          >
            {name}
          </span>
          <StatusDot tone={status.tone} label={status.label} />
          {primaryRank && primaryRank > 0 ? (
            <span
              className="shrink-0 rounded-[4px] bg-brand px-1.5 py-0.5 text-[8.5px] font-semibold leading-none text-white"
              title={primaryTitle}
            >
              主服务 TOP{primaryRank}
            </span>
          ) : null}
        </div>
        {meta ? (
          <div className="mt-0.5 truncate text-[9px] leading-3 text-ink-faint">{meta}</div>
        ) : null}
        <div
          className="mt-0.5 truncate font-mono text-[9px] leading-3 text-ink-mute"
          title={subtitleTitle}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );

  if (instances.length === 0) return top;

  // 下半段：每个实例一行，列出它的监听端点（与原实例卡同一份 label）。
  const visibleInstances = instances.slice(0, SERVICE_CARD_INSTANCE_LIMIT);
  const hiddenInstances = instances.length - visibleInstances.length;
  return (
    <div className="flex h-full flex-col">
      {top}
      <div
        className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden border-t border-line-soft px-3.5"
        style={{
          paddingTop: SERVICE_CARD_INSTANCE_PAD / 2,
          paddingBottom: SERVICE_CARD_INSTANCE_PAD / 2,
        }}
      >
        {visibleInstances.map((instance) => (
          <div
            key={instance.id}
            className="flex min-w-0 items-center gap-1.5"
            style={{ height: SERVICE_CARD_INSTANCE_ROW_HEIGHT }}
          >
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--node-instance-stroke)' }}
              aria-hidden
            />
            <span
              className="min-w-0 flex-1 truncate font-mono text-[9px] leading-3 text-ink-mute"
              title={instance.label}
            >
              {instance.label}
            </span>
          </div>
        ))}
        {hiddenInstances > 0 ? (
          <div
            className="flex items-center text-[9px] leading-3 text-ink-faint"
            style={{ height: SERVICE_CARD_INSTANCE_ROW_HEIGHT }}
          >
            + {hiddenInstances} 个实例
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** `endpoints` 是后端按 `{protocol, address, port}` 给的全集。 */
type EndpointLabel = { label: string; external: boolean };

function endpointLabels(properties: Record<string, unknown>): EndpointLabel[] {
  const raw = properties.endpoints;
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item) =>
      typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : null,
    )
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => {
      const address = String(item.address ?? '');
      return {
        label: `${String(item.protocol ?? 'tcp')}/${String(item.port ?? '')} ${address}`.trim(),
        // 通配地址才是「对外」；127.0.0.1 / ::1 只有本机能访问。
        external: address === '0.0.0.0' || address === '::',
      };
    })
    .filter((item) => Boolean(item.label));
}

/** 容器卡：pod/容器名 + 命名空间·运行时 + 镜像（或短 ID），详细信息入 tooltip。 */
function ContainerCard({ node, status }: { node: HostProcessTopologyNode; status: NodeStatus }) {
  const rawName = String(node.properties.containerName ?? node.label);
  const runtime = String(node.properties.runtimeType ?? '');
  const runtimeNamespace =
    typeof node.properties.runtimeNamespace === 'string' ? node.properties.runtimeNamespace : '';
  const namespace = typeof node.properties.k8sNamespace === 'string' ? node.properties.k8sNamespace : '';
  const image = typeof node.properties.imageRef === 'string' ? node.properties.imageRef : '';
  const podName = typeof node.properties.podName === 'string' ? node.properties.podName : '';
  const name = podName || (rawName.length > 24 ? rawName.slice(0, 12) : rawName);
  const shortId = rawName.length > 24 ? rawName.slice(0, 12) : '';
  const meta = [namespace || null, runtime || null].filter(Boolean).join(' · ');
  const imageLine = image || (shortId ? `ID ${shortId}` : '');
  const detailTitle = [
    name,
    shortId ? `容器 ID ${rawName}` : null,
    namespace ? `命名空间 ${namespace}` : null,
    runtime ? `运行时 ${runtime}${runtimeNamespace ? ` (${runtimeNamespace})` : ''}` : null,
    image ? `镜像 ${image}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full items-center gap-2.5 px-3.5">
      <span
        className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px]"
        style={{ backgroundColor: 'var(--node-container-fill)', color: 'var(--node-container-stroke)' }}
        aria-hidden
      >
        <KindGlyph kind="ContainerRuntime" className="size-[16px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12px] font-semibold leading-4 text-ink" title={detailTitle}>
            {name}
          </span>
          <StatusDot tone={status.tone} label={status.label} />
        </div>
        {meta ? (
          <div className="mt-0.5 truncate text-[9px] leading-3 text-ink-faint" title={detailTitle}>
            {meta}
          </div>
        ) : null}
        <div
          className="mt-0.5 truncate font-mono text-[9px] leading-3 text-ink-mute"
          title={detailTitle}
        >
          {imageLine || '容器'}
        </div>
      </div>
    </div>
  );
}

function SubjectCard({ node, status }: { node: HostProcessTopologyNode; status: NodeStatus }) {
  const role = String(node.properties.role ?? node.properties.title ?? '');

  return (
    <div className="flex h-full items-center gap-2.5 px-3">
      <span
        className="flex size-[28px] shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: 'var(--node-subject-fill)', color: 'var(--node-subject-stroke)' }}
        aria-hidden
      >
        <KindGlyph kind="Subject" className="size-[15px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[11.5px] font-medium leading-4 text-ink">{node.label}</span>
          <StatusDot tone={status.tone} label={status.label} />
        </div>
        <div className="mt-0.5 text-[9.5px] leading-3 text-ink-mute">{role || '责任人'}</div>
      </div>
    </div>
  );
}
