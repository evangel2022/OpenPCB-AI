// SPDX-License-Identifier: Apache-2.0
// P1-001: real-project engineering workflow page.
// Tabs: data/netlist association · BOM · OpenPCB static checks · Gerber/drill preview · transactions.
// All real data comes from OpenPCB parsing of the opened local KiCad project (never Demo data).
// Source honesty is enforced in the UI: every result carries an explicit OpenPCB/official badge;
// no "PASS" is shown for checks; Gerber output is explicitly "not manufacturing-certified".
import { useEffect, useMemo, useState } from 'react';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { useKicadState, openViaDialog } from '../core/kicad/projectStore';
import { useStore } from '../core/state/store';
import {
  BOM_COLUMNS,
  bomToCsv,
  type BomColumnKey,
} from '../core/p1/bom';
import type { P1Analysis } from '../core/p1/analysis';
import {
  cancelPlan,
  cancelTxRecord,
  clearWorkspaceSelection,
  commitPlan,
  createWorkspace,
  ensureAnalysis,
  exportBomViaDialog,
  exportGerberTo,
  getP1State,
  getVisibleBomRows,
  initP1,
  openWorkflow,
  openWorkspaceCopy,
  planOperation,
  recoverWorkspace,
  refreshTx,
  redoTx,
  runExport,
  selectWorkspace,
  setBomCategory,
  setBomColumns,
  setBomOptions,
  setBomSearch,
  setTab,
  undoTx,
  useP1State,
  type WorkflowTab,
} from '../core/p1/p1Store';
import type { TxOpKind, TxOperation } from '../core/p1/bridge';
import { p1DesktopAvailable, p1PickExportDir } from '../core/p1/bridge';
import { safeJobName } from '../core/p1/p1Store';

type TFn = (k: string, vars?: Record<string, string | number>) => string;

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function shortHash(s: string): string {
  return s.length > 16 ? `${s.slice(0, 12)}…` : s;
}

function safeId(s: string): string {
  return s.replace(/[^A-Za-z0-9_-]/g, '_');
}

function SrcBadge({ kind, label }: { kind: 'openpcb' | 'derived' | 'checks' | 'warn' | 'noofficial' | 'info'; label: string }) {
  return <span className={`wf-src wf-src-${kind}`}>{label}</span>;
}

function SourceLine({ t, a }: { t: TFn; a: P1Analysis }) {
  return (
    <div className="wf-source-line" data-testid="wf-source-line">
      <SrcBadge kind="openpcb" label={`${t('wf.source.parsed')} · PCB`} />
      <SrcBadge kind="derived" label={t('wf.source.derived')} />
      <SrcBadge kind="checks" label={t('wf.source.checks')} />
      <SrcBadge kind="noofficial" label={t('wf.source.officialUnavailable')} />
      <span className="wf-source-note dim">{t('wf.source.badgeHint')}</span>
      <span className="wf-source-note dim">{t('wf.data.totalMs')}: {a.timings.totalMs} ms</span>
    </div>
  );
}

function StatCard({ label, value, sub, tone, testid }: { label: string; value: string | number; sub?: string; tone?: 'ok' | 'warn' | 'err'; testid?: string }) {
  return (
    <div className={`wf-card ${tone ? `wf-tone-${tone}` : ''}`} data-testid={testid}>
      <div className="wf-card-label">{label}</div>
      <div className="wf-card-value">{value}</div>
      {sub && <div className="wf-card-sub">{sub}</div>}
    </div>
  );
}

/* ================================ Data tab ================================ */

function Cap({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="wf-cap">
      <div className="wf-cap-label">{label}</div>
      <div className="wf-cap-value">{value}</div>
      {sub && <div className="wf-cap-sub">{sub}</div>}
    </div>
  );
}

function DataTab({ a, t }: { a: P1Analysis; t: TFn }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'issues' | 'matched'>('all');
  const [showAllPairs, setShowAllPairs] = useState(false);
  const [showAllComps, setShowAllComps] = useState(false);

  const components = a.mapping.components;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return components.filter((c) => {
      if (filter === 'issues' && c.issues.length === 0 && c.status === 'matched') return false;
      if (filter === 'matched' && c.status !== 'matched') return false;
      if (!q) return true;
      return [c.ref, c.value, c.footprint, c.schFootprint, c.pcbFootprint, ...c.nets, ...c.issues].join(' ').toLowerCase().includes(q);
    });
  }, [components, search, filter]);
  const compLimit = showAllComps ? filtered.length : 120;
  const shown = filtered.slice(0, compLimit);

  const nonPowerSymbols = Array.from(a.schematics.values()).reduce((n, s) => n + s.symbols.filter((x) => !x.ref.startsWith('#')).length, 0);
  const cmp = a.comparison;
  const pairs = cmp ? (showAllPairs ? cmp.pairs : cmp.pairs.filter((p) => p.status !== 'exact')) : [];
  const pairLimit = showAllPairs ? 80 : 60;
  const shownPairs = pairs.slice(0, pairLimit);
  const pcbOnlyShown = (cmp?.pcbOnlyNets ?? []).slice(0, 14);
  const mismatchedShown = (cmp?.mismatchedPins ?? []).slice(0, 30);

  return (
    <div className="wf-tab-body" data-testid="wf-data">
      <SourceLine t={t} a={a} />
      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="ListTree" size={14} /> {t('wf.overview')}</h3>
        <div className="wf-caps" data-testid="wf-data-overview">
          <Cap label={t('wf.cap.components')} value={components.length} sub={`${t('wf.status.matched')} ${a.mapping.matched} · ${t('wf.status.pcb-only')} ${a.mapping.pcbOnly} · ${t('wf.status.sch-only')} ${a.mapping.schOnly} · ${t('wf.status.mismatch')} ${a.mapping.mismatched}`} />
          <Cap label={t('wf.cap.footprints')} value={a.pcb?.footprints.length ?? 0} sub={`${t('wf.cap.symbols')} ${nonPowerSymbols} · ${t('wf.cap.sheetInstances')} ${a.sheetFiles.length ? a.sheetFiles.length : 0}`} />
          <Cap label={t('wf.cap.pcbNets')} value={a.pcbNetlist?.nets.length ?? 0} sub={`${t('wf.cap.schNets')} ${a.schNetlist ? a.schNetlist.nets.filter((n) => n.pins.length > 0).length : 0}`} />
          <Cap label={t('wf.cap.pinsMapped')} value={cmp ? `${cmp.pinsMapped}/${cmp.pinsInSch}` : '—'} sub={cmp ? `${t('wf.data.netExact')} ${cmp.exact} · ${t('wf.data.netSubset')} ${cmp.subset} · ${t('wf.data.netSplit')} ${cmp.split} · ${t('wf.data.netUnmatched')} ${cmp.unmatched}` : ''} />
          <Cap label={t('wf.cap.errorsWarnings')} value={`${a.checks.errors} / ${a.checks.warnings}`} sub={`${t('wf.checks.infos')} ${a.checks.infos} · ${a.checks.rulesRun} ${t('wf.checks.rulesRun')}`} />
          <Cap label={t('wf.cap.analysisMs')} value={`${a.timings.totalMs} ms`} sub={`${t('wf.data.parseMs')} ${a.timings.parseMs} · ${t('wf.data.netlistMs')} ${a.timings.netlistMs} · ${t('wf.data.checksMs')} ${a.timings.checksMs}`} />
        </div>
        <div className="wf-chain dim" data-testid="wf-data-chain">
          <div><Icon name="ChevronRight" size={11} /> {t('wf.data.chainPcb')}</div>
          <div><Icon name="ChevronRight" size={11} /> {t('wf.data.chainSch')}</div>
          <div><Icon name="ChevronRight" size={11} /> {t('wf.data.chainMap')}</div>
          <div><Icon name="ChevronRight" size={11} /> {t('wf.data.chainNet')}</div>
        </div>
      </section>

      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="Boxes" size={14} /> {t('wf.data.mappingTitle')}</h3>
        <div className="wf-hint">{t('wf.data.mappingHint')}</div>
        <div className="wf-toolbar">
          <input
            className="wf-input"
            data-testid="wf-data-search"
            placeholder={t('wf.data.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="wf-seg">
            {(['all', 'issues', 'matched'] as const).map((f) => (
              <button key={f} className={`wf-seg-btn ${filter === f ? 'active' : ''}`} data-testid={`wf-data-filter-${f}`} onClick={() => setFilter(f)}>
                {f === 'all' ? t('wf.data.filterAll') : f === 'issues' ? t('wf.data.filterIssues') : t('wf.data.filterMatched')}
              </button>
            ))}
          </div>
          <span className="wf-toolbar-info dim">{t('wf.data.showing', { shown: shown.length, total: filtered.length })}</span>
        </div>
        <div className="wf-table-wrap">
          <table className="wf-table" data-testid="wf-data-mapping-table">
            <thead>
              <tr>
                <th>{t('wf.data.col.ref')}</th>
                <th>{t('wf.data.col.value')}</th>
                <th>{t('wf.data.col.pcbFp')}</th>
                <th>{t('wf.data.col.schFp')}</th>
                <th>{t('wf.data.col.status')}</th>
                <th>{t('wf.data.col.nets')}</th>
                <th>{t('wf.data.col.pins')}</th>
                <th>{t('wf.data.col.issues')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.ref} data-testid={`wf-map-row-${safeId(c.ref)}`} data-status={c.status} data-ref={c.ref}>
                  <td className="mono"><strong>{c.ref}</strong></td>
                  <td>{c.value || <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                  <td className="mono wf-cell-wrap">{c.pcbFootprint || <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                  <td className="mono wf-cell-wrap">{c.schFootprint || <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                  <td><span className={`wf-chip wf-status-${c.status}`}>{t(`wf.status.${c.status}`)}</span></td>
                  <td className="wf-nets-cell">
                    {c.nets.length ? (
                      <>
                        {c.nets.slice(0, 3).map((n) => <span key={n} className="wf-net-chip mono" title={n}>{n}</span>)}
                        {c.nets.length > 3 && <span className="wf-more" title={c.nets.join('\n')}>+{c.nets.length - 3}</span>}
                        {c.nets.length === 0 && <span className="dim">{t('wf.common.none')}</span>}
                      </>
                    ) : (
                      <span className="dim">{t('wf.common.none')}</span>
                    )}
                  </td>
                  <td className="mono">{c.padCount} / {c.pinCount}</td>
                  <td className="wf-issues-cell">
                    {c.issues.length ? c.issues.map((i, k) => <div key={k} className="wf-issue-line">{i}</div>) : <span className="dim">{t('wf.common.none')}</span>}
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr><td colSpan={8} className="wf-td-empty">{t('wf.data.noComponents')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > compLimit && (
          <button className="btn sm" data-testid="wf-data-show-all" onClick={() => setShowAllComps(true)}>{t('wf.data.showAllPairs')} ({filtered.length})</button>
        )}
      </section>

      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="Cable" size={14} /> {t('wf.data.netTitle')}</h3>
        <div className="wf-hint">{t('wf.data.netHint')}</div>
        {cmp ? (
          <>
            <div className="wf-chip-row" data-testid="wf-data-net-summary">
              <span className="wf-chip wf-status-exact">{t('wf.data.netExact')} {cmp.exact}</span>
              <span className="wf-chip wf-status-subset">{t('wf.data.netSubset')} {cmp.subset}</span>
              <span className="wf-chip wf-status-overlap">{t('wf.data.netOverlap')} {cmp.overlap}</span>
              <span className="wf-chip wf-status-split">{t('wf.data.netSplit')} {cmp.split}</span>
              <span className="wf-chip wf-status-unmatched">{t('wf.data.netUnmatched')} {cmp.unmatched}</span>
              <span className="wf-chip wf-status-pcb-only">{t('wf.data.netPcbOnly')} {cmp.pcbOnlyNets.length}</span>
              {cmp.partial && <span className="wf-chip wf-chip-warn">{t('wf.data.partial')}: {cmp.partialReasons.join('；')}</span>}
            </div>
            {cmp.partial && (
              <div className="wf-note wf-note-warn" data-testid="wf-data-partial">
                <Icon name="AlertTriangle" size={12} /> {t('wf.data.partial')}: {cmp.partialReasons.join('；')}
              </div>
            )}
            <div className="wf-subhead">
              <strong>{showAllPairs ? t('wf.data.netPairsAll') : t('wf.data.netPairs')}</strong>
              <button className="btn sm" data-testid="wf-data-toggle-pairs" onClick={() => setShowAllPairs((v) => !v)}>
                {showAllPairs ? t('wf.data.showDiffPairs') : t('wf.data.showAllPairs')}
              </button>
            </div>
            {shownPairs.length ? (
              <div className="wf-table-wrap">
                <table className="wf-table" data-testid="wf-data-net-table">
                  <thead>
                    <tr>
                      <th>{t('wf.data.schNet')}</th>
                      <th>{t('wf.data.pcbNet')}</th>
                      <th>{t('wf.data.col.status')}</th>
                      <th>{t('wf.data.col.pins')}</th>
                      <th>{t('wf.data.missingPins')} / {t('wf.data.extraPins')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownPairs.map((p, i) => (
                      <tr key={`${p.schNet}-${i}`} data-testid={`wf-compare-row-${i}`} data-status={p.status}>
                        <td className="mono">{p.schNet}</td>
                        <td className="mono">{p.pcbNet ?? <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                        <td><span className={`wf-chip wf-status-${p.status === 'unmatched' ? 'unmatched' : p.status}`}>{t(`wf.data.net${p.status.charAt(0).toUpperCase()}${p.status.slice(1)}`)}</span></td>
                        <td className="mono">{p.schPins} / {p.pcbPins}</td>
                        <td className="wf-cell-wrap">
                          {p.missingPcbPins.length > 0 && <div><span className="wf-mini-label">{t('wf.data.missingPins')}:</span> {p.missingPcbPins.slice(0, 6).join(', ')}{p.missingPcbPins.length > 6 ? '…' : ''}</div>}
                          {p.extraPcbPins.length > 0 && <div><span className="wf-mini-label">{t('wf.data.extraPins')}:</span> {p.extraPcbPins.slice(0, 6).join(', ')}{p.extraPcbPins.length > 6 ? '…' : ''}</div>}
                          {!p.missingPcbPins.length && !p.extraPcbPins.length && <span className="dim">{t('wf.common.none')}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="wf-note wf-note-ok" data-testid="wf-data-no-net-diff"><Icon name="Check" size={12} /> {t('wf.data.noDiffPairs')}</div>
            )}
            <div className="wf-two-col">
              <div>
                <div className="wf-subhead"><strong>{t('wf.data.pcbOnlyTitle')}</strong></div>
                {pcbOnlyShown.length ? (
                  <div className="wf-list" data-testid="wf-data-pcbonly">
                    {pcbOnlyShown.map((n) => (
                      <div key={n.name} className="wf-list-row"><span className="mono">{n.name}</span><span className="dim">{n.pins} pins</span></div>
                    ))}
                    {cmp.pcbOnlyNets.length > pcbOnlyShown.length && <div className="dim">+{cmp.pcbOnlyNets.length - pcbOnlyShown.length}…</div>}
                  </div>
                ) : <div className="dim">{t('wf.data.noPcbOnly')}</div>}
              </div>
              <div>
                <div className="wf-subhead"><strong>{t('wf.data.mismatchTitle')}</strong></div>
                {mismatchedShown.length ? (
                  <div className="wf-list" data-testid="wf-data-mismatch">
                    {mismatchedShown.map((m, i) => (
                      <div key={`${m.ref}.${m.pin}-${i}`} className="wf-list-row">
                        <span className="mono"><strong>{m.ref}.{m.pin}</strong></span>
                        <span className="mono dim">{m.schNet} → {m.pcbNet ?? '—'}</span>
                      </div>
                    ))}
                    {cmp.mismatchedPins.length > mismatchedShown.length && <div className="dim">+{cmp.mismatchedPins.length - mismatchedShown.length}…</div>}
                  </div>
                ) : <div className="dim">{t('wf.data.noMismatch')}</div>}
              </div>
            </div>
          </>
        ) : (
          <div className="wf-note">{t('wf.data.noDiffPairs')} — {t('wf.common.none')}</div>
        )}
      </section>

      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="AlertTriangle" size={14} /> {t('wf.data.diagTitle')}</h3>
        {a.diagnostics.length ? (
          <div className="wf-list" data-testid="wf-data-diagnostics">
            {a.diagnostics.map((d, i) => <div key={i} className="wf-list-row wf-diag-row"><Icon name="Info" size={11} /> <span>{d}</span></div>)}
          </div>
        ) : (
          <div className="wf-note wf-note-ok" data-testid="wf-data-no-diag"><Icon name="Check" size={12} /> {t('wf.data.noDiag')}</div>
        )}
        <div className="wf-timings mono dim" data-testid="wf-data-timings">
          {t('wf.data.timings')}: {t('wf.data.readMs')} {a.timings.readMs} · {t('wf.data.parseMs')} {a.timings.parseMs} · {t('wf.data.netlistMs')} {a.timings.netlistMs} · {t('wf.data.checksMs')} {a.timings.checksMs} · {t('wf.data.totalMs')} {a.timings.totalMs}
        </div>
      </section>
    </div>
  );
}

/* ================================= BOM tab ================================= */

function BomTab({ a, t }: { a: P1Analysis; t: TFn }) {
  const p1 = useP1State();
  const bom = p1.bom;
  const rows = getVisibleBomRows(p1);
  const csv = bomToCsv(rows, p1.bomColumns);
  const csvLines = csv.split(/\r?\n/);
  const preview = csvLines.slice(0, Math.min(26, csvLines.length)).join('\n');
  const selCols = p1.bomColumns;

  if (!bom) return <div className="wf-note">{t('wf.analyzing')}</div>;

  const toggleCol = (k: BomColumnKey) => {
    const next = selCols.includes(k) ? selCols.filter((x) => x !== k) : [...selCols, k];
    setBomColumns(next);
  };
  const exportCsv = async () => {
    try {
      await exportBomViaDialog();
    } catch {
      /* store sets exportError */
    }
  };

  return (
    <div className="wf-tab-body" data-testid="wf-bom">
      <SourceLine t={t} a={a} />
      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="FileSpreadsheet" size={14} /> {t('wf.bom.title')}</h3>
        <div className="wf-banner wf-banner-info" data-testid="wf-bom-source">
          <Icon name="Info" size={13} /> <span>{t('wf.bom.source')}</span>
        </div>
        <div className="wf-caps" data-testid="wf-bom-summary">
          <Cap label={t('wf.bom.components')} value={bom.componentCount} />
          <Cap label={t('wf.bom.groups')} value={bom.groupCount} sub={`${t('wf.bom.included')} ${bom.includedCount}`} />
          <Cap label={t('wf.bom.dnp')} value={bom.dnpCount} />
          <Cap label={t('wf.bom.excluded')} value={bom.excludedCount} />
          <Cap label={t('wf.data.col.issues')} value={bom.missingFieldCount} sub={t('wf.bom.missingValue') + ' / ' + t('wf.bom.missingFootprint')} />
          <Cap label={t('wf.bom.preview')} value={rows.length} sub={`${bom.allRows.length} ${t('wf.bom.groups')}`} />
        </div>
        {bom.warnings.length > 0 && (
          <div className="wf-list" data-testid="wf-bom-warnings">
            {bom.warnings.map((w, i) => <div key={i} className="wf-list-row"><Icon name="Info" size={11} /> <span>{w}</span></div>)}
          </div>
        )}
        <div className="wf-toolbar wf-toolbar-wrap">
          <input
            className="wf-input"
            data-testid="wf-bom-search"
            placeholder={t('wf.bom.search')}
            value={p1.bomSearch}
            onChange={(e) => setBomSearch(e.target.value)}
          />
          <select className="wf-select" data-testid="wf-bom-category" value={p1.bomCategory} onChange={(e) => setBomCategory(e.target.value)}>
            <option value="">{t('wf.bom.categoryAll')}</option>
            {bom.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label className="wf-check">
            <input type="checkbox" data-testid="wf-bom-include-dnp" checked={p1.bomOptions.includeDnp} onChange={(e) => setBomOptions({ includeDnp: e.target.checked })} /> {t('wf.bom.includeDnp')}
          </label>
          <label className="wf-check">
            <input type="checkbox" data-testid="wf-bom-include-excluded" checked={p1.bomOptions.includeExcluded} onChange={(e) => setBomOptions({ includeExcluded: e.target.checked })} /> {t('wf.bom.includeExcluded')}
          </label>
          <button className="btn primary sm" data-testid="wf-bom-export" onClick={() => void exportCsv()} disabled={!p1DesktopAvailable() || !rows.length}>
            <Icon name="Download" size={12} /> {t('wf.bom.exportCsv')}
          </button>
        </div>
        <div className="wf-hint">{t('wf.bom.rowsNote')} {t('wf.bom.note')}</div>
        {p1.exportError && <div className="wf-note wf-note-err" role="alert" data-testid="wf-bom-error"><Icon name="AlertTriangle" size={12} /> {p1.exportError}</div>}
        {p1.lastBomExport && (
          <div className="wf-note wf-note-ok" data-testid="wf-bom-export-result">
            <Icon name="Check" size={12} /> {t('wf.bom.exported')}: <span className="mono">{p1.lastBomExport.path}</span> · {p1.lastBomExport.rows} {t('wf.bom.exportedRows')} · {fmtBytes(p1.lastBomExport.bytes)}
            {' · '}SHA-256: <span className="mono" data-testid="wf-bom-export-sha" title={p1.lastBomExport.sha256}>{p1.lastBomExport.sha256}</span>
          </div>
        )}
        <details className="wf-details" data-testid="wf-bom-columns">
          <summary>{t('wf.bom.columns')} ({p1.bomColumns.length}/{BOM_COLUMNS.length + 1})</summary>
          <div className="wf-colgrid">
            <label className="wf-check"><input type="checkbox" checked disabled /> Reference</label>
            {BOM_COLUMNS.map((c) => (
              <label key={c.key} className="wf-check">
                <input type="checkbox" data-testid={`wf-bom-col-${c.key}`} checked={selCols.includes(c.key)} onChange={() => toggleCol(c.key)} /> {c.label}
              </label>
            ))}
          </div>
        </details>
        <div className="wf-table-wrap">
          <table className="wf-table" data-testid="wf-bom-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Value</th>
                <th>Footprint</th>
                <th>Qty</th>
                <th>DNP</th>
                <th>Exclude</th>
                <th>Category</th>
                <th>Description</th>
                <th>Source</th>
                <th>{t('wf.data.col.issues')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key} data-testid={`wf-bom-row-${i}`} data-refs={r.refsLabel} data-dnp={r.dnp ? 'yes' : 'no'} data-excluded={r.excluded ? 'yes' : 'no'}>
                  <td className="mono"><strong>{r.refsLabel}</strong></td>
                  <td>{r.value || <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                  <td className="mono wf-cell-wrap">{r.footprint || <span className="wf-empty-field">{t('wf.common.none')}</span>}</td>
                  <td className="mono">{r.quantity}</td>
                  <td>{r.dnp ? <span className="wf-chip wf-chip-warn">DNP</span> : <span className="dim">no</span>}</td>
                  <td>{r.excluded ? <span className="wf-chip wf-chip-err">Excluded</span> : <span className="dim">no</span>}</td>
                  <td>{r.category}</td>
                  <td className="wf-cell-wrap">{r.description || <span className="dim">{t('wf.common.none')}</span>}</td>
                  <td className="mono">{r.sources.pcb ? 'PCB' : ''}{r.sources.pcb && r.sources.sch ? '+' : ''}{r.sources.sch ? 'SCH' : ''}</td>
                  <td>{r.missing.length ? r.missing.map((m) => <div key={m} className="wf-issue-line">{m}</div>) : <span className="dim">{t('wf.common.none')}</span>}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={10} className="wf-td-empty">{t('wf.bom.empty')}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="wf-subhead">
          <strong>{t('wf.bom.csvPreview')}</strong>
          <span className="dim mono">{rows.length} {t('wf.bom.exportedRows')} · {fmtBytes(new Blob([csv]).size)} · UTF-8 BOM · CRLF</span>
        </div>
        <pre className="wf-pre" data-testid="wf-bom-csv-preview">{preview}</pre>
      </section>
    </div>
  );
}

/* ================================ Checks tab =============================== */

function ChecksTab({ a, t }: { a: P1Analysis; t: TFn }) {
  const [sev, setSev] = useState<'all' | 'error' | 'warning' | 'info'>('all');
  const c = a.checks;
  const findings = c.findings.filter((f) => sev === 'all' || f.severity === sev);
  const shown = findings.slice(0, 120);

  return (
    <div className="wf-tab-body" data-testid="wf-checks">
      <SourceLine t={t} a={a} />
      <div className="wf-banner wf-banner-danger" data-testid="wf-checks-not-official" role="note">
        <Icon name="ShieldAlert" size={15} />
        <div>
          <strong>{t('wf.checks.title')}</strong> — {t('wf.checks.notOfficial')}
        </div>
      </div>
      <section className="wf-section">
        <div className="wf-caps" data-testid="wf-checks-summary">
          <StatCard label={t('wf.checks.errors')} value={c.errors} tone={c.errors ? 'err' : undefined} testid="wf-checks-errors" />
          <StatCard label={t('wf.checks.warnings')} value={c.warnings} tone={c.warnings ? 'warn' : undefined} testid="wf-checks-warnings" />
          <StatCard label={t('wf.checks.infos')} value={c.infos} />
          <StatCard label={t('wf.checks.rulesRun')} value={c.rulesRun} sub={`${t('wf.checks.skipped')} ${c.skipped.length}`} />
          <StatCard label={t('wf.checks.notCovered')} value={c.notCovered.length} />
        </div>
        <div className="wf-toolbar">
          <div className="wf-seg">
            {(['all', 'error', 'warning', 'info'] as const).map((s) => (
              <button key={s} className={`wf-seg-btn ${sev === s ? 'active' : ''}`} data-testid={`wf-checks-filter-${s}`} onClick={() => setSev(s)}>
                {s === 'all' ? t('wf.checks.filterAll') : s === 'error' ? t('wf.checks.filterError') : s === 'warning' ? t('wf.checks.filterWarning') : t('wf.checks.filterInfo')}
                {s !== 'all' && <span className="wf-seg-count">{c.findings.filter((f) => f.severity === s).length}</span>}
              </button>
            ))}
          </div>
          <span className="wf-toolbar-info dim">{t('wf.data.showing', { shown: shown.length, total: findings.length })}</span>
        </div>
        <div className="wf-findings" data-testid="wf-checks-findings">
          {shown.map((f, i) => (
            <div key={`${f.ruleId}-${i}`} className={`wf-finding sev-${f.severity}`} data-testid={`wf-check-finding-${i}`} data-rule={f.ruleId} data-severity={f.severity}>
              <div className="wf-finding-head">
                <span className={`wf-chip sev-chip-${f.severity}`}>{t(`wf.checks.filter${f.severity.charAt(0).toUpperCase()}${f.severity.slice(1)}`)}</span>
                <span className="mono wf-rule-id">{f.ruleId}</span>
                <span className="wf-finding-title">{f.ruleTitle}</span>
                {f.aggregate && <span className="wf-chip wf-chip-warn">+{f.count}</span>}
              </div>
              <div className="wf-finding-msg">{f.message}</div>
              {f.objects.length > 0 && (
                <div className="wf-finding-objs mono dim">
                  {f.objects.slice(0, 8).map((o, k) => (
                    <span key={k} className="wf-obj-chip">
                      {o.kind}{o.ref ? ` ${o.ref}` : ''}{o.net ? ` · ${o.net}` : ''}{o.layer ? ` · ${o.layer}` : ''}{o.detail ? ` · ${o.detail}` : ''}
                    </span>
                  ))}
                </div>
              )}
              <div className="wf-finding-basis dim">{t('wf.checks.basis')}: {f.basis}</div>
            </div>
          ))}
          {!shown.length && <div className="wf-note" data-testid="wf-checks-empty"><Icon name="Info" size={12} /> {t('wf.checks.empty')}</div>}
          {findings.length > shown.length && <div className="dim">+{findings.length - shown.length}…</div>}
        </div>
      </section>

      <div className="wf-two-col">
        <section className="wf-section">
          <h3 className="wf-h3"><Icon name="ShieldAlert" size={14} /> {t('wf.checks.notCovered')}</h3>
          <ul className="wf-ul" data-testid="wf-checks-not-covered">
            {c.notCovered.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </section>
        <section className="wf-section">
          <h3 className="wf-h3"><Icon name="Info" size={14} /> {t('wf.checks.unavailable')}</h3>
          <div className="wf-list" data-testid="wf-checks-unavailable">
            {c.unavailable.map((u, i) => <div key={i} className="wf-list-row"><Icon name="AlertTriangle" size={11} /> <span>{u}</span></div>)}
            {a.capabilities && (
              <div className="wf-list-row">
                <span className="mono">kicad-cli: {a.capabilities.kicad_cli.available ? `${a.capabilities.kicad_cli.path ?? ''} ${a.capabilities.kicad_cli.version ?? ''}` : 'not found'}</span>
              </div>
            )}
            {c.skipped.length > 0 && (
              <div className="wf-list-row">
                <span>{t('wf.checks.skippedList')}: {c.skipped.map((s) => `${s.ruleId}（${s.reason}）`).join('；')}</span>
              </div>
            )}
            {c.limits.map((l, i) => <div key={i} className="wf-list-row"><span>{l}</span></div>)}
          </div>
        </section>
      </div>

      <section className="wf-section">
        <details className="wf-details" data-testid="wf-checks-rules">
          <summary>{t('wf.checks.ruleCatalog')} ({c.rules.length})</summary>
          <div className="wf-table-wrap">
            <table className="wf-table">
              <thead><tr><th>{t('wf.checks.rule')}</th><th>{t('wf.data.col.status')}</th><th>{t('wf.checks.basis')}</th></tr></thead>
              <tbody>
                {c.rules.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.id}</td>
                    <td><span className={`wf-chip sev-chip-${r.severity}`}>{r.severity}</span> {r.title}</td>
                    <td className="dim">{r.basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  );
}

/* ================================ Export tab =============================== */

function ExportTab({ a, t }: { a: P1Analysis; t: TFn }) {
  const p1 = useP1State();
  const g = p1.gerber;
  const [selectedState, setSelectedState] = useState<string[] | null>(null);
  const [previewFile, setPreviewFile] = useState<string>('');
  const [busyExport, setBusyExport] = useState(false);
  const [allowOverwrite, setAllowOverwrite] = useState(false);

  useEffect(() => {
    const st = getP1State();
    if (a.pcb && !st.gerber && !st.exportBusy) void runExport(st.exportLayers);
  }, [a.projectId, a.pcb]);

  const layerIds = g?.layers.map((l) => l.layer) ?? [];
  // Derived selection: null means "all layers of the current export"; stale layers are dropped.
  const selected = selectedState === null ? layerIds : selectedState.filter((s) => layerIds.includes(s));
  const selectedPreview = g && previewFile && g.files.some((f) => f.name === previewFile)
    ? previewFile
    : (g?.files.find((f) => f.name.endsWith('.gbr'))?.name ?? g?.files[0]?.name ?? '');
  const dirty = !!g && selected.length !== layerIds.length;
  const toggleLayer = (layer: string) => {
    if (!g) return;
    setSelectedState(selected.includes(layer) ? selected.filter((x) => x !== layer) : [...selected, layer]);
  };
  const generate = async () => {
    await runExport(selected.length ? selected : null);
  };
  const exportToDir = async () => {
    setBusyExport(true);
    try {
      if (dirty || !g) await runExport(selected.length ? selected : null);
      const dir = await p1PickExportDir();
      if (!dir) return;
      await exportGerberTo(dir, undefined, allowOverwrite);
    } catch {
      /* store sets exportError */
    } finally {
      setBusyExport(false);
    }
  };
  const previewContent = g && selectedPreview ? g.files.find((f) => f.name === selectedPreview)?.content ?? '' : '';
  const previewText = previewContent ? previewContent.split(/\r?\n/).slice(0, 46).join('\n') : '';
  const caps = a.capabilities ?? p1.capabilities;
  const cli = caps?.kicad_cli;

  return (
    <div className="wf-tab-body" data-testid="wf-export">
      <SourceLine t={t} a={a} />
      <div className="wf-banner wf-banner-danger" data-testid="wf-export-not-certified" role="note">
        <Icon name="ShieldAlert" size={15} />
        <div><strong>{t('wf.export.title')}</strong> — {t('wf.export.notCertified')}</div>
      </div>
      {!a.pcb ? (
        <div className="wf-note wf-note-warn">{t('wf.export.notGenerated')}</div>
      ) : (
        <>
          <section className="wf-section">
            <h3 className="wf-h3"><Icon name="Info" size={14} /> {t('wf.export.capability')}</h3>
            <div className="wf-capgrid" data-testid="wf-export-capabilities">
              <div className="wf-capbox">
                <div className="wf-capbox-head"><strong>{t('wf.export.kicadCli')}</strong> <span className={`wf-chip ${cli?.available ? 'wf-chip-ok' : 'wf-chip-err'}`}>{cli?.available ? 'available' : 'unavailable'}</span></div>
                <div className="dim">{cli?.note ?? t('wf.source.officialUnavailable')}</div>
                <div className="mono dim">{cli?.path ?? 'kicad-cli: not found'}</div>
              </div>
              <div className="wf-capbox">
                <div className="wf-capbox-head"><strong>{t('wf.export.sdk')}</strong> <span className="wf-chip wf-chip-warn">parse only</span></div>
                <div className="dim">{caps?.kicad_webview.note ?? '—'}</div>
                <div className="mono dim">version {caps?.kicad_webview.version ?? '2.0.5'} · export_supported={String(caps?.kicad_webview.export_supported ?? false)} · gerber_parse_supported={String(caps?.kicad_webview.gerber_parse_supported ?? true)}</div>
              </div>
              <div className="wf-capbox">
                <div className="wf-capbox-head"><strong>{t('wf.export.openpcb')}</strong> <span className="wf-chip wf-chip-warn">preview only</span></div>
                <div className="dim">{t('wf.export.openpcbNote')}</div>
              </div>
            </div>
          </section>

          <section className="wf-section">
            <h3 className="wf-h3"><Icon name="Layers" size={14} /> {t('wf.export.layers')}</h3>
            <div className="wf-toolbar wf-toolbar-wrap">
              <div className="wf-colgrid" data-testid="wf-export-layer-list">
                {(g?.layers ?? []).map((l) => (
                  <label key={l.layer} className="wf-check">
                    <input
                      type="checkbox"
                      data-testid={`wf-export-layer-${safeId(l.layer)}`}
                      checked={selected.includes(l.layer)}
                      onChange={() => toggleLayer(l.layer)}
                    /> {l.layer} <span className="dim">({l.kind}{l.itemCount ? ` · ${l.itemCount}` : ''})</span>
                  </label>
                ))}
                {!g && <span className="dim"><span className="spinner" /> {t('wf.analyzing')}</span>}
              </div>
              <button className="btn sm" data-testid="wf-export-generate" onClick={() => void generate()} disabled={p1.exportBusy || !g}>
                <Icon name="RefreshCw" size={12} /> {t('wf.export.generate')}
              </button>
              <label className="wf-check" title={t('wf.export.overwriteHint')}>
                <input
                  type="checkbox"
                  data-testid="wf-export-allow-overwrite"
                  checked={allowOverwrite}
                  onChange={(e) => setAllowOverwrite(e.target.checked)}
                /> {t('wf.export.allowOverwrite')}
              </label>
              <button className="btn primary sm" data-testid="wf-export-dir-btn" onClick={() => void exportToDir()} disabled={p1.exportBusy || busyExport || !g || !p1DesktopAvailable()}>
                <Icon name="FileDown" size={12} /> {t('wf.export.exportDir')}
              </button>
            </div>
            <div className="wf-hint">{t('wf.export.conflictHint')}</div>
            {p1.exportError && <div className="wf-note wf-note-err" role="alert" data-testid="wf-export-error"><Icon name="AlertTriangle" size={12} /> {p1.exportError}</div>}
            {p1.lastExport && (
              <div className="wf-note wf-note-ok" data-testid="wf-export-result">
                <Icon name="Check" size={12} /> {t('wf.export.exportedTo')}: <span className="mono">{p1.lastExport.dir}</span> · {p1.lastExport.files.length} {t('wf.export.exportedFiles')}
                {p1.lastExport.overwrite ? ` · ${t('wf.export.overwritten')}` : ''} · {t('wf.export.shaManifest')}: <span className="mono">{p1.lastExport.manifest ?? 'SHA256SUMS.txt'}</span>
              </div>
            )}
            {p1.lastExport && (
              <details className="wf-details" data-testid="wf-export-checksums" open>
                <summary>{t('wf.export.shaTitle')} ({p1.lastExport.files.length})</summary>
                <div className="wf-table-wrap wf-maxh">
                  <table className="wf-table">
                    <thead><tr><th>{t('wf.export.manifest')}</th><th>Bytes</th><th>SHA-256</th></tr></thead>
                    <tbody>
                      {p1.lastExport.files.map((f) => (
                        <tr key={f.name} data-testid={`wf-export-checksum-${safeId(f.name)}`}>
                          <td className="mono">{f.name}</td>
                          <td className="mono">{f.bytes}</td>
                          <td className="mono" title={f.sha256}>{f.sha256}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </section>

          {g && (
            <>
              <section className="wf-section">
                <div className="wf-caps" data-testid="wf-export-stats">
                  <Cap label={t('wf.export.layersCount')} value={g.stats.copperLayers} sub={g.layers.filter((l) => l.kind === 'copper').map((l) => l.layer).join(', ')} />
                  <Cap label={t('wf.export.pads')} value={g.stats.pads} sub={`${t('wf.cap.footprints')} ${g.stats.footprints}`} />
                  <Cap label={t('wf.export.tracks')} value={g.stats.tracks} sub={`${t('wf.export.vias')} ${g.stats.vias}`} />
                  <Cap label={t('wf.export.zones')} value={g.stats.zones} />
                  <Cap label={t('wf.export.outline')} value={g.stats.outlineBBox ? `${(g.stats.outlineBBox.x2 - g.stats.outlineBBox.x1).toFixed(1)} × ${(g.stats.outlineBBox.y2 - g.stats.outlineBBox.y1).toFixed(1)} mm` : '—'} sub={g.stats.outlineBBox ? `x ${g.stats.outlineBBox.x1}–${g.stats.outlineBBox.x2}, y ${g.stats.outlineBBox.y1}–${g.stats.outlineBBox.y2}` : ''} />
                  <Cap label={t('wf.export.drills')} value={`PTH ${g.drills.pthHits}`} sub={`NPTH ${g.drills.npthHits} · tools PTH ${g.drills.pthTools.length} / NPTH ${g.drills.npthTools.length}`} />
                </div>
                <div className="wf-drill-row dim mono" data-testid="wf-export-drills">
                  {t('wf.export.pth')}: {g.drills.pthTools.map((x) => `Ø${x.diameter}×${x.hits}`).join(' ') || '—'} · {t('wf.export.npth')}: {g.drills.npthTools.map((x) => `Ø${x.diameter}×${x.hits}`).join(' ') || '—'}
                </div>
              </section>

              <div className="wf-two-col">
                <section className="wf-section">
                  <h3 className="wf-h3"><Icon name="FileCheck" size={14} /> {t('wf.export.validation')} <span className={`wf-chip ${g.validation.ok ? 'wf-chip-ok' : 'wf-chip-err'}`} data-testid="wf-export-validation-state">{g.validation.ok ? t('wf.export.ok') : t('wf.export.fail')}</span></h3>
                  <div className="wf-list" data-testid="wf-export-validation">
                    {g.validation.checks.map((c, i) => (
                      <div key={i} className="wf-list-row">
                        <span className={c.ok ? 'wf-ok-ico' : 'wf-err-ico'}><Icon name={c.ok ? 'Check' : 'AlertTriangle'} size={12} /></span>
                        <span><strong>{c.name}</strong> — {c.detail}</span>
                      </div>
                    ))}
                    {g.validation.issues.map((x, i) => <div key={`i${i}`} className="wf-list-row wf-err-text"><Icon name="AlertTriangle" size={11} /> {x}</div>)}
                  </div>
                </section>
                <section className="wf-section">
                  <h3 className="wf-h3"><Icon name="Download" size={14} /> {t('wf.export.files')} <span className="dim">({g.files.length})</span></h3>
                  <div className="wf-table-wrap wf-maxh">
                    <table className="wf-table" data-testid="wf-export-files">
                      <thead><tr><th>{t('wf.export.manifest')}</th><th>Kind</th><th>Layer</th><th>Bytes</th></tr></thead>
                      <tbody>
                        {g.files.map((f) => (
                          <tr key={f.name} data-testid={`wf-export-file-${safeId(f.name)}`}>
                            <td className="mono">{f.name}</td>
                            <td>{f.kind}</td>
                            <td className="mono">{f.layer ?? '—'}</td>
                            <td className="mono">{f.bytes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              <section className="wf-section">
                <h3 className="wf-h3"><Icon name="FileText" size={14} /> {t('wf.export.preview')}</h3>
                <div className="wf-toolbar">
                  <select className="wf-select" data-testid="wf-export-preview-select" value={selectedPreview} onChange={(e) => setPreviewFile(e.target.value)}>
                    {g.files.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
                  </select>
                  <span className="dim mono">{g.notice}</span>
                </div>
                <pre className="wf-pre" data-testid="wf-export-preview">{previewText}</pre>
              </section>

              <section className="wf-section">
                <h3 className="wf-h3"><Icon name="AlertTriangle" size={14} /> {t('wf.export.warnings')} ({g.warnings.length})</h3>
                <div className="wf-list" data-testid="wf-export-warnings">
                  {g.warnings.map((w, i) => <div key={i} className="wf-list-row"><Icon name="Info" size={11} /> <span>{w}</span></div>)}
                  {g.warnings.length === 0 && <div className="dim">{t('wf.common.none')}</div>}
                </div>
                <div className="wf-subhead"><strong>{t('wf.export.limitTitle')}</strong></div>
                <ul className="wf-ul">
                  <li>{t('wf.export.limit1')}</li>
                  <li>{t('wf.export.limit2')}</li>
                  <li>{t('wf.export.limit3')}</li>
                  <li>{t('wf.export.limit4')}</li>
                  <li>{t('wf.export.limit5')}</li>
                </ul>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ================================= TX tab ================================== */

type UiKind = TxOpKind | 'sync_value';

function txStateLabel(t: TFn, state: string): string {
  return t(`wf.tx.state.${state}`);
}

function schFileForRef(a: P1Analysis, ref: string): string | null {
  for (const [file, sch] of a.schematics) {
    if (sch.symbols.some((s) => s.ref === ref && !s.ref.startsWith('#'))) return file;
  }
  return a.schematicRoot;
}

function TxTab({ a, t }: { a: P1Analysis; t: TFn }) {
  const p1 = useP1State();
  const k = useKicadState();
  const project = k.project;
  const ws = p1.workspace;
  const isCopy = !!(ws && project && project.root.replace(/\\/g, '/').toLowerCase() === ws.root.replace(/\\/g, '/').toLowerCase());
  const comps = useMemo(() => a.mapping.components.filter((c) => !c.ref.startsWith('(')), [a]);
  const [kind, setKind] = useState<UiKind>('sync_value');
  const [refState, setRefState] = useState('');
  const [property, setProperty] = useState('Value');
  const [value, setValue] = useState('2.2K');
  const [fileOverride, setFileOverride] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  // Derived reference: falls back to R1 / first component when the previous project's ref is absent.
  const ref = comps.some((c) => c.ref === refState)
    ? refState
    : (comps.find((c) => c.ref === 'R1')?.ref ?? comps[0]?.ref ?? '');

  const isProp = kind === 'pcb_set_property' || kind === 'sch_set_property' || kind === 'sync_value';
  const isFlag = kind === 'sch_set_dnp' || kind === 'sch_set_in_bom';
  const pcbFile = a.pcbFile ?? '';
  const schFile = ref ? schFileForRef(a, ref) ?? '' : a.schematicRoot ?? '';
  const defaultFile = kind === 'pcb_set_property' || kind === 'sync_value' ? pcbFile : schFile;
  const fileOptions = useMemo(() => {
    if (kind === 'pcb_set_property' || kind === 'sync_value') {
      return [pcbFile, ...(schFile && schFile !== pcbFile ? [schFile] : [])].filter(Boolean);
    }
    return a.sheetFiles;
  }, [kind, pcbFile, schFile, a.sheetFiles]);
  const file = fileOverride && fileOptions.includes(fileOverride) ? fileOverride : defaultFile;

  // `planned` = intentional uncommitted preview (no file writes); only these states indicate a
  // possible interruption/partial write and require recovery.
  const incomplete = p1.txRecords.filter((r) => ['committing', 'undoing', 'failed'].includes(r.state));

  const doCreateWorkspace = async () => {
    const w = await createWorkspace();
    if (w) await openWorkspaceCopy();
  };

  const doPlan = async () => {
    if (!ref || !value) return;
    let ops: TxOperation[];
    if (kind === 'sync_value') {
      if (!pcbFile || !schFile) return;
      ops = [
        { kind: 'pcb_set_property', file: pcbFile, reference: ref, property: 'Value', value },
        { kind: 'sch_set_property', file: schFile, reference: ref, property: 'Value', value },
      ];
    } else if (kind === 'pcb_set_property' || kind === 'sch_set_property') {
      if (!file || !property) return;
      ops = [{ kind, file, reference: ref, property, value }];
    } else {
      if (!file) return;
      ops = [{ kind, file, reference: ref, property: null, value }];
    }
    await planOperation(ops);
  };

  const plan = p1.txPlan;

  return (
    <div className="wf-tab-body" data-testid="wf-tx">
      <SourceLine t={t} a={a} />
      <div className="wf-banner wf-banner-info" data-testid="wf-tx-policy">
        <Icon name="Lock" size={14} />
        <div>
          <strong>{t('wf.tx.title')}</strong> — {t('wf.tx.originalReadOnly')}
          <div className="dim">{t('wf.tx.aiNote')} {t('wf.tx.historyNote')}</div>
        </div>
      </div>

      <section className="wf-section">
        <h3 className="wf-h3"><Icon name="FolderOpen" size={14} /> {t('wf.tx.workspace')}</h3>
        {!ws ? (
          <div className="wf-ws-empty" data-testid="wf-tx-no-workspace">
            <div>{t('wf.tx.needWorkspace')}</div>
            <div className="wf-toolbar">
              <button className="btn primary sm" data-testid="wf-tx-create" onClick={() => void doCreateWorkspace()} disabled={p1.txBusy || !p1DesktopAvailable()}>
                <Icon name="FolderPlus" size={12} /> {t('wf.tx.createWorkspace')}
              </button>
              {!p1DesktopAvailable() && <span className="dim">desktop only</span>}
            </div>
          </div>
        ) : (
          <div className="wf-ws-card" data-testid="wf-tx-workspace">
            <div className="wf-ws-row"><span className="wf-kv-key">{t('wf.tx.workspace')}</span><span className="mono">{ws.workspace_id}</span><span className={`wf-chip ${isCopy ? 'wf-chip-ok' : 'wf-chip-warn'}`} data-testid="wf-tx-copy-active">{isCopy ? t('wf.tx.copyActive') : t('wf.tx.copyNotActive')}</span></div>
            <div className="wf-ws-row"><span className="wf-kv-key">{t('wf.tx.workspaceRoot')}</span><span className="mono wf-path">{ws.root}</span></div>
            <div className="wf-ws-row"><span className="wf-kv-key">{t('wf.tx.source')}</span><span className="mono wf-path">{ws.source_root}</span></div>
            <div className="wf-ws-row"><span className="wf-kv-key">{t('wf.tx.snapshotCount')}</span><span className="mono">{ws.file_count}</span><span className="dim">{fmtBytes(ws.total_bytes)} · {new Date(ws.created_at).toLocaleString()}</span></div>
            <div className="wf-toolbar">
              {!isCopy && (
                <button className="btn primary sm" data-testid="wf-tx-open-copy" onClick={() => void openWorkspaceCopy()} disabled={p1.txBusy}>
                  <Icon name="FolderOpen" size={12} /> {t('wf.tx.openCopy')}
                </button>
              )}
              <button className="btn sm" data-testid="wf-tx-refresh" onClick={() => void refreshTx()} disabled={p1.txBusy}>
                <Icon name="RefreshCw" size={12} /> {t('wf.tx.refresh')}
              </button>
              <button className="btn sm" data-testid="wf-tx-clear" onClick={() => clearWorkspaceSelection()} disabled={p1.txBusy}>
                {t('wf.tx.clearSelection')}
              </button>
            </div>
          </div>
        )}

        {p1.workspaces.length > 0 && (
          <details className="wf-details" data-testid="wf-tx-workspaces">
            <summary>{t('wf.tx.existing')} ({p1.workspaces.length})</summary>
            <div className="wf-list">
              {p1.workspaces.map((w) => (
                <div key={w.workspace_id} className="wf-list-row" data-testid={`wf-tx-ws-${w.workspace_id}`}>
                  <span className="mono">{w.workspace_id}</span>
                  <span className="dim mono wf-path">{w.source_root}</span>
                  <button
                    className="btn sm"
                    onClick={async () => {
                      await selectWorkspace(w.workspace_id);
                      await openWorkspaceCopy();
                    }}
                  >
                    {t('wf.tx.use')}
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {ws && (
        <>
          {incomplete.length > 0 && (
            <div className="wf-banner wf-banner-danger" data-testid="wf-tx-incomplete" role="alert">
              <Icon name="AlertTriangle" size={15} />
              <div style={{ flex: 1 }}>
                <strong>{t('wf.tx.recoveryHint')}</strong>
                <div className="mono">{incomplete.map((r) => `${r.tx_id} [${r.state}]`).join(' · ')}</div>
              </div>
              <button className="btn primary sm" data-testid="wf-tx-recover" onClick={() => void recoverWorkspace()} disabled={p1.txBusy}>
                <Icon name="RotateCw" size={12} /> {t('wf.tx.recover')}
              </button>
            </div>
          )}
          {p1.txRecovery && p1.txRecovery.recovered.length > 0 && (
            <div className="wf-note wf-note-ok" data-testid="wf-tx-recovery-result">
              <Icon name="Check" size={12} /> {p1.txRecovery.recovered.map((r) => `${r.tx_id}: ${r.ok ? 'restored' : 'FAILED'} (${r.files_restored.join(', ') || '—'}) ${r.note}`).join(' · ')}
            </div>
          )}
          {incomplete.length === 0 && p1.txRecovery && (
            <div className="wf-note wf-note-ok" data-testid="wf-tx-no-incomplete"><Icon name="Check" size={12} /> {t('wf.tx.noIncomplete')}</div>
          )}
          {p1.txRecovery && (p1.txRecovery.warnings?.length ?? 0) > 0 && (
            <div className="wf-note wf-note-warn" data-testid="wf-tx-recovery-warnings" role="alert">
              <Icon name="AlertTriangle" size={12} />
              <div>
                <strong>{t('wf.tx.recoveryWarnings')} ({p1.txRecovery.warnings!.length})</strong>
                {p1.txRecovery.warnings!.map((w, i) => <div key={i} className="mono">{w}</div>)}
                <div>{t('wf.tx.recoveryWarningsHint')}</div>
              </div>
            </div>
          )}

          <section className="wf-section">
            <h3 className="wf-h3"><Icon name="PenLine" size={14} /> {t('wf.tx.newOp')}</h3>
            <div className="wf-form-grid">
              <label>
                <span className="wf-label">{t('wf.tx.opKind')}</span>
                <select className="wf-select" data-testid="wf-tx-kind" value={kind} onChange={(e) => { setKind(e.target.value as UiKind); setFileOverride(null); }}>
                  <option value="sync_value">{t('wf.tx.op.sync_value')}</option>
                  <option value="pcb_set_property">{t('wf.tx.op.pcb_set_property')}</option>
                  <option value="sch_set_property">{t('wf.tx.op.sch_set_property')}</option>
                  <option value="sch_set_dnp">{t('wf.tx.op.sch_set_dnp')}</option>
                  <option value="sch_set_in_bom">{t('wf.tx.op.sch_set_in_bom')}</option>
                </select>
              </label>
              <label>
                <span className="wf-label">{t('wf.tx.opRef')}</span>
                <select className="wf-select" data-testid="wf-tx-ref" value={ref} onChange={(e) => { setRefState(e.target.value); setFileOverride(null); }}>
                  {comps.map((c) => <option key={c.ref} value={c.ref}>{c.ref} — {c.value || '—'}</option>)}
                </select>
              </label>
              {kind === 'sync_value' ? (
                <label>
                  <span className="wf-label">{t('wf.tx.opFile')}</span>
                  <div className="wf-file-pair mono dim" data-testid="wf-tx-sync-files">{pcbFile} + {schFile}</div>
                  <span className="wf-hint">{t('wf.tx.syncHint')}</span>
                </label>
              ) : (
                <label>
                  <span className="wf-label">{t('wf.tx.opFile')}</span>
                  <select className="wf-select" data-testid="wf-tx-file" value={file} onChange={(e) => setFileOverride(e.target.value)}>
                    {fileOptions.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              )}
              {isProp && kind !== 'sync_value' && (
                <label>
                  <span className="wf-label">{t('wf.tx.opProperty')}</span>
                  <input className="wf-input" data-testid="wf-tx-property" value={property} onChange={(e) => setProperty(e.target.value)} placeholder="Value / Footprint / Description" />
                </label>
              )}
              <label>
                <span className="wf-label">{t('wf.tx.opValue')}</span>
                {isFlag ? (
                  <select className="wf-select" data-testid="wf-tx-value" value={value} onChange={(e) => setValue(e.target.value)}>
                    <option value="yes">yes</option>
                    <option value="no">no</option>
                  </select>
                ) : (
                  <input className="wf-input" data-testid="wf-tx-value" value={value} onChange={(e) => setValue(e.target.value)} placeholder="new value" />
                )}
              </label>
            </div>
            <div className="wf-toolbar">
              <button className="btn primary sm" data-testid="wf-tx-plan-btn" onClick={() => void doPlan()} disabled={p1.txBusy || !ref || (isProp && !value) || (kind === 'sync_value' && (!pcbFile || !schFile))}>
                <Icon name="GitCompareArrows" size={12} /> {t('wf.tx.plan')}
              </button>
              {kind === 'sch_set_dnp' || kind === 'sch_set_in_bom' ? (
                <button className="btn sm" data-testid="wf-tx-set-flag-value" onClick={() => setValue(value === 'yes' ? 'no' : 'yes')}>{value === 'yes' ? '→ no' : '→ yes'}</button>
              ) : null}
              <span className="dim">{t('wf.tx.dirtyHint')}</span>
            </div>
            <div className="wf-hint">{t('wf.tx.simNote')}</div>
            {p1.txError && <div className="wf-note wf-note-err" role="alert" data-testid="wf-tx-error"><Icon name="AlertTriangle" size={12} /> {p1.txError}</div>}
            {p1.txNotice && <div className="wf-note wf-note-ok" role="status" data-testid="wf-tx-notice"><Icon name="Info" size={12} /> {p1.txNotice}</div>}
          </section>

          {plan && (
            <section className="wf-section wf-plan" data-testid="wf-tx-plan">
              <h3 className="wf-h3"><Icon name="GitCompareArrows" size={14} /> {t('wf.tx.planTitle')} <span className="mono dim">{plan.tx_id}</span></h3>
              <div className="wf-plan-summary">{plan.summary}</div>
              {plan.files.map((f) => (
                <div key={f.file} className="wf-plan-file" data-testid={`wf-tx-plan-file-${safeId(f.file)}`}>
                  <div className="wf-plan-file-head">
                    <strong className="mono">{f.file}</strong>
                    <span className="dim mono">{f.bytes_before} → {f.bytes_after} {t('wf.tx.bytes')}</span>
                  </div>
                  <div className="wf-hash-row"><span className="wf-kv-key">{t('wf.tx.before')}</span><span className="mono" data-testid={`wf-tx-sha-before-${safeId(f.file)}`} title={f.sha256_before}>{shortHash(f.sha256_before)}</span></div>
                  <div className="wf-hash-row"><span className="wf-kv-key">{t('wf.tx.after')}</span><span className="mono" data-testid={`wf-tx-sha-after-${safeId(f.file)}`} title={f.sha256_after}>{shortHash(f.sha256_after)}</span></div>
                  <pre className="wf-pre wf-diff" data-testid={`wf-tx-diff-${safeId(f.file)}`}>{f.diff}</pre>
                </div>
              ))}
              <div className="wf-toolbar">
                <button className="btn primary sm" data-testid="wf-tx-commit" onClick={() => void commitPlan()} disabled={p1.txBusy}>
                  <Icon name="Check" size={12} /> {t('wf.tx.commit')}
                </button>
                <button className="btn sm" data-testid="wf-tx-cancel" onClick={() => void cancelPlan()} disabled={p1.txBusy}>
                  <Icon name="X" size={12} /> {t('wf.tx.cancel')}
                </button>
                {p1.txBusy && <span className="spinner" />}
              </div>
            </section>
          )}

          <section className="wf-section">
            <h3 className="wf-h3"><Icon name="History" size={14} /> {t('wf.tx.records')} <span className="dim">({p1.txRecords.length})</span></h3>
            {p1.txRecords.length === 0 ? (
              <div className="wf-note" data-testid="wf-tx-empty">{t('wf.tx.empty')}</div>
            ) : (
              <div className="wf-tx-records" data-testid="wf-tx-records">
                {p1.txRecords.map((r, i) => (
                  <div key={r.tx_id} className={`wf-tx-record state-${r.state}`} data-testid={`wf-tx-record-${i}`} data-state={r.state} data-txid={r.tx_id}>
                    <div className="wf-tx-record-head">
                      <span className={`wf-chip wf-state-${r.state}`}>{txStateLabel(t, r.state)}</span>
                      <span className="mono">{r.tx_id}</span>
                      <span className="dim">{new Date(r.updated_at || r.created_at).toLocaleString()}</span>
                      <span className="dim mono">{t('wf.tx.undoCount')}: {r.undo_count}/{r.redo_count}</span>
                      <span style={{ marginLeft: 'auto' }} />
                      {r.state === 'committed' && (
                        <button className="btn sm" data-testid={`wf-tx-undo-${i}`} onClick={() => void undoTx(r.tx_id)} disabled={p1.txBusy}>
                          <Icon name="Undo2" size={12} /> {t('wf.tx.undo')}
                        </button>
                      )}
                      {r.state === 'undone' && (
                        <button className="btn sm" data-testid={`wf-tx-redo-${i}`} onClick={() => void redoTx(r.tx_id)} disabled={p1.txBusy}>
                          <Icon name="Redo2" size={12} /> {t('wf.tx.redo')}
                        </button>
                      )}
                      {r.state === 'planned' && (
                        <button className="btn sm" data-testid={`wf-tx-cancel-record-${i}`} onClick={() => void cancelTxRecord(r.tx_id)} disabled={p1.txBusy}>
                          <Icon name="X" size={12} /> {t('wf.tx.cancel')}
                        </button>
                      )}
                      <button className="btn sm" data-testid={`wf-tx-toggle-${i}`} onClick={() => setExpanded(expanded === r.tx_id ? null : r.tx_id)}>
                        {t('wf.tx.diff')}
                      </button>
                    </div>
                    <div className="wf-tx-ops dim">
                      {r.operations.map((o, k) => (
                        <span key={k} className="wf-obj-chip mono">{o.kind} · {o.reference}{o.property ? ` · ${o.property}` : ''} → {o.value}</span>
                      ))}
                    </div>
                    <div className="wf-tx-meta dim">
                      {r.files.map((f) => (
                        <span key={f.file} className="mono">{f.file} · {shortHash(f.sha256_before)} → {shortHash(f.sha256_after)}</span>
                      ))}
                      {r.recovered && <span className="wf-chip wf-chip-warn">{t('wf.tx.recoveredFrom')}</span>}
                      {r.error && <span className="wf-err-text">{r.error}</span>}
                    </div>
                    {(expanded === r.tx_id || r.state === 'committing' || r.state === 'failed') && r.files.map((f) => (
                      <pre key={f.file} className="wf-pre wf-diff" data-testid={`wf-tx-record-diff-${i}-${safeId(f.file)}`}>{f.diff}</pre>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/* ================================== page =================================== */

const TABS: Array<{ id: WorkflowTab; icon: string; testid: string }> = [
  { id: 'data', icon: 'ListTree', testid: 'wf-tab-data' },
  { id: 'bom', icon: 'FileSpreadsheet', testid: 'wf-tab-bom' },
  { id: 'checks', icon: 'ShieldCheck', testid: 'wf-tab-checks' },
  { id: 'export', icon: 'FileDown', testid: 'wf-tab-export' },
  { id: 'tx', icon: 'GitCompareArrows', testid: 'wf-tab-tx' },
];

export function WorkflowPage() {
  const { t } = useT();
  const k = useKicadState();
  const p1 = useP1State();
  const project = k.project;

  useEffect(() => {
    void initP1();
  }, []);

  useEffect(() => {
    const st = getP1State();
    if (project) {
      if (st.analysisFor !== project.projectId || !st.analysis) void ensureAnalysis();
    } else if (st.analysis || st.phase !== 'idle') {
      void ensureAnalysis();
    }
  }, [project?.projectId]);

  // Auto-refresh transaction history when entering the transactions tab.
  useEffect(() => {
    if (p1.tab === 'tx' && p1.workspace) void refreshTx();
  }, [p1.tab]);

  const onOpenProject = () => {
    if (!p1DesktopAvailable()) {
      void openViaDialog('project');
      return;
    }
    void openViaDialog('project');
  };

  return (
    <div className="wf-page" data-testid="wf-page">
      <header className="wf-head">
        <div className="wf-head-left">
          <span className="wf-head-ico"><Icon name="Workflow" size={18} /></span>
          <div>
            <div className="wf-title-row">
              <h2>{t('wf.title')}</h2>
              <span className="badge demo">P1-001</span>
              {project && <span className="wf-proj-chip" data-testid="wf-project"><Icon name="FolderOpen" size={12} /> {project.name} <span className="dim mono">{project.root}</span></span>}
            </div>
            <div className="wf-subtitle dim">{t('wf.subtitle')}</div>
          </div>
        </div>
        <div className="wf-head-actions">
          <button className="btn sm" data-testid="wf-open-project" onClick={onOpenProject}>
            <Icon name="FolderOpen" size={13} /> {t('wf.openProject')}
          </button>
          <button className="btn sm" data-testid="wf-reanalyze" onClick={() => void ensureAnalysis(true)} disabled={!project || p1.phase === 'analyzing'}>
            <Icon name="RefreshCw" size={13} /> {t('wf.reanalyze')}
          </button>
        </div>
      </header>

      {!project ? (
        <div className="wf-empty" data-testid="wf-empty">
          <span className="wf-empty-ico"><Icon name="FolderOpen" size={26} /></span>
          <div className="wf-empty-title">{t('wf.noProject')}</div>
          <div className="wf-empty-hint">{t('wf.noProjectHint')}</div>
          <div className="wf-toolbar">
            <button className="btn primary sm" data-testid="wf-empty-open" onClick={onOpenProject}>
              <Icon name="FolderOpen" size={13} /> {t('wf.openProject')}
            </button>
            <button className="btn sm" onClick={() => useStore.getState().openDocument('kicadview')}>
              <Icon name="Scan" size={13} /> {t('local.title')}
            </button>
          </div>
          <div className="wf-empty-badges">
            <SrcBadge kind="openpcb" label={t('wf.source.parsed')} />
            <SrcBadge kind="checks" label={t('wf.source.checks')} />
            <SrcBadge kind="noofficial" label={t('wf.source.officialUnavailable')} />
          </div>
        </div>
      ) : (
        <>
          <nav className="wf-tabs" role="tablist" aria-label="Workflow sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={p1.tab === tab.id}
                className={`wf-tab ${p1.tab === tab.id ? 'active' : ''}`}
                data-testid={tab.testid}
                onClick={() => setTab(tab.id)}
              >
                <Icon name={tab.icon} size={14} /> {t(`wf.tab.${tab.id}`)}
                {tab.id === 'checks' && (p1.analysis?.checks.errors || p1.analysis?.checks.warnings) ? (
                  <span className={`wf-tab-badge ${p1.analysis!.checks.errors ? 'err' : 'warn'}`}>{p1.analysis!.checks.errors + p1.analysis!.checks.warnings}</span>
                ) : null}
              </button>
            ))}
            <span className="wf-tabs-spacer" />
            <span className="wf-tab-meta dim">{t('wf.localReadOnly')}</span>
          </nav>

          {p1.phase === 'analyzing' && !p1.analysis && (
            <div className="wf-analyzing" data-testid="wf-analyzing"><span className="spinner" /> {t('wf.analyzing')}</div>
          )}
          {p1.phase === 'error' && (
            <div className="wf-note wf-note-err" role="alert" data-testid="wf-error"><Icon name="AlertTriangle" size={12} /> {p1.error ?? 'analysis failed'}</div>
          )}

          {p1.analysis && p1.analysisFor === project.projectId && (
            <>
              {p1.tab === 'data' && <DataTab a={p1.analysis} t={t} />}
              {p1.tab === 'bom' && <BomTab a={p1.analysis} t={t} />}
              {p1.tab === 'checks' && <ChecksTab a={p1.analysis} t={t} />}
              {p1.tab === 'export' && <ExportTab a={p1.analysis} t={t} />}
              {p1.tab === 'tx' && <TxTab a={p1.analysis} t={t} />}
            </>
          )}
          {p1.analysis && p1.analysisFor !== project.projectId && p1.phase !== 'analyzing' && (
            <div className="wf-analyzing"><span className="spinner" /> {t('wf.analyzing')}</div>
          )}
        </>
      )}
    </div>
  );
}

// Keep a reference so tree-shaken helpers stay available to tests that import them directly.
export const __workflowHelpers = { safeJobName, bomToCsv, openWorkflow };
