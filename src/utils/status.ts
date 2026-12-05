import type { HostProcessTopologyGraph, HostProcessTopologyNode } from '../types/domain';
import type { TelemetryMap } from './telemetry';
import { hasAgentd } from './agent-presence';

export type StatusTone = 'ok' | 'warn' | 'danger' | 'unknown';

export type NodeStatus = {
  tone: StatusTone;
  label: string;
};

const FRESH_MS = 5 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;

/** 主机/盘点类对象的状态只表达「数据有多新」，不假装知道在线离线。 */
export function freshnessStatus(scannedAt?: string | null): NodeStatus {
  if (!scannedAt) return { tone: 'unknown', label: '未采集' };
  const time = new Date(scannedAt).getTime();
  if (!Number.isFinite(time)) return { tone: 'unknown', label: '未采集' };
  const age = Date.now() - time;
  if (age < FRESH_MS) return { tone: 'ok', label: '在线' };
  if (age < STALE_MS) return { tone: 'warn', label: '数据陈旧' };
  return { tone: 'warn', label: '数据陈旧' };
}

type Options = {
  scannedAt?: string | null;
  telemetry?: TelemetryMap | null;
};

/**
 * 主机状态由**这台机自己的观测证据**决定，不是整张图的生成时间。
 *
 * 以前这里直接用 `scannedAt`（`hostTopology.generatedAt` / `metadata.queryTime`），
 * 那是**查询时刻**，永远新鲜：30 台主机里只装了 13 个 agentd，也会全部显示「在线」。
 *
 * 正确口径：
 * - 有 agentd：看它自己的 `lastInventoryAt` / `observationState`（心跳新近度）；
 * - 没有 agentd：云 API 采到了资产，只能说明「有这条资产」，不能声称「在线」；
 * - 已退役（`stale`）：不删除但也不再当作在线对象。
 */
function hostStatus(node: HostProcessTopologyNode, fallbackScannedAt?: string | null): NodeStatus {
  if (node.properties.stale === true) return { tone: 'unknown', label: '已退役' };

  // 「有没有 agentd」和「多久没上报」是两个正交维度：没有 agent 的机器
  // 云采集再新也不等于在线。
  if (!hasAgentd(node)) return { tone: 'unknown', label: '无 Agent' };

  const observation = String(node.properties.observationState ?? '');
  if (observation === 'live') return { tone: 'ok', label: '在线' };
  if (observation === 'quiet') return { tone: 'warn', label: '静默' };
  if (observation === 'silent') return { tone: 'warn', label: '无心跳' };

  // 老后端没下发分级：至少用这台机自己的 `lastInventoryAt`，别再退回全局时间。
  const lastSeen =
    typeof node.properties.lastInventoryAt === 'string' ? node.properties.lastInventoryAt : null;
  return freshnessStatus(lastSeen ?? fallbackScannedAt);
}

/**
 * 节点状态优先取遥测；没有遥测时退回「资产事实」：
 * 主机看**自己的**观测新鲜度与 agent 证据、网段看关联关系、进程看 state。
 * 没有数据就是 unknown，不硬编健康。
 */
export function resolveNodeStatus(node: HostProcessTopologyNode, options: Options): NodeStatus {
  const sampled = options.telemetry?.nodes[node.id];
  if (sampled?.status) {
    return { tone: sampled.status, label: sampled.statusLabel ?? '示例状态' };
  }

  switch (node.objectKind) {
    case 'HostInventory':
      return hostStatus(node, options.scannedAt);
    case 'ProcessSummary':
      return freshnessStatus(options.scannedAt);
    case 'NetworkSegment':
      return { tone: 'ok', label: '已关联' };
    case 'NetworkDomain':
      return { tone: 'ok', label: '地址空间' };
    case 'ElasticIp': {
      const status = String(node.properties.status ?? '');
      if (status === 'unbound') return { tone: 'warn', label: '未绑定' };
      if (status === 'bound') return { tone: 'ok', label: '已绑定' };
      return { tone: 'unknown', label: '状态未知' };
    }
    case 'ProcessRuntime': {
      const state = String(node.properties.state ?? '');
      return state && state !== '-'
        ? { tone: 'ok', label: '运行中' }
        : { tone: 'unknown', label: '状态未采集' };
    }
    case 'Subject':
      return { tone: 'unknown', label: '未采集' };
    default:
      return { tone: 'ok', label: '已采集' };
  }
}

export type HealthCounts = Record<StatusTone, number>;

export function countHealth(
  graph: HostProcessTopologyGraph | null,
  options: Options,
): HealthCounts {
  const counts: HealthCounts = { ok: 0, warn: 0, danger: 0, unknown: 0 };
  if (!graph) return counts;
  for (const node of graph.nodes) {
    counts[resolveNodeStatus(node, options).tone] += 1;
  }
  return counts;
}

export const STATUS_LABELS: Record<StatusTone, string> = {
  ok: '正常',
  warn: '注意',
  danger: '异常',
  unknown: '未采集',
};

export function statusToneClass(tone: StatusTone): string {
  return tone === 'ok'
    ? 'text-ok'
    : tone === 'warn'
      ? 'text-warn'
      : tone === 'danger'
        ? 'text-danger'
        : 'text-ink-faint';
}
