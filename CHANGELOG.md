# Changelog — OpenPCB AI

This is the public-facing changelog for OpenPCB AI release candidates. Detailed
milestone evidence (P1-001/P1-002/P1-003/P1-004) is kept in the source tree under
`artifacts/p1_00x/` and `docs/P1_00x_*` for audit; historical reports are snapshots of
their time and are superseded by later milestones and by `NOTICE`, `COPYRIGHT` and
`docs/LICENSING.md`.

## [0.3.0-rc.3 final public pre-release] — 2026-12-17 (P1-007: Owner confirmation, documentation fixes, authorized GitHub Release)

**Status:** `0.3.0-rc.3` is published as a **public GitHub pre-release** (tag `v0.3.0-rc.3`; repository
<https://github.com/evangel2022/OpenPCB-AI>; Release
<https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>). It remains a **pre-release**,
not a formal `0.3.0`. No new features; exe/code/dependencies unchanged (`openpcb-ai.exe` 5,224,448 B,
SHA-256 `3f72bcb9da0de582d06341b99fdd7cd28f947d41229bc27c005123857556ed43`); rebuilt package is docs-only.

### Owner declaration / confirmation (2026-12-17)
- All lawful rights in project-owned code belong to the Owner (Lei Meng).
- No employees, outsourced personnel or other developers contributed code.
- No unauthorized third-party code is included.
- Project-owned code is licensed under Apache License 2.0.
- The Owner authorized the remaining release work and the GitHub delivery: public repository, commit,
  push, tag `v0.3.0-rc.3`, and GitHub Release.
- The P1-006 `E05` AI-tool-terms item was not supplied; no terms are fabricated — the Owner
  declaration is the recorded provenance basis and AI-tool terms remain NOT VERIFIED. No independent
  legal review is claimed.

### Documentation & compliance fixes (P1-007 rebuild)
- **F1 fixed:** root `SECURITY.md`, `SUPPORT.md` and `CONTRIBUTING.md` now link to the current
  limitations document `docs/P1_005_KNOWN_LIMITATIONS.md` (previously stale links to the excluded
  `P1_004_KNOWN_LIMITATIONS.md`).
- **F2 fixed:** `assets/screenshots/README.md` dev-tree provenance links were neutralized to plain
  code paths; in-package `provenance.json` and `SHA256SUMS.txt` remain the provenance/checksum
  references.
- **F-01 fixed:** `scripts/p1_005-{baseline,build-rc,final-checksums,package-source}.mjs` (and P1-006/
  P1-007 maintainer scripts) now carry `// SPDX-License-Identifier: Apache-2.0`; no logic change.
- **Public status updated:** README EN/ZH, `docs/P1_005_KNOWN_LIMITATIONS.md`, `docs/LICENSING.md`,
  `docs/THIRD_PARTY_NOTICES.md`, `docs/DISTRIBUTION_POLICY.md` and the docs audits now state the final
  published pre-release status, Owner declaration, unsigned Windows binary and GitHub Release links.
- **Canonical docs counts:** `docs/` 48 unique files = **15 public + 33 excluded**; source candidate
  docs 15, binary candidate docs 17; the earlier "47" was the pre-`TEST_FIXTURES.md` snapshot
  (14 retained + 33 excluded). See `docs/PUBLICATION_EXCLUSION_AUDIT.md` and
  `docs/README_CONTENT_AUDIT.md`.
- **Rebuilt rc.3 package:** P1-007 rebuilt source and binary assets (same exe, same code/deps) with
  the fixed public docs/README and SPDX headers; release hashes are recorded in the P1-007 release
  notes and GitHub Release assets.

### Online vulnerability audit
- An online npm/Cargo vulnerability audit was performed for this release; see the P1-007 release
  notes/audit records for results. It is **not** a zero-vulnerability guarantee.

### Residuals / non-claims (unchanged)
- `0.3.0-rc.3` pre-release; not a formal `0.3.0`; Windows binary **unsigned**; no auto-update; no
  telemetry; not KiCad official DRC/ERC, not manufacturing-approved CAM, not an autonomous AI
  system; GPL-3.0 KiCad demos / KERO / inverter / third-party 3D data remain excluded; package
  limitations apply (see `docs/P1_005_KNOWN_LIMITATIONS.md` and the P1-007 release notes).

## [0.3.0-rc.3 presentation refresh] — 2026-12-17 (P1-005: bilingual README, real screenshots, publication governance)

### Added
- **Bilingual project homepage:** English **README.md** and Chinese **README.zh-CN.md** with matching
  sections, bilingual switch links, pain-point/feature mapping, honest Implemented / Partial / Planned
  statuses, installation, build/test instructions, limitations, licensing and contact details.
- **Real application screenshots:** `assets/screenshots/{dashboard,schematic-editor,pcb-layout-editor,pcb-3d-viewer,ai-assistant,design-check}.png`
  (1600×960, captured from the running desktop app on the built-in self-authored demo) with bilingual
  captions and provenance in `assets/screenshots/README.md`.
- **Author & contact:** **Lei Meng** and `evangel2022@163.com` (mailto) shown prominently in both
  READMEs; `NOTICE`/`COPYRIGHT` updated to Copyright © 2026 Lei Meng (Owner-provided author).
- **Publication governance:** `docs/README_CONTENT_AUDIT.md` (README claims/bilingual/screenshots) and
  `docs/PUBLICATION_EXCLUSION_AUDIT.md` (every `docs/` file classified; public allowlist and exclusions).
- **Refreshed candidates in new, non-overwriting paths:** `artifacts/p1_005/source/OpenPCB-AI-0.3.0-rc.3-source.zip`
  and `artifacts/p1_005/release/OpenPCB-AI-0.3.0-rc.3-win-x64.zip` (P1-004 candidates remain frozen).
- **Local Git configuration:** repository initialized locally on `main`; `origin` set to the target
  `https://github.com/evangel2022/OpenPCB-AI.git`; **no commit, push, tag or GitHub Release performed**.

### Changed
- `README.md` rewritten as the English project homepage; older P1-004 README content is preserved in
  the frozen P1-004 source candidate and audit tree.
- `.gitignore` now also excludes internal historical docs (P1-001/P1-002/P1-003, MVP/acceptance/legacy
  assets/license audit/manifest) from future public Git commits; originals are kept locally for audit.
- New binary candidate mirrors the repository's `docs/` and `assets/screenshots/` layout so README
  links resolve inside the package; package metadata/licences updated for the P1-005 author information.

### Unchanged (still non-claims)
- Application code/exe unchanged from P1-004 rc.3 (exe SHA-256 `3f72bcb9…`, 5,224,448 B); no new EDA,
  DRC/ERC, manufacturing or AI features. Apache-2.0 applies only to project-owned code/docs/self-authored
  demo/screenshots of the demo; third-party components retain their licenses; GPL-3.0 test data,
  KERO/inverter research data, third-party 3D models and internal reports are not shipped.
- Status remains a **local open-source candidate** (`OPEN_SOURCE_PRESENTATION_READY`, not a public
  release). `PUBLIC_RELEASE_GO` still requires Owner approval and final legal/security confirmation.

## [0.3.0-rc.3] — 2026-12-17 (P1-004: Apache-2.0 license migration & open-source release preparation)

### Licensing / ownership
- **Project-owned code, documentation and project-authored assets are now licensed
  under the Apache License, Version 2.0** (official text obtained from apache.org;
  root `LICENSE`, `NOTICE`, `COPYRIGHT`, `docs/LICENSING.md`). This follows the project
  Owner's formal authorization for OpenPCB AI-owned material with lawful provenance.
- `SPDX-License-Identifier: Apache-2.0` headers applied to project-owned source files
  (TS/TSX/CSS/Rust/JS/MJS/Python/PowerShell); third-party files (KiCad WebView SDK,
  npm/Rust deps) keep their own licenses and marks and are **not** relicensed.
- Ownership & contributor provenance audit, dependency license compatibility audit,
  resource distribution audit, CycloneDX SBOM, SPDX manifest, refreshed third-party
  notices, contribution/security/support docs and distribution policy added.
- P1-004 left the copyright-holder legal name pending Owner input; no person/company was
  invented. **P1-005 supersedes this** with the Owner-supplied author/copyright identity
  **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng. Public release still
  requires explicit Owner approval.

### Resources
- OpenPCB release candidates continue to exclude GPL-3.0 KiCad demo projects and
  derivatives, KERO / 3-phase-inverter research data, third-party WRL/STEP/GLB models,
  local verification tools and audit evidence. Self-authored demo board
  (`public/kicad-demo`, `examples/OpenPCB-Demo`) is Apache-2.0 project-owned.
- Self-demo README and app metadata updated from the previous internal-evaluation
  wording; generated store keeps its SPDX header.

### Release candidates
- **Source Candidate**: `OpenPCB-AI-0.3.0-rc.3-source.zip` — own source, build configs,
  lockfiles, tests, selected docs, bundled MPL-2.0 SDK + licenses/notices, SBOM/SPDX,
  compliance audits. No `artifacts/**`, test data, 3D models, tools, or historical
  internal evidence.
- **Windows Binary Candidate**: `OpenPCB-AI-0.3.0-rc.3-win-x64.zip` — remapped exe
  (no build username/repo path), Apache-2.0 LICENSE/NOTICE/COPYRIGHT, third-party
  notices and license texts, SBOM/SPDX, self-authored demo example, README and known
  limitations. Not publicly released yet.
- Full regression on rc.3 (TypeScript, ESLint, Vitest, Rust tests, web/Tauri smoke,
  desktop E2E, A-level clean environment, missing-resource UX, security re-audit,
  source-candidate build/test) recorded in `artifacts/p1_004/reports/`.

### Status
- Local open-source candidate; **public release requires Owner approval**
  (`PUBLIC_RELEASE_GO` conditions in `artifacts/p1_004/reports/RELEASE_GATE.md`).
- Known limits unchanged: not a KiCad replacement, not official DRC/ERC, Gerber preview
  is **not manufacturing-approved**, 3D placeholder handling, partial netlist scope
  for bus/hidden-power/repeated-sheet projects, no real AI model execution, no code
  signing, A-level clean environment only, power-loss/symlink-branch untested.

## [0.3.0-rc.2] — 2026-12-17 (P1-003: internal owner-review candidate, superseded)
- Renderer heap investigation (root cause: test-harness ElementHandle leak; handle-safe
  harness + close-project derived-data cleanup), CSP + UNC/device/Junction hardening,
  real process-termination recovery E2E, 160–500 component / 2–8 layer benchmarks,
  SBOM/license audit, A-level clean environment, product E2E, rc.2 build.
- Distributed under the project's previous Proprietary/UNLICENSED internal-evaluation
  terms; **superseded for project-owned code by Apache-2.0 in rc.3**. Historical
  evidence under `artifacts/p1_003/` is preserved unchanged.

## [0.3.0-rc.1] — 2026-12-17 (P1-002: internal MVP release candidate, superseded)
- Independent netlist/BOM/Gerber validation, label-scope and Excellon fixes, export
  reliability, transaction fault injection, local security hardening, 31-minute soak,
  first internal RC. Preserved as historical evidence only.

## Earlier — P1-001 / UI-005 / UI milestones
- Real KiCad project import & Pro View (PCB / schematic / 3D via KiCad WebView),
  OpenPCB net association, BOM/CSV, OpenPCB Static Checks, preview Gerber/Excellon,
  safe working-copy transactions, Chinese/English UI. See `docs/` and historical
  acceptance reports (not part of the open-source candidate package).

*License: project-owned code is Apache-2.0 (see LICENSE/NOTICE); third-party components
retain their own licenses (see THIRD_PARTY_NOTICES.md and docs/LICENSING.md).*
