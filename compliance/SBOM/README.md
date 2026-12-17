# OpenPCB AI 0.3.0-rc.3 — SBOM (CycloneDX 1.5)

This folder contains the machine-readable software bill of materials for the OpenPCB AI **0.3.0-rc.3**
open-source release candidates (P1-004; carried forward to P1-005 with updated project author/copyright
metadata — see the P1-005 note below).

> **P1-005 carry-forward (2026-12-17):** components, licenses, scope, counts and the dependency graph are
> unchanged from P1-004 (binary **669**, source **672** components). Project-level metadata only was
> updated for P1-005: `metadata.authors` = `Lei Meng <evangel2022@163.com>`; added
> `openpcb:copyrightHolder` (`Copyright (c) 2026 Lei Meng`) and `openpcb:author`
> (`Lei Meng <evangel2022@163.com>`) properties; `openpcb:milestone` = `DSH-OPENPCB-P1-005` and
> `openpcb:distributionDecision` no longer refers to pending copyright-holder confirmation. Both SBOMs
> were re-validated **PASS** by `artifacts/p1_005/.work/tools/validate-sbom.mjs` (report:
> `SBOM-VALIDATION.json`, this folder). `artifacts/p1_004/license/...` paths below are the historical
> P1-004 build inputs/scripts (frozen under `artifacts/p1_004/`).

| File | Deliverable | Components | Scope |
|---|---|---:|---|
| `OpenPCB-AI-0.3.0-rc.3.cdx.json` | Windows x64 **binary candidate** (`OpenPCB-AI-0.3.0-rc.3-win-x64`) | **669** | 225 `required` (in the binary) · 444 `excluded` (build/test or other-target only) |
| `OpenPCB-AI-0.3.0-rc.3-source.cdx.json` | **Source candidate** (`OpenPCB-AI-0.3.0-rc.3-source`) | **672** | 228 `required` · 444 `excluded`; adds 3 project-owned source aggregates |
| `SBOM-VALIDATION.json` | both | — | Independent structural + consistency validation; **PASS** for both |

Both are **CycloneDX 1.5 JSON**, generated with Node.js built-ins only by
`artifacts/p1_004/license/build-sbom.mjs` from the refreshed lockfile inventories, `cargo metadata`,
`cargo tree --target x86_64-pc-windows-msvc`, and actual asset hashes. The source candidate contains
both SBOMs under `compliance/SBOM/`; the binary candidate ships only the primary
`OpenPCB-AI-0.3.0-rc.3.cdx.json` (plus this README and the validation report).

## 1. What the binary SBOM describes

| Ecosystem / class | Components | In binary? | Notes |
|---|---:|---|---|
| npm runtime | 7 | **yes** — `required` | react 19.3.1, react-dom 19.3.1, scheduler 0.28.0, three 0.187.0, zustand 5.1.0 (MIT); lucide-react 1.93.0 (ISC); @tauri-apps/api 2.13.0 (Apache-2.0 OR MIT, MIT elected). Bundled by Vite into the front end inside `openpcb-ai.exe`. |
| npm dev/test/build | 268 | no — `excluded` | Declared in `package-lock.json` (275 npm packages total) for building/testing from source; not in the exe or binary candidate. |
| Rust workspace root | 1 | **yes** — `required` | `openpcb-ai@0.3.0-rc.3`, project-owned, **Apache-2.0**. |
| Rust crates — Windows x64 normal graph | 208 | **yes** — `required` | 189 linked into `openpcb-ai.exe` + 19 compile-time proc-macros (`openpcb:cargo.linkedIntoExe=false`, `procMacro=true`). Includes all 5 MPL-2.0 crates. |
| Rust crates — Windows build-only | 17 | no — `excluded` | Build scripts / codegen / resources for the Windows target (`tauri-build`, `tauri-winres`, `embed-resource`, `cc`, `winreg`, …). |
| Rust crates — other target | 159 | no — `excluded` | In `Cargo.lock` for macOS/Android/Linux/UEFI builds (objc2*, ndk*, r-efi, winapi-*-gnu, …); not compiled for `x86_64-pc-windows-msvc`, not in the Windows exe. |
| Rust total | 385 | — | root + 384 crates.io crates = 385 Cargo packages. |
| KiCad WebView 2.0.5 | 1 | **yes** — `required` | MPL-2.0, unmodified; embedded in the exe and present under `public/kicad-webview/`. |
| SDK-bundled third parties | 3 | **yes** — `required` | Three.js 0.171.0 (MIT), fzstd 0.1.1 (MIT), owner-provided SPIKE geometry subset (MPL-2.0, supplied subset only). |
| Self-authored assets | 5 | **yes** — `required` | 4 OpenPCB-Demo files + 1 brand-assets aggregate (icons/logo); project-owned **Apache-2.0**. |
| **Total** | **669** | **225 required / 444 excluded** | Matches the P1-003 component count; the third-party set is unchanged. |

The 669 components are exactly: 275 npm + 385 Cargo + 1 SDK + 3 SDK-embedded + 4 demo files + 1 brand
aggregate. `openpcb:inBinaryCandidate` and `openpcb:inSourceCandidate` properties record deliverable
membership for every component.

## 2. What the source SBOM adds

The source candidate is a different deliverable: its archive contains the project-owned **source code**
(Apache-2.0), documentation, scripts/tests, lockfiles and the bundled SDK, but **not** `node_modules`,
Cargo vendor sources, GPL-3.0 demo fixtures or other test/evidence data. The source SBOM
(`OpenPCB-AI-0.3.0-rc.3-source.cdx.json`) therefore lists:

- the same 669 composition components (all npm and Cargo lock entries, the SDK/embedded third parties and
  self-authored assets), each marked `openpcb:inSourceCandidate=true`, with `openpcb:cargo.sourceBuildRole`
  / `openpcb:npm.sourceBuildRole` notes on build/test and other-target entries; and
- 3 project-owned **source aggregates** (`asset:source-application-code`, `asset:source-docs-compliance`,
  `asset:source-scripts-and-fixtures`), Apache-2.0, `scope: required` — total **672 components**,
  228 required / 444 excluded.

Individual source files are enumerated and SHA-256 hashed in the source archive's `SHA256SUMS.txt` and
`RELEASE_MANIFEST.json` (the source archive cannot hash itself or its own SBOM without circularity, so
these aggregates are intentionally hash-free). The source candidate does not vendor third-party source
trees; dependencies are fetched from crates.io/npm as pinned by `Cargo.lock` / `package-lock.json`
(integrity/checksums are carried as component hashes).

## 3. Scope semantics

CycloneDX 1.5 has no dedicated `dev`/`test` scope value.

- `scope: required` — component is in the **binary candidate** (shipped in `openpcb-ai.exe` or as a binary
  candidate file), or is a project-owned source aggregate in the source SBOM.
- `scope: excluded` — component is declared in the lockfiles (and is part of the composition inventory)
  but is **not present in the binary candidate**: npm dev/test/build packages, Rust build-only crates and
  Rust crates not compiled for the Windows target. These entries are retained so the SBOM can answer
  "what does building from the source candidate require?" and so the lockfile composition is complete.

`openpcb:cargo.windowsTarget` is one of `workspace-root`, `normal-linked`, `normal-proc-macro`,
`build-only`, `not-compiled-for-windows`. `openpcb:cargo.classification` preserves the target-agnostic
Cargo.lock graph classification (361 runtime-graph incl. proc-macros and other-target crates + 23
build-only). The 19 proc-macros are `required` (needed by the Windows build) but flagged
`openpcb:cargo.linkedIntoExe=false`.

## 4. Component fields

Each component carries: `type`, `bom-ref`, `name`, `version`, `scope`, `licenses` (SPDX expression;
declared license normalized from metadata; legacy crates.io slash notation converted to `OR`), `purl`,
`hashes` (npm SHA-512 integrity; Cargo.lock SHA-256 crate checksums; SHA-256 for actual SDK/demo/brand
assets), `externalReferences` (npm `resolved` registry URL; crate VCS and crates.io URL), and
`openpcb:*` properties: ecosystem, classification, deliverable membership, scope reason, raw license field,
source/build role, MPL source availability URL, and per-file hashes for the SDK and demo assets.

The root application (`metadata.component`, `app:openpcb-ai@0.3.0-rc.3`) and the Rust workspace root are
`Apache-2.0`; the demo and brand components are `Apache-2.0`. **Third-party components retain their original
licenses** (MIT, ISC, Apache-2.0, Apache-2.0 OR MIT, BSD-2-Clause, BSD-3-Clause, MPL-2.0, Zlib,
Unicode-3.0, Unlicense, 0BSD, CC0, BlueOak-1.0.0, CC-BY-4.0 and combinations). No GPL/AGPL runtime
dependency; `r-efi` is `MIT OR Apache-2.0 OR LGPL-2.1-or-later`, the LGPL option is not used and the crate
is not compiled for the Windows target.

## 5. Validation and reconciliation

`SBOM-VALIDATION.json` records **PASS** for both SBOMs: CycloneDX shape, unique `bom-ref`/purls, required
fields, SPDX token allowlist, dependency-graph integrity, component counts and exact `name@version` set
match against the refreshed inventories, Windows-target scope match against `cargo tree`, MPL-2.0 crate
count (5), SDK/demo hash match against the actual files, forbidden/local string check, and Apache-2.0
posture for project-owned components.

During the final release scan (`artifacts/p1_004/license/scan-p1_004.mjs`) the shipped SBOM is additionally
reconciled with the actual binary/source candidate: SBOM hash equals `SBOM-VALIDATION.json`'s recorded hash,
and the delivered SDK/demo/licence/asset hashes match component hashes. Results are in
`artifacts/p1_004/license/rc3-binary-scan-report.json` and `rc3-source-scan-report.json`.

**SBOM↔actual package reconciliation (summary):** 669/669 npm+Cargo components derive from the current
lockfiles (npm 275, Cargo 385); SDK 5 files match the actual hashes; demo 4 files and 6 brand files match
the actual hashes; the 225 `required` components correspond exactly to what ships in the binary candidate
(npm runtime 7, project root, 189 linked crates, 19 proc-macros, 4 SDK/embedded components, 5 self-authored
asset components).

## 6. What is NOT in the SBOM

GPL-3.0 KiCad demo projects, derived fixtures/exports and their WRL models; local Python verification tools
(gerbonara, pygerber, GPL-3.0 kiutils); P1-002/P1-003/P1-004/P1-005 synthetic test fixtures; heap snapshots,
screenshots, logs and other internal evidence; 3D models (none shipped); user data. All are local-only and
excluded from both candidates. They are described in `LICENSE_AUDIT.md`, `DEPENDENCY_LICENSE_AUDIT.md` and
`DISTRIBUTION_POLICY.md`, not listed as SBOM components.

## 7. Known limitations

- **Not legal advice.** Licenses come from package/crate metadata and local license files; no legal review.
- **No official CycloneDX schema validator** (cyclonedx-cli / cyclonedx-web) was available offline; this is
  our own structural/consistency validation. Run an official validator in CI before external publication.
- **No vulnerability data** (CVE/advisory). `npm audit` / `cargo audit` / RustSec were not run offline.
- **No registry re-fetch:** npm integrity SHA-512 values and Cargo.lock SHA-256 checksums are carried as
  recorded; they were not verified against upstream registries in this offline audit. npm `resolved` URLs
  point at `registry.npmmirror.com` (see `DEPENDENCY_LICENSE_AUDIT.md` residual risks). Note the SPDX
  manifest uses canonical `registry.npmjs.org` download URLs.
- **38 Cargo crates ship no standalone license file**; their declared SPDX license, repository URL and
  (where present) source headers are recorded; see `DEPENDENCY_LICENSE_AUDIT.md` and
  `artifacts/p1_004/evidence/dependency/flagged-crates-review.{json,md}`.
- **Archive hashes are intentionally not embedded** (the archive contains this SBOM), so the SBOM stays
  valid across packaging; archive/file hashes are recorded in `SHA256SUMS.txt`, `RELEASE_MANIFEST.json` and
  the scan reports.

## 8. Reproduction

```powershell
# from the repository root (read-only audit; writes only artifacts/p1_004/**)
cargo metadata --format-version 1 --manifest-path src-tauri/Cargo.toml --offline --locked > artifacts/p1_004/.work/cargo-metadata.json
cargo tree --manifest-path src-tauri/Cargo.toml --offline --locked --target x86_64-pc-windows-msvc --prefix none --format '{p} {l}' -e normal > artifacts/p1_004/.work/cargo-tree-win-normal.txt
cargo tree --manifest-path src-tauri/Cargo.toml --offline --locked --target x86_64-pc-windows-msvc --prefix none --format '{p}' -e normal,build > artifacts/p1_004/.work/cargo-tree-win-normal-build.txt
node artifacts/p1_004/license/audit-npm.mjs
node artifacts/p1_004/license/audit-rust.mjs
node artifacts/p1_004/license/analyze-target-graph.mjs
node artifacts/p1_004/license/build-sbom.mjs --version=0.3.0-rc.3
node artifacts/p1_004/license/validate-sbom.mjs --version=0.3.0-rc.3
```
