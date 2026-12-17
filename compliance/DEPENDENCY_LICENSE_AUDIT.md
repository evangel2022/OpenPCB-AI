# OpenPCB AI 0.3.0-rc.3 — Dependency License & Compatibility Audit (P1-004 / WP3)

> **P1-007 FINAL RELEASE UPDATE (2026-12-17).** This audit is carried forward from P1-005. Since then the Owner confirmed (2026-12-17) that all lawful rights in project-owned code belong to the Owner; that there are no employees, outsourced personnel or other developers contributing code; that no unauthorized third-party code is included; and that project-owned code is licensed under Apache-2.0. The Owner also granted `PUBLIC_RELEASE_GO` and authorized commit/push/tag/GitHub Release. OpenPCB AI `0.3.0-rc.3` was published as a GitHub pre-release (unsigned). An online npm audit (official npmjs registry; 275 dependencies) and an OSV Cargo audit (385 Cargo.lock packages) returned no advisories at query time — not a zero-vulnerability guarantee; see P1-007 `ONLINE_VULNERABILITY_AUDIT.md` and `LICENSE_DEPENDENCY_REVERIFY.md` in the development tree. Statements below such as "PUBLIC_RELEASE_GO not yet granted" or "OPEN_SOURCE_CANDIDATE_READY" are historical (P1-005); the P1-007 gate is `FINAL_RELEASE_GATE.md`. AI tool terms were not supplied and none were fabricated; the Owner declaration is the rights basis (engineering record, not legal advice).

| Field | Value |
|---|---|
| Task | `DSH-OPENPCB-P1-004` — open-source candidate preparation, WP3 dependency license compatibility (+ WP6 support) |
| Release candidate | OpenPCB AI **0.3.0-rc.3** — Windows x64 Binary Candidate `OpenPCB-AI-0.3.0-rc.3-win-x64` (+ `.zip`) and Source Candidate `OpenPCB-AI-0.3.0-rc.3-source.zip` |
| Audit date | 2026-12-17 (Asia/Shanghai) |
| Auditor | WP3/WP6 (license / dependency / SBOM), independent of implementation work packages |
| Baseline | `node scripts/p1_004-baseline.mjs verify` → `P1_004_BASELINE=OK` (P1-003/P1-002/P1-001/UI-005 evidence, rc.2 and prior docs immutable; verified before and after this audit) |
| Deliverables | this report; `LICENSE_AUDIT.md`; `compliance/THIRD_PARTY_NOTICES.md`; `compliance/DISTRIBUTION_POLICY.md`; `compliance/SBOM/**` (2 CycloneDX 1.5 SBOMs + README + validation); `compliance/SPDX/**` (SPDX 2.3 JSON + README); `compliance/licenses/**` (Rust appendix, SDK license/notices/trademarks/source info); `license/` scripts, whitelists and scan reports; `evidence/dependency/**` |
| Method | Read-only audit. Refreshed npm and Rust inventories from the current `package-lock.json` / `Cargo.lock` and `cargo metadata --offline --locked`; **Windows-target graph** from `cargo tree --offline --locked --target x86_64-pc-windows-msvc`; manual inspection of flagged crates in the local cargo registry (license text, Cargo.toml, source headers, README); actual SDK/demo/brand file hashes; SBOM + SPDX built and cross-validated by own scripts; pruned rc.3 whitelists + scanner. **Offline:** no network installs, no npm/cargo audit, no registry re-fetch, no official CycloneDX/SPDX validator. No Git writes, no system installs/config, no remote publish. |
| Project license | Apache-2.0 for project-owned code (Owner authorization); third-party components **not** relicensed |

> **Not legal advice.** This is a best-effort engineering compliance record. License identifications come from lockfiles, package/crate metadata and local license texts; flagged crates were manually inspected. No external counsel, no vulnerability database and no upstream registry re-fetch were used. See §10 for limitations.

> **P1-005 author/copyright update (2026-12-17; carried forward from P1-004).** The dependency set, license conclusions, SBOM/SPDX composition and all P1-004 dependency findings are unchanged. The Owner supplied the author / copyright-holder identity for P1-005: **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng. For P1-005, every P1-004 statement below that left the copyright-holder legal name "pending Owner confirmation" is superseded: `NOTICE`, `COPYRIGHT`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `docs/LICENSING.md`, the READMEs and the project-level SBOM/SPDX metadata now record this identity. P1-004 scan results/hashes cited below are historical (P1-004 candidates, frozen under `artifacts/p1_004/`); the P1-005 final verification is in `artifacts/p1_005/reports/THIRD_PARTY_AND_LICENSE_CHECK.md` (not shipped). No company, organisation, separate legal entity or other contributor is asserted; third-party components are not relicensed.

---

## 1. Executive summary

| Question | Answer | Evidence |
|---|---|---|
| Are the shipped third-party dependencies compatible with distributing OpenPCB AI under Apache-2.0? | **Yes.** All shipped third-party licenses are permissive (MIT/ISC/Apache-2.0/BSD/Zlib/Unicode-3.0/Unlicense/0BSD/CC0) or file-level weak copyleft (**MPL-2.0**). No GPL/AGPL/SSPL/unknown license in the runtime dependencies or the binary. | §3–§5 |
| Any GPL/AGPL/unknown in runtime deps? | **None.** 0 GPL/AGPL; 0 unknown third-party licenses (the only `UNKNOWN` in the target-agnostic inventory was the project root in earlier snapshots; it is now `Apache-2.0`). GPL-3.0 exists only in **excluded local test data** (KiCad demos) and the local-only `kiutils` tool. | §3, §6, §8 |
| MPL-2.0 obligations? | 5 MPL-2.0 Rust crates (all in the Windows target normal graph; 4 linked + 1 proc-macro) and KiCad WebView 2.0.5 (MPL-2.0). **Unmodified.** License text, notices, source-availability URLs/checksums, and SDK `SOURCE_INFO.md` are shipped. MPL-2.0 is file-level: it does not relicense Apache-2.0 project code. | §5.1, §6, §9 |
| Dependency set vs rc.2? | **Unchanged.** npm **275** (7 runtime + 268 dev/test), Rust **385** (root + 384 crates.io), 5 MPL-2.0 crates, KiCad WebView 2.0.5. Exact `name@version` sets identical to P1-003. | §2 |
| Missing / unclear licenses? | 38/384 crates ship no standalone license file; all declare an SPDX license in `Cargo.toml`; none is GPL/unknown; **32 of 38 are not compiled for the Windows target**. Manual review + risk categorization in §6. No blocker. | §6.2 |
| SBOM / SPDX? | CycloneDX 1.5 SBOM **669** components for the binary (225 `required` / 444 `excluded`), **672** for the source (+3 own source aggregates); SPDX 2.3 **670 packages / 1,591 relationships**; both validations **PASS**; reconciled with the actual delivered files. | §7 |
| Recommended gate | **OPEN_SOURCE_CANDIDATE_READY — no blocking license defect.** Public release (`PUBLIC_RELEASE_GO`) still requires explicit Owner approval, copyright-holder confirmation and the conditions in `DISTRIBUTION_POLICY.md` §6. | §11 |

**Bottom line:** the rc.3 open-source candidate is license-compatible for distribution under Apache-2.0 (project code) with the recorded third-party obligations. The remaining items are **non-blocking residual risks**: 38 crates without standalone license files (best-effort attribution; 32 not compiled for Windows), MPL source availability relying on upstream crates.io/GitHub URLs, the npmmirror lockfile registry, and the absence of offline vulnerability scanning and official schema validators.

---

## 2. Scope and changes since P1-003

**P1-004 changes relevant to this audit:**

1. **Project license migration:** root `LICENSE` is now the official Apache License 2.0 text (SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`), `package.json`/`package-lock.json` root and `src-tauri/Cargo.toml`/`Cargo.lock` root declare `0.3.0-rc.3` / `Apache-2.0`; `NOTICE`, `COPYRIGHT`, open-source docs and SPDX headers were added by the Lead/docs work package. **This WP did not edit root LICENSE/NOTICE/COPYRIGHT/README/package/Cargo/source.**
2. **Own components in SBOM/SPDX/notices:** root application, workspace crate, self-authored demo and brand assets are now **Apache-2.0**; third-party components keep their original licenses.
3. **Windows-target refinement:** for the Windows x64 binary we distinguish crates actually in the Windows build graph (208 normal external, incl. 19 proc-macros → 189 linked) from 17 build-only and 159 other-target crates in `Cargo.lock`. All 385 remain in the SBOM for composition completeness.
4. **Two SBOMs + SPDX:** binary SBOM (669), source SBOM (672, adds 3 project-owned source aggregates), SPDX 2.3 manifest (670 packages).
5. **rc.3 scanner:** scans both binary and source candidates + both zips, with SBOM↔actual reconciliation.

**Unchanged third-party set:** npm 275, Rust 385, KiCad WebView 2.0.5, embedded Three.js 0.171.0 / fzstd 0.1.1 / SPIKE subset. No new npm/Cargo package, no license change in any third-party component.

---

## 3. Inventory: counts, direct vs transitive vs build/test vs bundled resources

### 3.1 npm (`package-lock.json`, lockfileVersion 3; inventory `evidence/dependency/npm-inventory.raw.json`)

| Metric | Count | Notes |
|---|---:|---|
| Lock packages | **275** | unchanged vs P1-003 |
| Direct dependencies | **26** | 6 production (`@tauri-apps/api`, `lucide-react`, `react`, `react-dom`, `three`, `zustand`) + 20 dev |
| Transitive | 249 | |
| **Runtime closure** | **7** | 6 direct + `scheduler@0.28.0` (via react-dom); bundled by Vite into the front end inside `openpcb-ai.exe` |
| **Dev/test/build-only** | **268** | Vite/Vitest/ESLint/TypeScript/Playwright/Tauri CLI etc. — **not distributed** |
| Unknown licenses | **0** | 275/275 have a `license` field |
| Packages without standalone LICENSE file | 49 | **none is runtime**; platform binaries, type stubs, test fixtures |
| Install lifecycle hooks | 0 runtime | 41 have `prepare`/`prepack`/non-lifecycle helper scripts; 2 testing-library `install:csb` helpers; no postinstall in runtime |
| Registry | `registry.npmmirror.com` for all `resolved` URLs | integrity SHA-512 carried; official registry not re-checked offline (residual risk §10) |
| Vulnerability scan | **not run** | `npm audit` requires network; offline audit |

**Runtime 7:** react 19.3.1 (MIT), react-dom 19.3.1 (MIT), scheduler 0.28.0 (MIT), three 0.187.0 (MIT), zustand 5.1.0 (MIT), lucide-react 1.93.0 (ISC), @tauri-apps/api 2.13.0 (Apache-2.0 OR MIT — **MIT elected**). All 7 have standalone license files; license texts are reproduced in `THIRD_PARTY_NOTICES.md` §3.

**Dev-only MPL-2.0 (12):** `lightningcss@1.33.0` + 11 platform binaries (`lightningcss-*`). Build-time CSS tooling only; not in the exe/binary candidate and its minified CSS output is not an MPL-covered source file. Marked `scope: excluded` in the binary SBOM; used only for building from source. Also dev-only: BlueOak-1.0.0 ×3, CC-BY-4.0 ×1 (caniuse-lite data). None is distributed in the binary.

### 3.2 Rust (`src-tauri/Cargo.lock` + `cargo metadata --offline --locked`; inventory `evidence/dependency/rust-inventory.raw.json`, target graph `windows-target-graph.json`)

| Metric | Count | Notes |
|---|---:|---|
| Cargo packages | **385** | workspace root `openpcb-ai@0.3.0-rc.3` (Apache-2.0) + **384** crates.io crates |
| Sources | 384/384 crates.io registry | no git deps, no external path deps, no `[patch]`, no vendored copies |
| Direct root deps | 5 | `tauri` 2.13.1, `tauri-plugin-dialog` 2.9.0, `serde` 1.0.230, `serde_json` 1.0.157 (normal); `tauri-build` 2.8.1 (**build**) |
| Target-agnostic lock graph (P1-003 classification) | 361 runtime-graph + 23 build-only | includes proc-macros and other-target crates |
| **Windows x64 normal graph** | **208 external** | **189 linked** into `openpcb-ai.exe` + **19 compile-time proc-macros** (not linked) |
| **Windows x64 build-only** | **17 external** | `tauri-build`, `tauri-winres`, `embed-resource`, `cc`, `winreg`, `tauri-plugin`, …; not linked |
| **Other-target (not compiled for Windows)** | **159 external** | macOS `objc2*`/`block2`/`dispatch2`, Android `ndk*`/`jni-sys-macros`, Linux `libappindicator-sys`/`dlopen2*`, UEFI `r-efi`, `winapi-*-gnu`, etc. — in `Cargo.lock` for cross-platform builds, **not in the Windows exe** |
| Unknown third-party license | **0** | root is Apache-2.0 now; no third-party `UNKNOWN` |
| Copyleft | **MPL-2.0 ×5** (all Windows normal graph: 4 linked + 1 proc-macro); no GPL/AGPL/SSPL | `r-efi` ×2 tri-license `MIT OR Apache-2.0 OR LGPL-2.1-or-later` — MIT/Apache-2.0 elected, LGPL not used, other-target (not compiled for Windows) |
| Crates without standalone license file | **38** | 5 Windows normal (4 linked + 1 proc-macro) + 1 build-only (`tauri-plugin`) + 32 other-target; none GPL/unknown; reviewed §6.2 |
| License appendix | `compliance/licenses/THIRD_PARTY_LICENSES_RUST.txt` | 599,741 B, 1,385 lines, SHA-256 `161f58f42ed052c0888cfe43b9afef43e3de835ce72cec403540a6bab9cb81e9`; 188 unique license texts covering 346 crates; §A lists 38 no-file crates; §C manifest of all 384 |
| Vulnerability scan | **not run** | `cargo audit`/RustSec unavailable offline |

**Top declared license fields (385):** MIT OR Apache-2.0 167 · MIT 95 · Apache-2.0 OR MIT 38 · Unicode-3.0 18 · Zlib OR Apache-2.0 OR MIT 16 · MIT/Apache-2.0 10 · MPL-2.0 5 · Unlicense OR MIT 4 · Apache-2.0/MIT 3 · **Apache-2.0 3** (2 crates + project root) · Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT 3 · BSD-3-Clause 2 · Zlib 2 · plus smaller combinations (MIT OR Zlib OR Apache-2.0 2, BSD-3-Clause OR MIT OR Apache-2.0 2, MIT OR Apache-2.0 OR LGPL-2.1-or-later 2, MIT OR Apache-2.0 OR Zlib 2, Unlicense/MIT 2, 0BSD OR MIT OR Apache-2.0, BSD-3-Clause AND MIT, BSD-3-Clause/MIT, Apache-2.0 AND MIT, Apache-2.0 / MIT, CC0-1.0 OR MIT-0 OR Apache-2.0, ISC, Apache-2.0 WITH LLVM-exception, `(MIT OR Apache-2.0) AND Unicode-3.0`, and the project root `Apache-2.0`). Slash forms are legacy crates.io OR notation; normalised to `OR` in SBOM/SPDX.

### 3.3 Tauri packages

| Package | Version | License | Role / binary |
|---|---|---|---|
| `tauri` | 2.13.1 | Apache-2.0 OR MIT | direct, runtime (linked) |
| `tauri-plugin-dialog` | 2.9.0 | Apache-2.0 OR MIT | direct, runtime (linked) |
| `tauri-build` | 2.8.1 | Apache-2.0 OR MIT | direct, **build-only** |
| `tauri-plugin-fs` | 2.8.0 | Apache-2.0 OR MIT | transitive runtime |
| `tauri-runtime-wry` / `tauri-runtime` / `tauri-utils` / `tauri-macros` / `tauri-codegen` | 2.14.0 / 2.13.1 / 2.11.1 / 2.8.1 / 2.8.1 | Apache-2.0 OR MIT | runtime/proc-macro |
| `wry` / `tao` / `webview2-com` / `windows` | 0.58.2 / 0.38.0 / 0.39.1 / 0.62.2 | MIT OR Apache-2.0 / MIT OR Apache-2.0 / MIT / MIT OR Apache-2.0 | runtime (linked) |
| `@tauri-apps/api` (npm) | 2.13.0 | Apache-2.0 OR MIT (MIT elected) | bundled in front end |

All Apache-2.0/MIT dual-licensed crates are used under the permissive options; the MIT/Apache texts are in the appendix and the notices. `tauri-build` and its build-only support crates are not in the exe.

### 3.4 Bundled resources and self-authored assets

| Resource | Count / size | License | Delivery |
|---|---|---|---|
| KiCad WebView 2.0.5 engine | 2 JS bundles (2,095,232 + 2,095,068 B) + LICENSE + THIRD-PARTY-NOTICES.md + TRADEMARKS.md (+ authored SOURCE_INFO.md) | **MPL-2.0** (unmodified) | embedded in `openpcb-ai.exe`; present in both candidates (`public/kicad-webview/` source; `licenses/kicad-webview/` binary) |
| SDK-bundled third parties | Three.js 0.171.0 (MIT), fzstd 0.1.1 (MIT), SPIKE geometry subset (MPL-2.0 supplied subset) | MIT / MPL-2.0 | inside SDK JS; upstream notices shipped |
| Self-authored OpenPCB-Demo | 4 files (`.kicad_pcb`, `.kicad_sch`, `project.json`, `README.md`) | **Apache-2.0** (project-owned) | `examples/OpenPCB-Demo/` in binary; `public/kicad-demo/` in source |
| Brand assets | 6 files: 4 icons, 2 logo SVGs | **Apache-2.0** (project-owned) | embedded in exe; icons in source `src-tauri/icons/` |
| Fonts | 0 files (system fonts only) | — | not distributed |
| 3D models (WRL/STEP/GLB/GLTF) | **0** | — | excluded; none shipped |
| GPL-3.0 KiCad demos / derived fixtures / exports | 0 in candidates | GPL-3.0 | local test data only; excluded |
| KERO / inverter research models | 0 in candidates | not redistributable | local only; excluded |
| Local Python verification tools | 0 in candidates | gerbonara Apache-2.0, pygerber MIT, **kiutils GPL-3.0** | local only; excluded; no code copied |
| npm dev/test 268, Rust build-only 17 + other-target 159 | in lockfiles only | permissive / MPL-2.0 (dev) / etc. | not in binary; build inputs listed in SBOM |

**Composition summary (binary SBOM, 669):** npm 275 (7 required, 268 excluded) + Cargo 385 (root + 208 Windows normal = 209 required; 17 build-only + 159 other-target = 176 excluded) + SDK 1 + SDK-embedded 3 + demo 4 + brand 1 = **669**; **225 required / 444 excluded**. Source SBOM: **672** = 669 + 3 own source aggregates (228 required / 444 excluded).

---

## 4. Per-license distribution and Apache-2.0 compatibility

### 4.1 npm (275)

| License | Count | Scope | Apache-2.0 larger-work compatibility | Obligations in shipped binary |
|---|---:|---|---|---|
| MIT | 204 | runtime 5 + dev 199 | ✅ permissive; MIT text must be included | runtime 5 texts in notices §3 |
| Apache-2.0 | 20 | dev only | ✅ compatible; Apache notices/NOTICE if any | not shipped → no binary obligation |
| Apache-2.0 OR MIT | 13 | runtime 1 (`@tauri-apps/api`) + dev 12 | ✅ choose MIT | MIT text + attribution in notices §3 |
| ISC | 12 | runtime 1 (`lucide-react`) + dev 11 | ✅ permissive; ISC text | ISC text in notices §3 |
| MPL-2.0 | 12 | **dev only** (`lightningcss` + 11 platform binaries) | ✅ file-level; build tooling only | not shipped |
| BSD-2-Clause | 7 | dev only | ✅ permissive | not shipped |
| BSD-3-Clause | 3 | dev only | ✅ permissive | not shipped |
| BlueOak-1.0.0 | 3 | dev only | ✅ permissive (not individually vetted) | not shipped |
| CC-BY-4.0 | 1 | dev only (`caniuse-lite` data) | ✅ data; attribution if redistributed | not shipped |
| GPL / LGPL / AGPL / SSPL / unknown | **0** | — | — | — |

### 4.2 Rust (385)

| License family | Count | Distribution | Compatibility / notes |
|---|---:|---|---|
| MIT / Apache-2.0 combinations (`MIT OR Apache-2.0`, `Apache-2.0 OR MIT`, `MIT/Apache-2.0`, `Apache-2.0/MIT`, `Apache-2.0 AND MIT`, `MIT OR Apache-2.0 OR Zlib`, `Apache-2.0 WITH LLVM-exception ...`, etc.) | ~245 | runtime/build/other-target | ✅ permissive; choose MIT or Apache-2.0; texts in appendix (some deduplicated) |
| MIT | 95 | mixed | ✅ permissive; texts in appendix |
| Unicode-3.0 (incl. `(MIT OR Apache-2.0) AND Unicode-3.0`) | 18 | runtime | ✅ permissive; Unicode-3.0 notice text in appendix |
| Zlib / Zlib OR ... | 16+ | runtime | ✅ permissive; Zlib text in appendix |
| Unlicense / Unlicense OR MIT | 4+ | runtime | ✅ public-domain-equivalent / MIT; texts in appendix |
| BSD-2-Clause / BSD-3-Clause (incl. `AND MIT`, `OR MIT OR Apache-2.0`, `BSD-3-Clause/MIT`) | 5+ | runtime | ✅ permissive; texts in appendix |
| Apache-2.0 | 2 external + root | runtime/build; root is project | ✅ |
| ISC, 0BSD, CC0-1.0 OR MIT-0 OR Apache-2.0 | 3 | runtime | ✅ permissive |
| **MPL-2.0** | **5** | **Windows runtime** (4 linked + 1 proc-macro) | ✅ file-level weak copyleft; permitted in larger Apache-2.0 work with notice + license text + source availability; unmodified |
| MIT OR Apache-2.0 OR LGPL-2.1-or-later (`r-efi` 5.3.0, 7.2.0) | 2 | other-target (not compiled for Windows) | ✅ MIT/Apache-2.0 elected; LGPL option not used |
| GPL / AGPL / SSPL / EUPL / CDDL / EPL | **0** | — | — |
| UNKNOWN | **0** | — | — |

### 4.3 Compatibility conclusions (Apache-2.0 project)

- **Permissive licenses** (MIT, ISC, BSD-2/3, Apache-2.0, Zlib, Unicode-3.0, Unlicense, 0BSD, CC0-1.0, BlueOak-1.0.0, CC-BY-4.0): compatible with Apache-2.0 distribution of the larger work; require retention of the respective copyright/permission/license notices. All runtime ones are reproduced in `THIRD_PARTY_NOTICES.md` / the Rust appendix.
- **MPL-2.0** (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`; KiCad WebView 2.0.5 + SPIKE subset): MPL-2.0 is a **file-level** copyleft. It expressly permits combining covered files with other code in a larger work under other terms and does not require the larger work to be MPL-licensed, as long as MPL-covered files remain MPL-2.0, their notices/license text are retained and the source of the covered files is available. The MPL files are **unmodified**; source URLs (crates.io exact versions + Cargo.lock checksums; GitHub tag v2.0.5) plus full MPL text are shipped. No source-publication obligation is triggered beyond making the unmodified upstream source available.
- **Dual/triple licenses** (`Apache-2.0 OR MIT`, `MIT OR Apache-2.0`, `r-efi`'s `MIT OR Apache-2.0 OR LGPL-2.1-or-later`, `Apache-2.0 WITH LLVM-exception OR ...`, etc.): this distribution elects the permissive option(s) (MIT/Apache-2.0); LGPL is not elected and `r-efi` is not compiled for Windows.
- **GPL/AGPL:** none in runtime or build dependencies. GPL-3.0 material (KiCad official demos, derived fixtures/exports/WRL, local `kiutils`) is **local-only test/verification material**, not distributed and not part of the SBOM components. No GPL code was copied into the project.
- **Apache-2.0 project obligations:** ship `LICENSE`, retain `NOTICE`/`COPYRIGHT`, mark modifications, retain third-party notices, no trademark claim. `NOTICE` records Owner authorization and the Owner-provided author / copyright holder for P1-005 (Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng); no separate company/organisation/legal entity or other contributor was invented.
- **Non-mainstream terms** (Unicode-3.0, BlueOak-1.0.0 [dev-only], CC-BY-4.0 [dev-only], Zlib, 0BSD, CC0, LLVM-exception, `MIT-0`): treated as permissive; not individually legally vetted (see §10).

---

## 5. Manual review — MPL-2.0 crates (actual license texts, not metadata alone)

Evidence: `evidence/dependency/flagged-crates-review.{json,md}`, `evidence/dependency/license-texts/` (text captures + SHA-256).

| Crate | Version | Windows target role | License evidence inspected | Modified? | Source availability |
|---|---|---|---|---|---|
| `cssparser` | 0.38.0 | linked | `LICENSE` = MPL-2.0 full text (16,726 B, SHA-256 `fab3dd6b…`), Cargo.toml `MPL-2.0`, 13 source header hits; via `dom_query` ← `tauri-utils` | No | https://crates.io/crates/cssparser/0.38.0 |
| `cssparser-macros` | 0.7.1 | proc-macro (compile-time) | `LICENSE` = MPL-2.0 full text (identical to cssparser), Cargo.toml, header | No | https://crates.io/crates/cssparser-macros/0.7.1 |
| `dtoa-short` | 0.3.5 | linked | `LICENSE` = MPL-2.0 full text (16,725 B; one trailing-space variant), Cargo.toml, header | No | https://crates.io/crates/dtoa-short/0.3.5 |
| `option-ext` | 0.2.0 | linked | `LICENSE.txt` = MPL-2.0 full text (16,727 B; https vs http URL variant), Cargo.toml, header; via `dirs-sys` ← `dirs` (Tauri/Wry) | No | https://crates.io/crates/option-ext/0.2.0 |
| `selectors` | 0.41.0 | linked | **no standalone LICENSE file**; Cargo.toml `MPL-2.0`; **15 source files carry the MPL-2.0 header** ("Mozilla Public License, v. 2.0"); MPL-2.0 full text supplied in appendix/notices | No | https://crates.io/crates/selectors/0.41.0 |

- All five are in the **Windows normal graph** (4 linked, `cssparser-macros` proc-macro). They are pulled in by Tauri/Wry HTML/CSS handling (`dom_query` → `cssparser`/`selectors`; `dirs` → `dirs-sys` → `option-ext`), not by OpenPCB application code.
- **Unmodified evidence:** exact crates.io versions pinned by `Cargo.lock` checksums; no `[patch]`, no vendored copy, no git dependency; Cargo verifies crate checksums on build. MPL texts are supplied in `THIRD_PARTY_NOTICES.md` §4.1 and the Rust appendix; notices §4.1 lists crates.io URLs + Cargo.lock checksums + roles.
- **Conclusion:** MPL-2.0 obligations are satisfied for the unmodified distribution; no source-publication obligation is triggered; the Apache-2.0 project code is not relicensed. If any MPL-covered crate is ever modified/vendored, the modified source files must be published under MPL-2.0.

---

## 6. Manual review — crates without a standalone license file (38 of 384)

Full per-crate evidence: `evidence/dependency/flagged-crates-review.md` (+ `.json`), including Cargo.toml / Cargo.toml.orig license fields, README license lines, source SPDX/header hits, repository URL, license-like files found anywhere in the crate package, and Windows-target role.

### 6.1 Summary

| Windows-target role | No-file crates | Notes |
|---|---:|---|
| normal-linked (in exe) | **4** | `alloc-stdlib` 0.3.0 (BSD-3-Clause), `selectors` 0.41.0 (MPL-2.0), `webview2-com` 0.39.1 (MIT), `webview2-com-sys` 0.39.1 (MIT) |
| normal proc-macro | **1** | `webview2-com-macros` 0.8.1 (MIT) |
| Windows build-only | **1** | `tauri-plugin` 2.8.1 (Apache-2.0 OR MIT; source headers carry Tauri copyright; SPDX headers present) |
| **not compiled for Windows** | **32** | `objc2*` (26), `block2`, `dispatch2`, `ndk*` (3), `dlopen2*` (2), `jni-sys-macros`, `libappindicator-sys`, `cesu8`, `r-efi` ×2, `winapi-i686-pc-windows-gnu`, `winapi-x86_64-pc-windows-gnu` |
| **Total** | **38** | 0 with a license-like file anywhere in the package; 27 with README license lines; 1 (`tauri-plugin`) with source SPDX headers |

- **Declared licenses:** all 38 declare a permissive SPDX license (or combinations) in `Cargo.toml`; `selectors` is MPL-2.0. **None declares GPL/AGPL/unknown** (checked `\b(AGPL|GPL|UNKNOWN)\b`; `r-efi`'s only GPL-family option is LGPL-2.1-or-later, not elected, other-target).
- **License texts supplied:** the standard license-family texts for MIT, Apache-2.0, BSD-3-Clause, ISC, Zlib, MPL-2.0, Unicode-3.0 etc. are reproduced in `THIRD_PARTY_LICENSES_RUST.txt` from crates that do ship them; the no-file crates are listed in §A with declared SPDX + repository URL.
- **Residual gap:** per-crate copyright lines are not present in these crate packages; attribution for them is best-effort (declared SPDX + repository + standard text). This is an attribution gap, **not** a copyleft/unknown-license blocker.

### 6.2 Windows-relevant no-file crates (linked / proc-macro / build-only)

| Crate | Declared | Evidence beyond Cargo.toml | Handling |
|---|---|---|---|
| `alloc-stdlib` 0.3.0 | BSD-3-Clause | Cargo.toml.orig license; authors; repo `dropbox/rust-alloc-no-stdlib`; 1 source header hit; README has no license section; no LICENSE file in package | BSD-3-Clause text shipped in appendix; repository recorded; linked (via brotli/tauri codegen paths). Residual: no per-crate copyright line. |
| `selectors` 0.41.0 | MPL-2.0 | 15 source files carry MPL-2.0 header; repo `servo/stylo`; no README license line | MPL-2.0 text shipped; source availability URL; header confirms MPL. See §5. |
| `webview2-com` 0.39.1 | MIT | Cargo.toml normalized `MIT` (original `license.workspace = true`); repo `wravery/webview2-rs`; no LICENSE file in crate | MIT text shipped in appendix; repository recorded; linked via Tauri/Wry Windows WebView2 bindings. |
| `webview2-com-sys` 0.39.1 | MIT | same repository/family; no LICENSE file in crate | MIT text in appendix; repository recorded; linked. |
| `webview2-com-macros` 0.8.1 | MIT | same repository/family; proc-macro | MIT text in appendix; compile-time only. |
| `tauri-plugin` 2.8.1 | Apache-2.0 OR MIT | 12 source files carry Tauri copyright headers and SPDX IDs (`Apache-2.0`, `MIT`); repo `tauri-apps/tauri` | Apache-2.0/MIT texts in appendix; **build-only**, not linked. |

**Assessment:** acceptable. The three `webview2-com*` crates are MIT bindings from the same upstream repository; `alloc-stdlib` is BSD-3-Clause; `selectors` is MPL-2.0 with headers. Only their per-crate copyright lines are missing from the packaged crates. If strict per-crate notice lines are required for public release, retrieve the upstream LICENSE files (recorded repository URLs) in a networked step — see §10.

### 6.3 Other-target no-file crates (32) — not compiled for Windows

`objc2*` (26 crates; MIT / Zlib OR Apache-2.0 OR MIT; repo `madsmtm/objc2`), `block2`, `dispatch2`, `ndk`, `ndk-context`, `ndk-sys`, `dlopen2`, `dlopen2_derive`, `jni-sys-macros`, `libappindicator-sys`, `cesu8`, `r-efi` 5.3.0 & 7.2.0, `winapi-i686-pc-windows-gnu`, `winapi-x86_64-pc-windows-gnu`. All are macOS/Android/Linux/UEFI/GNU-target crates in `Cargo.lock`; **none is compiled into the Windows x64 binary**. Their licenses are permissive (or MPL for `selectors`, which is counted in §6.2's linked group); no GPL/unknown. `r-efi` LGPL option not used. They remain in the SBOM as `scope: excluded` for composition completeness and are listed in appendix §A.

---

## 7. SBOM and SPDX — content, reconciliation, validation

### 7.1 Deliverables

| Artifact | Content | Status |
|---|---|---|
| `compliance/SBOM/OpenPCB-AI-0.3.0-rc.3.cdx.json` | CycloneDX 1.5; **669 components** (275 npm + 385 Cargo + SDK 1 + embedded 3 + demo 4 + brand 1); **225 required / 444 excluded**; 670 dependency entries; own components Apache-2.0; third-party original licenses; hashes: npm SHA-512 integrity, Cargo SHA-256, SDK/demo/brand SHA-256 | SHA-256 and size in `SBOM-VALIDATION.json`; shipped in binary candidate |
| `compliance/SBOM/OpenPCB-AI-0.3.0-rc.3-source.cdx.json` | CycloneDX 1.5; **672 components** = 669 + 3 project-owned source aggregates (application source, docs/compliance, scripts/fixtures); 228 required / 444 excluded; all components flagged `openpcb:inSourceCandidate=true`; build/test/other-target roles annotated | shipped only in source candidate `compliance/SBOM/` |
| `compliance/SBOM/SBOM-VALIDATION.json` | Independent structural + consistency validation of both SBOMs; **PASS / PASS** (0 issues) | shipped in binary + source |
| `compliance/SPDX/OpenPCB-AI-0.3.0-rc.3.spdx.json` | SPDX 2.3 JSON; **670 packages** (app + 669 components), **1,591 relationships**; purls, checksums, license expressions; 7 own Apache-2.0 packages; 5 MPL-2.0 cargo packages | validated by `validate-spdx.mjs` (`evidence/dependency/spdx-validation.json` **PASS**); shipped in binary + source |
| `compliance/SPDX/README.md` | Tooling/manual notes, scope, mapping, limitations | shipped |
| `evidence/dependency/spdx-validation.json` | Independent SPDX↔SBOM cross-check report | working evidence (not shipped) |

### 7.2 Scope semantics and reconciliation with actual deliverables

- **Binary SBOM**: `scope: required` = present in the Windows x64 binary candidate: npm runtime 7 + workspace root + 208 Windows normal external crates (189 linked + 19 proc-macros) + SDK 1 + embedded 3 + demo 4 + brand 1 = **225**. `scope: excluded` = 268 npm dev + 17 Windows build-only + 159 other-target = **444**. Proc-macros are `required` for the build but flagged `openpcb:cargo.linkedIntoExe=false`.
- **Reconciliation checks (all PASS):**
  - npm 275/275 and Cargo 385/385 `name@version` sets equal the refreshed inventories; counts equal `package-lock.json` packages and `Cargo.lock` `[[package]]` entries; root version `0.3.0-rc.3`; npm runtime set is exactly the 7 expected; 26 app→npm direct edges; 5 root→Cargo direct edges.
  - Cargo scope matches the Windows target graph 1:1 (`cargo tree --target x86_64-pc-windows-msvc`): 208 required external (189 linked + 19 proc-macro), 17 build-only excluded, 159 other-target excluded; linked flags correct.
  - SDK component carries SHA-256 per file and they match the actual 5 SDK files; demo 4 components' hashes match the actual demo files; brand aggregate hash recomputed from 6 actual assets at build.
  - Root application, workspace crate, 4 demo files, brand aggregate, 3 source aggregates = **Apache-2.0**; third-party expressions unchanged; 5 MPL-2.0 cargo components; MPL source-availability URLs present; no GPL/AGPL; no unknown; no proprietary named licenses; no local paths/usernames/excluded tool names in SBOM/SPDX.
  - SBOM embedded in the binary candidate == `compliance/SBOM/...` == hash recorded in `SBOM-VALIDATION.json`; SPDX == `compliance/SPDX/...` == hash recorded in `spdx-validation.json`; each candidate's SBOM matches its deliverable (binary vs source variants).
  - SPDX cross-check: 670 packages = app + 669; every purl maps 1:1 to an SBOM component; name/version/license match; 1591 relationships = 1,589 SBOM edges + 1 DOCUMENT DESCRIBES + 1 supplemental dev-peer edge (`@testing-library/dom`, installed in lockfile but not reachable via `dependencies` edges); 666/670 packages carry checksums; no orphan packages; own Apache packages 7.
  - **Scan:** final whitelist scan result is **PASS**; per-file hashes, timestamps, zip hashes and SBOM/SBOM-validation cross-check results are in `artifacts/p1_004/license/rc3-binary-scan-report.json` and `rc3-source-scan-report.json`. (This document is embedded in the source candidate in frozen form; the scan addendum is appended to the working copy under `artifacts/p1_004/reports/`.)

### 7.3 SBOM / SPDX limitations

No official CycloneDX JSON-Schema validator or SPDX validator was available offline; validation is our own structural/consistency cross-check. License data is metadata + local license texts; not legal advice. No vulnerability data. npm hashes/Cargo checksums were not re-fetched from upstream registries. `copyrightText` for third-party SPDX packages is `NOASSERTION` (per-crate copyright lines are not uniformly shipped). Archive hashes are intentionally not embedded (the SBOM is inside the archive), so packaging does not stale it; archive/file hashes live in `SHA256SUMS.txt`, `RELEASE_MANIFEST.json` and the scan reports.

---

## 8. Excluded material — licensing analysis

| Material | License | Distribution | SBOM |
|---|---|---|---|
| KiCad official demos (`ecc83`, `complex_hierarchy`, `kit-dev-coldfire-xilinx_5213`) + variants + WRL | **GPL-3.0** | **Not distributed**; local tests only; source candidate has no demo data (optional fetch script for local tests) | not a component |
| P1-001 derived fixture (`known-issues`) + exports | GPL-3.0 (derived) | not distributed | not a component |
| P1-002/P1-003/P1-004 synthetic fixtures, exports, evidence, heap snapshots, screenshots, logs | project-owned, test-only / internal | not distributed | not a component |
| UI-003 KERO/inverter models (8 STEP + 1 WRL) and research sandbox | not redistributable | not distributed | not a component |
| 3D models of any kind (WRL/STEP/GLB/GLTF), KiCad Packages3D, vendor models | — / not cleared | none shipped | not a component |
| Local Python tools: gerbonara 1.6.3 (Apache-2.0), pygerber 2.4.3 (MIT), **kiutils 1.4.8 (GPL-3.0)** + transitive | mixed incl. GPL-3.0 | not distributed; no code copied into product | not a component |
| `node_modules`, `dist`, `target`, `src-tauri/gen`, `artifacts/**` | — | not distributed | npm dev / Rust build-only entries listed as `excluded`; no evidence/test data |

**GPL analysis:** GPL-3.0 data is used only locally for tests/validation and is not distributed with either candidate, so no GPL-3.0 distribution obligations are triggered. `kiutils` (GPL-3.0) is executed only as a local independent parser; no code was copied. If GPL demo data or derived exports/WRL were ever shipped, the distribution would have to be evaluated as GPL-3.0 — incompatible with this Apache-2.0 candidate — so it must stay excluded (whitelist + scanner enforce: no WRL/STEP/GLB, only self-authored demo `.kicad_pcb`/`.kicad_sch` with matching hashes, no GPL demo fingerprints).

---

## 9. NOTICE and attribution obligations (shipped)

| Component | License | Obligation | Where satisfied |
|---|---|---|---|
| OpenPCB AI code/docs/demo/assets | Apache-2.0 | `LICENSE`; retain `NOTICE` + `COPYRIGHT`; mark modifications; retain third-party notices; no trademark claim | `LICENSE` (official text, SHA-256 `cfc7749b…`), `NOTICE`, `COPYRIGHT` in both candidates; notices §1; `DISTRIBUTION_POLICY.md` §2 |
| npm runtime 7 | MIT ×5 / ISC / MIT | copyright + permission texts | `THIRD_PARTY_NOTICES.md` §3 |
| Rust MPL-2.0 ×5 | MPL-2.0 | notice, license text, source availability (URLs + checksums), unmodified | notices §4.1 + full MPL text; appendix; SBOM properties |
| Other Rust crates | MIT/Apache/BSD/ISC/Zlib/Unicode-3.0/Unlicense/0BSD/CC0 | copyright/license texts; 38 no-file crates listed with SPDX + repo | notices §4.2; appendix (188 texts / 346 crates; §A 38; §C all 384) |
| KiCad WebView 2.0.5 | MPL-2.0 | LICENSE + THIRD-PARTY-NOTICES + TRADEMARKS + source URL + banner + unmodified + source availability | notices §2; `licenses/kicad-webview/{LICENSE,THIRD-PARTY-NOTICES.md,TRADEMARKS.md,SOURCE_INFO.md}`; banner in JS |
| SDK-embedded Three.js 0.171.0 / fzstd 0.1.1 / SPIKE subset | MIT / MIT / MPL-2.0 | upstream notices | `licenses/kicad-webview/THIRD-PARTY-NOTICES.md`; notices §2 |
| Local Python tools / GPL data / KERO / 3D / evidence | — | no notice (not distributed) | notices §5–§6; policy §4 |
| Trademarks | — | factual references only; no endorsement | notices §8; policy §5; SDK `TRADEMARKS.md` |

`NOTICE` records: "Copyright (c) 2026 Lei Meng", "OpenPCB AI — authored by Lei Meng <evangel2022@163.com>"; Owner authorized Apache-2.0 for lawfully owned code; author / copyright holder supplied by the Owner for P1-005; no separate company/organisation/legal entity or other contributor invented; third-party components not relicensed. `THIRD_PARTY_NOTICES.md` §1 mirrors this and Apache-2.0 §4(d) retention requirement. (The P1-004 `NOTICE` used "Copyright 2026 OpenPCB AI project" with a pending-holder caveat; superseded for P1-005.)

---

## 10. Residual risks and limitations

1. **38/384 Rust crates without a standalone license file** — declared SPDX + repository URL + standard license-family text in the appendix; per-crate copyright lines may be missing. Only **6** of the 38 are relevant to the Windows build (4 linked, 1 proc-macro, 1 build-only); the other 32 are other-target. Best-effort attribution gap, not a copyleft/unknown blocker. Recommended before public release: fetch upstream LICENSE files for the 6 Windows-relevant crates (`alloc-stdlib`, `selectors`, `webview2-com*`, `tauri-plugin`).
2. **MPL source availability relies on upstream URLs** — crates.io exact versions + Cargo.lock checksums; KiCad WebView GitHub tag `v2.0.5`. Offline audit could not re-verify upstream availability/checksums. If upstream removes/moves a version, a mirror or written offer should be arranged; unmodified use means no new source-publication duty.
3. **No vulnerability scanning** — `npm audit`, `cargo audit`/RustSec, dependency-confusion checks were not run (offline; no installs). Run in networked CI before public release.
4. **npm registry mirror** — all `resolved` URLs point to `registry.npmmirror.com`; lock integrity is SHA-512-bound and carried in the SBOM, but the official npm registry was not re-checked. Record/confirm or regenerate the lock against the official registry before public release. (The SPDX manifest uses canonical `registry.npmjs.org` URLs.)
5. **No official CycloneDX/SPDX validator** — own structural/consistency validation only. Run official validators in CI before external publication.
6. **No legal advice / non-mainstream terms** — metadata + local texts; no counsel review. Unicode-3.0, BlueOak-1.0.0 (dev), CC-BY-4.0 (dev), Zlib, 0BSD, CC0, LLVM-exception not individually legally vetted. `licenseConcluded` in SPDX equals the declared expression (best effort), not a legal conclusion.
7. **Project license / copyright holder** — Apache-2.0 authorized by Owner; author / copyright holder for P1-005 (Owner-provided): **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng; public release requires Owner approval (`DISTRIBUTION_POLICY.md` §6). No separate company/organisation/legal entity or other contributor is asserted. (P1-004's "pending Owner confirmation" wording is superseded for P1-005.)
8. **Proc-macro / target semantics** — 19 proc-macros are marked `required` in the SBOM (needed by the Windows build) but `linkedIntoExe=false`; 159 other-target crates are excluded from the binary. The target-agnostic lock graph (361 runtime / 23 build) is preserved in component properties. A future non-Windows build must re-evaluate the other-target crates (currently not shipped; includes `r-efi` LGPL option and the 32 no-file other-target crates).
9. **Evidence privacy / immutability** — heap snapshots, logs, screenshots and test data are local-only, excluded, never shipped; P1-003/P1-002/P1-001/UI-005 evidence verified immutable by baseline.
10. **No Git history / signed artifacts** — project is not a Git repository; provenance relies on baseline + file hashes. Public release should add VCS history, signed commits/tags and signed artifacts.
11. **Manual-review limits** — MPL texts and the 38 no-file crates were inspected from the local cargo registry copies for the exact lockfile versions; SDK and npm runtime texts from the installed packages. This is strong for the flagged set but not a line-by-line legal provenance review of 384 crates.
12. **Doc/scan freezing** — reports embedded in the source candidate were frozen before the final scan; the on-disk working copies under `artifacts/p1_004/reports/` receive the scan addendum. Authoritative scan hashes/timestamps: `artifacts/p1_004/license/rc3-binary-scan-report.json`, `rc3-source-scan-report.json`.

---

## 11. Conclusion and recommendation

- **Dependency license compatibility: COMPATIBLE.** OpenPCB AI's project-owned code can be distributed under **Apache-2.0** together with the shipped third-party dependencies: all runtime licenses are permissive or file-level MPL-2.0; no GPL/AGPL/unknown license is in the runtime or binary; MPL-2.0 notices, license texts, source availability and unmodified status are documented and shipped; Apache-2.0 `NOTICE`/`LICENSE`/`COPYRIGHT` obligations are addressed.
- **Blockers: none.** No GPL/AGPL/unknown runtime dependency; no third-party license incompatible with Apache-2.0 distribution; no missing license text for a runtime npm package or for the SDK; MPL obligations satisfiable and satisfied; no 3D models/test data/GPL data in candidates.
- **Manual review:** 5 MPL-2.0 crates verified from actual license text/headers; 38 no-file crates reviewed and categorized (only 6 Windows-relevant; all permissive/MPL; best-effort attribution gap); SDK bundled third parties confirmed via upstream notices; dev/test-only MPL npm packages not shipped.
- **SBOM/SPDX:** CycloneDX 1.5 (669 binary / 672 source) + SPDX 2.3 (670 packages) built, validated **PASS**, reconciled with actual deliverables; 225 required / 444 excluded on the binary.
- **Scan:** final rc.3 whitelist scan **PASS** (binary + source, dirs + zips); see the two `rc3-*-scan-report.json` files for authoritative hashes, counts and findings.
- **Gate recommendation: `OPEN_SOURCE_CANDIDATE_READY`.** Distribution of the candidate under Apache-2.0 + third-party terms is license-compatible. **`PUBLIC_RELEASE_GO` remains conditional** on: explicit Owner approval; final release-gate records; and (recommended) networked vulnerability scan, official SBOM/SPDX validation, registry/lockfile confirmation and upstream license-file retrieval for the 6 Windows-relevant no-file crates. The author / copyright-holder identity for P1-005 is recorded (Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng). Final gate is determined by the Lead/Owner (`DISTRIBUTION_POLICY.md` §6).

---

## 12. Evidence index and reproduction

| Evidence | Path |
|---|---|
| This report | `artifacts/p1_004/reports/DEPENDENCY_LICENSE_AUDIT.md` = source candidate `compliance/DEPENDENCY_LICENSE_AUDIT.md` |
| License/distribution audit | `artifacts/p1_004/reports/LICENSE_AUDIT.md` = source `compliance/LICENSE_AUDIT.md` |
| Third-party notices / policy | `artifacts/p1_004/compliance/THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md` |
| CycloneDX SBOMs + README + validation | `artifacts/p1_004/compliance/SBOM/` |
| SPDX 2.3 + README | `artifacts/p1_004/compliance/SPDX/` |
| Rust license appendix | `artifacts/p1_004/compliance/licenses/THIRD_PARTY_LICENSES_RUST.txt` (+ `license/rust-license-appendix.summary.json`) |
| SDK license/notices/trademarks/source info | `artifacts/p1_004/compliance/licenses/kicad-webview/` |
| npm / Rust inventories | `artifacts/p1_004/evidence/dependency/npm-inventory.raw.json`, `rust-inventory.raw.json` |
| Windows target graph | `artifacts/p1_004/evidence/dependency/windows-target-graph.json`; `artifacts/p1_004/.work/cargo-tree-win-normal*.txt` |
| Flagged crate manual review + license text captures | `artifacts/p1_004/evidence/dependency/flagged-crates-review.{json,md}`, `license-texts/` |
| SPDX↔SBOM validation | `artifacts/p1_004/evidence/dependency/spdx-validation.json` |
| Whitelists / scanner / scan reports | `artifacts/p1_004/license/rc3-resource-whitelist.json`, `scan-p1_004.mjs`, `rc3-binary-scan-report.json`, `rc3-source-scan-report.json` |
| Inventory/build scripts | `artifacts/p1_004/license/{audit-npm,audit-rust,analyze-target-graph,review-flagged,gen-rust-license-appendix,build-notices-rc,build-sbom,validate-sbom,build-spdx,validate-spdx}.mjs` |

```powershell
# from the repository root (read-only audit; writes only artifacts/p1_004/**)
node scripts/p1_004-baseline.mjs verify
cargo metadata --format-version 1 --manifest-path src-tauri/Cargo.toml --offline --locked > artifacts/p1_004/.work/cargo-metadata.json
cargo tree --manifest-path src-tauri/Cargo.toml --offline --locked --target x86_64-pc-windows-msvc --prefix none --format '{p} {l}' -e normal > artifacts/p1_004/.work/cargo-tree-win-normal.txt
cargo tree --manifest-path src-tauri/Cargo.toml --offline --locked --target x86_64-pc-windows-msvc --prefix none --format '{p}' -e normal,build > artifacts/p1_004/.work/cargo-tree-win-normal-build.txt
node artifacts/p1_004/license/audit-npm.mjs
node artifacts/p1_004/license/audit-rust.mjs
node artifacts/p1_004/license/analyze-target-graph.mjs
node artifacts/p1_004/license/review-flagged.mjs
node artifacts/p1_004/license/gen-rust-license-appendix.mjs
node artifacts/p1_004/license/build-notices-rc.mjs
node artifacts/p1_004/license/build-sbom.mjs --version=0.3.0-rc.3
node artifacts/p1_004/license/validate-sbom.mjs --version=0.3.0-rc.3
node artifacts/p1_004/license/build-spdx.mjs --version=0.3.0-rc.3
node artifacts/p1_004/license/validate-spdx.mjs --version=0.3.0-rc.3
node artifacts/p1_004/license/scan-p1_004.mjs          # final scan after candidates are ready
node scripts/p1_004-baseline.mjs verify
```

*Final statement: **dependency licenses are compatible with Apache-2.0 distribution; no blocking license defect identified; gate recommendation OPEN_SOURCE_CANDIDATE_READY**, with public release pending Owner approval (author / copyright holder for P1-005: Lei Meng <evangel2022@163.com>, Copyright (c) 2026 Lei Meng) and the residual risks above. This document is an engineering audit record, not legal advice.*
