import type { HostProcessTopologyNode } from '../types/domain';

/**
 * 「这台主机有没有 agentd」的展示过滤。
 *
 * 与心跳新近度（`observationState`）是两个正交维度：这里只回答「装没装」，
 * 不判断「还在不在报」—— 后者是状态色 / 状态文案的事（见 `resolveNodeStatus`）。
 * 判据是后端下发的资产事实 `properties.agentd === true`；字段缺失按「没有」算，
 * 与状态口径保持一致，不能因为缺字段就声称这台机有 agent。
 *
 * 非主机节点一律放行：过滤的是主机集合，不能把共享网段 / 进程跟着藏掉。
 */
export type AgentPresence = 'agent' | 'none';

/** 这台主机上有没有 agentd。缺字段 / 非布尔值都按「没有」算。 */
export function hasAgentd(node: HostProcessTopologyNode): boolean {
  return node.properties.agentd === true;
}

/** 按 agentd 有无过滤主机；其它类型不受影响。 */
export function passesAgentFilter(
  node: HostProcessTopologyNode,
  filter: AgentPresence | 'all',
): boolean {
  if (filter === 'all') return true;
  if (node.objectKind !== 'HostInventory') return true;
  return hasAgentd(node) === (filter === 'agent');
}
