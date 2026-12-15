import type { HostProcessTopologyNode } from '../types/domain';

/**
 * 主机卡上要展示的普通公网 IP（WanIP）。
 *
 * 后端把 `host.cloud.public_ips`（只含 WanIP）挂在主机节点的 `properties.publicIps`。
 * 这里容错读取并剔除已经由 `ElasticIp` 节点展示的地址 —— 历史数据或脏数据里同一个
 * 地址若同时出现在两边，只保留更精确的 EIP 行，避免黄蓝两行重复显示。
 */
export function hostWanIpAddresses(
  node: Pick<HostProcessTopologyNode, 'properties'>,
  eipAddresses: readonly string[] = [],
): string[] {
  const value = node.properties.publicIps;
  if (!Array.isArray(value)) return [];
  const exclude = new Set(eipAddresses);
  const addresses: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0) continue;
    if (exclude.has(item) || addresses.includes(item)) continue;
    addresses.push(item);
  }
  return addresses;
}
