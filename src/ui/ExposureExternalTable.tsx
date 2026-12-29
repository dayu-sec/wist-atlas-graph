import {
  groupExposureExternalReachability,
  type HostExposureFact,
} from '../index';

type Props = {
  exposure: HostExposureFact;
  /** 紧凑卡片：单行截断；详情面板展开时允许换行。 */
  dense?: boolean;
};

/**
 * 外部地址可达性按判定展示：证明（终止在本机）/ 证伪（未到达本机）/ 未决（无法确认）。
 * 完整逐目标归属依据与信标跳数在悬停提示 `title` 里。
 */
export default function ExposureExternalTable({ exposure, dense = true }: Props) {
  const rows = groupExposureExternalReachability(exposure);
  if (rows.length === 0) return null;
  const grid = dense
    ? 'grid grid-cols-[1.15fr_2.85fr] items-start gap-2'
    : 'grid grid-cols-[1.15fr_2.85fr] items-start gap-2';

  return (
    <div className="min-w-0">
      <div
        className={`${grid} border-b border-line-soft pb-1 text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint`}
      >
        <span>外部地址</span>
        <span>判定 / 证据</span>
      </div>
      <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
        {rows.map((row) => (
          <li
            key={row.key}
            className={`${grid} ${dense ? 'py-0.5 text-[10px] leading-3' : 'py-0.5 text-[10px] leading-4'}`}
          >
            <span
              className={`${row.tone} font-medium ${dense ? 'truncate' : 'break-words'}`}
              title={row.title}
            >
              {row.label}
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
