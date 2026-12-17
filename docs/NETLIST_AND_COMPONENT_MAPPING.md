# 工程数据、器件映射与网络关联（WP1）

> 实现：`src/core/p1/sexpr.ts`、`model.ts`、`netlist.ts`、`analysis.ts`；测试：`src/test/p1Analysis.test.ts`
> **来源声明**：以下全部是 **OpenPCB 对真实 KiCad 保存文件的解析/派生结果**，不是 KiCad 官方 netlist。本机没有 `kicad-cli`（见 `P1_001_BASELINE_AUDIT.md`），P1 未调用任何官方工具。

## 1. 目标与边界

- 建立真实工程的“**工程 → 原理图 → 器件 → 封装 → 引脚/焊盘 → 网络**”数据关联，全部来自 `.kicad_pcb`、`.kicad_sch`、`.kicad_pro` 的实际内容；不依赖渲染对象数量，也不用 3D/2D 渲染连接性冒充网表。
- **两套网表并存，来源不同、永不混淆**：
  1. **PCB 保存网络（权威板级数据）**：`.kicad_pcb` 中焊盘 `(net id "name")`、走线 `(segment/arc ... (net id))`、过孔 `(via ... (net id))`、铺铜 `(zone ... (net id))` 的保存结果。它代表“这块板文件里写着的网络”。
  2. **原理图派生网表（OpenPCB 派生，非官方）**：由 `.kicad_sch` 的符号引脚位置、导线、节点、标签、电源符号、子页层次关系计算出的连通分量。
- 两者按 `REF.pin`（引脚号/焊盘号）做**引脚集合对比**，用于发现映射缺失/不一致；不是 KiCad 官方网表验证，也不构成 ERC。

## 2. 解析模型

### 2.1 S 表达式解析（`sexpr.ts`）
字符串/转义/注释感知的括号解析器；支持 `;` 注释、`\"`、`\\`、`\n` 等转义，字符串内的括号/分号不会破坏结构。返回根列表，提供 `child/children/atom/num/readAt/propertyMap` 等访问器。已用合成用例（含字符串内 `;`、`(`、转义）与真实文件（含中文路径）验证。

### 2.2 `.kicad_pcb`（`parsePcb`）
- 版本、generator、层表；**铜层按物理叠层排序** `F.Cu → In1..InN → B.Cu`（KiCad 9 层编号并非叠层顺序，例如 kit：F.Cu=0、In1=4、In2=6、B.Cu=2；已修正并用 4 层工程验证）。
- 网络表 `(net id "name")`；封装：库标识、Reference/Value 等全部 property、layer、`(at x y rot)`、`attr`（`smd`/`through_hole`/`dnp`/`exclude_from_bom` 若存在）、UUID、3D 模型引用、封装图形（`fp_line/fp_rect/fp_circle/fp_arc/fp_poly/fp_text` 转为**绝对坐标**图形）。
- 焊盘：编号、类型、形状、绝对位置/旋转（封装旋转 + 焊盘局部旋转）、尺寸、钻孔、层（`*.Cu`/`*.Mask` 等）、网络 id/名、`roundrect_rratio`。
  - 坐标旋转约定：`abs = (fx + dx·cosθ + dy·sinθ, fy − dx·sinθ + dy·cosθ)`（文件坐标 y 向下、正角为屏幕逆时针）。该约定通过真实工程“焊盘中心 vs 走线端点”重合率统计选定（kit：B 式 583 命中 vs A 式 512；ecc83 亦唯一更优），并用合成板与真实工程回归。
- 走线（`segment`；`arc` 走线单列）、过孔、铺铜（仅读取已保存的 `filled_polygon`，不重新灌铜）、板级图形（`gr_line/gr_rect/gr_circle/gr_arc/gr_poly/gr_text`）、Edge.Cuts 子集与板框包围盒。
- 解析失败（缺根节点/损坏）→ 诊断信息，不崩溃；单文件读取上限沿用 UI-005（≤128MB 服务/扫描、文本读取 ≤64MB）。

### 2.3 `.kicad_sch`（`parseSch`）
- `lib_symbols`：库符号及引脚（按子符号 `_unit_style` 解析，支持多单元：实例单元 + unit 0 公共引脚）；引脚坐标、编号、名称。
- 符号实例：`lib_id`、`(at x y rot)`、`mirror x|y`、`unit`、`in_bom`、`on_board`、`dnp`、全部 property（Reference/Value/Footprint/Description/Datasheet/MPN 等原样保留）、UUID。引脚绝对坐标按 KiCad 符号空间（y 向上）变换：先镜像，再旋转，再映射到原理图坐标；已用真实 ecc83 33/33 引脚与跨页工程回归验证。
- 导线、总线、标签（`label`/`global_label`/`hierarchical_label`）、节点 `junction`、`no_connect`、总线入口、子页块 `(sheet ...)`（Sheetname/Sheetfile/层次引脚位置）与 `uuid`。
- `.kicad_pro`（`parsePro`）：项目元数据、sheet 列表、`board.design_settings.rules`（`min_track_width`、`min_via_diameter`、`min_via_annular_width`、`min_through_hole_diameter` 等）、`net_settings.classes`、`track_widths`、`via_dimensions`，供静态检查使用。

### 2.4 层级与子页实例
- 由 UI-005 的 `sheetTree`（保存的层级）遍历出**实例**：根页 + 每个子页块一个实例（`root>0:file` …）；重复引用同一 `.kicad_sch` 时按实例区分（路径标签如 `ampli_ht_vertical` / `ampli_ht_horizontal`）。
- 每个实例的局部网络名在子页中加上实例路径前缀（如 `ampli_ht_horizontal/PIEZO_IN`），避免重复子页同名网络混淆。
- `repeatedInstanceFiles` 显式记录被重复实例化的子页文件，用于诊断与 `partial` 原因。

## 3. 器件 ↔ 封装映射（`buildComponentMapping`）

### 3.1 关联键与合并
- 按 **Reference 位号**关联 PCB 封装与原理图符号（排除 `#` 电源/标志位号）。
- 多单元符号（同 `REF`、不同 `unit`）合并为一个器件；同一位号出现多个 PCB 封装或重复单元 → 状态 `duplicate`。
- 值/封装取合并字段：`value = PCB Value || 原理图 Value`；`footprint = PCB 库标识 || 原理图 Footprint`。
- **封装一致性**：仅比较 `:` 之后的封装 **name**（KiCad 以封装名链接，库昵称可合法不同，如 `Capacitor_SMD:C_0805_2012Metric` vs 板级库 `kit-dev-coldfire:C_0805_2012Metric`）；name 不同才判 `footprintMismatch`。修正前曾误报 kit 31 条、complex 39 条；修正后均为 0。
- **Value 一致性**：PCB Value 与原理图 Value 都存在且不同 → `valueMismatch`（状态仍为 matched，但 issue/检查单列 `OP-MAP-VALUE-MISMATCH`）。
- **DNP/Exclude**：原理图符号 `(dnp yes)` / `(in_bom no)`；若 PCB 封装 attr 含 `dnp` / `exclude_from_bom` 也计入。供 BOM 使用。
- 状态：`matched` / `pcb-only` / `sch-only` / `mismatch`（封装名不一致）/ `duplicate`。
- 诊断（issues）：仅 PCB、仅原理图、封装不一致、Value 不一致、缺少 Value/Footprint、重复位号等。

### 3.2 真实工程结果（`artifacts/ui005/test-projects`，只读）

| 工程 | 复杂度 | 器件总数 | matched | PCB-only | sch-only | mismatch/duplicate | 说明 |
|---|---|---|---|---|---|---|---|
| `ecc83` | 2 层、单页、15 封装/33 焊盘 | 15 | **15** | 0 | 0 | 0 | 全部映射成功，0 诊断 |
| `complex_hierarchy` | 2 层、多页（根页 + 子页 ×2 实例）、68 封装/165 焊盘 | 68 | **39** | **29** | 0 | 0 | 29 个为重复子页实例在 PCB 中重新编号的实例器件（C301…）；按位号匹配无法唯一对应，已显式诊断（见 §5） |
| `kit-dev-coldfire-xilinx_5213` | 4 层、多页、总线、160 封装/825 焊盘 | 160 | **160** | 0 | 0 | 0 | 含多单元符号；全部映射，0 诊断 |

- `zh-中文 路径 工程`（complex 的中文路径派生）：68 封装、39 matched / 29 pcb-only，解析正常。
- `standalone-pcb`（仅 PCB）：15 封装全部 `pcb-only`；`standalone-sch`（仅原理图）：无 PCB → 映射为 sch-only，`OP-PCB-MISSING` 错误。
- 派生测试夹具 `artifacts/p1_001/test-projects/known-issues`（**不是原始工程**，由 `scripts/gen-p1-fixtures.mjs` 从 ecc83 复制并注入缺陷，源树 SHA 校验不变）：注入重复 PCB 位号（C2→C1）、Value 不一致（C1 22uF vs 10uF）、原理图封装名不一致（R2）、原理图缺 Footprint（R3）、删除网络 `Net-(U1B-K)` 的 2 段走线；映射/检查均能识别。

## 4. 网络关联

### 4.1 PCB 网络（`buildPcbNetlist`）
- 每个网络：id/name、全部焊盘（`REF.pin` + pad 类型）、走线数、弧走线数、过孔数、铺铜填充数、涉及器件；
- `noRoutingCopper` 启发式：≥2 焊盘且走线/弧线/过孔/铺铜填充都为 0 → “未发现可用连接铜”（可能是未布线，或仅靠未保存的重新灌铜—明确标注为启发式）；
- 无网络焊盘（排除 NPTH）、网络表中无焊盘的网络、焊盘引用了网络表里不存在的 id → 诊断；
- 注意：焊盘网络以 `.kicad_pcb` 保存值为准；ecc83 的 GND 靠 B.Cu 铺铜（1 个 filled_polygon）连接，不算未布线。

### 4.2 原理图派生网表（`buildSchematicNetlist`）
对每个子页实例构图（全局并查集）：
1. **导线** `wire`（支持多段/斜线）端点连接；任何**引脚、标签、节点、导线端点/对象点落在导线线段上**（0.02 mm 容差，0.01 mm 量化）即并入该导线；**交叉但不共点/无节点的导线不连接**。
2. **引脚**：库符号引脚经实例变换到绝对坐标（含镜像/旋转/单元）。
3. **电源符号**：Reference 以 `#` 开头、Value 为网络名（`GND`、`+12V`、`+3.3V`…）→ **全局网络**（同名跨页合并）；`PWR_FLAG`（Value=`PWR_FLAG`）只附着、不命名/不全局合并。
4. **局部标签**：同一实例内命名；`global_label` 全局合并；**`hierarchical_label` ↔ 父页 sheet pin（同名）** 跨页合并；重复子页按实例分别处理。
5. **命名**：优先级 电源 > 全局标签 > 层次标签 > 局部标签；否则自动名 `Net-(<ref>-Pad<pin>)`（OpenPCB 生成，PCB 侧可能为不同自动名，因此对比按引脚集合而非名称）；子页局部网络加实例路径前缀；同名冲突记录 `conflicts`。
6. **总线**：识别 `bus` / `bus_entry` / 含 `[` 的标签与 sheet pin，但**不展开总线成员**；相关网络按字面名近似，计入 `unresolvedBusCount`，并设为 `comparison.partial`。
7. 未实现/已知限制：隐藏电源引脚、总线成员展开、按实例路径重编号、复杂多单元隐藏引脚、KiCad 的完整“未连接/驱动”语义。见 §5。

### 4.3 真实工程结果

| 工程 | PCB 保存网络 | 原理图派生网络（有引脚） | 引脚映射 | exact | subset | overlap | split | unmatched | PCB 独有 | partial |
|---|---|---|---|---|---|---|---|---|---|---|
| `ecc83` | 13 | 13 | **33/33** | **13** | 0 | 0 | 0 | 0 | 0 | 否 |
| `complex_hierarchy` | 52 | 52 | 150/150（168 次引脚出现去重后 150 个唯一 REF.pin） | 48 | 4 | 0 | 0 | 0 | 21 | **是**（多页近似；重复子页重编号） |
| `kit-dev-coldfire-xilinx_5213` | 278 | 468（派生 net 总数 494，含无引脚/仅命名分量） | **809/809** | 159 | 304 | 0 | **5** | 0 | 1 | **是**（总线未展开 17 项；多页近似） |

- **ecc83**：13/13 网络引脚集合完全一致 → 说明单页派生网表算法在真实工程上正确（不是按渲染推断）。
- **complex**：4 个 subset（PCB 侧多出焊盘，如电源/机械焊盘）；21 个 PCB 独有网络来自重复子页在 PCB 中的第二组位号（C301…），原理图文件只有一套位号 → 已作为限制报告，未伪造对应关系；0 引脚不一致。
- **kit**：304 个 subset 主要因为 PCB 网络含原理图符号未列出的额外焊盘（如封装附加焊盘/EP/多焊盘）；5 个 split/引脚不一致为真实数据差异，逐一列出：
  - `LEDABRT101.1`：原理图 `+3.3V` / PCB `Net-(LEDABRT101-K)`
  - `R104.2`：`Net-(ABRT_SW101-Pad1)` / `Net-(C104-Pad1)`
  - `R104.1`：`Net-(C104-Pad1)` / `Net-(ABRT_SW101-Pad1)`
  - `R103.1`：`Net-(LEDABRT101-Pad2)` / `Net-(LEDABRT101-K)`
  - `R115.1`：`Net-(Q101-Pad2)` / `/RSTO-`
  这些差异可能来自演示工程本身或封装引脚编号/镜像差异；OpenPCB 只如实报告，不修改工程、不判定“谁对”。
- 对比状态定义：`exact`（引脚集合相等）、`subset`（原理图引脚集合 ⊂ PCB 网络）、`overlap`（有缺失）、`split`（同一原理图网络的引脚分散到多个 PCB 网络）、`unmatched`（无 PCB 网络）；`pcbOnlyNets` 为未被任何原理图网络匹配的 PCB 网络。

## 5. 诊断与限制（必须在结果中显式呈现）

1. **重复子页/实例重编号**：`complex` 的 29 个 PCB-only 器件 + 21 个 PCB 独有网络；`partialReasons` 与 `diagnostics` 都写明“重复子页实例的 PCB 位号重编号 / 子页局部网络可能仅存在于 PCB”；对比按唯一 REF.pin 去重。KiCad 官方 netlist 用实例路径消歧，本实现未做实例路径↔PCB 位号反推。
2. **总线未展开**：`kit` 17 个总线相关项；相关网络按字面名近似；`unresolvedBusCount > 0` → `partial=true`。
3. **多页层级按名称近似**：`sheet pin ↔ hierarchical_label` 同名合并；`PWR_FLAG` 不命名；未实现隐藏电源引脚。
4. **封装库昵称**：仅比较封装 name（正确做法）；不把库昵称差异当错误。
5. **自动网络名**：原理图侧自动名与 PCB 侧自动名可能不同；对比以引脚集合为准（名称仅显示）。
6. **仅 PCB / 仅原理图**：支持；不崩溃，报告 `pcb-only`/`sch-only`；`standalone-*` 已测。
7. **不是官方 netlist**：UI/文档/检查结果统一标注“OpenPCB 派生（非官方网表）”。若未来可用 `kicad-cli sch export netlist`，可作为官方对照接入（当前未调用）。

## 6. 关键 API

```ts
// model.ts
parsePcb(text): PcbData; parseSch(text): SchData; parsePro(text): ProData;
// netlist.ts
buildPcbNetlist(pcb): PcbNetlist;
buildSchematicNetlist(schematics, project): SchNetlist;
compareNetlists(pcbNetlist, schNetlist): NetlistComparison;
buildComponentMapping(pcb, schematics): MappingResult;
// analysis.ts
analyzeP1Project({ project, readText, capabilities }): Promise<P1Analysis>
```

`P1Analysis` 汇总：解析数据、网表、对比、映射、BOM、检查、耗时、诊断、数据来源标签。

## 7. 测试

`src/test/p1Analysis.test.ts`（10 项）：S 表达式解析；合成 PCB/SCH 模型（旋转/镜像/走线/过孔/板框/层级）；封装昵称与不一致；ecc83 全量；complex 重复子页；kit 4 层+总线；中文路径；standalone；known-issues 注入缺陷。测试为**只读**，不修改 `artifacts/ui005/test-projects`。
