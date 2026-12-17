# BOM 生成与 CSV 导出（WP2）

> 实现：`src/core/p1/bom.ts`、`src/core/p1/p1Store.ts`、`src/pages/WorkflowPage.tsx`（BOM 标签）；测试：`src/test/p1Bom.test.ts`（7 项）+ E2E
> 来源：**OpenPCB 解析** `.kicad_pcb` + `.kicad_sch` 的保存数据。无 KiCad 官方 BOM（本机无 `kicad-cli`）。

## 1. 规则

- **数据来源**：映射后的器件（`buildComponentMapping`）：PCB 封装 Value/Footprint/property + 原理图符号 Value/Footprint/Description/Datasheet 等；`value = PCB Value || 原理图 Value`，`footprint = PCB 库ID || 原理图 Footprint`。
- **不编造**：不生成制造商、料号（MPN）、价格、库存、交期、替代料；缺失字段保持为空并在诊断列标记。CSV 列固定为：
  `Reference, Value, Footprint, Quantity, DNP, ExcludeFromBOM, Description, Datasheet, Category, Source`（无 Manufacturer/MPN/Price/Stock 列）。
- **分组**：`Value + Footprint + DNP + ExcludeFromBOM` 相同者归为一组；组内 `Reference` 自然排序（R1, R2, R10…），`Quantity` = 组内器件数；`Reference` 导出为 `R1, R2`。
- **DNP**：原理图 `(dnp yes)` 或 PCB 封装 attr 含 `dnp`；BOM 行 `DNP=yes`，默认包含但标记（UI 可关闭“包含 DNP”）。
- **Exclude from BOM**：原理图 `(in_bom no)` 或 PCB attr 含 `exclude_from_bom`；**默认不纳入导出**（UI 可勾选“包含 Exclude from BOM”），`ExcludeFromBOM=yes`。
- **类别**：按位号前缀**派生**（R→Resistor、C→Capacitor、L→Inductor、D→Diode、LED→LED、Q/M/T→Transistor、U/IC→IC、J/P/CN/XP/XS→Connector、Y/X→Crystal、SW/K→Switch、TP→TestPoint、F→Fuse、H/MH→Mounting、其他→Other）；文档/UI 标明为派生分类，不冒充工程属性。
- **Description/Datasheet**：取原理图/PCB 保存的 `Description`/`Datasheet` property（可能为空）；同组不同 Description 时保留首个并给出警告；不自动生成。
- **Source**：`PCB`、`SCH` 或 `PCB+SCH`（该组器件是否有对应 PCB/原理图来源；同组混合时 OR，但映射缺失按组内引用单独记录在诊断列——见下）。
- **映射缺口**：若组内某个 `ref` 仅 PCB 或仅原理图，组级 `missing` 会标记 `no-schematic` / `no-pcb`；`noSchematicRefs`/`noPcbRefs` 保留具体位号（例如 complex 中部分 PCB-only 器件与已匹配器件同组，仍可追踪）。
- **其他诊断 code**：`missing-value`、`missing-footprint`（Value/Footprint 为空）；缺失字段在 BOM 表的“诊断”列显示，空值不填充。
- **筛选**：搜索（位号/Value/封装/描述/数据手册/类别）、类别下拉、包含 DNP、包含 Exclude from BOM；筛选同时作用于预览与导出（导出当前筛选结果）。
- **字段选择**：Reference 固定，其余 9 列可勾选；影响 CSV 预览与导出。
- **CSV 格式**：UTF-8 带 BOM（便于 Excel 正确显示中文），CRLF 行尾，RFC 4180 转义（含逗号/引号/换行/中文的字段加引号，`"`→`""`）；末尾换行。`parseCsv` 测试回读一致。
- **写盘位置**：仅通过 Rust `p1_pick_save_file` 原生“另存为”对话框选择位置，或（自动化测试）`OPENPCB_P1_EXPORT_ROOTS` 白名单；目标路径不能位于当前打开的工程目录 / 工作副本 / 事务目录内（Rust 强化校验）。**不会写入或覆盖原始工程**。导出结果在 UI 显示路径、行数、字节数；E2E 读回校验。

## 2. 真实工程结果

| 工程 | 器件 | 默认纳入 | 分组 | Exclude from BOM | 备注 |
|---|---|---|---|---|---|
| `ecc83` | 15 | **11**（10 组） | 10 | **4**（P5、P6、P7、P8，原理图 `in_bom no`） | 勾选“包含 Exclude” → 11 组 / 15 个；CSV 10 行 + 表头，共 11 个位号 |
| `kit-dev-coldfire-xilinx_5213` | 160 | 160 | 少于 160（按 Value+Footprint 合并） | 0 | 160 个位号全部出现在 CSV 中；无缺失字段；所有非空字段可在源器件属性中找到（不编造） |
| `complex_hierarchy` | 68 | 68 | 少于 68 | 0 | 29 个 PCB-only 器件随同组一起出现，`no-schematic` 按引用标记；`C301` 等可追踪 |
| `known-issues`（派生夹具） | 15 | 15 | — | 0 | C2 仅原理图 → `no-pcb`；C1 的 PCB Value 为 22uF（原理图 10uF）→ BOM 显示 22uF，同时检查报 Value 不一致 |

**DNP 验证**：ecc83/kit/complex 原工程无 `dnp yes`；DNP 逻辑由合成测试（`R4 dnp:true` → 默认包含并标记；`includeDnp:false` 时排除）与事务 E2E 覆盖（把 R1 设为 DNP → `mapping.dnp=true`、`bom.dnpCount ≥ 1`；撤销后恢复）。Exclude from BOM 由 ecc83 真实数据 + 合成测试覆盖。

**缺失字段验证**：合成 `C1`（Value 空）→ `missing-value`，Description/Datasheet 为空字符串；`X1`（无 PCB）→ `no-pcb`；`ecc83`/`kit` 的缺失字段计数为 0。全部字段为空时不会生成任何内容或占位料号。

## 3. 测试

`src/test/p1Bom.test.ts`：
1. 合成分组/数量/DNP/Exclude/缺失值/CSV 列禁用（无 Manufacturer/MPN/Price/Stock）与 BOM 关键列。
2. 派生类别（R/C/LED/U/CN/X/SW/TP/Other，`derived=true`）。
3. CSV 转义与回读（逗号、引号、换行、中文、URL）、列选择。
4. ecc83：15 器件、11 纳入 / 4 排除（P5–P8）、10 组、CSV 10 数据行、位号完整一致、缺失字段 0、值/封装与映射一致。
5. kit：160 器件全部出现、数量一致、CSV 回读 160、所有非空字段可在源数据找到（不编造）、无缺失字段。
6. complex：68 器件、29 个 `noSchematicRefs`（含 C301）与 `no-schematic` 标记、分组无重复位号。
7. known-issues：C2 `no-pcb`、C1 BOM 显示 22uF 且检查同时报不一致。

E2E（`scripts/p1-e2e.mjs`）在桌面 release 构建上执行真实 UI 操作 + 导出写盘：默认 10 组 / 11 个、切换 Exclude → 11 组 / 15 个、类别筛选 Capacitor → 2 组、CSV 写入 `artifacts/p1_001/exports/e2e/BOM-ecc83.csv`（UTF-8 BOM/CRLF/11 行）并校验字节数/行数/DOM 结果。

## 4. 限制

- 仅从保存的 property 读取；如果工程本身没有 Description/Datasheet/MPN，不会补全。
- 同组混合“已匹配 + 仅 PCB/仅原理图”器件时，BOM 行按 Value+Footprint 合并，映射缺口需看诊断列/检查页（`noSchematicRefs` 等）而不能只看 Source 列。
- DNP/Exclude 逻辑基于原理图符号标志与 PCB attr；若旧格式工程没有这些字段则视为未设置（不猜测）。
- 未做 BOM 版本对比/变更审批/ERP 集成；不导出 XLSX/JSON（仅 CSV）。
- 未调用 KiCad 官方 BOM 生成器；如未来可用 `kicad-cli sch export bom`，可作为独立对照。

## 5. API

```ts
buildBom(mapping, { includeDnp?, includeExcluded? }): BomBuild
bomToCsv(rows, columns?): string          // 返回含 BOM 的完整文本
parseCsv(text): string[][]                // RFC4180 回读（测试/验证）
deriveCategory(ref): { category, derived: true }
BOM_COLUMNS: Array<{key,label}>
```

`BomBuild`：`rows`（筛选后，用于预览/导出）、`allRows`、`componentCount`、`includedCount`、`excludedCount`、`dnpCount`、`groupCount`、`missingFieldCount`、`categories`、`warnings`、`options`、`source`。
