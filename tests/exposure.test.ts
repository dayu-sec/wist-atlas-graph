import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXPOSURE_PANEL_NETWORK_LIMIT,
  exposureExternalConclusion,
  exposureInboundSummary,
  exposureNetworkEvidence,
  exposurePanelHeight,
  groupExposureExternalReachability,
  groupExposureNetworks,
  type HostExposureFact,
} from '../src/index';

function fact(overrides: Partial<HostExposureFact> = {}): HostExposureFact {
  return {
    host_id: 'h1',
    tenant_id: 't1',
    network_exposure_level: 2,
    threat_level: 'low',
    listeners: [
      { proto: 'tcp', address: '0.0.0.0', port: 80, bind_scope: 'all', process_names: ['nginx'] },
      { proto: 'tcp', address: '127.0.0.1', port: 5432, bind_scope: 'loopback' },
    ],
    reachability: [],
    reachability_directions: [],
    observed_at: '2026-12-28T00:00:00Z',
    command_id: 'cmd-1',
    topic: 'exposure',
    source_name: 'test',
    ...overrides,
  };
}

test('暴露面按灯塔侧网络分组：CIDR / 互联网 / 未标注网络', () => {
  const exposure = fact({
    reachability_directions: [
      {
        vantage_id: 'internal-A',
        vantage_kind: 'internal',
        lighthouse_id: 'internal-A',
        vantage_network: '10.168.0.0/24',
        direction: 'outbound_partial_inbound',
        observed_source_ip: '10.168.0.122',
        binding_outcome: 'verified',
        binding_port: 8443,
      },
      {
        vantage_id: 'internal-B',
        vantage_kind: 'internal',
        lighthouse_id: 'internal-B',
        vantage_network: '10.11.0.0/24',
        direction: 'outbound_blocked',
        failure_class: 'timeout',
      },
      {
        vantage_id: 'internet',
        vantage_kind: 'internet',
        lighthouse_id: 'internet',
        direction: 'outbound_partial_inbound',
        observed_source_ip: '1.14.157.44',
        binding_outcome: 'timeout',
        binding_port: 8443,
      },
    ],
    reachability: [
      {
        vantage_id: 'internal-A',
        vantage_kind: 'internal',
        proto: 'tcp',
        family: 'v4',
        port: 443,
        outcome: 'reachable',
        observed_source_ip: '10.168.0.122',
        egress_attribution: 'direct_interface',
        vantage_network: '10.168.0.0/24',
        direction: 'outbound_partial_inbound',
      },
      {
        vantage_id: 'internal-A',
        vantage_kind: 'internal',
        proto: 'tcp',
        family: 'v4',
        port: 80,
        outcome: 'reachable',
        observed_source_ip: '10.168.0.122',
        egress_attribution: 'direct_interface',
        vantage_network: '10.168.0.0/24',
        direction: 'outbound_partial_inbound',
      },
      {
        vantage_id: 'internal-A',
        vantage_kind: 'internal',
        proto: 'tcp',
        family: 'v4',
        port: 34224,
        outcome: 'refused',
        observed_source_ip: '10.168.0.122',
        egress_attribution: 'direct_interface',
        vantage_network: '10.168.0.0/24',
        direction: 'outbound_partial_inbound',
      },
      {
        vantage_id: 'internet',
        vantage_kind: 'internet',
        proto: 'tcp',
        family: 'v4',
        port: 80,
        outcome: 'reachable',
        observed_source_ip: '1.14.157.44',
        egress_attribution: 'egress_only',
        direction: 'outbound_partial_inbound',
      },
      {
        vantage_id: 'internet',
        vantage_kind: 'internet',
        proto: 'tcp',
        family: 'v4',
        port: 111,
        outcome: 'timeout',
        observed_source_ip: '1.14.157.44',
        egress_attribution: 'egress_only',
        direction: 'outbound_partial_inbound',
      },
    ],
  });

  const rows = groupExposureNetworks(exposure);
  assert.deepEqual(
    rows.map((row) => row.network),
    ['10.168.0.0/24', '10.11.0.0/24', '互联网'],
  );
  assert.equal(rows[0].kind, 'internal');
  assert.deepEqual(rows[0].directionLabels, ['可出，入向部分可达']);
  assert.deepEqual(
    rows[0].reachable.map((probe) => probe.port),
    [80, 443],
  );
  assert.equal(rows[0].otherProbes[0].port, 34224);
  assert.equal(rows[1].failureClasses[0], 'timeout');
  assert.equal(rows[2].kind, 'internet');
  assert.deepEqual(rows[2].vantages, ['internet']);
});

test('同一网络下的多个灯塔合并为一行，证据保留全部实测', () => {
  const exposure = fact({
    reachability_directions: [
      {
        vantage_id: 'lighthouse-1',
        vantage_kind: 'internal',
        vantage_network: '10.0.0.0/24',
        direction: 'outbound_only',
      },
      {
        vantage_id: 'lighthouse-2',
        vantage_kind: 'internal',
        vantage_network: '10.0.0.0/24',
        direction: 'outbound_blocked',
        failure_class: 'connect',
      },
    ],
    reachability: [
      {
        vantage_id: 'lighthouse-1',
        proto: 'tcp',
        family: 'v4',
        port: 22,
        outcome: 'timeout',
        vantage_network: '10.0.0.0/24',
        direction: 'outbound_only',
      },
    ],
  });
  const rows = groupExposureNetworks(exposure);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].vantages, ['lighthouse-1', 'lighthouse-2']);
  assert.deepEqual(rows[0].directionLabels, ['可出不可入', '不可出，入向未测']);
  assert.match(
    exposureNetworkEvidence(rows[0]),
    /lighthouse-1 \/ lighthouse-2 · 超时 tcp\/v4 22/,
  );
});

test('证据摘要只陈述实测与失败分类，不对未达端口下否定结论', () => {
  const exposure = fact({
    reachability_directions: [
      {
        vantage_id: 'internal-A',
        vantage_kind: 'internal',
        vantage_network: '10.168.0.0/24',
        direction: 'outbound_partial_inbound',
      },
      {
        vantage_id: 'internal-B',
        vantage_kind: 'internal',
        vantage_network: '10.11.0.0/24',
        direction: 'outbound_blocked',
        failure_class: 'timeout',
      },
    ],
    reachability: [
      {
        vantage_id: 'internal-A',
        proto: 'tcp',
        family: 'v4',
        port: 80,
        outcome: 'reachable',
        observed_source_ip: '10.168.0.122',
        egress_attribution: 'direct_interface',
      },
      {
        vantage_id: 'internal-A',
        proto: 'tcp',
        family: 'v4',
        port: 443,
        outcome: 'refused',
        observed_source_ip: '10.168.0.122',
        egress_attribution: 'direct_interface',
      },
    ],
  });
  const [reachableRow, blockedRow] = groupExposureNetworks(exposure);
  const reachableEvidence = exposureNetworkEvidence(reachableRow);
  assert.match(reachableEvidence, /可达 tcp\/v4 80/);
  assert.match(reachableEvidence, /拒绝连接 tcp\/v4 443/);
  assert.match(reachableEvidence, /直连网卡/);
  assert.match(reachableEvidence, /源 10\.168\.0\.122/);
  assert.doesNotMatch(reachableEvidence, /安全|未暴露/);
  assert.equal(
    exposureNetworkEvidence(blockedRow),
    'internal-B · 灯塔认领失败：超时（timeout）',
  );
});

test('缺少灯塔侧网段的旧事实回落到「未标注网络」，方向结论取实测行', () => {
  const exposure = fact({
    reachability: [
      {
        vantage_id: 'old-vantage',
        vantage_kind: 'internal',
        proto: 'tcp',
        family: 'v4',
        port: 22,
        outcome: 'reachable',
        direction: 'bidirectional',
      },
    ],
  });
  const rows = groupExposureNetworks(exposure);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].network, '未标注网络');
  assert.equal(rows[0].kind, 'unknown');
  assert.deepEqual(rows[0].directionLabels, ['可出可入']);
});

test('信息卡高度按网络行数增长，并封顶到展示上限', () => {
  const one = exposurePanelHeight(fact());
  const two = exposurePanelHeight(
    fact({
      reachability: [
        {
          vantage_id: 'v1',
          proto: 'tcp',
          family: 'v4',
          port: 22,
          outcome: 'reachable',
          vantage_network: '10.0.0.0/24',
          direction: 'outbound_only',
        },
        {
          vantage_id: 'v2',
          proto: 'tcp',
          family: 'v4',
          port: 22,
          outcome: 'reachable',
          vantage_network: '10.1.0.0/24',
          direction: 'outbound_only',
        },
      ],
    }),
  );
  assert.ok(two > one);

  const many = fact({
    reachability: Array.from({ length: EXPOSURE_PANEL_NETWORK_LIMIT + 3 }, (_, index) => ({
      vantage_id: `v${index}`,
      proto: 'tcp',
      family: 'v4',
      port: 22,
      outcome: 'reachable',
      vantage_network: `10.${index}.0.0/24`,
      direction: 'outbound_only',
    })),
  });
  // 上限 N 行 + 1 行「另有 N 个网络」。
  assert.equal(exposurePanelHeight(many), 84 + (EXPOSURE_PANEL_NETWORK_LIMIT + 1) * 18);
});

test('外部地址可达性按判定分组：证明 / 证伪 / 未决', () => {
  const exposure = fact({
    external_reachability: [
      {
        vantage_id: 'internet',
        external_ip: '114.132.225.16',
        family: 'v4',
        kind: 'eip',
        sharing: 'dedicated',
        proto: 'tcp',
        port: 80,
        outcome: 'reachable',
        local_port: 8080,
        terminated_at_host: 'confirmed',
        local_inbound: 'syn_from_1.14.157.44:28842',
        port_source: 'scan_fresh',
        observed_source_ip: '114.132.225.16',
        inbound_match: 'probe_marker',
        marker_ttl: 199,
        marker_tos: 100,
        marker_hops: 6,
      },
      {
        vantage_id: 'internet',
        external_ip: '114.132.225.16',
        family: 'v4',
        kind: 'eip',
        proto: 'tcp',
        port: 443,
        outcome: 'reachable',
        terminated_at_host: 'not_exposed',
        local_inbound: 'not_observed',
        port_source: 'scan_cache',
      },
      {
        vantage_id: 'internet',
        external_ip: '114.132.225.16',
        family: 'v4',
        kind: 'eip',
        proto: 'tcp',
        port: 6379,
        outcome: 'timeout',
        terminated_at_host: 'unconfirmed',
        local_inbound: 'unavailable',
        port_source: 'atlas_hint',
      },
    ],
  });
  const rows = groupExposureExternalReachability(exposure);
  assert.deepEqual(
    rows.map((row) => row.key),
    ['confirmed', 'not_exposed', 'unconfirmed'],
  );
  assert.equal(rows[0].label, '证明（终止在本机）');
  assert.equal(rows[1].label, '证伪（未到达本机）');
  assert.equal(rows[2].label, '未决（无法确认）');
  assert.match(rows[0].evidence, /探测信标/);
  assert.match(rows[0].evidence, /跳数 6/);
  assert.match(rows[0].claim, /确认|暴露/);
  assert.match(rows[0].title, /本机端口 8080/);
  // 入站观测原始 token 不能留给页面直接看。
  assert.match(rows[0].evidence, /本机入站 SYN 1.14.157.44:28842/);
  assert.match(rows[2].evidence, /本机入站观测不可用/);
  assert.doesNotMatch(rows[2].evidence, /unavailable/);
  assert.ok(exposurePanelHeight(exposure) > exposurePanelHeight(fact()));
});

test('入站观测取值翻译成报告口径文案', () => {
  assert.equal(exposureInboundSummary('syn_from_1.2.3.4:51000'), '本机入站 SYN 1.2.3.4:51000');
  assert.equal(exposureInboundSummary('not_observed'), '本机入站未观测到可归属 SYN');
  assert.equal(exposureInboundSummary('unavailable'), '本机入站观测不可用');
  assert.equal(exposureInboundSummary(''), '');
  assert.equal(exposureInboundSummary(null), '');
});

test('外部地址结论与证明/证伪/未决命题同报告口径，证据不截断', () => {
  const exposure = fact({
    external_reachability: Array.from({ length: 11 }, (_, index) => ({
      vantage_id: 'internet',
      external_ip: '1.14.157.44',
      family: 'v4',
      kind: 'eip',
      proto: 'tcp',
      port: 80 + index,
      outcome: 'reachable',
      terminated_at_host: 'unconfirmed',
      local_inbound: 'not_observed',
      port_source: 'scan_fresh',
      observed_source_ip: '114.132.225.16',
    })),
  });
  const rows = groupExposureExternalReachability(exposure);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].key, 'unconfirmed');
  assert.match(rows[0].claim, /11 个目标是否终止在本机未决/);
  assert.equal(rows[0].items.length, 11, '每个目标一条证据（展示层一条一行）');
  assert.equal(rows[0].items[0].target, '1.14.157.44:80');
  assert.equal(rows[0].evidence.split('；').length, 11, '证据要覆盖全部目标，不在派生层截断');
  assert.match(rows[0].evidence, /本机入站未观测到可归属 SYN/);
  assert.doesNotMatch(rows[0].evidence, /not_observed/);
  const conclusion = exposureExternalConclusion(exposure);
  assert.ok(conclusion);
  assert.match(conclusion, /^结论：/);
  assert.match(conclusion, /11 个外部地址端口实测结果中 11 个可达/);
  assert.match(conclusion, /确认到达本机 0 个、判定未到达本机 0 个、无法确认 11 个/);
});

test('外部地址结论：无确认暴露时给出「可达 ≠ 终止在本机」的全否定表述', () => {
  const exposure = fact({
    external_reachability: [
      {
        vantage_id: 'internet',
        external_ip: '10.1.2.3',
        family: 'v4',
        kind: 'eip',
        proto: 'tcp',
        port: 443,
        outcome: 'reachable',
        terminated_at_host: 'not_exposed',
        local_inbound: 'not_observed',
        port_source: 'scan_fresh',
      },
    ],
  });
  const conclusion = exposureExternalConclusion(exposure);
  assert.match(conclusion ?? '', /未终止在本机/);
  assert.match(conclusion ?? '', /无暴露面/);
  const rows = groupExposureExternalReachability(exposure);
  assert.match(rows[0].claim, /未终止在本机/);
  assert.equal(exposureExternalConclusion(fact()), null);
});
