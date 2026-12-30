import {
  exposureExternalConclusion,
  groupExposureExternalReachability,
  type HostExposureFact,
} from '../index';

type Props = {
  exposure: HostExposureFact;
  /** 紧凑卡片 vs 详情面板：只影响字号 / 行距，不再截断证据。 */
  dense?: boolean;
};

/**
 * 外部地址可达性：先给「结论」（与 agentd 调查报告同口径），再按判定分块展示
 * 证明 / 证伪 / 未决——每块是「判定 + 命题 + 共 N 个目标」，证据**一个目标一行**。
 *
 * 之前把「判定 / 命题 / 证据」挤在一张三列表格里，证据又把 11 个目标用「；」拼成一段，
 * 窄列换行后完全读不动。这里改成竖向堆叠，每块之间留空。
 */
export default function ExposureExternalTable({ exposure, dense = true }: Props) {
  const rows = groupExposureExternalReachability(exposure);
  if (rows.length === 0) return null;
  const conclusion = exposureExternalConclusion(exposure);
  const bodySize = dense ? 'text-[10px] leading-3' : 'text-[10px] leading-4';

  return (
    <div className="min-w-0 space-y-2">
      <div>
        <div className="text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
          外部地址
        </div>
        {conclusion ? (
          <p
            className={`mt-1 break-words text-ink-soft ${dense ? 'text-[10px] leading-4' : 'text-[11px] leading-5'}`}
            title={conclusion}
          >
            {conclusion}
          </p>
        ) : null}
      </div>
      {rows.map((row) => (
        <div key={row.key} className="border-t border-line-soft pt-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={`shrink-0 font-semibold ${row.tone} ${bodySize}`}>
              {row.label}
            </span>
            <span className={`break-words text-ink-soft ${bodySize}`} title={row.claim}>
              {row.claim}
            </span>
          </div>
          <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
            {row.items.map((item) => (
              <li
                key={item.target}
                className={`flex flex-wrap items-baseline gap-x-2 ${bodySize}`}
                title={item.title}
              >
                <span className="font-mono text-[9.5px] text-ink-soft">{item.target}</span>
                {item.summary ? (
                  <span className="break-words text-ink-mute">{item.summary}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
