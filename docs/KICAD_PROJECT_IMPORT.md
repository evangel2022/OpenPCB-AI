# OpenPCB AI — 本地 KiCad 工程导入（DSH-OPENPCB-UI-005）

> 只读审阅功能：打开用户本机的 KiCad 工程（目录 / `.kicad_pro` / `.kicad_pcb` / `.kicad_sch`），
> 通过 Tauri 2 原生文件对话框选择，经本地 token 受限 HTTP 文件服务交给自托管 KiCad WebView 2.0.5
> 专业渲染（PCB 2D / 3D / 原理图），并显示工程结构、解析状态、3D 模型清单与诊断。
> **不修改任何工程文件，不下载资源，不上传数据，不运行 DRC/ERC/SPICE，不认证制造就绪。**

## 1. 用户流程

| 入口 | 位置 | 行为 |
|---|---|---|
| 文件菜单「文件」 | 顶栏左侧 `文件 ▾` | 打开 KiCad 工程（目录）/ 打开 KiCad 文件（`.kicad_pro` / `.kicad_pcb` / `.kicad_sch`）/ 重新加载 / 关闭工程 / 最近本地工程（最多 6 条）/ 清除最近记录 / 内置演示工程 |
| 专业视图工具栏 | `专业视图 (KiCad)` 标签页 | 打开工程 / 打开文件 / PCB 2D / 3D / 原理图 / 适配 / 重新加载 / 关闭工程（本地工程时） |
| 工程资源管理器（左栏） | 「本地 KiCad 工程」区 | 打开工程/文件按钮、工程树、重新加载/关闭、最近本地工程；未打开时为打开按钮 + 最近列表 |
| 工作台（Dashboard） | 页头「打开 KiCad 工程…」+ 右栏「本地 KiCad 工程」卡片 | 打开按钮、当前工程摘要（名称/目录/模式/PCB/根原理图/子页数/3D 模型/重新加载/关闭）、最近列表 + 清除 |
| 最近工程 | 菜单 / 左栏 / 工作台 / 专业视图未打开时的空态 | 点击即重新打开；路径失效时给出错误与「重新定位」提示 |

打开后的行为：

- 首次打开自动进入「专业视图 (KiCad)」标签页；`本地工程` 徽标替代 `内置演示工程` 徽标。
- 工程树：`工程` → `PCB 文件`（含 `3D` 快捷按钮）→ `原理图根页` → `子页…` → `资源`（3D 模型清单 + 工程文件）。
  **双击 PCB 节点**进入 PCB 2D 专业视图；**双击原理图/子页节点**进入对应原理图视图。
- 视图切换：PCB 2D / 3D / 原理图（原理图按根页打开；子页由工程树双击打开）。「适配」调用引擎 `fit()`。
- 侧栏：本地工程信息（名称、目录、打开方式、PCB、根原理图、子页实例、铜层、格式版本、打开耗时、视图加载/切换耗时、诊断计数）、渲染引擎、解析结果（当前文件、器件、网络、层）、3D 模型（清单 + 已加载数量）、诊断、能力边界。
- 关闭工程：释放工程令牌与文件服务访问，专业视图回退到**内置演示工程 (Demo)**；演示工作台、AI 悬浮助手、自绘 PCB/原理图/3D 编辑器保持原样。
- 重新加载：对同一源路径重新扫描 + 重新解析 + 重建 viewer（新令牌）；最近列表去重。
- 内置演示工程仍是默认启动页（Demo 标记不变）；本地工程只在本次会话内加载，**不写入演示状态**（开启本地工程不会重置工作台/演示数据）。

## 2. 打开方式与识别规则

| 选择 | Rust `mode` | 根目录 | 入口（`entry`） | 初始视图 | 提示 |
|---|---|---|---|---|---|
| 目录（原生文件夹对话框） | `project` | 所选目录 | 优先 `<projectName>.kicad_pcb`；否则目录内 PCB；无 PCB 时用根原理图 | PCB（无 PCB 时原理图） | 未找到 `.kicad_pro` / `.kicad_sch` / 多个 PCB / 多个 `.kicad_pro` 等 |
| `.kicad_pro` 文件 | `pro` | 文件所在目录 | 同上；工程名取 `meta.filename` | PCB（无 PCB 时原理图） | 与目录打开相同 |
| `.kicad_pcb` 文件 | `file` | 文件所在目录 | 所选 PCB | PCB | 「单独打开文件」提示；同目录仍可发现工程配置/原理图/模型 |
| `.kicad_sch` 文件 | `file` | 文件所在目录 | 所选原理图（初始视图=原理图） | 原理图 | 「单独打开文件」；若所选为子页，提示工程根页 |
| 其他文件 | — | — | 拒绝（对话框已过滤 + 后端校验） | — | `仅支持打开工程目录或 .kicad_pro / .kicad_pcb / .kicad_sch 文件` |

- `.kicad_pro` **不会**被当作图纸交给引擎：它只用于工程名/工程元数据；manifest 只包含图纸（`.kicad_pcb` / `.kicad_sch`）与 `.wrl`/`.glb` 模型。
- 自动发现工程配置/PCB/根页时，以 `.kicad_pro` 的 `meta.filename` 为工程名，按同名优先匹配；找到多个时给出明确 warning 并说明选择了哪一个。
- 根原理图 = 未被其他原理图 `Sheetfile` 引用的 `.kicad_sch`（同名优先）；若存在循环引用则告警并回退。
- 缺失关联文件（子页、PCB、`.kicad_pro`）均作为诊断显示，不静默忽略。

## 3. 架构

```
React（app/）
  LocalProject.tsx        工程树 / 工作台卡片 / 最近列表（展示 + 导航）
  FileMenu.tsx            顶栏「文件」菜单
  Explorer.tsx            左栏：本地工程区 + 演示工程区（Demo）
  TopBar.tsx              本地工程 chip
  KiCadViewPage.tsx       专业视图（演示 / 本地双模式、视图切换、3D 统计、诊断、耗时）
        │ useKicadState()
core/kicad/
  types.ts                数据结构（KicadProject / Manifest / 模型清单 / 指标）
  manifest.ts             纯函数 manifest 适配层（工程识别、层级、模型、版本、诊断、路径安全）
  bridge.ts               Tauri 命令薄封装（浏览器预览给出明确“仅桌面版”错误）
  projectStore.ts         独立外部 store（不写入 Demo store；导航请求；自动化钩子）
        │ invoke()
Tauri（src-tauri/src/）
  kicad.rs                kicad_pick_project / kicad_open_path / kicad_read_text /
                          kicad_close_project / kicad_recent_list / kicad_clear_recent / kicad_remove_recent
                          目录扫描、路径限制、token 受限 127.0.0.1 HTTP 只读文件服务、最近列表（仅路径）
  lib.rs                  注册 dialog 插件、KicadState、命令
KiCad WebView 2.0.5（public/kicad-webview，自托管）← 通过 http://127.0.0.1:<随机端口>/p/<token>/<path> 读取
```

**职责边界**

- React 只做展示与交互；不直接触碰文件系统。
- 工程识别/层级/模型解析全部在 `core/kicad/manifest.ts`（无 React、无 Tauri 依赖，可单测；已用 5 个真实/衍生 KiCad 工程验证）。
- Rust 只做：原生对话框、目录扫描、安全读取、只读文件服务、最近列表。**不解析 KiCad 语义**。
- 文件以 HTTP 提供是因为 KiCad WebView 2.0.5 的 manifest/file URL 校验只接受 HTTP(S)；`viewer.load(manifestObject)` 直接接收适配后的 manifest 对象（`{entry, files:[{path,url}]}`），无需落盘 `project.json`。

## 4. 工程生命周期

1. `kicad_pick_project(mode)` → 原生对话框 → 选择路径 → 扫描 → 新 token + 注册根 → 返回 `ScanResult`（含 `scan_ms`）。
   或 `kicad_open_path(path)`（最近列表 / E2E 测试白名单）→ 同流程。
2. 前端 `prefetchTexts`：有界读取 `.kicad_pro` / `.kicad_pcb` / `.kicad_sch`（≤96 个、≤96 MB；超限跳过并在 adapter 中告警）。
3. `buildKicadProject` 生成 `KicadProject`（manifest、层级、模型清单、版本、诊断、耗时）。
4. 更新 `projectStore`（phase=ready、nav=entry/initialView、recent 刷新）→ 激活 `专业视图` 标签页。
5. `KiCadViewPage` 以 `project.projectId` 为 key 重建 viewer → `viewer.load(project.manifest)` → `ready` 后读取 `getParts/getNets/getLayers` 并记录加载耗时。
6. 重新加载 = 步骤 1–5（同一源路径，新 token）；关闭 = 前端清空 + `kicad_close_project` 删除 token（文件服务立即 404）；最近列表保留。
7. 重开 = 最近列表点击 → `kicad_open_path`（后端只允许最近列表中已存在的路径）。

## 5. 3D 模型

- 从 `.kicad_pcb` 的 footprint `(model "...")` 解析引用（含参考号）；解析规则见 [KICAD_MANIFEST_SPEC.md](KICAD_MANIFEST_SPEC.md)。
- 仅 `.wrl`（含 `.vrml`）与 `.glb` 进入 manifest（引擎支持）；**`.step/.stp` 明确标记为「STEP 不解码」**，即使文件在工程内也不进入 manifest、不替换成占位/错误模型。
- 缺失的外部模型（`${KICAD*_3DMODEL_DIR}` 未随工程提供、绝对路径、工程内缺失）明确列为「缺失」，3D 视图中以引擎占位物显示；清单/侧栏/诊断均说明「占位物不代表真实器件模型」。
- 3D 视图中 `getRenderStats()` 的 `loadedModelCount / componentCount` 显示为「已加载模型」。实测：ecc83 → 1/15；kit → 6/160（3 个本地 WRL 被 6 个器件引用）。
- 不下载、不安装 KiCad Packages3D；不访问工程目录之外的模型文件。

## 6. 已知限制（如实）

1. **只读**：不编辑/保存/自动修复/生成制造文件；不运行 ERC/DRC/SPICE；不认证制造就绪。
2. **STEP 不解码**（无 OCCT WASM 解码器）：STEP 引用只报告，不加载。
3. 外部 KiCad 3D 库（`${KICAD*_3DMODEL_DIR}`）不会自动解析，除非模型文件在工程目录内且 manifest 可匹配（按路径后缀）。
4. 原理图网络/连接性以引擎的显示级连接为准（非 KiCad 网表；隐藏电源引脚/总线/重复实例解析有限）；本版本不导出网表。
5. 不跟随符号链接；不读取工程根目录之外的资源；绝对路径模型引用被拒绝。
6. 最近列表只保存路径/名称/模式/最近时间（应用数据目录 `kicad-recent.json`），不保存工程内容；路径失效时需重新定位。
7. 超大工程：扫描上限 4000 文件 / 单文件 128 MB / 深度 8；测试覆盖小型（ecc83）、中型（complex_hierarchy 68 器件 / 2 页）、较复杂（kit 4 层 / 160 器件 / 2 子页 / 3 WRL）；未测超大型工程（如 tiny_tapeout 4.5 MB / 10 万+ 对象）；实测数据见 `artifacts/ui005/perf-report.json`。
8. 浏览器预览（`npm run dev` / web smoke）无本地文件访问：导入按钮会提示「仅桌面版可用」，Demo 专业视图继续可用。
9. 3D 首次加载（尤其多 WRL）耗时约 0.8–2.3 s；复杂原理图首次加载可达数秒（见性能报告）。
10. 打开工程不会修改演示工作台状态；演示工程 (Demo) 与本地工程可同时保留在会话中，Demo 始终标记 `Demo`。

## 7. 测试与证据

| 层面 | 位置 | 说明 |
|---|---|---|
| 清单/层级/模型/路径单测 | `src/test/kicadManifest.test.ts` | 28 条（含 5 个真实/衍生 KiCad 工程的集成断言；数据缺失时自动 skip） |
| 导入 UI/状态测试（mock Tauri bridge） | `src/test/kicadImport.test.tsx` | 11 条：打开/工程树/双击导航/关闭重开/重载/失效路径/中文路径/工作台/文件菜单/取消与错误/AI 与 Demo/浏览器降级 |
| Rust 单测 | `src-tauri/src/kicad.rs` + `lib.rs` | 7 条：路径拒绝、扫描、本地 HTTP 服务（token/traversal/扩展名/方法）、UTF-8 编码、日期 |
| 桌面 E2E（真实工程） | `scripts/ui005-e2e.mjs` → `artifacts/ui005/e2e-report.json` | 40 项检查、21 张截图 + 原生对话框 4 张证据截图；只读校验 123 文件 0 变更 |
| 性能 | `scripts/ui005-perf.mjs` → `artifacts/ui005/perf-report.json` | 导入/加载/切页/关闭/重开/重载耗时、JS 堆、进程 WorkingSet |
| 回归 | `scripts/screenshots.mjs`（web + tauri） | UI-004 基线 23 项 smoke 仍全部通过（含 Pro View 解析 demo、AI 助手、DRC/ECO 等） |
| 真实工程数据（本地、不随产品分发） | `artifacts/ui005/test-projects/` | KiCad 官方 demo（GPL-3.0，本地测试专用）；来源/校验见其中 `PROVENANCE.md` |

## 8. 运行与复现

```powershell
# 单测 / 类型 / lint / 构建
npx tsc -b --noEmit
npx eslint .
npx vitest run
npx vite build
cd src-tauri; cargo test --lib; cd ..

# 桌面应用（带 E2E 测试白名单 + CDP）
$env:OPENPCB_KICAD_TEST_ROOTS='<repo>\artifacts\ui005\test-projects'  # local-only GPL-3.0 fixtures; not shipped
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'
Start-Process 'src-tauri\target\release\openpcb-ai.exe'
node scripts\ui005-e2e.mjs --port=9223
node scripts\ui005-perf.mjs --port=9223
# 基线回归
node scripts\screenshots.mjs --mode=tauri --port=9223
node scripts\screenshots.mjs --mode=web
```

> `OPENPCB_KICAD_TEST_ROOTS` 仅供自动化测试：只有位于该白名单下的路径才可绕过原生对话框直接打开；
> 生产环境不设置该变量时，`kicad_open_path` 仅接受「最近列表中的路径」。手动测试可通过任意入口的
> 「打开 KiCad 工程 / 文件」按钮走原生对话框（不需要该变量）。
