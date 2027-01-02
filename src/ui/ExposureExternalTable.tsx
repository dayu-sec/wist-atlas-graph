import {
  exposureExternalConclusion,
  exposureExternalCoverageSummary,
  exposureExternalProbeSummary,
  formatExposureExternalTargets,
  groupExposureExternalClaims,
  groupExposureExternalReachability,
  type HostExposureFact,
} from '../index';

type Props = {
  exposure: HostExposureFact;
  /** 紧凑卡片 vs 详情面板：只影响字号 / 行距，不再截断证据。 */
  dense?: boolean;
};

/**
 * 外部地址可访问性：结论 → 观测/覆盖 → 证明·证伪·未决（每目标一行）→ 报告命题 → 扫描清单。
 *
 * 与 agentd 调查报告同口径：v4 事实带 `external_probes[]` / `external_targets[]` /
 * `external_claims[]` 时补齐观测元信息、全量地址（含 0 开放端口被跳过的地址）与命题；
 * 旧 v3 事实只有 `external_reachability[]`，仍按判定分组展示逐目标证据。
 */
export default function ExposureExternalTable({ exposure, dense = true }: Props) {
  const rows = groupExposureExternalReachability(exposure);
  const conclusion = exposureExternalConclusion(exposure);
  const probeSummary = exposureExternalProbeSummary(exposure);
  const coverage = exposureExternalCoverageSummary(exposure);
  const claimGroups = groupExposureExternalClaims(exposure);
  const scanRows = formatExposureExternalTargets(exposure);
  // 旧 v3 事实无任何外部地址内容时整块省略；有 probes/targets 但 0 条结果
  // （报告「外部地址但未返回结果」）也要渲染，不能静默消失。
  if (rows.length === 0 && scanRows.length === 0 && !probeSummary) return null;
  const bodySize = dense ? 'text-[10px] leading-3' : 'text-[10px] leading-4';
  const metaSize = dense ? 'text-[9.5px] leading-3' : 'text-[10px] leading-4';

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
        {probeSummary ? (
          <p className={`mt-1 whitespace-pre-line break-words text-ink-faint ${metaSize}`}>
            {probeSummary}
          </p>
        ) : null}
        {coverage ? (
          <p className={`break-words text-ink-faint ${metaSize}`}>{coverage}</p>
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
      {claimGroups.length > 0 ? (
        <div className="border-t border-line-soft pt-1.5">
          <div className="text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            报告命题与证据
          </div>
          <div className="mt-1 space-y-1.5">
            {claimGroups.map((group) => (
              <div key={group.key}>
                <div className={`font-semibold ${group.tone} ${bodySize}`}>{group.label}</div>
                <ul className={dense ? 'mt-0.5 space-y-0.5' : 'mt-0.5 space-y-1'}>
                  {group.claims.map((claim, index) => (
                    <li key={`${group.key}:${index}`} className={`break-words ${bodySize}`}>
                      <div className="text-ink-soft" title={claim.claim}>
                        命题：{claim.claim}
                      </div>
                      <div className="text-ink-mute" title={claim.evidence}>
                        证据：{claim.evidence}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {scanRows.length > 0 ? (
        <div className="border-t border-line-soft pt-1.5">
          <div className="text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">
            扫描清单（{scanRows.length}）
          </div>
          <ul className={dense ? 'mt-1 space-y-0.5' : 'mt-1 space-y-1'}>
            {scanRows.map((row) => (
              <li
                key={row.key}
                className={`flex flex-wrap items-baseline gap-x-2 ${bodySize}`}
                title={row.text}
              >
                <span className="font-mono text-[9.5px] text-ink-soft">{row.ip}</span>
                <span className={`break-words ${row.skipped ? 'text-ink-faint' : 'text-ink-mute'}`}>
                  {row.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
