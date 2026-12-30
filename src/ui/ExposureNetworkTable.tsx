import {
  EXPOSURE_DIRECTION_LABELS,
  EXPOSURE_DIRECTION_TONES,
  EXPOSURE_OUTCOME_META,
  exposureNetworkEvidence,
  groupExposureNetworks,
  type ExposureNetworkRow,
  type HostExposureFact,
} from '../index';

type Props = {
  exposure: HostExposureFact;
  /** 最多展示多少个网络行（超出给出「另有 N 个网络」）；不传 = 全部。 */
  limit?: number;
  /** 紧凑卡片：单行截断；详情面板展开时允许换行。 */
  dense?: boolean;
};

/**
 * 「网络 / 结论 / 证据」三列共用的网格模板。
 * 外部地址表复用同一份，两块的「证据」列才能上下对齐。
 */
export const EXPOSURE_GRID =
  'grid grid-cols-[minmax(100px,0.6fr)_minmax(88px,0.5fr)_minmax(0,3.4fr)] items-start gap-2';

function directionText(row: ExposureNetworkRow): string {
  return row.directionLabels.length > 0
    ? row.directionLabels.join(' / ')
    : (EXPOSURE_DIRECTION_LABELS.unknown ?? '方向未确认');
}

function directionTone(row: ExposureNetworkRow): string {
  if (row.directions.length === 1) {
    return EXPOSURE_DIRECTION_TONES[row.directions[0]] ?? 'text-ink-soft';
  }
  return row.directions.length === 0 ? 'text-ink-faint' : 'text-ink-soft';
}

function networkTitle(row: ExposureNetworkRow): string {
  const lines = [`网络：${row.network}（${row.vantages.join(' / ')}）`];
  if (row.directions.length > 0) {
    lines.push(
      `方向：${row.directionLabels.join(' / ')}` +
        (row.failureClasses.length > 0 ? `（${row.failureClasses.join(' / ')}）` : ''),
    );
  }
  for (const probe of row.probes) {
    const outcome = EXPOSURE_OUTCOME_META[probe.outcome]?.label ?? probe.outcome;
    const parts = [
      `${probe.vantage_id} ${probe.proto}/${probe.family}/${probe.port}`,
      outcome,
    ];
    if (probe.observed_source_ip) parts.push(`源 ${probe.observed_source_ip}`);
    if (probe.binding_outcome) {
      parts.push(`绑定 ${probe.binding_port ?? '—'} ${probe.binding_outcome}`);
    }
    lines.push(parts.join(' · '));
  }
  if (row.probes.length === 0 && row.failureClasses.length > 0) {
    lines.push(`灯塔认领失败：${row.failureClasses.join(' / ')}`);
  }
  return lines.join('\n');
}

/**
 * 暴露面的「按网络」表：网络（灯塔侧网段 / 互联网）→ 结论（方向）→ 证据（逐端口实测）。
 *
 * 同一个网络下有多台灯塔时合并为一行；完整逐端口记录放在证据列的悬停提示里。
 */
export default function ExposureNetworkTable({ exposure, limit, dense = true }: Props) {
  const networks = groupExposureNetworks(exposure);
  if (networks.length === 0) {
    return (
      <p className="text-[10px] leading-3 text-ink-faint">
        未执行灯塔回连实测（本次调查只有本机监听数据）
      </p>
    );
  }
  const visible = limit != null ? networks.slice(0, limit) : networks;
  const overflow = limit != null ? networks.length - visible.length : 0;
  const grid = EXPOSURE_GRID;

  return (
    <div className="min-w-0">
      <div
        className={`${grid} border-b border-line-soft pb-1 text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint`}
      >
        <span>网络</span>
        <span>结论</span>
        <span>证据</span>
      </div>
      <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
        {visible.map((row) => {
          const evidence = exposureNetworkEvidence(row);
          const title = networkTitle(row);
          return (
            <li
              key={row.key}
              className={`${grid} ${dense ? 'py-0.5 text-[10px] leading-3' : 'py-0.5 text-[10px] leading-4'}`}
            >
              <span
                className={`font-mono text-[9.5px] text-ink-soft ${dense ? 'truncate' : 'break-words'}`}
                title={title}
              >
                {row.network}
              </span>
              <span
                className={`${directionTone(row)} font-medium ${dense ? 'truncate' : 'break-words'}`}
                title={title}
              >
                {directionText(row)}
              </span>
              <span
                className={`text-ink-mute ${dense ? 'line-clamp-2' : 'break-words'}`}
                title={title}
              >
                {evidence}
              </span>
            </li>
          );
        })}
        {overflow > 0 ? (
          <li className="text-[9px] leading-3 text-ink-faint">… 另有 {overflow} 个网络</li>
        ) : null}
      </ul>
    </div>
  );
}
