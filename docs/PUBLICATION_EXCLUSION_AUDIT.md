# OpenPCB AI — 文档公开范围与排除审计（Publication Exclusion Audit）

| 字段 | 值 |
|---|---|
| 里程碑 | DSH-OPENPCB-P1-005（文档治理 / 开源展示就绪） |
| 审计对象 | 仓库 `docs/` 下全部文件（审计时 45 个既有文件 + 本文件 + `README_CONTENT_AUDIT.md`），以及打包时生成的 `docs/TEST_FIXTURES.md`、根目录 `README.md` / `README.zh-CN.md` |
| 审计日期 | 2026-12-17（Asia/Shanghai） |
| 审计者 | docs5（P1-005 WP5/WP6）；最终公开决定由 lead/项目所有者确认 |
| 当前状态 | **最终公开预发布 `0.3.0-rc.3`（P1-007，已发布于 GitHub；tag `v0.3.0-rc.3`；非正式 `0.3.0`）** —— 版本仍为 rc.3，仅公开文档/README/SPDX 头修复后重建；无正式 0.3.0；未签名的 Windows 二进制；本文不构成法律建议 |
| 相关文档 | [README.zh-CN.md](../README.zh-CN.md)、[README.md](../README.md)、[README_CONTENT_AUDIT.md](README_CONTENT_AUDIT.md)、[LICENSING.md](LICENSING.md)、[DISTRIBUTION_POLICY.md](DISTRIBUTION_POLICY.md) |

> **原则：** 历史文档是项目过程记录，**不删除、不改写本地原件**；公开只通过"显式允许清单"决定进入候选包/未来公开 Git 提交的内容。`docs/` 采用 **deny-by-default（默认不公开）**：只有列入公开允许清单的文件才进入源码候选包与未来的公开 Git 提交；其余全部留在本地开发树，并由 `.gitignore` 阻止进入 Git。P1-001/P1-002/P1-003/P1-004 证据与历史文档保持字节不变（`node scripts/p1_005-baseline.mjs verify`）。

---

## P1-007 final release update（最终口径；优先于下文 P1-005 时点记录）

- **最终公开包：** `0.3.0-rc.3` 最终公开预发布（P1-007 重建；GitHub tag `v0.3.0-rc.3`，仓库/Release 见 README）；**非正式 `0.3.0`**；同一 exe `3f72bcb9…`、同一代码/依赖；仅公开 docs/README/SPDX 头修复后重建。P1-005 final（`1dbbeac2…` / `1b8000b2…`）→ P1-006 封板字节一致 → P1-007 重建 docs-fixed 发布包（最终哈希见 P1-007 发布说明/清单与 Release 资产）。
- **Canonical docs 计数：** 实存 `docs/` **48 个唯一文件 = 15 公开 + 33 排除**（0 重叠/重复/未分类遗漏）；source 包 docs **15/15**（含 `README_CONTENT_AUDIT.md`、`PUBLICATION_EXCLUSION_AUDIT.md`、`P1_005_KNOWN_LIMITATIONS.md`、`TEST_FIXTURES.md`）；binary 包 docs **17**（15 + `LICENSE_AUDIT.md` + `DEPENDENCY_LICENSE_AUDIT.md`）；两包排除文档 **0** 进入。"47" 是 `TEST_FIXTURES.md` 复制入 `docs/` 之前的 `docs/` 快照：**47 = 14 retained + 33 excluded**；复制后 48 = 15 + 33（15 公开 = 14 + `TEST_FIXTURES.md`）。**allowlist 保持 15 项不变**。详见 P1-006 `DOCS_COUNT_RECONCILIATION.md`。
- **F1/F2 已修复：** 根 `SECURITY.md`/`SUPPORT.md`/`CONTRIBUTING.md` → `docs/P1_005_KNOWN_LIMITATIONS.md`；`assets/screenshots/README.md` 开发树链接改为纯代码路径（包内 `provenance.json`/`SHA256SUMS.txt` 保留）。**F-01 已修复：** 4 个 `scripts/p1_005-*.mjs`（及 P1-006/P1-007 维护脚本）加 SPDX 头，无逻辑变更。
- **v1/FINAL 历史说明：** 下文 §5/§6 记录的二进制 v1 `KICAD_PROJECT_IMPORT` 未脱敏问题已在 P1-005 FINAL 修复并经 P1-006/P1-007 复核（`<repo>` 占位、0 本机路径、0 本地路径命中）；下文"待核对/待 FINAL 复验"类表述均为 P1-005 时点记录，**P1-006 已 FINAL 验证、P1-007 已重建发布**，以 P1-007 最终验证与 Release 资产为准。
- **发布状态：** `PUBLIC_RELEASE_GO` 已由 Owner 于 2026-12-17 授予；仓库公开、commit/push/tag `v0.3.0-rc.3`/GitHub Release 已执行；Owner 声明：自有代码全部合法权利归 Owner、无雇员/外包/其他开发者贡献、无未获授权第三方代码、自有代码 Apache-2.0。E05 AI 工具条款未提供/不编造，状态 **NOT VERIFIED**；在线 npm/Cargo 漏洞审计已执行（非零漏洞保证）；二进制未签名。
- 下文 §1–§6 为 P1-005 审计时点记录（逐文件决定/allowlist 仍然有效；`候选包状态` 列的"已核验"指 P1-005/P1-006 包；P1-007 重建后同一 allowlist 重新核验，结果见 P1-007 报告）。

---

## 1. 公开 / 排除规则

### 1.1 排除规则（denylist，命中任一即不公开）

| # | 规则 | 典型文件 |
|---|---|---|
| E1 | 内部里程碑报告、验收/实现报告：`P1_001_*`、`P1_002_*`、`P1_003_*`、`ACCEPTANCE_REPORT*`、`P1_004_KNOWN_LIMITATIONS.md`（已被 P1-005 版取代） | `P1_001_*`、`P1_002_*`、`P1_003_*`、`ACCEPTANCE_REPORT*`、`P1_004_KNOWN_LIMITATIONS.md` |
| E2 | 内部独立验证、测试记录、稳定性/性能/安全/许可证审计、发布准入、风险与内部问题记录 | `P1_002_*_VALIDATION.md`、`P1_002_LOCAL_SECURITY_AUDIT.md`、`P1_001_PERF_REPORT.md`、`P1_002_STABILITY_REPORT.md`、`P1_002_THIRD_PARTY_LICENSE_AUDIT.md`、`RISKS.md` |
| E3 | 前 P1-004 专有期历史文档（`MVP_*`，rc.1 内部评估期） | `MVP_DEMO_SCRIPT.md`、`MVP_KNOWN_LIMITATIONS.md`、`MVP_RC_README.md`、`MVP_RELEASE_GUIDE.md` |
| E4 | 历史素材/许可证清单与发布清单，或含本机绝对路径/机器细节/内部证据位置 | `ASSETS_LICENSES.md`、`RELEASE_MANIFEST.sha256`、`UI_ARCHITECTURE.md`（若未修订）、`SECURITY_LOCAL_PROJECTS.md`（若未修订） |
| E5 | 内部产物/证据/日志/测试夹具/本地工具：`artifacts/**`、`.work/**`、`*.log`、GPL-3.0 KiCad 官方 demo 与派生夹具、KERO/inverter 数据、第三方 3D 模型、本地 python 工具 | 整目录排除（`.gitignore` 已有 `artifacts/`、`.work/`、`*.log`） |
| E6 | 含真实本机绝对路径且未脱敏的文档。当前唯一命中：`KICAD_PROJECT_IMPORT.md`（打包时由打包脚本脱敏为 `<repo>`）；`KICAD_MANIFEST_SPEC.md` 仅含格式示例占位 `E:\...\project`（非本机真实路径） | `KICAD_PROJECT_IMPORT.md`（脱敏后保留） |

### 1.2 公开规则（allowlist，可重复执行）

公开文档 = **下列显式清单**（最终决定，lead 2026-12-17 确认）；脚本/复核者按此清单与源码候选 ZIP 的条目逐项比对，任何清单外 `docs/*` 文件出现即视为失败：

```
LICENSING.md
THIRD_PARTY_NOTICES.md
DISTRIBUTION_POLICY.md
P1_005_KNOWN_LIMITATIONS.md
README_CONTENT_AUDIT.md
PUBLICATION_EXCLUSION_AUDIT.md
KICAD_MANIFEST_SPEC.md
KICAD_PROJECT_IMPORT.md          # 打包时必须脱敏本机路径 → <repo>
NETLIST_AND_COMPONENT_MAPPING.md
BOM_EXPORT.md
DRC_ERC_CAPABILITIES.md
GERBER_EXPORT.md
PROJECT_TRANSACTION_SAFETY.md
GRAPHICS_STANDARD.md
```

附加打包项：`docs/TEST_FIXTURES.md`（由 `scripts/p1_004/FIXTURES.md` 在打包时复制，不在本地 `docs/` 原件中）；根目录 `README.md`、`README.zh-CN.md`、`LICENSE`、`NOTICE`、`COPYRIGHT`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`、`SUPPORT.md`、`CHANGELOG.md`、`assets/screenshots/**`。

> **排除决定（lead 2026-12-17 确认）：** 以下 4 个历史文档**不进入**公开候选包/未来公开 Git，本地原件保留：`EDA_WORKFLOW_CAPABILITIES.md`（P1-001 里程碑交付总览，引用未公开的验收报告与内部证据）、`UI_ARCHITECTURE.md`（UI-002 原型期架构，指向 mock 服务/无服务端，已过时且引用未公开文档）、`SECURITY_LOCAL_PROJECTS.md`（UI-005 时期安全模型，其中"CSP 维持 null"与"UNC 允许读取"已与当前实现不符）、`RISKS.md`（UI 原型风险登记册，Scope 仅 DSH-OPENPCB-UI-002）。理由详见 §2 各行与 §5；`P1_004_KNOWN_LIMITATIONS.md` 亦排除（已被 `P1_005_KNOWN_LIMITATIONS.md` 取代）。二进制候选包的 `docs/` 额外包含 `LICENSE_AUDIT.md`、`DEPENDENCY_LICENSE_AUDIT.md`（源于 `compliance/`；源码候选包中位于 `compliance/`），属公开合规材料。

### 1.3 建议的 `.gitignore` 文档规则（供 lead 写入仓库根 `.gitignore`）

```gitignore
# Internal / historical docs — keep locally, never publish
docs/P1_001_*.md
docs/P1_002_*.md
docs/P1_003_*.md
docs/P1_004_KNOWN_LIMITATIONS.md
docs/MVP_*.md
docs/ACCEPTANCE_REPORT*.md
docs/ASSETS_LICENSES.md
docs/RELEASE_MANIFEST.sha256
```

已有规则继续生效：`artifacts/`、`.work/`、`*.log`、`node_modules/`、`dist/`、`src-tauri/target/`、`.env*`、`*.pem`、`*.key`、`.tools/`、`.venv/`、`__pycache__/`。脚本/复核要求：`.gitignore` 使用 `docs/P1_001_*.md` 等模式后，`git status --ignored`（由 lead 在初始化后的本地 Git 仓库验证）不得把上述内部文档列为可提交；`docs/P1_005_KNOWN_LIMITATIONS.md`、公开产品文档与两份审计文档**不得**被忽略。历史文件仍保留在本地磁盘，仅不进入 Git 与候选包。

---

## 2. 逐文件审计表

**列说明**：`公开建议` = 保留 / 排除 / 待确认（审计建议）；`候选包状态` = 该文件是否实际进入 P1-005 源码候选包（`待核对` 于候选构建后按 ZIP 条目列表更新为 `进入` / `未进入`；构建前为计划状态）。

| 文件路径 | 文件用途 | 公开建议 (保留/排除/待确认) | 判断依据 | 候选包状态 |
|---|---|---|---|---|
| `docs/ACCEPTANCE_REPORT.md` | UI-002 最终验收报告（DSH-OPENPCB-UI-002，含内部状态/评分/验收矩阵） | 排除 | E1：内部验收报告；含本机绝对路径 | 未进入（已核验） |
| `docs/ACCEPTANCE_REPORT_P1_001.md` | P1-001 验收报告（PASS_WITH_LIMITATIONS、内部任务/证据/性能） | 排除 | E1：内部验收报告；含本机绝对路径、内部证据路径 | 未进入（已核验） |
| `docs/ACCEPTANCE_REPORT_P1_002.md` | P1-002 验收报告（内部独立验证/发布准备结论） | 排除 | E1：内部验收报告；含本机绝对路径 | 未进入（已核验） |
| `docs/ACCEPTANCE_REPORT_UI002.md` | UI-002 验收报告（图形系统/AI 悬浮化） | 排除 | E1：内部验收报告；含本机绝对路径 | 未进入（已核验） |
| `docs/ACCEPTANCE_REPORT_UI004.md` | UI-004 验收报告（KiCad WebView 只读视图接入） | 排除 | E1：内部验收报告 | 未进入（已核验） |
| `docs/ACCEPTANCE_REPORT_UI005.md` | UI-005 验收报告（真实 KiCad 导入/本地审阅） | 排除 | E1：内部验收报告；含本机绝对路径 | 未进入（已核验） |
| `docs/ASSETS_LICENSES.md` | UI 原型/P1-002 素材来源与许可证历史清单 | 排除 | E4：历史素材清单；含本机绝对路径；已被 `LICENSING.md` / `THIRD_PARTY_NOTICES.md` 取代 | 未进入（已核验） |
| `docs/BOM_EXPORT.md` | BOM 生成与 CSV 导出实现说明（P1-001 技术文档） | 保留 | 技术实现说明；无本机绝对路径/个人数据/密钥；仍引用内部 `artifacts/p1_001/...` 与旧测试计数（见 §5 残余风险 R2） | 进入源候选 + 二进制（已核验） |
| `docs/DISTRIBUTION_POLICY.md` | 当前公开发布政策（许可范围、门禁、分发边界、作者/版权） | 保留 | 公开合规文档；P1-005 已更新作者/版权；无本机路径 | 进入源候选 + 二进制（已核验） |
| `docs/DRC_ERC_CAPABILITIES.md` | DRC/ERC 能力与 OpenPCB Static Checks（21 规则、非官方声明、限制） | 保留 | 技术实现说明；明确"非 KiCad 官方 DRC/ERC"；无敏感内容；引用内部证据路径（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/EDA_WORKFLOW_CAPABILITIES.md` | P1-001 里程碑能力总览/入口/交付物索引（"最终状态见 ACCEPTANCE_REPORT_P1_001.md"） | 排除 | E1/E4：P1-001 里程碑交付总览，引用未公开的验收报告与 13 份内部文档/`artifacts/`；无本机路径。lead 决定排除；原件保留本地 | 未进入（已核验） |
| `docs/GERBER_EXPORT.md` | OpenPCB Preview Gerber/Excellon 导出实现、校验与限制（非制造签核） | 保留 | 技术实现说明；明确非官方/非签核；无敏感内容；引用内部 `artifacts/p1_001` 与 `P1_001_LIMITATIONS.md`（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/GRAPHICS_STANDARD.md` | UI 演示画布/3D/AI 悬浮助手的图形设计规范（UI-002 时期） | 保留 | 设计规范（演示级数值，非制造/电气验证）；无本机路径/个人数据；仍适用于 Demo 画布（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/KICAD_MANIFEST_SPEC.md` | KiCad 工程 manifest 适配规范（ScanResult → KicadProject 数据结构） | 保留 | 开发规格；仅含格式示例占位 `E:\...\project` / `E:\...\ecc83`（非本机真实路径，无机器名/用户名）；可选进一步脱敏为 `<project-root>` | 进入源候选 + 二进制（已核验） |
| `docs/KICAD_PROJECT_IMPORT.md` | 本地 KiCad 工程导入（只读）流程、边界与测试 | 保留（脱敏后） | 开发/产品文档；**含 1 处本机绝对路径**（`OPENPCB_KICAD_TEST_ROOTS` 示例，L130）→ 打包脚本必须脱敏为 `<repo>\artifacts\ui005\test-projects`（P1-004 已验证该做法，P1-005 需复验）；另有内部 `artifacts/ui005`、`scripts/ui005-*` 引用（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/LICENSING.md` | 许可地图：Apache-2.0 范围、第三方许可、作者/版权、验证方法 | 保留 | 公开合规文档；P1-005 更新作者/版权；无本机路径；原先关于 `P1_004_KNOWN_LIMITATIONS.md` 在候选包中的旧表述已由 license5/lead 修正为"当前限制文档 = `P1_005_KNOWN_LIMITATIONS.md`，P1_004 仅留开发树"（17,790 B，见 §5 R3） | 进入源候选 + 二进制（已核验） |
| `docs/MVP_DEMO_SCRIPT.md` | rc.1 内部演示脚本（含本地 GPL demo、内部测试环境说明） | 排除 | E3：前 P1-004 专有期历史文档（MVP_*） | 未进入（已核验） |
| `docs/MVP_KNOWN_LIMITATIONS.md` | rc.1 内部评估版已知限制 | 排除 | E3：MVP_* 历史文档；已被 P1-005 版取代 | 未进入（已核验） |
| `docs/MVP_RC_README.md` | rc.1 内部评估版 README | 排除 | E3：MVP_* 历史文档 | 未进入（已核验） |
| `docs/MVP_RELEASE_GUIDE.md` | rc.1 内部发布/安装指南 | 排除 | E3：MVP_* 历史文档 | 未进入（已核验） |
| `docs/NETLIST_AND_COMPONENT_MAPPING.md` | 工程数据、器件映射与网络关联实现说明（PCB 保存网络 vs 派生网表） | 保留 | 技术实现说明；明确非官方网表；无敏感内容；引用 `P1_001_BASELINE_AUDIT.md` 与 `artifacts/ui005`（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/P1_001_BASELINE_AUDIT.md` | P1-001 基线/能力探测审计 | 排除 | E1/E2：内部基线审计；含本机绝对路径 | 未进入（已核验） |
| `docs/P1_001_LIMITATIONS.md` | P1-001 限制/未测项/残余风险 | 排除 | E1/E2：历史里程碑限制文档；被 P1-005 版取代 | 未进入（已核验） |
| `docs/P1_001_PERF_REPORT.md` | P1-001 性能实测报告（含机器/进程/内存数据） | 排除 | E2：内部性能审计；机器/证据细节 | 未进入（已核验） |
| `docs/P1_002_BASELINE_AUDIT.md` | P1-002 基线冻结与发布候选审计 | 排除 | E1/E2：内部审计；含本机绝对路径 | 未进入（已核验） |
| `docs/P1_002_BOM_VALIDATION.md` | P1-002 BOM 独立验证报告 | 排除 | E2：内部独立验证/测试记录 | 未进入（已核验） |
| `docs/P1_002_GERBER_INDEPENDENT_VALIDATION.md` | P1-002 Gerber/Excellon 独立验证报告 | 排除 | E2：内部独立验证报告 | 未进入（已核验） |
| `docs/P1_002_LOCAL_SECURITY_AUDIT.md` | P1-002 路径安全与本地数据隔离审计 | 排除 | E2：内部安全审计；含本机绝对路径 | 未进入（已核验） |
| `docs/P1_002_NETLIST_INDEPENDENT_VALIDATION.md` | P1-002 网表/映射独立验证报告 | 排除 | E2：内部独立验证报告 | 未进入（已核验） |
| `docs/P1_002_STABILITY_REPORT.md` | P1-002 30+ 分钟稳定性浸泡报告 | 排除 | E2：内部测试记录 | 未进入（已核验） |
| `docs/P1_002_THIRD_PARTY_LICENSE_AUDIT.md` | P1-002 第三方许可/供应链审计（含本地工具、路径、清单） | 排除 | E2：内部许可证审计；含 13 处本机绝对路径；已被 P1-005 合规材料取代 | 未进入（已核验） |
| `docs/P1_002_TRANSACTION_RELIABILITY.md` | P1-002 事务可靠性与故障注入审计 | 排除 | E2：内部审计/测试记录；含本机绝对路径 | 未进入（已核验） |
| `docs/P1_003_CHANGELOG.md` | rc.2（P1-003）历史 changelog | 排除 | E1：历史里程碑文档；公开 CHANGELOG.md 已覆盖 | 未进入（已核验） |
| `docs/P1_003_KNOWN_LIMITATIONS.md` | rc.2 已知限制（内部 owner-review 版本，Proprietary 时期） | 排除 | E1：历史里程碑限制文档；被 P1-005 版取代 | 未进入（已核验） |
| `docs/P1_003_README.md` | rc.2 内部 owner-review README | 排除 | E1：历史里程碑 README | 未进入（已核验） |
| `docs/P1_003_RELEASE_GUIDE.md` | rc.2 内部发布指南 | 排除 | E1：历史里程碑文档 | 未进入（已核验） |
| `docs/P1_003_RELEASE_NOTES.md` | rc.2 内部发布说明 | 排除 | E1：历史里程碑文档 | 未进入（已核验） |
| `docs/P1_004_KNOWN_LIMITATIONS.md` | P1-004 时期已知限制（冻结历史；作者/版权仍为"pending Owner confirmation"措辞） | 排除 | E1：历史文档，已被 `P1_005_KNOWN_LIMITATIONS.md` 取代（lead 确认）；原件保留本地，不进入公开候选/Git | 未进入（已核验） |
| `docs/P1_005_KNOWN_LIMITATIONS.md` | **当前** rc.3 / P1-005 展示刷新版已知限制与非声明（作者/版权 Lei Meng，候选/公开发布状态） | 保留 | 当前公开限制文档；README 链接目标；无本机路径；含内部 `artifacts/` 引用属说明性（见 §5 R4）；内部 Git 表述矛盾待 lead 修正（见 §5 R1） | 进入源候选 + 二进制（已核验） |
| `docs/PROJECT_TRANSACTION_SAFETY.md` | 安全修改事务设计/安全边界/限制（P1-001 技术文档） | 保留 | 技术实现说明；无敏感内容；引用 `P1_001_LIMITATIONS.md`/`artifacts/p1_001` 与旧测试计数（见 §5 R2） | 进入源候选 + 二进制（已核验） |
| `docs/PUBLICATION_EXCLUSION_AUDIT.md` | 本文件：docs/ 公开范围、排除规则、逐文件决定与候选包核对 | 保留 | 公开治理文档（lead 明确要求进入源码候选） | 进入源候选 + 二进制（已核验） |
| `docs/README_CONTENT_AUDIT.md` | 双语 README 内容/结构/声明/截图/链接审计 | 保留 | 公开治理文档（lead 明确要求进入源码候选） | 进入源候选 + 二进制（已核验） |
| `docs/RELEASE_MANIFEST.sha256` | P1-003 历史发布清单（419 行 SHA-256） | 排除 | E4：内部发布清单/证据；无公开用途 | 未进入（已核验） |
| `docs/RISKS.md` | UI 原型（DSH-OPENPCB-UI-002）风险登记册 | 排除 | E2：内部风险登记（"Scope: UI prototype only"），R1–R20 为原型期风险，多已过时；无本机路径/个人数据。lead 决定排除；原件保留本地 | 未进入（已核验） |
| `docs/SECURITY_LOCAL_PROJECTS.md` | 本地工程安全模型（UI-005 时期） | 排除 | E1/E4：内容与当前实现不符（称 "CSP 维持 null"，实际已启用 CSP；称 "UNC/网络路径...允许读取"，实际 `kicad.rs` 拒绝 UNC/设备路径）；引用 `artifacts/ui005`。lead 决定排除；原件保留本地 | 未进入（已核验） |
| `docs/THIRD_PARTY_NOTICES.md` | 第三方组件声明/许可文本与义务（当前 rc.3） | 保留 | 公开合规文档；P1-005 已更新；无本机路径（所含邮箱为第三方许可/版权联系信息） | 进入源候选 + 二进制（已核验） |
| `docs/UI_ARCHITECTURE.md` | UI 架构与交互设计（D17 / UI-002 时期） | 排除 | E1/E4：内容已过时（"Rust shell currently owns only window hosting + demo-state persistence; all EDA-shaped behaviour is explicitly mock"、"no server"、"one zustand store" 与当前实现不符）；引用未公开 `ASSETS_LICENSES.md`、`ACCEPTANCE_REPORT_UI002.md`；无本机路径。lead 决定排除；原件保留本地 | 未进入（已核验） |

**统计（既有 45 个文件 + 本文件 + README_CONTENT_AUDIT）：** 保留（含脱敏后保留）14 个（既有 12 + 新增 2）；待确认 0 个；排除 33 个。合计 47 个。

### 2.1 打包生成/根目录附加项（非本地 `docs/` 原件）

| 文件路径 | 文件用途 | 公开建议 | 判断依据 | 候选包状态 |
|---|---|---|---|---|
| `docs/TEST_FIXTURES.md` | 测试夹具来源/获取/生成说明（打包时由 `scripts/p1_004/FIXTURES.md` 复制） | 保留 | 说明 GPL-3.0 夹具仅本地、不随包；非 `docs/` 原件，源 README 明确引用 | 进入源候选 + 二进制（已核验） |
| `README.md` | 英文项目 README（P1-005 展示刷新） | 保留 | lead 编写；公开入口 | 进入源候选 + 二进制（已核验） |
| `README.zh-CN.md` | 中文项目 README（与 EN 结构对齐） | 保留 | docs5 编写；双语入口 | 进入源候选 + 二进制（已核验） |
| `assets/screenshots/*.png`（8 张）+ `README.md` + `provenance.json` + `SHA256SUMS.txt` | 自研 Demo 真实截图、中英图注与来源 | 保留 | shots5 采集；仅自研 Demo；8 张 1600×960 PNG（6 核心 + `kicad-proview.png`、`workflow-bom.png`），SHA256SUMS 8/8 一致；provenance 记录 raw=final、无编辑、可见文本无本机路径；图注/来源见 `assets/screenshots/README.md` | 进入源候选 + 二进制（已核验） |

---

## 3. 排除文件汇总（按原因）

| 原因类别 | 文件 | 数量 |
|---|---|---|
| 内部验收/实现报告（E1） | `ACCEPTANCE_REPORT.md`、`ACCEPTANCE_REPORT_P1_001.md`、`ACCEPTANCE_REPORT_P1_002.md`、`ACCEPTANCE_REPORT_UI002.md`、`ACCEPTANCE_REPORT_UI004.md`、`ACCEPTANCE_REPORT_UI005.md`、`P1_001_LIMITATIONS.md`、`P1_001_BASELINE_AUDIT.md`、`P1_001_PERF_REPORT.md`、`P1_002_BASELINE_AUDIT.md`、`P1_003_CHANGELOG.md`、`P1_003_KNOWN_LIMITATIONS.md`、`P1_003_README.md`、`P1_003_RELEASE_GUIDE.md`、`P1_003_RELEASE_NOTES.md`、`P1_004_KNOWN_LIMITATIONS.md` | 16 |
| 内部独立验证/测试/审计记录（E2） | `P1_002_BOM_VALIDATION.md`、`P1_002_GERBER_INDEPENDENT_VALIDATION.md`、`P1_002_LOCAL_SECURITY_AUDIT.md`、`P1_002_NETLIST_INDEPENDENT_VALIDATION.md`、`P1_002_STABILITY_REPORT.md`、`P1_002_THIRD_PARTY_LICENSE_AUDIT.md`、`P1_002_TRANSACTION_RELIABILITY.md` | 7 |
| 前 P1-004 专有期历史文档（E3） | `MVP_DEMO_SCRIPT.md`、`MVP_KNOWN_LIMITATIONS.md`、`MVP_RC_README.md`、`MVP_RELEASE_GUIDE.md` | 4 |
| 历史素材/发布清单（E4） | `ASSETS_LICENSES.md`、`RELEASE_MANIFEST.sha256` | 2 |
| 历史里程碑设计/风险/安全文档（E1/E2/E4；lead 决定排除） | `EDA_WORKFLOW_CAPABILITIES.md`、`UI_ARCHITECTURE.md`、`SECURITY_LOCAL_PROJECTS.md`、`RISKS.md` | 4 |
| **排除合计** | | **33** |

> 其中 `LICENSING.md`、`DISTRIBUTION_POLICY.md` 等公开文档在正文中提及部分内部报告名称或 `artifacts/` 路径（用于说明"不随包分发"）；这是说明性的文字引用，不是可点击的相对链接，不构成资料泄漏，但会随候选包公开这些名称，属可接受的残余信息（§5 R4）。`P1_001`-era 技术文档中的内部路径/旧计数同理（§5 R2）。

## 4. 本地原件保留声明

- **未删除、未修改任何历史文档或 P1-004/P1-003/P1-002/P1-001 证据。** 审计全过程对 `docs/` 历史文件、`artifacts/p1_004/**`、`artifacts/p1_003/**` 等只读。
- 冻结基线验证：`node scripts/p1_005-baseline.mjs verify` 在审计开始前为 `P1_005_BASELINE=OK`（p1_004_deliverables 290/290、p1_003_deliverables 419/419、p1_002_evidence 3605/3605、p1_002_release 19/19、ui005_p1_001_ui003 503/503、docs_frozen_history 29/29；treeMatch=true），审计/打包完成后需再次验证（结果见 §6）。
- 排除仅作用于"是否进入公开候选包/未来 Git 提交"；本地开发树继续保留全部历史资料以维持可追溯性。
- 唯一被修改的既有文件：无（`README.md`、`.gitignore`、`package.json`、`docs/P1_005_*`、`docs/LICENSING.md` 等由 lead/license5 修改，不属于本审计者的写入范围）。

## 5. 残余风险与待处理事项

| # | 风险/问题 | 影响 | 状态 / 建议 |
|---|---|---|---|
| R1 | ~~`docs/P1_005_KNOWN_LIMITATIONS.md` 内部对 Git 状态的表述不一致~~ | — | **已解决（lead 2026-12-17 修正）**：L17/L18 已改为本地 Git 仓库已初始化、`main` 分支、`origin` 本地配置，尚无 commit/push/tag；与 README 及 L172/L247 一致（构建前复核） |
| R2 | UI-005/P1-001 时期技术文档（`KICAD_PROJECT_IMPORT`、`NETLIST_AND_COMPONENT_MAPPING`、`BOM_EXPORT`、`DRC_ERC_CAPABILITIES`、`GERBER_EXPORT`、`PROJECT_TRANSACTION_SAFETY`、`GRAPHICS_STANDARD`）引用未随包分发的 `artifacts/p1_001`/`artifacts/ui005`、`scripts/ui005-*`、`scripts/p1-e2e.mjs`、`P1_001_*` 文档与旧测试计数 | 候选包中这些路径不存在（非可点击链接，仅为行内代码），读者无法按引用复核；旧测试计数已过时 | 保留为历史实现说明时的已知残余；建议后续统一加"历史实现说明，当前限制以 P1_005_KNOWN_LIMITATIONS 为准"标注。不涉及敏感数据 |
| R3 | ~~`docs/LICENSING.md` 关于 `P1_004_KNOWN_LIMITATIONS.md` 在候选包中的旧表述~~ | — | **已解决（lead/license5 于 2026-12-17 修正）**：现明确 `P1_005_KNOWN_LIMITATIONS.md` 为当前限制文档、`P1_004_KNOWN_LIMITATIONS.md` 仅保留开发树/被取代；与 P1_004 排除决定一致 |
| R4 | 公开合规/技术文档中出现内部审计报告名（`OWNERSHIP_AUDIT.md`、`RELEASE_GATE.md`、`BUILD_TEST_REPORT.md`、`P1_004_FINAL_REPORT.md` 等）与 `artifacts/` 路径 | 仅暴露报告名称/目录约定，不含内容；部分为跨文档说明所需 | 接受；不构成敏感信息泄漏。若未来公开仓库需完全干净，可再统一措辞 |
| R5 | 4 个历史文档的内容时效性（`SECURITY_LOCAL_PROJECTS.md` 的 CSP/UNC 错误、`UI_ARCHITECTURE.md` 的 mock/无服务端描述、`RISKS.md` UI-002 风险、`EDA_WORKFLOW_CAPABILITIES.md` P1-001 里程碑索引） | 读者可能把旧描述当作当前架构/安全事实 | **已规避**：lead 决定全部排除；原件保留本地、不进入公开候选/Git，不存在误读风险 |
| R6 | `KICAD_MANIFEST_SPEC.md` 含格式示例 `E:\...\project` / `E:\...\ecc83` | 非真实机器路径，但可能被误认为本机路径 | 可接受；如打包脚本支持，建议替换为 `<project-root>` |
| R7 | 源码候选 ZIP 是否真正排除全部 33 个排除文件并包含全部公开文档/两份 README/截图/审计 | 公开候选合规性核心 | 见 §6 候选包核对结果（构建后更新） |

## 6. 候选包核对结果

核对方式：docs5 将 ZIP 解压到 `artifacts/p1_005/.work/verify-extract/`（仅工作区，不修改候选与证据），逐条读取条目列表；脚本 `artifacts/p1_005/.work/verify-candidates.mjs`，结果 JSON `artifacts/p1_005/.work/candidate-verify-result.json`。候选由 lead 构建；FINAL 重建后的哈希/复核见 lead 最终报告与上述 `.work` 结果。

### 6.1 源码候选 ZIP（v1 实测，条目清单即 FINAL 目标）

| 检查项 | 实测结果 |
|---|---|
| 文件 | `artifacts/p1_005/source/OpenPCB-AI-0.3.0-rc.3-source.zip` — 5,067,917 B，208 个条目，SHA-256 `0d936338b02300c1b912bdaf31e43727bd754cc813b28632c41598b64ad94532` |
| `docs/` 条目 | **15 个，全部在公开允许清单内**：`LICENSING.md`、`THIRD_PARTY_NOTICES.md`、`DISTRIBUTION_POLICY.md`、`P1_005_KNOWN_LIMITATIONS.md`、`README_CONTENT_AUDIT.md`、`PUBLICATION_EXCLUSION_AUDIT.md`、`KICAD_MANIFEST_SPEC.md`、`KICAD_PROJECT_IMPORT.md`、`NETLIST_AND_COMPONENT_MAPPING.md`、`BOM_EXPORT.md`、`DRC_ERC_CAPABILITIES.md`、`GERBER_EXPORT.md`、`PROJECT_TRANSACTION_SAFETY.md`、`GRAPHICS_STANDARD.md`、`TEST_FIXTURES.md`。无额外 `docs/` 文件。 |
| 排除项 | **0 个进入**：§3 的 33 个排除文件（含 `P1_004_KNOWN_LIMITATIONS.md`、`EDA_WORKFLOW_CAPABILITIES.md`、`UI_ARCHITECTURE.md`、`SECURITY_LOCAL_PROJECTS.md`、`RISKS.md`、`P1_00x_*`、`MVP_*`、`ACCEPTANCE_REPORT*`、`ASSETS_LICENSES.md`、`RELEASE_MANIFEST.sha256`）全部不在 ZIP；无 `OWNERSHIP_AUDIT`/`BUILD_TEST_REPORT`/`RELEASE_GATE` 等内部报告；无 `artifacts/`、`.work/`、`target/`、`node_modules/`；无 GPL-3.0 demo/KERO/inverter 目录；无 3D 模型/可执行文件等禁止扩展名。仅保留白名单允许的夹具生成脚本 `scripts/p1_002/gen_bom_fixtures.py`、`scripts/p1_003/scale_gen.py`。 |
| 截图 | 8 张 PNG 全在 + `assets/screenshots/README.md`、`provenance.json`、`SHA256SUMS.txt`；`README.md`/`README.zh-CN.md` 8 张图引用一致。 |
| `KICAD_PROJECT_IMPORT.md` 脱敏 | 已脱敏：`OPENPCB_KICAD_TEST_ROOTS='<repo>\artifacts\ui005\test-projects'  # local-only GPL-3.0 fixtures; not shipped`；本机绝对路径 0 命中。 |
| 本机路径扫描 | 对 README/CHANGELOG/公开 docs/截图 README+provenance 扫描：0 命中。 |
| README 相对链接（包内） | EN 23/23、ZH 23/23 全部解析；两份 README 与仓库文件 SHA-256 一致。 |
| `README_CONTENT_AUDIT.md` / `PUBLICATION_EXCLUSION_AUDIT.md` | 均在 `docs/` 中。 |

### 6.2 二进制候选 ZIP（v1 实测与修复项）

| 检查项 | 实测结果 |
|---|---|
| 文件 | `artifacts/p1_005/release/OpenPCB-AI-0.3.0-rc.3-win-x64.zip` — 5,944,145 B，56 个文件，SHA-256 `2a68a6e299a74691155f9989b99a4cab2567d158bfd34ba49375bdb13f1a1a75`（v1；FINAL 以 lead 重建后为准） |
| `docs/` 条目 | **17 个**：15 个公开清单 + `LICENSE_AUDIT.md`、`DEPENDENCY_LICENSE_AUDIT.md`（二进制包按设计把 `compliance/` 两份审计放入 `docs/`，属公开合规材料）；无其他。 |
| 排除项 | **0 个进入**（同 §6.1 列表）；无内部报告/artifacts/GPL/KERO/inverter/3D。 |
| 截图 | 8 张 PNG + `README.md` + `provenance.json` + `SHA256SUMS.txt`。 |
| 校验和 | 包根 `SHA256SUMS.txt`：55 行，55/55 匹配（0 mismatch）。 |
| README 相对链接（包内） | EN 23/23、ZH 23/23 全部解析；两份 README 与仓库文件 SHA-256 一致。 |
| **v1 发现的问题** | `docs/KICAD_PROJECT_IMPORT.md` 在 v1 二进制包中**未脱敏**（L130 仍含真实本机绝对路径；`p1_005-build-rc.mjs` 直接复制 docs 原件，内容扫描对 `docs/` 豁免而未拦截）。**已报告 lead；需在 `p1_005-build-rc.mjs` 应用与源码包相同的 `<repo>` 脱敏后重建 FINAL。** FINAL 必须复验此文件无本机路径且含 `<repo>` 占位。 |

### 6.3 结论

- 源码候选 v1：**条目与内容核验通过**（公开 docs 15/15、排除 33/33、截图 8/8、链接 23/23、脱敏通过）。
- 二进制候选 v1：条目、排除、截图、校验和、链接均通过；**唯一阻塞项为 `KICAD_PROJECT_IMPORT.md` 脱敏**，须在 FINAL 修复后复验。
- FINAL 重建后：复核 6.1/6.2 条目与脱敏/校验和/链接，结果记录于 `artifacts/p1_005/.work/candidate-verify-result.json` 与 lead 最终报告；两表"候选包状态"列按条目核验结果已更新为"进入源候选 + 二进制（已核验）"/"未进入（已核验）"。

---

*本审计是工程治理记录，不构成法律意见。公开决定权归项目所有者；排除不代表删除，历史原件保留在开发树。*
