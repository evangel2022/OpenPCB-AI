# DRC / ERC 能力与 OpenPCB Static Checks（WP3）

> 实现：`src/core/p1/checks.ts`、`src/core/p1/p1Store.ts`、`src/pages/WorkflowPage.tsx`（检查标签）；测试：`src/test/p1Checks.test.ts`（8 项）
> **这不是 KiCad 官方 DRC/ERC。** 本机没有 `kicad-cli`（未安装、未调用官方工具）。本页所有规则均为 **OpenPCB Static Checks**，在 UI 与结果中以“非 KiCad 官方”徽标/横幅/来源字段显式标注，**从不显示 `PASS`/“通过”**，也不构成电气验证、DRC 签核或制造签核。

## 1. 官方工具探测与决策

| 项 | 结果 |
|---|---|
| `kicad-cli` 是否存在 | **否**（PATH + 常见安装目录均无；`p1_capabilities` 返回 `available:false`）；未安装 KiCad/系统软件 |
| 官方 ERC/DRC | **未执行**（无 CLI；不伪造官方结果） |
| 决策 | 不安装官方软件；实现受范围的 **OpenPCB Static Checks**，明确列出覆盖/未覆盖规则、依据与限制；在“检查”标签顶部显示红色横幅；`checks.source='OpenPCB Static Checks'`、`official=false`、`unavailable` 明确写出 kicad-cli 不可用 |

未来若可用 `kicad-cli pcb drc` / `sch erc`，可接入为独立“KiCad 官方”来源（当前未实现调用路径）。

## 2. 规则目录（21 条，`CHECK_RULES`）

| 规则 ID | 严重级 | 类别 | 依据 | 说明 |
|---|---|---|---|---|
| OP-PCB-MISSING | error | data | 工程扫描/manifest | 未找到 `.kicad_pcb`，板级检查未执行 |
| OP-MAP-SCH-NO-PCB | error | mapping | 位号关联 | 原理图器件无 PCB 封装（`sch-only`） |
| OP-MAP-PCB-NO-SCH | warning | mapping | 位号关联 | PCB 封装无原理图器件（`pcb-only`，含重复子页限制产生的） |
| OP-MAP-FOOTPRINT-MISMATCH | warning | mapping | 位号关联 | 原理图 Footprint（name）≠ PCB 封装（忽略库昵称） |
| OP-MAP-VALUE-MISMATCH | warning | mapping | 位号关联 | 原理图 Value ≠ PCB Value |
| OP-SCH-DUP-REF | error | mapping | 原理图解析 | 同一位号+单元重复出现 |
| OP-PCB-DUP-REF | error | mapping | PCB 解析 | PCB 重复位号 |
| OP-SCH-MISSING-VALUE | warning | mapping | 原理图符号属性 | Value 为空 |
| OP-SCH-MISSING-FOOTPRINT | warning | mapping | 原理图符号属性 | `on_board=yes` 且 Footprint 为空 |
| OP-PCB-MISSING-VALUE | warning | mapping | PCB 封装属性 | PCB 封装 Value 为空 |
| OP-PCB-NO-EDGE | error | geometry | Edge.Cuts 图形 | 缺板框（无 Edge.Cuts 或无法计算包围盒） |
| OP-PCB-NET-UNROUTED | warning | netlist | PCB 网络/走线/过孔/铺铜（**启发式**） | ≥2 焊盘且无走线/弧线/过孔/铺铜填充；不判断未填充铺铜/其他连接 |
| OP-PCB-NET-NO-PADS | warning | netlist | 网络表 + 焊盘 | 已定义网络无任何焊盘 |
| OP-PCB-NET-SINGLE-PIN | info | netlist | 焊盘网络 | 单引脚网络（如未连接的连接器脚） |
| OP-PCB-PAD-NO-NET | info | netlist | PCB 焊盘 | 焊盘未分配网络（NPTH 除外；含机械/测试焊盘） |
| OP-GEO-TRACK-WIDTH | warning | geometry | `.kicad_pro` `rules.min_track_width` | 走线宽 < 工程设置最小线宽 |
| OP-GEO-VIA-DIAMETER | warning | geometry | `.kicad_pro` `rules.min_via_diameter` | 过孔外径 < 最小值 |
| OP-GEO-VIA-ANNULAR | warning | geometry | `.kicad_pro` `rules.min_via_annular_width` | (size−drill)/2 < 最小环宽 |
| OP-GEO-TH-DRILL | warning | geometry | `.kicad_pro` `rules.min_through_hole_diameter` | 通孔焊盘钻孔 < 最小钻孔 |
| OP-NETLIST-MISMATCH | warning | netlist | OpenPCB 网表对比（非官方网表） | 引脚级：原理图派生网络 ≠ PCB 保存网络（最多列 30 条 + 聚合计数） |
| OP-NETLIST-PARTIAL | info | netlist | OpenPCB 网表解析限制 | 对比为部分结果（总线未展开/多页近似/重复子页） |

- 每条 finding 含：`ruleId`、规则标题、严重级、类别、消息、受影响对象（component/net/pad/track/via/board + 坐标/层/详情）、**依据**（basis）；UI 逐条显示并支持按严重级筛选。
- 几何规则只在 `.kicad_pro` 对应阈值存在且 >0 时运行；缺失时进入 `skipped`（不静默“通过”）。未触发的规则仍是“已执行规则”。
- 上限：每条规则通常最多列 30 条 finding，超出显示聚合计数（不隐藏总数）；UI 最多渲染 120 条并提示。

## 3. 明确未覆盖（`CHECK_NOT_COVERED`，UI 列出）

1. KiCad 官方 DRC/ERC 引擎规则（无 kicad-cli；未安装）。
2. 铜层/焊盘/走线/丝印/板边**间距（clearance）与短路**检查（需完整几何引擎与规则参数）。
3. 电气规则 ERC（引脚类型、电源驱动、输出冲突、未连接引脚等）。
4. 差分对、阻抗、长度匹配、时序、热、EMC 规则。
5. 铺铜连通性/孤岛/死铜、泪滴、盲埋孔/微孔、阻焊桥等制造规则。
6. 原理图总线展开、隐藏电源引脚、多单元/重复实例的完整 KiCad 语义。
7. 与 KiCad 官方 netlist 的一致性（无官方工具可调用）。

此外，**“0 错误 / 0 警告”不代表通过官方 DRC/ERC**；`summary`、横幅、来源标签均如此说明。

## 4. 真实工程结果（P1 运行实测）

| 工程 | errors | warnings | infos | 规则分布（主要） | 结论/说明 |
|---|---|---|---|---|---|
| `ecc83` | **0** | **0** | **1** | OP-PCB-NET-SINGLE-PIN ×1（4 个 `unconnected-(P5..P8-Pad1)` 单引脚网络） | 干净板；59 走线/33 通孔/1 铺铜；GND 由铺铜连接不误报；无几何违规（ecc83 规则：min via 等；min_track_width 0.2，走线 0.25+） |
| `complex_hierarchy` | **0** | **29** | 2 | OP-MAP-PCB-NO-SCH ×29；OP-NETLIST-PARTIAL ×1；单引脚/无网络焊盘 info | 29 个 PCB-only 来自重复子页重编号（限制，不是伪造错误）；未误报封装不一致/未布线；`partial=true`（多页/重复子页） |
| `kit-dev-coldfire-xilinx_5213` | **0** | **5** | 3 | OP-NETLIST-MISMATCH ×5（LEDABRT101.1、R104.1/R104.2、R103.1、R115.1）；OP-NETLIST-PARTIAL ×1；单引脚/无网络焊盘 info | 4 层 2935 走线/253 过孔/825 焊盘；修复封装昵称比较后 0 封装误报；跟踪到 5 个真实引脚级差异；总线 17 项未展开 → partial；几何规则全部通过（kit 最小线宽 0.19812 mm，全部走线 ≥ 0.2 mm） |
| `known-issues`（派生夹具，非原始工程） | **≥2** | **≥5** | info | OP-PCB-DUP-REF、OP-MAP-SCH-NO-PCB（C2）、OP-MAP-VALUE-MISMATCH（C1 22uF vs 10uF）、OP-MAP-FOOTPRINT-MISMATCH（R2）、OP-SCH-MISSING-FOOTPRINT（R3）、OP-PCB-NET-UNROUTED（`Net-(U1B-K)`，2 段走线被移除）、OP-NETLIST-MISMATCH（由 C2→C1 重命名连带） | 证明能发现注入的重复位号、封装/值不一致、缺属性、未布线网络；并证明 duplicate/sch-only 等错误级规则生效 |

（表中的具体计数以 `artifacts/p1_001/e2e-report.json` 与 `src/test/p1Checks.test.ts` 的断言为准；若后续工程变化需重新运行。）

### 合成规则单测
`p1Checks.test.ts` 用手写 PCB + `.kicad_pro` 验证：
- min_track_width=0.2、min_via_diameter=0.6、min_via_annular_width=0.1、min_through_hole_diameter=0.4 时，0.15 走线、0.5/0.35 过孔、0.3 钻孔（×2）分别命中 `OP-GEO-*`；finding 消息包含实际值与规则值（如环宽 0.075 mm）；
- 无 Edge.Cuts → `OP-PCB-NO-EDGE`；`ORPHAN` 网络 → `OP-PCB-NET-NO-PADS`；`B` 网络有 2 焊盘无铜 → `OP-PCB-NET-UNROUTED`（消息含“启发式”）；
- 无 `.kicad_pro` 时 4 条几何规则 + 网表对比进入 `skipped`，不产生几何 finding（不静默通过）；
- `source='OpenPCB Static Checks'`、`official=false`、`summary` 不含 PASS/通过、`unavailable` 包含 kicad-cli、`notCovered` 包含 ERC/间距等。

## 5. 限制与注意事项

- **启发式**：`OP-PCB-NET-UNROUTED` 未考虑未重新灌铜的 zone、内层隐藏连接、铜皮网络、净 tie 等；只作为提示，不作为官方“未连接”判定。UI/消息明确标注“启发式”。
- **几何规则仅 4 类**，且基于 `.kicad_pro` 的全局最小值；未按 netclass 逐网络检查（如不同 netclass 的线宽/间距）。
- **不检查间距/短路/丝印/阻焊/板边/孔到孔**等；无完整几何 DRC。
- **ERC 未实现**（除映射类错误/重复位号/缺失属性外，不做电气规则）。
- 重复子页导致的 PCB-only 会出现在警告中（complex 29 条）；真实 KiCad 网表可正确关联，本实现按位号无法；见 `NETLIST_AND_COMPONENT_MAPPING.md` §5。
- 与官方 DRC/ERC 的对照未做（无 CLI）。不构成任何签核。
- 版本/数据：检查在分析时运行（`analysis.checks`）；工程文件变化后需重新分析（事务提交/撤销后会自动重载并重新分析）。

## 6. API / UI

```ts
runStaticChecks(input: ChecksInput): ChecksResult
CHECK_RULES: CheckRule[]; CHECK_NOT_COVERED: string[]
```
`ChecksResult`：`source`, `official:false`, `findings[]`, `errors/warnings/infos`, `rulesRun`, `skipped[]`, `notCovered[]`, `unavailable[]`, `limits[]`, `summary`, `durationMs`, `rules[]`。
UI（`wf-tab-checks`）：非官方红色横幅、错误/警告/提示卡片、严重级筛选、finding 列表（规则 ID/标题/消息/对象/依据）、未覆盖列表、官方能力状态、规则目录 `<details>`。E2E 断言横幅文案、0/0 不显示 PASS、known-issues 命中规则、complex/kit 结果。
