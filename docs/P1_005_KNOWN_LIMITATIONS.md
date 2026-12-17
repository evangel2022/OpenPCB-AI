# OpenPCB AI 0.3.0-rc.3 — Known Limitations & Non-Claims (P1-007 final public pre-release)

> Applies to **OpenPCB AI `0.3.0-rc.3`** — the **final public pre-release** (P1-007 rebuilt release;
> GitHub tag `v0.3.0-rc.3`, <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>). It
> is a **pre-release**, **not** a formal `0.3.0` release. Read this before evaluating, quoting or
> sharing any result.
>
> This is the current, open-source-facing limitations document for the P1-005 presentation-refresh candidates. P1-004 documents under `artifacts/p1_004/` and historical P1-002/P1-003
> reports remain in the source repository under `docs/P1_003_*` / `docs/P1_002_*` and
> `artifacts/p1_00x/` (not shipped); they are frozen point-in-time snapshots written under the
> earlier internal-evaluation posture and are **superseded** by this document, the
> [README](../README.md) and [LICENSING.md](LICENSING.md) for rc.3.

## 0. Release status and non-claims

- **Public release: published as a GitHub pre-release (tag `v0.3.0-rc.3`).** `0.3.0-rc.3` is the final
  public pre-release (P1-007 rebuild; repository <https://github.com/evangel2022/OpenPCB-AI>, release
  <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>). The GitHub repository is
  public; commit, tag and GitHub Release were executed under explicit Owner authorization
  (2026-12-17). It is a **pre-release**, **not** a formal `0.3.0` release.
- **License posture:** project-owned code is **Apache-2.0**; third-party components keep their own
  licenses (KiCad WebView 2.0.5 SDK: MPL-2.0; npm/Rust dependencies; details in
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [LICENSING.md](LICENSING.md) and `SBOM/`).
- **Author / copyright-holder / Owner declaration:** author and copyright holder **Lei Meng <evangel2022@163.com>**, Copyright (c) 2026 Lei Meng. On 2026-12-17 the Owner declared/confirmed: (1) all lawful rights in project-owned code belong to the Owner; (2) there are no employees, outsourced personnel or other developers contributing code; (3) no unauthorized third-party code is included; (4) project-owned code is licensed under Apache License 2.0. No separate company or legal entity is asserted or invented. The declaration is recorded in the P1-007 Owner decision record; it is not legal advice and no independent legal review is claimed.
- **Not a KiCad replacement, not KiCad official DRC/ERC, not manufacturing-approved CAM, not a full
  autonomous AI design system, not an AI/agent execution system** (the built-in AI assistant is a
  proposal simulation; it calls no real model API and does not write real projects).
- **P1-005/P1-007 are presentation/release refreshes, not feature releases:** functional scope matches rc.2 (P1-003) and code/exe are unchanged from P1-004 rc.3. P1-005 added the bilingual README, real screenshots of the self-authored Demo, docs publication audit, author/contact information and refreshed packages; P1-007 is the final public pre-release rebuild — public-doc/README/SPDX-header fixes only, **exe, code and dependencies unchanged** (same exe SHA-256 `3f72bcb9…`, 5,224,448 B). No new EDA features were added in rc.3, P1-005 or P1-007; rc.3 is an
  open-source-readiness candidate adding Apache-2.0 licensing, open-source documentation, refreshed
  SBOM/compliance, fixture-skip guards and candidate packaging. See `BUILD_TEST_REPORT.md` and
  `RELEASE_GATE.md` in the development tree (`artifacts/p1_004/reports/`; audit reports are **not**
  shipped in either candidate) for rc.3 verification evidence.
- **Verification is internal:** built, tested and documented by DeepSeek Harness under Owner
  direction. There was no independent third-party audit, legal review or penetration test. An online
  npm/Cargo vulnerability audit was performed for this release (see the P1-007 release notes/audit
  records); it is **not** a zero-vulnerability guarantee.

## 1. Product positioning (do not overstate)

**OpenPCB AI is an AI-assisted EDA workflow MVP on KiCad project data:** local read-only import,
Pro View (PCB / schematic / 3D via the self-hosted KiCad WebView 2.0.5 SDK), OpenPCB component/net
association and mapping, BOM + CSV, **OpenPCB Static Checks (21 rules; not KiCad official DRC/ERC)**,
**OpenPCB Preview Gerber/Excellon (Not Manufacturing Approved)**, and controlled working-copy
transactions (diff / commit / undo / redo / cancel / conflict / interrupted-commit recovery).

**It is not:** a full KiCad or EDA editor replacement; a KiCad official DRC/ERC implementation; a
manufacturing/CAM/DFI sign-off tool; an auto-router; a real SPICE/SI/PI/EMC/thermal tool; a full AI
autonomous design system; a cloud/collaboration product. The original self-drawn editor pages, demo
DRC/ECO/reports and the floating assistant are **illustrative demo data**; the assistant is a
simulation only.

## 2. Environment and verification level (honest scope)

- **Platform:** Windows 10/11 x64 only. **Linux and macOS are not built or tested.** No installer;
  portable exe. Microsoft Edge **WebView2 Runtime** is a system dependency (not bundled). No
  administrator rights, network, Node, Rust, Python or KiCad are required at runtime.
- **Clean-environment testing is Level A only:** same machine and same Windows user; the rc.3 binary
  candidate extracted outside the repository (including a Chinese/space path); application data
  (`%APPDATA%`/`%LOCALAPPDATA%`) reset with a fresh WebView2 data directory; main stages carry no
  `OPENPCB_*` test environment variables. **Level B (new Windows user), C (fresh Windows VM) and D
  (second physical device) were NOT tested**; no virtualization software was installed.
- **No KiCad / `kicad-cli` / ngspice / gerbv / CAM software was installed or invoked.** Results were
  not compared against official KiCad netlist, BOM, Gerber or DRC/ERC output. No system installs or
  system-configuration changes were made during verification.
- **Crash semantics:** real **process termination** (in-process abort fault injection and external
  `Stop-Process -Force`) with cross-restart recovery was tested on rc.2 (P1-003, 15 scenarios).
  **Real power loss / OS crash was NOT tested**; the Rust write path has no `fsync`, so power-loss
  durability is not claimed. rc.3 regression evidence is recorded under `artifacts/p1_004/` (source
  tree only).
- **Security testing:** internal CSP/local-service/path probes and Rust tests only; **no independent
  penetration test, fuzzing or long-duration adversarial concurrency test**.

## 3. Supported project types and verified scale

- **Input:** KiCad S-expression projects (`.kicad_pcb`, `.kicad_sch`, `.kicad_pro`) matching the
  KiCad 9-era format as exercised by the audited projects. **Legacy KiCad formats and other EDA
  formats (Eagle, Altium, OrCAD, etc.) are not supported.** `.kicad_pro` is used for rule parameters
  when present; it is not treated as a drawing.
- **Real projects verified locally** (KiCad official demo projects, GPL-3.0, **local test data only,
  not shipped**):
  - `ecc83`: 15 components, 2 copper layers; 13/13 nets and 33/33 pins match the independent model;
    real 3D view verified (`loadedModelCount=1/componentCount=15`).
  - `complex_hierarchy`: 68 components, 2 copper layers, multi-page with a repeated sub-sheet; 39
    matched / 29 PCB-only — **partial** (repeated-instance disambiguation is not implemented).
  - `kit-dev-coldfire-xilinx_5213`: largest real project verified — **160 components, 4 copper
    layers**, 825 pads, 2,935 tracks, 253 vias, 3 zones; 336 pinned nets (348 total): 244 exact, 86
    subset, 6 split, 0 unmatched, 1 PCB-only. **6 real pin-level differences** (3 groups of 1↔2 pin
    swaps: LEDABRT101.1, R103.1, R104.1, R104.2, R115.1, R115.2) are **reported, not adjudicated**.
- **Synthetic scale** (self-authored, project-owned, local-only, **not shipped**): 160/300/500
  components, 100/300/500 nets, 2/4/6/8 copper layers, multi-page/repeated hierarchy, WRL/STEP/
  missing model references, DNP/Exclude. For **500 components / 8 layers**, analysis, netlist, BOM,
  static checks and Gerber export were exercised at the **Node level**, and 6/8-layer Gerber was
  independently parsed by gerbonara (local-only tool, not shipped).
- **NOT TESTED on the synthetic large/high-layer projects:** desktop viewer/3D rendering, UI
  interactions/jank, desktop memory, and full transaction workflows. Not claimed as PASS.
- **Untested scale:** real projects above 160 components / 4 layers (beyond synthetic Node-level
  runs), >500 components, >8 copper layers, >256 MB / >4,000-file projects, long-running 360° stress,
  multi-monitor / high-DPI / full accessibility audits, per-frame memory/GPU profiling.

## 4. Netlist, association and mapping

- **Not an official KiCad netlist.** The schematic-derived netlist is computed by OpenPCB from
  wires, junctions, labels, power symbols, hierarchy and pin positions; only `ecc83` was
  independently cross-checked to full 13/13 net and 33/33 pin agreement.
- **Buses are not expanded** (kit: 17 items; bus-member connectivity UNKNOWN). **Hidden power pins
  are not fully included** (e.g. 74LS125 7/14 ×4 units, U301's 23 hidden GND/VCC pins). **Repeated
  sub-sheets are not disambiguated** by instance path (complex hierarchy: 29 PCB-only components /
  21 PCB-only nets; synthetic hier-300: 40 duplicate refs).
- 86 subset nets = hidden power pins + unexpanded buses; 0 mechanical/EP pads (correcting an old
  P1-001 note; old evidence is retained, not rewritten).
- Same-name local/hierarchical label scoping was fixed in P1-002 and is not changed by rc.3.
- No official KiCad netlist comparison; no legacy/other EDA support.

## 5. BOM

- Uses **saved properties only**; does **not** generate Manufacturer / MPN / price / stock / lead
  time / alternates. Missing fields stay empty and are flagged.
- Grouping is by Value + Footprint + DNP/Exclude; category is derived from the reference prefix;
  only schematic `(dnp yes)`/`(in_bom no)` and PCB attributes are recognized; old formats/other EDA
  representations are not.
- **CSV only** (UTF-8 BOM, CRLF, RFC 4180); no XLSX/ERP/approval workflow; not compared with an
  official KiCad BOM. Independent Python checks covered 9 fixtures; viewer/export on the 500-part
  synthetic project was not UI-tested.

## 6. OpenPCB Static Checks (not official DRC/ERC)

- **Not KiCad official DRC/ERC.** 21 OpenPCB rules; no "PASS" verdict is shown; 0 errors / 0 warnings
  does **not** mean an official DRC/ERC pass.
- **Not covered:** the official rule set; copper clearance/shorts; silkscreen/solder-mask/board-edge/
  hole-spacing rules; full ERC; differential pairs, impedance, length/timing, thermal, EMC; copper
  pour connectivity/islands; teardrops; blind/buried vias; solder-mask bridges; DFM/assembly checks.
- Geometry rules cover only 4 classes (track width, via outer diameter, annular ring, through-hole
  drill) against `.kicad_pro` global minimums, not per-netclass; missing/zero thresholds are skipped
  and explained. `OP-PCB-NET-UNROUTED` is heuristic.
- Repeated-sub-sheet PCB-only items are a mapping limitation hint, not necessarily real defects.

## 7. Gerber / Excellon — **OpenPCB Preview, Not Manufacturing Approved**

- **Do not send these files to fabrication as-is.** No KiCad official or independent CAM/DFM sign-off
  was performed. Independent parsing by gerbonara 1.6.3 (Apache-2.0, local-only), pygerber 2.4.3
  (MIT, Gerber only, local-only) and KiCad WebView 2.0.5 is format/parse-level validation only, not
  manufacturing approval.
- **Not exported:** silkscreen text; assembly/placement/coordinate files; paste/stencil; test-point
  reports; IPC-2581/ODB++; panelization; impedance/stack-up notes. Solder mask uses a 0.05 mm
  assumption with vias tented; copper pours use saved `filled_polygon` only (no refill, no rebuild,
  no island removal); special pads fall back to bounding rectangles with warnings; oval drills use
  max diameter; no slots/blind-buried vias/back-drilling; coordinates `Y=-pcbY`, origin not
  normalized.
- P1-002/P1-003 fixes retained: explicit decimal format for Excellon (tool diameters/coordinates)
  and pad `(drill ... (offset x y))`; independent checks 82/82 on P1-002 fixtures and 146/146 on
  P1-003 6/8-layer synthetic exports.
- Export safety: existing targets refused by default (UI explicit "allow overwrite"); stage →
  validate → atomic replace/rollback; `SHA256SUMS.txt` + per-file SHA-256; no partial output on
  failure; refuses to write into the project/working-copy directory; rejects UNC/device paths.
- **Untested:** real projects >500 components / more complex geometry; multi-CAM-tool import; DFM,
  clearance and connectivity verification; any manufacturing sign-off.

## 8. Working-copy transactions and recovery

- Only **4 local structured edit types** (PCB/schematic property updates, DNP, `in_bom`) plus the
  combined `sync_value`; **not a full editor** (no wires, placement, routing or component add/remove).
- Writes only a working copy under `%APPDATA%\com.openpcb.ai\p1_workspaces\`; the original project is
  read-only (before/after SHA-256 proves it). Working copies have no delete UI and accumulate.
- Recovery was exercised for **real process termination** (P1-003: 15 scenarios; in-process abort at
  commit/undo/redo/recover fault points, mid multi-file writes, recovery interruptions; external
  `Stop-Process -Force`; cross-restart resume/continue). **System crash / real power loss: NOT
  TESTED** — no `fsync`; durability is not guaranteed.
- **No cross-process lock** (in-process lock serializes; external concurrent modification is detected
  by hash conflicts but not prevented). Corrupt journals: `list` skips, `recover` reports `warnings`,
  `get` errors, no automatic repair. Corrupt workspace/meta is rejected; missing/corrupt snapshots
  fail safely with manual guidance; recovery refuses to overwrite externally modified files.
- `planned` records are not commits and are not treated as interrupted. After recovery, commit/undo/
  redo can continue (tested).
- Snapshots/journals are **not encrypted or signed**; they rely on the local user-profile ACL and
  SHA-256. They are not a substitute for version control or backups. A local Git repo has been initialized (no commit/push yet); see `artifacts/p1_005/reports/GIT_REMOTE_REPORT.md` in the development tree.

## 9. Memory and performance boundaries

- P1-003 located the P1-002 "JS heap growth" primarily to the **measurement harness** (unreleased
  Playwright `ElementHandle`s holding detached DOM); after fixing the harness and clearing derived
  analysis/BOM/Gerber state when a project closes, a same-scale 100-loop run showed no application
  renderer leak (heap 16.7 MB / detached DOM 773 / snapshot 33.5 MB after GC).
- Residual: V8 heap fluctuates with allocations and GC laziness; no multi-hour memory/GPU leak test;
  3D texture/geometry caches are managed by the SDK; no automated CI memory threshold. Large/high-
  layer synthetic projects were not rendered in the desktop viewer/3D (see §3).
- Performance numbers and historical failures are retained in the P1-003 reports (source tree);
  rc.3 is not a performance release.

## 10. CSP, local security and residual risks

- **CSP enabled** in `tauri.conf.json`: `default-src 'self'`; `script-src 'self'` (Tauri appends
  SHA-256 hashes for its own init script; **no `unsafe-eval`**, no inline script); `style-src 'self'
  'unsafe-inline'` (**known relaxation** required by React inline styles and SDK canvas styles; no
  untrusted-HTML injection path is known to exist); `connect-src 'self' ipc: http://ipc.localhost
  http://127.0.0.1:* blob:`; `worker-src 'self' blob:`; `img-src 'self' data: blob:
  http://127.0.0.1:*`; `object-src 'none'`; `frame-ancestors 'none'`; `base-uri 'self'`;
  `form-action 'self'`. Tested: inline script blocked, `eval`/`new Function` blocked, external fetch
  blocked; local fetch/IPC/SDK still work. Not verified across all legacy WebView2/Chromium versions.
- **Loopback file server:** `127.0.0.1` random port; per-project 128-bit token; Origin allowlist (Tauri
  WebView + local dev ports; other origins 403 with no content); single active project token
  (invalidated on switch/reopen/close); GET/HEAD/OPTIONS only; extension allowlist; size/time limits.
  **No TLS** (loopback) and **no rate limiting/connection cap**; token is in the URL path.
- **Path handling:** rejects relative/`..`/drive-colon/UNC/device paths/encoded traversal/NUL;
  canonicalization guards junction/symlink escape (Windows **Junction tested**; **File/Directory
  symbolic-link branch NOT TESTED** on the audit host due to lack of Developer Mode/admin rights —
  needs re-test on a host that permits symlink creation); a theoretical **TOCTOU** window remains
  (low risk, outside the single-user threat model).
- **Threat model:** single-user local desktop. A malicious process running as the same user, physical
  access, and WebView2/Windows/kernel vulnerabilities are outside scope. Application data and working
  copies are unencrypted. CSP does not replace code signing; **rc.3 is not code-signed**.
- **No runtime outbound network**, no telemetry, no CDN, no auto-update, no real model API. Recent
  list stores only path/name/time; no content/token logging. Test hooks (`OPENPCB_*` allowlists,
  fault-injection/termination points) are compiled in but only active when explicitly set; normal
  runs do not set them.
- **No independent security audit/pentest**; see [SECURITY.md](../SECURITY.md) for the full residual
  list and private reporting.

## 11. Licensing, ownership and distribution

- **Project-owned code:** Apache-2.0; official text in `LICENSE`; attribution in `NOTICE`/`COPYRIGHT`;
  Owner-provided author / copyright holder for P1-005: **Lei Meng** (`evangel2022@163.com`),
  Copyright (c) 2026 Lei Meng (no separate legal entity asserted; the earlier P1-004 pending-name wording
  is superseded). See [LICENSING.md](LICENSING.md).
- **Third-party:** KiCad WebView 2.0.5 SDK is **MPL-2.0**, bundled unmodified (not Apache-2.0;
  embedded Three.js 0.171.0 / fzstd 0.1.1 MIT and a SPIKE geometry subset MPL-2.0); npm 275 packages
  (7 runtime MIT/ISC, 268 dev); Rust 385 crates (5 MPL-2.0 runtime crates; no GPL/AGPL in shipped
  dependencies); system fonts only. Notices, SBOM, SPDX and license texts ship with the candidate.
  The audited npm lockfile resolves from `registry.npmmirror.com` with integrity hashes; for a public
  release it should be regenerated/verified against the public npm registry.
- **Not shipped / excluded:** KiCad official demos (`ecc83`, `complex_hierarchy`,
  `kit-dev-coldfire-xilinx_5213`, GPL-3.0) and derived local fixtures/exports, KERO/inverter research
  data (non-redistributable), KiCad Packages3D, and any third-party 3D models (WRL/STEP/GLB), fonts
  or images. Only the project-authored demo, parametric 3D placeholders and self-generated
  icons/logo are shipped.
- **Not done / residual:** independent external legal review (no legal opinion claimed); code signing
  (the Windows binary is **unsigned**); DPA/export compliance; official CycloneDX/SPDX validators;
  registry/mirror confirmation; independent penetration test. Online `npm audit`/`cargo audit` was
  performed for this release (results in the P1-007 release notes/audit records; **not** a
  zero-vulnerability guarantee). Owner declaration/confirmation and `PUBLIC_RELEASE_GO` were granted
  on 2026-12-17 — see [DISTRIBUTION_POLICY.md](DISTRIBUTION_POLICY.md) and the P1-007 Owner
  decision record.

## 12. Other limitations

- Native file/folder dialogs were manually verified in P1-001/UI-005 (CUA); P1-003/P1-004 automated
  flows use test allowlists/recent-project reopen paths. UNC/device path rejection is covered by
  tests; dialogs are Windows-only.
- UI is Windows desktop only, designed at 1600×960; zh-CN/en regression is covered; no complete
  accessibility, high-DPI or multi-resolution audit.
- No full DRC/ERC, SPICE, auto-routing, real AI, remote collaboration, cloud, other EDA formats or
  legacy KiCad formats.
- No auto-update, telemetry or signed updates (intentional); no working-copy cleanup UI; uninstall
  does not delete `%APPDATA%` automatically (documented above).
- **rc.3 is a final public pre-release (tag `v0.3.0-rc.3`), not a formal `0.3.0` release.** The
  repository is public at <https://github.com/evangel2022/OpenPCB-AI> with a GitHub Release and issue
  tracker; support is best-effort with no SLA ([SUPPORT.md](../SUPPORT.md)). No bug bounty. Verify
  `SHA256SUMS.txt` and the published release checksums before running. The Windows binary is
  unsigned; an online npm/Cargo vulnerability audit was performed for this release, not a
  zero-vulnerability guarantee.

---

*End of OpenPCB AI 0.3.0-rc.3 Known Limitations & Non-Claims (P1-007 final public pre-release). For historical detail, see
the frozen P1-003 document `docs/P1_003_KNOWN_LIMITATIONS.md` and `artifacts/p1_003/reports/` in the
source repository (not shipped).*


## P1-005 presentation-refresh notes (additions only; all technical limits above still apply)

- **Screenshots:** the public `assets/screenshots/` images are real captures from the running desktop
  app on the **built-in self-authored Demo**; the schematic, PCB layout, 3D viewer, AI assistant and
  design-check pages are **illustrative demo views** (not a KiCad editor, not official DRC/ERC and not
  a real model-backed AI). They are project-owned (Apache-2.0) and do not include GPL-3.0 test
  projects, KERO/inverter data or third-party 3D models. Captions and provenance are in
  `assets/screenshots/README.md`.
- **READMEs:** English `README.md` and Chinese `README.zh-CN.md` are mapped section-by-section; feature
  statuses are labelled Implemented / Partial / Planned. Author: Lei Meng, Email:
  evangel2022@163.com. The development tree keeps the README/screenshot/exclusion audits under
  `artifacts/p1_005/reports/` and `docs/README_CONTENT_AUDIT.md`, `docs/PUBLICATION_EXCLUSION_AUDIT.md`
  (the two docs audits are included as public governance documents in the source candidate).
- **Publication governance:** internal engineering reports and historical docs remain in the local
  development tree only; they are excluded from the P1-005 source/binary candidates and from the
  future public Git commit scope via `.gitignore` + the allowlist documented in
  `docs/PUBLICATION_EXCLUSION_AUDIT.md`. Originals are not deleted.
- **Unchanged:** application exe (5,224,448 B, SHA-256 `3f72bcb9…`), dependencies, third-party
  licences, CSP/security behaviour and transaction code. P1-005 did not rerun the P1-003 15-scenario
  crash-recovery or the heap/performance suites; see the P1-005 build/test report for exactly which
  gates were rerun.

## P1-007 final release notes (additions only; all technical limits above still apply)

- **Final public pre-release:** `0.3.0-rc.3` published on GitHub (tag `v0.3.0-rc.3`) with source and
  Windows x64 binary assets; repository and Release links in the READMEs and release notes. Still a
  **pre-release**, not a formal `0.3.0`.
- **Owner declaration/confirmation (2026-12-17):** all lawful rights in project-owned code belong to
  the Owner (Lei Meng); no employees, outsourced personnel or other developers contributed code; no
  unauthorized third-party code is included; project-owned code is licensed under Apache-2.0. Owner
  authorized commit/push/tag/GitHub Release and public repository. The P1-006 `E05` AI-tool-terms
  item was not supplied; no AI-tool terms are fabricated — the Owner declaration is the basis
  recorded for provenance, and AI-tool terms remain **NOT VERIFIED**.
- **Documentation errata fixed in the P1-007 rebuilt package:** root `SECURITY.md` (2 links),
  `SUPPORT.md` and `CONTRIBUTING.md` now point to this current document (`docs/P1_005_KNOWN_LIMITATIONS.md`);
  `assets/screenshots/README.md` dev-tree provenance links were neutralized to plain code paths
  (in-package `provenance.json`/`SHA256SUMS.txt` remain); the four maintainer scripts flagged by
  `F-01` now carry `// SPDX-License-Identifier: Apache-2.0`. The P1-005/P1-006 candidate-era
  `v1`/FINAL-history notes in the docs audits are historical; the P1-007 rebuild and audits carry
  the final verified status.
- **Online vulnerability audit:** performed for this release; see the P1-007 release notes and audit
  records for results. It is not a zero-vulnerability guarantee. Offline/independent validators and
  code signing remain residual or not done as stated above.
