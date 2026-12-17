# OpenPCB AI

**AI-assisted open-source PCB/EDA engineering workspace for local KiCad projects.**

[English](README.md) · [简体中文](README.zh-CN.md)

**Author: Lei Meng** · **Email: [evangel2022@163.com](mailto:evangel2022@163.com)**

> **Version `0.3.0-rc.3` — final public pre-release (P1-007, published on GitHub).**
> OpenPCB AI `0.3.0-rc.3` is published as a **GitHub pre-release** with source and Windows x64 binary
> assets: [Release `v0.3.0-rc.3`](https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3) ·
> [repository](https://github.com/evangel2022/OpenPCB-AI) (tag `v0.3.0-rc.3`). It is a **pre-release**,
> **not** a formal `0.3.0` release. **Owner declaration/confirmation (2026-12-17):** all lawful rights in
> project-owned code belong to the Owner (Lei Meng); there are no employees, outsourced personnel or
> other developers contributing code; no unauthorized third-party code is included; project-owned code
> is licensed under Apache-2.0. The Windows binary is **unsigned**; an online npm/Cargo vulnerability
> audit was performed for this release (see release notes/audit records — **not** a zero-vulnerability
> guarantee).

OpenPCB AI turns a local KiCad project into a **reviewable engineering workspace**: a read-only
professional view, structured project data, BOM and net-association analysis, static checks, a
Gerber/Excellon preview, and safer working-copy edits with transactions and recovery — without
replacing KiCad or calling KiCad's official tools.

> **Scope and non-claims (read first):** OpenPCB AI is **not** a KiCad replacement, **not** KiCad
> official DRC/ERC, **not** manufacturing-approved CAM, and **not** an autonomous AI design system.
> Some UI pages are **illustrative demo data**, and the AI assistant is a **proposal simulation**
> (no real model API, no automatic project edits). See [Known limitations](#known-limitations) and
> [docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md).

---

## Why OpenPCB AI

| Pain point | What OpenPCB AI does about it | Status |
|---|---|---|
| **EDA onboarding is hard** — complex project formats; schematic, PCB, components and nets scattered across tools; existing projects are difficult for newcomers to understand | Reads real KiCad projects **read-only**, shows the project tree and a professional **PCB / schematic / 3D view**, and exposes components, nets, layers and metadata in one place | Implemented (bounded KiCad 9-era scope; see limits) |
| **Project information lacks a unified view** — schematics and PCB require switching between views; BOM, components and nets are fragmented; multi-page designs are costly to read | One **engineering workspace**: project data + net association, mapping table, PCB-vs-schematic net comparison, BOM analysis and CSV export, plus linked PCB/schematic/3D views | Implemented for single-sheet/basic projects; **Partial** for bus, hidden-power and repeated-sheet designs |
| **Engineering changes are risky** — a direct edit can damage the original; working copies, traceability and recovery are missing; mistakes are hard to undo | Edits happen only on a **local working copy** under app data. Plan → diff → commit → undo/redo → cancel, with snapshots, SHA-256 checks, conflict refusal and interrupted-commit recovery. The original project is never written to | Implemented for a deliberately narrow set of structured edits (power-loss safety not claimed) |
| **Design checks and fabrication-file review are slow** | **OpenPCB Static Checks** (21 rules, evidence shown), BOM review, and **OpenPCB Preview Gerber/Excellon** with validation, checksums and in-app CAM replay | Implemented as **OpenPCB preview-level** tools — **not** official DRC/ERC and **not** manufacturing sign-off |
| **Letting AI modify a project directly is risky** | The assistant is a **structured proposal simulation**: it can present a proposal in the demo UI, while real project changes go through explicit, audited working-copy transactions | Proposal simulation implemented as a demo; **real model-backed autonomous or direct project editing is not implemented** |

OpenPCB AI is for **understanding, checking and safely preparing** existing projects — not for
replacing KiCad as an editor and not for autonomous PCB design.

## Screenshots

Real captures from the OpenPCB AI desktop application (`0.3.0-rc.3`, 1600×960). The six core screens
below show the **built-in self-authored Demo workspace** (illustrative UI demo dataset: the UI
counters show **16 parts / 10 nets**); the schematic, PCB layout, 3D viewer, AI assistant and
design-check pages are **illustrative demo views** — not a KiCad editor, not real DRC/ERC and not a
real AI model. The **Pro View** extra view renders the generated self-authored KiCad Demo
(`OpenPCB-Demo.kicad_pcb`: **27 parts / 11 nets**, 2-layer design in an 8-layer stack), and
`workflow-bom.png` shows the demo reports/manufacturing-readiness page (BOM preview, explicitly
DEMO). Captions and provenance: [assets/screenshots/README.md](assets/screenshots/README.md).

### Dashboard — project overview

![OpenPCB AI dashboard with the self-authored demo project](assets/screenshots/dashboard.png)

*Dashboard: demo workspace overview, project summary and entry points. The demo project is
self-authored UI data, not a validated design.*

### Schematic editor (demo canvas)

![Schematic editor showing the self-authored demo schematic](assets/screenshots/schematic-editor.png)

*Schematic editor: interactive demo schematic canvas for the self-authored demo. It is
illustrative UI, not a KiCad schematic-capture editor.*

### PCB layout editor (demo canvas)

![PCB layout editor showing the self-authored demo board](assets/screenshots/pcb-layout-editor.png)

*PCB layout editor: demo board with layers, nets and selection. It is illustrative UI, not a full
layout/routing editor and not a manufacturing view.*

### PCB 3D viewer

![3D viewer with parametric placeholder models for the demo board](assets/screenshots/pcb-3d-viewer.png)

*3D viewer: built-in demo board rendered with project-generated parametric placeholder models. Real
KiCad projects can be viewed in Pro View 3D (WRL/GLB; missing models are reported and STEP references
are not decoded).*

### AI assistant (proposal simulation)

![AI assistant proposal simulation in the demo workspace](assets/screenshots/ai-assistant.png)

*AI assistant: a **proposal simulation** for the demo. It does not call a real model API and does
not edit a real project; actual changes go through explicit working-copy transactions.*

### Design check (demo / non-official)

![Design-check page in the demo workspace](assets/screenshots/design-check.png)

*Design-check demo page: illustrative demo findings, **not** KiCad official DRC/ERC. The real
OpenPCB Static Checks workflow (21 OpenPCB rules, evidence, "not official" labelling) runs on a
local project under Engineering workflow → Checks.*

### More views: Pro View (KiCad WebView) and demo reports

![Pro View rendering the self-authored demo PCB with KiCad WebView](assets/screenshots/kicad-proview.png)

*Pro View (bundled KiCad WebView 2.0.5, MPL-2.0): read-only PCB render of the built-in self-authored
Demo. It is a viewer — it does not edit, run ERC/DRC/SPICE or certify manufacturing readiness. Real
KiCad projects open here read-only; PCB, schematic and 3D (WRL/GLB) are supported, STEP references
are displayed but not decoded, and missing 3D models are reported.*

![Demo reports and manufacturing-readiness page with BOM preview](assets/screenshots/workflow-bom.png)

*Demo reports & manufacturing-readiness page: illustrative BOM preview and readiness checklist for
the self-authored Demo (explicitly marked DEMO / not validated). This is demo data, not generated
manufacturing files and not the real-project Engineering workflow. Real BOM/CSV, OpenPCB Static
Checks, Gerber/Excellon preview and transactions run on a locally opened project under Engineering
workflow.*

## Feature status

Status terms: **Implemented** — present and covered by the corresponding tests; **Partial** — works
with explicit limits; **Planned** — not implemented today, listed only as possible future work.

### Implemented

- **Local read-only KiCad import** — open a project folder or `.kicad_pro` / `.kicad_pcb` /
  `.kicad_sch`; project tree, recent projects, reload/close, Chinese/space paths, explicit stale/
  missing-path errors; UNC/device paths rejected; original files are never modified.
- **Pro View** — read-only PCB, schematic hierarchy and 3D view using self-hosted KiCad WebView 2.0.5
  (bundled, MPL-2.0, offline, no CDN); missing 3D models are reported.
- **OpenPCB net association and mapping** — component ↔ footprint ↔ net mapping, source badges,
  diagnostics, and PCB-saved-net vs OpenPCB-derived-schematic-net comparison.
- **BOM + CSV** — grouping by value/footprint/DNP/exclude, categories from reference prefixes,
  filtering, field selection, CSV export (UTF-8 BOM, CRLF, RFC 4180). No invented manufacturer,
  MPN, price, stock or lead-time data.
- **OpenPCB Static Checks** — 21 OpenPCB rules with evidence and uncovered-scope notes; explicitly
  "not KiCad official DRC/ERC"; there is no PASS verdict.
- **OpenPCB Preview Gerber/Excellon** — RS-274X Gerber + Excellon preview with layer selection,
  structural validation, per-file manifest, `SHA256SUMS.txt`, conflict-safe export (default
  refuse-overwrite) and in-app CAM replay. **Not manufacturing approved.**
- **Safe working-copy transactions** — PCB/schematic property updates, DNP, `in_bom`, and combined
  `sync_value` edits on a working copy; plan/diff/commit/undo/redo/cancel; SHA-256 conflict detection;
  snapshots and recovery of interrupted commits (real process termination exercised; real power loss
  not tested).
- **Bilingual UI** — 简体中文 / English (default Chinese).
- **CSP and local security** — Tauri CSP (no inline script, no `unsafe-eval`, external fetch blocked);
  loopback-only file server with a per-project random token and Origin allowlist; traversal/UNC/device
  rejection; export confined to chosen target roots; no telemetry, auto-update or runtime outbound
  network.
- **Self-authored Demo** — a 27-part / 11-net "24V → 5V 3A buck" KiCad demo board, 2-layer design in
  an 8-layer stack definition, A5 schematic and generator; project-owned UI demo data, not a validated
  circuit. The interactive UI demo workspace uses a separate illustrative demo dataset (16 parts /
  10 nets as shown on screen). Parametric placeholder 3D models are generated by the app.
- **Demo workspace pages** — Dashboard, schematic canvas, PCB layout canvas, 3D viewer, AI assistant
  and design-check pages as **illustrative UI demo data** (see screenshot captions).
- **AI assistant — proposal simulation** — demo proposals only; no model API and no project writes.

### Partial

- **Netlist / mapping for complex multi-sheet designs** — bus members are not expanded, hidden power
  pins are not fully included, and repeated sub-sheets are not disambiguated; multi-page
  `complex_hierarchy` reports 39 matched / 29 PCB-only, and the 160-part `kit` project reports
  336 pinned nets (348 total): 244 exact, 86 subset, 6 split, 0 unmatched, 1 PCB-only. The 6
  pin-level differences are reported, not adjudicated.
- **3D model coverage** — WRL/GLB models load where present; missing models are shown as warned
  placeholders; **STEP references are displayed but not decoded**.
- **Scaled/synthetic evidence** — 500-component / 8-layer synthetic projects were exercised at
  **Node level** for analysis, netlist, BOM, checks and Gerber export (independent gerbonara
  parsing included); desktop rendering, 3D, UI jank and desktop memory for those synthetic cases
  were **not tested**. The largest real project verified is 160 components / 4 layers.
- **Transactions** — a narrow set of structured edits only; working copies only; no cross-process
  lock or `fsync`; recovery of real process termination was tested, real power loss/system crash was
  not; working copies are unencrypted and have no cleanup UI.
- **Platform support** — Windows x64 only; Linux/macOS are not built or tested. Clean-environment
  validation is Level A only (same machine/user); Levels B/C/D were not tested.
- **GUI demo pages** — they present demo data and do not perform real EDA editing or rule checking.

### Planned (not implemented; no dates or commitments)

- Deeper hierarchy semantics: bus expansion, hidden power pins, repeated-sheet disambiguation.
- Broader KiCad-version/EDA-format coverage beyond the verified KiCad 9-era S-expression subset.
- Optional STEP preview / richer 3D model support beyond WRL/GLB.
- Real model-backed assistance with explicit, reviewable proposals integrated into the transaction
  workflow (never direct unreviewed writes); no real model API is used today.
- Broader safety hardening before any public release: code signing, independent security review,
  networked dependency audit and additional clean-environment levels.

> The demo pages do **not** count as an EDA editor, a DRC/ERC engine, a manufacturing tool or an
> autonomous AI system. See [What it does not do](#what-it-does-not-do).

## What it does not do

- Not an EDA editor replacement: no layout/routing/schematic capture or general board editing beyond
  the four structured working-copy edit types; no SPICE, signal/power-integrity, thermal/EMC,
  impedance/length-matching, panelization, IPC-2581/ODB++/XLSX/ERP output.
- Not KiCad official DRC/ERC, not an official netlist/BOM/Gerber exporter, and not a CAM/DFM or
  manufacturing sign-off tool. OpenPCB Preview Gerber/Excellon must not be sent to fabrication
  without independent verification.
- Not an autonomous AI design system: the AI assistant is a proposal simulation, no real model API
  is called, no tool executes against a real project automatically.
- No telemetry, cloud, collaboration, auto-update or code signing; no legacy KiCad or other EDA
  formats (Eagle, Altium, OrCAD, etc.).
- No bundled third-party designs: KiCad official demo projects (GPL-3.0), KERO/inverter research data
  and third-party 3D models are **local test/research data only and are never shipped**.

## Tech stack

| Layer | Technology |
|---|---|
| Desktop shell | Tauri 2.13 (Rust 1.100 tested), WebView2 Runtime on Windows 10/11 x64 |
| UI | React 19, TypeScript 6, Vite 8, Zustand, Three.js 0.187 |
| Viewers | Self-hosted, unmodified **KiCad WebView 2.0.5** SDK (MPL-2.0; no CDN) for Pro View PCB/schematic/3D; custom demo 3D viewer for the demo workspace |
| Data & workflow | Project-authored TypeScript parsers for KiCad S-expressions; OpenPCB netlist/BOM/checks/Gerber preview; Rust file server, path checks, export writer and transaction layer |
| Security | Tauri CSP, loopback-only random-token file server, Origin allowlist, UNC/device/traversal rejection, path-remapped release build |
| Tests / tooling | Vitest 5, Playwright-core smoke/E2E harnesses, Cargo tests, independent Python checks (local-only: gerbonara/pygerber/kiutils, not shipped) |
| License | **Apache-2.0** for project-owned code/docs/self-authored demo/screenshots of the demo; third-party components retain their own licenses |

## Install and run (Windows x64)

**Requirements:** Windows 10/11 x64; **Microsoft Edge WebView2 Runtime** (normally preinstalled; not
bundled); a writable local directory. No administrator rights, installer, network, Node, Rust, Python
or KiCad installation is required for the binary. Linux and macOS are not provided or tested.

The final `0.3.0-rc.3` pre-release is distributed from GitHub Releases:
[Release `v0.3.0-rc.3`](https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3) ·
[repository](https://github.com/evangel2022/OpenPCB-AI). Release assets:
`OpenPCB-AI-0.3.0-rc.3-win-x64.zip` (Windows x64 binary) and `OpenPCB-AI-0.3.0-rc.3-source.zip`
(source). This is the P1-007 rebuilt release (public-doc/README/SPDX-header fixes only; exe, code and
dependencies unchanged). Download the asset from the release page, verify it, then run:

1. Extract the zip to a writable local directory (Chinese/space paths are supported).
2. Verify checksums first (recommended):

   ```powershell
   Get-Content SHA256SUMS.txt | ForEach-Object {
     $h,$f = $_ -split '  ',2
     if ((Get-FileHash -Algorithm SHA256 -LiteralPath $f).Hash.ToLower() -ne $h) { "MISMATCH $f" } else { "OK $f" }
   }
   (Get-FileHash -Algorithm SHA256 .\openpcb-ai.exe).Hash.ToLower()
   ```

3. Run `openpcb-ai.exe`. First launch opens **Pro View** with the built-in self-authored demo.
   Open your own KiCad project via **File → Open KiCad project/file** or **Engineering workflow →
   Open KiCad project**. Paths with Chinese characters and spaces are supported; UNC/device paths
   are rejected.

**Package contents (P1-007 final release layout):**

| Path | Contents |
|---|---|
| `openpcb-ai.exe` | Application: front-end bundle, bundled self-hosted KiCad WebView 2.0.5 SDK, self-authored demo; path-remapped release build; CSP enabled |
| `README.md`, `README.zh-CN.md` | English and Chinese READMEs |
| `LICENSE`, `NOTICE`, `COPYRIGHT` | Apache License 2.0 for project-owned code; author/copyright: Lei Meng (`evangel2022@163.com`) |
| `CHANGELOG.md` | Public release history (pre-releases; includes the P1-007 final release notes) |
| `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md` | Contribution, conduct, security and support policies |
| `assets/screenshots/` | Real screenshots of the desktop app with captions and provenance |
| `docs/` | Public documentation: `LICENSING.md`, `THIRD_PARTY_NOTICES.md`, `DISTRIBUTION_POLICY.md`, `P1_005_KNOWN_LIMITATIONS.md`, `README_CONTENT_AUDIT.md`, `PUBLICATION_EXCLUSION_AUDIT.md`, selected current technical docs (project import/manifest, netlist/mapping, BOM, checks, Gerber, transaction safety, graphics standard, test fixtures), and the public compliance audits (`LICENSE_AUDIT.md`, `DEPENDENCY_LICENSE_AUDIT.md` in the binary package; under `compliance/` in the source package) |
| `SBOM/`, `SPDX/` | CycloneDX 1.5 SBOM and SPDX 2.3 manifest with validation records |
| `licenses/` | Third-party license texts: Rust crates appendix, KiCad WebView 2.0.5 LICENSE / THIRD-PARTY-NOTICES / TRADEMARKS / SOURCE_INFO |
| `examples/OpenPCB-Demo/` | Project-owned self-authored demo (PCB, schematic, viewer manifest, README) |
| `BUILD_INFO.json`, `RELEASE_MANIFEST.json`, `SHA256SUMS.txt` | Build/toolchain/remap info, per-file manifest and SHA-256 checksums |

**Data locations:** application data under `%APPDATA%\com.openpcb.ai\` (demo settings, recent
projects list, `p1_workspaces\` working copies/snapshots/journals); WebView2 data under
`%LOCALAPPDATA%\com.openpcb.ai\` or the system WebView2 location. The original project is read-only
and never modified. No telemetry, no outbound network.

**Uninstall / cleanup:** remove the extracted directory. To remove local application data, close the
app and delete `%APPDATA%\com.openpcb.ai\` and `%LOCALAPPDATA%\com.openpcb.ai\` (removes demo
settings, recent list and working copies; original projects are unaffected). No registry keys,
services, drivers or scheduled tasks are created.

## Development

**Environment (versions used for the audited build):** Node.js 26 + npm; TypeScript 6, Vite 8,
React 19; Rust `stable-x86_64-pc-windows-msvc` (Rust 1.100 tested), Cargo, Tauri 2.13 CLI; Microsoft
C++ Build Tools + Windows SDK; Microsoft Edge WebView2 Runtime; Playwright-core plus local Edge for
smoke/E2E. Python 3.14 is optional and only for standalone verification/synthetic-fixture scripts
(`scripts/p1_002/`, `scripts/p1_003/`); not needed to build or run the app.

```powershell
npm ci                    # install dependencies from package-lock.json
npm run dev               # browser preview at http://127.0.0.1:1420 (not the desktop acceptance path)
npm run desktop:dev       # Tauri development app
```

The lockfile pins packages from `registry.npmmirror.com` with SHA-512 integrity where recorded; this
remains a documented residual risk (see the release notes and `compliance/DEPENDENCY_LICENSE_AUDIT.md`
in the source package). For a future rebuild, regenerating/verifying the lockfile against the public
npm registry is recommended.

## Build

```powershell
npm run build             # tsc -b && vite build -> dist/
npm run build:release     # path-remapped release build (scripts/p1_004-build-release.ps1)
npx tauri build --no-bundle   # local development only: EMBEDS build-machine paths; do not distribute
```

`npm run build:release` sets `RUSTFLAGS` path remapping and runs `npx tauri build --no-bundle`; the
exe is checked for build-path leakage. Maintainer packaging/verification scripts (run from the repo
root, not required for users):

```powershell
npm run build:rc              # release binary + manifest + SHA256SUMS + zip
npm run package:source        # source package (no artifacts/, GPL data, models, internal reports, tools)
npm run verify:presentation   # README/bilingual/screenshot/exclusion/package checks
npm run test:e2e              # full desktop E2E on the rebuilt release package
npm run test:clean-env        # Level-A clean-environment run from the rebuilt release zip
node scripts/p1_005-baseline.mjs verify   # frozen P1-004/P1-003/P1-002/P1-001 evidence unchanged
```

## Testing

```powershell
npm run typecheck   # tsc -b --noEmit
npm run lint        # eslint .
npm run build       # tsc -b && vite build
npm run test        # vitest run
cd src-tauri; cargo test --lib; cd ..
```

Tests that depend on the local GPL-3.0 KiCad demo projects **skip with an explanatory message** when
the fixtures are absent (they are intentionally not shipped); they run when fixtures are present.
`scripts/fetch-test-fixtures.mjs` (`npm run test:fixtures`) orchestrates the local fixture fetch and
generators; `scripts/p1_002/gen_bom_fixtures.py` and `scripts/p1_003/scale_gen.py` generate
project-owned synthetic fixtures; `scripts/gen-p1-fixtures.mjs` derives the known-issues fixture from
the local GPL `ecc83` demo. Details: `scripts/p1_004/FIXTURES.md` in the repository and
`docs/TEST_FIXTURES.md` in the source candidate. Harness scripts (`npm run test:smoke:web`,
`npm run test:smoke:tauri`, `npm run test:e2e`, `npm run test:clean-env`) require built assets, a
local Playwright/Edge (or the candidate exe) and local fixtures. Test counts and residual limitations
are reported in the development tree's `artifacts/p1_005/reports/BUILD_TEST_REPORT.md` (audit reports
are **not** shipped in the candidates).

**Fixture provenance:** real KiCad official demo projects (`ecc83`, `complex_hierarchy`,
`kit-dev-coldfire-xilinx_5213`) are **GPL-3.0**, stored only under the local `artifacts/` tree
(provenance in `artifacts/ui005/test-projects/PROVENANCE.md`), **never redistributed**. Self-authored
synthetic fixtures are project-owned test-only data. The self-authored demo, icons, logo and
screenshots of the demo are project-owned.

## Supported project types and verified scope

**Supported input:** KiCad S-expression projects (`.kicad_pcb`, `.kicad_sch`, `.kicad_pro`) in the
KiCad 9-era format exercised by the audited projects. Older KiCad formats and other EDA tools are not
supported. `.kicad_pro` supplies rule parameters where present.

| Project (GPL-3.0 local test data; not shipped) | Scale | Verified outcome |
|---|---|---|
| `ecc83` | 15 components, 2 copper layers | 13/13 nets and 33/33 pins match the independent model; 3D model loaded (1/15) |
| `complex_hierarchy` | 68 components, 2 copper layers, multi-page + repeated sub-sheet | 39 matched / 29 PCB-only; repeated-instance disambiguation not implemented (partial) |
| `kit-dev-coldfire-xilinx_5213` | 160 components, 4 copper layers, 825 pads, 2,935 tracks, 253 vias, 3 zones | 336 pinned nets (348 total): 244 exact, 86 subset, 6 split, 0 unmatched, 1 PCB-only; 6 pin-level differences reported, not adjudicated |

Synthetic projects (self-authored, local-only): 160/300/500 components, 100/300/500 nets, 2/4/6/8
copper layers, multi-page/repeated hierarchy, DNP/Exclude and WRL/STEP/missing model references.
Scale-500 (500 components / 8 layers) analysis, netlist, BOM, checks and Gerber export were exercised
at **Node level**; 6/8-layer Gerber was independently parsed with gerbonara. **Desktop viewer/3D,
UI jank and desktop memory for these synthetic projects were NOT tested.**

Nothing here was compared against official KiCad netlist, BOM, Gerber or DRC/ERC output, because no
KiCad CLI or official tooling was present or invoked.

## Known limitations

Read the full list in **[docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md)**. Key
non-claims:

- **Not official DRC/ERC / not manufacturing approved.** OpenPCB Static Checks are 21 OpenPCB rules;
  Gerber/Excellon is an OpenPCB Preview; neither is a substitute for KiCad official tools or
  independent CAM/DFM verification.
- **Partial netlist/mapping** for bus, hidden-power and repeated-hierarchy designs; the 6 kit pin
  differences are reported, not adjudicated.
- **Bounded verification:** largest real project 160 components / 4 layers; 500-component / 8-layer
  and 6/8-layer Gerber at Node level only; clean environment Level A only (B/C/D untested); Linux/
  macOS untested.
- **Narrow transactions:** four structured edit types on working copies only; no cross-process lock
  or `fsync`; real power loss/system crash untested; working copies unencrypted without cleanup UI.
- **Security residuals:** CSP `style-src 'unsafe-inline'`; file/directory symlink branch untested
  (Junction tested); loopback HTTP without TLS/rate limiting; TOCTOU window; no code signing and no
  independent penetration test; no telemetry, auto-update or real model API.
- **Demo vs real:** the six core screenshots show the illustrative demo workspace; demo pages,
  design-check and AI assistant are not real EDA/DRC/ERC or real model-backed features.
- **Release status:** published as a **pre-release** `0.3.0-rc.3` (GitHub Release tag `v0.3.0-rc.3`),
  **not** a formal `0.3.0` release. Owner declaration/confirmation (2026-12-17) confirms ownership,
  no employee/outsourcing/other-developer contributions, no unauthorized third-party code, and
  Apache-2.0 for project-owned code. The online npm/Cargo vulnerability audit performed for this
  release is **not** a zero-vulnerability guarantee. Remaining residuals are listed in
  `docs/P1_005_KNOWN_LIMITATIONS.md`, `docs/DISTRIBUTION_POLICY.md` and the release notes.

## Licensing and third-party resources

- **Project-owned code, documentation, self-authored demo and screenshots of the demo:** **Apache
  License 2.0**. Official text in [LICENSE](LICENSE) (from apache.org; SHA-256
  `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`, unmodified). Author and
  copyright: **Lei Meng** (`evangel2022@163.com`), as provided by the project Owner — see
  [NOTICE](NOTICE) and [COPYRIGHT](COPYRIGHT). **Owner declaration/confirmation (2026-12-17):** all
  lawful rights in project-owned code belong to the Owner; no employees, outsourced personnel or
  other developers contributed code; no unauthorized third-party code is included; project-owned code
  is licensed under Apache-2.0. New own source files carry `SPDX-License-Identifier: Apache-2.0`.
- **Not Apache-2.0:** the self-hosted **KiCad WebView 2.0.5 SDK is MPL-2.0** (Copyright © 2026
  wayri; unmodified; license/notices/source info in `licenses/kicad-webview/` and
  `public/kicad-webview/`); npm runtime dependencies (7 packages: MIT/ISC; `@tauri-apps/api`
  Apache-2.0 OR MIT, used under MIT) and Rust crates (385, including 5 MPL-2.0 runtime crates) retain
  their own licenses; system fonts are used at runtime and not bundled. See
  [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md), [docs/LICENSING.md](docs/LICENSING.md),
  `SBOM/`, `SPDX/`, and `licenses/`.
- **Not shipped:** KiCad official demo projects (`ecc83`, `complex_hierarchy`,
  `kit-dev-coldfire-xilinx_5213`; GPL-3.0) and derived fixtures, KERO/inverter research data, KiCad
  Packages3D, third-party 3D models (WRL/STEP/GLB), local verification tools, and internal audit/
  development reports. Only project-authored demo data, parametric 3D placeholders, self-generated
  icons/logo and screenshots of the self-authored demo are included.
- **Governance:** [docs/README_CONTENT_AUDIT.md](docs/README_CONTENT_AUDIT.md) audits README claims,
  bilingual alignment and screenshot usage; [docs/PUBLICATION_EXCLUSION_AUDIT.md](docs/PUBLICATION_EXCLUSION_AUDIT.md)
  lists every `docs/` file's publication decision and the package/`.gitignore` exclusion rules.
  Internal reports remain in the development tree and are not published in the source or binary
  packages.
- **Trademarks:** Apache-2.0 grants no trademark rights. KiCad is a trademark of its respective
  owner; OpenPCB AI is independent and not affiliated with or endorsed by the KiCad project or the
  KiCad WebView upstream maintainers.
- This documentation is not legal advice. See [docs/LICENSING.md](docs/LICENSING.md).

## Contributing, security and support

- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md) — Apache-2.0 inbound = outbound, no CLA,
  SPDX header on new own source, provenance statements for third-party material, tests required,
  no GPL demo data/KERO/inverter/third-party 3D models/secrets in contributions. All participants
  follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **Security:** report vulnerabilities privately as described in [SECURITY.md](SECURITY.md) — do not
  open a public issue before a fix is available. No bug bounty; best-effort.
- **Support:** [SUPPORT.md](SUPPORT.md) — best-effort, no SLA; include version, OS/WebView2, steps,
  SHA-256 and screenshots without sensitive project data.

## Author and contact

**Author: Lei Meng**

**Email: [evangel2022@163.com](mailto:evangel2022@163.com)**

OpenPCB AI `0.3.0-rc.3` is the **final public pre-release** (tag `v0.3.0-rc.3`), published on GitHub
with source and Windows x64 binary assets. Repository: <https://github.com/evangel2022/OpenPCB-AI> ·
Release: <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>. It is a pre-release,
**not** a formal `0.3.0` release. Owner declaration/confirmation (2026-12-17) recorded the ownership
and license basis (see "Licensing and third-party resources" and `docs/LICENSING.md`); the binary is
unsigned, and the online npm/Cargo vulnerability audit is not a zero-vulnerability guarantee.

## Acknowledgements

Built with open-source software: [Tauri](https://tauri.app/), React, Vite, TypeScript, Three.js,
Rust, and the dependencies listed in the SBOM and `THIRD_PARTY_NOTICES.md`; and the independent
**KiCad WebView** project (<https://github.com/wayri/kicad-webview>), whose MPL-2.0 SDK provides the
Pro View rendering engine. KiCad official demo projects (GPL-3.0) were used only as local test data
and are not redistributed. OpenPCB AI is independent and not affiliated with or endorsed by the
KiCad project or KiCad WebView upstream maintainers.

The `0.3.0-rc.3` release was built, tested and documented with **DeepSeek Harness** under the
direction of the project Owner (Lei Meng). On 2026-12-17 the Owner declared/confirmed that all lawful
rights in project-owned code belong to the Owner, that no employees, outsourced personnel or other
developers contributed code, and that no unauthorized third-party code is included.

---

[English](README.md) · [简体中文](README.zh-CN.md) · [Author: Lei Meng](mailto:evangel2022@163.com)
