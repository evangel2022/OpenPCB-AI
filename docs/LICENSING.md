# Licensing Map — OpenPCB AI 0.3.0-rc.3

This document explains which license applies to which part of OpenPCB AI, what is **not** covered by
the project's Apache-2.0 license, and how to verify the licensing of a candidate package. It is a
practical map for users, contributors and distributors; it is **not legal advice**.

**Status:** `0.3.0-rc.3` is the **final public pre-release**, published on GitHub (tag `v0.3.0-rc.3`;
repository <https://github.com/evangel2022/OpenPCB-AI>; Release
<https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>) with source and Windows x64
binary assets. It is a **pre-release**, **not** a formal `0.3.0` release; the Windows binary is
unsigned. The P1-007 rebuild fixed public docs/README and SPDX headers; exe, code and dependencies
are unchanged.

**Author / copyright holder:** **Lei Meng <evangel2022@163.com>** — Copyright (c) 2026 Lei Meng.
This identity and the ownership/license basis are recorded in `NOTICE`, `COPYRIGHT` and the P1-007
Owner decision record. **Owner declaration/confirmation (2026-12-17):** all lawful rights in
project-owned code belong to the Owner; no employees, outsourced personnel or other developers
contributed code; no unauthorized third-party code is included; project-owned code is licensed under
Apache-2.0. It supersedes the P1-004 "pending Owner confirmation" wording.

## 1. At a glance

| Category | License / status | Where |
|---|---|---|
| Project-owned code, documentation and self-authored assets | **Apache License 2.0** | root `LICENSE`; `NOTICE`; `COPYRIGHT`; SPDX headers |
| Author / copyright holder | **Lei Meng <evangel2022@163.com>** — Copyright (c) 2026 Lei Meng (Owner-provided identity for P1-005) | `NOTICE`; `COPYRIGHT`; `README.md`; `README.zh-CN.md` |
| KiCad WebView 2.0.5 SDK (bundled, unmodified) | **MPL-2.0** — *not* Apache-2.0 | `public/kicad-webview/` (source tree); `licenses/kicad-webview/` (binary package) |
| npm dependencies (runtime 7, dev 268) | MIT / ISC (`@tauri-apps/api`: Apache-2.0 OR MIT, used under MIT); *not* Apache-2.0 | `package-lock.json`, `SBOM/`, `THIRD_PARTY_NOTICES.md` |
| Rust crates (385 total, incl. 5 MPL-2.0 runtime crates) | MIT / Apache-2.0 / MPL-2.0 / BSD-family etc.; *not* Apache-2.0 | `src-tauri/Cargo.lock`, `licenses/THIRD_PARTY_LICENSES_RUST.txt`, `SBOM/` |
| System fonts | OS/WebView runtime fonts; not bundled, not redistributed | rendered at runtime |
| Self-authored demo, icons, logo, synthetic fixtures | Project-owned, Apache-2.0 | `public/kicad-demo/`, `src-tauri/icons/`, `public/openpcb.svg`, `artifacts/p1_003/test-projects/` (local) |
| Screenshots in `assets/screenshots/**` | Project-owned, Apache-2.0 — real captures of the built-in self-authored OpenPCB Demo only; no third-party images, fonts or 3D data | `assets/screenshots/` (source candidate); screenshot provenance README |
| KiCad official demo projects (`ecc83`, `complex_hierarchy`, `kit-dev-coldfire-xilinx_5213`) | **GPL-3.0**, local test data only — **not shipped** | `artifacts/ui005/test-projects/` (local only) |
| KERO / inverter research models | **Non-redistributable / local-only — excluded** | local research data only |
| KiCad Packages3D and any third-party 3D models (WRL/STEP/GLB) | Not bundled, not redistributed | — |
| Third-party fonts/images | None shipped | — |

## 2. Project-owned code: Apache License 2.0

- The project's own code, documentation, configuration and self-authored assets are licensed under
  the **Apache License, Version 2.0**.
- **Official license text:** the root `LICENSE` is the official Apache-2.0 text as published at
  apache.org, SHA-256
  `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` (11,358 bytes), used unmodified.
- **SPDX headers:** new and migrated own source files carry `SPDX-License-Identifier: Apache-2.0`
  (`.ts`, `.tsx`, `.rs`, `.js`, `.mjs`, `.css`, `.py`, `.ps1`); configuration files, generated demo
  data, icons and the third-party SDK do not receive SPDX headers.
- **NOTICE / COPYRIGHT:** attribution and copyright-holder information is recorded in `NOTICE` and
  `COPYRIGHT` at the repository/package root (`Copyright (c) 2026 Lei Meng`;
  `OpenPCB AI — authored by Lei Meng <evangel2022@163.com>`).
- **Author and copyright holder:** the Owner supplied the author / copyright-holder identity for
  P1-005 — **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng — and authorized
  Apache-2.0 for project-owned code with lawful provenance. No separate company, organisation, legal
  entity or other contributor is asserted or invented; "OpenPCB AI" is the project name. The P1-004
  wording that left the copyright-holder legal name "pending Owner confirmation" (including the
  frozen P1-004 documents under `artifacts/p1_004/`) is **superseded** by `NOTICE`, `COPYRIGHT`
  and this document. **Owner declaration/confirmation (2026-12-17):** all lawful rights in
  project-owned code belong to the Owner; no employees, outsourced personnel or other developers
  contributed code; no unauthorized third-party code is included; project-owned code is licensed
  under Apache-2.0; the Owner authorized the public pre-release delivery.
- **Owner authorization / provenance:** the P1-004 ownership audit (development tree
  `artifacts/p1_004/reports/OWNERSHIP_AUDIT.md`; not shipped in either candidate) found that
  project-owned code was authored for this project / built and verified by DeepSeek Harness under
  Owner direction, with no external contributors or outsourcing found. The resource audit
  (`artifacts/p1_004/reports/RESOURCE_DISTRIBUTION_AUDIT.md`; not shipped) records each asset's
  distribution classification. The shipped compliance audits are `LICENSE_AUDIT.md` and
  `DEPENDENCY_LICENSE_AUDIT.md` (source candidate `compliance/`, development tree
  `artifacts/p1_004/reports/`; carried forward into P1-005 compliance with an author/copyright
  update note). The P1-005 author/copyright and third-party resource check is
  `artifacts/p1_005/reports/THIRD_PARTY_AND_LICENSE_CHECK.md` (development tree only; not shipped).

## 3. What is NOT Apache-2.0

### 3.1 KiCad WebView 2.0.5 SDK — MPL-2.0

The self-hosted **KiCad WebView 2.0.5** viewer SDK (an independent library maintained upstream at
<https://github.com/wayri/kicad-webview>; not an official KiCad project component) is bundled
**unmodified** and is licensed under the **Mozilla Public License 2.0 (MPL-2.0)** — it is **not**
relicensed under Apache-2.0 and its files carry no Apache SPDX header.

- Copyright: `Copyright (c) 2026 wayri`. Bundled files: `public/kicad-webview/` in the source tree
  (`kicad-webview.min.js`, `kivi-viewer.js`, `LICENSE`, `THIRD-PARTY-NOTICES.md`, `TRADEMARKS.md`),
  and the binary package's embedded front-end bundle + `licenses/kicad-webview/` (including the
  `SOURCE_INFO.md` provenance record).
- **Source availability (MPL-2.0 §3.2):** OpenPCB AI distributes KiCad WebView **2.0.5 unmodified**
  (upstream build artifacts, byte-for-byte as obtained). The complete corresponding source for the
  exact version is available upstream at <https://github.com/wayri/kicad-webview/tree/v2.0.5>;
  per-file SHA-256 hashes are recorded in `licenses/kicad-webview/SOURCE_INFO.md`. No OpenPCB AI
  modifications were made to MPL-covered files; if a future release modifies them, the modified
  source files must be made available under MPL-2.0.
- **Embedded third-party components inside the SDK:** Three.js 0.171.0 (MIT), fzstd 0.1.1 (MIT), and
  an owner-provided SPIKE geometry subset (MPL-2.0 for the supplied subset). The SDK's
  `THIRD-PARTY-NOTICES.md` and `TRADEMARKS.md` are retained and shipped; see
  `docs/THIRD_PARTY_NOTICES.md`.
- **Trademarks:** the SDK documentation notes that "KiCad WebView" identifies the upstream project
  maintained by wayri and that the software license grants no trademark rights. OpenPCB AI is
  independent of and not endorsed by KiCad, Altium, Atlassian or the upstream SDK maintainers.

### 3.2 npm dependencies

The audited dependency snapshot has **275 npm packages: 7 runtime** (`@tauri-apps/api` —
Apache-2.0 OR MIT, used under MIT; `lucide-react` — ISC; `react`, `react-dom`, `scheduler`, `three`,
`zustand` — MIT) and **268 development** packages. They retain their own licenses; the project does not relicense them.
`package-lock.json` pins versions and integrity hashes. The audited lockfile resolves from
`registry.npmmirror.com`; a public release should regenerate/verify the lockfile against the public
npm registry (see the P1-004 dependency audit in the source tree).

### 3.3 Rust crates

The audited snapshot has **385 Rust crates** (the root crate plus 384 crates.io dependencies; 361 in
the runtime graph and 23 build-only), including **5 MPL-2.0 runtime crates** (`cssparser`,
`cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`). No GPL/AGPL crates were found in the
shipped dependency set. Crate licenses, versions and repository URLs are listed in the SBOM and
`licenses/THIRD_PARTY_LICENSES_RUST.txt`; MPL-2.0 crates are used unmodified and their source is
available from crates.io at the pinned versions. SPDX identifiers and repository URLs are provided
for crates that ship no standalone license file.

### 3.4 Test data and research data — not redistributed

- **KiCad official demo projects** (`ecc83`, `complex_hierarchy`, `kit-dev-coldfire-xilinx_5213`)
  are **GPL-3.0**. They were used only as local test data for verification. They are **never**
  redistributed with OpenPCB AI source or binary candidates, and are excluded from any public
  release. Derived local variants and exported test results built from them are likewise local-only.
- **KERO / inverter research models** are non-redistributable local-only research data; they are
  **excluded** from all candidates.
- **KiCad Packages3D** is not bundled. No third-party 3D models (WRL/STEP/GLB), fonts or images are
  shipped. Only the project-authored demo, parametric 3D placeholders and self-generated icons/logo
  are bundled.
- **Synthetic P1-002/P1-003 fixtures** and the self-authored demo are project-owned and may be
  redistributed under Apache-2.0; the synthetic fixtures remain local test data and are not part of
  the binary candidate.

## 4. How to verify a package

- **`THIRD_PARTY_NOTICES.md`** — canonical third-party notices for the release
  ([public copy](THIRD_PARTY_NOTICES.md); source tree `artifacts/p1_004/compliance/`). It covers npm,
  Rust, the KiCad WebView SDK and its embedded components.
- **`SBOM/`** — CycloneDX 1.5 SBOM for `0.3.0-rc.3` (`OpenPCB-AI-0.3.0-rc.3.cdx.json`; 669 components
  — 225 required / 444 excluded; the source candidate additionally has
  `OpenPCB-AI-0.3.0-rc.3-source.cdx.json`, 672 components including 3 own-source aggregates), plus
  `README.md` and `SBOM-VALIDATION.json`; **`SPDX/`** — SPDX 2.3 manifest
  (`OpenPCB-AI-0.3.0-rc.3.spdx.json`, 670 packages, 1,591 relationships) and README. In the source
  package these live under `compliance/`; in the binary package under `SBOM/` and `SPDX/`.
- **`licenses/`** — `THIRD_PARTY_LICENSES_RUST.txt` and `licenses/kicad-webview/` (`LICENSE`,
  `THIRD-PARTY-NOTICES.md`, `TRADEMARKS.md`, `SOURCE_INFO.md`).
- **`LICENSE`, `NOTICE`, `COPYRIGHT`** — project Apache-2.0 text and attribution.
- **P1-005 compliance ships.** The source candidate's `compliance/` directory contains the P1-005
  set: `LICENSE`, `NOTICE`, `COPYRIGHT`, `licenses/**`, `SBOM/**` (binary and source CycloneDX
  SBOMs), `SPDX/**`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `LICENSE_AUDIT.md` and
  `DEPENDENCY_LICENSE_AUDIT.md`. The dependency set, SBOM component counts (669 binary / 672 source)
  and SPDX counts (670 packages / 1,591 relationships) are unchanged from P1-004; project-level
  author/copyright metadata in the SBOM/SPDX was updated to Lei Meng, and the two audit records carry
  a P1-005 author/copyright update note. The other P1-004/P1-005 reports (`OWNERSHIP_AUDIT.md`,
  `RESOURCE_DISTRIBUTION_AUDIT.md`, `SECURITY_REAUDIT.md`, `BUILD_TEST_REPORT.md`, `RELEASE_GATE.md`,
  `P1_004_FINAL_REPORT.md`, `THIRD_PARTY_AND_LICENSE_CHECK.md`), raw scan/evidence data, the
  license/whitelist scanner outputs under `artifacts/p1_004/license/` and `artifacts/p1_005/`, and
  all P1-002/P1-003 records remain in the development tree only (`artifacts/p1_004/`,
  `artifacts/p1_005/`, `artifacts/p1_00x/`) and are **not shipped in either candidate**.
- To verify the candidate contents and checksums, see the "Install and run" section of the
  [README](../README.md) and `RELEASE_MANIFEST.json` / `SHA256SUMS.txt`.

## 5. Third-party notice obligations

- When redistributing a binary candidate, keep `LICENSE`, `NOTICE`, `COPYRIGHT`,
  `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `LICENSING.md`, `SBOM/`, `SPDX/` and the
  `licenses/` directory intact and unmodified.
- **MPL-2.0:** retain the SDK's `LICENSE`, `THIRD-PARTY-NOTICES.md` and `TRADEMARKS.md`, keep the
  unmodified files' notices, and make the corresponding source available as described in §3.1.
- **MIT/ISC/BSD/Apache-2.0 dependencies:** retain copyright and permission notices; the notices file
  and SBOM list them.
- **No relicensing:** you may not represent third-party components as Apache-2.0 or remove their
  notices. If you modify MPL-2.0 files, MPL-2.0 obligations attach to those files.

## 6. Contributor licensing (inbound = outbound)

- Contributions are accepted under **Apache-2.0**, the project license (inbound = outbound). No CLA
  or copyright assignment is required or requested; contributors retain copyright in their own
  contributions. Do not add a CLA/DCO without legal review.
- New own source files must carry `SPDX-License-Identifier: Apache-2.0`; third-party material must be
  identified with source, version, license and notices, and must not be under an incompatible
  license. Do not relicense third-party code.
- See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full policy and required PR provenance statement.

## 7. Trademarks and independence

Apache-2.0 §6 does not grant trademark rights. "KiCad", "Altium", "Atlassian", "Three.js", "Tauri",
"Rust", "React" and other names are the property of their respective owners. OpenPCB AI is an
independent project and is not affiliated with, sponsored by or endorsed by the KiCad project, the
KiCad WebView upstream maintainers, or any other third party. "KiCad" in this documentation is used
descriptively to identify the file formats and ecosystem OpenPCB AI works with.

## 8. Release status, Owner declaration and PUBLISHED pre-release (`PUBLIC_RELEASE_GO` granted)

**Current status (2026-12-17): `PUBLIC_RELEASE_GO` GRANTED by the Owner; `0.3.0-rc.3` is published as a public pre-release (GitHub tag `v0.3.0-rc.3`).** The Owner declared/confirmed that all lawful rights in project-owned code belong to the Owner, that no employees/outsourced personnel/other developers contributed code, that no unauthorized third-party code is included, and that project-owned code is licensed under Apache-2.0; the Owner authorized commit/push/tag/GitHub Release and public repository. The release is a **pre-release**, not a formal `0.3.0`; the Windows binary is **unsigned**; the online npm/Cargo vulnerability audit performed for this release is **not** a zero-vulnerability guarantee. The P1-006 `E05` AI-tool-terms item was not supplied and no terms are fabricated (Owner declaration is the recorded basis; AI-tool terms remain NOT VERIFIED); no independent legal review is claimed. The conditions below were the pre-release checklist and are satisfied/recorded for the P1-007 release (audit reports referenced here live in the development tree `artifacts/p1_004/reports/`, `artifacts/p1_005/reports/`, `artifacts/p1_006/reports/`, `artifacts/p1_007/` and are **not shipped in the packages**):

1. **Owner approval** — explicit Owner authorization to publish the rc.3 candidate(s) publicly, with
   the final release gate recorded (`RELEASE_GATE.md`).
2. **Author / copyright holder** — the Owner supplied **Lei Meng <evangel2022@163.com>** for P1-005;
   `NOTICE`, `COPYRIGHT`, the READMEs, the compliance notices/policy/audit copies and the project
   SBOM/SPDX metadata record this identity. Any further change to holder details requires updating
   these records and rebuilding/re-scanning the candidates.
3. **Final license/compliance scan PASS** — binary and source candidate scans report PASS (no
   critical/high findings), and candidates are not modified after the final scan (any content change
   requires rebuild + re-scan).
4. **Build/test regression evidence and audits** — `BUILD_TEST_REPORT.md` / `RELEASE_GATE.md` from
   the rc.3 regression; final `OWNERSHIP_AUDIT.md` and `RESOURCE_DISTRIBUTION_AUDIT.md` consistent
   with the candidates.
5. **No unresolved high/critical findings** in the security re-audit or license audit.
6. **Networked release verification** — performed for this release: online `npm audit` against the
   official npmjs registry (275 dependencies → 0 advisories at query time) and Cargo OSV querybatch
   (all 385 Cargo.lock packages → 0 advisory entries at query time); this is a point-in-time result,
   **not** a zero-vulnerability guarantee (see P1-007 release notes/audit records). Remaining residual
   items: official CycloneDX/SPDX validators not run; the lockfile still resolves from
   `registry.npmmirror.com` (not regenerated against npmjs); registry/tarball re-fetch not done; the
   artifact is unsigned (no code-signing / signed-attestation process).
7. **Final gate recorded for the exact scanned packages.** Any content change (docs,
   notices, SBOM, SPDX, examples or exe) requires a rebuild, re-scan and refreshed gate evidence.
   The P1-007 rebuilt pre-release (docs/README/SPDX-header fixes only) is the published artifact;
   its hashes are recorded in the P1-007 release notes and GitHub Release assets.

`DISTRIBUTION_POLICY.md` is the authoritative public copy of the distribution rules (see its §6 for
the full `PUBLIC_RELEASE_GO` conditions); the P1-004 license audit (`LICENSE_AUDIT.md` — shipped in
the source candidate under `compliance/`; also in the development tree under
`artifacts/p1_004/reports/`) records the evidence behind this map.

## 9. No legal advice; historical documents

This map is a good-faith summary for a pre-1.0 candidate and is **not legal advice**. Consult
qualified counsel for distribution questions. Historical P1-002/P1-003 documents in the repository
(`docs/P1_003_*`, `docs/P1_002_*`, `docs/MVP_*`, old `LICENSE_AUDIT.md`/`DISTRIBUTION_POLICY.md`)
were written under the earlier internal-evaluation posture and are **superseded** for `0.3.0-rc.3`
by this document, the [README](../README.md) and the P1-004/P1-005 compliance set; they are not
included in the source candidate. The frozen P1-004 documents and `artifacts/p1_004/**` are kept
byte-identical for historical traceability; where they still say the copyright-holder legal name is
"pending Owner confirmation", that wording is **superseded** for P1-005 by the Owner-provided
identity in `NOTICE`/`COPYRIGHT` (Lei Meng <evangel2022@163.com>). The current limitations document
in the candidates is `P1_005_KNOWN_LIMITATIONS.md`; `P1_004_KNOWN_LIMITATIONS.md` is a historical
P1-004 document retained in the development tree only (excluded from the P1-005 candidates). The
current author/copyright statement is in the READMEs, `NOTICE`, `COPYRIGHT`, this map and
`artifacts/p1_005/reports/THIRD_PARTY_AND_LICENSE_CHECK.md`.

---

*OpenPCB AI 0.3.0-rc.3 — final public pre-release (GitHub tag `v0.3.0-rc.3`; not a formal `0.3.0`);
unsigned Windows binary; published under the Owner's approval/declaration dated 2026-12-17.*
