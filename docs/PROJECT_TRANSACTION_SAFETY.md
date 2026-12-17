# 安全修改事务（WP5）

> 实现：`src-tauri/src/p1_tx.rs`（约 3,760 行）、`src-tauri/src/p1_export.rs`（导出目标策略）、`src/core/p1/bridge.ts`、`p1Store.ts`、`src/pages/WorkflowPage.tsx`（修改事务标签）
> 测试：Rust `p1_tx::tests::*` 18 项（`cargo test --lib` 共 28 项通过）+ 桌面 E2E 三阶段（normal / crash / recover）
> **默认只修改测试副本（工作副本）；原始工程只读，P1 从不写入原始工程。**

## 1. 设计目标与原则

| 要求 | 实现 |
|---|---|
| 默认对测试副本执行，原始工程只读 | “创建工作副本”：将源工程复制到 `%APPDATA%\com.openpcb.ai\p1_workspaces\<id>\project\`；所有 plan/commit/undo/redo/recover 只在该副本内操作；源工程仅被读取（复制） |
| 修改前快照 | `plan` 时把目标文件原始字节保存到 `snapshots/<txId>/before/<rel>`；提交成功后再保存 `after/<rel>`（用于重做） |
| 结构化操作 | 4 类局部编辑：`pcb_set_property`、`sch_set_property`、`sch_set_dnp`、`sch_set_in_bom`（UI 另有 `sync_value` 组合 = PCB + 原理图两个操作，同一事务） |
| 差异预览 | `plan` 返回每文件 `diff`（unified 风格，前后 3 行上下文）、`sha256_before/after`、字节数、`edits`；UI 展示待提交文件/差异/哈希；计划阶段**不写工程文件** |
| 事务记录 | 每个事务一个日志 `tx/<txId>.json`：状态机、操作、文件哈希、undo/redo 次数、错误、recovered 标记 |
| SHA-256 前后校验 | 提交前校验当前哈希 = 计划基准；写入后校验 = 计划 after 哈希；撤销后校验 = before；重做后 = after；恢复后 = before |
| 冲突检测 | 计划/提交/撤销/重做前都重新计算当前文件哈希；外部改动 → `Err` 含“冲突”，不覆盖外部修改 |
| 原子写入 | 同目录临时文件 + rename；写后校验 SHA-256；多文件事务逐文件写入，任一步失败/中断不会报告成功 |
| 撤销/重做 | 基于 before/after 快照 + 哈希校验；仅 `committed` 可撤销，仅 `undone` 可重做 |
| 取消 | `planned` 取消：删除快照、标记 cancelled、无文件写入；`committing`/`failed`/`undoing` 取消：先从 before 快照回滚并校验 |
| 异常中断恢复 | 启动时/进入事务页读取日志；`planned`/`committing`/`undoing`/`failed` 视为未完成：`p1_tx_recover` 从 before 快照回滚并校验，标记 `recovered`；有未完成事务时禁止新的 plan/commit/undo/redo |
| 路径安全 | 工作副本 `workspace_id` 白名单（`[A-Za-z0-9._-]`）；操作 `file` 必须为工作副本内已跟踪相对路径（拒 `..`/绝对/盘符/冒号/NUL/符号链接越界）；导出禁止写入工程/工作副本目录 |
| 不绕过事务层 | 真实工程文件没有其他写入口：OpenPCB 无真实工程编辑器；AI 助手为 Demo 提案模拟，不调用事务写命令；导出命令只写白名单导出目录；工作副本打开经 `kicad_open_path` 的 workspace 白名单（只读查看），不允许从别处写入 |

## 2. 存储布局（应用数据目录）

```
%APPDATA%\com.openpcb.ai\p1_workspaces\
  <workspaceId>\                # 例: ecc83-553ae29b（项目名净化 + 8 位随机 hex）
    meta.json                   # WorkspaceInfo 字段 + current_hashes（当前跟踪哈希）
    project/                    # 完整副本（只复制常规文件；跳过隐藏/.git/node_modules/符号链接；上限 4000 文件 / 256MB，超限报错不截断）
    snapshots/<txId>/before/<rel>   # 修改前字节
    snapshots/<txId>/after/<rel>    # 提交后的字节（用于重做）
    tx/<txId>.json              # 事务日志（TxRecord）
```
- 工作副本创建上限：≤4000 文件、≤256 MB；至少含一个 `.kicad_pcb` 或 `.kicad_sch`；源路径必须为存在的绝对目录；**不修改源文件（也不改其 mtime）**。
- 工作副本文件总数/大小记录于 `WorkspaceInfo`；`files[].sha256` 是创建时快照，`meta.current_hashes` 是实时跟踪。
- 工作副本在 UI“已有工作副本”列表可重新选择/打开；应用重启后 `initP1` 自动选择最新工作副本并加载事务日志以检测未完成事务。
- 清理：目前无“删除工作副本”UI；可由用户手动删除 `%APPDATA%\com.openpcb.ai\p1_workspaces\` 下目录（测试中按需清理）。不自动清理/不静默丢弃事务。

## 3. 结构化操作（`TxOperation`）

```jsonc
{ "kind": "pcb_set_property" | "sch_set_property" | "sch_set_dnp" | "sch_set_in_bom",
  "file": "<工作副本内相对路径>", "reference": "R1",
  "property": "Value",   // 属性类操作；缺省/空 → "Value"
  "value": "2.2K" }
```
- 查找：字符串/转义/注释感知的 S 表达式扫描；仅接受**顶层** `(footprint …)`（`.kicad_pcb`）或顶层 `(symbol …)`（`.kicad_sch`，避开 `lib_symbols` 内的库符号）；匹配 `(property "Reference" "<ref>")`；0 个 → 报错；多个 → 报错（重复位号拒绝）。
- `*_set_property`：只修改该块中**已存在**的属性值，不新增字段；对含引号/反斜杠的新值正确转义；无变化允许（no-op：before==after，diff 仅头）。
- `sch_set_dnp` / `sch_set_in_bom`：仅接受 `yes`/`no`，替换块内 `(dnp …)` / `(in_bom …)`；缺失则报错。
- 多操作（如 `sync_value`）：同一事务内对多个文件逐一应用；任一操作失败 → 整个 plan 失败（不写任何文件）；提交时按序原子写，模拟中断可在写第一个文件后停止。
- 不支持：重命名位号跨文件同步、增删器件、布局/走线编辑、任意文本替换——MVP 只做可验证的局部结构化编辑（见 `P1_001_LIMITATIONS.md`）。

## 4. 状态机

```
planned ──commit──▶ committing ──成功──▶ committed ──undo──▶ undoing ──成功──▶ undone ──redo──▶ committing ──▶ committed
   │                    │ 失败/中断             │                                    │
   └─cancel──▶ cancelled └──────────────▶ failed / committing（未完成，可 recover/cancel）
                                                             └─recover──▶ recovered（终态；不可再 undo/redo/cancel/commit）
```
- `committed`：文件已写 + after 快照 + `meta.current_hashes` 更新 + 日志更新。
- `committing`/`undoing`/`failed`：不完整；`recover` 恢复 before 字节并校验；快照缺失/损坏且文件不在 before 哈希 → 保持未完成、`ok:false`，允许稍后重试（不谎报 recovered）。
- `planned` 的 recover：标记 `recovered`，不改文件（`files_restored: []`）；防止把外部修改回滚。
- `cancelled`：普通取消（计划阶段无文件写入）或中断后取消（先恢复 before）。
- **未完成事务存在时**（`committing`/`undoing`/`failed`）：`plan`/`commit`/`undo`/`redo` 被拒绝并提示先运行恢复；`recover`/`cancel`/读取仍允许，避免新提交被旧事务回滚。
- 日志排序：`created_at` 倒序，其次 `tx_id`（含毫秒 + 计数器），新事务在前。

## 5. 命令与 JSON 契约（Tauri）

> 注意：P1 事务与导出命令使用 snake_case 参数名（`#[tauri::command(rename_all = "snake_case")]` 或单字参数）。前端 `src/core/p1/bridge.ts` 已按此调用。

| 命令 | 参数 | 返回 |
|---|---|---|
| `p1_workspace_create` | `{source_root}` | `WorkspaceInfo {workspace_id, root, source_root, created_at, file_count, total_bytes, files:[{path,size,sha256}]}` |
| `p1_workspace_list` | — | `WorkspaceInfo[]` |
| `p1_tx_plan` | `{workspace_id, operations}` | `TxPlan {tx_id, workspace_id, created_at, base, files:[TxFileChange], summary}` |
| `p1_tx_commit` | `{workspace_id, tx_id}` | `TxRecord` |
| `p1_tx_undo` / `p1_tx_redo` / `p1_tx_cancel` | `{workspace_id, tx_id}` | `TxRecord` |
| `p1_tx_recover` | `{workspace_id}` | `RecoveryResult {checked, incomplete[], recovered:[{tx_id, files_restored[], ok, note}]}` |
| `p1_tx_list` | `{workspace_id}` | `TxRecord[]`（新→旧） |
| `p1_tx_get` | `{workspace_id, tx_id}` | `TxRecord` |
| `p1_capabilities` | — | 环境探测（见基线审计） |
| `p1_pick_export_dir` / `p1_pick_save_file` | — / `{default_name}` | 用户选择（原生对话框；本会话授权目标） |
| `p1_export_files` | `{dir, files:[{name,content}], subdir?}` | `{dir, files:[{name,path,bytes}]}` |
| `p1_write_export_file` | `{path, content}` | `{path, bytes}` |

`TxRecord`：`{tx_id, workspace_id, created_at, updated_at, state, operations, files, undo_count, redo_count, recovered, error}`；`TxFileChange`：`{file, sha256_before, sha256_after, bytes_before, bytes_after, diff, edits}`。
（`p1_workspace_create` 的 `root` 即 `...\project` 副本目录；源工程与元数据/快照不在 `kicad_open_path` 的 workspace 白名单内。）

## 6. 冲突检测与中断恢复

- **冲突**（实测）：提交 tx1（Value 2.2K）+ tx2（DNP yes）并重做后，外部向工作副本 `.kicad_pcb` 追加注释；随后 `p1_tx_plan` 拒绝并返回“冲突”错误，未生成计划；恢复文件后继续正常。Rust 单测还覆盖：计划后外部修改再 commit → 冲突；undo/redo 时外部改动 → 冲突；状态不符（对 undone 再 undo 等）→ 拒绝。
- **人为制造中断**（仅测试）：环境变量 `OPENPCB_P1_TEST_CRASH=1` 精确匹配时，`p1_tx_commit` 在写入日志 `committing` 并写完**第一个**目标文件后返回错误（`simulated interruption (test only) — run recovery`），不恢复、不更新 after/meta、日志保持 `committing`。仅测试环境启用；正常运行不设置。
- **跨重启恢复**（E2E 实测）：`crash` 阶段提交 3.3K 失败 → 文件留有 3.3K、日志 `committing`、UI 横幅；关闭应用后以正常环境重启 → `initP1` 自动读取工作副本列表与事务日志 → 检测到未完成事务；点击“恢复检测” → 从快照回滚（PCB 恢复 2.2K，哈希等于 tx1 after）、状态 `recovered`、横幅消失；第二次恢复为空操作。
- Rust 单测覆盖：`simulated_interruption_is_detected_and_recovered_idempotently`、`recovery_closes_an_abandoned_planned_tx_without_touching_files`、`recovery_restores_failed_and_undoing_transactions`、`cancel_interrupted_restores_files` 等。
- 说明：恢复是**用户触发/进入页面自动检测 + 点击恢复**；应用启动时不自动回滚，避免在用户未确认时改动文件。

## 7. 路径与越界安全（Rust 单测）

- 拒绝：无效 `workspace_id`、`tx_id`；相对路径 `..`、绝对路径、盘符/冒号、NUL、空/超长、符号链接越界；`file` 不在工作副本跟踪清单；引用不存在/重复；不存在的属性或 flag；`dnp/in_bom` 非 yes/no；空 operations。
- `is_workspace_project_path`：只允许 `<workspaces_root>/<valid id>/project/**`；源工程、`meta.json`、`snapshots/`、`tx/` 均不可经 `kicad_open_path` 打开。
- 导出目录策略（`p1_export.rs`）：只允许用户经对话框选择的目录（本会话）或 `OPENPCB_P1_EXPORT_ROOTS` 白名单（测试）；**拒绝写入当前打开的工程根、工作副本（含快照/日志）目录**；`name`/`subdir` 做安全字符与 `..` 校验；同目录临时文件 + rename。
- 导出写入被拒绝场景（单测）：`safe_names_reject_traversal_and_unsafe_chars`、`canonical_target_requires_existing_parent`。
- 符号链接：复制工作副本时跳过符号链接；文件解析 canonicalize 前缀校验；`is_workspace_project_path` 拒绝符号链接逃逸（单测在 OS 允许创建符号链接时断言）。

## 8. UI（修改事务标签）

- 政策横幅：原始工程只读、只改副本、AI 不能绕过事务、撤销/重做需哈希一致；测试模式说明。
- 工作副本区：创建/打开副本/刷新/清除选择/已有工作副本列表（可切换并打开）；显示副本路径、来源工程、文件数/大小、当前打开的是否为副本。
- 新建操作表单：操作类型（含“同步 Value（PCB + 原理图，多文件事务）”）、位号（来自真实映射）、目标文件（按类型/位号自动推断，可改）、属性名、新值；生成差异预览。
- 计划卡片：tx_id、摘要、每文件字节前后、SHA-256 before/after、完整 diff、提交/取消；提交前不写文件。
- 未完成事务横幅（含 tx id 列表）+“恢复检测”按钮；恢复结果提示。
- 事务记录：状态徽标、tx id、时间、undo/redo 次数、操作、文件哈希、diff、撤销/重做按钮（仅对应状态）、恢复标记/错误；按创建时间倒序。
- 错误（冲突/模拟中断/权限）与成功通知分开展示：提交失败时明确“文件可能处于部分写入状态，请恢复检测，不要当作成功”。

## 9. 验证结果

- `cargo test --lib`：**28 passed**（7 既有 + 18 事务 + 3 导出/能力探测）；`cargo check --all-targets` 无警告。
- 桌面 E2E（release 构建，三阶段）：
  - 在 `ecc83` 原始工程上“创建工作副本” → 副本位于 `%APPDATA%\com.openpcb.ai\p1_workspaces\ecc83-xxxx\project`、来源 = 原始 ecc83；原工程文件始终字节不变。
  - `sync_value`（R1 1.5K → 2.2K，2 文件）plan：diff/SHA/未写入；commit：2 文件写入 + 自动重载重分析显示 2.2K；原工程不变。
  - `sch_set_dnp`（R1 yes）commit：DNP=true、BOM dnpCount 反映；undo tx2 → DNP false（Value 2.2K 保持）；undo tx1 → Value 1.5K 且副本字节 = 原工程；redo tx1+tx2 → 回到 2.2K + DNP yes。
  - 外部改动冲突检测（见 §6）。
  - `OPENPCB_P1_TEST_CRASH=1` 提交 → 部分写入 + committing + 错误提示；重启后自动检测 → 恢复 → 状态 recovered、值回 2.2K、哈希等于 tx1 after。
  - 关闭并重开原始 ecc83 → R1 1.5K / DNP false（事务只影响副本）。
  - 原始数据树 SHA-256 在 E2E 前后不变。
  - 具体 tx id、记录与计数见 `artifacts/p1_001/e2e-report.json`（`data.tx`、`data.crash`、`data.recover`；报告三阶段合并）。

## 10. 已知限制

1. **MVP 编辑范围有限**（属性/DNP/in_bom；非完整 KiCad 编辑器）；不支持增删器件、改连线、移动封装、任意文本编辑。
2. 位号/单元匹配依赖位号唯一；重复位号会拒绝操作（安全优先）。多单元符号的 DNP/in_bom 修改需指定目标符号块；`sync_value` 仅改 PCB + 原理图对应块，不动其他副本/多单元。
3. 工作副本会累积占空间；无删除/压缩 UI；测试后会清理 `p1_workspaces`（真实用户数据不自动删除）。
4. 日志/快照无加密/签名；依赖本机用户目录权限与 SHA-256 完整性；非恶意攻击者模型。
5. 并发：同一工作副本同一时间由一个应用实例操作（无跨进程锁）；外部同时编辑通过哈希冲突检测，但不会自动合并。
6. 恢复为手动/进入页面触发；不自动在启动时改写；`planned` 恢复不回滚文件（本就未写）。
7. 断点仅通过测试钩子（写第一个文件后中断）模拟；真实断电/进程被杀无法在测试环境复现，但共用同一 journal/恢复代码路径。
8. 原始工程只读由事务层与工作副本机制保证；用户手动在外部编辑原始工程不在控制范围内。
9. 不替代版本控制/备份；事务日志不是 Git 提交历史。未做 Git 操作。
