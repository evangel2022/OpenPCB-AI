# OpenPCB AI

**面向本地 KiCad 工程的开源 AI 辅助 PCB/EDA 工程工作区。**

[English](README.md) · [简体中文](README.zh-CN.md)

**作者：Lei Meng** · **邮箱：[evangel2022@163.com](mailto:evangel2022@163.com)**

> **版本 `0.3.0-rc.3` — 最终公开预发布版（P1-007，已发布于 GitHub）。**
> OpenPCB AI `0.3.0-rc.3` 已作为 **GitHub 预发布版（pre-release）** 发布，附带源码与 Windows x64 二进制资产：[Release `v0.3.0-rc.3`](https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3) · [仓库](https://github.com/evangel2022/OpenPCB-AI)（tag `v0.3.0-rc.3`）。这是**预发布版**，**不是**正式 `0.3.0` 版。**Owner 声明/确认（2026-12-17）：** 项目自有代码的全部合法权利归 Owner（Lei Meng）所有；不存在雇员、外包人员或其他开发者的代码贡献；不包含未获授权的第三方代码；自有代码采用 Apache License 2.0 许可。Windows 二进制**未签名**；本次发布已执行在线 npm/Cargo 漏洞审计（见发布说明/审计记录——**不构成零漏洞保证**）。

OpenPCB AI 把一个本地 KiCad 工程转化为**可审阅的工程工作区**：只读专业视图、结构化工程数据、BOM 与网络关联分析、静态检查、Gerber/Excellon 预览，以及带事务与恢复能力、更安全的工作副本编辑——同时不替代 KiCad，也不调用 KiCad 官方工具。

> **范围与非声明（请先阅读）：** OpenPCB AI **不是** KiCad 的替代品，**不是** KiCad 官方 DRC/ERC，**不是**制造签核的 CAM，也**不是**自主 AI 设计系统。部分 UI 页面是**演示数据**，AI 助手是**提案模拟**（不调用真实模型 API，不自动修改工程）。参见[已知限制](#已知限制)与 [docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md)。

---

## 为什么选择 OpenPCB AI

| 痛点 | OpenPCB AI 的应对 | 状态 |
|---|---|---|
| **EDA 入门门槛高** — 工程格式复杂；原理图、PCB、器件与网络分散在不同工具中；新人与现有工程都难以快速理解 | 以**只读**方式读取真实 KiCad 工程，展示工程树与专业 **PCB / 原理图 / 3D 视图**，并在同一处呈现器件、网络、层与元数据 | 已实现（限于 KiCad 9 时代格式；见限制） |
| **工程信息缺乏统一视图** — 原理图与 PCB 需要来回切换；BOM、器件与网络信息割裂；多页设计阅读成本高 | 统一的**工程工作区**：工程数据 + 网络关联、映射表、PCB 与原理图网络对比、BOM 分析与 CSV 导出，以及联动的 PCB/原理图/3D 视图 | 单页/基础工程已实现；对总线、隐藏电源与重复子页设计为**部分实现** |
| **工程变更风险高** — 直接编辑可能损坏原始工程；缺少工作副本、可追溯性与恢复机制；误操作难以撤销 | 修改只发生在应用数据下的**本地工作副本**。计划 → 差异 → 提交 → 撤销/重做 → 取消，配合快照、SHA-256 校验、冲突拒绝与中断提交恢复。原始工程永远不会被写入 | 对一组刻意收窄的结构化编辑已实现（不声称断电安全） |
| **设计检查与制造文件评审耗时** | **OpenPCB 静态检查**（21 条规则，附证据）、BOM 审阅，以及带校验、校验和与内置 CAM 回放的 **OpenPCB 预览 Gerber/Excellon** | 已实现为 **OpenPCB 预览级**工具——**不是**官方 DRC/ERC，**不是**制造签核 |
| **让 AI 直接修改工程风险高** | 助手是**结构化提案模拟**：可在演示 UI 中给出提案，而真实工程修改必须经过显式、可审计的工作副本事务 | 提案模拟作为演示已实现；**基于真实模型的自主或直接工程编辑尚未实现** |

OpenPCB AI 面向**理解、检查与安全准备**现有工程——而非替代 KiCad 作为编辑器，也不用于自主 PCB 设计。

## 截图

截取自 OpenPCB AI 桌面应用（`0.3.0-rc.3`，1600×960）的真实画面。以下六个核心界面展示**内置自研 Demo 工作区**（示意性 UI 演示数据集：界面计数显示 **16 个器件 / 10 个网络**）；原理图、PCB 布局、3D 查看器、AI 助手与设计检查页面均为**示意性演示视图**——不是 KiCad 编辑器，不是真实 DRC/ERC，也不是真实 AI 模型。**Pro View** 附加视图渲染生成的自研 KiCad Demo（`OpenPCB-Demo.kicad_pcb`：**27 个器件 / 11 个网络**，8 层叠层中的 2 层设计）；`workflow-bom.png` 展示演示报告/制造就绪页面（BOM 预览，明确标注 DEMO）。图注与来源：[assets/screenshots/README.md](assets/screenshots/README.md)。

### 仪表盘 — 工程概览

![OpenPCB AI 仪表盘，展示自研演示工程](assets/screenshots/dashboard.png)

*仪表盘：演示工作区概览、工程摘要与功能入口。演示工程为自研 UI 数据，并非经过验证的设计。*

### 原理图编辑器（演示画布）

![原理图编辑器，展示自研演示原理图](assets/screenshots/schematic-editor.png)

*原理图编辑器：自研演示工程的可交互演示原理图画布。属于示意性 UI，并非 KiCad 原理图捕获编辑器。*

### PCB 布局编辑器（演示画布）

![PCB 布局编辑器，展示自研演示板](assets/screenshots/pcb-layout-editor.png)

*PCB 布局编辑器：带层、网络与选中状态的演示板。属于示意性 UI，并非完整的布局/布线编辑器，也不是制造视图。*

### PCB 3D 查看器

![3D 查看器，以参数化占位模型展示演示板](assets/screenshots/pcb-3d-viewer.png)

*3D 查看器：以内置演示板配合项目生成的参数化占位模型渲染。真实 KiCad 工程可在 Pro View 3D 中查看（WRL/GLB；缺失模型会提示，STEP 引用不解码）。*

### AI 助手（提案模拟）

![演示工作区中的 AI 助手提案模拟](assets/screenshots/ai-assistant.png)

*AI 助手：演示用的**提案模拟**。不调用真实模型 API，不修改真实工程；实际变更通过显式的工作副本事务完成。*

### 设计检查（演示 / 非官方）

![演示工作区中的设计检查页面](assets/screenshots/design-check.png)

*设计检查演示页：示意性演示发现，**不是** KiCad 官方 DRC/ERC。真实的 OpenPCB 静态检查工作流（21 条 OpenPCB 规则、证据、“非官方”标识）在工程工作流 → 检查 中对本地工程运行。*

### 更多视图：Pro View（KiCad WebView）与演示报告

![Pro View 使用 KiCad WebView 渲染自研演示 PCB](assets/screenshots/kicad-proview.png)

*Pro View（随包 KiCad WebView 2.0.5，MPL-2.0）：内置自研 Demo 的只读 PCB 渲染。它是查看器——不编辑、不运行 ERC/DRC/SPICE，也不认证制造就绪。真实 KiCad 工程在此以只读方式打开；支持 PCB、原理图与 3D（WRL/GLB）；STEP 引用会显示但不解码，缺失的 3D 模型会报告。*

![演示报告与制造就绪页面，含 BOM 预览](assets/screenshots/workflow-bom.png)

*演示报告与制造就绪页面：自研 Demo 的示意性 BOM 预览与就绪检查清单（明确标注 DEMO / 未验证）。这是演示数据，不是生成的制造文件，也不是真实工程的工程工作流。真实 BOM/CSV、OpenPCB 静态检查、Gerber/Excellon 预览与事务在工程工作流中对本地打开的工程运行。*

## 功能状态

状态术语：**已实现（Implemented）** — 已提供并有相应测试覆盖；**部分实现（Partial）** — 可用但存在明确限制；**计划中（Planned）** — 当前尚未实现，仅作为可能的未来工作列出。

### 已实现

- **本地只读 KiCad 导入** — 打开工程目录或 `.kicad_pro` / `.kicad_pcb` / `.kicad_sch`；工程树、最近工程、重新加载/关闭、中文/空格路径、明确的失效/缺失路径错误；拒绝 UNC/设备路径；原始文件永不修改。
- **Pro View** — 通过自托管 KiCad WebView 2.0.5 提供只读 PCB、原理图层次与 3D 视图（随应用打包、MPL-2.0、离线、无 CDN）；缺失的 3D 模型会给出报告。
- **OpenPCB 网络关联与映射** — 器件 ↔ 封装 ↔ 网络映射、来源标识、诊断信息，以及“PCB 保存网络”与“OpenPCB 派生原理图网络”的对比。
- **BOM + CSV** — 按 value/footprint/DNP/exclude 分组，按位号前缀分类，支持筛选与字段选择，CSV 导出（UTF-8 BOM、CRLF、RFC 4180）。不生成虚构的制造商、料号（MPN）、价格、库存或交期数据。
- **OpenPCB 静态检查** — 21 条 OpenPCB 规则，附证据与未覆盖范围说明；明确标注“非 KiCad 官方 DRC/ERC”；不给出 PASS 结论。
- **OpenPCB 预览 Gerber/Excellon** — RS-274X Gerber + Excellon 预览，支持层选择、结构校验、逐文件清单、`SHA256SUMS.txt`、冲突安全导出（默认拒绝覆盖）与应用内 CAM 回放。**未经制造签核。**
- **安全的工作副本事务** — 在工作副本上执行 PCB/原理图属性更新、DNP、`in_bom` 与组合 `sync_value` 编辑；计划/差异/提交/撤销/重做/取消；SHA-256 冲突检测；快照与中断提交恢复（已演练真实进程终止；未测试真实断电）。
- **双语 UI** — 简体中文 / English（默认中文）。
- **CSP 与本地安全** — Tauri CSP（无内联脚本、无 `unsafe-eval`、阻止外部请求）；仅回环的每工程随机 token 文件服务与 Origin 白名单；拒绝路径穿越/UNC/设备路径；导出限制在选定目标根目录内；无遥测、自动更新或运行期外发网络。
- **自研 Demo** — 一块 27 个器件 / 11 个网络的 “24V → 5V 3A buck” KiCad 演示板，8 层叠层定义中的 2 层设计，A5 原理图与生成器；项目自有 UI 演示数据，并非经验证的电路。可交互的 UI 演示工作区使用另一套示意性演示数据集（界面显示 16 个器件 / 10 个网络）。参数化占位 3D 模型由应用生成。
- **演示工作区页面** — 仪表盘、原理图画布、PCB 布局画布、3D 查看器、AI 助手与设计检查页面均为**示意性 UI 演示数据**（见截图图注）。
- **AI 助手 — 提案模拟** — 仅演示提案；无模型 API，不写入工程。

### 部分实现

- **复杂多页设计的网表/映射** — 不展开总线成员、未完整包含隐藏电源引脚、未消歧重复子页；多页 `complex_hierarchy` 报告 39 匹配 / 29 仅 PCB；160 器件的 `kit` 工程报告 336 个有引脚网络（共 348 个）：244 精确、86 子集、6 拆分、0 未匹配、1 仅 PCB。6 处引脚级差异仅报告、不裁决。
- **3D 模型覆盖** — 存在的 WRL/GLB 模型可加载；缺失模型以带警告的占位显示；**STEP 引用会显示但不解码**。
- **规模化/合成验证** — 500 器件 / 8 层合成工程在 **Node 层**针对分析、网表、BOM、检查与 Gerber 导出进行了演练（含 gerbonara 独立解析）；这些合成场景的桌面渲染、3D、UI 卡顿与桌面内存**未测试**。已验证的最大真实工程为 160 器件 / 4 层。
- **事务** — 仅限一组收窄的结构化编辑；仅工作副本；无跨进程锁、无 `fsync`；已测试真实进程终止后的恢复，未测试真实断电/系统崩溃；工作副本未加密且没有清理 UI。
- **平台支持** — 仅 Windows x64；Linux/macOS 未构建、未测试。干净环境验证仅 Level A（同机同用户）；未测试 Level B/C/D。
- **GUI 演示页面** — 展示演示数据，不执行真实 EDA 编辑或规则检查。

### 计划中（尚未实现；无时间表或承诺）

- 更深入的层次语义：总线展开、隐藏电源引脚、重复子页消歧。
- 超出已验证 KiCad 9 时代 S 表达式子集的更广 KiCad 版本/EDA 格式覆盖。
- 可选的 STEP 预览 / WRL/GLB 之外更丰富的 3D 模型支持。
- 真实模型辅助、并接入事务工作流的显式可审阅提案（绝不直接未经审阅写入）；当前不使用真实模型 API。
- 公开发布前更广泛的安全加固：代码签名、独立安全评审、联网依赖审计以及更多干净环境级别。

> 演示页面**不**构成 EDA 编辑器、DRC/ERC 引擎、制造工具或自主 AI 系统。参见[不做什么](#不做什么)。

## 不做什么

- 不是 EDA 编辑器替代品：除上述四类结构化工作副本编辑外，无布局/布线/原理图捕获或通用板级编辑；无 SPICE、信号/电源完整性、热/EMC、阻抗/等长、拼板、IPC-2581/ODB++/XLSX/ERP 输出。
- 不是 KiCad 官方 DRC/ERC，不是官方网表/BOM/Gerber 导出器，也不是 CAM/DFM 或制造签核工具。OpenPCB 预览 Gerber/Excellon 未经独立验证不得直接送厂生产。
- 不是自主 AI 设计系统：AI 助手是提案模拟，不调用真实模型 API，不会自动对真实工程执行任何工具。
- 无遥测、云、协作、自动更新或代码签名；不支持旧版 KiCad 或其他 EDA 格式（Eagle、Altium、OrCAD 等）。
- 不打包任何第三方设计：KiCad 官方演示工程（GPL-3.0）、KERO/inverter 研究数据与第三方 3D 模型**仅作本地测试/研究数据，永不随包分发**。

## 技术栈

| 层级 | 技术 |
|---|---|
| 桌面外壳 | Tauri 2.13（已验证 Rust 1.100），Windows 10/11 x64 上的 WebView2 Runtime |
| UI | React 19、TypeScript 6、Vite 8、Zustand、Three.js 0.187 |
| 查看器 | 自托管、未修改的 **KiCad WebView 2.0.5** SDK（MPL-2.0；无 CDN）用于 Pro View 的 PCB/原理图/3D；演示工作区使用自研演示 3D 查看器 |
| 数据与工作流 | 项目自研的 KiCad S 表达式 TypeScript 解析器；OpenPCB 网表/BOM/检查/Gerber 预览；Rust 文件服务、路径检查、导出写入器与事务层 |
| 安全 | Tauri CSP、仅回环的随机 token 文件服务、Origin 白名单、拒绝 UNC/设备/路径穿越、路径重映射的发布构建 |
| 测试 / 工具 | Vitest 5、Playwright-core 冒烟/E2E 脚本、Cargo 测试、独立 Python 检查（仅本地：gerbonara/pygerber/kiutils，不随包分发） |
| 许可 | 项目自有代码/文档/自研 Demo/演示截图采用 **Apache-2.0**；第三方组件保留各自许可 |

## 安装与运行（Windows x64）

**环境要求：** Windows 10/11 x64；**Microsoft Edge WebView2 Runtime**（通常已预装；不随包分发）；可写本地目录。使用二进制包不需要管理员权限、安装程序、网络、Node、Rust、Python 或 KiCad。Linux 与 macOS 不提供、未测试。

最终的 `0.3.0-rc.3` 预发布版通过 GitHub Releases 分发：[Release `v0.3.0-rc.3`](https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3) · [仓库](https://github.com/evangel2022/OpenPCB-AI)。发布资产：`OpenPCB-AI-0.3.0-rc.3-win-x64.zip`（Windows x64 二进制）与 `OpenPCB-AI-0.3.0-rc.3-source.zip`（源码）。这是 P1-007 重建的发布包（仅修复公开文档/README/SPDX 头；exe、代码与依赖未变）。从 Release 页面下载资产并校验后运行：

1. 解压 zip 到可写的本地目录（支持中文/空格路径）。
2. 先校验校验和（推荐）：

   ```powershell
   Get-Content SHA256SUMS.txt | ForEach-Object {
     $h,$f = $_ -split '  ',2
     if ((Get-FileHash -Algorithm SHA256 -LiteralPath $f).Hash.ToLower() -ne $h) { "MISMATCH $f" } else { "OK $f" }
   }
   (Get-FileHash -Algorithm SHA256 .\openpcb-ai.exe).Hash.ToLower()
   ```

3. 运行 `openpcb-ai.exe`。首次启动打开 **Pro View** 并加载内置自研 Demo。通过 **文件 → 打开 KiCad 工程/文件** 或 **工程工作流 → 打开 KiCad 工程** 打开你自己的 KiCad 工程。支持含中文与空格的路径；拒绝 UNC/设备路径。

**包内容（P1-007 最终发布布局）：**

| 路径 | 内容 |
|---|---|
| `openpcb-ai.exe` | 应用：前端 bundle、随包自托管 KiCad WebView 2.0.5 SDK、自研 Demo；路径重映射的发布构建；已启用 CSP |
| `README.md`, `README.zh-CN.md` | 英文与中文 README |
| `LICENSE`, `NOTICE`, `COPYRIGHT` | 项目自有代码的 Apache License 2.0；作者/版权：Lei Meng（`evangel2022@163.com`） |
| `CHANGELOG.md` | 公开发布历史（预发布版；含 P1-007 最终发布说明） |
| `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md` | 贡献、行为准则、安全与支持政策 |
| `assets/screenshots/` | 桌面应用真实截图，含图注与来源说明 |
| `docs/` | 公开文档：`LICENSING.md`、`THIRD_PARTY_NOTICES.md`、`DISTRIBUTION_POLICY.md`、`P1_005_KNOWN_LIMITATIONS.md`、`README_CONTENT_AUDIT.md`、`PUBLICATION_EXCLUSION_AUDIT.md`、精选的当前技术文档（工程导入/manifest、网表/映射、BOM、检查、Gerber、事务安全、图形规范、测试夹具），以及公开合规审计（`LICENSE_AUDIT.md`、`DEPENDENCY_LICENSE_AUDIT.md`，在二进制包内位于 `docs/`；源码包内位于 `compliance/`） |
| `SBOM/`, `SPDX/` | CycloneDX 1.5 SBOM 与 SPDX 2.3 清单及验证记录 |
| `licenses/` | 第三方许可文本：Rust crate 附录、KiCad WebView 2.0.5 LICENSE / THIRD-PARTY-NOTICES / TRADEMARKS / SOURCE_INFO |
| `examples/OpenPCB-Demo/` | 项目自有自研 Demo（PCB、原理图、查看器清单、README） |
| `BUILD_INFO.json`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt` | 构建/工具链/重映射信息、逐文件清单与 SHA-256 校验和 |

**数据位置：** 应用数据位于 `%APPDATA%\com.openpcb.ai\`（演示设置、最近工程列表、`p1_workspaces\` 工作副本/快照/事务日志）；WebView2 数据位于 `%LOCALAPPDATA%\com.openpcb.ai\` 或系统 WebView2 位置。原始工程只读且永不修改。无遥测，无外发网络。

**卸载 / 清理：** 删除解压目录即可。若要移除本地应用数据，请关闭应用并删除 `%APPDATA%\com.openpcb.ai\` 与 `%LOCALAPPDATA%\com.openpcb.ai\`（会删除演示设置、最近列表与工作副本；原始工程不受影响）。不会创建注册表项、服务、驱动或计划任务。

## 开发

**环境（已审计构建所用版本）：** Node.js 26 + npm；TypeScript 6、Vite 8、React 19；Rust `stable-x86_64-pc-windows-msvc`（已验证 Rust 1.100）、Cargo、Tauri 2.13 CLI；Microsoft C++ Build Tools + Windows SDK；Microsoft Edge WebView2 Runtime；Playwright-core 与本地 Edge 用于冒烟/E2E。Python 3.14 为可选项，仅用于独立验证/合成夹具脚本（`scripts/p1_002/`、`scripts/p1_003/`）；构建或运行应用不需要它。

```powershell
npm ci                    # 按 package-lock.json 安装依赖
npm run dev               # 浏览器预览 http://127.0.0.1:1420（不是桌面验收路径）
npm run desktop:dev       # Tauri 开发应用
```

锁文件将依赖包固定到 `registry.npmmirror.com` 并记录 SHA-512 完整性；这仍是已记录的残余风险（见发布说明与源码包中的 `compliance/DEPENDENCY_LICENSE_AUDIT.md`）。未来重建时建议针对公共 npm 源重新生成/校验锁文件。

## 构建

```powershell
npm run build             # tsc -b && vite build -> dist/
npm run build:release     # 路径重映射的发布构建（scripts/p1_004-build-release.ps1）
npx tauri build --no-bundle   # 仅限本地开发：会嵌入构建机路径；请勿分发
```

`npm run build:release` 设置 `RUSTFLAGS` 路径重映射并运行 `npx tauri build --no-bundle`；生成的 exe 会接受构建路径泄漏检查。维护者打包/校验脚本（在仓库根目录运行，用户无需执行）：

```powershell
npm run build:rc              # 发布二进制 + 清单 + SHA256SUMS + zip
npm run package:source        # 源码发布包（不含 artifacts/、GPL 数据、模型、内部报告、工具）
npm run verify:presentation   # README/双语/截图/排除/发布包校验
npm run test:e2e              # 在重建的发布包上运行完整桌面 E2E
npm run test:clean-env        # 基于重建的发布 zip 的 Level-A 干净环境运行
node scripts/p1_005-baseline.mjs verify   # 冻结的 P1-004/P1-003/P1-002/P1-001 证据未变
```

## 测试

```powershell
npm run typecheck   # tsc -b --noEmit
npm run lint        # eslint .
npm run build       # tsc -b && vite build
npm run test        # vitest run
cd src-tauri; cargo test --lib; cd ..
```

依赖本地 GPL-3.0 KiCad 演示工程的测试在夹具缺失时**会给出说明并跳过**（夹具刻意不随包分发）；夹具存在时则正常运行。`scripts/fetch-test-fixtures.mjs`（`npm run test:fixtures`）负责本地夹具获取与生成；`scripts/p1_002/gen_bom_fixtures.py` 与 `scripts/p1_003/scale_gen.py` 生成项目自有的合成夹具；`scripts/gen-p1-fixtures.mjs` 从本地 GPL `ecc83` 演示工程派生 known-issues 夹具。详情见仓库中的 `scripts/p1_004/FIXTURES.md` 与源码候选中的 `docs/TEST_FIXTURES.md`。自动化脚本（`npm run test:smoke:web`、`npm run test:smoke:tauri`、`npm run test:e2e`、`npm run test:clean-env`）需要已构建的产物、本地 Playwright/Edge（或候选 exe）与本地夹具。测试计数与残余限制记录在开发树的 `artifacts/p1_005/reports/BUILD_TEST_REPORT.md` 中（审计报告**不**随候选包分发）。

**夹具来源：** 真实 KiCad 官方演示工程（`ecc83`、`complex_hierarchy`、`kit-dev-coldfire-xilinx_5213`）为 **GPL-3.0**，仅存放在本地 `artifacts/` 目录（来源记录见 `artifacts/ui005/test-projects/PROVENANCE.md`），**永不随包分发**。自研合成夹具为项目自有的仅测试数据。自研 Demo、图标、logo 与演示截图均为项目自有。

## 支持的项目类型与已验证范围

**支持的输入：** 遵循 KiCad 9 时代格式的 KiCad S 表达式工程（`.kicad_pcb`、`.kicad_sch`、`.kicad_pro`），以已审计工程实际演练的格式为准。不支持旧版 KiCad 格式与其他 EDA 工具。`.kicad_pro` 在存在时提供规则参数。

| 工程（GPL-3.0 本地测试数据；不随包分发） | 规模 | 已验证结果 |
|---|---|---|
| `ecc83` | 15 个器件，2 层铜 | 13/13 网络与 33/33 引脚与独立模型一致；3D 模型加载（1/15） |
| `complex_hierarchy` | 68 个器件，2 层铜，多页 + 重复子页 | 39 匹配 / 29 仅 PCB；未实现重复实例消歧（部分实现） |
| `kit-dev-coldfire-xilinx_5213` | 160 个器件，4 层铜，825 焊盘，2,935 走线，253 过孔，3 个铺铜区 | 336 个有引脚网络（共 348 个）：244 精确、86 子集、6 拆分、0 未匹配、1 仅 PCB；6 处引脚级差异已报告，未裁决 |

合成工程（自研、仅本地）：160/300/500 器件，100/300/500 网络，2/4/6/8 层铜，多页/重复层次，DNP/Exclude 以及 WRL/STEP/缺失模型引用。Scale-500（500 器件 / 8 层）的分析、网表、BOM、检查与 Gerber 导出在 **Node 层**演练；6/8 层 Gerber 已由 gerbonara 独立解析。**这些合成工程的桌面查看器/3D、UI 卡顿与桌面内存未测试。**

由于未安装、也未调用 KiCad CLI 或官方工具，以上内容均未与官方 KiCad 网表、BOM、Gerber 或 DRC/ERC 输出进行对比。

## 已知限制

完整列表见 **[docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md)**。主要非声明：

- **非官方 DRC/ERC / 非制造签核。** OpenPCB 静态检查为 21 条 OpenPCB 规则；Gerber/Excellon 为 OpenPCB 预览；两者均不能替代 KiCad 官方工具或独立的 CAM/DFM 验证。
- **网表/映射为部分实现**：总线、隐藏电源与重复层次设计尤甚；`kit` 的 6 处引脚差异仅报告、不裁决。
- **验证范围有限：** 最大真实工程为 160 器件 / 4 层；500 器件 / 8 层与 6/8 层 Gerber 仅 Node 层验证；干净环境仅 Level A（B/C/D 未测）；Linux/macOS 未测。
- **事务范围收窄：** 四类结构化编辑，仅作用于工作副本；无跨进程锁、无 `fsync`；未测试真实断电/系统崩溃；工作副本未加密且无清理 UI。
- **安全残余：** CSP 使用 `style-src 'unsafe-inline'`；文件/目录符号链接分支未测（已测 Junction）；回环 HTTP 无 TLS/限流；存在 TOCTOU 窗口；无代码签名、无独立渗透测试；无遥测、自动更新或真实模型 API。
- **演示与真实能力：** 六个核心截图展示的是示意性演示工作区；演示页面、设计检查与 AI 助手并非真实 EDA/DRC/ERC 或真实模型能力。
- **发布状态：** 已作为**预发布版** `0.3.0-rc.3` 发布（GitHub Release，tag `v0.3.0-rc.3`），**不是**正式 `0.3.0` 版。Owner 声明/确认（2026-12-17）确认了权属、无雇员/外包/其他开发者贡献、无未获授权第三方代码，以及自有代码采用 Apache-2.0。本次发布执行的在线 npm/Cargo 漏洞审计**不构成零漏洞保证**。其余残余风险见 `docs/P1_005_KNOWN_LIMITATIONS.md`、`docs/DISTRIBUTION_POLICY.md` 与发布说明。

## 许可与第三方资源

- **项目自有代码、文档、自研 Demo 与演示截图：** **Apache License 2.0**。官方文本见 [LICENSE](LICENSE)（来自 apache.org；SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`，未修改）。作者与版权：**Lei Meng**（`evangel2022@163.com`），由项目所有者提供——见 [NOTICE](NOTICE) 与 [COPYRIGHT](COPYRIGHT)。**Owner 声明/确认（2026-12-17）：** 项目自有代码的全部合法权利归 Owner 所有；不存在雇员、外包人员或其他开发者的代码贡献；不包含未获授权的第三方代码；自有代码采用 Apache License 2.0 许可。新增自有源文件带有 `SPDX-License-Identifier: Apache-2.0`。
- **非 Apache-2.0：** 自托管的 **KiCad WebView 2.0.5 SDK 为 MPL-2.0**（Copyright © 2026 wayri；未修改；许可/声明/来源信息见 `licenses/kicad-webview/` 与 `public/kicad-webview/`）；npm 运行时依赖（7 个包：MIT/ISC；`@tauri-apps/api` 为 Apache-2.0 OR MIT，按 MIT 使用）与 Rust crate（385 个，其中 5 个 MPL-2.0 运行时 crate）保留各自许可；系统字体在运行期使用、不随包分发。参见 [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md)、[docs/LICENSING.md](docs/LICENSING.md)、`SBOM/`、`SPDX/` 与 `licenses/`。
- **不随包分发：** KiCad 官方演示工程（`ecc83`、`complex_hierarchy`、`kit-dev-coldfire-xilinx_5213`；GPL-3.0）及派生夹具、KERO/inverter 研究数据、KiCad Packages3D、第三方 3D 模型（WRL/STEP/GLB）、本地验证工具以及内部审计/开发报告。仅包含项目自研演示数据、参数化 3D 占位模型、自生成图标/logo 与自研 Demo 的截图。
- **治理：** [docs/README_CONTENT_AUDIT.md](docs/README_CONTENT_AUDIT.md) 审计 README 声明、双语对齐与截图使用；[docs/PUBLICATION_EXCLUSION_AUDIT.md](docs/PUBLICATION_EXCLUSION_AUDIT.md) 列出每个 `docs/` 文件的公开决定以及发布包/`.gitignore` 排除规则。内部报告保留在开发树中，不随源码或二进制发布包发布。
- **商标：** Apache-2.0 不授予商标权。KiCad 为其各自权利人的商标；OpenPCB AI 是独立项目，与 KiCad 项目或 KiCad WebView 上游维护者无关联，也未获其背书。
- 本说明不构成法律建议。参见 [docs/LICENSING.md](docs/LICENSING.md)。

## 参与贡献、安全与支持

- **贡献：** 见 [CONTRIBUTING.md](CONTRIBUTING.md) —— Apache-2.0 入站即出站，无 CLA，新增自有源码须带 SPDX 头，第三方材料须声明来源，须提供测试，不得提交 GPL 演示数据/KERO/inverter/第三方 3D 模型/机密信息。所有参与者均须遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。
- **安全：** 按 [SECURITY.md](SECURITY.md) 私下报告漏洞——在修复可用前请勿公开提交 issue。无漏洞赏金；尽力而为。
- **支持：** 见 [SUPPORT.md](SUPPORT.md)——尽力而为，无 SLA；请提供版本、操作系统/WebView2、复现步骤、SHA-256 与截图，但不要包含敏感工程数据。

## 作者与联系方式

**作者：Lei Meng**

**邮箱：[evangel2022@163.com](mailto:evangel2022@163.com)**

OpenPCB AI `0.3.0-rc.3` 是**最终公开预发布版**（tag `v0.3.0-rc.3`），已发布于 GitHub，附带源码与 Windows x64 二进制资产。仓库：<https://github.com/evangel2022/OpenPCB-AI> · Release：<https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>。这是预发布版，**不是**正式 `0.3.0` 版。Owner 声明/确认（2026-12-17）记录了权属与许可依据（见“许可与第三方资源”与 `docs/LICENSING.md`）；二进制未签名，在线 npm/Cargo 漏洞审计不构成零漏洞保证。

## 致谢

本项目构建于开源软件之上：[Tauri](https://tauri.app/)、React、Vite、TypeScript、Three.js、Rust，以及 SBOM 与 `THIRD_PARTY_NOTICES.md` 中列出的依赖；以及独立的 **KiCad WebView** 项目（<https://github.com/wayri/kicad-webview>），其 MPL-2.0 SDK 提供 Pro View 渲染引擎。KiCad 官方演示工程（GPL-3.0）仅作为本地测试数据使用，不随包再分发。OpenPCB AI 是独立项目，与 KiCad 项目及 KiCad WebView 上游维护者无关联，也未获其背书。

`0.3.0-rc.3` 发布版在项目所有者（Lei Meng）指导下，使用 **DeepSeek Harness** 构建、测试与编写文档。2026-12-17，Owner 声明/确认：项目自有代码的全部合法权利归 Owner 所有；不存在雇员、外包人员或其他开发者的代码贡献；不包含未获授权的第三方代码。

---

[English](README.md) · [简体中文](README.zh-CN.md) · [作者：Lei Meng](mailto:evangel2022@163.com)
