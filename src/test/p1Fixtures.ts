// SPDX-License-Identifier: Apache-2.0
// Test helper for P1-001: build a UI-005 KicadProject from a local project directory and run
// the P1 analysis on it (reads files with node:fs). Real test data lives under
// artifacts/ui005/test-projects (KiCad official demos, GPL-3.0, local-only) and the P1-derived
// fixtures under artifacts/p1_001/test-projects.
import fs from 'node:fs';
import path from 'node:path';
import { buildKicadProject } from '../core/kicad/manifest';
import { analyzeP1Project, type P1Analysis } from '../core/p1/analysis';
import type { KicadProject, ScanResult, ScannedFile } from '../core/kicad/types';

export const UI005_TEST_ROOT = path.resolve(process.cwd(), 'artifacts/ui005/test-projects');
export const P1_TEST_ROOT = path.resolve(process.cwd(), 'artifacts/p1_001/test-projects');

export interface FixtureLocation {
  root: string;
  selectedFile?: string | null;
  mode?: 'project' | 'pro' | 'file';
}

export function locateFixture(name: string): FixtureLocation {
  const p1 = path.join(P1_TEST_ROOT, name);
  if (fs.existsSync(p1)) return { root: p1 };
  return { root: path.join(UI005_TEST_ROOT, name) };
}

const KINDS: Record<string, string> = {
  kicad_pro: 'pro',
  kicad_pcb: 'pcb',
  kicad_sch: 'sch',
  kicad_sym: 'sym',
  kicad_wks: 'wks',
  wrl: 'wrl',
  glb: 'glb',
  step: 'step',
  stp: 'step',
};

export function scanDirectory(root: string, overrides: Partial<ScanResult> = {}): ScanResult {
  const files: ScannedFile[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs, depth + 1);
        continue;
      }
      if (!ent.isFile()) continue;
      const ext = ent.name.slice(ent.name.lastIndexOf('.') + 1).toLowerCase();
      const kind = KINDS[ext];
      if (!kind) continue;
      files.push({ path: path.relative(root, abs).replace(/\\/g, '/'), size: fs.statSync(abs).size, kind });
    }
  };
  walk(root, 0);
  return {
    project_id: 'p1-test',
    root,
    suggested_name: path.basename(root),
    mode: 'project',
    source_path: root,
    selected_file: null,
    server_base: 'http://127.0.0.1:1/p/p1-test/',
    files,
    total_bytes: files.reduce((a, f) => a + f.size, 0),
    truncated: false,
    warnings: [],
    errors: [],
    scan_ms: 0.1,
    ...overrides,
  };
}

export interface LoadedFixture {
  project: KicadProject;
  analysis: P1Analysis;
  readText: (rel: string) => Promise<string | null>;
}

export async function loadFixture(name: string, opts: { root?: string; mode?: 'project' | 'pro' | 'file'; selectedFile?: string | null } = {}): Promise<LoadedFixture> {
  const loc = opts.root ? { root: opts.root } : locateFixture(name);
  const root = loc.root;
  const readText = async (rel: string): Promise<string | null> => {
    try {
      return fs.readFileSync(path.join(root, rel), 'utf8');
    } catch {
      return null;
    }
  };
  const scan = scanDirectory(root, {
    mode: opts.mode ?? 'project',
    selected_file: opts.selectedFile ?? null,
    source_path: opts.selectedFile ? `${root}/${opts.selectedFile}` : root,
  });
  const texts = new Map<string, string>();
  for (const f of scan.files) {
    if (f.kind === 'pro' || f.kind === 'pcb' || f.kind === 'sch') {
      const t = await readText(f.path);
      if (t !== null) texts.set(f.path, t);
    }
  }
  const { project } = buildKicadProject(scan, { readText: (rel) => texts.get(rel) ?? null });
  const analysis = await analyzeP1Project({ project, readText });
  return { project, analysis, readText };
}
