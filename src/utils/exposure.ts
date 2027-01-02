/**
 * 暴露面扩展事实（`wist.extfact.exposure`）的展示口径。
 *
 * 只做「声明值 → 中文标签 / 颜色」的映射：威胁等级是网关声明的映射，不是实测危险判定。
 * 详情面板与画布主机卡共用这一套，避免两边口径漂移。
 */
import type {
  ExposureExternalClaimFact,
  ExposureExternalProbeFact,
  ExposureExternalReachabilityFact,
  ExposureExternalTargetFact,
  ExposureReachabilityDirectionFact,
  ExposureReachabilityFact,
  HostExposureFact,
} from '../types/domain';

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
  reachable: { label: '可访问', tone: 'text-danger-strong' },
  refused: { label: '拒绝连接', tone: 'text-ok-strong' },
  timeout: { label: '超时', tone: 'text-ink-mute' },
  unreachable: { label: '不可访问', tone: 'text-ink-mute' },
  unknown: { label: '未知', tone: 'text-ink-faint' },
};

export const EXPOSURE_ATTRIBUTION_LABELS: Record<string, string> = {
  direct_interface: '直连网卡',
  verified_path: '已验证路径',
  reachable_but_unauthenticated: '未认证可访问',
  egress_only: '当前仅见出口',
};

export const EXPOSURE_FAILURE_LABELS: Record<string, string> = {
  config: '配置错误',
  dns: '域名解析失败',
  connect: '连接失败',
  timeout: '超时',
  tls: 'TLS 失败',
  http_rejected: 'HTTP 被拒',
  response: '响应异常',
  other: '其他',
};

/** 与灯塔所在网络的方向结论 token → 中文标签。 */
export const EXPOSURE_DIRECTION_LABELS: Record<string, string> = {
  bidirectional: '可出可入',
  outbound_only: '可出不可入',
  outbound_partial_inbound: '可出，入向部分可访问',
  outbound_inbound_unconfirmed: '可出，入向未确认',
  outbound_inbound_unmeasured: '可出，入向未测',
  outbound_blocked: '不可出，入向未测',
  outbound_tls_failed: '出向网络可访问但 TLS 失败，入向未测',
  unknown: '方向未确认',
};

/** 方向结论文本的颜色（只区分「入向有证据 / 未确认 / 未测得」，不判定安全）。 */
export const EXPOSURE_DIRECTION_TONES: Record<string, string> = {
  bidirectional: 'text-danger-strong',
  outbound_partial_inbound: 'text-warn-strong',
  outbound_inbound_unconfirmed: 'text-warn-strong',
  outbound_only: 'text-ink-soft',
  outbound_inbound_unmeasured: 'text-ink-mute',
  outbound_blocked: 'text-ink-mute',
  outbound_tls_failed: 'text-warn-strong',
  unknown: 'text-ink-faint',
};

/** 外部地址实测的归属判定 → 中文标签 / 颜色。 */
export const EXPOSURE_VERDICT_META: Record<
  string,
  { label: string; tone: string }
> = {
  confirmed: { label: '证明（终止在本机）', tone: 'text-danger-strong' },
  not_exposed: { label: '证伪（未到达本机）', tone: 'text-ok-strong' },
  unconfirmed: { label: '未决（无法确认）', tone: 'text-warn-strong' },
};

/** 本机入站 SYN 归属依据 token → 中文标签。 */
export const EXPOSURE_INBOUND_MATCH_LABELS: Record<string, string> = {
  source_tuple: '源元组',
  probe_marker: '探测信标',
  legacy: '旧版归属',
};

/** 外部地址实测探测模式 token → 中文标签。 */
export const EXPOSURE_PROBE_MODE_LABELS: Record<string, string> = {
  existing_listener: '探测现有监听端口',
  test_listener: '探测指定端口',
};

/** 外部地址类型 token → 中文标签。 */
export const EXPOSURE_EXTERNAL_KIND_LABELS: Record<string, string> = {
  eip: '弹性公网 IP',
  wan_ip: '公网 IP',
  eni_public_ip: 'ENI 公网 IP',
  nat_public_ip: 'NAT 公网 IP',
  load_balancer_vip: '负载均衡 VIP',
  unknown: '类型未知',
};

/** 外部地址共享属性 token → 中文标签。 */
export const EXPOSURE_SHARING_LABELS: Record<string, string> = {
  dedicated: '独占',
  shared: '共享',
  unknown: '共享属性未知',
};

/** 外部地址扫描状态 token → 中文标签。 */
export const EXPOSURE_SCAN_STATE_LABELS: Record<string, string> = {
  cache_hit: '缓存命中',
  scanned: '已扫描',
  partial: '扫描不完整',
  failed: '扫描失败',
  pending: '扫描未完成',
};

/** 外部地址实测命题判定 → 中文标签 / 颜色。 */
export const EXPOSURE_CLAIM_VERDICT_META: Record<string, { label: string; tone: string }> = {
  proof: { label: '证明', tone: 'text-danger-strong' },
  disproof: { label: '证伪', tone: 'text-ok-strong' },
  undecided: { label: '未决', tone: 'text-warn-strong' },
};

/** 画布上「暴露面信息卡」的网络行数限制（超出给出「另有 N 个网络」）。 */
export const EXPOSURE_PANEL_NETWORK_LIMIT = 6;

/** 兼容旧消费方的导出；列表已改为按网络分组展示。 */
export const EXPOSURE_PANEL_LISTENER_LIMIT = 6;
/** 兼容旧消费方的导出；详情面板已不限逐条实测行数。 */
export const EXPOSURE_PANEL_REACH_LIMIT = 4;

export type ExposureNetworkRow = {
  /** 分组键：`net:<cidr>` / `internet` / `unknown`。 */
  key: string;
  /** 展示名：灯塔侧网段，互联网映射为「互联网」，缺网段为「未标注网络」。 */
  network: string;
  kind: 'internal' | 'internet' | 'unknown';
  /** 本网络下的灯塔/vantage 标识（去重，保持首次出现顺序）。 */
  vantages: string[];
  directions: string[];
  directionLabels: string[];
  failureClasses: string[];
  probes: ExposureReachabilityFact[];
  reachable: ExposureReachabilityFact[];
  otherProbes: ExposureReachabilityFact[];
  sourceIps: string[];
  attributions: string[];
};

type VantageAccumulator = {
  vantageId: string;
  kind?: string | null;
  network?: string | null;
  directions: string[];
  failureClasses: string[];
  probes: ExposureReachabilityFact[];
  sourceIps: string[];
  attributions: string[];
};

function pushUnique<T>(list: T[], value: T | null | undefined): void {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || (list as unknown[]).includes(trimmed)) return;
    list.push(trimmed as T);
    return;
  }
  if (!list.includes(value)) list.push(value);
}

function probePortKey(row: ExposureReachabilityFact): string {
  return `${row.proto}/${row.family}`;
}

function formatProbePorts(rows: ExposureReachabilityFact[]): string {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = probePortKey(row);
    const ports = groups.get(key) ?? [];
    if (!ports.includes(row.port)) ports.push(row.port);
    groups.set(key, ports);
  }
  return [...groups]
    .map(([prefix, ports]) => `${prefix} ${[...ports].sort((a, b) => a - b).join(',')}`)
    .join('；');
}

function failureLabel(token: string): string {
  const label = EXPOSURE_FAILURE_LABELS[token];
  return label ? `${label}（${token}）` : token;
}

/**
 * 暴露面事实按「面向的网络」分组：一个灯塔侧网段 / 互联网一行。
 *
 * 方向结论来自 `reachability_directions[]`；没有方向行时回退到 `reachability[]` 每行的
 * `direction`。同一网络下有多个 vantage 时合并成一行，证据保留全部实测记录。
 */
export function groupExposureNetworks(exposure: HostExposureFact): ExposureNetworkRow[] {
  const vantages = new Map<string, VantageAccumulator>();
  const ensure = (vantageId: string): VantageAccumulator | null => {
    const id = vantageId.trim();
    if (!id) return null;
    let acc = vantages.get(id);
    if (!acc) {
      acc = {
        vantageId: id,
        kind: null,
        network: null,
        directions: [],
        failureClasses: [],
        probes: [],
        sourceIps: [],
        attributions: [],
      };
      vantages.set(id, acc);
    }
    return acc;
  };

  const addDirection = (row: ExposureReachabilityDirectionFact): void => {
    const acc = ensure(row.vantage_id);
    if (!acc) return;
    if (row.vantage_kind) acc.kind = row.vantage_kind;
    if (row.vantage_network?.trim()) acc.network = row.vantage_network.trim();
    pushUnique(acc.directions, row.direction);
    pushUnique(acc.failureClasses, row.failure_class);
    pushUnique(acc.sourceIps, row.observed_source_ip);
  };

  for (const row of exposure.reachability_directions ?? []) addDirection(row);

  for (const row of exposure.reachability) {
    const acc = ensure(row.vantage_id);
    if (!acc) continue;
    if (row.vantage_kind) acc.kind = row.vantage_kind;
    if (row.vantage_network?.trim()) acc.network = row.vantage_network.trim();
    pushUnique(acc.directions, row.direction);
    pushUnique(acc.sourceIps, row.observed_source_ip);
    pushUnique(acc.attributions, row.egress_attribution);
    acc.probes.push(row);
  }

  const groups = new Map<string, ExposureNetworkRow>();
  for (const acc of vantages.values()) {
    const networkRaw = acc.network?.trim() ?? '';
    const isInternet = (acc.kind ?? '').toLowerCase() === 'internet';
    const key = networkRaw ? `net:${networkRaw}` : isInternet ? 'internet' : 'unknown';
    const network = networkRaw || (isInternet ? '互联网' : '未标注网络');
    const kind: ExposureNetworkRow['kind'] = networkRaw ? 'internal' : isInternet ? 'internet' : 'unknown';

    let row = groups.get(key);
    if (!row) {
      row = {
        key,
        network,
        kind,
        vantages: [],
        directions: [],
        directionLabels: [],
        failureClasses: [],
        probes: [],
        reachable: [],
        otherProbes: [],
        sourceIps: [],
        attributions: [],
      };
      groups.set(key, row);
    }
    pushUnique(row.vantages, acc.vantageId);
    for (const direction of acc.directions) {
      if (!row.directions.includes(direction)) {
        row.directions.push(direction);
        const label = EXPOSURE_DIRECTION_LABELS[direction] ?? direction;
        if (!row.directionLabels.includes(label)) row.directionLabels.push(label);
      }
    }
    for (const failure of acc.failureClasses) pushUnique(row.failureClasses, failure);
    for (const source of acc.sourceIps) pushUnique(row.sourceIps, source);
    for (const attribution of acc.attributions) pushUnique(row.attributions, attribution);
    row.probes.push(...acc.probes);
  }

  const rows = [...groups.values()];
  for (const row of rows) {
    row.probes.sort((left, right) => {
      const leftReachable = left.outcome === 'reachable' ? 0 : 1;
      const rightReachable = right.outcome === 'reachable' ? 0 : 1;
      if (leftReachable !== rightReachable) return leftReachable - rightReachable;
      if (left.port !== right.port) return left.port - right.port;
      return left.proto.localeCompare(right.proto);
    });
    row.reachable = row.probes.filter((probe) => probe.outcome === 'reachable');
    row.otherProbes = row.probes.filter((probe) => probe.outcome !== 'reachable');
  }
  return rows;
}

/**
 * 一行的「证据」摘要：逐端口实测 + 来源 IP / 出口归因；没有逐端口结果时说明认领失败。
 *
 * 只陈述证据，不写「安全 / 未暴露」这类否定结论。
 */
export function exposureNetworkEvidence(row: ExposureNetworkRow): string {
  const parts: string[] = [];
  if (row.reachable.length > 0) {
    parts.push(`可访问 ${formatProbePorts(row.reachable)}`);
  }
  const outcomeOrder = ['refused', 'timeout', 'unreachable', 'unknown'];
  for (const outcome of outcomeOrder) {
    const rows = row.otherProbes.filter((probe) => probe.outcome === outcome);
    if (rows.length === 0) continue;
    const label = EXPOSURE_OUTCOME_META[outcome]?.label ?? outcome;
    parts.push(`${label} ${formatProbePorts(rows)}`);
  }
  for (const outcome of row.otherProbes) {
    if (outcomeOrder.includes(outcome.outcome)) continue;
    const rows = row.otherProbes.filter((probe) => probe.outcome === outcome.outcome);
    parts.push(`${outcome.outcome} ${formatProbePorts(rows)}`);
  }

  if (row.probes.length === 0) {
    if (row.failureClasses.length > 0) {
      parts.push(`灯塔认领失败：${row.failureClasses.map(failureLabel).join(' / ')}`);
    } else if (row.directions.length > 0) {
      parts.push('无逐端口实测');
    }
  }

  if (row.attributions.length > 0 && row.probes.length > 0) {
    parts.push(
      row.attributions
        .map((token) => EXPOSURE_ATTRIBUTION_LABELS[token] ?? token)
        .join(' / '),
    );
  }
  if (row.sourceIps.length > 0) {
    parts.push(`源 ${row.sourceIps.join(', ')}`);
  }
  if (parts.length === 0) return row.probes.length > 0 ? '无逐端口实测' : '无实测证据';
  return `${row.vantages.join(' / ')} · ${parts.join(' · ')}`;
}

/** 暴露面信息卡高度：按「网络」行数与外部地址判定行数估算（宿主渲染后以实测高度回填）。 */
export function exposurePanelHeight(exposure: HostExposureFact): number {
  const networks = groupExposureNetworks(exposure);
  const rows =
    Math.min(networks.length, EXPOSURE_PANEL_NETWORK_LIMIT) +
    (networks.length > EXPOSURE_PANEL_NETWORK_LIMIT ? 1 : 0);
  const externalGroups = groupExposureExternalReachability(exposure);
  const externalItems = externalGroups.reduce((sum, row) => sum + row.items.length, 0);
  const probeLines = (exposure.external_probes ?? []).length > 0 ? 2 : 0;
  const claimLines = (exposure.external_claims ?? []).length;
  const scanLines = (exposure.external_targets ?? []).length;
  // 84 是内边距 / 标题行 / 表头 / 底部说明的固定开销；每行 18px（10px 字 + 行距）。
  // 外部地址块：结论行 + 观测/覆盖 + 每块判定行 + 逐目标一行 + 命题/扫描清单；
  // 实际高度由宿主渲染后实测回填。
  const externalExtra =
    externalGroups.length > 0 || probeLines > 0 || scanLines > 0
      ? 18 +
        (externalGroups.length + claimLines) * 18 +
        (externalItems + probeLines + scanLines) * 18
      : 0;
  return 84 + Math.max(rows, 1) * 18 + externalExtra;
}

export type ExposureExternalVerdictRow = {
  key: 'confirmed' | 'not_exposed' | 'unconfirmed';
  label: string;
  tone: string;
  /** 命题（与 agentd 调查报告的「证明 / 证伪 / 未决」同口径）：这组结论主张什么。 */
  claim: string;
  facts: ExposureExternalReachabilityFact[];
  targets: string[];
  /** 逐目标证据（展示层**一条一行**，不要拼成一段挤在一起）。 */
  items: ExposureExternalFactItem[];
  /** 证据的纯文本拼接（供 title / 测试用；展示层用 `items`）。 */
  evidence: string;
  title: string;
};

export type ExposureExternalFactItem = {
  /** `ip:port` */
  target: string;
  /** 该目标的实测摘要（可访问 · 本机入站 … · 源 …） */
  summary: string;
  /** 含端口来源 / 扫描状态 / 共享属性的悬停提示 */
  title: string;
};

function externalFactTarget(fact: ExposureExternalReachabilityFact): string {
  return `${fact.external_ip}:${fact.port}`;
}

/**
 * 本机入站观测的取值 → 人读文案（与 agentd 调查报告同口径）：
 * `syn_from_<ip>:<port>` 是命中的入站 SYN，`not_observed` 是观测可用但没看到可归属 SYN，
 * `unavailable` 是观测器本身不可用。原始 token 不能直接掳给用户看。
 */
export function exposureInboundSummary(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.startsWith('syn_from_')) {
    return `本机入站 SYN ${value.slice('syn_from_'.length)}`;
  }
  if (value === 'not_observed') return '本机入站未观测到可归属 SYN';
  if (value === 'unavailable') return '本机入站观测不可用';
  return `入站 ${value}`;
}

function externalFactSummary(fact: ExposureExternalReachabilityFact): string {
  const parts: string[] = [];
  const outcome = EXPOSURE_OUTCOME_META[fact.outcome]?.label ?? fact.outcome;
  if (outcome) parts.push(outcome);
  if (fact.local_port != null) parts.push(`本机端口 ${fact.local_port}`);
  if (fact.latency_ms != null) parts.push(`耗时 ${fact.latency_ms} ms`);
  if (fact.marker_ttl != null || fact.marker_tos != null) {
    const marker: string[] = [];
    if (fact.marker_ttl != null) marker.push(`TTL ${fact.marker_ttl}`);
    if (fact.marker_tos != null) {
      marker.push(`TOS ${fact.marker_tos}（DSCP ${fact.marker_tos >> 2}）`);
    }
    parts.push(`信标 ${marker.join(' / ')}`);
  }
  if (fact.inbound_match) {
    parts.push(EXPOSURE_INBOUND_MATCH_LABELS[fact.inbound_match] ?? fact.inbound_match);
  }
  if (fact.marker_hops != null) parts.push(`跳数 ${fact.marker_hops}`);
  if (fact.dscp_cleared) parts.push('DSCP 已清零');
  if (fact.hit_ttl != null || fact.hit_tos != null) {
    const hit: string[] = [];
    if (fact.hit_ttl != null) hit.push(`TTL ${fact.hit_ttl}`);
    if (fact.hit_tos != null) hit.push(`TOS ${fact.hit_tos}（DSCP ${fact.hit_tos >> 2}）`);
    parts.push(`入站 ${hit.join(' / ')}`);
  }
  const inbound = exposureInboundSummary(fact.local_inbound);
  if (inbound) parts.push(inbound);
  if (fact.source_ip || fact.source_port != null) {
    const source = `${fact.source_ip ?? '?'}:${fact.source_port ?? '?'}`;
    parts.push(`灯塔源 ${source}`);
  }
  if (fact.observed_source_ip) parts.push(`观测源 ${fact.observed_source_ip}`);
  if (fact.inbound_ambiguous) parts.push('多条候选/共享入站');
  return parts.join(' · ');
}

/**
 * 外部地址可访问性结论（与 agentd 调查报告的「结论：」同口径，从结构化事实反推）。
 * 没有外部地址实测时返回 null。
 */
export function exposureExternalConclusion(exposure: HostExposureFact): string | null {
  const facts = exposure.external_reachability ?? [];
  if (facts.length === 0) return null;
  const total = facts.length;
  const reachable = facts.filter((fact) => fact.outcome === 'reachable').length;
  const confirmed = facts.filter((fact) => fact.terminated_at_host === 'confirmed').length;
  const notExposed = facts.filter((fact) => fact.terminated_at_host === 'not_exposed').length;
  const unconfirmed = total - confirmed - notExposed;
  if (confirmed === 0 && notExposed === total) {
    return `结论：${total} 个外部地址端口实测结果中 ${reachable} 个可访问；判定这些可访问连接未终止在本机（可能停在客户其他主机 / LB / 反代 / NAT），本机在这些外部地址:端口上无暴露面。`;
  }
  const exposedFacts = facts.filter((fact) => fact.terminated_at_host === 'confirmed');
  const exposed =
    confirmed > 0
      ? `本机对互联网暴露面：确认暴露 ${confirmed} 个端口（${exposedFacts
          .map((fact) => `${fact.proto}/${fact.family}/${fact.external_ip}:${fact.port}`)
          .join('、')}）；`
      : '';
  return `结论：${exposed}${total} 个外部地址端口实测结果中 ${reachable} 个可访问：确认到达本机 ${confirmed} 个、判定未到达本机 ${notExposed} 个、无法确认 ${unconfirmed} 个；可访问不等于终止在本机（可能是客户其他主机 / LB / 反代 / NAT）。`;
}

const EXPOSURE_EXTERNAL_CLAIMS: Record<ExposureExternalVerdictRow['key'], (count: number) => string> = {
  confirmed: (count) => `本机对外暴露 ${count} 个端口（terminated_at_host=confirmed）`,
  not_exposed: (count) => `这 ${count} 个目标未终止在本机（可访问 ≠ 终止在本机）`,
  unconfirmed: (count) => `${count} 个目标是否终止在本机未决（terminated_at_host=unconfirmed）`,
};

/**
 * 外部地址可访问性按判定分组：证明（终止在本机）/ 证伪（未到达本机）/ 未决（无法确认）。
 * 组内保留逐目标事实（`claim` = 命题，`evidence` = 全部目标的证据）；`title` 附归属依据与信标跳数。
 */
export function groupExposureExternalReachability(
  exposure: HostExposureFact,
): ExposureExternalVerdictRow[] {
  const buckets: Record<ExposureExternalVerdictRow['key'], ExposureExternalReachabilityFact[]> = {
    confirmed: [],
    not_exposed: [],
    unconfirmed: [],
  };
  for (const fact of exposure.external_reachability ?? []) {
    const key =
      fact.terminated_at_host === 'confirmed'
        ? 'confirmed'
        : fact.terminated_at_host === 'not_exposed'
          ? 'not_exposed'
          : 'unconfirmed';
    buckets[key].push(fact);
  }
  const order: ExposureExternalVerdictRow['key'][] = ['confirmed', 'not_exposed', 'unconfirmed'];
  const rows: ExposureExternalVerdictRow[] = [];
  for (const key of order) {
    const facts = buckets[key];
    if (facts.length === 0) continue;
    const meta = EXPOSURE_VERDICT_META[key] ?? { label: key, tone: 'text-ink-soft' };
    const targets = facts.map(externalFactTarget);
    const items: ExposureExternalFactItem[] = facts.map((fact) => {
      const summary = externalFactSummary(fact);
      const title =
        `${fact.proto}/${fact.family}/${fact.external_ip}:${fact.port}` +
        (summary ? ` · ${summary}` : '') +
        (fact.kind ? ` · ${EXPOSURE_EXTERNAL_KIND_LABELS[fact.kind] ?? fact.kind}` : '') +
        (fact.sharing ? ` · ${EXPOSURE_SHARING_LABELS[fact.sharing] ?? fact.sharing}` : '') +
        (fact.port_source ? ` · 端口来源 ${fact.port_source}` : '') +
        (fact.scan_state ? ` · 扫描 ${fact.scan_state}` : '') +
        (fact.scan_expires_at ? ` · 缓存过期 ${fact.scan_expires_at}` : '') +
        (fact.started_at && fact.finished_at
          ? ` · 窗口 ${fact.started_at} .. ${fact.finished_at}`
          : '');
      return { target: externalFactTarget(fact), summary, title };
    });
    const evidence = items
      .map((item) => `${item.target}${item.summary ? `（${item.summary}）` : ''}`)
      .join('；');
    const titleLines = [
      `判定：${meta.label}（${facts.length} 个目标）`,
      ...items.map((item) => item.title),
    ];
    rows.push({
      key,
      label: meta.label,
      tone: meta.tone,
      claim: EXPOSURE_EXTERNAL_CLAIMS[key](facts.length),
      facts,
      targets,
      items,
      evidence,
      title: titleLines.join('\n'),
    });
  }
  return rows;
}

/** 外部地址实测的探测会话文案（与调查报告「观测：」同口径）；旧事实无 probes 时返回 null。 */
export function exposureExternalProbeSummary(exposure: HostExposureFact): string | null {
  const probes = exposure.external_probes ?? [];
  if (probes.length === 0) return null;
  const facts = exposure.external_reachability ?? [];
  const externalCount =
    exposure.external_targets?.length ?? new Set(facts.map((fact) => fact.external_ip)).size;
  const lines = probes.map((probe) => {
    const label = exposureProbeLabel(probe);
    const details: string[] = [];
    if (probe.mode) details.push(`模式：${EXPOSURE_PROBE_MODE_LABELS[probe.mode] ?? probe.mode}`);
    if (probe.probe_id) details.push(`任务号 ${probe.probe_id}`);
    const head = details.length > 0 ? `灯塔 ${label}（${details.join('，')}）` : `灯塔 ${label}`;
    const scoped = facts.filter((fact) => fact.vantage_id === probe.vantage_id);
    const results = scoped.length > 0 ? scoped : facts;
    const confirmed = results.filter((fact) => fact.terminated_at_host === 'confirmed').length;
    const notExposed = results.filter((fact) => fact.terminated_at_host === 'not_exposed').length;
    const counts = `外部地址 ${externalCount} 个；结果 ${results.length} 个（确认到达本机 ${confirmed} 个，未到达本机 ${notExposed} 个）`;
    const window =
      probe.started_at && probe.finished_at
        ? `；窗口 ${probe.started_at} .. ${probe.finished_at}`
        : '';
    return `观测：${head}；${counts}${window}`;
  });
  return lines.join('\n');
}

/** 外部地址实测的覆盖计数（读到 / 被拒 / 跳过）；无 probes 时返回 null。 */
export function exposureExternalCoverageSummary(exposure: HostExposureFact): string | null {
  const probes = exposure.external_probes ?? [];
  if (probes.length === 0) return null;
  const total = probes.reduce(
    (acc, probe) => ({
      read: acc.read + (probe.coverage?.read ?? 0),
      rejected: acc.rejected + (probe.coverage?.rejected ?? 0),
      skipped: acc.skipped + (probe.coverage?.skipped ?? 0),
    }),
    { read: 0, rejected: 0, skipped: 0 },
  );
  return `覆盖：读到 ${total.read} / 被拒 ${total.rejected} / 跳过 ${total.skipped}`;
}

/** 外部地址扫描清单的一行。 */
export type ExposureExternalScanRow = {
  key: string;
  ip: string;
  /** 一行可读的扫描状态：类型/共享/端口来源/扫描状态/开放端口/截断/时间。 */
  text: string;
  /** 扫描已完成且确认无开放端口（被跳过探测）；不得读成「未暴露」。 */
  skipped: boolean;
};

/** 外部地址扫描清单（v4 `external_targets[]`）；旧事实无该字段时返回空。 */
export function formatExposureExternalTargets(
  exposure: HostExposureFact,
): ExposureExternalScanRow[] {
  const targets: ExposureExternalTargetFact[] = exposure.external_targets ?? [];
  return targets.map((target, index) => {
    const parts: string[] = [];
    parts.push(EXPOSURE_EXTERNAL_KIND_LABELS[target.kind] ?? target.kind);
    if (target.sharing) {
      parts.push(EXPOSURE_SHARING_LABELS[target.sharing] ?? target.sharing);
    }
    if (target.scan_state) {
      parts.push(EXPOSURE_SCAN_STATE_LABELS[target.scan_state] ?? target.scan_state);
    }
    parts.push(`端口来源 ${target.port_source}`);
    if (target.scan_open_ports_count != null) {
      parts.push(`开放端口 ${target.scan_open_ports_count}`);
    }
    if (target.scan_truncated) parts.push('已截断');
    if (target.scan_scanned_at) parts.push(`扫描于 ${target.scan_scanned_at}`);
    if (target.scan_expires_at) parts.push(`缓存过期 ${target.scan_expires_at}`);
    const skipped =
      target.scan_open_ports_count === 0 &&
      !target.scan_truncated &&
      (target.scan_state === 'scanned' || target.scan_state === 'cache_hit');
    if (skipped) parts.push('无开放端口，未探测');
    return {
      key: `${target.external_ip}:${target.port_source}:${index}`,
      ip: target.external_ip,
      text: parts.join(' · '),
      skipped,
    };
  });
}

/** 按判定分组的报告命题（v4 `external_claims[]`）。 */
export type ExposureExternalClaimGroup = {
  key: 'proof' | 'disproof' | 'undecided';
  label: string;
  tone: string;
  claims: ExposureExternalClaimFact[];
};

export function groupExposureExternalClaims(
  exposure: HostExposureFact,
): ExposureExternalClaimGroup[] {
  const claims = exposure.external_claims ?? [];
  const order: ExposureExternalClaimGroup['key'][] = ['proof', 'disproof', 'undecided'];
  const groups: ExposureExternalClaimGroup[] = [];
  for (const key of order) {
    const items = claims.filter((claim) => claim.verdict === key);
    if (items.length === 0) continue;
    const meta = EXPOSURE_CLAIM_VERDICT_META[key] ?? { label: key, tone: 'text-ink-soft' };
    groups.push({ key, label: meta.label, tone: meta.tone, claims: items });
  }
  return groups;
}

/** 探测会话元信息中的灯塔展示名（无则退回 vantage_id）。 */
export function exposureProbeLabel(probe: ExposureExternalProbeFact): string {
  return probe.lighthouse_label?.trim() || probe.vantage_id;
}
