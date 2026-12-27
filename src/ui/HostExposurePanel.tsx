import type { HostExposureFact } from '../index';
import {
  EXPOSURE_ATTRIBUTION_LABELS,
  EXPOSURE_DIRECTION_LABELS,
  EXPOSURE_LEVEL_LABELS,
  EXPOSURE_OUTCOME_META,
  EXPOSURE_PANEL_LISTENER_LIMIT,
  EXPOSURE_PANEL_REACH_LIMIT,
  EXPOSURE_SCOPE_LABELS,
  EXPOSURE_SCOPE_ORDER,
  EXPOSURE_THREAT_META,
  formatCount,
  formatRelative,
} from '../index';

type Props = {
  exposure: HostExposureFact;
};

/**
 * 主机页右侧的「暴露面」信息卡：从主机卡里拆出来，单独占主机右侧空位。
 * 高度由 `exposurePanelHeight(exposure)` 计算、由布局预留，内容不会溢出。
 */
export default function HostExposurePanel({ exposure }: Props) {
  const threat = EXPOSURE_THREAT_META[exposure.threat_level] ?? EXPOSURE_THREAT_META.unknown;
  const level =
    typeof exposure.network_exposure_level === 'number'
      ? [
          `L${exposure.network_exposure_level}`,
          EXPOSURE_LEVEL_LABELS[exposure.network_exposure_level],
        ]
          .filter(Boolean)
          .join(' ')
      : null;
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

  return (
    <div className="flex h-full flex-col rounded-xl border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-mute">
          暴露面
        </span>
        <span
          className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-medium leading-none ${threat.badge}`}
          title="网关声明的网络威胁等级（声明映射，不是实测危险判定）"
        >
          威胁 {threat.label}
        </span>
        <span className="text-[10px] text-ink-mute">
          {level ?? '未设置网络等级'}
        </span>
        <span className="text-[10px] text-ink-faint">
          监听 {formatCount(listeners.length)} · 实测可达 {formatCount(reachableCount)}
        </span>
        <span className="ml-auto text-[9.5px] text-ink-faint" title={exposure.observed_at}>
          调查于 {formatRelative(exposure.observed_at)}
        </span>
      </div>

      <div className="atlas-grid mt-2 flex-1 grid-cols-2 gap-4">
        <div className="min-w-0">
          <div className="mb-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            监听（{formatCount(listeners.length)}）
          </div>
          {listeners.length > 0 ? (
            <ul className="space-y-0.5">
              {listeners.slice(0, EXPOSURE_PANEL_LISTENER_LIMIT).map((listener, index) => (
                <li
                  key={`${listener.proto}:${listener.address}:${listener.port}:${index}`}
                  className="flex items-baseline justify-between gap-2 text-[10px] leading-3"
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
              {listeners.length > EXPOSURE_PANEL_LISTENER_LIMIT ? (
                <li className="text-[9px] leading-3 text-ink-faint">
                  … 另有 {formatCount(listeners.length - EXPOSURE_PANEL_LISTENER_LIMIT)} 条监听
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="text-[10px] leading-3 text-ink-faint">本次调查没有采到监听记录</p>
          )}
        </div>

        <div className="min-w-0 border-l border-line-soft pl-4">
          <div className="mb-1 text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            可达性（{formatCount(reachableCount)}/{formatCount(reachability.length)}）
          </div>
          {reachability.length > 0 ? (
            <ul className="space-y-0.5">
              {reachability.slice(0, EXPOSURE_PANEL_REACH_LIMIT).map((row, index) => {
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
                    className="flex items-baseline justify-between gap-2 text-[10px] leading-3"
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
              {reachability.length > EXPOSURE_PANEL_REACH_LIMIT ? (
                <li className="text-[9px] leading-3 text-ink-faint">
                  … 另有 {formatCount(reachability.length - EXPOSURE_PANEL_REACH_LIMIT)} 条实测
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="text-[10px] leading-3 text-ink-faint">
              未执行灯塔回连实测（只有主机监听数据）
            </p>
          )}
        </div>
      </div>

      <p className="mt-1 text-[9px] leading-3 text-ink-faint">
        威胁等级是网关声明的映射，不是实测危险判定
      </p>
    </div>
  );
}
