# OpenPCB AI 0.3.0-rc.3 — Distribution Policy

| Field | Value |
|---|---|
| Milestone | DSH-OPENPCB-P1-007 — final public pre-release (policy carried forward from P1-004/P1-005; release status & Owner declaration updated) |
| Release | OpenPCB AI **0.3.0-rc.3 final public pre-release** (GitHub tag `v0.3.0-rc.3`; <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>) — Windows x64 binary `OpenPCB-AI-0.3.0-rc.3-win-x64.zip` (unsigned) and source `OpenPCB-AI-0.3.0-rc.3-source.zip`. Not a formal `0.3.0`. |
| Project license (project-owned code) | **Apache License, Version 2.0** (SPDX: `Apache-2.0`) — official apache.org text, unmodified, SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` |
| Third-party licenses | Unchanged: each third-party component keeps its own license and notices (see `THIRD_PARTY_NOTICES.md`, `licenses/`, `SBOM/`, `SPDX/`) |
| Author / copyright holder | **Lei Meng <evangel2022@163.com>** — Copyright (c) 2026 Lei Meng (see `NOTICE`, `COPYRIGHT`). **Owner declaration/confirmation (2026-12-17):** all lawful rights in project-owned code belong to the Owner; no employees, outsourced personnel or other developers contributed code; no unauthorized third-party code is included; project-owned code is licensed under Apache-2.0. |
| Gate | **`PUBLIC_RELEASE_GO` GRANTED (Owner, 2026-12-17)** — published as a **public pre-release** `0.3.0-rc.3` (GitHub tag `v0.3.0-rc.3`; repository & Release public). Not a formal `0.3.0`; Windows binary unsigned; online npm/Cargo vulnerability audit performed for this release (not a zero-vulnerability guarantee); residual risks accepted by the Owner's explicit publication directive (see §6) |
| Audit records | `LICENSE_AUDIT.md` and `DEPENDENCY_LICENSE_AUDIT.md` are embedded in the source candidate under `compliance/`. The other milestone reports (`OWNERSHIP_AUDIT.md`, `RESOURCE_DISTRIBUTION_AUDIT.md`, `SECURITY_REAUDIT.md`, `BUILD_TEST_REPORT.md`, `RELEASE_GATE.md`, `P1_004_FINAL_REPORT.md`) are **working copies under `artifacts/p1_004/reports/` and are not shipped** in the source or binary candidate; scan/whitelist records are under `artifacts/p1_004/license/` |

> This is an engineering distribution policy, **not legal advice**. See `LICENSE_AUDIT.md` and `DEPENDENCY_LICENSE_AUDIT.md` for evidence, risks and limitations.

---

## 1. What changed in P1-004 / P1-005

The Owner formally authorized **Apache-2.0 for OpenPCB AI-owned code and documentation with lawful provenance**.
The root `LICENSE` is now the official Apache License 2.0 text (byte-identical to
https://www.apache.org/licenses/LICENSE-2.0.txt), `package.json` and `src-tauri/Cargo.toml` declare
`Apache-2.0`, `NOTICE` and `COPYRIGHT` state the attribution and ownership, and project-owned
source files carry `SPDX-License-Identifier: Apache-2.0` headers. Open-source docs (README, CONTRIBUTING,
CODE_OF_CONDUCT, SECURITY, SUPPORT, LICENSING) were added.

**Third-party components were not relicensed.** KiCad WebView 2.0.5 (MPL-2.0), the 7 npm runtime packages,
the Rust crates and the SDK-bundled third parties remain under their own licenses. The dependency set is
unchanged from rc.2 (npm 275, Rust 385, 5 MPL-2.0 runtime crates).

**P1-005** records the Owner-provided author / copyright-holder identity — **Lei Meng
<evangel2022@163.com>**, Copyright (c) 2026 Lei Meng — in `NOTICE`, `COPYRIGHT`, the READMEs, the
compliance notices/policy/audit copies and the project-level SBOM/SPDX metadata. The earlier P1-004
"pending Owner confirmation" wording is superseded for P1-005 (frozen P1-004 documents are unchanged).
P1-005 also adds `assets/screenshots/**` — real captures of the built-in self-authored OpenPCB Demo
(project-owned, Apache-2.0). The dependency set and third-party licenses are unchanged from P1-004.

---

## 2. Redistribution under Apache-2.0 (project-owned code)

The OpenPCB AI project-owned code, documentation and self-authored demo/brand assets are licensed under
Apache-2.0. Subject to the Apache-2.0 terms and the third-party obligations in §3, **redistribution of the
unmodified binary and source candidates is permitted** (including modification and commercial use under
Apache-2.0 §2/§4). This is a change from the earlier proprietary/UNLICENSED internal-evaluation notice.

Recipients redistributing the project work (or a derivative) must, as required by Apache-2.0 §4:

1. give recipients a copy of the **LICENSE** (Apache-2.0);
2. retain the **NOTICE** file and its attribution notices (including "Copyright (c) 2026 Lei Meng" and "OpenPCB AI — authored by Lei Meng <evangel2022@163.com>"), and retain **COPYRIGHT**;
3. mark modified files with prominent notices; retain all copyright, patent, trademark and attribution notices from the source;
4. include any NOTICE content from third-party components distributed with the work (see §3 and `THIRD_PARTY_NOTICES.md`).

Apache-2.0 includes a patent grant (§3) and defensive termination; it is provided **"AS IS", WITHOUT
WARRANTIES OR CONDITIONS OF ANY KIND**, and the project is not liable for damages (§7). The project does
not claim trademark rights over third-party names (§5).

**Author / copyright holder:** for P1-005 the Owner supplied **Lei Meng <evangel2022@163.com>** as the
author / copyright holder — `Copyright (c) 2026 Lei Meng`, `OpenPCB AI — authored by Lei Meng
<evangel2022@163.com>`. This is recorded in `NOTICE` and `COPYRIGHT`; no company, organisation,
separate legal entity, address or other contributor has been invented, and "OpenPCB AI" is the project
name. The P1-004 wording that left the holder "pending Owner confirmation" is superseded for P1-005
(frozen P1-004 documents under `artifacts/p1_004/` are unchanged). Any later change to holder details
requires updating the records and rebuilding/re-scanning the candidates.

---

## 3. Third-party obligations (unchanged, must be preserved)

| Component | License | Redistribution obligations | Satisfied by |
|---|---|---|---|
| npm runtime (7): react, react-dom, scheduler, three, zustand (MIT); lucide-react (ISC); @tauri-apps/api (Apache-2.0 OR MIT, MIT elected) | permissive | retain copyright + permission texts | `THIRD_PARTY_NOTICES.md` §3; `LICENSE`; `NOTICE` |
| Rust crates (384 crates.io; 208 in the Windows x64 normal graph incl. 19 proc-macros, 17 build-only, 159 other-target) | permissive majority | retain notices; 38 no-file crates rely on declared SPDX + repository + standard license texts in the appendix (best-effort attribution gap) | `licenses/THIRD_PARTY_LICENSES_RUST.txt`; `THIRD_PARTY_NOTICES.md` §4; `SBOM/`; `SPDX/` |
| **MPL-2.0 crates (5)**: cssparser, cssparser-macros, dtoa-short, option-ext, selectors | MPL-2.0, file-level | retain license text + notice, make corresponding source available for the exact version, state unmodified; if modified, publish modified MPL source files | `THIRD_PARTY_NOTICES.md` §4.1 + MPL-2.0 text; appendix; crates.io URLs + Cargo.lock checksums; unmodified |
| **KiCad WebView 2.0.5** | MPL-2.0 | retain LICENSE, THIRD-PARTY-NOTICES.md, TRADEMARKS.md, source availability, banner; unmodified; if modified, publish modified MPL source files | `licenses/kicad-webview/{LICENSE,THIRD-PARTY-NOTICES.md,TRADEMARKS.md,SOURCE_INFO.md}`; `public/kicad-webview/` in source candidate; banner intact |
| SDK-bundled Three.js 0.171.0 / fzstd 0.1.1 (MIT), SPIKE geometry subset (MPL-2.0) | MIT / MPL-2.0 | retain upstream notices | `licenses/kicad-webview/THIRD-PARTY-NOTICES.md`; notices §2 |
| Self-authored OpenPCB-Demo, icons/logo, docs | Apache-2.0 (project-owned) | Apache-2.0 + NOTICE obligations | `LICENSE`, `NOTICE`, `COPYRIGHT`; demo under `examples/` |

**MPL-2.0 compatibility:** MPL-2.0 is a file-level weak copyleft. It permits distribution inside a larger
work under Apache-2.0 and does not relicense the Apache-2.0 project code or the other components, provided
the MPL-covered files remain under MPL-2.0, their notices/license text are retained and source is available.
The 5 MPL crates and KiCad WebView are used unmodified, so no modified-source publication obligation is
triggered. Do not remove `licenses/`, `THIRD_PARTY_NOTICES.md`, `NOTICE`, or the SDK banner/notices.

No GPL/AGPL code is in the runtime dependencies; `r-efi` (`MIT OR Apache-2.0 OR LGPL-2.1-or-later`) is
elected under MIT/Apache-2.0 and is not compiled for the Windows target.

---

## 4. What is NOT distributed (must remain excluded)

The following are **local-only** and are excluded from both candidates, the SBOM components and any public
distribution. They **must be removed** if a redistribution is assembled from a working tree:

- **GPL-3.0 KiCad official demo projects** (`ecc83`, `complex_hierarchy`, `kit-dev-coldfire-xilinx_5213` and
  variants) and any derived fixtures/exports/WRL — local test data only. Distributing them would attach
  GPL-3.0 source/same-licence obligations incompatible with this Apache-2.0 release. The source candidate
  contains only empty fixture placeholders/fetch scripts; real demo data is fetched locally by the tester.
- **KERO and 3-phase-inverter research data** (not redistributable; no open-hardware grant on file) — local
  research only, never an example.
- **All 3D models** (WRL/STEP/STP/GLB/GLTF), KiCad `kicad-packages3D`, vendor STEP/WRL and UI-003 sandbox
  models — none acquired/cleared for shipment; **none shipped**. The shipped demo has no 3D models.
- **Local verification tools** (Python: gerbonara Apache-2.0, pygerber MIT, kiutils **GPL-3.0**, etc.) — local
  only; no Python in the product and no GPL code copied.
- **Test/evidence material**: `artifacts/**`, synthetic scale fixtures, heap snapshots, E2E/performance/
  recovery evidence, screenshots of third-party test data, logs, user data, build intermediates
  (`node_modules`, `dist`, `src-tauri/target`, `src-tauri/gen`).
- **Screenshots** of third-party/GPL test projects are excluded; the only screenshots shipped are
  `assets/screenshots/**` — real captures of the running application showing the built-in self-authored
  OpenPCB Demo (project-owned, Apache-2.0; provenance in `assets/screenshots/README.md`).
- **Secrets / credentials / local machine paths / usernames** — none in the candidates; the exe is built
  with path remapping.
- **Historical P1-001/P1-002/P1-003 reports and evidence** — superseded, not part of rc.3.

The **only** example design is the self-authored OpenPCB-Demo (`examples/OpenPCB-Demo/`), Apache-2.0,
generated by `scripts/gen-kicad-demo.mjs`, not derived from any third-party design. It is illustrative demo
data, not a validated electronic design and not for manufacturing.

The release-candidate **whitelists** (`artifacts/p1_004/license/rc3-binary-whitelist.json` and
`rc3-source-whitelist.json`) are default-deny; the scanner (`scan-p1_004.mjs`) enforces allowed files,
forbidden extensions/directories/content, hash/manifest integrity and SBOM reconciliation. Any change to a
candidate after the final scan requires a rebuild and re-scan.

---

## 5. Trademarks and no endorsement

"KiCad" is the name of the independent KiCad project; "KiCad WebView" identifies the upstream project
maintained by wayri. OpenPCB AI is **not affiliated with or endorsed by** KiCad, wayri, Altium, Atlassian,
Slack, Notion, Tauri, React, Three.js, Lucide or any other third-party project. Their names are used for
identification only and remain the property of their respective owners. The MPL-2.0 license grants no
trademark rights; the SDK ships its upstream `TRADEMARKS.md`. No trademark claim is made over third-party
names, logos or marks. OpenPCB AI does not claim certification or manufacturing sign-off for its checks or
Gerber/Excellon exports.

---

## 6. Gate: `PUBLIC_RELEASE_GO` GRANTED — final public pre-release

**Current decision (2026-12-17): `PUBLIC_RELEASE_GO` GRANTED by the Owner; `0.3.0-rc.3` is published as a public pre-release (GitHub tag `v0.3.0-rc.3`).**

The Owner declared/confirmed (2026-12-17) that all lawful rights in project-owned code belong to the
Owner, that no employees/outsourced personnel/other developers contributed code, that no unauthorized
third-party code is included, and that project-owned code is licensed under Apache-2.0. The Owner
authorized the GitHub delivery (public repository, commit, push, tag `v0.3.0-rc.3`, GitHub Release).
The release is a **pre-release**, **not** a formal `0.3.0`; the Windows binary is **unsigned**; the
online npm/Cargo vulnerability audit performed for this release is **not** a zero-vulnerability
guarantee; residual risks (see `P1_005_KNOWN_LIMITATIONS.md`, P1-006 security/license audits and the
P1-007 release notes) are accepted via the Owner's explicit publication directive. The conditions
below were the pre-release gate checklist and are satisfied/recorded for the P1-007 release:

### Conditions for `PUBLIC_RELEASE_GO` (Owner decision; final gate determined by the Lead/Owner)

1. **Owner approval** — explicit Owner authorization to publish the rc.3 candidate(s) publicly, with the
   final release gate recorded (`RELEASE_GATE.md`).
2. **Author / copyright-holder record** — the Owner supplied **Lei Meng <evangel2022@163.com>** for
   P1-005; `NOTICE`, `COPYRIGHT`, the READMEs, the compliance notices/policy/audit copies and the
   project-level SBOM/SPDX metadata record this identity. Any change to holder details requires
   updating these records and rebuilding/re-scanning the candidates.
3. **Final license/compliance scan PASS** — `rc3-binary-scan-report.json` and `rc3-source-scan-report.json`
   status **PASS** (0 critical/high), final hashes recorded in the release gate; candidates not modified
   after scanning.
4. **Build/test regression evidence** — `BUILD_TEST_REPORT.md` / `RELEASE_GATE.md` from e2e4 and Lead's
   final checks (tests, E2E, clean-env, missing-resource, source-candidate verification).
5. **Ownership / resource audits** — `OWNERSHIP_AUDIT.md` (no external contributors/outsourced code/copied
   snippets; AI-assisted development under Owner direction) and `RESOURCE_DISTRIBUTION_AUDIT.md` (excluded
   resources) final and consistent with the candidates; these are working copies under
   `artifacts/p1_004/reports/`, not shipped in either candidate.
6. **Networked release verification** — performed for this release: online `npm audit` against the
   official npmjs registry (275 dependencies → 0 advisories at query time) and Cargo OSV querybatch
   (all 385 Cargo.lock packages → 0 advisory entries at query time); a point-in-time result, **not** a
   zero-vulnerability guarantee (see P1-007 release notes/audit records). Remaining residual items:
   official CycloneDX/SPDX validators not run; lockfile still resolves from `registry.npmmirror.com`
   (not regenerated against npmjs); registry/tarball re-fetch not done; unsigned artifact (no
   code-signing / signed-attestation process).
7. **No unresolved high/critical findings** in the security re-audit or license audit.

If any candidate content changes after the final scan (including docs, notices, SBOM, SPDX, examples or the
exe), the candidate must be rebuilt, re-scanned and the gate evidence refreshed.

---

## 7. Warranty and liability

The project code is provided under Apache-2.0 on an "AS IS" basis, without warranties or conditions of any
kind, express or implied (see `LICENSE` §7–§8). Third-party components are provided under their own
licenses. OpenPCB AI's checks and Preview Gerber/Excellon exports are **not** KiCad official DRC/ERC, not
manufacturing sign-off and not a certified EDA tool; do not use them as the sole basis for fabrication.

---

## 8. Contacts and records

- Project documentation: `README.md`, `docs/LICENSING.md`, `docs/THIRD_PARTY_NOTICES.md`, `docs/DISTRIBUTION_POLICY.md`.
- Compliance records (source candidate `compliance/`): `LICENSE`, `NOTICE`, `COPYRIGHT`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `LICENSE_AUDIT.md`, `DEPENDENCY_LICENSE_AUDIT.md`, `SBOM/`, `SPDX/`, `licenses/`. Other milestone audit reports are working copies under `artifacts/p1_004/reports/` and are **not** embedded in either candidate.
- Scanner, whitelists and final reports: `artifacts/p1_004/license/` (development tree; working copies).
- Public release was approved by the project Owner on 2026-12-17 (author / copyright holder:
  Lei Meng <evangel2022@163.com>); report any incomplete third-party notice or license question to
  the project owner.

*Final gate statement (P1-007, 2026-12-17): **`PUBLIC_RELEASE_GO` GRANTED** — Owner declaration of
rights and Apache-2.0 licensing, and explicit authorization to publish. `0.3.0-rc.3` is published as a
**public pre-release** (GitHub tag `v0.3.0-rc.3`). Apache-2.0 project code; third-party obligations
documented; online npm/Cargo vulnerability audit performed (no advisories returned at query time — not
a zero-vulnerability guarantee); Windows binary unsigned. Copyright holder: Lei Meng
<evangel2022@163.com>. This document is an engineering record, not legal advice.*
