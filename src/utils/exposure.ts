/**
 * 暴露面扩展事实（`wist.extfact.exposure`）的展示口径。
 *
 * 只做「声明值 → 中文标签 / 颜色」的映射：威胁等级是网关声明的映射，不是实测危险判定。
 * 详情面板与画布主机卡共用这一套，避免两边口径漂移。
 */
import type { HostExposureFact } from '../types/domain';

export const EXPOSURE_THREAT_META: Record<string, { label: string; badge: string }> = {
  high: { label: '高', badge: 'border-danger-line bg-danger-soft text-danger-strong' },
  medium: { label: '中', badge: 'border-warn-line bg-warn-soft text-warn-strong' },
  low: { label: '低', badge: 'border-info bg-info-soft text-info' },
  none: { label: '无', badge: 'border-ok-line bg-ok-soft text-ok-strong' },
  unknown: { label: '未知', badge: 'border-line bg-elevated text-ink-mute' },
};

export const EXPOSURE_LEVEL_LABELS: Record<number, string> = {
  0: '互联网',
  1: '办公网',
  2: '受限内网',
  3: '隔离',
};

export const EXPOSURE_SCOPE_LABELS: Record<string, string> = {
  all: '全接口',
  specific: '指定地址',
  loopback: '仅回环',
};

export const EXPOSURE_SCOPE_ORDER: Record<string, number> = { all: 0, specific: 1, loopback: 2 };

export const EXPOSURE_OUTCOME_META: Record<string, { label: string; tone: string }> = {
  reachable: { label: '可达', tone: 'text-danger-strong' },
  refused: { label: '拒绝连接', tone: 'text-ok-strong' },
  timeout: { label: '超时', tone: 'text-ink-mute' },
  unreachable: { label: '不可达', tone: 'text-ink-mute' },
  unknown: { label: '未知', tone: 'text-ink-faint' },
};

export const EXPOSURE_ATTRIBUTION_LABELS: Record<string, string> = {
  direct_interface: '直连网卡',
  verified_path: '已验证路径',
  reachable_but_unauthenticated: '未认证可达',
  egress_only: '当前仅见出口',
};

/** 与灯塔所在网络的方向结论 token → 中文标签。 */
export const EXPOSURE_DIRECTION_LABELS: Record<string, string> = {
  bidirectional: '可出可入',
  outbound_only: '可出不可入',
  outbound_partial_inbound: '可出，入向部分可达',
  outbound_inbound_unconfirmed: '可出，入向未确认',
  outbound_inbound_unmeasured: '可出，入向未测',
  outbound_blocked: '不可出，入向未测',
  outbound_tls_failed: '出向网络可达但 TLS 失败，入向未测',
  unknown: '方向未确认',
};

/** 画布上「暴露面信息卡」的列表行数限制（超出给出「另有 N 条」）。 */
export const EXPOSURE_PANEL_LISTENER_LIMIT = 6;
export const EXPOSURE_PANEL_REACH_LIMIT = 4;

/** 暴露面信息卡高度：按两侧列表的最大行数算，保证布局里预留的盒子刚好装下。 */
export function exposurePanelHeight(exposure: HostExposureFact): number {
  const listenerRows =
    Math.min(exposure.listeners.length, EXPOSURE_PANEL_LISTENER_LIMIT) +
    (exposure.listeners.length > EXPOSURE_PANEL_LISTENER_LIMIT ? 1 : 0);
  const reachRows =
    Math.min(exposure.reachability.length, EXPOSURE_PANEL_REACH_LIMIT) +
    (exposure.reachability.length > EXPOSURE_PANEL_REACH_LIMIT ? 1 : 0);
  const rows = Math.max(listenerRows, reachRows, 1);
  // 112 是多行表头 / 底部说明的固定开销，余量留给窄容器时表头换行。
  return 112 + rows * 14;
}
