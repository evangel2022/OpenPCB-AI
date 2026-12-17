# OpenPCB AI — README 内容审计（README Content Audit）

| 字段 | 值 |
|---|---|
| 里程碑 | DSH-OPENPCB-P1-005（开源展示刷新 / 双语 README） |
| 审计对象 | 根目录 `README.md`（英文，lead 编写）与 `README.zh-CN.md`（简体中文，docs5 编写），以及二者引用的 `assets/screenshots/**`、`docs/**`、根目录政策文档 |
| 审计日期 | 2026-12-17（Asia/Shanghai） |
| 审计者 | docs5（P1-005 WP5/WP6）；`README.md` 的最终内容与修改由 lead 负责 |
| 当前状态 | **最终公开预发布 `0.3.0-rc.3`（P1-007，已发布于 GitHub；tag `v0.3.0-rc.3`；非正式 `0.3.0`）** —— 本审计不构成法律意见 |
| 机器可读证据 | `artifacts/p1_005/.work/readme-align-report.json`（开发树；由 `artifacts/p1_005/.work/readme-align.mjs` 生成）与 `artifacts/p1_005/.work/readme-align-stdout.txt` |
| 相关文档 | [PUBLICATION_EXCLUSION_AUDIT.md](PUBLICATION_EXCLUSION_AUDIT.md)、[P1_005_KNOWN_LIMITATIONS.md](P1_005_KNOWN_LIMITATIONS.md)、[LICENSING.md](LICENSING.md)、[assets/screenshots/README.md](../assets/screenshots/README.md) |

> **审计结论（摘要）：** 双语 README 结构逐节对应（26/26 标题、34/34 表格行、4/4 代码块、33/33 链接位置、8/8 图片引用一致；唯一差异为各自语言的有效页内锚点）；作者 **Lei Meng** 与 `mailto:evangel2022@163.com` 在顶部、作者与联系方式章节及页脚均出现（各 6 次姓名、7 次邮箱、3 次 mailto）；8 张 1600×960 真实截图全部存在、校验和一致、仅自研 Demo；无虚构指标、无本地绝对路径、无未授权邮箱；先前发现的"核心截图 27 器件/11 网络"口径问题已由 lead 修正为 16/10（UI 演示数据集）vs 27/11（生成的 KiCad Demo），中文版已同步；剩余待办见 §8（候选包核对、截图 README/provenance 的打包扫描词元修订、开发树专用证据链接）。

## P1-007 final release update（最终状态；优先于下文 P1-005 时点记录）

- **发布状态：** `0.3.0-rc.3` 已作为**最终公开预发布版**发布于 GitHub（tag `v0.3.0-rc.3`；仓库 <https://github.com/evangel2022/OpenPCB-AI>；Release <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>），**非正式 `0.3.0`**；Windows 二进制**未签名**。Owner 声明/确认（2026-12-17）：自有代码全部合法权利归 Owner；无雇员/外包/其他开发者贡献；无未获授权第三方代码；自有代码 Apache-2.0；并授权 commit/push/tag/GitHub Release。在线 npm/Cargo 漏洞审计已针对本次发布执行（结果见发布说明/审计记录；**不构成零漏洞保证**）。
- **README 更新（P1-007）：** EN/ZH 首屏状态改为"最终公开预发布 + Release 链接 + Owner 声明 + 未签名 + 在线审计"；"P1-005 candidate package / local candidate / not a public download" → P1-007 重建发布包 + GitHub Releases 资产；"public release pending" 类表述已移除；技术声明/限制/非声明保持不变；8 张截图、双语结构、作者/邮箱、链接对应关系仍成立（P1-005 审计 109/109、P1-006 最终 113/113；P1-007 重建候选的最终审计结果见 P1-007 报告）。**本文件下文 §1–§9 为 P1-005 时点记录**（含 112/112 早期快照、v1→FINAL 构建史）；最终口径以本更新与 P1-007 发布资料/审计为准。
- **F1/F2 已修复（P1-007）：** 根 `SECURITY.md`（2 处）、`SUPPORT.md`、`CONTRIBUTING.md` 的旧 `docs/P1_004_KNOWN_LIMITATIONS.md` 链接改为当前 `docs/P1_005_KNOWN_LIMITATIONS.md`（"current non-claims"）；`assets/screenshots/README.md` 的 5 处开发树相对链接改为纯代码路径（包内 `provenance.json`/`SHA256SUMS.txt` 仍为来源与校验依据）。
- **F-01 已修复：** `scripts/p1_005-{baseline,build-rc,final-checksums,package-source}.mjs`（及 P1-006/P1-007 维护脚本）已加 `// SPDX-License-Identifier: Apache-2.0`，无逻辑变更。
- **docs canonical 计数：** 实存 `docs/` **48 = 15 公开 + 33 排除**；source 候选 docs **15/15**、binary 候选 docs **17**（15 + `LICENSE_AUDIT.md` + `DEPENDENCY_LICENSE_AUDIT.md`）、排除 **0** 进入；"47" 是 `TEST_FIXTURES.md` 复制入 `docs/` 之前的快照（14 retained + 33 excluded），`TEST_FIXTURES.md` 复制后为 48（15+33）。详见 [PUBLICATION_EXCLUSION_AUDIT.md](PUBLICATION_EXCLUSION_AUDIT.md) 与 P1-006 `DOCS_COUNT_RECONCILIATION.md`。
- **候选沿革：** P1-005 final `1dbbeac2…`（source）/ `1b8000b2…`（binary）→ P1-006 封板字节一致副本 → **P1-007 重建 docs-fixed 公开包**（同一 exe `3f72bcb9…`、同一代码/依赖；公开 docs/README/SPDX 头修复）；P1-007 新哈希见 Release 资产与 P1-007 发布说明/清单。v1 构建史（二进制 v1 `KICAD_PROJECT_IMPORT` 未脱敏）为历史，已由 P1-005 FINAL 复验、P1-006 审计与 P1-007 重建闭环。
- **E05：** AI 工具条款未提供，不编造；以 Owner 声明为权属依据，AI 工具条款状态 **NOT VERIFIED**；未声称独立法律意见。

---

## 1. 审计范围与方法

1. **静态结构比对**：用 `artifacts/p1_005/.work/readme-align.mjs` 解析两份 README 的 `#`/`##`/`###` 标题、Markdown 链接、图片引用、表格行、代码围栏、数字集合、身份信息出现位置与次数、相对链接可解析性。
2. **逐节人工对照**：按章节顺序核对中英文内容、状态标签、数字与限定语（非官方/非签核/仅演示/未测试等）。
3. **截图核对**：逐张人工查看 8 张 PNG 的实际画面（`read_image`），对照 README 图注、`assets/screenshots/README.md` 与 `provenance.json`；校验 PNG 签名/尺寸/字节数/SHA-256。
4. **项目事实交叉核对**：版本号（`package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`）、作者与许可（`package.json`、`NOTICE`、`COPYRIGHT`、`LICENSE`）、规则数（`src/core/p1/checks.ts` 的 21 个 rule id）、演示工程文件（`public/kicad-demo/`）、截图界面实际显示内容。
5. **不越权**：`README.md` 仅阅读与比对，未编辑；发现的问题以消息报告 lead，由 lead 修改英文版后 docs5 同步中文版。运行时回归（E2E/clean-env/构建）由 task-19/lead 执行，本审计只核对 README 声明与现有证据/代码/截图的一致性，不替代运行时验证。

## 2. 章节逐节对应表

两份 README 均为 26 个标题（1 个 H1 + 10 个 `##` + 15 个 `###`），顺序一致：

| # | 英文标题（README.md） | 中文标题（README.zh-CN.md） | 对应结果 |
|---:|---|---|---|
| 1 | `# OpenPCB AI` | `# OpenPCB AI` | 一致（产品名保留） |
| 2 | `## Why OpenPCB AI` | `## 为什么选择 OpenPCB AI` | 一致：5 行痛点表（痛点/应对/状态）逐行对应 |
| 3 | `## Screenshots` | `## 截图` | 一致：8 张图 + 图注 + 来源说明；16/10 与 27/11 口径一致（见 §4） |
| 4 | `### Dashboard — project overview` | `### 仪表盘 — 工程概览` | 一致：`dashboard.png` + 演示数据声明 |
| 5 | `### Schematic editor (demo canvas)` | `### 原理图编辑器（演示画布）` | 一致：`schematic-editor.png` + "非 KiCad 原理图捕获编辑器" |
| 6 | `### PCB layout editor (demo canvas)` | `### PCB 布局编辑器（演示画布）` | 一致：`pcb-layout-editor.png` + "非完整布局/布线编辑器、非制造视图" |
| 7 | `### PCB 3D viewer` | `### PCB 3D 查看器` | 一致：`pcb-3d-viewer.png` + 参数化占位模型；Pro View 的 WRL/GLB、STEP 不解码 |
| 8 | `### AI assistant (proposal simulation)` | `### AI 助手（提案模拟）` | 一致：`ai-assistant.png` + 提案模拟/无模型 API/不修改真实工程 |
| 9 | `### Design check (demo / non-official)` | `### 设计检查（演示 / 非官方）` | 一致：`design-check.png` + 非官方 DRC/ERC、真实静态检查在工程工作流 |
| 10 | `### More views: Pro View (KiCad WebView) and demo reports` | `### 更多视图：Pro View（KiCad WebView）与演示报告` | 一致：`kicad-proview.png`、`workflow-bom.png` 及两条中英图注 |
| 11 | `## Feature status` | `## 功能状态` | 一致：状态术语 Implemented/Partial/Planned 与其中文"已实现/部分实现/计划中" |
| 12 | `### Implemented` | `### 已实现` | 一致：12 条要点逐条对应 |
| 13 | `### Partial` | `### 部分实现` | 一致：6 条要点逐条对应 |
| 14 | `### Planned (not implemented; no dates or commitments)` | `### 计划中（尚未实现；无时间表或承诺）` | 一致：5 条要点逐条对应 |
| 15 | `## What it does not do` | `## 不做什么` | 一致：5 条要点逐条对应 |
| 16 | `## Tech stack` | `## 技术栈` | 一致：7 行技术栈表逐行对应 |
| 17 | `## Install and run (Windows x64)` | `## 安装与运行（Windows x64）` | 一致：要求、3 步运行、校验命令、包内容表（12 行）、数据位置、卸载 |
| 18 | `## Development` | `## 开发` | 一致：环境说明、`npm ci/dev/desktop:dev`、锁文件说明 |
| 19 | `## Build` | `## 构建` | 一致：`npm run build/build:release/npx tauri build` + 维护者脚本 6 条 |
| 20 | `## Testing` | `## 测试` | 一致：5 条测试命令、夹具缺失时跳过、夹具来源、自动化脚本与审计报告位置 |
| 21 | `## Supported project types and verified scope` | `## 支持的项目类型与已验证范围` | 一致：输入格式、3 行真实工程表（ecc83/complex/kit）、合成工程、未与官方输出对比 |
| 22 | `## Known limitations` | `## 已知限制` | 一致：链接 `P1_005_KNOWN_LIMITATIONS.md` + 7 条要点 |
| 23 | `## Licensing and third-party resources` | `## 许可与第三方资源` | 一致：6 条要点（Apache-2.0、MPL SDK、不随包分发、治理、商标、非法律建议） |
| 24 | `## Contributing, security and support` | `## 参与贡献、安全与支持` | 一致：3 条要点（CONTRIBUTING/CoC、SECURITY、SUPPORT） |
| 25 | `## Author and contact` | `## 作者与联系方式` | 一致：作者、邮箱、候选/未发布状态、目标仓库（仅本地 remote 配置） |
| 26 | `## Acknowledgements` | `## 致谢` | 一致：Tauri/React/Vite/TS/Three.js/Rust、KiCad WebView、DeepSeek Harness、无外部贡献者 |

**结构统计（`readme-align-report.json`）：**

| 指标 | README.md | README.zh-CN.md | 结果 |
|---|---:|---:|---|
| 字节 / 行数 | 29,665 / 443 | 27,753 / 280 | 中文更紧凑（正常） |
| 标题（H1+H2+H3） | 26 | 26 | 一致 |
| 链接出现次数 | 33 | 33 | 一致（除语言锚点，见 §5） |
| 图片引用 | 8 | 8 | 顺序与路径完全一致 |
| 表格行 | 34 | 34 | 一致 |
| 代码块 | 4 | 4 | 一致 |
| 数字 token 集合差异 | — | — | EN-only=∅，ZH-only=∅ |
| 要点数（Implemented/Partial/Planned/Not/limits/licensing/contrib） | 12/6/5/5/7/6/3 | 12/6/5/5/7/6/3 | 一致 |

## 3. 双语切换与作者/联系方式

| 检查项 | README.md（EN） | README.zh-CN.md（ZH） | 结果 |
|---|---|---|---|
| 顶部切换 | L5 `[English](README.md) · [简体中文](README.zh-CN.md)` | L5 同 | 双向可用：EN→ZH 指向 `README.zh-CN.md`，ZH→EN 指向 `README.md` |
| 顶部作者/邮箱 | L7 `**Author: Lei Meng** · **Email: [evangel2022@163.com](mailto:evangel2022@163.com)**` | L7 `**作者：Lei Meng** · **邮箱：[evangel2022@163.com](mailto:evangel2022@163.com)**` | 一致；mailto 可用 |
| "Author and contact" 章节 | 独立章节，作者 + 邮箱 mailto + 候选状态 + 目标仓库 | 对应独立章节 | 一致 |
| 页脚 | `[English](README.md) · [简体中文](README.zh-CN.md) · [Author: Lei Meng](mailto:evangel2022@163.com)` | 对应中文页脚 + 同一 mailto | 一致，双向切换 + 作者 mailto |
| 姓名出现次数 | 6 | 6 | 一致 |
| 邮箱字符串次数 | 7 | 7 | 一致 |
| `mailto:` 次数 | 3 | 3 | 顶部、作者章节、页脚 |
| 其他邮箱 | 0 | 0 | 仅授权邮箱 `evangel2022@163.com` |
| 作者/版权与文件一致 | `package.json` author=`Lei Meng <evangel2022@163.com>`、`NOTICE`/`COPYRIGHT`=`Copyright (c) 2026 Lei Meng` | 同 | 一致 |

> 注：本审计正文避免复述未经授权的用户名/路径字面量；仅使用授权邮箱与公开作者名。`evangel2022@163.com` 与目标仓库 URL `https://github.com/evangel2022/OpenPCB-AI.git` 是 README 中仅有的身份相关字符串；后者在 README/CHANGELOG 中均存在且属预期（仅本地 remote 配置、未发布）。

## 4. 截图、图注与来源

### 4.1 文件与引用核对

8 张 PNG 均由两份 README 以 `assets/screenshots/<name>.png` 引用；顺序一致：dashboard、schematic-editor、pcb-layout-editor、pcb-3d-viewer、ai-assistant、design-check、kicad-proview、workflow-bom。全部存在，PNG 签名有效，均为 **1600×960**；`assets/screenshots/SHA256SUMS.txt` 校验 8/8 一致；`provenance.json` 记录 final = raw 字节一致（无裁剪/修图/AI 生成/HTML 重绘）。

| # | 文件 | 字节 | SHA-256（前 16 位） | 画面实查要点 | README 图注/声明是否相符 |
|---:|---|---:|---|---|---|
| 1 | `dashboard.png` | 221,303 | `877f6e44cac03336` | 24V→5V 3A Demo 工作台；UI DEMO、Not Electrically Validated；16 器件 / 10 网络 / 2 层 | 相符：演示工作区概览，非验证设计 |
| 2 | `schematic-editor.png` | 208,683 | `38d26d613a23a8f0` | Buck_Converter 页；"仅示意：未建立真实电气连接关系" | 相符：演示画布，非 KiCad 原理图编辑器 |
| 3 | `pcb-layout-editor.png` | 438,041 | `138c772f633561da` | "Demo Layout · 演示数据"；16 器件列表；40×30 mm | 相符：演示布局画布，非完整布局/布线编辑器 |
| 4 | `pcb-3d-viewer.png` | 295,175 | `e9e11b5a16cab9c6` | "演示级 3D 参数化占位模型（非厂商 STEP 模型…）"；16 器件 / 10 网络 | 相符：参数化占位模型，非 STEP/非第三方 |
| 5 | `ai-assistant.png` | 508,757 | `d11837152cfccf78` | "AI 设计助手 Demo"、"演示模式"、待审核提案 "Move C4 closer to +5V output" | 相符：提案模拟，无真实模型 API、未执行修改 |
| 6 | `design-check.png` | 226,772 | `e3265ea052f894fd` | "Demo Results — Not a Real DRC Validation"；10 条演示发现 | 相符：演示结果，非官方 DRC/ERC；真实检查在工程工作流 |
| 7 | `kicad-proview.png` | 241,521 | `9aec527322f56201` | Pro View + KiCad WebView 2.0.5（MPL-2.0）；27 器件 / 11 网络 / 8 层；只读/不编辑/不运行 ERC/DRC/SPICE/不认证制造 | 相符：真实 KiCad WebView 只读渲染自研 Demo；查看器非编辑器 |
| 8 | `workflow-bom.png` | 218,185 | `184dd5f88888cbcb` | "演示报告 — 不生成正式制造文件"；"总体状态：未验证"；"DEMO BOM" 16 行 | 相符：demo reports & BOM preview，非真实工程工作流、非制造文件 |

- **图注与来源**：`assets/screenshots/README.md`（25,758 B，含 8 张图的中英双语图注、逐图 caveat、来源表、raw↔final 映射与复现命令）；`provenance.json`（27,280 B）：exe SHA-256 `3f72bcb9…6ed43`（与 P1-004 release 副本一致）、采集时间 2026-12-17 20:54:55–20:55:36 CST、zh-CN 界面、Tauri WebView2（非浏览器预览）、仅自研 Demo、console/page errors 0、可见文本路径扫描 0 命中。
- **中英文图注**：两份 README 的 8 条图注均为对应翻译（仪表盘/原理图/PCB/3D/AI/设计检查/Pro View/演示报告），关键限定语（提示"演示"、"非官方"、"不制造签核"）均保留；中文版"更多视图"两条图注与 lead 的英文版同义。
- **自研 Demo 范围**：仅自研 Demo；无 GPL-3.0 KiCad 官方 demo（ecc83/complex/kit）、无 KERO/inverter、无第三方 3D 模型或用户工程。
- **JSON/UI 无本地路径**：逐张目视检查 8 张图，未见盘符路径、用户名或本机目录；provenance 记录 14 张 raw 的 `pathHits=[]`（截屏前移开并恢复本机最近工程列表，无像素编辑）。
- **16/10 vs 27/11 口径（已修正）**：实查发现 6 张核心界面与 `workflow-bom.png` 的界面计数为 **16 器件 / 10 网络**（UI 演示数据集）；`kicad-proview.png` 的 KiCad WebView 解析计数为 **27 器件 / 11 网络 / 8 层**（生成的 `OpenPCB-Demo.kicad_pcb`）。初版英文 README 曾把 27/11 归于"六个核心界面"，docs5 报告后 lead 已修正：Screenshots 引言明确 16/10（UI 演示数据集）与 27/11（Pro View 的 KiCad Demo）；Implemented → Self-authored Demo 也注明 UI 工作区使用独立的 16/10 演示数据集。中文版已同步（见 §7 变更记录）。`assets/screenshots/README.md` 的 "Demo counts" 段与之一致。

## 5. 链接检查

**README.md / README.zh-CN.md 各自 33 个 Markdown 链接**：相对文件链接 22 个（两份完全相同）、页内锚点 2 个、外部 URL 2 个、`mailto:` 3 个、以及 4 个同文件/互链（`README.md`、`README.zh-CN.md` 的顶部/页脚切换）。

| 类别 | EN | ZH | 解析结果 |
|---|---|---|---|
| 相对文件链接（去重 20 个目标） | 22 次 | 22 次 | **全部存在于仓库** — 见下 |
| 页内锚点 | `#known-limitations`、`#what-it-does-not-do` | `#已知限制`、`#不做什么` | 各自指向本文件对应 `##` 标题；GitHub 中文锚点规则下有效（`#已知限制`、`#不做什么`） |
| 外部 URL | `https://tauri.app/`、`https://github.com/wayri/kicad-webview` | 同 | 预期公开链接；不参与离线校验（构建时未联网验证可达性） |
| `mailto:` | `mailto:evangel2022@163.com` ×3 | 同 | 授权作者邮箱 |
| 目标仓库 URL | 反引号内 `https://github.com/evangel2022/OpenPCB-AI.git`（非链接） | 同 | 仅本地 remote 配置、未发布；README 已声明 |

相对文件链接（两份相同，均 `OK`）：`README.md`、`README.zh-CN.md`、`LICENSE`、`NOTICE`、`COPYRIGHT`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`SUPPORT.md`、`docs/P1_005_KNOWN_LIMITATIONS.md`、`docs/LICENSING.md`、`docs/THIRD_PARTY_NOTICES.md`、`docs/DISTRIBUTION_POLICY.md`、`docs/README_CONTENT_AUDIT.md`、`docs/PUBLICATION_EXCLUSION_AUDIT.md`、`assets/screenshots/README.md`、`assets/screenshots/{dashboard,schematic-editor,pcb-layout-editor,pcb-3d-viewer,ai-assistant,design-check,kicad-proview,workflow-bom}.png`。

**候选包布局下的有效性**：源码候选与二进制候选均把 `docs/` 与 `assets/screenshots/` 放在包根下（与仓库相对布局一致），因此 README 的相对链接在包内同样可解析；`README.md`/`README.zh-CN.md` 位于包根；`docs/README_CONTENT_AUDIT.md`、`docs/PUBLICATION_EXCLUSION_AUDIT.md`、`docs/P1_005_KNOWN_LIMITATIONS.md` 均在两个候选的 `docs/` 中（待 §8 用 ZIP 条目复核）。二进制候选的 `docs/` 额外含 `LICENSE_AUDIT.md`、`DEPENDENCY_LICENSE_AUDIT.md`（源码候选位于 `compliance/`），README 未直接链接它们，无影响。

**残余（非 README 链接）**：`assets/screenshots/README.md` 的 provenance 链接指向开发树专属位置（`src-tauri/target/release/…`、`artifacts/p1_005/.work/…`、`artifacts/p1_005/evidence/…`）；这些在公开源码候选/未来 Git 仓库中不随包，因此该文件内的对应链接在公开包中会失效（README 自身的用户可见链接不受影响）。属可接受的来源证据引用；已记入 §8。

## 6. 功能状态与声明准确性

### 6.1 状态标签与覆盖

- 状态定义明确：**Implemented** = 已提供并由相应测试覆盖；**Partial** = 可用但有明确限制；**Planned** = 当前未实现、仅列为可能未来工作（无日期/承诺）。中英文一致。
- **Implemented 12 条**：本地只读导入、Pro View、OpenPCB 网络关联与映射、BOM+CSV、OpenPCB 静态检查、OpenPCB 预览 Gerber/Excellon、安全的工作副本事务、双语 UI、CSP 与本地安全、自研 Demo、演示工作区页面、AI 助手（提案模拟）。其中"演示工作区页面 / AI 助手"明确标注为演示/提案模拟，未计入真实 EDA 能力。
- **Partial 6 条**：复杂多页网表/映射、3D 模型覆盖（STEP 不解码）、规模化/合成验证（仅 Node 层，桌面未测）、事务限制（无跨进程锁/fsync、未测真实断电）、平台（仅 Windows x64、Level A）、GUI 演示页面。
- **Planned 5 条**：总线/隐藏电源/重复子页、更广 KiCad 版本与 EDA 格式、STEP/更丰富 3D、真实模型辅助提案（当前不用真实模型 API）、公开发布前安全加固。
- **无夸大/无虚构指标**：对两份 README 检索 "stars / forks / downloads / users / contributors / benchmark / featured / trending / production-ready" 等，未见任何用户数、下载量、Star 数、性能基准、认证或"生产就绪"宣称；所有计数均为项目自身数据（21 条规则、27/11、16/10、160 器件、385 crate、7 npm 运行时包、SHA-256 等）。"OPEN_SOURCE_PRESENTATION_READY" 仅作为本地候选状态，并紧跟"尚未公开发布、需 Owner 批准"限定。

### 6.2 关键声明与证据交叉核对

| 声明（中英一致） | 证据 | 结论 |
|---|---|---|
| 版本 `0.3.0-rc.3`、`OPEN_SOURCE_PRESENTATION_READY` 本地候选、未公开发布、无 commit/push/tag/Release | `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 均为 `0.3.0-rc.3`；P1-005 已知限制 §0；README 多处以"local candidate / not publicly released"限定；候选与 Git 状态由 lead 的 GIT/释放报告佐证（开发树） | 一致；最终 gate 以 lead 的报告为准（docs5 未独立执行发布操作） |
| 作者/copyright：Lei Meng，`evangel2022@163.com`；项目自有代码/文档/自研 Demo/截图 Apache-2.0；第三方保留自身许可 | `package.json` author=`Lei Meng <evangel2022@163.com>`、license=`Apache-2.0`；`NOTICE`/`COPYRIGHT` 为 `Copyright (c) 2026 Lei Meng`；`LICENSE` 为 Apache-2.0；`Cargo.toml` license=`Apache-2.0`；`docs/LICENSING.md`/`THIRD_PARTY_NOTICES.md` 已含 P1-005 作者更新 | 一致；第三方依赖计数（7 npm 运行时包、385 Rust crate、5 个 MPL-2.0 运行时 crate、SBOM 669/672、SPDX 670/1,591）沿用许可审计（license5 范围），本审计未重算 |
| **21 条 OpenPCB 规则** | `src/core/p1/checks.ts` 共 21 个 `id:` 规则（OP-PCB-* / OP-MAP-* / OP-SCH-* / OP-GEO-* / OP-NETLIST-*） | 一致 |
| 静态检查"非 KiCad 官方 DRC/ERC"、无 PASS 结论 | README 顶部/功能/限制多处声明；`docs/DRC_ERC_CAPABILITIES.md` 与 `docs/P1_005_KNOWN_LIMITATIONS.md` 一致；截图为演示 DRC 页面且带 "Not a Real DRC Validation" | 一致；未将 OpenPCB 检查表述为官方工具 |
| Gerber/Excellon 为 **OpenPCB Preview**、**非制造签核**、不得未经独立验证送厂 | README 功能、限制、不做什么、许可多处声明；`docs/GERBER_EXPORT.md` 同样声明；截图 workflow-bom 明确"不生成正式制造文件" | 一致 |
| AI 助手 = 提案模拟；不调用真实模型 API；不修改真实工程 | README 顶部、痛点表、Implemented、不做什么、截图说明一致；`ai-assistant.png` 界面为 "Demo/演示模式" 的待审核提案；`P1_005_KNOWN_LIMITATIONS` 亦声明 | 一致；无"真实 AI 自主设计"暗示 |
| 27 器件 / 11 网络 KiCad Demo；2 层设计/8 层叠层、A5 原理图 | `kicad-proview.png` 实际显示 `器件 27 / 网络 11 / 层 8`，板面 `24V / 5V 3A BUCK DEMO / NOT FOR MANUFACTURE`；`public/kicad-demo/OpenPCB-Demo.kicad_pcb` 存在（41,240 B）；`assets/screenshots/README.md` "Demo counts" | 一致（修正后） |
| 16 器件 / 10 网络 UI 演示数据集 | `dashboard.png`、`pcb-layout-editor.png`、`pcb-3d-viewer.png`、`workflow-bom.png` 界面实查；`assets/screenshots/README.md` 明确两套表示 | 一致（修正后） |
| 3D 查看器为参数化占位模型；Pro View 真 WRL/GLB、STEP 仅显示不解码 | README 与 `pcb-3d-viewer.png` 界面横幅、`kicad-proview.png` 说明一致；`P1_005_KNOWN_LIMITATIONS` 说明 WRL/GLB 与 STEP 范围 | 一致 |
| 真实工程验证数字（ecc83 13/13 网 33/33 脚；complex 39/29；kit 336 有引脚网 244/86/6/0/1；6 处差异仅报告） | 与 `P1_004`/P1-005 限制文档、历史独立验证报告的既有结论一致（历史报告为内部证据、不在候选包；本审计未重跑） | 一致（沿用既有验证；非 docs5 重测） |
| 合成规模 500 器件 / 8 层仅 Node 层；最大真实 160/4；Level A only；Linux/macOS 未测 | README Partial/Known limitations 明确"未测试"；与限制文档一致 | 一致；无扩大验证范围的表述 |
| 事务四类结构化编辑；工作副本；无跨进程锁/fsync；真实断电未测 | README 与 `P1_005_KNOWN_LIMITATIONS`、`docs/PROJECT_TRANSACTION_SAFETY.md` 一致 | 一致 |
| "测试覆盖"（Implemented 定义） | 静态核对测试文件与 `package.json` 脚本存在；实际全量回归结果由 task-19 `BUILD_TEST_REPORT.md` 记录（候选构建后） | **待 task-19 运行时证据**；README 指向该开发树报告，未声称 docs5 已验证 |
| npm 脚本（`build:rc`/`package:source`/`verify:presentation`/`test:e2e`/`test:clean-env`/`test:smoke:*`/`test:source` → P1-005 脚本；`build:release` → p1_004 脚本） | `package.json` 实查：上述脚本均已指向 `p1_005-*`（`build:release` 保持 `p1_004-build-release.ps1`，README 已注明） | 一致（构建前复核；`scripts/p1_005-e2e.mjs`、`p1_005-clean-env.mjs`、`p1_005-smoke.mjs`、`p1_005-verify.mjs`、`p1_005-source-verify.mjs` 处于交付中，见 §8） |

### 6.3 非声明 / 范围限制的显著性

- 顶部 scope 框、Screenshots 引言、Feature status 的 demo 说明、What it does not do、Known limitations、Licensing 与 Acknowledgements 均重复关键非声明（非 KiCad 替代、非官方 DRC/ERC、非制造签核、非自主 AI、仅自研 Demo、未公开发布），未把演示页面包装为真实 EDA 能力。
- 未声称拥有 KiCad 商标/官方关联；明确独立项目、无背书。
- 未发布虚构的版本 tag、下载链接或 Release 资产；包名与 `%APPDATA%`/`%LOCALAPPDATA%` 仅描述本地运行数据位置，属事实说明。

## 7. 本地路径、邮箱与敏感信息

| 检查 | README.md | README.zh-CN.md | 结论 |
|---|---|---|---|
| 本机绝对路径（盘符仓库/用户目录、`/Users/`、`/home/`） | 无 | 无 | 通过；仅有 `%APPDATA%\com.openpcb.ai\`、`%LOCALAPPDATA%\com.openpcb.ai\` 等 Windows 环境变量路径（有意公开的运行说明） |
| 用户/机器名、令牌、密钥 | 无 | 无 | 通过 |
| 邮箱 | 仅 `evangel2022@163.com`（7 次） | 同 | 通过；无其他邮箱 |
| 外部链接 | `tauri.app`、`github.com/wayri/kicad-webview`、目标仓库 `github.com/evangel2022/OpenPCB-AI.git` | 同 | 均为预期公开信息；目标仓库为本地 remote 配置、未发布 |
| 截图内可见路径/用户名 | 8 张图目视检查未见；provenance 记录 `pathHits=[]`（14 raw） | — | 通过 |
| 截图 README / provenance 中的扫描词元 | 见 §8 待办 | — | **打包扫描残余（非本地路径泄漏）**：其中用于说明"零命中"的 username 词元与用户目录示例写法会命中打包脚本的内容扫描；已报告 lead，需改为中性措辞（不改变证据事实） |

## 8. 未解决问题、残余风险与待办

| # | 事项 | 状态 / 建议 |
|---|---|---|
| U1 | ~~`assets/screenshots/README.md` 与 `provenance.json` 触发打包扫描~~ | **已解决（lead 2026-12-17 修订）**：用户目录示例与 username 词元改为中性描述；按打包脚本当前正则复测 `README.md` / `README.zh-CN.md` / `CHANGELOG.md` / `assets/screenshots/README.md` / `provenance.json` / 两份审计均 CLEAN；候选核对时再复验。 |
| U2 | `assets/screenshots/README.md` 的 provenance 链接指向开发树 `artifacts/p1_005/**` 与 `src-tauri/target/release/**`（公开包不随带） | 可接受：来源证据仅存开发树；README 用户可见链接不受影响。若要求公开包内零死链，可改为纯文本路径说明。 |
| U3 | 运行时回归证据（全量单测/E2E/clean-env/构建/候选校验）尚未由 task-19 完成；README 的"covered by corresponding tests"依赖 P1-004 rc.3 既有回归 + P1-005 候选复验 | 待 task-19 `BUILD_TEST_REPORT.md`（开发树）与 lead 的候选验证；本审计为静态/内容审计，不宣称替代运行时证据。 |
| U4 | 候选 ZIP 实际条目（是否含 8 PNG + 图注、两份 README、公开 docs 白名单、排除全部 33 个内部文档） | **v1 已核验**（见 §9）：源码候选 15/15 公开 docs、8/8 PNG、0 排除项；二进制候选 17 docs（15 + LICENSE_AUDIT/DEPENDENCY_LICENSE_AUDIT）、8/8 PNG、0 排除项。二进制 v1 的 `KICAD_PROJECT_IMPORT.md` 脱敏问题见 `PUBLICATION_EXCLUSION_AUDIT.md` §6.2，待 FINAL 复验。 |
| U5 | `P1_001` 时期技术文档中的内部 `artifacts/` 引用与旧测试计数（README 本身未引用这些旧计数；属于 `docs/` 范围内残余） | 见 `PUBLICATION_EXCLUSION_AUDIT.md` §5 R2；README 已将当前限制统一指向 `P1_005_KNOWN_LIMITATIONS.md`。 |
| U6 | 外部 URL 可达性（tauri.app / kicad-webview 仓库）未在离线审计中联网验证 | 低风险；链接为项目技术栈/致谢的标准公开地址，非关键声明依据。 |

### 变更记录（审计期间）

1. lead 将两份 README 的 `P1_004_KNOWN_LIMITATIONS.md` 链接改为 `P1_005_KNOWN_LIMITATIONS.md` → 中文版同步（3 处）。
2. lead 增加 "More views" 与 `kicad-proview.png`、`workflow-bom.png` → 中文版增加"更多视图"章节与两条图注；英文版截图/链接/标题由 6/31/25 变为 8/33/26。
3. docs5 发现"六个核心界面 27 器件/11 网络"与截图实际 16/10 不符 → lead 修正英文 Screenshots 引言与 Self-authored Demo 要点；中文版同步（16/10 UI 演示数据集、27/11 Pro View KiCad Demo）。
4. lead 修正 `P1_005_KNOWN_LIMITATIONS.md` Git 状态矛盾；修正 README 包内容 `docs/` 行（最终公开文档集合）→ 中文版同步。

## 9. 候选包核对结果

核对方式：解压到 `artifacts/p1_005/.work/verify-extract/`，逐条读取条目并用 `artifacts/p1_005/.work/verify-candidates.mjs` 检查（结果 JSON：`artifacts/p1_005/.work/candidate-verify-result.json`）。不修改候选包与 P1-004/P1-003 证据。

### 9.1 源码候选 ZIP（v1 实测）

`artifacts/p1_005/source/OpenPCB-AI-0.3.0-rc.3-source.zip`（5,067,917 B，208 条目，SHA-256 `0d936338b02300c1b912bdaf31e43727bd754cc813b28632c41598b64ad94532`）：

- `README.md`、`README.zh-CN.md` 在包根，SHA-256 与仓库文件一致；`assets/screenshots/` 含 8 张 PNG + `README.md` + `provenance.json` + `SHA256SUMS.txt`；两份 README 的 8/8 图片引用在包内全部可解析。
- 两份 README 的全部相对链接在包内解析：EN 23/23、ZH 23/23（含 `docs/README_CONTENT_AUDIT.md`、`docs/PUBLICATION_EXCLUSION_AUDIT.md`、`docs/P1_005_KNOWN_LIMITATIONS.md`、`docs/LICENSING.md`、`LICENSE`、`NOTICE`、`CONTRIBUTING.md`、`SECURITY.md`、`SUPPORT.md` 等）。
- `docs/` 恰为 15 个公开允许文件（14 个 `docs/` 原件 + `TEST_FIXTURES.md`），含本审计与 `PUBLICATION_EXCLUSION_AUDIT.md`；33 个排除文档 0 个进入（含 `P1_004_KNOWN_LIMITATIONS.md`）。
- README/公开 docs/截图说明中本机路径扫描 0 命中；仅授权邮箱；`KICAD_PROJECT_IMPORT.md` 已脱敏为 `<repo>`。
- 结论：**README 内容与候选包含性 — 通过**。

### 9.2 二进制候选 ZIP（v1 实测）

`artifacts/p1_005/release/OpenPCB-AI-0.3.0-rc.3-win-x64.zip`（5,944,145 B，56 文件，SHA-256 `2a68a6e299a74691155f9989b99a4cab2567d158bfd34ba49375bdb13f1a1a75`）：

- `README.md`、`README.zh-CN.md`、8 张 PNG + 图注/来源/校验和均在包内；README 相对链接 EN 23/23、ZH 23/23 全部解析；README 与仓库文件 SHA-256 一致。
- `docs/` 17 个：15 个公开清单 + `LICENSE_AUDIT.md`、`DEPENDENCY_LICENSE_AUDIT.md`；33 个排除文档 0 个进入。
- 包根 `SHA256SUMS.txt` 55/55 匹配；README/公开 docs/截图说明本机路径扫描 0 命中（除下述 v1 问题）。
- **v1 问题**：`docs/KICAD_PROJECT_IMPORT.md` 在二进制包中未脱敏（含真实本机绝对路径）— 与 README/截图无关，但属公开文档泄漏；已报告 lead，须在构建脚本修复后重建 FINAL 并复验。详见 `PUBLICATION_EXCLUSION_AUDIT.md` §6.2。

### 9.3 结论

- 双语 README 内容、结构、身份信息、8 张真实截图与候选包含性：**通过**（源码候选 v1 完整通过；二进制 v1 的 README/截图/链接/校验和通过）。
- **FINAL 重建后**：复核两份 README 与包内文件 SHA 一致、8/8 图、链接解析、`KICAD_PROJECT_IMPORT.md` 脱敏；结果记入 `artifacts/p1_005/.work/candidate-verify-result.json` 与 lead 最终报告。

---

*本审计为工程内容审计，不构成法律意见；README 的事实与发布决定以项目所有者/lead 的最终确认为准。*
