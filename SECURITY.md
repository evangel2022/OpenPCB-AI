# Security Policy

OpenPCB AI is a **single-user, local desktop application** (Windows x64, Tauri/WebView2) that works
on local KiCad project files. It has no cloud service, no accounts, no telemetry and no runtime
outbound network access. This document describes supported versions, how to report a vulnerability
privately, and the known residual security limitations.

**Release status / ownership basis (2026-12-17):** `0.3.0-rc.3` is published as a public **pre-release**
(GitHub tag `v0.3.0-rc.3`; <https://github.com/evangel2022/OpenPCB-AI/releases/tag/v0.3.0-rc.3>) — not
a formal `0.3.0`. The Windows binary is **unsigned**. Owner declaration/confirmation (2026-12-17): all
lawful rights in project-owned code belong to the Owner (Lei Meng); no employees, outsourced personnel
or other developers contributed code; no unauthorized third-party code is included; project-owned
code is licensed under Apache-2.0. An online npm/Cargo vulnerability audit was performed for this
release (see the release notes/audit records); it is **not** a zero-vulnerability guarantee.

## Supported versions

| Version | Status |
|---|---|
| `0.3.0-rc.3` (current public pre-release) | Supported on a best-effort basis |
| Other `0.3.0-rc.x` pre-releases | Supported only if still current; no backports |
| `0.3.0` final and later | Does not exist yet; will be covered only if/when released |

This is pre-1.0 software. Security fixes target the current release (pre-release); older candidates
and internal P1-00x snapshots are not maintained. `0.3.0-rc.3` is published as a GitHub **pre-release**
(tag `v0.3.0-rc.3`; repository <https://github.com/evangel2022/OpenPCB-AI>); it is a pre-release, not
a formal `0.3.0`, and the Windows binary is unsigned.

## Reporting a vulnerability

**Please report security issues privately. Do not open a public issue, discussion or pull request
before a fix is available.**

- **Use the repository's private Security Advisory channel:** GitHub Security Advisories at
  <https://github.com/evangel2022/OpenPCB-AI/security/advisories> (or the equivalent private reporting
  mechanism of the hosting platform). Do not open a public issue for a vulnerability. No security
  email address is published — please do not invent or assume one, and do not send unsolicited
  messages to unrelated addresses.
- Include enough detail to reproduce and assess the issue (see below). Do not include real project
  files, credentials, tokens or third-party data that you are not authorized to share; redact or use
  a minimal self-authored/synthetic reproduction.
- There is **no bug bounty program** and no promise of payment. We will credit reporters in the fix
  notes if desired and permitted.

### What to include

- Affected version (`0.3.0-rc.3`), package/build identifier (`BUILD_INFO.json`), exe SHA-256 or zip
  SHA-256, and the source of the build if you built it yourself;
- Windows version, WebView2 Runtime version, and relevant runtime conditions;
- Affected component: importer/parser, loopback file server, exporter (Gerber/BOM/CSV), transaction
  or recovery layer, CSP, path handling, dependency/supply chain, UI, or build/release scripts;
- Clear reproduction steps or a proof of concept, expected vs actual behavior, and the security
  impact you believe it has;
- Any suggested mitigation or fix, and whether you intend to publish or have shared the finding
  elsewhere.

### What to expect

This is a best-effort, pre-1.0 open-source project with **no SLA and no guaranteed response time**.
We will try to acknowledge the report, assess it, and agree a disclosure timeline with the reporter.
Please allow reasonable time for investigation and a fix before public disclosure. We may ask for
clarification or a retest. Confirmed issues will be fixed in the current rc.x line and noted in
release notes; severity and credit are at the maintainers' discretion. If a report is out of scope or
not a vulnerability, we will explain why where possible.

## Scope

In scope (examples):

- the desktop application and its bundled front-end;
- the local loopback (`127.0.0.1`) read-only file server: token handling, Origin allowlist, path
  traversal/encoding, file-extension policy, request handling;
- local project import/parsing (`.kicad_pcb`, `.kicad_sch`, `.kicad_pro`) and path handling,
  including UNC/device paths, junctions/symlinks and path canonicalization;
- Gerber/Excellon/CSV export handling: export-root confinement, overwrite/staging/rollback logic,
  checksum manifests, refusal to write into the project or working copies;
- working-copy transaction layer and crash/interrupted-commit recovery: snapshot integrity, hash
  verification, conflict detection, recovery safety, temporary-file handling;
- the Content Security Policy and Tauri command surface exposed to the front-end;
- build/release supply chain: source and binary candidate contents, SBOM/notice accuracy, build
  path leakage, accidentally bundled GPL/third-party data or secrets;
- bundled third-party components (report the issue to us and, where relevant, upstream).

Out of scope:

- vulnerabilities in KiCad itself, Windows, WebView2/Chromium, or third-party crates that are not
  reachable through OpenPCB AI's usage (report those upstream);
- physical access, a compromised or malicious same-user local process, malware already running as
  the user, or OS/WebView2/kernel vulnerabilities — the threat model is a single-user local desktop;
- unencrypted local application data or working copies under the user's profile (by design; see
  below);
- denial of service from opening deliberately enormous or malicious files beyond the documented
  size/scope limits, unless it bypasses a documented safety check or causes memory/data corruption;
- issues that require a malicious or attacker-controlled model/cloud service (there is no real model
  API or cloud service);
- functional defects, accuracy limits, missing official DRC/ERC or manufacturing/CAM sign-off, and
  other documented limitations — these are product limitations, not security vulnerabilities;
- social engineering, spam, or physical attacks.

## Threat model

OpenPCB AI is a **single-user local desktop tool**. The intended trust boundary is:

- The local user is trusted. The Windows user profile and its ACLs protect application data and
  working copies. Application data and working copies are **not encrypted**, and a malicious process
  running as the same user is outside the threat model.
- The original project directory is treated as read-only input; a working copy under
  `%APPDATA%\com.openpcb.ai\p1_workspaces\` is the only place local structured edits are written.
  Exports are written only to explicitly chosen export roots (with refusal to overwrite by default).
- The app does not accept untrusted network input. The only listening socket is an ephemeral
  loopback HTTP server (`127.0.0.1`, random port) used to feed local project assets to the WebView;
  it accepts GET/HEAD/OPTIONS only, requires a per-project random token, enforces an Origin allowlist
  and path/extension checks, and invalidates the token on close/switch.
- The app makes no outbound network requests at runtime (CSP blocks external fetch; no CDN,
  telemetry, auto-update or real model API). Uploading project data is not a feature.
- Release assets are distributed via GitHub Releases with SHA-256 checksums; there is **no
  auto-update** and **no code signing**. The `0.3.0-rc.3` Windows binary is **unsigned**; verify
  `SHA256SUMS.txt` and the published release checksums before running.

## Known residual security limitations

These are documented, accepted residuals for the rc.3 release; they are not hidden and should be
considered when evaluating risk. Details are in
[docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md) — the current non-claims and
residual-limits document — and the P1-003/P1-006 security audits in the development tree
(`artifacts/p1_003/reports/SECURITY_AUDIT.md`, `artifacts/p1_006/reports/SECURITY_FINAL_AUDIT.md`, not
shipped).

- **CSP `style-src 'self' 'unsafe-inline'`** is required by React inline styles and SDK canvas
  styling. Inline scripts and `eval`/`new Function` are blocked, and there is no untrusted-HTML
  injection path, but the style relaxation is a known residual.
- **File/Directory symbolic links are NOT TESTED** for escape rejection (the test host lacked
  Developer Mode/administrator rights); Windows Junctions were tested and rejected, and the same
  canonicalization/root check covers symlinks. Re-test on a host that permits symlink creation.
- **Loopback HTTP has no TLS and no rate limiting/connection cap.** It is loopback-only, token-gated
  and Origin-allowlisted; the token is carried in the URL path and can be read by a same-user
  process (outside the threat model).
- **TOCTOU windows** exist between canonicalization/validation and file access; no kernel-level
  handle isolation. Considered low risk in the single-user threat model.
- **No code signing or release signing**, no auto-update, and no signed-update mechanism. Verify
  `SHA256SUMS.txt` and the published release checksums before running.
- **No independent security audit or penetration test** has been performed; testing was internal
  (DeepSeek Harness under Owner direction). No fuzzing or long-duration adversarial concurrency
  testing.
- **Application data and working copies are unencrypted**; snapshots/journals are integrity-checked
  with SHA-256 but are not signed or encrypted. They may contain project text.
- **No cross-process lock / no `fsync`** in the transaction layer; external concurrent modification
  is detected by hash conflict checks but not prevented, and real power loss/system crash was not
  tested (real process termination was). Recovery safely rejects inconsistent state.
- **No telemetry, no outbound network, no real model API.** Test-only environment hooks
  (`OPENPCB_*` allowlists / fault-injection points) are compiled in but have no effect unless
  explicitly set; normal runs do not set them.
- **Third-party risk:** the app bundles the unmodified KiCad WebView 2.0.5 SDK (MPL-2.0), npm
  packages and Rust crates. Vulnerabilities in those components are handled upstream and may affect
  the app; SBOM and notices are provided for tracking.
- **Pre-1.0 scope:** `0.3.0-rc.3` is a public pre-release (not a formal `0.3.0`); security support is
  best-effort only.

## Safe reporting and privacy

Do not include real customer/employer project files, personal data, API keys, tokens, passwords or
private keys in reports, issues or logs. Use a minimal self-authored or synthetic reproduction.
If you accidentally disclose a secret, rotate it immediately and tell us so we can advise on
containment.

## Related documents

- [docs/P1_005_KNOWN_LIMITATIONS.md](docs/P1_005_KNOWN_LIMITATIONS.md) — current non-claims and residual limits
- [docs/LICENSING.md](docs/LICENSING.md) — licensing and third-party components
- [SUPPORT.md](SUPPORT.md) — non-security help
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution norms, including security reporting
- Source tree only (not shipped): `artifacts/p1_003/reports/SECURITY_AUDIT.md`, `artifacts/p1_003/reports/RECOVERY_AUDIT.md`, `docs/P1_002_LOCAL_SECURITY_AUDIT.md`

---

*OpenPCB AI 0.3.0-rc.3 — final public pre-release (GitHub tag `v0.3.0-rc.3`; not a formal `0.3.0`);
unsigned Windows binary. No security email address is published; no bug bounty; no SLA.*
