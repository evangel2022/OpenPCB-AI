# OpenPCB AI — Screenshots (real desktop captures, P1-005)

This directory holds **real screenshots of the running OpenPCB AI desktop application**, captured from
the actual `0.3.0-rc.3` Tauri/WebView2 window for the P1-005 README refresh. They are **not**
AI-generated images, concept art, browser-preview recreations or edited composites. Eight PNGs are
published: the six README screens plus two extra views (Pro View and the demo reports page).

Most pages shown here are **illustrative UI-demo pages** built on the product's own, self-authored
**OpenPCB-Demo** data (24 V → 5 V 3 A buck). They are not a KiCad schematic/layout editor, not official
KiCad DRC/ERC, not a real AI model, and not manufacturing output. Only `kicad-proview.png` shows the
real KiCad WebView rendering real KiCad files — read-only, and still of the **self-authored Demo
project**, not of a third-party project. Captions and caveats below state this per image in English
and 中文.

## Provenance

| Item | Value |
|---|---|
| Product / version | OpenPCB AI `0.3.0-rc.3` (Tauri desktop app; app-reported version `0.3.0-rc.3`) |
| Executable captured | `src-tauri/target/release/openpcb-ai.exe` — 5,224,448 bytes, SHA-256 `3f72bcb9da0de582d06341b99fdd7cd28f947d41229bc27c005123857556ed43` |
| Same binary in release | `artifacts/p1_004/release/OpenPCB-AI-0.3.0-rc.3-win-x64/openpcb-ai.exe` — identical size and SHA-256 |
| Captured | **2026-12-17 20:54:55 – 20:55:36 CST** (UTC 12:54:55 – 12:55:36; run id `2026-12-17T12-54-55-720Z`) |
| Runtime / origin | `http://tauri.localhost/`, `document.documentElement.dataset.runtime = "tauri"`, Tauri WebView2 (Edge/Chromium 159; Windows 10.0 x64) — **not** a Vite browser preview |
| UI language | 中文 (zh-CN) |
| Image format / resolution | PNG, **1600×960** each (lossless Chromium capture of a 1600×960 emulated viewport, DPR 1); no scaling, cropping or re-encoding |
| Data source | **Built-in, self-authored OpenPCB Demo** (`24V-to-5V-3A-Demo` / `OPC-24V-5V-3A`, revision `r0.2-ui-demo`; demo KiCad file `OpenPCB-Demo.kicad_pcb`). No GPL-3.0 KiCad test projects (ecc83 / complex / kit / KERO / inverter), no third-party 3D models, no user projects. |
| Capture harness | `artifacts/p1_005/.work/capture-screenshots.mjs` — Playwright-core `connectOverCDP` to the running rc.3 Tauri WebView2 on port 9223; uses the same `resetDemoState()` / `openDoc()` / tab-navigation logic as `scripts/screenshots.mjs` `--mode=tauri`, with a 1600×960 viewport. The existing script was read but not modified or run (P1-004 evidence untouched). |
| Launch | rc.3 exe with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223`, a fresh WebView2 user-data folder under `.work`, throw-away `APPDATA` / `LOCALAPPDATA` under `.work`, and **no** `OPENPCB_*` variables. |
| Raw evidence | `artifacts/p1_005/evidence/screenshots/raw/` — 14 raw captures of the final run; selected raw → final PNGs are **byte-identical copies** |
| Run log / metadata | `artifacts/p1_005/evidence/screenshots/capture-log.txt`, `capture-run.json` |
| Provenance JSON | `screenshot-provenance.json` and its byte-identical copy [`provenance.json`](provenance.json) |
| Checksums | [`SHA256SUMS.txt`](SHA256SUMS.txt) |
| App state at end | Application closed after capture; **0** `openpcb-ai` processes remained. Console errors: 0; page errors: 0. Closing used CDP disconnect plus a forced `Stop-Process` fallback (the Tauri window did not exit by itself), so `appClosed: true` / `appClosedGracefully: false`. |
| License | Screenshots are project-owned (self-authored Demo UI and demo assets) and may be used in the README under **Apache-2.0**. |

> **Provenance paths:** paths shown under `artifacts/p1_005/**` and `src-tauri/target/**` are development-tree evidence (not shipped in the release packages); in-package provenance is `provenance.json` and `SHA256SUMS.txt`. The eight README image links in `assets/screenshots/` are relative and resolve inside the release package.

### Truthfulness and local-path handling

- **Real captures, no edits.** Every PNG was written directly by `page.screenshot()` from the live
  WebView2 window; final files are byte-for-byte copies of the selected raw captures. No pixel edits,
  retouching, cropping, AI generation or HTML recreation. The only interaction on the demo screens was
  navigating the app and opening panels/tabs; the demo state was first reset with
  `window.__openpcbStore.getState().resetDemoState()` (the same reset used by the existing harness).
- **No local paths or usernames.** The machine's pre-existing recent-project list
  (`%APPDATA%\com.openpcb.ai\kicad-recent.json`, SHA-256
  `757f5b23d577edd0f154c64b801d06741065e2199a13d59fcdba81c6d2099998`) would have shown local
  drive-letter / user-profile paths in the explorer and dashboard, so it was backed up under
  `artifacts/p1_005/.work/appdata-backup/`, moved aside before launch, and **restored byte-identically**
  after the app was closed. An initial probe run that showed the old list was discarded. For all 14 raw
  captures of the final run, an automated `document.body.innerText` scan for drive-letter paths,
  and local path/username markers (drive letter, repo folder, user-profile folder, app-data folder, author handle) returned **zero hits**. No pixel cropping was used.
- **Demo-data only.** All screen content is the built-in, self-authored Demo project. No GPL-3.0
  third-party KiCad projects, no KERO/inverter projects and no vendor/third-party 3D models are shown.
- **Demo counts.** The illustrative UI-demo dataset reports 16 components / 10 nets / 2 schematic
  sheets / 2 copper layers on the dashboard and editors; the generated demo KiCad file parsed by the
  real Pro View reports 27 parts / 11 nets / 8 layers for `OpenPCB-Demo.kicad_pcb`. Both are the
  self-authored Demo, in two representations.
- **Not performed:** no real EDA edits, no ERC/DRC/SPICE run, no AI/model network call, no BOM/Gerber
  export or other manufacturing output. This capture only navigated the demo UI.

## Screenshots

### 1. `dashboard.png` — Project workbench (illustrative demo)

![OpenPCB AI dashboard with the self-authored Demo project](dashboard.png)

**EN — What it shows.** The project workbench / dashboard of OpenPCB AI `0.3.0-rc.3` displaying the
built-in self-authored OpenPCB-Demo project (`24V-to-5V-3A-Demo`, code `OPC-24V-5V-3A`, revision
`r0.2-ui-demo`): project summary, design targets (24 V → 5 V, 3 A), project statistics (16 components,
10 nets, 16 footprints, 56 tracks, 9 vias, 2 schematic sheets, 2 copper layers), quick links, project
cards and a demo activity feed. The UI is in Chinese (zh-CN). Route: `tab:dashboard`; bottom DRC dock
collapsed through the app's own store so the quick links are fully visible at 1600×960.

**中文 — 画面内容。** OpenPCB AI `0.3.0-rc.3` 的项目工作台（仪表盘），展示内置、自研的
OpenPCB-Demo 演示工程（`24V-to-5V-3A-Demo`，编号 `OPC-24V-5V-3A`，版本 `r0.2-ui-demo`）：工程概览、
设计目标（24 V → 5 V、3 A）、工程统计（16 个器件、10 个网络、16 个封装、56 条走线、9 个过孔、2 张
原理图页、2 层铜）、快捷入口、工程卡片与演示活动记录。界面语言为中文（zh-CN）。路由：`tab:dashboard`；
为在 1600×960 下完整显示快捷入口，通过应用自身 store 折叠了底部 DRC 面板。

**Caveat EN.** Illustrative UI demo state — not electrically validated, simulated or manufactured. The
recent-project lists are empty in this capture (the machine's pre-existing recent list was moved aside
before launch and restored afterwards), so no local paths/usernames appear. The "UI DEMO" badges and
the "Illustrative Project — Not Electrically Validated" banner are native app content.

**注意（中文）。** 图示为 UI 演示状态，未做电气验证、仿真或制造。本次截图中“最近工程”列表为空（启动前
临时移开本机原有最近记录，截图后已按原字节恢复），因此画面不含本地路径或用户名；“UI DEMO”徽标与
“Illustrative Project — Not Electrically Validated”横幅均为应用原生内容。

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/dashboard.png` (byte-identical).

---

### 2. `schematic-editor.png` — Demo schematic canvas (illustrative demo)

![Schematic editor showing the self-authored Demo schematic](schematic-editor.png)

**EN — What it shows.** The schematic editor on the Demo board's second sheet, **Buck_Converter**
(U1 `BUCK-CTRL-01`, L1 4.7 µH, D1 SS34, C3–C6, R1/R2/R6, J2 VOUT 5V, TP1 VOUT_SENSE, …), with the
page navigator (`Power_Input` / `Buck_Converter`), the part list and project properties on the
right, and the global DRC issue dock at the bottom. Route: `tab:schematic:sheet:buck-converter`
(page 2 / 2).

**中文 — 画面内容。** 原理图编辑器打开演示板的第 2 页 **Buck_Converter**（U1 `BUCK-CTRL-01`、
L1 4.7 µH、D1 SS34、C3–C6、R1/R2/R6、J2 VOUT 5V、TP1 VOUT_SENSE 等），右侧为页面导航
（`Power_Input` / `Buck_Converter`）、器件列表与工程属性，底部为全局 DRC 问题栏。路由：
`tab:schematic:sheet:buck-converter`（第 2 / 2 页）。

**Caveat EN.** Illustrative demo schematic canvas — **not a full KiCad schematic editor** and not
official KiCad Eeschema. The app's own banner reads "仅示意：未建立真实电气连接关系" (illustrative only;
no real electrical connectivity); the demo is not simulated or ERC-validated. For the real read-only
KiCad rendering see `kicad-proview.png`.

**注意（中文）。** 展示的是示意性演示原理图画布，**不是完整 KiCad 原理图编辑器**，也不是官方 KiCad
Eeschema。应用横幅写明“仅示意：未建立真实电气连接关系”；该演示未做仿真，也未做 ERC 验证。真实
KiCad 文件的只读渲染见 `kicad-proview.png`。

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/schematic-editor.png` (byte-identical).

---

### 3. `pcb-layout-editor.png` — Demo PCB layout canvas (illustrative demo)

![PCB layout editor showing the self-authored Demo board](pcb-layout-editor.png)

**EN — What it shows.** The PCB layout editor with the self-authored 40 × 30 mm **Demo Layout**
(24 V → 5 V 3 A buck: J1 VIN 24V, J2 VOUT 5V, U1, L1, D1, C1–C6, R1–R6, TP1/TP2), copper tracks,
pads, silkscreen and fab grid; PCB navigator / board overview + component list, properties inspector
on the right and the global DRC dock at the bottom. Route: `tab:pcb`.

**中文 — 画面内容。** PCB 布局编辑器显示自研的 40 × 30 mm **Demo Layout**（24 V → 5 V 3 A 降压：
J1 VIN 24V、J2 VOUT 5V、U1、L1、D1、C1–C6、R1–R6、TP1/TP2），含铜走线、焊盘、丝印与制造网格；
右侧为 PCB 导航器 / 板级概览与元件列表、属性检查器，底部为全局 DRC 问题栏。路由：`tab:pcb`。

**Caveat EN.** Illustrative demo layout canvas, **not a full KiCad PCB editor**: board, tracks and
DRC markers are built-in demo data ("Demo Layout · 演示数据"). No real EDA editing, routing or DRC was
performed; not validated or manufacturing-ready.

**注意（中文）。** 展示的是示意性演示布局画布，**不是完整 KiCad PCB 编辑器**：板图、走线与 DRC 标记
均为内置演示数据（“Demo Layout · 演示数据”）。未进行真实 EDA 编辑、布线或 DRC；未验证，不具备
制造就绪性。

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/pcb-layout-editor.png` (byte-identical).

---

### 4. `pcb-3d-viewer.png` — Demo 3D viewer with parametric placeholders

![3D viewer with parametric placeholder models for the Demo board](pcb-3d-viewer.png)

**EN — What it shows.** The 3D viewer in perspective for the Demo board: 16 demo components / 10 nets
rendered as **3D parametric placeholder models**; toggles for components, pads, tracks, zones,
silkscreen and board body; component overview list on the right. Route: `tab:viewer3d`.

**中文 — 画面内容。** 演示板的 3D 查看器（透视视图）：16 个演示器件 / 10 个网络以 **3D 参数化占位
模型** 渲染；右侧可切换器件、焊盘、走线、铜区、丝印与板体显示，并列出元件概览。路由：`tab:viewer3d`。

**Caveat EN.** Demo-level 3D parametric placeholder models — **not vendor STEP models**, not
third-party 3D content; no mechanical or assembly validation. The app banner reads
"演示级 3D 占位模型（非厂商 STEP 模型，不做结构与装配验证）" and the badge "Demo 3D · parametric placeholders".

**注意（中文）。** 演示级 3D 参数化占位模型，**并非厂商 STEP 模型**，也非第三方 3D 模型；不做结构
与装配验证。应用横幅写明“演示级 3D 占位模型（非厂商 STEP 模型，不做结构与装配验证）”，徽标为
“Demo 3D · parametric placeholders”。

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/pcb-3d-viewer.png` (byte-identical).

---

### 5. `ai-assistant.png` — AI assistant proposal simulation (not a real model)

![AI assistant proposal simulation in the Demo workspace](ai-assistant.png)

**EN — What it shows.** The AI assistant floating panel over the PCB workspace, on its **"修改提案"
(proposal) tab**: a pending demo proposal **"Move C4 closer to +5V output"** (`proposal.p1`) that lists
before → after changes (C4 footprint `31.00, 9.40` → `33.00, 9.40 mm`; clearance rule `0.30` →
`0.35 mm`), affected items C4 / +5V, and Approve / Reject controls. The panel is badged
"AI 设计助手 Demo" and "演示模式" (demo mode). Route: `tab:pcb` + floating AI panel → proposal tab.

**中文 — 画面内容。** AI 助手以浮动面板覆盖 PCB 工作区，当前为 **“修改提案”** 页：待审核的演示提案
**“Move C4 closer to +5V output”**（`proposal.p1`）列出修改前后内容（C4 封装坐标 `31.00, 9.40` →
`33.00, 9.40 mm`；间距规则 `0.30` → `0.35 mm`）、影响项 C4 / +5V，以及“批准 / 拒绝”按钮；面板标注
“AI 设计助手 Demo”与“演示模式”。路由：`tab:pcb` + AI 浮动面板 → 提案页。

**Caveat EN.** **Proposal simulation only — not a real model API and not a real AI agent execution.**
The assistant's analysis, proposal, approval and "execution" steps run on built-in demo data
("演示模式", "演示数据，非真实 DRC 结果"); no network/model call is made. This capture only opened the
assistant and its proposal tab — nothing was approved or applied, and no real project files were
modified. Real edits in the product go through explicit working-copy transactions, not through this
demo panel.

**注意（中文）。** **仅为提案模拟，不是真实模型 API，也不调用真实 AI Agent。** 助手的分析、提案、
批准与“执行”步骤都基于内置演示数据（“演示模式”“演示数据，非真实 DRC 结果”），不发起网络或模型
调用。本次截图仅打开助手面板及其提案页，未批准、未执行任何操作，也未改动任何真实工程文件。产品中
的真实修改走显式工作副本事务，而非该演示面板。

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/alt-ai-proposal.png` (byte-identical; this
raw is the assistant's proposal tab, chosen to match the README's "proposal simulation" wording).

---

### 6. `design-check.png` — Demo design-check findings (not official DRC/ERC)

![Design-check page in the Demo workspace](design-check.png)

**EN — What it shows.** The design-check page ("DRC 与问题中心" / DRC & issues center) for the Demo
board: 10 demo findings — 4 errors, 5 warnings, 1 info, 10 open, 1 check history — e.g. unrouted
PG / GND / VOUT_SENSE nets, clearance 0.16 mm < 0.20 mm, track width 0.12 mm < 0.15 mm, copper-to-edge
0.20 mm < 0.50 mm at J1, R1 courtyard overlapping J2, TP1 missing footprint, annular ring 0.15 mm, and
an info-level board-outline corner check. The selected "PG net has an unrouted connection" issue shows
detail, suggestion, and locate/route actions. Route: `tab:drc`.

**中文 — 画面内容。** 设计检查页“DRC 与问题中心”：演示板的 10 条演示问题——4 错误、5 警告、1 信息、
10 待处理、1 次检查历史——包括 PG / GND / VOUT_SENSE 未布通网络、间距 0.16 mm < 0.20 mm、线宽
0.12 mm < 0.15 mm、J1 处铜到板边 0.20 mm < 0.50 mm、R1 封装与 J2 重叠、TP1 缺少封装、过孔环宽
0.15 mm，以及信息级的板框圆角检查。当前选中的“PG net has an unrouted connection”显示详情、建议与
定位/布线操作。路由：`tab:drc`。

**Caveat EN.** **Demo results — NOT an official KiCad DRC/ERC and NOT an electrical sign-off.** The
page itself states "Demo Results — Not a Real DRC Validation" and "演示结果 — 非真实 DRC 验证"; issue
rows, run id `drcrun:demo-001` and the check history are illustrative built-in demo data. (The real
OpenPCB Static Checks workflow runs on a locally opened project under Engineering workflow → Checks.)

**注意（中文）。** **演示结果，不是官方 KiCad DRC/ERC，也不构成电气签核。** 页面本身写明
“Demo Results — Not a Real DRC Validation”“演示结果 — 非真实 DRC 验证”；问题行、运行编号
`drcrun:demo-001` 与检查历史均为内置演示数据。（真实的 OpenPCB Static Checks 工作流在本地打开的
工程中通过“工程工作流 → 校验”运行。）

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/design-check.png` (byte-identical).

---

### 7. `kicad-proview.png` — Pro View: real KiCad WebView, read-only Demo render (extra)

![Pro View rendering the self-authored Demo PCB with KiCad WebView](kicad-proview.png)

**EN — What it shows.** Pro View ("专业视图（KiCad）") — the real **KiCad WebView 2.0.5** (MPL-2.0,
self-hosted/offline) rendering the **self-authored `OpenPCB-Demo.kicad_pcb`** generated from the
repository's demo KiCad files: 27 parts, 11 nets, 8 layers, with the 30 × 40 mm board marked
`OPENPCB / 24V / 5V 3A BUCK DEMO / NOT FOR MANUFACTURE`. The right panel shows the read-only engine,
license and parsed counts; the banner identifies it as a self-authored demo project. Route:
`tab:kicadview` → PCB 2D (`kicadview-view-pcb`), `data-mode="demo"`.

**中文 — 画面内容。** 专业视图（Pro View）——通过自托管、离线的 **KiCad WebView 2.0.5**（MPL-2.0）
只读渲染 **自研的 `OpenPCB-Demo.kicad_pcb`**（由仓库脚本生成的演示 KiCad 文件）：27 个器件、11 个
网络、8 层，30 × 40 mm 板面标注 `OPENPCB / 24V / 5V 3A BUCK DEMO / NOT FOR MANUFACTURE`。右侧显示
只读引擎、许可与解析统计，横幅说明这是自研演示工程。路由：`tab:kicadview` → PCB 2D
（`kicadview-view-pcb`），`data-mode="demo"`。

**Caveat EN.** Read-only view of the **self-authored built-in Demo KiCad project** — not a GPL-3.0
third-party test project and not KERO/inverter. It is a **viewer**: it does not edit, run ERC/DRC/SPICE
or certify manufacturing readiness, and does not imply Pro View is a full KiCad editor. (Real KiCad
projects can also be opened read-only here; this capture is the built-in Demo.)

**注意（中文）。** 只读查看 **自研的内置演示 KiCad 工程**，并非 GPL-3.0 第三方测试工程，也非
KERO/inverter。它是**查看器**：不提供编辑、不运行 ERC/DRC/SPICE，也不认证制造就绪；不表示 Pro View
是完整 KiCad 编辑器。（真实 KiCad 工程也可在此只读打开；本图为内置演示工程。）

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/kicad-proview.png` (byte-identical).

---

### 8. `workflow-bom.png` — Demo reports & manufacturing-readiness page (extra)

![Demo reports and manufacturing-readiness page with DEMO BOM preview](workflow-bom.png)

**EN — What it shows.** The **demo reports & manufacturing-readiness page** ("工程报告与制造准备" /
Reports & Manufacturing Readiness) for the Demo project: readiness cards (BOM completeness, DRC
results, layer stack & materials, placement review, routing & connectivity, schematic ↔ PCB sync,
electrical simulation, professional engineering sign-off) marked not-validated / in-progress, and a
**DEMO BOM preview** with 16 line items (U1, L1, D1, C1, …); overall status "未验证" (not validated).
Route: `tab:reports`.

**中文 — 画面内容。** 演示工程的**“工程报告与制造准备”页**：制造就绪检查卡片（BOM 完整性、DRC 结果、
层叠与材料、布局评审、布线连通性、原理图 ↔ PCB 同步、电气仿真、专业工程签核）标注“未验证 / 进行中”；
下方为 16 行 **DEMO BOM 预览**（U1、L1、D1、C1……）；总体状态为“未验证”。路由：`tab:reports`。

**Caveat EN.** **Demo report — does not generate official manufacturing files** (app banner:
"演示报告 — 不生成正式制造文件"). BOM values, MPNs and statuses are illustrative demo data ("DEMO BOM",
"总体状态：未验证"); this is a UI demo, **not** a real-project workflow, not generated manufacturing
files and not a fabrication/assembly hand-off. (Real BOM/CSV, OpenPCB Static Checks, Gerber/Excellon
preview and transactions run on a locally opened project under Engineering workflow.)

**注意（中文）。** **演示报告，不生成正式制造文件**（应用横幅：“演示报告 — 不生成正式制造文件”）。
BOM 数值、料号与状态均为演示数据（“DEMO BOM”“总体状态：未验证”）；这是 UI 演示，**不是**真实工程
工作流，不是已生成的制造文件，也不是可用于生产/装配交付的正式资料。（真实 BOM/CSV、OpenPCB Static
Checks、Gerber/Excellon 预览与事务在本地打开的工程中通过工程工作流运行。）

Raw evidence: `artifacts/p1_005/evidence/screenshots/raw/workflow-bom.png` (byte-identical).

---

## Final-file ↔ raw-evidence mapping

All final PNGs are byte-identical copies of their raw capture; no post-processing. Full details are in
`screenshot-provenance.json`.

| Final (`assets/screenshots/`) | Raw (`artifacts/p1_005/evidence/screenshots/raw/`) | Bytes | SHA-256 | Size |
|---|---|---:|---|---|
| `dashboard.png` | `dashboard.png` | 221,303 | `877f6e44cac03336fbd0d1704d9fb39fcb003ccf1f3ccadaa2140101c12fcf86` | 1600×960 |
| `schematic-editor.png` | `schematic-editor.png` | 208,683 | `38d26d613a23a8f804c6d79134c88f9860ead2f5cc881c741107f45971bc4b8d` | 1600×960 |
| `pcb-layout-editor.png` | `pcb-layout-editor.png` | 438,041 | `138c772f633561da0840a68bcf83a1c5a34cb3ee24bec501382cf1a399046fa3` | 1600×960 |
| `pcb-3d-viewer.png` | `pcb-3d-viewer.png` | 295,175 | `e9e11b5a16cab9c6385133ee0db065ec2347f3876f3d99dd1b116786597ad30b` | 1600×960 |
| `ai-assistant.png` | `alt-ai-proposal.png` | 508,757 | `d11837152cfccf78a77c73455e6198f8ba9a687bdfba8a69cf1cfc725c02340e` | 1600×960 |
| `design-check.png` | `design-check.png` | 226,772 | `e3265ea052f894fd7ef0d3fe1806f5ab70ee142ca5459f8eb5ef408ebb149c02` | 1600×960 |
| `kicad-proview.png` | `kicad-proview.png` | 241,521 | `9aec527322f5620117a733d62a181c1597ebde8ed073b0ee6c9fa9aa6f2f69f5` | 1600×960 |
| `workflow-bom.png` | `workflow-bom.png` | 218,185 | `184dd5f88888cbcbc45b9df0677ad1fcdfed5645587172627249dc66814b7758` | 1600×960 |

The other raw captures of the final run (`alt-schematic-power-input.png`,
`alt-pcb-net-highlight.png`, `alt-ai-proposal.png` used as `ai-assistant.png`, `alt-design-rules.png`,
`alt-kicad-proview-3d.png`, `alt-kicad-proview-sch.png`) are retained under `raw/` as unused evidence.
No GPL-3.0/KERO/inverter screenshots are included.

## What these screenshots are — and are not

| View | Real app capture? | What it actually is | What it is **not** |
|---|---|---|---|
| `dashboard.png` | Yes | Dashboard of the rc.3 desktop app, built-in self-authored Demo | Not a validated design; not a real project |
| `schematic-editor.png` | Yes | Illustrative demo schematic canvas (built-in Demo) | Not a KiCad schematic editor; not ERC-validated; no real connectivity |
| `pcb-layout-editor.png` | Yes | Illustrative demo PCB layout canvas (built-in Demo) | Not a full layout/routing editor; not manufacturing-ready |
| `pcb-3d-viewer.png` | Yes | Built-in demo 3D viewer with parametric placeholder models | Not vendor STEP models; no mechanical/assembly validation |
| `ai-assistant.png` | Yes | Demo proposal simulation (pending proposal, demo mode) | Not a real model API/agent; nothing approved or applied |
| `design-check.png` | Yes | Demo DRC/issue center with illustrative findings | Not official KiCad DRC/ERC; not an electrical sign-off |
| `kicad-proview.png` | Yes | Real KiCad WebView read-only render of self-authored Demo KiCad files | Not an editor; does not run ERC/DRC/SPICE; not third-party project data |
| `workflow-bom.png` | Yes | Demo reports & manufacturing-readiness page / DEMO BOM preview | Not real-project workflow; not generated manufacturing files; not validated |

## Reproduce

```powershell
# from the repository root; app slot must be free (no openpcb-ai process)
node artifacts/p1_005/.work/capture-screenshots.mjs      # launches rc.3, captures 1600x960 raws, closes app
node artifacts/p1_005/.work/finalize-screenshots.mjs     # copies selected raws + writes provenance JSON/checksums
```

The harness writes to `artifacts/p1_005/evidence/screenshots/raw/` and `.work/` only; it never writes
to `artifacts/p1_004/**` or `artifacts/p1_003/**`. The README text above was added after the capture;
the capture script itself only touches its own output dirs.
