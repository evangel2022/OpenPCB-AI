# OpenPCB AI 0.3.0-rc.3 — License, Compliance & Distribution Audit (P1-004 / WP3 + WP6)

> **P1-007 FINAL RELEASE UPDATE (2026-12-17).** This audit is carried forward from P1-005. Since then the Owner confirmed (2026-12-17) that all lawful rights in project-owned code belong to the Owner; that there are no employees, outsourced personnel or other developers contributing code; that no unauthorized third-party code is included; and that project-owned code is licensed under Apache-2.0. The Owner also granted `PUBLIC_RELEASE_GO` and authorized commit/push/tag/GitHub Release. OpenPCB AI `0.3.0-rc.3` was published as a GitHub pre-release (unsigned). An online npm audit (official npmjs registry; 275 dependencies) and an OSV Cargo audit (385 Cargo.lock packages) returned no advisories at query time — not a zero-vulnerability guarantee; see P1-007 `ONLINE_VULNERABILITY_AUDIT.md` and `LICENSE_DEPENDENCY_REVERIFY.md` in the development tree. Statements below such as "PUBLIC_RELEASE_GO not yet granted" or "OPEN_SOURCE_CANDIDATE_READY" are historical (P1-005); the P1-007 gate is `FINAL_RELEASE_GATE.md`. AI tool terms were not supplied and none were fabricated; the Owner declaration is the rights basis (engineering record, not legal advice).

| Field | Value |
|---|---|
| Task | `DSH-OPENPCB-P1-004` — Apache-2.0 open-source candidate preparation; WP3 dependency-license audit + WP6 SBOM/notices/scan support |
| Release candidate | OpenPCB AI **0.3.0-rc.3** — Windows x64 Binary Candidate `OpenPCB-AI-0.3.0-rc.3-win-x64` (+ `.zip`) and Source Candidate `OpenPCB-AI-0.3.0-rc.3-source.zip` |
| Audit date | 2026-12-17 (Asia/Shanghai) |
| Auditor | WP3/WP6 (license / dependency / SBOM / distribution audit), independent of implementation work packages |
| Baseline | `node scripts/p1_004-baseline.mjs verify` → `P1_004_BASELINE=OK` (P1-003/P1-002/P1-001/UI-005 evidence, rc.2 and prior docs immutable; verified before and after) |
| Companion reports | `DEPENDENCY_LICENSE_AUDIT.md` (detailed dependency audit; embedded in source candidate `compliance/`); working copies of `OWNERSHIP_AUDIT.md`, `RESOURCE_DISTRIBUTION_AUDIT.md`, `BUILD_TEST_REPORT.md`, `SECURITY_REAUDIT.md`, `RELEASE_GATE.md`, `P1_004_FINAL_REPORT.md` are under `artifacts/p1_004/reports/` and are **not embedded** in either candidate |
| Method | Read-only audit: refreshed npm/Rust inventories; Windows-target crate graph; actual license-text and flagged-crate manual review; SBOM (CycloneDX 1.5) + SPDX 2.3 build/validation; rc.3 default-deny whitelists + scanner over both candidates and both zip archives; baseline verify. Offline: no network installs, no npm/cargo audit, no official SBOM/SPDX validator. No Git writes, no system installs/config, no remote publish, no source/config edits. |

> **Not legal advice.** Best-effort engineering compliance record; license conclusions come from lockfiles, package/crate metadata, local license texts and manual inspection of flagged crates. No legal counsel review; no vulnerability database; no registry re-fetch. See `DEPENDENCY_LICENSE_AUDIT.md` §10 and §11 below.

> **P1-005 author/copyright update (2026-12-17; carried forward from P1-004).** The dependency set, SBOM/SPDX composition, resource exclusions and P1-004 audit findings are unchanged. The Owner supplied the author / copyright-holder identity for P1-005: **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng. For P1-005, every P1-004 statement below that left the copyright-holder legal name "pending Owner confirmation" is superseded: `NOTICE`, `COPYRIGHT`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `docs/LICENSING.md`, the READMEs and the project-level SBOM/SPDX metadata now record this identity. The P1-004 scans and file hashes cited below are historical (P1-004 candidates, frozen under `artifacts/p1_004/`); the P1-005 final verification is in `artifacts/p1_005/reports/THIRD_PARTY_AND_LICENSE_CHECK.md` (development tree, not shipped). No company, organisation, separate legal entity or other contributor is asserted; third-party components are not relicensed.

---

## 1. Executive summary

| Area | Result | Evidence |
|---|---|---|
| **Project license** | **Apache License 2.0** for project-owned code/docs/assets, authorized by the Owner. Root `LICENSE` = official apache.org text, byte-identical, SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`; `package.json`/`Cargo.toml` = `0.3.0-rc.3` + `Apache-2.0`; `NOTICE` + `COPYRIGHT` written by the Lead; SPDX headers applied to eligible project source files. | §2, `DEPENDENCY_LICENSE_AUDIT.md` §2 |
| **Third-party licenses** | **Unchanged from rc.2; not relicensed.** npm 275 (7 runtime + 268 dev), Rust 385 (root + 384; 5 MPL-2.0 runtime), KiCad WebView 2.0.5 MPL-2.0 (unmodified), SDK-embedded Three.js 0.171.0/fzstd 0.1.1/SPIKE subset. No GPL/AGPL/unknown in runtime or binary. | §3, `DEPENDENCY_LICENSE_AUDIT.md` |
| **Dependency compatibility** | **Compatible with Apache-2.0 distribution** — permissive licenses + file-level MPL-2.0; MPL notices/texts/source availability shipped; no blocker. | `DEPENDENCY_LICENSE_AUDIT.md` §4–§6, §11 |
| **Ownership / copyright** | Project-owned code with lawful provenance; Owner authorization for Apache-2.0; no external contributors/outsourced code/copied snippets identified; AI-assisted development under Owner direction. **Author / copyright holder (Owner-provided for P1-005): Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng**; no separate company/organisation/legal entity or other contributor is asserted. The P1-004 "pending Owner confirmation" wording is superseded for P1-005. | §2.2, `NOTICE`, `COPYRIGHT`, `THIRD_PARTY_AND_LICENSE_CHECK.md` (working copy, not shipped) |
| **Excluded material** | GPL-3.0 KiCad demos/derived fixtures/exports/WRL, KERO/inverter research data, all 3D models (WRL/STEP/GLB), local Python tools incl. GPL-3.0 kiutils, test data/evidence/screenshots: **local-only, not distributed** in either candidate. | §4, `DEPENDENCY_LICENSE_AUDIT.md` §8 |
| **SBOM** | CycloneDX 1.5: binary **669** components (225 `required` / 444 `excluded`); source **672** (+3 own source aggregates, 228 required / 444 excluded); both validated **PASS**; reconciled with actual deliverables. | §5, `compliance/SBOM/` |
| **SPDX** | SPDX 2.3 JSON: **670 packages**, **1,591 relationships**; cross-checked against the SBOM and actual assets; validation **PASS**. | §5, `compliance/SPDX/` |
| **rc.3 scan** | **PASS** — binary candidate (31 files) and source candidate (file count in scan report), both directories and zip archives: required files, default-deny allowlist, forbidden extensions/dirs/content (GPL/KERO/3D/test tools/secrets/local paths), license/notice/SBOM/SPDX copies & hashes, SHA256SUMS, RELEASE_MANIFEST, BUILD_INFO, zip entry/hash verification, SBOM↔actual reconciliation. 0 critical / 0 high. Authoritative per-file hashes/timestamps: `artifacts/p1_004/license/rc3-binary-scan-report.json`, `rc3-source-scan-report.json`. | §6 |
| **Gate recommendation** | **`OPEN_SOURCE_CANDIDATE_READY`** — local open-source candidate may be redistributed under Apache-2.0 + third-party terms; **`PUBLIC_RELEASE_GO` requires explicit Owner approval, copyright-holder confirmation and the conditions in `DISTRIBUTION_POLICY.md` §6** (final gate determined by Lead/Owner). | §7, `DISTRIBUTION_POLICY.md` |

**Bottom line:** P1-004 delivered a license-compatible Apache-2.0 open-source candidate: project-owned code is Apache-2.0, third-party components keep their licenses with notices and source availability shipped, no GPL/AGPL/3D/test data is in either candidate, and SBOM/SPDX and the rc.3 whitelist scan pass. P1-005 carries this audit forward with the Owner-provided author / copyright-holder identity (Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng). The only reason the public gate is not yet fully open is procedural: explicit Owner publication approval remains pending, together with the recommended networked pre-publication checks.

---

## 2. Project licensing and ownership

### 2.1 Apache-2.0 for project-owned code

- **Owner authorization:** the project Owner formally authorized Apache-2.0 for OpenPCB AI-owned source code, documentation and project-authored assets with lawful provenance. P1-004 changes the project license from the P1-002/P1-003 proprietary/UNLICENSED internal-evaluation notice to Apache-2.0 for project-owned material.
- **Root `LICENSE`:** official Apache License 2.0 text from apache.org, unmodified, 11,358 B, SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` (verified byte-identical in both candidates).
- **Manifests:** `package.json` `"version": "0.3.0-rc.3"`, `"license": "Apache-2.0"`, `private: true` (not published to npm); `package-lock.json` root `0.3.0-rc.3`/`Apache-2.0`; `src-tauri/Cargo.toml` `version = "0.3.0-rc.3"`, `license = "Apache-2.0"`, `publish = false`; `Cargo.lock` root `0.3.0-rc.3`.
- **`NOTICE` + `COPYRIGHT`:** shipped in both candidates (and `compliance/`). For P1-005, `NOTICE` states "Copyright (c) 2026 Lei Meng" / "OpenPCB AI — authored by Lei Meng <evangel2022@163.com>", the Owner-provided author / copyright-holder identity and authorization, the Apache-2.0 license reference, and that third-party components are not relicensed. `COPYRIGHT` records the same copyright holder and enumerates the Apache-2.0 scope (source, scripts/tests, docs, self-authored demo/assets, icons/logo, parametric 3D placeholder code, screenshots of the self-authored Demo, synthetic generators) and what is **not** licensed under Apache-2.0 (KiCad WebView MPL-2.0, npm/Rust deps, system fonts, GPL-3.0 test data, KERO/inverter, 3D models, local tools, evidence). (P1-004 used "Copyright 2026 OpenPCB AI project" with a pending-holder caveat; that wording is superseded for P1-005.)
- **SPDX headers:** `scripts/p1_004-spdx.mjs` applied `SPDX-License-Identifier: Apache-2.0` to eligible project-owned source files (`src/**`, `src-tauri/src/**`, `src-tauri/build.rs`, `scripts/**`); third-party SDK, demo data, binary icons, generated `src-tauri/gen`, configs/lockfiles and docs are excluded; summary in `evidence/ownership/spdx-header-application.json`.
- **Open-source documentation:** README, CONTRIBUTING (no CLA / no copyright assignment; DCO-style sign-off; contributions Apache-2.0), CODE_OF_CONDUCT, SECURITY, SUPPORT, LICENSING, THIRD_PARTY_NOTICES, DISTRIBUTION_POLICY, KNOWN_LIMITATIONS, CHANGELOG were authored by docs4/Lead and shipped.

### 2.2 Ownership / copyright holder

- The project is project-owned code with lawful provenance: no external contributors, outsourcing, or copied third-party source snippets were identified; AI-assisted development was performed with DeepSeek Harness under the Owner's direction and formal authorization (`OWNERSHIP_AUDIT.md`, working copy not shipped; folded into `COPYRIGHT`/`NOTICE`).
- **P1-005 author / copyright holder (Owner-provided):** **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng. `NOTICE` and `COPYRIGHT` record this identity (`Copyright (c) 2026 Lei Meng`; `OpenPCB AI — authored by Lei Meng <evangel2022@163.com>`), together with the Owner authorization for Apache-2.0 and the statement that no company, organisation, separate legal entity, address or other contributor is asserted or invented. "OpenPCB AI" is the project name.
- **Superseded wording:** the P1-004 version of this audit said the formal legal name/entity of the copyright holder had not been supplied and was pending Owner confirmation. That wording is superseded for P1-005 (the frozen P1-004 documents under `artifacts/p1_004/` remain unchanged for traceability). Public release still requires explicit Owner approval (`DISTRIBUTION_POLICY.md` §6); any change to the holder details requires updating the records and rebuilding/re-scanning the candidates.

### 2.3 Third-party components are not relicensed

The Apache-2.0 project license applies **only** to project-owned material. Third-party components (KiCad WebView 2.0.5 MPL-2.0; 7 npm runtime packages; Rust crates; SDK-embedded Three.js/fzstd/SPIKE subset) remain under their original licenses. Their texts/notices are shipped in `THIRD_PARTY_NOTICES.md`, `licenses/`, `SBOM/`, `SPDX/`; `NOTICE` and `COPYRIGHT` say so explicitly. The `SBOM`/`SPDX` manifests mark own components Apache-2.0 and leave third-party licenses unchanged.

---

## 3. Resource and license matrix (per resource)

Legend: **ship** = in binary/source candidate; **embedded** = compiled/embedded into `openpcb-ai.exe`; **exclude** = local-only, must not be distributed.

| # | Resource | License | Evidence / source | Distribution | In candidates |
|---|---|---|---|---|---|
| 1 | OpenPCB AI own code, UI text, docs, scripts, tests (TypeScript/React, Rust/Tauri) | **Apache-2.0** (project-owned; Owner authorized) | root `LICENSE` (official text sha `cfc7749b…`), `NOTICE`, `COPYRIGHT`, SPDX headers, `package.json`/`Cargo.toml` | Redistribution permitted under Apache-2.0 §4 obligations (LICENSE, NOTICE, COPYRIGHT, attribution, modification notices, third-party notices) | ship (binary exe + docs); source (src/**, scripts/**, docs/**) |
| 2 | OpenPCB-Demo example (4 files) | **Apache-2.0** (self-authored) | `scripts/gen-kicad-demo.mjs`; not derived from third-party design; hashes match `public/kicad-demo/*` | Apache-2.0; illustrative demo, not manufacturing data | ship (`examples/OpenPCB-Demo/`); source `public/kicad-demo/` |
| 3 | Brand assets & illustrative UI data (icons, logo SVG, parametric 3D placeholders, mock data) | **Apache-2.0** (self-authored) | `scripts/gen-icons.mjs`, hand-written SVG, three.js primitives; mock data labelled illustrative | Apache-2.0; embedded | embedded in exe; icons in source |
| 4 | npm runtime 7: react 19.3.1, react-dom 19.3.1, scheduler 0.28.0, three 0.187.0, zustand 5.1.0 (MIT); lucide-react 1.93.0 (ISC); @tauri-apps/api 2.13.0 (Apache-2.0 OR MIT, MIT elected) | MIT / ISC / MIT | `package-lock.json`, local package LICENSE files, inventory | Permissive — retain notices; not relicensed | embedded (front-end bundle); notices §3 |
| 5 | npm dev/test/build-only 268 | MIT 199 / Apache-2.0 20 / Apache-2.0 OR MIT 12 / ISC 11 / MPL-2.0 12 (lightningcss family) / BSD-2 7 / BSD-3 3 / BlueOak 3 / CC-BY-4.0 1 (across 275) | `package-lock.json`, inventory | **Not distributed**; no binary notice obligation; 12 MPL dev packages build-time only | exclude (`scope: excluded`; build inputs in source SBOM) |
| 6 | Rust runtime — Windows x64: 208 external crates (189 linked + 19 proc-macros) | Permissive majority; **MPL-2.0 ×5**; no GPL/AGPL | `Cargo.lock`, `cargo metadata`, `cargo tree --target x86_64-pc-windows-msvc`, inventory, appendix, flagged review | Permission notices; MPL-2.0: notice + text + source availability; unmodified | embedded; notices §4; appendix; SBOM/SPDX |
| 7 | Rust build-only 17 + other-target 159 (Windows target view); target-agnostic 361 runtime / 23 build | permissive; `r-efi` MIT/Apache-2.0 elected (LGPL option not used); 32 no-file other-target crates | same + `windows-target-graph.json` | Not in the Windows exe; locked for other targets; listed `scope: excluded` | exclude (not compiled/linked); lock composition in SBOM |
| 8 | KiCad WebView 2.0.5 (`kicad-webview.min.js`, `kivi-viewer.js`) | **MPL-2.0** (© 2026 wayri) | `public/kicad-webview/` (5 upstream files; banner; unmodified); upstream `wayri/kicad-webview` tag `v2.0.5` | Ship LICENSE + THIRD-PARTY-NOTICES + TRADEMARKS + SOURCE_INFO; banner; source availability; unmodified | embedded; `licenses/kicad-webview/` binary; `public/kicad-webview/` source |
| 9 | SDK-embedded third parties: Three.js 0.171.0, fzstd 0.1.1, SPIKE geometry subset | MIT / MIT / MPL-2.0 (supplied subset) | `public/kicad-webview/THIRD-PARTY-NOTICES.md` | Covered by upstream notices; retain | embedded; notices §2 |
| 10 | KiCad official/community 3D models, `kicad-packages3D` | CC-BY-SA 4.0 + KiCad library exception (not acquired) | `docs/ASSETS_LICENSES.md`, UI-003 audit | Not used; none shipped | none |
| 11 | KiCad official demo projects (ecc83, complex_hierarchy, kit-dev-coldfire-xilinx_5213) + variants, WRL | **GPL-3.0** | `artifacts/ui005/test-projects/**` provenance + GPL-3.0 text | **Not distributed**; local tests only; GPL distribution obligations would attach if shipped → excluded | exclude |
| 12 | P1-001 derived fixture/exports (known-issues, WRL) | GPL-3.0 (derived) | `scripts/gen-p1-fixtures.mjs`; UI-005 provenance | Not distributed | exclude |
| 13 | UI-003 KERO/inverter models (8 STEP + 1 WRL) and research sandbox | Not redistributable (no open-hardware grant) | `artifacts/ui003/UI003_LICENSE_AUDIT.md` | Not distributed; never an example; excluded | exclude |
| 14 | KiCanvas (theacodes/kicanvas) | MIT (per UI-003 audit) | not bundled; research copy only | Not distributed; no obligation | none |
| 15 | Vendor STEP/WRL/GLB models (TI/ST/Nexperia/etc.) | vendor-specific; not cleared | none acquired | Not used; excluded | none |
| 16 | GLB/GLTF and all 3D models | — | none in product/candidates; no `.wrl/.step/.stp/.glb/.gltf` allowed by whitelist | **No 3D model of any kind is shipped** | none |
| 17 | Fonts | System fonts only (Segoe UI, Microsoft YaHei, Cascadia, Consolas stacks); no font files | `src/styles/tokens.css`; no font files in candidates | OS-rendered; no font license obligation | none |
| 18 | Icons/images/audio | Lucide icons via npm `lucide-react` (ISC); brand icons/logo Apache-2.0; no third-party images/audio | npm inventory; `scripts/gen-icons.mjs` | ISC notice; brand Apache-2.0 | embedded |
| 19 | Example PCB | Only self-authored OpenPCB-Demo | hashes vs `public/kicad-demo/*` | Apache-2.0; not for manufacturing | ship |
| 20 | P1-002/P1-003/P1-004 synthetic fixtures, exports, heap snapshots, E2E/performance/recovery/security evidence, screenshots, logs | project-owned test-only / internal | `artifacts/p1_00x/**` | **Not distributed**; bundled evidence excluded | exclude |
| 21 | Local Python verification tools: gerbonara 1.6.3 (Apache-2.0), pygerber 2.4.3 (MIT), **kiutils 1.4.8 (GPL-3.0)** + transitive | mixed incl. GPL-3.0 | local tools outside candidates | **Not distributed**; no Python in product; no code copied | exclude |
| 22 | Build tools/artifacts: Node 26.13.0, npm 11.20.0, cargo/rustc 1.100.0, tauri-cli 2.13.1; Vite/Vitest/ESLint/TS/Playwright (dev); `node_modules`, `dist`, `target`, `gen` | tool licenses (not shipped) | `BUILD_INFO.json`; locked inventories | Not distributed; exe built with RUSTFLAGS remap (no user/repo path) | exclude; exe ships |
| 23 | Compliance/SBOM/SPDX/notices/policy records | project-authored; third-party texts retain their licenses | `compliance/**`, reports | Shipped with candidates; must not be removed | ship |
| 24 | Milestone audit/evidence reports (OWNERSHIP, RESOURCE_DISTRIBUTION, SECURITY_REAUDIT, BUILD_TEST, RELEASE_GATE, FINAL_REPORT) and `artifacts/**` | project evidence / internal | `artifacts/p1_004/reports/**` | **Not embedded** in either candidate; working copies only | exclude |

**Excluded-resource detail (ownership audit):** every excluded resource with source, rightsholder, license and SHA-256 is catalogued in `RESOURCE_DISTRIBUTION_AUDIT.md` (working copy under `artifacts/p1_004/reports/`, not shipped); the rc.3 scanner enforces the exclusions on both candidates (no WRL/STEP/GLB/GLTF, no GPL demo data, no KERO/inverter, no test tools/evidence, only self-authored demo with matching hashes).

---

## 4. Apache-2.0 compatibility and obligations (summary)

Full analysis in `DEPENDENCY_LICENSE_AUDIT.md` §4–§6, §9:

- **Permissive** (MIT, ISC, BSD-2/3, Apache-2.0, Zlib, Unicode-3.0, Unlicense, 0BSD, CC0-1.0; dev-only BlueOak-1.0.0, CC-BY-4.0): compatible; retain copyright + permission texts. All runtime texts are in `THIRD_PARTY_NOTICES.md` / the Rust appendix.
- **MPL-2.0** (5 crates + KiCad WebView 2.0.5 + SPIKE subset): file-level copyleft; permitted inside an Apache-2.0 larger work; MPL files remain MPL-2.0; unmodified; license text, notices, source URL/checksums shipped. No modified-source publication triggered. If modified, MPL source files must be published.
- **Dual/triple licenses:** MIT/Apache-2.0 option elected (`@tauri-apps/api` MIT; `r-efi` MIT/Apache-2.0, LGPL not used and not compiled for Windows).
- **No GPL/AGPL/unknown** in runtime/build dependencies or binary. GPL-3.0 only in excluded local test data / local `kiutils`.
- **Apache-2.0 obligations:** ship `LICENSE`; retain `NOTICE`/`COPYRIGHT` (Apache-2.0 §4(d)); mark modified files; retain third-party notices; no trademark claim/endorsement. `NOTICE` records Owner authorization and the Owner-provided author / copyright holder (Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng).
- **Trademarks:** factual references only; no claim over KiCad, wayri, Tauri, React, Three.js, Lucide, Altium, Atlassian, Slack, Notion etc.; upstream `TRADEMARKS.md` shipped; no endorsement implied.

---

## 5. SBOM and SPDX (summary)

| Artifact | Binary candidate | Source candidate |
|---|---|---|
| CycloneDX SBOM | `SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json` — **669** components: 275 npm (7 required + 268 excluded), 385 Cargo (root + 208 Windows normal = 209 required; 17 build-only + 159 other-target = 176 excluded), SDK 1 + embedded 3, demo 4 + brand 1 = **225 required / 444 excluded**; 670 dependency entries | `compliance/SBOM/OpenPCB-AI-0.3.0-rc.3-source.cdx.json` — **672** components = 669 + **3 own source aggregates** (application source; docs/compliance; scripts/fixtures), **228 required / 444 excluded**; all 669 also present |
| SBOM support | `SBOM/README.md` (scope semantics, counts, limitations, reproduction), `SBOM/SBOM-VALIDATION.json` (**PASS**, both) | both SBOMs + README + validation under `compliance/SBOM/` |
| SPDX | `SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json` — SPDX 2.3, **670 packages** (app + 669 components), **1,591 relationships**, 7 own Apache-2.0 packages, 5 MPL-2.0 cargo packages, 666 with checksums; `SPDX/README.md`; validation **PASS** | same under `compliance/SPDX/` |
| Own components | Application metadata, workspace crate, 4 demo files, brand aggregate = **Apache-2.0** | + 3 source aggregates = Apache-2.0 |
| Third-party | original licenses unchanged; no GPL/AGPL/unknown; MPL-2.0 ×5; `r-efi` LGPL option not elected | same |
| NOT in SBOM/SPDX | GPL demos/derived fixtures/WRL, KERO/inverter, 3D models, local Python tools, synthetic fixtures, evidence/screenshots/logs, user data | same |

**Reconciliation:** inventories ↔ lockfiles ↔ SBOM ↔ SPDX ↔ actual delivered files all cross-checked (name@version sets, counts, Windows target scopes, SDK/demo/brand hashes, shipped SBOM hash vs validation report, purl-based SPDX↔SBOM cross-check). Details in `DEPENDENCY_LICENSE_AUDIT.md` §7 and `evidence/dependency/spdx-validation.json`. Official CycloneDX/SPDX validators were not available offline (own structural/consistency validation only).

---

## 6. rc.3 whitelist, scanner and scan result

**Whitelist** (`artifacts/p1_004/license/rc3-resource-whitelist.json` + `.md`):
- **Binary candidate** (`artifacts/p1_004/release/OpenPCB-AI-0.3.0-rc.3-win-x64/`): **exact 31-file allowlist**, default-deny: `openpcb-ai.exe`; root docs `README.md`, `LICENSE`, `NOTICE`, `COPYRIGHT`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `LICENSING.md`, `KNOWN_LIMITATIONS.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`, `CHANGELOG.md`; `SBOM/` primary cdx + README + validation; `SPDX/` primary spdx + README; `licenses/THIRD_PARTY_LICENSES_RUST.txt`; `licenses/kicad-webview/{LICENSE,THIRD-PARTY-NOTICES.md,TRADEMARKS.md,SOURCE_INFO.md}`; `examples/OpenPCB-Demo/{4 files}`; `BUILD_INFO.json`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt`. **No** `LICENSE_AUDIT.md`/`DEPENDENCY_LICENSE_AUDIT.md`/`RELEASE_NOTES`/SBOM source variant in the binary root.
- **Source candidate** (`artifacts/p1_004/source/OpenPCB-AI-0.3.0-rc.3-source.zip`, top folder `OpenPCB-AI-0.3.0-rc.3-source/`): explicit root file allowlist (LICENSE/NOTICE/COPYRIGHT, README, CONTRIBUTING/CODE_OF_CONDUCT/SECURITY/SUPPORT/CHANGELOG, package/lock/tsconfig/vite/eslint/index/.gitignore, `SOURCE_MANIFEST.json`, `SOURCE_SHA256SUMS.txt`); own `src/**`; `src-tauri/{src/**,Cargo.toml,Cargo.lock,build.rs,tauri.conf.json,capabilities/**,icons/**}` (no target, no gen); `public/**`; curated `scripts/**` (explicit list + `scripts/p1_004/**`); `docs/**`; `compliance/**` (LICENSE/NOTICE/COPYRIGHT, licenses/**, SBOM/**, SPDX/**, LICENSE_AUDIT.md, DEPENDENCY_LICENSE_AUDIT.md, THIRD_PARTY_NOTICES.md, DISTRIBUTION_POLICY.md). **No `artifacts/**`, `node_modules`, `target`, `dist`, `src-tauri/gen`, GPL demo data, KERO/inverter, 3D models, evidence, screenshots, `compliance/audits/`, historical P1 docs/scripts.**

**Scanner** (`artifacts/p1_004/license/scan-p1_004.mjs`; run `node artifacts/p1_004/license/scan-p1_004.mjs`):
- **Binary:** required-file coverage 31/31; allowlist/unexpected; disallowed extensions and forbidden dirs; content scan of all text + exe (ASCII + UTF-16) for GPL/demo fingerprints, KERO/inverter, local absolute paths/usernames, secret patterns; examples = self-authored demo with hashes vs `public/kicad-demo`; license/notice/SBOM/SPDX/policy/doc copies vs source hashes; SBOM structure/counts/Windows-target scope + SDK/demo hash reconciliation vs delivered files; SPDX structure/counts + purl cross-check with shipped SBOM; notice/policy markers; JSON parsing; BUILD_INFO (version, exe hash/bytes, toolchain, remap build command, Apache-2.0/Owner-approval posture, source snapshot hashes incl. SDK/demo/SOURCE_INFO vs current repo); SHA256SUMS recomputation + full coverage; RELEASE_MANIFEST entries/bytes/hashes/coverage; zip entries + extraction and per-file hash comparison; BUILD_OUTPUT cross-check; baseline verify.
- **Source:** zip top folder/entries/extraction hashes; required-file coverage; default-deny allowlist (unexpected files, forbidden dirs/extensions/prefixes); content scan of all text for GPL/demo data fingerprints, KERO/inverter, local absolute paths/usernames, secrets (GPL/exclusion mentions allowed only in explanatory docs/compliance/scripts with context, data-like paths always rejected); lockfiles == current repo + version 0.3.0-rc.3 + Apache-2.0; Apache LICENSE sha; demo hashes; SDK 5 upstream files + authored SOURCE_INFO; compliance copies vs frozen `artifacts/p1_004/compliance/` (LICENSE_AUDIT/DEPENDENCY/SBOM/SPDX/licenses/notices/policy); source SBOM + validation; source manifest/SHA256SUMS recomputation; prohibited `compliance/audits/`; baseline verify.

**Final scan result (stable): PASS.** Both the binary candidate and the source candidate (directories + zip archives) pass the rc.3 whitelist/exclusion/content/notice/SBOM/SPDX/integrity scan with **0 critical / 0 high**. Info-level items are GPL/demo names appearing only in explanatory exclusion/audit text in shipped docs (reviewed: text only, no GPL data files), plus expected manifest/metadata notes. Authoritative per-file sizes/SHA-256, exe hash, zip hashes, SBOM/SPDX cross-check results, manifest coverage and finding lists are recorded in `artifacts/p1_004/license/rc3-binary-scan-report.json` and `artifacts/p1_004/license/rc3-source-scan-report.json`. This document (and the other compliance copies embedded in the source candidate) was frozen **before** the final scan; the scan addendum is appended only to the working copy under `artifacts/p1_004/reports/`. Any post-scan content change requires a rebuild and re-scan.

---

## 7. Distribution: what ships, and gate recommendation

### 7.1 Binary candidate (Windows x64, 31 files)

Ships: `openpcb-ai.exe` (remapped build, no user/repo path); Apache-2.0 `LICENSE`, `NOTICE`, `COPYRIGHT`; notices, distribution policy, licensing, known limitations, contributing/CoC/security/support/changelog/README; primary CycloneDX SBOM + README + validation; SPDX 2.3 manifest + README; Rust license appendix; SDK license/notices/trademarks/source info; self-authored OpenPCB-Demo; `BUILD_INFO.json`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt`; sibling `.zip` (all 31 entries, hash-verified). Contains **no** GPL demo data, KERO/inverter, 3D models, test tools, evidence, source maps, logs, secrets or local paths.

### 7.2 Source candidate (`OpenPCB-AI-0.3.0-rc.3-source.zip`)

Ships: own source (`src/**`, `src-tauri/**` w/o target/gen), configs/manifests/lockfiles, tests, curated scripts (build/package/generators/fixture fetch + P1-004 tests), open-source and selected product docs (`docs/**` incl. `TEST_FIXTURES.md`), bundled KiCad WebView 2.0.5 + demo + logo, and frozen `compliance/**` (Apache-2.0 LICENSE/NOTICE/COPYRIGHT, licenses, SBOMs, SPDX, LICENSE_AUDIT, DEPENDENCY_LICENSE_AUDIT, THIRD_PARTY_NOTICES, DISTRIBUTION_POLICY). Contains **no** `artifacts/**`, node_modules, target, dist, gen, GPL demo data, KERO/inverter, 3D models, local tools, evidence/screenshots, audit reports (`compliance/audits/` rejected) or secrets/local machine paths (sanitized copies). `SOURCE_MANIFEST.json` + `SOURCE_SHA256SUMS.txt` cover all files.

### 7.3 Gate recommendation

**`OPEN_SOURCE_CANDIDATE_READY`** — the candidate is license-compatible for open-source distribution under Apache-2.0 (project code) + third-party terms (notices, MPL source availability, attribution). Redistribution of the unmodified candidate is permitted under those terms.

**`PUBLIC_RELEASE_GO` — not yet granted; conditions (Owner/Lead decision; `DISTRIBUTION_POLICY.md` §6):**
1. explicit Owner approval to publish, recorded in `RELEASE_GATE.md`;
2. author / copyright-holder record — **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng, as supplied by the Owner for P1-005 and recorded in `NOTICE`/`COPYRIGHT`, the READMEs, compliance copies and project-level SBOM/SPDX metadata;
3. final license/compliance scan PASS and candidates unmodified after scanning (this audit: **PASS**);
4. build/test regression evidence (`BUILD_TEST_REPORT.md`, `RELEASE_GATE.md`) final and consistent;
5. ownership/resource audits final (`OWNERSHIP_AUDIT.md`, `RESOURCE_DISTRIBUTION_AUDIT.md`);
6. recommended networked pre-publication checks: official CycloneDX/SPDX validator, `npm audit`/`cargo audit`/RustSec, official npm registry/lockfile confirmation (currently `registry.npmmirror.com`), upstream LICENSE retrieval for the 6 Windows-relevant no-file crates, signed/versioned publication;
7. no unresolved high/critical findings in the security re-audit or license audit.

Final gate is determined by the Lead/Owner. If any candidate content changes after the final scan (exe, docs, notices, SBOM, SPDX, examples, manifests), rebuild + re-scan + refresh gate evidence.

---

## 8. Residual risks and limitations

See `DEPENDENCY_LICENSE_AUDIT.md` §10 for detail. Summary:

1. **38/384 Rust crates without standalone license file** — best-effort attribution (SPDX + repo + standard text); 6 Windows-relevant, 32 other-target; no GPL/unknown. Fetch upstream license files before public release if strict per-crate copyright lines are required.
2. **MPL source availability via upstream URLs** — crates.io exact versions/checksums + GitHub `v2.0.5`; offline audit did not re-verify upstream; unmodified use → no new source-publication duty.
3. **No vulnerability scan** — npm audit/cargo audit/RustSec not run (offline).
4. **npmmirror lockfile registry** — integrity pinned; official registry not re-checked offline; SPDX uses canonical registry.npmjs.org URLs.
5. **No official CycloneDX/SPDX validator** — own structural/consistency validation only.
6. **Not legal advice / non-mainstream terms not individually vetted** (Unicode-3.0, BlueOak dev-only, CC-BY-4.0 dev-only, Zlib, 0BSD, CC0, LLVM-exception).
7. **Author / copyright holder recorded for P1-005 (Lei Meng <evangel2022@163.com>)**; public release requires Owner approval. No separate company/organisation/legal entity or other contributor invented.
8. **Non-Windows builds** — 159 other-target crates (incl. `r-efi` LGPL option, 32 no-file crates) are not in the Windows exe; a future non-Windows release must re-evaluate them.
9. **No Git history / signed artifacts** — provenance via baseline + hashes; add VCS/signing for public release.
10. **Doc freeze** — compliance copies embedded in source candidate are frozen before final scan; scan addendum only in working copies under `artifacts/p1_004/reports/`.

---

## 9. Evidence index and reproduction

| Evidence | Path |
|---|---|
| This report | `artifacts/p1_004/reports/LICENSE_AUDIT.md` = source candidate `compliance/LICENSE_AUDIT.md` |
| Dependency license audit | `artifacts/p1_004/reports/DEPENDENCY_LICENSE_AUDIT.md` = source `compliance/DEPENDENCY_LICENSE_AUDIT.md` |
| Third-party notices / distribution policy | `artifacts/p1_004/compliance/THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md` (and `docs/` copies) |
| SBOM / SPDX | `artifacts/p1_004/compliance/SBOM/`, `artifacts/p1_004/compliance/SPDX/`, `evidence/dependency/spdx-validation.json` |
| Licenses | `artifacts/p1_004/compliance/licenses/**`; `public/kicad-webview/**`; root `LICENSE`, `NOTICE`, `COPYRIGHT` |
| Inventories / manual review / target graph | `artifacts/p1_004/evidence/dependency/**` |
| Whitelist / scanner / scan reports | `artifacts/p1_004/license/rc3-resource-whitelist.json`, `rc3-resource-whitelist.md`, `scan-p1_004.mjs`, `rc3-binary-scan-report.json`, `rc3-source-scan-report.json` |
| Ownership / resource / security / build / gate reports (working copies, not shipped) | `artifacts/p1_004/reports/{OWNERSHIP_AUDIT,RESOURCE_DISTRIBUTION_AUDIT,SECURITY_REAUDIT,BUILD_TEST_REPORT,RELEASE_GATE,P1_004_FINAL_REPORT}.md` |
| Baseline | `artifacts/p1_004/baseline.sha256`, `scripts/p1_004-baseline.mjs` (`P1_004_BASELINE=OK`) |

```powershell
# from the repository root (read-only audit; writes only artifacts/p1_004/**)
node scripts/p1_004-baseline.mjs verify
node artifacts/p1_004/license/scan-p1_004.mjs
node scripts/p1_004-baseline.mjs verify
```

*Final statement: **project-owned code is Apache-2.0 (Owner authorized; author / copyright holder for P1-005: Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng); third-party components are not relicensed and remain compatible; no GPL/AGPL/3D/KERO/test data in candidates; SBOM/SPDX valid; final P1-004 rc.3 scan PASS (P1-005 re-verification in `THIRD_PARTY_AND_LICENSE_CHECK.md`); gate recommendation `OPEN_SOURCE_CANDIDATE_READY`, with `PUBLIC_RELEASE_GO` conditional on Owner approval and the §7.3 conditions.** This document is an engineering audit record, not legal advice.*
