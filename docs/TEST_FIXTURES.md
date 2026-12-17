# Test fixtures — local-only provenance, fetch, and skip behaviour

> **LOCAL TEST DATA ONLY — NOT SHIPPED.** The real KiCad demo projects used by parts of the test
> suite are third-party **GPL-3.0** data. They live only under `artifacts/` in a developer checkout
> and are **excluded from both the source candidate zip and the binary candidate zip**. Do not
> redistribute them and do not copy them into `public/`, `dist/`, an installer, or any release
> artifact. A plain source checkout can run the full non-fixture test suite without them; the tests
> that need them **skip with an explanatory reason** instead of failing.

This file is copied to `docs/TEST_FIXTURES.md` inside the source candidate by
`scripts/p1_004-package-source.mjs`. It is the canonical fixture description for contributors.

## Quick start

```sh
# From the repository root (Node 26; Python 3 for the two synthetic generators)
node scripts/fetch-test-fixtures.mjs          # same as: npm run test:fixtures
node scripts/fetch-test-fixtures.mjs --verify # read-only check of existing fixtures/provenance
npx vitest run                                # fixtures present: 199 passed / 9 skipped (208 tests, 12 files)
```

In the maintainer tree (fixtures already present) the default command is effectively a no-op apart
from verification: existing upstream directories are **never overwritten** unless `--force` is
passed. In a fresh clone the command downloads the pinned upstream demos, derives the local
variants, and runs the three generators. It requires network access to GitHub / jsDelivr for the
initial download only; normal tests, `tsc`, `eslint`, `vite build` and `cargo test` need no network.

Options: `--verify` (read-only), `--no-generators`, `--force` (re-download/regenerate upstream demo
directories — do not use on a maintainer tree with frozen evidence).

## What is fetched / generated (all under `artifacts/`, local only)

| Path | Origin | How | Files |
|---|---|---|---:|
| `artifacts/ui005/test-projects/ecc83/` | upstream KiCad demo, GPL-3.0 | download | 17 |
| `artifacts/ui005/test-projects/complex_hierarchy/` | upstream KiCad demo, GPL-3.0 | download | 17 |
| `artifacts/ui005/test-projects/kit-dev-coldfire-xilinx_5213/` | upstream KiCad demo, GPL-3.0 | download | 47 |
| `artifacts/ui005/test-projects/LICENSE-KiCad-GPL-3.0.txt` | upstream KiCad `LICENSE`, GPL-3.0 | download | 1 |
| `artifacts/ui005/test-projects/zh-中文 路径 工程/` | derived from `complex_hierarchy`, GPL-3.0 | script | 17 |
| `artifacts/ui005/test-projects/missing-files/` | derived from `complex_hierarchy` (child sheet removed), GPL-3.0 | script | 16 |
| `artifacts/ui005/test-projects/standalone-pcb/` | derived from `ecc83` (PCB + local WRL only) | script | 2 |
| `artifacts/ui005/test-projects/standalone-sch/` | derived from `complex_hierarchy` (2 schematics only) | script | 2 |
| `artifacts/p1_001/test-projects/known-issues/` | derived negative fixture from `ecc83` (injected defects), GPL-3.0 | `scripts/gen-p1-fixtures.mjs` | 18 |
| `artifacts/p1_002/test-projects/bom-special/` | self-authored synthetic, project-owned | `scripts/p1_002/gen_bom_fixtures.py` | 4 |
| `artifacts/p1_002/test-projects/bom-large/` | self-authored synthetic, project-owned | `scripts/p1_002/gen_bom_fixtures.py` | 4 |
| `artifacts/p1_003/test-projects/scale-160/` etc. | self-authored synthetic, project-owned | `scripts/p1_003/scale_gen.py` | 17 + 27 + 43 + 28 (+ manifest/README) |

Note: the two Python generators (`gen_bom_fixtures.py`, `scale_gen.py`) take a few seconds and are
the only fixture steps that need Python 3. `scripts/gen-p1-fixtures.mjs` derives `known-issues` from
the fetched `ecc83` demo (it verifies the source tree SHA before/after and never modifies the demo).

`artifacts/ui005/test-projects/` in the maintainer tree is 124 tracked fixture files when the
provenance/licence files are counted; the E2E/clean-env scripts assert that tree hash against the
P1-002 baseline. `fetch-test-fixtures.mjs` does **not** touch that directory when it already exists.

## Provenance and licence

- **Upstream:** <https://github.com/KiCad/kicad-source-mirror> (KiCad source mirror), pinned commit
  **`56535244d71ed1dddb33a67337bdd61e3c05a169`** (2026-12-16T06:40:06Z).
- **Licence:** the KiCad demo projects are part of the KiCad source tree, covered by the repository
  root **GPL-3.0** licence (`LICENSE-KiCad-GPL-3.0.txt`, 35,149 bytes). No per-demo licence file
  exists upstream. They are used strictly as local, read-only test inputs; they are not linked into,
  bundled with, or redistributed with OpenPCB AI.
- **Retrieval:** the script lists the pinned tree through the GitHub Git Trees API (fallback:
  jsDelivr flat listing), then downloads each file from jsDelivr at the pinned commit with fallbacks
  to `raw.githubusercontent.com` / the GitHub Contents API. Every download is checked against the
  API-reported byte size and upstream git blob SHA-1; SHA-256 is recorded in the fetch provenance.
- **Derived variants:** created by this script in the same way as the original UI-005 derivation
  (`zh-中文 路径 工程` = renamed `complex_hierarchy`; `missing-files` = `complex_hierarchy` without
  `ampli_ht.kicad_sch`; `standalone-pcb` = `ecc83-pp.kicad_pcb` + `3d_shapes/ecc83.wrl`;
  `standalone-sch` = the two `complex_hierarchy` schematics).
- **Verification:** `--verify` compares every existing fixture file against
  `artifacts/ui005/test-projects/provenance.json` (`projects[].files[].sha256`, 114 files in the
  maintainer tree; 0 mismatches expected) or `checksums-before.sha256` when present.
- **Fetch provenance:** a fresh fetch writes `artifacts/ui005/FETCH_PROVENANCE.json` (pinned commit,
  per-file bytes/SHA-256/git blob SHA-1, omitted upstream files). It never contains local secrets.

The three upstream demo directories intentionally omit `ecc83-pp_v2.*` (alternate variant) and the
three `.wings` source models, exactly as in the maintainer snapshot (6 omitted upstream files; the
other 81 are fetched). `artifacts/ui005/test-projects/STANDALONE_DERIVED.md` and `PROVENANCE.md` (only
present in the maintainer tree) document the original derivation in more detail.

`fetch-test-fixtures.mjs` does **not** fetch local verification tools (gerbonara / pygerber / kiutils
/ KiCad CLI), heap snapshots, E2E evidence, or any 3D model library beyond the five WRL files that
are part of the demo projects.

## Which tests need fixtures, and what happens without them

| Test file / suite | Needs | Without fixtures |
|---|---|---|
| `src/test/kicadManifest.test.ts` — real-project suite | `artifacts/ui005/test-projects` (`ecc83`, `complex_hierarchy`, `kit-dev…`, `zh-中文 路径 工程`, `missing-files`) | suite skipped (`describe.skipIf`); synthetic parser/path/model tests still run |
| `src/test/p1Analysis.test.ts` — real-project + known-issues suites | ui005 demos + `known-issues` | those suites skipped; synthetic suites run |
| `src/test/p1Bom.test.ts` — real + known-issues suites | ui005 demos + `known-issues` | those suites skipped; synthetic suites run |
| `src/test/p1Checks.test.ts` — real + known-issues suites | ui005 demos + `known-issues` | those suites skipped; synthetic board + parser tests run |
| `src/test/p1Gerber.test.ts` — ecc83 / complex / kit suites | the three upstream demos | per-fixture suites skipped (`fixtureAvailable`); synthetic board + validator tests run |
| `src/test/p1_002GerberExport.test.ts` — real-fixture exports (3 tests) | the three upstream demos | real-fixture suite skipped with an explicit `[SKIPPED: local GPL-3.0 KiCad demo fixtures absent…]` reason; the 12 synthetic edge-case tests + 1 negative-case test still run |
| `src/test/p1_002Dump.test.ts` | **gated** `P1_002_DUMP=1` + real/synthetic fixtures | skipped by default (even with fixtures) |
| `src/test/p1_003ScaleBench.test.ts` | **gated** `P1_003_BENCH=1` + `scale-*`, `bom-large`, real demos | skipped by default (even with fixtures) |
| `src/test/p1_003Hardening.test.ts` — heap-harness source assertion | maintainer-only `scripts/p1_003-heap-capture.mjs` + `scripts/p1_003/heap-analyze.mjs` | that one assertion skipped with an explanatory reason; CSP + memory-hygiene wiring assertions still run |
| everything else (`kicadImport`, `p1Isolation`, `store`, `ui`, `storageBridge`) | none | runs normally |

No guard hides a failure when the fixtures (or maintainer scripts) **are** present: the suites run
unchanged, with the same assertions as in the maintainer tree.

### Expected vitest counts

| Checkout | Test files | Tests |
|---|---|---|
| Maintainer tree (all fixtures + heap harness present) | 12 passed, 2 skipped (14) | **199 passed, 9 skipped (208)** |
| Source candidate / fresh clone (fixtures absent) | 12 passed, 2 skipped (14) | **168 passed, 40 skipped (208)** |

The 40 skips in a source candidate are: 3 real-fixture Gerber exports + 1 maintainer heap-harness
assertion + 36 real-fixture/known-issues tests in the five suites above; the 2 skipped files are the
env-gated `p1_002Dump.test.ts` and `p1_003ScaleBench.test.ts`. `npx tsc -b --noEmit`, `npx eslint .`,
`npm run build` and `cargo test --lib` need none of these fixtures.

## Desktop E2E / clean-env / missing-resource scripts

`scripts/p1_004-e2e.mjs` (90 checks), `scripts/p1_004-clean-env.mjs` (Level A), and
`scripts/p1_004-missing-resources.mjs` are **maintainer regression scripts**, not part of the shipped
product or of a plain source checkout's unit-test path. They require:

1. the local GPL fixtures above (they read `artifacts/ui005/test-projects` and
   `artifacts/p1_001/test-projects`; E2E restores/verifies those originals and never modifies them);
2. a built rc.3 release artifact — `artifacts/p1_004/release/OpenPCB-AI-0.3.0-rc.3-win-x64.zip`
   (+ extracted exe) for clean-env/missing-resources; E2E also accepts `--exe=<path>`;
3. Windows with the WebView2 Runtime, Microsoft Edge/Chrome and `playwright-core` installed
   (`npm ci`); ports 9222 (tauri smoke), 9226 (E2E), 9228 (clean-env), 9229 (missing-resources) free
   and no other `openpcb-ai.exe` running. They back up/restore default-profile app data.

They are **not** run by `npx vitest run` and are not required to reproduce the unit-test counts.
Their evidence lives under `artifacts/p1_004/evidence/tests/` (not shipped).

## Source candidate verification

`node scripts/p1_004-source-verify.mjs` extracts the source candidate zip to
`artifacts/p1_004/.work/src-extract-<stamp>/`, scans its contents, runs `npm ci --offline`
(with node_modules copy fallback), `tsc`, `eslint`, `vite build`, `vitest`, `cargo test --lib` and
`cargo build --release --offline`, and records logs under `artifacts/p1_004/test-results/source-candidate/`
and the JSON report under `artifacts/p1_004/evidence/tests/source-candidate/`. It is a maintainer
script and needs the source zip produced by `npm run package:source`. The source candidate itself
ships no fixtures — the 40 skips above are expected and reported explicitly.
