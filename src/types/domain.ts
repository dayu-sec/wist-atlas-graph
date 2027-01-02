// ============================================================
// wist-atlas visualization — V1 domain types
// Aligned with topology-visualization-frontend-architecture.md
// V1 scope: host + network + responsibility only
// ============================================================

// ---- Layer classification (V1: only 2 layers) ----
export type LayerKind = 'resource' | 'governance';

// ---- Node kind (V1: only 3 object types) ----
export type NodeKind =
  | 'HostInventory'
  | 'NetworkDomain'
  | 'NetworkSegment'
  | 'ElasticIp'
  | 'ProcessRuntime'
  | 'ProcessSummary'
  | 'ProcessGroup'
  | 'ServiceEntity'
  | 'ServiceInstance'
  | 'ContainerRuntime'
  | 'Subject';

// ---- Edge kind (V1: only 2 relation types) ----
export type EdgeKind =
  | 'network_domain_assoc'
  | 'eip_host_assoc'
  | 'host_network_assoc'
  | 'host_process_assoc'
  | 'host_service_assoc'
  | 'host_container_assoc'
  | 'service_instance_assoc'
  | 'container_service_assoc'
  | 'process_service_assoc'
  | 'responsibility_assignment';

// ---- Layer → NodeKind mapping ----
export const LAYER_NODE_KINDS: Record<LayerKind, readonly NodeKind[]> = {
  resource:   ['HostInventory', 'NetworkDomain', 'NetworkSegment', 'ElasticIp', 'ProcessRuntime', 'ProcessSummary', 'ProcessGroup', 'ServiceEntity', 'ServiceInstance', 'ContainerRuntime'],
  governance: ['Subject'],
};

// ---- Core DTOs ----
export type HostProcessTopologyNode = {
  id: string;                     // visual element ID (not necessarily the backend UUID)
  objectKind: NodeKind;           // backend object type
  objectId: string;               // backend object UUID
  layer: LayerKind;
  label: string;                  // display name
  properties: Record<string, unknown>;
};

export type HostProcessTopologyEdge = {
  id: string;
  edgeKind: EdgeKind;
  source: string;                 // node id
  target: string;                 // node id
  label?: string;
  properties?: Record<string, unknown>;
};

export type HostProcessTopologyGraph = {
  nodes: HostProcessTopologyNode[];
  edges: HostProcessTopologyEdge[];
  metadata?: {
    queryTime: string;
    tenantId?: string;
    focusObjectKind?: NodeKind;
    focusObjectId?: string;
    truncated?: boolean;
    /** 后端 graph 接口实际返回的计数（状态栏与左栏用） */
    hostCount?: number;
    processCount?: number;
  };
};

export type HostTopologyHost = {
  id: string;
  hostName: string;
  machineId?: string | null;
  osName?: string | null;
  osVersion?: string | null;
  /** CPU 架构（`aarch64` / `x86_64`）。M1 之后的后端才有，老数据为 null。 */
  arch?: string | null;
  /** 云侧实例 ID。有它说明这台机跟云账号资产归并上了（不是纯端侧发现）。 */
  cloudInstanceId?: string | null;
  /** 云账号归属（`vendor:AccountId`）。只有云侧来源才有。 */
  cloudAccount?: string | null;
  /** 首个内网地址（`privateIps` 首项）；没有则为 `null`。 */
  ip?: string | null;
  /** 首个公网地址（`publicIps` 首项）；没有则为 `null`。 */
  publicIp?: string | null;
  /** 有效私网地址：端侧观测（physical 层）优先，云侧 `private_ips` 补齐。 */
  privateIps?: string[] | null;
  /** 公网地址（WanIP）；EIP 单独建模，不在这里重复。 */
  publicIps?: string[] | null;
  ipv6Addresses?: string[] | null;
};

export type ProcessStateCountDto = {
  state: string;
  count: number;
};

export type HostProcessGroupDto = {
  executable: string;
  displayName: string;
  processCount: number;
  totalMemoryRssKiB: number;
  dominantState?: string | null;
  stateSummary: ProcessStateCountDto[];
};

export type HostTopologyServiceEndpoint = {
  protocol: string;
  address: string;
  port: number;
};

export type HostTopologyServiceInstance = {
  instance: Record<string, unknown>;
  bindings: Record<string, unknown>[];
  processes: Record<string, unknown>[];
  /** 这个实例当前实际监听的地址（InstEp）；旧后端可能不带这个字段。 */
  endpoints?: HostTopologyServiceEndpoint[];
};

export type HostTopologyService = {
  service: Record<string, unknown>;
  instances: HostTopologyServiceInstance[];
  /** 主服务 TOP1..3；非主服务不返回该字段。 */
  primary_rank?: number;
  /** 主服务打分（所有服务都有）。 */
  primary_score?: number;
  /** 打分依据（空时省略）。 */
  primary_reasons?: string[];
};

/** 主机暴露面扩展事实的一条监听记录（`exposureFact.listeners[]`，snake_case）。 */
export type ExposureListenerFact = {
  proto: string;
  address: string;
  port: number;
  bind_scope: string;
  uid?: number | null;
  pids?: number[];
  process_names?: string[];
};

/** 主机暴露面扩展事实的一条可访问性实测（`exposureFact.reachability[]`）。 */
export type ExposureReachabilityFact = {
  vantage_id: string;
  vantage_kind?: string | null;
  lighthouse_id?: string | null;
  proto: string;
  family: string;
  port: number;
  /** `reachable` / `refused` / `timeout` / `unreachable` / `unknown`。 */
  outcome: string;
  observed_source_ip?: string | null;
  egress_attribution?: string | null;
  binding_outcome?: string | null;
  binding_port?: number | null;
  /** 灯塔侧所在网段（如 `10.168.0.0/24`）；旧版/未上报时缺失。 */
  vantage_network?: string | null;
  /** 与灯塔所在网络的方向结论 token（`outbound_only` 等）。 */
  direction?: string | null;
};

/** 逐灯塔的方向结论（含认领失败 / 无目标的灯塔）。 */
export type ExposureReachabilityDirectionFact = {
  vantage_id: string;
  vantage_kind?: string | null;
  lighthouse_id?: string | null;
  vantage_network?: string | null;
  direction: string;
  observed_source_ip?: string | null;
  binding_outcome?: string | null;
  binding_port?: number | null;
  /** 认领失败分类（`timeout` / `tls` / `connect` 等）。 */
  failure_class?: string | null;
};

/** 客户外部地址可访问性实测（`exposureFact.external_reachability[]`，v3）。 */
export type ExposureExternalReachabilityFact = {
  vantage_id: string;
  vantage_kind?: string | null;
  lighthouse_id?: string | null;
  external_ip: string;
  family: string;
  kind: string;
  sharing?: string | null;
  proto: string;
  port: number;
  outcome: string;
  local_port?: number | null;
  /** `confirmed` / `not_exposed` / `unconfirmed`。 */
  terminated_at_host: string;
  local_inbound?: string | null;
  port_source: string;
  scan_state?: string | null;
  scan_expires_at?: string | null;
  observed_source_ip?: string | null;
  inbound_match?: string | null;
  marker_ttl?: number | null;
  marker_tos?: number | null;
  marker_hops?: number | null;
  dscp_cleared?: boolean | null;
  inbound_ambiguous?: boolean | null;
  /** 本次探测耗时（毫秒；v4）。 */
  latency_ms?: number | null;
  /** 本目标探测窗口开始/结束（RFC3339 UTC；v4）。 */
  started_at?: string | null;
  finished_at?: string | null;
  /** 命中的入站 SYN 的 TTL / TOS 字节（v4）。 */
  hit_ttl?: number | null;
  hit_tos?: number | null;
  /** 灯塔本地源 IP / 源端口（NAT 前；v4）。 */
  source_ip?: string | null;
  source_port?: number | null;
};

/** 外部地址实测探测会话元信息（`exposureFact.external_probes[]`，v4）。 */
export type ExposureExternalProbeFact = {
  vantage_id: string;
  vantage_kind?: string | null;
  lighthouse_id?: string | null;
  vantage_network?: string | null;
  lighthouse_label?: string | null;
  observed_source_ip?: string | null;
  probe_id?: string | null;
  /** `existing_listener` / `test_listener`。 */
  mode?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  coverage: ExposureCoverageFact;
};

/** 外部地址实测覆盖计数（读到 / 被拒 / 跳过）。 */
export type ExposureCoverageFact = {
  read: number;
  rejected: number;
  skipped: number;
};

/** 外部地址扫描清单的一项（`exposureFact.external_targets[]`，v4）。 */
export type ExposureExternalTargetFact = {
  external_ip: string;
  family: string;
  kind: string;
  sharing?: string | null;
  port_source: string;
  scan_state?: string | null;
  scan_scanned_at?: string | null;
  scan_expires_at?: string | null;
  scan_open_ports_count?: number | null;
  scan_truncated?: boolean | null;
};

/** 外部地址实测的一条命题（`exposureFact.external_claims[]`，v4）。 */
export type ExposureExternalClaimFact = {
  /** `proof` / `disproof` / `undecided`。 */
  verdict: string;
  claim: string;
  evidence: string;
};

/** 最近一次暴露面调查的扩展事实（`wist.extfact.exposure` 入库后的最新快照）。 */
export type HostExposureFact = {
  host_id: string;
  tenant_id: string;
  /** 网关管理面声明的网络暴露等级（0 互联网 / 1 办公网 / 2 受限内网 / 3 隔离）；未设置时 null/缺失。 */
  network_exposure_level?: number | null;
  /** 声明映射的威胁等级：`high` / `medium` / `low` / `none` / `unknown`。 */
  threat_level: string;
  listeners: ExposureListenerFact[];
  reachability: ExposureReachabilityFact[];
  /** 逐灯塔方向结论（v2 起；旧事实省略）。 */
  reachability_directions?: ExposureReachabilityDirectionFact[];
  /** 客户外部地址可访问性实测（v3 起；旧事实省略）。 */
  external_reachability?: ExposureExternalReachabilityFact[];
  /** 外部地址实测探测会话元信息（v4 起；旧事实省略）。 */
  external_probes?: ExposureExternalProbeFact[];
  /** 外部地址扫描清单（v4 起；旧事实省略）。 */
  external_targets?: ExposureExternalTargetFact[];
  /** 外部地址实测命题（v4 起；旧事实省略）。 */
  external_claims?: ExposureExternalClaimFact[];
  observed_at: string;
  command_id: string;
  topic: string;
  source_name: string;
};

export type HostTopologyDto = {
  host: HostTopologyHost;
  latestRuntime?: Record<string, unknown> | null;
  processGroups: Record<string, unknown>[];
  processes: Record<string, unknown>[];
  networkSegments: Record<string, unknown>[];
  networkAssocs: Record<string, unknown>[];
  services: HostTopologyService[];
  /** 嵌套的 domain 对象保持 snake_case（与 services 一致）。 */
  containers: HostContainerDto[];
  /** 最近一次暴露面调查的扩展事实；没调查过的主机不返回该字段。 */
  exposureFact?: HostExposureFact | null;
  assignments: Record<string, unknown>[];
  generatedAt: string;
};

/** `GET /api/hosts/{id}/services`：单机服务清单（含实例与监听端点）。 */
export type HostServicesDto = {
  host: HostTopologyHost;
  services: HostTopologyService[];
  generatedAt: string;
};

/** 一个容器。只读：资产来自采集，不在控制台里改。 */
export type HostContainerDto = {
  container_id: string;
  host_id: string;
  runtime_type: string;
  runtime_namespace?: string | null;
  container_name?: string | null;
  image_ref?: string | null;
  external_ref?: string | null;
  started_at?: string | null;
  last_seen_at: string;
  pod_uid?: string | null;
  pod_name?: string | null;
  k8s_namespace?: string | null;
};

/** `GET /api/hosts` 的条目：只够「选主机」用的规模信息，不带进程明细。 */
export type HostSummaryDto = {
  id: string;
  hostName: string;
  machineId?: string | null;
  osName?: string | null;
  osVersion?: string | null;
  arch?: string | null;
  processCount: number;
  segmentCount: number;
  lastInventoryAt: string;
  stale: boolean;
  staleAt?: string | null;
};

export type HostListDto = {
  hosts: HostSummaryDto[];
  limit: number;
  offset: number;
};

export type ServiceSummaryDto = {
  id: string;
  name: string;
  serviceType: string;
  boundary: string;
  externalRef?: string | null;
  /** 仍有存活进程的实例数。 */
  instanceCount: number;
  /** 这些实例落在几台主机上。 */
  hostCount: number;
};

export type ServiceListDto = {
  services: ServiceSummaryDto[];
  limit: number;
  offset: number;
};

export type HostProcessOverviewDto = {
  host: HostTopologyHost;
  totalProcesses: number;
  totalGroups: number;
  topGroups: HostProcessGroupDto[];
  truncatedGroupCount: number;
  generatedAt: string;
};

export type HostProcessGroupsPageDto = {
  host: HostTopologyHost;
  totalProcesses: number;
  totalGroups: number;
  groups: HostProcessGroupDto[];
  limit: number;
  offset: number;
  hasMore: boolean;
  generatedAt: string;
};

export type LoadedProcessGroupsState = {
  groups: HostProcessGroupDto[];
  offset: number;
  limit: number;
  hasMore: boolean;
  totalGroups: number;
};

// ---- API response wrapper ----
export type ApiResponse<T> =
  | { status: 'ok'; data: T }
  | { status: 'error'; code: string; message: string };

// ---- App state (single graph view, no multi-view routing in V1) ----
export type AppState = {
  graph: HostProcessTopologyGraph | null;
  hostTopology: HostTopologyDto | null;
  loading: boolean;
  error: string | null;

  selectedNodeId: string | null;
  /** 显式聚焦：只亮这个节点和一跳邻居，其余压暗。null = 全景。 */
  focusNodeId: string | null;
  layerVisibility: Record<LayerKind, boolean>;
  searchQuery: string;
  /** 进程归属过滤：全部 / 只看用户进程 / 只看系统进程。 */
  processFilter: 'all' | 'user' | 'system';
  /** 网段归属过滤：全部 / 共享网段 / 本机内部（回环、链路本地、虚拟网桥）。 */
  networkFilter: 'all' | 'shared' | 'host';
  /** Agent 归属过滤：全部 / 只看装了 agentd 的主机 / 只看没装的主机。 */
  agentFilter: 'all' | 'agent' | 'none';
};

export type AppAction =
  | { type: 'FETCH_GRAPH_START' }
  | { type: 'FETCH_GRAPH_SUCCESS'; graph: HostProcessTopologyGraph }
  | { type: 'FETCH_HOST_TOPOLOGY_SUCCESS'; hostTopology: HostTopologyDto | null }
  /** 图换主机时清空资产卡；**同一台主机则保留** —— 否则两份请求谁后回来就把对方抹掉。 */
  | { type: 'CLEAR_HOST_TOPOLOGY_UNLESS'; hostObjectId: string }
  | { type: 'FETCH_GRAPH_ERROR'; error: string }
  | { type: 'SELECT_NODE'; nodeId: string | null }
  | { type: 'FOCUS_NODE'; nodeId: string }
  | { type: 'CLEAR_FOCUS' }
  | { type: 'TOGGLE_LAYER'; layer: LayerKind }
  | { type: 'SET_SEARCH'; query: string }
  | { type: 'SET_PROCESS_FILTER'; filter: 'all' | 'user' | 'system' }
  | { type: 'SET_NETWORK_FILTER'; filter: 'all' | 'shared' | 'host' }
  | { type: 'SET_AGENT_FILTER'; filter: 'all' | 'agent' | 'none' };

// ---- Cytoscape element data extensions ----
export type CyNodeData = {
  id: string;
  objectKind: NodeKind;
  layer: LayerKind;
  label: string;
  properties: Record<string, unknown>;
};

export type CyEdgeData = {
  id: string;
  source: string;
  target: string;
  edgeKind: EdgeKind;
  label: string;
  properties?: Record<string, unknown>;
};
