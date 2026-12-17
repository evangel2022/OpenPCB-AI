# SPDX-License-Identifier: Apache-2.0
# P1-004 rc.3 reproducible release build (Apache-2.0 open-source candidate):
# remap build-machine paths so the exe embeds no username / repo absolute path.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/p1_004-build-release.ps1
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $repo
$userHome = $env:USERPROFILE
$env:RUSTFLAGS = "--remap-path-prefix=$userHome=cargo-home --remap-path-prefix=$repo=openpcb-ai"
Write-Host "RUSTFLAGS=$($env:RUSTFLAGS)"
& npx tauri build --no-bundle
$code = $LASTEXITCODE
if ($code -eq 0) {
  $exe = Join-Path $repo 'src-tauri\target\release\openpcb-ai.exe'
  $f = Get-Item $exe
  $sha = (Get-FileHash -Algorithm SHA256 $exe).Hash.ToLower()
  Write-Host "RELEASE_BUILD_OK exe=$($f.Length) bytes sha256=$sha"
  $bytes = [System.IO.File]::ReadAllBytes($exe)
  $text = [System.Text.Encoding]::GetEncoding(28591).GetString($bytes)
  $homeHits = ([regex]::Matches($text, [regex]::Escape($userHome))).Count
  $repoHits = ([regex]::Matches($text, [regex]::Escape($repo))).Count
  Write-Host "PATH_LEAK_CHECK userHomeHits=$homeHits repoHits=$repoHits"
  $hooks = ([regex]::Matches($text, 'OPENPCB_P1_TERMINATE_AT')).Count + ([regex]::Matches($text, 'OPENPCB_P1_PAUSE_AT')).Count
  Write-Host "TEST_HOOKS_PRESENT=$hooks (fault hooks compiled in; no-op unless env set; test-only)"
  $oldProprietary = ([regex]::Matches($text, 'Proprietary Internal Evaluation')).Count + ([regex]::Matches($text, 'Local evaluation only')).Count
  Write-Host "OLD_PROPRIETARY_MARKERS=$oldProprietary (expect 0)"
  if ($homeHits -gt 0 -or $repoHits -gt 0) { Write-Host 'WARNING: released exe still contains build-machine paths'; exit 2 }
}
exit $code
