import type { HostTopologyHost } from '../types/domain';

/** 清理地址列表：只留非空字符串、去首尾空白并按出现顺序去重。 */
function cleanAddresses(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const address = value.trim();
    if (!address || result.includes(address)) continue;
    result.push(address);
  }
  return result;
}

function singleAddress(value: string | null | undefined): string[] {
  if (typeof value !== 'string') return [];
  const address = value.trim();
  return address ? [address] : [];
}

function propertyAddresses(
  properties: Record<string, unknown> | undefined,
  key: string,
): string[] {
  return cleanAddresses(properties?.[key]);
}

/**
 * 主机内网 IP：优先 host topology 的 `privateIps`，缺省回落 `ip` 与节点属性。
 *
 * 节点属性在总览视图里可能只有 `privateIps`（新后端），单主机视图则由
 * `hostTopology.host.privateIps` 直接提供——两处口径一致，取非空的一边。
 */
export function hostPrivateIps(
  host: HostTopologyHost | null | undefined,
  properties?: Record<string, unknown>,
): string[] {
  const fromHost = cleanAddresses(host?.privateIps);
  if (fromHost.length > 0) return fromHost;
  const fromSingle = singleAddress(host?.ip);
  if (fromSingle.length > 0) return fromSingle;
  return propertyAddresses(properties, 'privateIps');
}

/** 主机公网 IP：优先 `publicIps`，缺省回落 `publicIp` 与节点属性。 */
export function hostPublicIps(
  host: HostTopologyHost | null | undefined,
  properties?: Record<string, unknown>,
): string[] {
  const fromHost = cleanAddresses(host?.publicIps);
  if (fromHost.length > 0) return fromHost;
  const fromSingle = singleAddress(host?.publicIp);
  if (fromSingle.length > 0) return fromSingle;
  return propertyAddresses(properties, 'publicIps');
}

/** 主机 IPv6 地址：host topology 优先，节点属性兜底。 */
export function hostIpv6Addresses(
  host: HostTopologyHost | null | undefined,
  properties?: Record<string, unknown>,
): string[] {
  const fromHost = cleanAddresses(host?.ipv6Addresses);
  if (fromHost.length > 0) return fromHost;
  return propertyAddresses(properties, 'ipv6Addresses');
}

/** 卡片一行里的地址摘要：保留 `limit` 个，其余折成 `+N`（完整列表放 title）。 */
export function formatHostAddresses(addresses: readonly string[], limit = 1): string {
  if (addresses.length === 0) return '';
  if (addresses.length <= limit) return addresses.join(', ');
  return `${addresses.slice(0, limit).join(', ')} +${addresses.length - limit}`;
}
