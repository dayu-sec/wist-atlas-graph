import { useEffect, useRef } from 'react';
import type { HostExposureFact } from '../index';
import {
  EXPOSURE_LEVEL_LABELS,
  EXPOSURE_PANEL_NETWORK_LIMIT,
  EXPOSURE_THREAT_META,
  formatCount,
  formatRelative,
} from '../index';
import ExposureNetworkTable from './ExposureNetworkTable';
import ExposureExternalTable from './ExposureExternalTable';

type Props = {
  exposure: HostExposureFact;
  /** 内容实际高度（px）：布局用它给信息卡设高度，不再按行数估算留白。 */
  onHeightChange?: (height: number) => void;
};

/**
 * 主机带下方的「暴露面」信息卡：按灯塔侧网络展示「网络 / 结论 / 证据」。
 * 高度由卡片内容实测回传（`onHeightChange`），布局不再靠估算预留，避免底部留白。
 */
export default function HostExposurePanel({ exposure, onHeightChange }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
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
  const reachableCount = exposure.reachability.filter((row) => row.outcome === 'reachable').length;
  // 外部地址实测的可访问数与「灯塔回连可访问」不是一个口径，分开写，不混叫「实测可访问」。
  const externalFacts = exposure.external_reachability ?? [];
  const externalReachableCount = externalFacts.filter(
    (row) => row.outcome === 'reachable',
  ).length;
  const externalListeners = exposure.listeners.filter(
    (listener) => listener.bind_scope !== 'loopback',
  ).length;

  useEffect(() => {
    const element = rootRef.current;
    if (!element || !onHeightChange) return;
    const report = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      if (height > 0) onHeightChange(height);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [exposure, onHeightChange]);

  return (
    <div
      ref={rootRef}
      className="flex flex-col rounded-xl border border-line bg-surface px-4 py-3"
    >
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
        <span className="text-[10px] text-ink-mute">{level ?? '未设置网络等级'}</span>
        <span className="text-[10px] text-ink-faint">
          监听 {formatCount(exposure.listeners.length)}
          {externalListeners !== exposure.listeners.length
            ? `（对外 ${formatCount(externalListeners)}）`
            : ''}{' '}
          · 灯塔可访问 {formatCount(reachableCount)}
          {externalFacts.length > 0
            ? ` · 外部地址可访问 ${formatCount(externalReachableCount)}`
            : ''}
        </span>
        <span className="ml-auto text-[9.5px] text-ink-faint" title={exposure.observed_at}>
          调查于 {formatRelative(exposure.observed_at)}
        </span>
      </div>

      <div className="mt-2">
        <ExposureNetworkTable
          exposure={exposure}
          limit={EXPOSURE_PANEL_NETWORK_LIMIT}
          dense
        />
        {exposure.external_reachability?.length ||
        exposure.external_probes?.length ||
        exposure.external_targets?.length ? (
          <div className="mt-2 border-t border-line-soft pt-1.5">
            <ExposureExternalTable exposure={exposure} dense />
          </div>
        ) : null}
      </div>

      <p className="mt-2 text-[9px] leading-3 text-ink-faint">
        威胁等级是网关声明的映射，不是实测危险判定
      </p>
    </div>
  );
}
