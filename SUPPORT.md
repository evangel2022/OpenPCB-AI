# Support

OpenPCB AI is a pre-1.0 open-source project maintained on a **best-effort** basis; `0.3.0-rc.3` is
published as a public **pre-release** (GitHub tag `v0.3.0-rc.3`; repository
<https://github.com/evangel2022/OpenPCB-AI>), not a formal `0.3.0`. There is **no SLA, no guaranteed
response time, no support contract and no commercial support offering**. No support email address is
published; use the GitHub issue tracker for non-security help.

## Where to get help

- Start with the [README](README.md) (features, supported scope, install, build, testing).
- Read the [known limitations and non-claims](docs/P1_005_KNOWN_LIMITATIONS.md) — current non-claims; many "issues" are
  documented scope boundaries (no official DRC/ERC, preview-only Gerber, partial bus/hierarchy
  mapping, Windows-only, etc.).
- The P1-003 release guide (`docs/P1_003_RELEASE_GUIDE.md`, repository only, not shipped) is a
  historical operational guide for rc.2 (installed paths, data locations, typical workflow); it is
  superseded for rc.3 by this repository's README and known-limitations document.
- Licensing questions: [docs/LICENSING.md](docs/LICENSING.md) and
  [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md).
- **Open an issue** at <https://github.com/evangel2022/OpenPCB-AI/issues> using the quality guidance
  in [CONTRIBUTING.md](CONTRIBUTING.md) (feature/bug reports and usage questions).
- Do not send unsolicited messages to unrelated addresses; no support email is published.
- **Security issues:** follow [SECURITY.md](SECURITY.md) — report privately, never in a public
  issue.

## What information to include

When asking for help, include:

- **Version:** `0.3.0-rc.3`, plus the exe/zip SHA-256 and `BUILD_INFO.json` if available (and whether
  you built from source or used the release binary);
- **Environment:** Windows version and build, WebView2 Runtime version, architecture (x64), display
  scaling/resolution, and whether any `OPENPCB_*` environment variables were set;
- **Reproduction:** exact steps, the action you were performing (open/import, Pro View PCB/schematic/
  3D, net association, BOM/CSV, static checks, Gerber export, working-copy transaction, recovery),
  expected vs actual behavior, and whether it reproduces on the self-authored demo;
- **Project characteristics (without sharing the project):** approximate component count, copper
  layers, whether it uses buses, hidden power pins, repeated hierarchical sheets, 3D model
  references, Chinese/space paths, UNC/network paths;
- **Evidence:** screenshots, relevant error text, console output, export checksum manifest or the
  recovery warnings shown. Redact paths/usernames/project names where needed;
- **What you already tried** (reopen, restart, recreate working copy, etc.).

**Do not include** real/customer/employer project files, personal data, credentials, API keys,
tokens, private keys or other sensitive material. Use a minimal self-authored or synthetic project
to demonstrate the problem. Never attach `%APPDATA%\com.openpcb.ai\` working copies or logs without
reviewing them for project content.

## Supported scope

- **Platform:** Windows 10/11 x64. Linux and macOS builds do not exist and are not supported.
- **Versions:** current `0.3.0-rc.3` pre-release only; no backports to older candidates.
- **Capabilities:** as documented in the [README](README.md) — local read-only KiCad project import
  and Pro View (PCB/schematic/3D), OpenPCB net association and mapping, BOM + CSV, OpenPCB Static
  Checks (21 rules), OpenPCB Preview Gerber/Excellon, and working-copy transactions with recovery;
  zh-CN/en UI.
- **Project types:** KiCad 9-era S-expression `.kicad_pcb` / `.kicad_sch` / `.kicad_pro` as verified
  on the audited projects. Other EDA formats and legacy KiCad formats are not supported.
- **Verification limits:** clean-environment testing is Level A only; the largest real verified
  project is 160 components / 4 layers; 500-component / 8-layer was verified at Node level only.

## Not supported / out of scope

- Official KiCad DRC/ERC results, netlist/BOM/Gerber equivalence with KiCad, and any claim that an
  OpenPCB check or preview is a manufacturing/DFM sign-off. **OpenPCB Preview Gerber/Excellon is not
  manufacturing approved.**
- KiCad official demos, KERO/inverter data, third-party 3D models, or fabrication output from
  OpenPCB previews.
- Linux/macOS, other EDA formats, legacy KiCad formats, projects far beyond the verified scale,
  SPICE/signal-integrity/EMC/thermal analysis, routing/layout editing beyond the four structured
  edits, real AI/LLM/agent execution, cloud/collaboration, auto-update, code signing.
- Data recovery from user-deleted/overwritten originals or corrupted external disks. Working copies
  are not backups; keep the original project and use version control/backups.
- Shortcut/feature requests that conflict with the project's non-claims.
- Security reports in public channels (see [SECURITY.md](SECURITY.md)).

## Response expectations

- Maintainer time is limited. Issues and PRs are triaged on a **best-effort** basis; there is no
  response-time or fix-time commitment, and some reports may be closed as out-of-scope, duplicate or
  not reproducible.
- Bug reports with clear repro steps, version/environment details and a minimal synthetic project are
  most likely to be actionable.
- Security reports are handled as described in [SECURITY.md](SECURITY.md); please allow reasonable
  time before public disclosure.
- There is no bug bounty, no paid support and no warranty. See [LICENSE](LICENSE) for the license
  terms (Apache-2.0, provided on an "AS IS" basis).

## Contributing

If you would like to help fix or improve something, see [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Contributions of code, tests, documentation, reproducible
bug reports and licensing/compliance review are welcome.

---

*OpenPCB AI 0.3.0-rc.3 — final public pre-release (GitHub tag `v0.3.0-rc.3`; not a formal `0.3.0`);
unsigned Windows binary. No support email, no SLA, no bug bounty.*
