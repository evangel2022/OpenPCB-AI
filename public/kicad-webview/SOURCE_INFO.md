# KiCad WebView 2.0.5 — source availability and modification statement (MPL-2.0)

| Field | Value |
|---|---|
| Component | KiCad WebView (the `kicad-webview` / `kivi-viewer` engine) |
| Version | **2.0.5** |
| Copyright | Copyright (c) 2026 wayri |
| License | **MPL-2.0** (Mozilla Public License, Version 2.0) — full text in `LICENSE` in this folder |
| Upstream source | https://github.com/wayri/kicad-webview/tree/v2.0.5 |
| Upstream project | https://github.com/wayri/kicad-webview |
| Modification status | **Unmodified.** The distributed files are the upstream v2.0.5 build artifacts and license/notice files, byte-for-byte as obtained from the upstream package. |
| Distributed in | `openpcb-ai.exe` (embedded self-hosted offline; no CDN) and the source candidate under `public/kicad-webview/` |

## Corresponding source

MPL-2.0 requires that the source code of MPL-covered files be made available when the covered
files are distributed. OpenPCB AI distributes KiCad WebView **unmodified**. The complete
corresponding source for the exact version **v2.0.5** is available from the upstream repository at
the tag/URL above:

- https://github.com/wayri/kicad-webview/tree/v2.0.5

The upstream project also instructs users to obtain the matching preferred source from
https://github.com/wayri/kicad-webview using the exact version or revision recorded in the
distribution banner and release metadata. No OpenPCB AI modifications were made to any
MPL-covered file; therefore no modified MPL source files need to be published by OpenPCB AI.
If a future release modifies the MPL-covered engine files, the modified source files must be made
available under MPL-2.0.

## Distributed files and SHA-256

| File | Bytes | SHA-256 | Role |
|---|---:|---|---|
| `kicad-webview.min.js` | 2,095,232 | `212ac4e964674bb0ab7e2c4c2a5bec37e1588339b58babb3e2f33adfa42251e4` | Engine bundle (upstream banner retained) |
| `kivi-viewer.js` | 2,095,068 | `e1d93d92f0d1c5002a10d0f682009312168fcf86ed9e2025c13cbc21f8f67e17` | Second build entry, same version |
| `LICENSE` | 16,726 | `3f3d9e0024b1921b067d6f7f88deb4a60cbe7a78e76c64e3f1d7fc3b779b9d04` | MPL-2.0 full text (upstream verbatim) |
| `THIRD-PARTY-NOTICES.md` | 2,111 | `81a2a534e7b4ed3b32aa0a32c674d321aaa516f22c56e1e18283b2c17c35f5ca` | Upstream third-party notices |
| `TRADEMARKS.md` | 642 | `d13122983ee2ef88d3bc5240dc51b711c12d783c3da43ba66cfdbdb24969821` | Upstream trademark policy |

The two JavaScript bundles carry the upstream banner:

```
/*! KiCad WebView 2.0.5 | Copyright (c) 2026 wayri | SPDX-License-Identifier: MPL-2.0 | Source: https://github.com/wayri/kicad-webview/tree/v2.0.5 | Keep LICENSE and THIRD-PARTY-NOTICES.md; bundled dependencies retain their licenses. */
```

## Bundled third-party components (per upstream `THIRD-PARTY-NOTICES.md`)

| Component | License | Notice location |
|---|---|---|
| Three.js 0.171.0 | MIT | `THIRD-PARTY-NOTICES.md` (upstream `engine/vendor/THREE-LICENSE`) |
| fzstd 0.1.1 | MIT | `THIRD-PARTY-NOTICES.md` (upstream `engine/vendor/fzstd/LICENSE`) |
| Owner-provided SPIKE geometry subset | MPL-2.0 for the supplied subset only | `THIRD-PARTY-NOTICES.md` (upstream `engine/vendor/SPIKE-ENGINE-NOTICE.md`) |

Optional Atlassian Forge SDK / iframe-resizer integrations, the OCCT STEP decoder/runtime,
PDF.js, KiCanvas and host applications are **not** bundled in OpenPCB AI. WayriCAD GPL-3.0
fixtures are not part of the npm package and are not used.

## Trademarks

"KiCad" is the name of the independent KiCad project; "KiCad WebView" identifies the upstream
project maintained by wayri. OpenPCB AI is not affiliated with or endorsed by KiCad, wayri,
Altium, Atlassian, Slack or Notion. See `TRADEMARKS.md`. The MPL-2.0 license grants no trademark
rights.
