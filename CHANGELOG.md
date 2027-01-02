# 更新日志

本文件记录 `@dayu-sec/wist-atlas-graph` 的所有重要变更。格式遵循
[Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循
[语义化版本](https://semver.org/lang/zh-CN/)。

## [0.15.1] - 2027-01-02

### Changed

- 暴露面结果中文文案统一：探测结果「可达」改为「可访问」（outcome 标签、方向结论、
  外部地址结论/命题、归属标签），区分「可访问（端口有响应）」与「到达本机（数据包到达主机）」；
  机器 token（`reachable` 等）不变。

## [0.15.0] - 2026-12-31

### Added

- 主机节点卡展示**内网 IP / 公网 IP**（`hostTopology.host.privateIps` / `publicIps`，
  老数据或总览视图回落节点属性 `privateIps` / `publicIps`；IPv6 放悬停提示）。
- 主机详情面板补内网 IP / 公网 IP / IPv6；「网络接口」列表同时展示主机在该网段上的
  地址（`host_network_assoc.ipAddr`）与 CIDR。
- 网络接口卡展示主机在该接口上的地址；多主机共享同一网段时不冒用其中一台的地址。
- 新增 `hostPrivateIps` / `hostPublicIps` / `hostIpv6Addresses` / `formatHostAddresses`
  工具函数与 `HostTopologyHost` 的 IP 字段类型。

### Changed

- 主机节点卡高度 `228` → `256`，容纳新增的 IP 两行。

## [0.14.0] - 2026-12-30

### Added

- 暴露面「外部地址」段补齐 `wist.extfact.exposure/v4` 证据，与调查报告同口径：
  - 添加观测/覆盖行：灯塔展示名、探测模式、任务号、探测窗口与「读到 / 被拒 / 跳过」
    （`exposureExternalProbeSummary` / `exposureExternalCoverageSummary`）；
  - 逐目标证据补耗时、探测信标 TTL/DSCP、入站 TTL/TOS、灯塔源元组
    （`external_reachability[]` v4 字段），悬停提示补地址类型/共享/扫描过期/窗口；
  - 新增「报告命题与证据」块（`groupExposureExternalClaims`，展示证明/证伪/未决的
    命题与证据原文）；
  - 新增「扫描清单」块（`formatExposureExternalTargets`，全量外部地址含 0 开放端口
    被跳过、截断标记与扫描/过期时间）。
- 旧 v3 事实没有 v4 字段时上述块自动省略，不影响现有展示。
- 有 `external_probes` / `external_targets` 但 0 条结果（「外部地址但未返回结果」）时不再整块消失，
  仍展示观测与扫描清单；`exposurePanelHeight()` 估算计入探测/命题/扫描清单行数。

## [0.13.2] - 2026-12-30

### Changed

- **暴露面「外部地址」段改成竖向分块、不再挤成三列表格**：结论单独一行；每个判定（证明 /
  证伪 / 未决）一块；证据一个目标一行（`ExposureExternalVerdictRow.items`，每项含
  `target` / `summary` / `title`），不再把 11 个目标用「；」拼成一段。
- `exposurePanelHeight()` 估算同步计入逐目标行数（实际高度仍由宿主实测回填）。

## [0.13.1] - 2026-12-30

### Fixed

- 暴露面「外部地址」表列头改为 **判定 / 命题 / 证据**（之前第二列叫「结论」但放的是
  命题），结论单独一行；证据不再在紧凑卡片里被 `line-clamp` 截断。
- 入站观测取值 `local_inbound` 不再直接露出原始 token：`syn_from_*` → 「本机入站 SYN
  <ip:port>」、`not_observed` → 「本机入站未观测到可归属 SYN」、`unavailable` →
  「本机入站观测不可用」（新增 `exposureInboundSummary()`）。
- 卡片顶部「实测可达」改名「灯塔可达」，并在有外部地址实测时另列「外部地址可达」——
  两个「可达」不是同一口径（前者是灯塔回连 `reachability`，后者是 `external_reachability`）。

## [0.13.0] - 2026-12-30

### Changed

- **暴露面「外部地址」段补全与报告同口径的内容**：新增 `exposureExternalConclusion()`
  给出「结论：」行（与 agentd 调查报告同口径，从结构化事实反推）；分组行改为「判定 / 结论 /
  证据」三列，每组的命题（证明 / 证伪 / 未决）写进 `claim`，证据列不再只取前两个目标 +
  省略号，而是全部目标（紧凑卡片靠 `line-clamp` 折叠，详情面板完整展开）。

## [0.12.0] - 2026-12-30

### Added

- **搜索是过滤而不是高亮**：`filterGraphBySearch()` 只保留命中节点（含它们之间的连线），
  空查询返回整图、无命中返回空图；工具条保留命中数提示。换层（进入主机 / 网段 / 服务或
  返回上层）时清空搜索，被过滤掉的节点不再保持详情卡。
- **主机暴露面新增「客户外部地址可达性」表**：按证明 / 证伪 / 未决三态分组展示
  `external_reachability[]`，每行给出判定与证据，悬停提示带逐目标归属依据与信标跳数。

### Changed

- 暴露面信息卡移到主机带下方（横跨整条卡带），高度由卡片实测回填（不再按行数估算留白）；
  外部地址表与「网络 / 结论 / 证据」表共用同一份三列网格，两块证据列对齐。

## [0.11.1] - 2026-12-28

### Changed

- **暴露面信息卡证据列改为两行展示**：网络 / 结论 / 证据列宽重新分配（证据列更宽），
  紧凑卡片证据改为 `line-clamp-2`（完整逐端口明细仍在悬停提示里），卡片高度按每行两行证据
  重新预留，消除单行截断与底部空白。

## [0.11.0] - 2026-12-28

### Added

- **暴露面按网络展示「网络 / 结论 / 证据」**：`groupExposureNetworks()` 按灯塔侧网段
  （`vantage_network`；互联网灯塔映射为「互联网」，缺网段回落到「未标注网络」）分组，
  `exposureNetworkEvidence()` 汇总逐端口实测、来源 IP、出口归因与认领失败分类；新增
  `ExposureNetworkTable` 供 `HostExposurePanel` 与 `NodeDetailPanel` 共用。
- 新增 `EXPOSURE_FAILURE_LABELS`、`EXPOSURE_DIRECTION_TONES`，完整逐端口明细放在
  证据列的悬停提示里。

### Changed

- 主机暴露面信息卡与详情面板不再分「监听 / 可达性」两列：列表按网络显示
  「网络 / 结论 / 证据」；原始监听清单收进详情面板可折叠的「本机监听」。
- `exposurePanelHeight()` 改为按网络行数（封顶 `EXPOSURE_PANEL_NETWORK_LIMIT`）预留高度。

## [0.10.0] - 2026-12-28

### Added

- 主机暴露面展示灯塔侧网段与方向结论：`HostExposureFact` 增加 `vantage_network`、`direction`
  与逐灯塔 `reachability_directions[]`（含认领失败 `failure_class`）；新增
  `EXPOSURE_DIRECTION_LABELS`，信息卡与详情面板展示「可出不可入 / 可出可入 …」方向标签，
  悬停提示补充方向、灯塔侧网段与观测源 IP。

## [0.9.0] - 2026-12-26

### Added

- **服务与实例合成一张卡**：服务卡下半段列出它的实例（每个实例一行，显示监听端点；超过 4 条
  收成「+ N 个实例」），卡片高度按实例行数自动增加；`nodeDims('ServiceEntity', properties)`
  与卡片渲染共用同一份版式参数。
- 新增 `foldedServiceInstances` / `serviceCardInstanceRows` 读取折叠后的实例；容器卡的
  `properties.instanceLabels` 同时带上它监听的端点标签，容器详情「监听端点」沿用同一份口径。

### Changed

- **全部服务上画布，不再做 TopN 截断与「+ N 个服务」溢出卡**：宿主机上的服务全部展示
  （主服务 `primaryRank` 排前）；容器带入的服务不再占主机服务名额，也不计入溢出隐藏数。
- **去掉运行时汇总卡与画布上的「服务」切换按钮**：`ProcessSummary` 不再上画布（主机卡已包含
  进程 / 网段 / 容器 / 服务规模）；简化图的数据与 API（`fetchHostServices` / `openHostServices`）
  保留，只是不再有入口。
- **服务实例不再单独上画布**：实例折进所属服务的 `properties.instances`，原来经实例连向其它
  节点的边改指向所属服务；聚焦版式按服务 + 实例同卡排块（同一行按最高块对齐），容器带与
  服务带网格列对齐。
- **主机聚焦版式的叶子上限 `64` → `512`**：大主机（几十个服务 + 几十个容器）不再退回 dagre
  一列竖排。
- **暴露面信息卡右边界对齐卡片带**：不再按可用宽度撑满，右侧不再多出一条空白带；卡片带凑不满
  可用宽度时，整组卡片在宿主内水平居中。
- **总览版式：共享网络改为「主机上方一条横向带」**：网段按可用宽度横铺成多列（最多 8 列），
  不再占左侧竖车道把主机网格挤窄、把整张图撑高。
- 画布尺寸随节点属性变化（服务卡带实例行时交给 cytoscape 的宽高同步更新）。

## [0.8.12] - 2026-12-26

### Added

- **主机详情新增「暴露面」区**：读取 `GET /api/topology/host/{id}` 新增的 `exposureFact`
  （`wist.extfact.exposure/v1` 入库后的最新快照），展示网关声明的威胁等级 / 网络暴露等级、
  完整监听摘要（协议 / 地址 / 端口 / 绑定范围 / 进程名）与逐 vantage 的可达性实测结果及归属；
  未调查过的主机显示「未做过暴露面调查」。
- 领域类型新增 `HostExposureFact` / `ExposureListenerFact` / `ExposureReachabilityFact`，
  `HostTopologyDto` 增加可选 `exposureFact`。

### Changed

- **暴露面从主机卡拆出，放到主机右侧空位（网络接口下方）**：新增 `HostExposurePanel`
  信息卡（监听 / 可达性两列、威胁等级 / 网络等级 / 调查时间 / 声明说明）；聚焦版式返回
  `infoBoxes` 为它预留位置与高度（监听 / 可达行数多时自动加高），主机卡回归紧凑
  （身份 + 规模 + 遥测）。
- **主机详情拆掉独立面板，信息全部并回卡片**：不再有画布下方的 `HostDetailPanel` 常驻块；
  主机卡改为完整信息卡（宽 440）：操作系统 / 架构 / 盘点时刻 / 机器 ID / 云实例 / 端侧
  agentd 健康、网段 / 进程 / 容器 / 服务四项规模、吞吐遥测全部直接可见；容器卡增加
  「命名空间 · 运行时」与镜像 / 短 ID 第二行，服务卡增加「类型 · 实例数」一行，网络
  接口卡补上网关 tooltip；主机节点也支持长按 / 快捷操作弹出与其他节点同一套详情卡，
  完整数据仍可在卡内查看。
- **去掉展开运行时（进程分组展开）**：运行时卡片只展示进程数 / 程序数 / 高频程序，
  不再有「展开 / 收起进程分组」按钮、「双击展开」角标与双击展开交互。
- **画布不再缩放内容（固定 1:1）**：去掉滚轮 / 手势缩放与自动 fit 缩放，卡片永远按原尺寸
  显示；内容多时按可用宽度收窄网格列数，并把画布向下撑高（超宽时横向滚动），由宿主页面
  滚动；「居中」/ 聚焦改为滚动到对应卡片，不再改变缩放。
- **主机拓扑整体重排，不再画连线**：画布上所有边一律隐藏（分栏 / 网格本身就是阅读结构），
  主机焦点版式改为从上到下的看板卡带——① 主机卡 + 右侧网络接口；② 容器横向网格；
  ③ 运行时卡片 + 服务横向网格（卡片按数量自适应列数，几十张卡不再排成一列长条）；
  展开运行时的版式与主机服务简化图同步改为顶部对齐。

## [0.8.11] - 2026-12-16

### Added

- **主机服务简化图（主机 → 服务）**：新增 `isHostServicesGraph` 判定与
  `fetchHostServices` / `fetchHostServicesTopology` 客户端方法；简化图在
  `buildDisplayGraph` 中不走 TopN / 溢出节点，全部服务原样上画布。
- **简化图专用版式**：主机在左，主服务 TOP3 按 `primaryRank` 单独一排置顶，
  其余服务多列网格铺开并标注「主服务 / 其他服务 / 服务」。
- **主服务展示**：服务卡与主机详情的「服务」区块展示主服务 TOPn 徽标、高亮与打分依据；
  主机卡在简化图第三格显示服务数；主机详情列出去重服务、实例数、类型与监听端点。
- **画布「服务」切换按钮**：在面包屑旁进入 / 退出主机服务简化图，简化图隐藏连线。

### Changed

- 完整主机图的服务 TopN 排序优先保留带 `primaryRank` 的主服务，避免主服务被挤出画布。

## [0.8.10] - 2026-12-15

### Added

- **VPC 拓扑主机卡新增普通公网 IP（WanIP）蓝色行**：读取主机节点 `properties.publicIps`，
  与黄色 EIP 行并列展示；多地址折叠为 `+N` 并在 `title` 中列出完整列表，同一地址若已作为
  EIP 节点展示则不再重复成蓝行。
- 新增 `hostWanIpAddresses` 纯函数：容错读取 `publicIps`，过滤脏值/重复，并剔除已由
  `ElasticIp` 表达的地址。

### Changed

- 主机图标块高度 `76` → `96`，容纳标题、地址、EIP 行、WanIP 行与多网卡行。

## [0.8.9] - 2026-12-14

### Changed

- **多 VPC 外层改为经典 2D 装箱（MaxRects + BSSF）**：大小不一的多个 VPC 不再按
  等高列拼成一条长条，而是按最佳短边适配放进最合适的空位，块之间互不重叠，
  同样的视口下画布更紧凑、更接近方形。单域时版式与旧版一致。

## [0.8.8] - 2026-12-06

### Changed

- **公网 IP 的色块从红改黄**：主机卡里的 EIP 标签原来是 rose（`#f04438` / `#fb7185`），
  和「异常 / 报警」同色系，看拓扑时容易被当成故障。现在改成 yellow，仍然是唯一
  带底色 + 描边的标签，一眼能看出是「对外入口」，但不再抢故障告警的语义。

## [0.8.7] - 2026-12-05

### Fixed

- **宽图不再把右侧的 VPC 藏在横向滚动区外**：`NetworkDomainDiagram` 现在按容器宽度
  等比缩小（只缩不放，`scale ≤ 1`）。现场 5 个域的画布 1620px 宽、容器约 1000px，
  以前展开后只看得见第一列，用户会以为少了几个域；现在一屏放得下。
- 窄于容器时画布水平居中（以前是左对齐，右边空空）。

## [0.8.6] - 2026-12-05

### Fixed

- **多 VPC 图不再排成一条长条**：域块从「单列自上而下」改成**按列装箱**——列数由单列时
  的高宽比反推，每块放进当前最矮的一列。现场 5 个域（12+3+3+2+1 台机）从 1 列变成 2 列，
  同样的屏幕尺寸下每台主机大约能大一倍。单域时仍是一列，版式与旧版完全一致。
- **泳道标题不再把 CIDR 写两遍**：端侧发现的子网 `name` 就是 CIDR，标题本来又拼一次
  CIDR 就变成 `10.168.6.0/24 10.168.6.0/24 1 台`。现在只在 CIDR 与标题不同时才补。

## [0.8.5] - 2026-12-05

### Added

- **VPC 网络图支持多个域**：`computeNetworkDomainLayout` 不再要求「恰好一个 VPC」。
  子网靠 `network_domain_assoc` 边归到各自的 VPC，每个 VPC 一块、自上而下叠放；
  宽度不同的块居中叠，整张图以包围盒中心为原点。没有这类边的单 VPC 图行为不变。
- `NetworkDomainDiagram` 的 VPC 标题改成**报自己那个域的子网数**（以前全视角下会
  每个框都报全图总数）。

## [0.8.4] - 2026-12-03

### Added

- **资产总览新增 Agent 过滤**：画布工具条加一组「Agent」，可按主机**有没有 agentd**
  收窄成「有 / 无」。判据与状态口径一致（`properties.agentd === true`，字段缺失算没有）。
  选项提示里带主机数，0 台的那一项直接禁用（选下去画布会一台主机都不剩）；
  过滤后一台可见主机都不剩的网段也一并收掉，泳道计数只算可见对象。
- `hasAgentd()` 成为「有没有 agentd」的唯一判据：状态色、卡片角标、详情面板与上述过滤
  共用，不再各自比较 `properties.agentd`。

## [0.8.3] - 2026-12-03

### Fixed

- **主机状态按每台机自己的观测判定**：以前 `resolveNodeStatus` 拿整张图的
  `generatedAt` / `queryTime`（永远是「现在」）当主机的状态依据，结果 30 台主机
  即使只装了 13 个 agentd 也全部显示「在线」。现在读节点自己的
  `observationState` / `lastInventoryAt`：
  - 有 agentd 且最近有上报 → 在线；
  - 有 agentd 但上报断了 → 静默 / 无心跳；
  - 没有 agentd（只有云采集）→ **无 Agent**，不再声称在线；
  - 已退役 → 已退役。
- 卡片上的「盘点于」改用这台机自己的 `lastInventoryAt`，不再是整张图的生成时间。
- 多主机总览时不再每张卡都标「本机」。

## [0.8.2] - 2026-12-01

### Changed

- 网络图主机块从 112×88 改为 **160×76**：`DEV-INT-WarpAxis-02` 这类主机名不再被截成
  `DEV-INT-...`，同一子网里几台机分得出来。
- 主机卡上的公网 IP 从「一行淡字」改成带地球图标的玫瑰色胶囊（底色 / 描边 / 字色都取
  `--node-eip-stroke`），一眼能看出这台机有对外入口。

### Fixed

- `KindGlyph` 缺 `NetworkDomain` / `ElasticIp` 分支，VPC 框与公网 IP 都掉进默认的 CPU 图标；
  新增 `VpcGlyph`（虚线框住内框）与 `GlobeGlyph`（地球 + 经纬线）。

## [0.8.1] - 2026-12-01

### Changed

- VPC 网络图换成「资源图」版式：VPC 框 + 子网单列泳道 + 112×88 主机图标块；
  EIP 内联到主机块，空子网默认折叠成摘要，未归属主机进伪泳道。
- 多网卡主机卡片上的 IP 取它所在泳道的地址，标 `×N 网段`，不再画穿框虚线。
- 域标题的子网数改为**总子网数**（折叠的空子网也算）。

## [0.8.0] - 2026-12-01

### Added

- **VPC 网络/设备图版式** `computeNetworkDomainLayout`：外层 VPC 框、内层子网框、主机卡网格、
  EIP 出口列。多网卡主机固定落进按 label 排序最靠前的子网，并暴露 `segmentByHost`，
  让调用方把其余归属画成「穿框线」。
- **包含式组件** `NetworkDomainDiagram`，走独立子入口
  `@dayu-sec/wist-atlas-graph/network-domain`（不经过 `/ui`，避免把 cytoscape 带进宿主主包）：
  双击主机进进程/服务视图，点子网标题进网段视图。
- 节点类型 `NetworkDomain` / `ElasticIp`，边类型 `network_domain_assoc` / `eip_host_assoc`。

### Changed

- `resolveNodeStatus` 补齐新类型口径：VPC =「地址空间」，EIP 按绑定状态给「已绑定 / 未绑定」。
- `buildDisplayGraph` 遇到含 `NetworkDomain` 的图原样返回，不再按主机总览把 VPC 框与 EIP 删空。
- 网格列数按 `count` 与宽高比双重夹取，极端视口下不再铺出空列。

## [0.7.0] - 2026-11-13

### Added

- **主机卡上的「agentd」角标**：主机有端侧采集（agentd 上报的运行时）时，卡片标题右侧出现
  一个 `agentd` 角标，颜色跟随 agent 健康：绿=正在报，黄=degraded/protect（它自己在要求和
  人看一眼），红=unavailable（装过但报不上来，这也解释了为什么这台机没有进程树）。
  悬停给出最近观测时刻 ——「装过」和「还在报」是两件事。
- **主机详情抽屉加「采集」段**：端侧是 `agentd · healthy · 最近 3 分钟前`，还是
  `未检测到 agentd（只有云采集）`；同时补了「云实例」（`cloudInstanceId` / `cloudAccount`），
  于是「云上资产 + 装没装 agent」一眼可见。
- `HostTopologyHost` 增加 `cloudInstanceId` / `cloudAccount` 两个可选字段。
- **选中共享网段 = 只看这个网里的主机**：资产总览里点左侧「共享网络」下的一个网段，画布
  收窄到「该网段 + 直连它的主机」，一眼就能回答「这个网段里有哪些机器」。
  - 顶部浮出状态条：`只看网段 · 10.111.0.0/24 · 12 台主机`，✕ / 点空白 / Esc 都能恢复全景；
  - 选主机**不会**清掉网段筛选（否则「点网段 → 点里面的某台机」会把刚筛好的范围又打回全景），
    点空白才清；
  - 只在总览图生效：聚焦单台主机时网段是这台机自己的接口，收窄会把进程树一起藏掉；
  - 收窄后只剩 1 台主机也仍然按总览处理（双击仍是「进入这台主机」）。
- **详情改成悬浮卡（长按 2s 弹出）**：右抽屉是整高覆盖层，不管内容多少都吃掉四分之一画布。
  现在：**按住节点 2 秒**（移动超 8px 算拖拽、不弹）→ 卡片贴着该节点弹出（优先右侧，
  放不下翻到左侧，含高度上限与内部滚动）。卡片带与「选中节点」同一套**紫色光边**
  （`--card-shadow-focused`），一眼能看出它是从那颗节点弹出来的。
  单击仍是选中 + 2 秒后出快捷操作。✕ / Esc / 点空白关闭；选到别的节点自动收起。
  卡片开着时不再浮快捷操作（两个浮层会打架）。
- **总览网格按画布宽高比排列**：以前固定按 16:9 算列数（上限 6），宽屏上只能按高度缩放，
  左右白出一大块。现在 `computeOverviewLayout(graph, aspect)` 收真实画布宽高比（上限 8 列），
  窗口尺寸跨过一档就重排 —— 26 台主机在 2:1 的画布上从 5 列变 6 列，左右留白基本消失。
- **下钻带历史栈**：进入主机 / 网段 / 服务后，画布左上是一条**可点的路径**
  `全部主机（总览） / DEV-INT-Wist-Gateway-01 / 10.168.0.0/24`，点哪一段就回到哪一层
  （`主机 A → 它的网段 → 返回` 会回到主机 A，而不是一路跳回总览）。Esc 也是逐层退。
  实现：`path: TopologyLevel[]` 取代原来的 `hostId + drilldown` 两个并行状态；
  换层的动作（选择器 / 双击主机 / 开网段 / 开服务 / 返回）都只改这个栈，
  拉数据统一由 `loadData` 读栈顶决定（一次换层一个请求，刷新也只刷新当前层）。
- **状态条跟随顶栏排**：聚焦 / 网段 / 面包屑与顶部工具栏钉在同一列（竖排），不再单独
  漂在画布中间盖住节点。

数据由后端挂在主机节点属性上（`agentd` / `agentdHealth` / `agentdObservedAt`），
五个视图（单主机、总览、网段、服务、异步导出）口径一致。

### Fixed

- **修：浮层内的按钮点不动**。`FocusBar` 等浮层挂在 `pointer-events-none` 的容器里，
  自己没拿回事件，导致「居中 / 退出聚焦」实际不可点（只有 Esc 能用）。现在浮层都带
  `pointer-events-auto`，网段状态条也把退出写成了明确按钮「显示全部」。
- **修：双击节点会抢掉「进入下一层」**。`NodeCard` 的双击处理器 `stopPropagation` 后
  调了聚焦，把外层「双击进入主机」盖掉了 —— 于是双击网段得到的是「聚焦」而不是
  「只看这个网段」，还多出一条聚焦状态条。现在双击的语义在画布层统一决定：
  总览里主机 → 进入该主机，共享网段 → 只看这个网段，其余节点才是聚焦。
- **「选中 → 下钻 → 回退」这条链修了四个问题**：
  - **刷新会掉回总览**：在网段 / 服务视图里点刷新，以前走的是 `loadData`（`hostId` 为空）
    → 重拉 first 快照 + 面包屑消失。现在刷新按 `drilldown` 重拉**当前这一层**。
  - **Esc 不进层级**：以前只能清聚焦 / 卡片 / 网段筛选，下钻了就退不回去。现在 Esc 从内到外
    逐层退：聚焦 → 详情卡 → 网段筛选 → 下钻（主机 / 网段 / 服务）→ 取消选中。
  - **换图后选中 id 悬空**：`FETCH_GRAPH_SUCCESS` 不清 `selectedNodeId`，下钻 / 换主机后会一直
    指着一个不存在的节点。现在新图里没这个 id 就清掉，有就保留（刷新同一张图不丢高亮）。
  - **换主机发两次请求**：`openHost` 自己发一次、`loadData` 的 effect 又发一次。现在
    `openHost` 只声明「换到哪一层」（`reloadNonce` +1），拉数据统一走 `loadData` 一条路。
- **打开网段 / 服务下钻时关掉详情卡**：卡片属于上一层，旧卡不该跟着漂到新图上。

实现：新增纯函数 `networkScopeIds` / `networkScopeHostCount`（`utils/network-scope`，带单测），
`useTopologyView` 新增 `networkFocus` / `clearNetworkFocus` / `drilldown` / `backToOverview`，
画布新增 `networkFocusId` 入参。



## [0.6.0] - 2026-11-12

### Added

- **`useTopologyView({ autoSelectFirstHost: false })`**："总览优先" 的宿主（如 `wist-field-web`）
  不再自动选中第一台主机。以前主机列表回来后会把 `hostId` 设成第一台，于是首屏拉了
  两次图（先全量总览、再焦点）且画布与顶栏选择器对不上：选择器显示某台主机、画布却是资产总览。
  默认 `true`（迁移前行为，独立 atlas 页不受影响）。

### Changed

- **进程分组改成"展开主机时"才拉**：`GET /topology/host/{id}/process-overview` 以前一进页面
  就给图里**每台**主机各发一条（12 台机 = 12 份完整主机视图），而总览画布一张分组卡都不画，
  展开某台主机时才真正需要。
- **主机明细改成按需**：`GET /topology/host/{id}` 以前无条件取「图里第一台主机」，
  现在只在**单机焦点图**或**用户点开某台主机**时才取。顺带修了总览页规模数字的口径：
  `processCount` / `segmentCount` / `groupCount` / `serviceCount` 以前会取到那一台主机的数，
  现在回退到 `metadata` 的全局规模（`processCount` 已经是全场进程数）。

## [0.5.1] - 2026-11-07

### Added

- **选中 2 秒后，卡片上方浮出快捷操作**：不用再滚到详情抽屉最底部找按钮。
  - 主机 → 「进入这台主机」；网段 → 「网段里的主机」；服务 → 「监听详情」；所有类型都有「居中」；
  - 主操作（进入/查看）用品牌色区分，浮层随缩放反向缩放，始终是可读字号；
  - 点击「×」或取消选中即消失；刚点开抽屉的 2 秒内不出现，避免和抽屉抢视线。

### Fixed

- 快捷操作浮层与车道标题（如「主机 5」）贴得太近，上移一档留出间距。

## [0.5.0] - 2026-11-07

### Added

- **网段归属分类与过滤**：`classifyNetworkScope` / `passesNetworkFilter`。
  - 「本机内部」：回环（`127/8`、`::1`）、链路本地（`169.254/16`、`fe80::/10`）、组播，
    以及接口名为 `lo / docker / br- / veth / vmnet / virbr / bridge / tun / tap / utun / wg / tailscale / cni / cali` 的虚拟网段；
  - 「共享」：其余可路由网段。认不出的算共享 —— 宁可多显示，不把真网段藏起来。
- 画布工具条新增 **网络** 三档过滤（全部 / 共享 / 本机），与 **进程** 三档并列，各带小标题；
  只有图里出现对应节点类型时才显示。偏好持久化（`wist-atlas-network-filter`）。
- 4 条单测：回环/链路本地/组播、可路由网段、虚拟接口名、过滤边界。

### 说明

- 总览的装配规则不变：多主机时仍然只保留「被两台以上主机共享」的网段，
  所以总览里切到「本机」会是空车道 —— 本机内部网络只在单机视图里存在。

## [0.4.3] - 2026-11-07

### Added

- **过滤偏好持久化**：进程归属过滤写进 `localStorage`（`wist-atlas-process-filter`），
  下次打开仍按上次的选择；读写失败时静默回落到「全部」。
- **资产卡的「高频进程」跟随过滤**：只列当前归属的 Top 5，并在标题旁标出「已隐藏 N 个」；
  全被过滤时给的是「当前过滤下没有进程分组」，而不是「暂无数据」。
- 导出 `classifyProcessName(executable, display)`，供不经过画布节点的场景复用同一套判据。

## [0.4.2] - 2026-11-07

### Added

- **进程归属分类与快速过滤**：`classifyProcessKind` / `passesProcessFilter` ——
  macOS 的 `com.apple.*`、`launchd`、`/System|/usr/libexec|/usr/sbin`、Linux 的 `systemd-*`、
  内核线程（`kworker/0:1` / `[kworker/0:1]`）都归为「系统进程」；认不出的算用户进程。
- 画布工具条新增 **全部 / 用户 / 系统** 三档过滤（只有图里出现进程时才显示）。
  切换时清掉当前选中，避免详情抽屉停在一个已被过滤掉的节点上。
- 4 条单测覆盖 macOS / Linux / 用户程序 / 过滤边界。

## [0.4.1] - 2026-11-07

### Added

- **「居中」快捷按钮**：详情抽屉标题栏（准星图标）与聚焦状态条都加了「居中」——
  一键把当前卡片放回可视区中心（详情抽屉是覆盖层，按 336px 让位）；视图已经缩得很远时
  先拉回 0.9 倍的可读档位再居中。同一个按钮可重复点。

## [0.4.0] - 2026-11-07

### Added

- **多主机总览版式 `computeOverviewLayout`**：主机按 16:9 目标画布铺成网格（列数随数量增长，
  最多 6 列），共享网段单独一条「共享网络」车道。旧版多主机图会掉进 dagre，成为一条竖列 ——
  8 台主机 + 几十个接口节点被压到 20% 缩放。
- **总览装配**：`buildDisplayGraph` 遇到两台以上主机时只保留主机与被**两台以上主机共享**的网段；
  同一 CIDR 的多个节点合并成一张卡。主机内部的运行时 / 分组 / 服务 / 容器，以及只属于单台
  主机的接口，全部收起 —— 聚焦到那台主机时才展开。
- 总览里双击主机卡 = 进入这台主机的拓扑；`setHostId('')` 回到「全部主机（总览）」。
- `hostMetrics`：总览的主机卡用 `GET /hosts` 的 `segmentCount` / `processCount` 填充规模，
  不必逐台再拉资产卡。

### Changed

- `hostCount` 改为按画布上的主机节点数统计（原来多主机图会算成 1），状态栏与顶栏切换器
  在多主机时如实显示「全部主机（总览）」。

## [0.3.1] - 2026-11-07

### Fixed

- **与宿主的类名冲突**：`wist-field-web` 的全局 `.grid` / `.block` / `.shell` 会漏进画布
  （宿主的 `.grid` 带 `grid-template-columns`，把 28px 图标块撑成 340px 网格）。
  包内不再使用这三个通用类名：图标块改 `flex + items-center justify-center`，二维网格改用
  包自己的 `.atlas-grid`，详情面板背景改 `bg-shell`。
- **`GraphRoot` 的布局**：作用域内 utility 是后代选择器，根元素自己用不上。改为在
  `.atlas-graph-root` 上直接定义 `display:flex; flex:1; min-width:0; min-height:0`，
  宿主只需给它高度（否则 `TopologyCanvasView` 在 flex 列里高度为 0）。

### 说明

- `wist-field-web` 已接入：拓扑页删掉 iframe，改为 `useTopologyView` + `TopologyCanvasView`，
  数据走 BFF 的 `/api/atlas/*`；`/atlas/` 反代与开发者提示条一并删除。

## [0.3.0] - 2026-11-07

### Added

- **`useTopologyView({ client, initialHostId, demo, fixture, handleEscape })`**：一张拓扑视图的
  全部状态与动作 —— 取图、资卡、进程分组展开/分页、服务焦点跳转、选中/聚焦/搜索/图层、
  状态与健康口径。逻辑来自 `wist-atlas-web/App.tsx`，但不含顶栏/左栏/状态栏/服务清单。
- **`TopologyCanvasView`**：画布 + 工具条 + 聚焦条 + 详情抽屉 + 错误提示，自带 `GraphRoot`。
  宿主把它放进自己的布局即可拿到完整交互。
- **`TopologyView`**：一行接入（内部自己调 `useTopologyView`），适合不需要外壳的宿主。
- `TopologyViewState` 暴露 `layerVisibility`（画布图层开关需要）、`focusedNode`。

### Changed

- `wist-atlas-web` 的 `App.tsx` 从 777 行降到 ~290 行，只剩页面外壳与外壳状态；
  装配逻辑全部改由 `useTopologyView` 提供。迁移后同一 fixture 像素比对 0 差异。

## [0.2.0] - 2026-11-07

### Added

- **画布层（`./ui`）**：`TopologyCanvas`、`NodeCard`、`NodeDetailPanel`、`CanvasToolbar`、
  `FocusBar`、`StatusDot` / `StatusPill`、`Sparkline`、图标，以及 `useAppState`（选中 / 聚焦 /
  搜索 / 图层）与 `graphToCyElements`。
- **`GraphRoot`**：画布视觉的作用域根。必须包在画布与详情面板外层，并传入 `theme`。
- **自带样式 `./styles.css`**：Tailwind 在包内编译，产物整体收进 `.atlas-graph-root` 作用域
  （选择器 + 设计令牌都加前缀），宿主不需要安装 Tailwind，也不会被 `.hidden` / `--font-mono`
  这类全局名字污染。
- `Theme` 类型（`'light' | 'dark'`），画布不再依赖宿主主题 hook。

### Changed

- 依赖：`react` / `react-dom` / `cytoscape` 为 peer（`^19` / `^19` / `^3.30`），
  `cytoscape-cose-bilkent` / `cytoscape-dagre` 为直接依赖。
- `wist-atlas-web` 删除本地画布组件（约 2700 行），改为从 `./ui` 引入；像素级比对与迁移前一致。

## [0.1.0] - 2026-11-07

### Added

- 从 `wist-atlas-web` 抽出**图谱内核**：领域类型（`types/domain`）、版式算法
  （`focus-layout`：聚焦剖面 / 运行时网格 / 服务焦点图）、图元素构建（`graph-to-cy`）、
  状态与健康口径（`status`、`telemetry`）、搜索索引（`search`）、展示格式化（`format`、`presentation`、`colors`）。
- `buildDisplayGraph`：从 `App.tsx` 抽出的画布装配规则（TopN、溢出节点、单进程折叠、
  容器与服务实例从属），以及 `PROCESS_*` / `SERVICE_*` 前缀常量与 `getProcessViewMode`。
- `createAtlasClient({ baseUrl, headers, fetchImpl })`：API 前缀与令牌改为宿主注入；
  不传参时保持迁移前行为（页面 base + 同源 `sessionStorage` 令牌）。
- 9 条单测：版式网格列数、服务节点使运行时版式退回兜底（记录现状）、聚焦版式左右关系、
  服务 TopN 与溢出节点、单进程折叠、展开前后分组数量、客户端前缀/头/错误信封/路径参数。
