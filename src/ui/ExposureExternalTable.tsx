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
 * 外部地址可达性：先给「结论」，再按判定分组展示 证明 / 证伪 / 未决（列 = 判定 / 命题 / 证据）。
 * 与 agentd 调查报告的「结论 ** 证明： / 证伪： / 未决：** 证据」同口径。
 *
 * 证据列是逐目标的**完整**列表（不在这里截断），紧凑卡片靠 `line-clamp` 折叠，
 * 完整归属依据与信标跳数在悬停提示 `title` 里。
 */
export default function ExposureExternalTable({ exposure, dense = true }: Props) {
  const rows = groupExposureExternalReachability(exposure);
  if (rows.length === 0) return null;
  const conclusion = exposureExternalConclusion(exposure);
  const grid = EXPOSURE_GRID;

  return (
    <div className="min-w-0">
      <div
        className={`${grid} border-b border-line-soft pb-1 text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint`}
      >
        <span>外部地址</span>
        <span>结论</span>
        <span>证据</span>
      </div>
      {conclusion ? (
        <p
          className={`mt-1 text-ink-soft ${
            dense ? 'line-clamp-2 text-[10px] leading-3' : 'break-words text-[10px] leading-4'
          }`}
          title={conclusion}
        >
          {conclusion}
        </p>
      ) : null}
      <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
        {rows.map((row) => (
          <li
            key={row.key}
            className={`${grid} ${dense ? 'py-0.5 text-[10px] leading-3' : 'py-0.5 text-[10px] leading-4'}`}
          >
            <span
              className={`${row.tone} font-medium ${dense ? 'truncate' : 'break-words'}`}
              title={row.label}
            >
              {row.label}
            </span>
            <span
              className={`text-ink-soft ${dense ? 'line-clamp-2' : 'break-words'}`}
              title={row.claim}
            >
              {row.claim}
            </span>
            <span
              className={`text-ink-mute ${dense ? 'line-clamp-2' : 'break-words'}`}
              title={row.title}
            >
              {row.evidence}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
