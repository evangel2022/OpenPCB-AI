# OpenPCB AI — KiCad 工程 manifest 适配规范（DSH-OPENPCB-UI-005）

> 实现：`src/core/kicad/manifest.ts`（纯函数，无 React/Tauri 依赖）。
> 输入：Rust 目录扫描结果 `ScanResult` + 工程文本读取器 `readText(rel)`；
> 输出：`KicadProject`（含 KiCad WebView manifest、原理图层级、3D 模型清单、版本、诊断、耗时）。

## 1. 输入：`ScanResult`（来自 `src-tauri/src/kicad.rs`）

```jsonc
{
  "project_id": "<32 hex token>",
  "root": "E:\\...\\project",              // 规范化工程根目录（显示用，已去 \\?\ 前缀）
  "suggested_name": "ecc83-pp",
  "mode": "project" | "pro" | "file",
  "source_path": "E:\\...\\ecc83",         // 原始打开路径（目录或文件），用于重新加载/最近
  "selected_file": "ecc83-pp.kicad_pcb" | null,
  "server_base": "http://127.0.0.1:53123/p/<token>/",
  "files": [{ "path": "ecc83-pp.kicad_pcb", "size": 158878, "kind": "pcb" }, ...],
  "total_bytes": 602973,
  "truncated": false,
  "warnings": [], "errors": [],
  "scan_ms": 2.3
}
```

扫描收集的扩展名 → `kind`：

| 扩展名 | kind | 是否进入 manifest | 说明 |
|---|---|---|---|
| `.kicad_pro` | `pro` | 否 | 工程配置；仅用于工程名/版本/诊断 |
| `.kicad_pcb` | `pcb` | 是 | 图纸 |
| `.kicad_sch` | `sch` | 是 | 图纸（根页 + 子页） |
| `.kicad_sym` / `.kicad_wks` | `sym` / `wks` | 否 | 仅作为「资源」列出 |
| `.wrl` / `.glb` | `wrl` / `glb` | 是 | 3D 模型 |
| `.step` / `.stp` | `step` | 否 | 仅统计并告警「STEP 不解码」 |
| 其他 | — | 否 | 忽略 |

扫描限制：最多 4000 文件、深度 8、单文件 128 MB；跳过隐藏项（`.` 开头）、`node_modules`/`__pycache__`/`target` 与**所有符号链接**（不跟随）。

## 2. 工程识别

1. **工程配置**：`mode=pro` → 所选文件；否则优先目录内 `<dirName>.kicad_pro`，其次唯一 `.kicad_pro`，多个时取第一个并告警。解析 JSON 取 `meta.filename`、`meta.version`、`sheets`。无效 JSON → 告警并忽略元数据。
2. **工程名**：`meta.filename` 去扩展名 → 否则单文件 stem → 否则目录名。
3. **PCB**：`selected_file` 为 `.kicad_pcb` → 该文件；否则优先 `<projectName>.kicad_pcb` → `<dirName>.kicad_pcb` → 唯一/第一个；多个 PCB 告警；无 PCB → error「未找到 .kicad_pcb，无法显示 PCB 专业视图」。
4. **根原理图**：未被任何 `.kicad_sch` 的 `Sheetfile` 引用者；同名优先；无根候选（循环）→ 回退并告警；无原理图 → 告警。
5. **入口与初始视图**：所选为 `.kicad_sch` → `entry=该原理图`, `initialView=schematic`；否则 `entry=pcb ?? schematicRoot`，`initialView = pcb ? 'pcb' : 'schematic'`；无任何图纸 → error「未找到可渲染的 KiCad 图纸」。

### 2.1 原理图层级

- 解析每个 `.kicad_sch` 中的 `(sheet ...)` 块，读取 `(property "Sheetname" ...)` 与 `(property "Sheetfile" ...)`（字符串/注释感知的括号配对扫描，不误认 `sheet_instances`）。
- 子页目标解析：先按工程根相对路径，再按当前原理图所在目录相对路径；找不到 → `missing: true` 节点 + 告警「子页文件缺失：…」。
- 重复实例（同一子页被多次引用）：每个引用各建一个节点，保留各自 `Sheetname`（如 `ampli_ht_vertical` / `ampli_ht_horizontal`），`id` 唯一（`root:<file>>i:<target>`）。
- 循环引用检测（祖先集合）；深度上限 12；节点预算 400；超限告警。
- `sheetInstanceCount` = 树中除根节点外的节点数（重复实例分别计数）。
- 缺失链接不阻断原理图加载；引擎同时会在自身诊断中报告未解析子页。

## 3. KiCad WebView manifest

```ts
interface KicadManifest {
  entry: string;                               // PCB 或（单文件/原理图-only 时）所选/根原理图
  files: Array<{ path: string; url: string }>; // path=工程相对 POSIX 路径；url=http://127.0.0.1:<port>/p/<token>/<encoded path>
}
```

- **仅包含**：PCB（最多一个入口 + 其他 PCB 不会进入？——当前只包含选定的 `pcb`）、所有 `.kicad_sch`、所有安全路径的 `.wrl` / `.glb`。
- **不包含**：`.kicad_pro`、`.kicad_sym`、`.kicad_wks`、`.step/.stp`、任何其他文件（引擎的 manifest 校验只接受图纸与 `.wrl`/`.glb`）。
- `path` 安全规则（与引擎校验一致，双端校验）：非空、≤1000、无 `\`、无控制字符、无 `% ? # :`、分段非空且非 `.`/`..`。不安全的资源路径**不进入 manifest**并产生告警「跳过不安全的资源路径」。
- `url` 逐段 `encodeURIComponent`（中文、空格正确编码；`+` 等保留字安全）。
- `viewer.load(manifest对象)` 直接加载；不写 `project.json` 到磁盘。
- 加载前 UI 的本地工程状态由 `KicadProject` 提供；加载后计数来自引擎实际解析（`getParts/getNets/getLayers`）。

## 4. 3D 模型清单

对每个 footprint 的 `(model "rawPath" ...)`：记录 `reference`（`property "Reference"`，兼容旧 `fp_text reference`）、`rawPath`、格式、解析结果、状态。

解析规则（`resolveModelReference`）：

| `rawPath` 形态 | 解析 | 状态 |
|---|---|---|
| `${KIPRJMOD}/rel` 或 `$(KIPRJMOD)/rel` | 相对 PCB 所在目录解析 → 必须在 manifest 模型列表 | `present` / `missing` |
| `${KICADn_3DMODEL_DIR}/rest`、`$(KICADn_3DMODEL_DIR)/rest`、`${KISYS3DMOD}/rest` | 在 manifest 模型列表中按 `rest` 精确/后缀匹配（先精确，再大小写不敏感） | `present`（匹配到工程内模型）/ `missing`「外部 KiCad 3D 模型库未随工程提供」 |
| 绝对路径（`C:/…`、`/…`） | 拒绝读取 | `missing`「绝对路径模型不可访问」 |
| `../…` 越界 | 拒绝 | `missing` |
| 相对路径 | 相对 PCB 目录解析 | `present` / `missing` |
| 扩展名 `.step` / `.stp` | 识别但**不解码**；即使本地存在也不进入 manifest | `unsupported-step`「STEP 模型当前版本不解码（仅支持 WRL / GLB）；不会用错误模型替代」 |
| 其他扩展名 | — | `unsupported` |

- 清单按**引用次数**统计（一个模型被 4 个器件引用 → 4 条）；`modelSummary`：`total / present / missing / step / unsupported`。
- 告警：存在缺失引用 → 「有 N 个 3D 模型引用在本机未找到（占位物）」；存在 STEP → 「有 N 个 STEP 模型引用…不解码」。
- 3D 视图的实际加载数来自引擎 `getRenderStats()`：`loadedModelCount`（已加载模型数）/`componentCount`（器件数）。

## 5. 版本与诊断

- 读取 PCB / 根原理图顶部 `(version N)`；`.kicad_pro` 的 `meta.version`。
- `version > 20260101` → 告警「比已验证版本更新，可能无法完整渲染」；`version < 20200000` → 告警「较旧格式，部分特性可能不受支持」；`.kicad_pro` `meta.version > 3` → 提示。
- 诊断来源：`scan.warnings`（扫描）+ adapter 告警/错误 + 引擎 `ready` 事件 warnings（如未填充 zone、模型/STEP 提示、图纸解析提示）。
- 已知诊断类别：无 `.kicad_pro`、无原理图、无 PCB、多个 PCB、子页缺失、循环引用、无效 `.kicad_pro` JSON、不安全的资源路径、缺失/STEP/不支持模型、文件过大、格式版本、单独打开文件、根页识别回退、配置名与 PCB 名不匹配。

## 6. 示例（真实工程）

| 工程（本地测试数据） | 识别结果 |
|---|---|
| `ecc83`（KiCad 9 demo，2 层） | name `ecc83-pp`；PCB 15 器件 / 13 网络 / 2 铜层；根原理图 1 页（0 子页）；模型引用 11，`present=1`（`3d_shapes/ecc83.wrl`），`missing=10`（外部 `KICAD6_3DMODEL_DIR`）；3D `loadedModelCount=1` |
| `complex_hierarchy`（2 页，含重复子页） | name `complex_hierarchy`；68 器件 / 52 网络 / 2 铜层；根页 `complex_hierarchy.kicad_sch` + `ampli_ht.kicad_sch` ×2（`ampli_ht_vertical` / `ampli_ht_horizontal`）；模型 68 引用全部外部缺失；3D 为占位物 |
| `kit-dev-coldfire-xilinx_5213`（4 层） | 160 器件 / 278 网络 / **4 铜层**；根页 + 2 子页（`in_out_conn` / `xilinx`）；模型 160 引用：`present=6`（3 个本地 WRL，其中 `push_butt_4pads.wrl` ×4）、`missing=153`、`step=1`；3D `loadedModelCount=6` |
| `zh-中文 路径 工程`（中文目录+文件名派生） | name `复杂层级 工程`；PCB `复杂层级 板.kicad_pcb`；根页 `复杂层级 根.kicad_sch`；子页 `功放 子页.kicad_sch` ×2；manifest URL 百分号编码 |
| `missing-files`（删除子页派生） | 根页 2 个子页引用均 `missing: true`；告警「子页文件缺失：ampli_ht.kicad_sch」 |
| `standalone-pcb`（仅 PCB + WRL） | `mode=project`；告警无 `.kicad_pro`、无 `.kicad_sch`；PCB 正常渲染 |
| `standalone-sch`（仅 2 页原理图） | `pcb=null`；`initialView=schematic`；error 提示无 `.kicad_pcb`（不阻断原理图） |

## 7. 测试

`src/test/kicadManifest.test.ts`：
- 纯函数：路径规范化/安全校验/URL 编码、`Sheetfile` 解析（含括号/引号/`sheet_instances`）、模型引用解析、铜层计数、版本解析、模型解析（KIPRJMOD/外部/STEP/绝对路径/相对/未知格式）。
- 合成工程：层级（重复实例、缺失、循环）、单文件 PCB/原理图、`.kicad_pro` 选中、中文路径、非法资源路径、无效 JSON + 多 PCB + 新版本、无图纸错误、原理图-only。
- 真实 KiCad demo 集成：`ecc83` / `complex_hierarchy` / `kit-dev-coldfire-xilinx_5213` / `zh-中文 路径 工程` / `missing-files`。
