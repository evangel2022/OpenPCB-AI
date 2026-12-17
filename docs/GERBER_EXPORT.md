# Gerber / 钻孔导出（WP4）— OpenPCB Preview

> 实现：`src/core/p1/gerber.ts`（导出 + 交叉校验）、`gerberVerify.ts`（独立文本解析/校验）、`src-tauri/src/p1_export.rs`（导出目标策略/写盘）、`src/pages/WorkflowPage.tsx`（Gerber/钻孔标签）；测试：`src/test/p1Gerber.test.ts`（30 项）+ Rust 导出策略单测 3 项 + 桌面 E2E
> **定位：OpenPCB Preview（预览导出），不是 KiCad 官方输出、未经 CAM 签核、不可直接投产。**

## 1. 先探测官方能力（再决定实现）

| 可能路径 | 探测结果 | 是否采用 |
|---|---|---|
| KiCad CLI（`kicad-cli pcb export gerbers / drill`） | **不存在**（未安装；`p1_capabilities.kicad_cli.available=false`） | 否（未调用、未安装） |
| KiCad WebView 2.0.5 SDK 导出 API | 核查公开 API 文档与 SDK 字符串：**只有 Gerber/Excellon 解析与制造视图渲染**，未发现导出接口（`export_supported=false`, `gerber_parse_supported=true`） | 否（用于**独立解析验证**，见 §5） |
| KiCad 数据模型/可复用许可实现 | 可用数据：`.kicad_pcb` 已保存的焊盘/走线/过孔/铺铜/图形；无 KiCad 源代码/CLI 可用；未引入任何第三方导出器 | 以 OpenPCB 自有实现为预览导出器 |
| OpenPCB Preview 自有导出器 | RS-274X + Excellon 格式标准明确；本实现可逐项与源模型交叉校验 + 独立解析器 + KiCad WebView 解析验证 | **采用（受控预览）**；由于无法获得官方/签核，明确限制与标注 |

**为什么是“预览”而不是“制造文件”**：缺少官方对照与 CAM 签核；丝印文字不导出；阻焊外扩/过孔盖油为假设；铺铜用已保存填充不重灌；特殊焊盘有近似。故所有输出标注 `certified:false` + notice，UI 红色横幅“不可直接用于投产”，要求用户在 KiCad/CAM 独立复核。

## 2. 层映射与文件命名

默认全部层；`options.layers` 可指定子集（`'drill'` 选两个钻孔文件；`'drill PTH'`/`'drill NPTH'` 单独选；未知层→警告并忽略）。文件名前缀 = `jobName` 净化（默认 `openpcb-preview`；UI 用工程名净化，如 `ecc83-pp`、`kit-dev-coldfire-xilinx_5213`）。输出顺序固定：铜层（F.Cu, In1..InN, B.Cu）→ F.Mask → B.Mask → F.SilkS → B.SilkS → Edge.Cuts → PTH → NPTH → manifest。

| 层/类型 | 文件示例 | 内容 | 来源 |
|---|---|---|---|
| F.Cu / In1.Cu / In2.Cu / B.Cu | `<prefix>-F_Cu.gbr` … | 走线（线段+弧走线）、过孔（贯穿铜层的 C flash）、焊盘（circle/rect→flash；roundrect/oval/旋转rect→G36/G37 区域）、已保存铺铜多边形 | `.kicad_pcb` 保存数据 |
| F.Mask / B.Mask | `<prefix>-F_Mask.gbr` | 焊盘开窗（外扩 `maskExpansionMm`，默认 **0.05mm**）；SMD 本面，TH/NPTH 两面；**过孔盖油**（无开窗）；按焊盘 layers 的 `*.Mask`/本面 Mask 判定 | 假设 + 焊盘 |
| F.SilkS / B.SilkS | `<prefix>-F_SilkS.gbr` | 封装与板级丝印**图形**（线/矩形/圆/弧/多边形），宽度 `max(0.12, 原宽)`；**不导出文字**（不伪造字体） | 图形数据 |
| Edge.Cuts | `<prefix>-Edge_Cuts.gbr` | 板框图形，0.1 mm 线宽（弧用原生 G02/G03；填充圆用 96 边形区域以保持包围盒） | Edge.Cuts |
| PTH | `<prefix>-PTH.drl` | 过孔 + `thru_hole` 通孔焊盘（按钻孔直径分工具） | 过孔/焊盘 |
| NPTH | `<prefix>-NPTH.drl` | `np_thru_hole` 焊盘 | 焊盘 |
| manifest | `manifest.json` | 工具、`certified:false`、notice、generatedAt、坐标约定、层/文件、钻孔、统计、选项、限制、包围盒 | 导出元数据 |

- 空 PTH/NPTH 仍输出合法最小文件（0 hits）。
- 文件字节数 = UTF-8 长度（全部 ASCII）。

## 3. 格式细节

### 3.1 Gerber（RS-274X）
- 头部：`G04` 注释（OpenPCB Preview / 非签核）、`%FSLAX46Y46*%`（4 整数 6 小数，单位 1e-6 mm，前导零省略、绝对坐标）、`%MOMM*%`、`%LPD*%`、`G01*`、`G75*`；光圈 `%ADDnnC/R/O,…*%`；结束 `M02*`。
- **坐标约定：Y = −pcbY**（KiCad 绘图惯例；板顶（PCB y 小）在 Gerber 中 Y 更高；原点为 PCB 文件原点，未做板框归零）。同一约定用于 Excellon 与所有校验。
- 焊盘：circle→C flash；rect 且旋转 0/90/180/270→R flash（90/270 交换宽高）；任意角度 rect、roundrect（rratio×min(w,h)+外扩，四分之一圆分 4 段近似）、oval/obround→**G36/G37 区域**（w==h 的 oval 用 C flash）；trapezoid/custom/未知→旋转外接矩形区域 + 聚合警告。
- **区域闭合**：每个 G36 区域在 G37 前**显式写回起点 D01**（独立 KiCad WebView 解析器要求；见 §5）。
- 铜层归属：`*.Cu` 或精确层；SMD 在其面；TH 在所有铜层；NPTH 不进铜层。过孔按 `via.layers` 的最外铜层跨度在每层生成 C flash（空/未知回退 F.Cu/B.Cu）。
- 铺铜：仅已保存 `filled_polygon`，输出到 fill.layer 的 LPD 区域；**不重建孔洞/极性/孤岛/不重灌**；0 填充的 zone 警告。
- 丝印：`fp_*` 与 `gr_*` 图形；弧 → 原生 G75/G02/G03（含 I/J）；未填充圆 → 两段 180° 弧；填充圆（非板框）→ C flash；填充多边形 → 区域；零长度图形跳过并警告；**文字永不导出**（`includeSilkscreenText:true` 仅改警告措辞，不伪造字体；KiCad 9 Reference/Value property 文本不在图形数据中，未计入“omitted”计数，另有固定警告说明）。
- 铜文字：默认不导出并计数警告；`copperText:true` 时用内置 4×6 单线近似字体（大写、块中心锚点、0.15×size 粗细）输出并明确警告为近似（唯一会输出的文字）。
- 板框包围盒校验：输出 `Edge.Cuts` 的 Y 变换包围盒 vs `pcb.boardBBox` 映射（容差 0.01mm）；含弧外扩的边界用完整几何期望（测试覆盖 270° 弧）。

### 3.2 Excellon（钻孔）
- 头部：`M48`、`;` 注释（Preview/非签核）、`;FORMAT={-:-/ absolute / metric / decimal}`（显式声明小数坐标；KiCad 风格；SDK 对整数毫米孔位必需）、`FMAT,2`、`METRIC,TZ`、`;TYPE=PLATED|NON_PLATED`、`T1C<diam>` …（按直径升序，同直径合并工具）、`%`、`G90`、`G05`、`T1..Tn`、十进制 mm 坐标（`X…Y-…`；Y=−pcbY）、`T0`、`M30`。
- PTH hits = 过孔 + `thru_hole` 焊盘；NPTH hits = `np_thru_hole` 焊盘；按工具分组、工具内按 x,y 排序。
- 仅圆孔（椭圆钻孔取最大直径近似，见限制）；无槽孔/背钻/盲埋孔特殊处理。

## 4. 校验（自动执行并返回 `validation`）

`exportGerberSet` 返回 `validation: {ok, checks[], issues[]}`；`ok` 仅当全部检查通过且无 issues；警告不导致失败。检查项：
- `manifest-json`（可解析、层/文件/统计自洽）、`certification-label`（certified=false/notice）、`files`（唯一、非空、字节数、manifest 存在）。
- 每个 Gerber：`gerber:<layer>`（RS-274X 头、FS/MO、光圈定义/使用、D01/D02/D03、G36/G37 平衡、≥3 顶点、**区域闭合**、弧端点、`%` 平衡、M02 最后、未知命令、解析统计/边界）；每个 Excellon：`excellon:PTH|NPTH`（M48/%/METRIC/FMAT、定义=使用工具、hits、边界、M30）。
- 跨模型计数：`items:<layer>`（解析到的图元数 = 模型期望）、`copper-counts:<layer>`（draws=tracks+arcTracks+text；flashes=vias+圆形/正交矩形焊盘；regions=其他焊盘+铺铜填充）、`mask-counts`（仅开窗、无过孔）、`silk-counts`（排除文字）、`outline-counts`、`outline-bbox`、`drill-counts`（PTH=vias+thru_hole、NPTH=np_thru_hole，含分项消息）、`drill-tools`（工具直径排序 + 每工具 hits）。
- 未选层跳过相应检查（记 “skipped”，ok）。

## 5. 独立验证（不止是自证）

1. **独立结构解析器** `gerberVerify.ts`：从输出文本重新解析（不读模型中间结构），校验格式/区域闭合/光圈/边界/工具表/命中数；`validateGerber`/`validateExcellon` 可单独调用；30 项测试含合成板/真实板/负例。
2. **与源模型逐项交叉**：每层 draws/flashes/regions 计数、丝印图元数、钻孔 hits/工具、板框 bbox（见 §4）——计数与模型期望不一致即失败。
3. **KiCad WebView 2.0.5 独立解析**（第三方解析器；E2E 内执行）：`loadFiles([{path, source}…])` → `setView('manufacturing')`，对 ecc83（10 文件）与 kit（4 层 12 文件）导出的 `.gbr/.drl` 实际加载。**该解析器发现了本实现早期的一个真实缺陷：G36 区域未显式闭合（“Gerber region contour is not closed”）**；随后又暴露 **Excellon 整数毫米坐标歧义**（缺 `;FORMAT=…/decimal` 声明）。均已修复（区域末尾写回起点 D01；加入 `;FORMAT={-:-/ absolute / metric / decimal}`），独立校验器加入闭合检查，重跑 30 项测试与 E2E 通过。**最终 E2E 结果：ecc83（10 文件）与 kit（12 文件、4 层）均加载成功（`view=true`；SDK 返回图层数 9 / 11；耗时 ~1.84 s / ~2.00 s，含 1.8 s 渲染等待）**；截图 `13-p1-export-kicad-webview-cam*.png`；原始结果见 `artifacts/p1_001/e2e-report.json` 的 `sdkCam`。
4. **测试覆盖**：真实 ecc83（2 层、TH、铺铜）、complex（2 层、166 zones、弧丝印）、kit（4 层、SMD+TH、roundrect/oval、过孔、3 zones、fp_poly/arc、丝印 872 图元）、合成板（圆/矩形/圆角/椭圆/旋转/梯形焊盘、过孔、板框、层选择、无 Edge.Cuts 回退、270° 弧）、确定性（同 generatedAt 内容逐字节相同；gbr/drl 无时间戳）、Y 约定、层子集、`copperText` 等。
- 注意：KiCad WebView 解析成功 ≠ 制造签核；无 gerbv/CAM/DFM 验证。

## 6. 真实工程导出结果（release 构建实测，`generatedAt` 除外内容确定）

| 工程 | 文件数 | 总字节 | 铜层 | PTH hits | NPTH | 警告 |
|---|---|---|---|---|---|---|
| `ecc83` | 10 | **77,213**（E2E 最终构建实测） | 2（F.Cu/B.Cu） | **33**（0 过孔 + 33 TH；工具 0.8×10、1×2、1.02×9、1.5×8、3.2×4） | 0 | 1（KiCad 9 property 文字未导出说明） |
| `complex_hierarchy` | 10 | **443,260**（perf 最终构建实测） | 2 | **165**（7 工具） | 0 | 3（property 文字、2 个铜文字、9 个 F.SilkS 文字省略） |
| `kit-dev-coldfire-xilinx_5213` | 12 | **2,160,822**（E2E/perf 最终构建实测） | **4（F.Cu/In1/In2/B.Cu）** | **526**（253 过孔 + 273 TH；11 工具 0.4…4.2） | 0 | 3（property 文字、2 个零长度丝印、5 个铜文字） |

- kit 每层铜图元（draws/flashes/regions）：F.Cu 2581（1531/544/506）、In1 1001（470/524/7）、In2 659（132/524/3）、B.Cu 1371（802/524/45）；F.Mask 793、B.Mask 301；F.SilkS 872（864 draws，14 个 G02/G03=2 弧+6 圆×2，8 regions）、B.SilkS 28。
- 导出性能（纯 Node 26 导出）：ecc83 ~10ms、complex ~24ms、kit ~60ms（release 应用内 E2E/hook 计时见 `perf-report.json`）。
- 导出目录：`artifacts/p1_001/exports/e2e-ecc83/`、`e2e-kit/`、`perf/` 等（本地测试样例，不随产品分发）。

## 7. 导出目标安全（`p1_export.rs`）

- 仅允许：本会话通过“选择导出目录…”/“另存为…”对话框选中的目录/文件；或测试环境 `OPENPCB_P1_EXPORT_ROOTS` 白名单（分号分隔）。
- **拒绝写入**：当前打开的工程根目录、工作副本（`p1_workspaces` 整棵目录，含快照/日志）、任何不在白名单的目标。
- 子目录（如 `openpcb-preview-<job>`）与文件名做 `[A-Za-z0-9._-]` 校验、拒绝 `..`/隐藏名/绝对路径；临时文件+原子 rename；同目录可重导出（覆盖导出目录内同名文件）；不触碰源工程。
- UI 默认导出到用户选择目录下的 `openpcb-preview-<project>/` 子目录，避免与其它文件混杂；结果展示目录/文件数。
- E2E 使用白名单目录 `artifacts/p1_001/exports/` 实际写盘（`e2e-ecc83` 10 文件、`e2e-kit` 12 文件），并读回 manifest/文件校验；`exportTo` 未触发对话框以利自动化；原生对话框/选择器路径由 `p1_pick_export_dir`/`p1_pick_save_file` 提供（BOM E2E 使用白名单；UI 按钮调用原生对话框）。

## 8. 限制（摘要，完整见 `P1_001_LIMITATIONS.md`）

- 非 KiCad 官方、非制造签核、**不可直接投产**；无 CAM/DFM/gerbv 验证。
- 不导出丝印文字（KiCad 9 Reference/Value property 文本亦不在图形中）、装配/坐标/钢网/测试点/IPC-2581/ODB++；不含丝印裁剪/DFM。
- 阻焊 0.05mm 假设、过孔盖油；不读每封装 mask margin/阻焊桥；不重灌铺铜、不重建孔/极性。
- 特殊焊盘回退近似（警告）；椭圆钻孔近似；无槽孔/盲埋孔/背钻；无弧形走线实测（现有工程无）；坐标原点未归零。
- 校验是结构/计数/独立解析/KiCad WebView 解析级别，不是制造级验证。

## 9. API

```ts
// gerber.ts
exportGerberSet(pcb, { layers?, jobName?, maskExpansionMm?, includeSilkscreenText?, copperText?, generatedAt? }): GerberExportResult
availableLayers(pcb, jobName?): GerberLayerInfo[]
resolveCopperLayers(pcb): string[]
// gerberVerify.ts
validateGerber(content): GerberValidation
validateExcellon(content): ExcellonValidation
analyzeExcellon(content)
```
`GerberExportResult`：`files[] {name, content, kind, layer, bytes}`、`layers[]`、`drills {pthTools, npthTools, pthHits, npthHits}`、`stats {copperLayers, footprints, pads, tracks, vias, zones, outlineBBox, warnings}`、`warnings[]`、`certified:false`、`notice`、`validation {ok, checks[], issues[]}`、`jobName`。
`manifest.json` 额外含 `limitations[]`、`options`、格式串、`outline {sourceBBox, gerberBBox}`。
