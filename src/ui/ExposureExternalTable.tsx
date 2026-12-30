import {
  exposureExternalConclusion,
  groupExposureExternalReachability,
  type HostExposureFact,
} from '../index';
import { EXPOSURE_GRID } from './ExposureNetworkTable';

type Props = {
  exposure: HostExposureFact;
  /** 紧凑卡片：单行截断；详情面板展开时允许换行。 */
  dense?: boolean;
};

/**
 * 外部地址可达性：先给「结论」（与 agentd 调查报告同口径），再按判定分组展示
 * 证明 / 证伪 / 未决（列 = 判定 / 命题 / 证据）。
 *
 * 证据列是逐目标的**完整**列表（不在派生层与密集卡片里截断，卡片高度由实测回填）；
 * 完整归属依据与信标跳数在悬停提示 `title` 里。
 */
export default function ExposureExternalTable({ exposure, dense = true }: Props) {
  const rows = groupExposureExternalReachability(exposure);
  if (rows.length === 0) return null;
  const conclusion = exposureExternalConclusion(exposure);
  const grid = EXPOSURE_GRID;
  const textSize = dense ? 'text-[10px] leading-3' : 'text-[10px] leading-4';

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
          外部地址
        </span>
        {conclusion ? (
          <span className={`text-ink-soft break-words ${textSize}`} title={conclusion}>
            {conclusion}
          </span>
        ) : null}
      </div>
      <div
        className={`${grid} mt-1 border-b border-line-soft pb-1 text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint`}
      >
        <span>判定</span>
        <span>命题</span>
        <span>证据</span>
      </div>
      <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
        {rows.map((row) => (
          <li key={row.key} className={`${grid} py-0.5 ${textSize}`}>
            <span className={`${row.tone} font-medium break-words`} title={row.label}>
              {row.label}
            </span>
            <span className="text-ink-soft break-words" title={row.claim}>
              {row.claim}
            </span>
            <span className="text-ink-mute break-words" title={row.title}>
              {row.evidence}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
