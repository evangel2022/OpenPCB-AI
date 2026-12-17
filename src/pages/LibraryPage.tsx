// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, EmptyState, SectionCard } from '../app/ui';
import { ComponentLibraryService } from '../core/services/mockServices';
import { symbolDefinitions, footprintDefs } from '../core/data/mockLibrary';
import type { LibraryComponent } from '../core/model/entities';

const CATEGORIES: Array<{ id: string; key: string }> = [
  { id: 'all', key: 'library.allCategories' },
  { id: 'resistor', key: 'library.categories.resistor' },
  { id: 'capacitor', key: 'library.categories.capacitor' },
  { id: 'inductor', key: 'library.categories.inductor' },
  { id: 'mosfet', key: 'library.categories.mosfet' },
  { id: 'diode', key: 'library.categories.diode' },
  { id: 'ic', key: 'library.categories.ic' },
  { id: 'connector', key: 'library.categories.connector' },
];

/* Symbol preview drawn with SVG (viewBox in mm units; symbol coords are nm). */
function SymbolPreview({ symbolId }: { symbolId: string }) {
  const sym = symbolDefinitions.find((s) => s.id === symbolId);
  if (!sym) return <div className="empty-state">{'—'}</div>;
  const factor = 1 / 1_000_000;
  const pins = sym.pins;
  const extent = (v: number): number => v * factor;
  // Derive a stable viewBox from the actual symbol geometry so every symbol is framed nicely.
  let minX = -9, maxX = 9, minY = -9, maxY = 9;
  for (const sh of sym.shapes) {
    if (sh.kind === 'rect') { minX = Math.min(minX, extent(sh.x)); maxX = Math.max(maxX, extent(sh.x + sh.w)); minY = Math.min(minY, extent(sh.y)); maxY = Math.max(maxY, extent(sh.y + sh.h)); }
    else if (sh.kind === 'polyline') { for (const p of sh.points) { minX = Math.min(minX, extent(p.x)); maxX = Math.max(maxX, extent(p.x)); minY = Math.min(minY, extent(p.y)); maxY = Math.max(maxY, extent(p.y)); } }
    else if (sh.kind === 'circle' || sh.kind === 'arc') { minX = Math.min(minX, extent(sh.x - sh.r)); maxX = Math.max(maxX, extent(sh.x + sh.r)); minY = Math.min(minY, extent(sh.y - sh.r)); maxY = Math.max(maxY, extent(sh.y + sh.r)); }
  }
  for (const p of pins) {
    const len = extent(p.length);
    let dx = 0, dy = 0;
    if (p.orientation === 'left') dx = -len; else if (p.orientation === 'right') dx = len; else if (p.orientation === 'top') dy = -len; else dy = len;
    minX = Math.min(minX, extent(p.x), extent(p.x) + dx); maxX = Math.max(maxX, extent(p.x), extent(p.x) + dx);
    minY = Math.min(minY, extent(p.y), extent(p.y) + dy); maxY = Math.max(maxY, extent(p.y), extent(p.y) + dy);
  }
  const pad = 2.5;
  const vbW = maxX - minX + pad * 2;
  const vbH = maxY - minY + pad * 2;
  const vb = `${minX - pad} ${minY - pad} ${vbW} ${vbH}`;
  return (
    <svg viewBox={vb} style={{ width: '100%', height: 170, background: 'var(--canvas-bg)', borderRadius: 5, display: 'block' }}>
      <defs>
        <pattern id="symgrid" width="2" height="2" patternUnits="userSpaceOnUse">
          <path d="M 2 0 L 0 0 0 2" fill="none" stroke="rgba(120,140,160,0.12)" strokeWidth="0.08" />
        </pattern>
      </defs>
      <rect x={minX - 30} y={minY - 30} width={vbW + 60} height={vbH + 60} fill="url(#symgrid)" />
      {sym.shapes.map((sh, i) => {
        if (sh.kind === 'rect') {
          return <rect key={i} x={extent(sh.x)} y={extent(sh.y)} width={extent(sh.w)} height={extent(sh.h)} fill={sh.fill ? 'rgba(242,210,122,0.18)' : 'rgba(242,210,122,0.06)'} stroke="#f2d27a" strokeWidth="0.3" />;
        }
        if (sh.kind === 'polyline') {
          return <polyline key={i} points={sh.points.map((p) => `${extent(p.x)},${extent(p.y)}`).join(' ')} fill={sh.fill ? 'rgba(242,210,122,0.2)' : 'none'} stroke="#f2d27a" strokeWidth="0.3" strokeLinejoin="round" strokeLinecap="round" />;
        }
        if (sh.kind === 'circle') {
          return <circle key={i} cx={extent(sh.x)} cy={extent(sh.y)} r={extent(sh.r)} fill={sh.fill ? 'rgba(242,210,122,0.2)' : 'none'} stroke="#f2d27a" strokeWidth="0.3" />;
        }
        if (sh.kind === 'arc') {
          const cx = extent(sh.x);
          const cy = extent(sh.y);
          const r = extent(sh.r);
          const sx = cx + r * Math.cos(sh.start);
          const sy = cy + r * Math.sin(sh.start);
          const ex = cx + r * Math.cos(sh.end);
          const ey = cy + r * Math.sin(sh.end);
          const large = Math.abs(sh.end - sh.start) > Math.PI ? 1 : 0;
          return <path key={i} d={`M ${sx} ${sy} A ${r} ${r} 0 ${large} 1 ${ex} ${ey}`} fill="none" stroke="#f2d27a" strokeWidth="0.3" strokeLinecap="round" />;
        }
        return null;
      })}
      {pins.map((p) => {
        const px = extent(p.x);
        const py = extent(p.y);
        const len = extent(p.length);
        const dx = p.orientation === 'left' ? -len : p.orientation === 'right' ? len : 0;
        const dy = p.orientation === 'top' ? -len : p.orientation === 'bottom' ? len : 0;
        const showName = p.name !== '~' && !/^Pin_\d+$/.test(p.name);
        return (
          <g key={p.id}>
            <line x1={px} y1={py} x2={px + dx} y2={py + dy} stroke="#d6b25e" strokeWidth="0.32" />
            <circle cx={px} cy={py} r="0.42" fill="#0f141a" stroke="#d6b25e" strokeWidth="0.24" />
            {pins.length > 2 || !showName ? (
              <text x={px + dx * 0.55 + (dx === 0 ? 0.75 : 0)} y={py + dy * 0.55 + (dy === 0 ? 0 : -0.75)} fontSize="1.15" fill="#d6b25e" textAnchor="middle" fontWeight={600}>
                {p.number}
              </text>
            ) : null}
            {showName && (
              <text x={px + dx + (p.orientation === 'left' ? 0.5 : p.orientation === 'right' ? -0.5 : 0)} y={py + dy + (p.orientation === 'top' ? 0.65 : p.orientation === 'bottom' ? -0.65 : 0.35)} fontSize="1.1" fill="#9fb0c3" textAnchor={p.orientation === 'left' ? 'start' : p.orientation === 'right' ? 'end' : 'middle'}>
                {p.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function FootprintPreview({ footprintId }: { footprintId: string }) {
  const fp = footprintDefs.find((f) => f.id === footprintId);
  if (!fp) return <div className="empty-state">{'—'}</div>;
  const f = 1 / 1_000_000;
  // Frame tightly around pads + silkscreen + courtyard.
  let minX = -1, maxX = 1, minY = -1, maxY = 1;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  for (const p of fp.pads) { grow(p.x * f - (p.width * f) / 2, p.y * f - (p.height * f) / 2); grow(p.x * f + (p.width * f) / 2, p.y * f + (p.height * f) / 2); }
  for (const s of fp.silkscreen) {
    if (s.kind === 'line') { grow(s.x1 * f, s.y1 * f); grow(s.x2 * f, s.y2 * f); }
    else if (s.kind === 'rect') { grow(s.x * f, s.y * f); grow((s.x + s.w) * f, (s.y + s.h) * f); }
    else if (s.kind === 'circle') { grow((s.x - s.r) * f, (s.y - s.r) * f); grow((s.x + s.r) * f, (s.y + s.r) * f); }
  }
  grow(fp.courtyard.x * f, fp.courtyard.y * f);
  grow((fp.courtyard.x + fp.courtyard.w) * f, (fp.courtyard.y + fp.courtyard.h) * f);
  const pad = Math.max(fp.bodyMm.w, fp.bodyMm.h) * 0.22 + 0.8;
  const vbX = minX - pad;
  const vbY = minY - pad;
  const vbW = maxX - minX + pad * 2;
  const vbH = maxY - minY + pad * 2;
  const padFont = Math.max(0.62, Math.min(1.1, Math.min(vbW, vbH) * 0.055));
  return (
    <svg viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`} style={{ width: '100%', height: 170, background: 'var(--canvas-bg)', borderRadius: 5, display: 'block' }}>
      <defs>
        <pattern id="fpgrid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="rgba(120,140,160,0.12)" strokeWidth="0.03" />
        </pattern>
      </defs>
      <rect x={vbX - 4} y={vbY - 4} width={vbW + 8} height={vbH + 8} fill="url(#fpgrid)" />
      {/* courtyard */}
      <rect x={fp.courtyard.x * f} y={fp.courtyard.y * f} width={fp.courtyard.w * f} height={fp.courtyard.h * f} fill="none" stroke="#8b98a8" strokeWidth="0.07" strokeDasharray="0.28 0.2" />
      {/* silkscreen */}
      {fp.silkscreen.map((s, i) => {
        if (s.kind === 'line') return <line key={i} x1={s.x1 * f} y1={s.y1 * f} x2={s.x2 * f} y2={s.y2 * f} stroke="#f5f5f5" strokeWidth="0.09" strokeLinecap="round" />;
        if (s.kind === 'rect') return <rect key={i} x={s.x * f} y={s.y * f} width={s.w * f} height={s.h * f} fill="none" stroke="#f5f5f5" strokeWidth="0.09" />;
        if (s.kind === 'circle') return <circle key={i} cx={s.x * f} cy={s.y * f} r={s.r * f} fill="none" stroke="#f5f5f5" strokeWidth="0.09" />;
        return null;
      })}
      {/* pads */}
      {fp.pads.map((p) => {
        const w = p.width * f;
        const h = p.height * f;
        const rx = p.shape === 'circle' ? Math.min(w, h) / 2 : p.shape === 'roundrect' ? Math.min(((p.shapeRadius ?? 0.25 * 1_000_000) * f), Math.min(w, h) / 2) : 0.04;
        const drill = p.drill ? (p.drill * f) / 2 : 0;
        return (
          <g key={p.id}>
            {p.shape === 'circle' || p.shape === 'oval' ? (
              <ellipse cx={p.x * f} cy={p.y * f} rx={w / 2} ry={h / 2} fill="#d9a63c" stroke="#f4d58a" strokeWidth="0.05" />
            ) : (
              <rect x={p.x * f - w / 2} y={p.y * f - h / 2} width={w} height={h} rx={rx} fill="#e0b34a" stroke="#f4d58a" strokeWidth="0.05" />
            )}
            {p.type === 'thru_hole' && drill > 0 && <circle cx={p.x * f} cy={p.y * f} r={drill} fill="#0b0e12" stroke="rgba(200,215,230,0.5)" strokeWidth="0.04" />}
            {w >= 0.55 && h >= 0.4 && (
              <text x={p.x * f} y={p.y * f + padFont * 0.34} fontSize={padFont} fill="#1a1205" textAnchor="middle" fontWeight={700} fontFamily="Cascadia Code, Consolas, monospace">
                {p.number}
              </text>
            )}
          </g>
        );
      })}
      {/* pin-1 marker: a bright dot at the first pad when silkscreen has no dot already */}
      {(() => {
        const firstPad = fp.pads[0];
        if (!firstPad) return null;
        return <circle cx={(fp.courtyard.x * f) + 0.25} cy={(fp.courtyard.y * f) + 0.25} r={0.14} fill="#3b9eff" />;
      })()}
    </svg>
  );
}



export function LibraryPage() {
  const { t } = useT();
  const library = useStore((s) => s.data.library);
  const tab = useStore((s) => s.ui.libraryTab);
  const category = useStore((s) => s.ui.libraryCategory);
  const search = useStore((s) => s.ui.librarySearch);
  const favoritesOnly = useStore((s) => s.ui.libraryFavoritesOnly);
  const recentOnly = useStore((s) => s.ui.libraryRecentOnly);
  const selectedId = useStore((s) => s.ui.selectedLibraryId);
  const setTab = useStore((s) => s.setLibraryTab);
  const setCategory = useStore((s) => s.setLibraryCategory);
  const setSearch = useStore((s) => s.setLibrarySearch);
  const toggleFavOnly = useStore((s) => s.toggleLibraryFavoritesOnly);
  const toggleRecentOnly = useStore((s) => s.toggleLibraryRecentOnly);
  const selectItem = useStore((s) => s.selectLibraryItem);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const markRecentlyUsed = useStore((s) => s.markRecentlyUsed);

  const [pinFilter, setPinFilter] = useState('');

  const filtered = useMemo(
    () => ComponentLibraryService.search(search, category, favoritesOnly, recentOnly),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [search, category, favoritesOnly, recentOnly, library],
  );

  const selected: LibraryComponent | undefined = filtered.find((c) => c.id === selectedId) ?? library.components.find((c) => c.id === selectedId) ?? filtered[0];
  const symbol = selected ? symbolDefinitions.find((s) => s.id === selected.symbolId) : undefined;
  const fp = selected ? footprintDefs.find((f) => f.id === selected.footprintId) : undefined;
  const pinPads = useMemo(() => {
    if (!symbol || !fp) return [];
    return symbol.pins.map((p) => ({ pin: p, pad: fp.pads.find((x) => x.number === p.number) }));
  }, [symbol, fp]);
  const filteredPins = pinPads.filter((x) => !pinFilter.trim() || `${x.pin.number} ${x.pin.name}`.toLowerCase().includes(pinFilter.trim().toLowerCase()));

  return (
    <div className="doc-scroll" data-testid="library-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('library.title')}</h1>
            <div className="ph-sub">{t('library.subtitle')} · {library.libraryVersion} · {t('library.demo')}</div>
          </div>
          <div className="ph-actions">
            <span className="badge demo">Demo Library</span>
          </div>
        </div>

        <DemoBanner text={t('library.kindHint')} tone="info" icon="Info" testId="library-hint" />

        <div className="library-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1.25fr)', gap: 12, marginTop: 12 }}>
          <div>
            <div className="row gap-8" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
              <div className="search-input" style={{ flex: 1, minWidth: 170 }}>
                <span className="ico"><Icon name="Search" size={13} /></span>
                <input value={search} data-testid="library-search" onChange={(e) => setSearch(e.target.value)} placeholder={t('library.search')} />
                {search && (
                  <button className="icon-btn" style={{ width: 18, height: 18 }} onClick={() => setSearch('')} title={t('library.clearSearch')}>
                    <Icon name="X" size={11} />
                  </button>
                )}
              </div>
              <button className={`chip clickable ${favoritesOnly ? 'active' : ''}`} data-testid="library-fav-filter" onClick={toggleFavOnly} title={t('library.favorite')}>
                <Icon name="Star" size={11} /> {t('library.favorite')}
              </button>
              <button className={`chip clickable ${recentOnly ? 'active' : ''}`} data-testid="library-recent-filter" onClick={toggleRecentOnly} title={t('library.recent')}>
                <Icon name="Clock" size={11} /> {t('library.recent')}
              </button>
            </div>

            <div className="tabs" style={{ border: '1px solid var(--border)', borderRadius: 6, marginBottom: 8 }}>
              {(['components', 'symbols', 'footprints'] as const).map((k) => (
                <button key={k} className={`tab ${tab === k ? 'active' : ''}`} data-testid={`library-tab-${k}`} onClick={() => setTab(k)}>
                  <Icon name={k === 'components' ? 'Package' : k === 'symbols' ? 'Shapes' : 'SquareDashed'} size={13} />
                  {t(`library.${k}`)}
                </button>
              ))}
            </div>

            {tab === 'components' && (
              <>
                <div className="chip-row" style={{ marginBottom: 8 }}>
                  {CATEGORIES.map((c) => (
                    <button key={c.id} className={`chip clickable ${category === c.id ? 'active' : ''}`} data-testid={`lib-cat-${c.id}`} onClick={() => setCategory(c.id)}>
                      {t(c.key)}
                    </button>
                  ))}
                </div>
                <div className="list-rows" style={{ border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-2)', maxHeight: 520, overflowY: 'auto' }} data-testid="library-list">
                  {filtered.map((c) => (
                    <div
                      key={c.id}
                      className={`list-row clickable ${selected?.id === c.id ? 'selected' : ''}`}
                      data-testid={`lib-item-${c.id}`}
                      onClick={() => selectItem(c.id)}
                    >
                      <span className="badge accent" style={{ minWidth: 58, justifyContent: 'center' }}>{c.categoryLabel}</span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="nowrap" style={{ fontWeight: 550 }}>{c.name}</div>
                        <div className="dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>{c.mpn} · {c.value}</div>
                      </div>
                      {c.recentlyUsed && <span className="badge" title={t('library.recent')}><Icon name="Clock" size={10} /></span>}
                      <button
                        className="icon-btn"
                        data-testid={`lib-fav-${c.id}`}
                        title={t('library.favorite')}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(c.id);
                        }}
                      >
                        <Icon name="Star" size={13} style={c.favorite ? { color: 'var(--warning-bright)', fill: 'var(--warning-bright)' } : undefined} />
                      </button>
                    </div>
                  ))}
                  {filtered.length === 0 && <EmptyState icon="Search" text={t('library.noResults')} />}
                </div>
              </>
            )}

            {tab === 'symbols' && (
              <div className="list-rows" style={{ border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-2)' }}>
                {library.symbols.map((s) => (
                  <div key={s.id} className="list-row clickable" data-testid={`lib-symbol-${s.id}`} onClick={() => selectItem('')}>
                    <span className="badge purple">{s.referencePrefix}</span>
                    <div className="grow">
                      <div className="mono">{s.name}</div>
                      <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{s.description}</div>
                    </div>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('library.pinCount', { n: s.pinCount })}</span>
                  </div>
                ))}
              </div>
            )}

            {tab === 'footprints' && (
              <div className="list-rows" style={{ border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-2)' }}>
                {library.footprints.map((f) => (
                  <div
                    key={f.id}
                    className={`list-row clickable ${selected?.footprintId && f.id === `libfp:${selected.footprintId}` ? 'selected' : ''}`}
                    data-testid={`lib-fp-${f.id}`}
                    onClick={() => {
                      // Preview this footprint by selecting a library component that uses it.
                      // Library footprint ids are 'libfp:<defId>'; component.footprintId is '<defId>'.
                      const defId = f.id.replace(/^libfp:/, '');
                      const owner = library.components.find((c) => c.footprintId === defId);
                      selectItem(owner ? owner.id : '');
                    }}
                  >
                    <span className="badge info">{f.reference}</span>
                    <div className="grow">
                      <div className="mono">{f.name}</div>
                      <div className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{f.description}</div>
                    </div>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('library.padCount', { n: f.padCount })}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div data-testid="library-detail">
            {selected ? (
              <>
                <SectionCard
                  title={`${t('library.details')} — ${selected.name}`}
                  icon="Package"
                  actions={
                    <>
                      <span className="badge demo">Demo</span>
                      <button className="icon-btn" title={t('library.favorite')} data-testid="lib-detail-fav" onClick={() => toggleFavorite(selected.id)}>
                        <Icon name="Star" size={14} style={selected.favorite ? { color: 'var(--warning-bright)', fill: 'var(--warning-bright)' } : undefined} />
                      </button>
                    </>
                  }
                >
                  <div className="prop-row"><span className="k">{t('inspector.id')}</span><span className="v"><span className="insp-id">{selected.id}</span></span></div>
                  <div className="prop-row"><span className="k">{t('library.category')}</span><span className="v">{selected.categoryLabel}</span></div>
                  <div className="prop-row"><span className="k">{t('common.value')}</span><span className="v mono">{selected.value}</span></div>
                  <div className="prop-row"><span className="k">{t('library.manufacturer')}</span><span className="v">{selected.manufacturer}</span></div>
                  <div className="prop-row"><span className="k">{t('library.mpn')}</span><span className="v mono">{selected.mpn}</span></div>
                  <div className="prop-row"><span className="k">{t('library.description')}</span><span className="v" style={{ whiteSpace: 'normal' }}>{selected.description}</span></div>
                  <div className="prop-row">
                    <span className="k">{t('library.tags')}</span>
                    <span className="v">
                      <span className="chip-row">
                        {selected.tags.map((tg) => (
                          <span key={tg} className="chip">{tg}</span>
                        ))}
                      </span>
                    </span>
                  </div>
                  <div className="divider" />
                  <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
                    <button className="btn sm" data-testid="lib-mark-recent" onClick={() => markRecentlyUsed(selected.id)}>
                      <Icon name="Clock" size={12} /> {t('library.recentlyUsed')}
                    </button>
                    <button
                      className="btn sm"
                      data-testid="lib-locate-pcb"
                      title={t('library.locatePcb')}
                      onClick={() => {
                        const st = useStore.getState();
                        const fpInst = st.data.board.footprints.find((f) => f.componentId && st.data.pages.some((p) => p.instances.some((i) => i.id === f.componentId && i.symbolId === selected.symbolId)));
                        if (fpInst) {
                          st.openDocument('pcb');
                          st.select({ type: 'footprint', ids: [fpInst.id] });
                          st.focusObject('footprint', fpInst.id);
                          st.toast('success', 'drc.located', { name: fpInst.reference });
                        } else {
                          st.toast('info', 'toast.noAction');
                        }
                      }}
                    >
                      <Icon name="Crosshair" size={12} /> {t('library.locatePcb')}
                    </button>
                  </div>
                </SectionCard>

                <div className="two-col" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
                  <SectionCard title={t('library.symbolPreview')} icon="Shapes" testId="lib-symbol-preview">
                    <SymbolPreview symbolId={selected.symbolId} />
                    <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>
                      {symbol?.name} · {symbol ? t('library.pinCount', { n: symbol.pins.length }) : ''}
                    </div>
                  </SectionCard>
                  <SectionCard title={t('library.footprintPreview')} icon="SquareDashed" testId="lib-footprint-preview">
                    <FootprintPreview footprintId={selected.footprintId} />
                    <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>
                      {fp?.name} · {fp ? t('library.padCount', { n: fp.pads.length }) : ''}
                    </div>
                  </SectionCard>
                </div>

                <SectionCard
                  title={t('library.pinMap')}
                  icon="ListChecks"
                  actions={
                    <div className="search-input" style={{ width: 150, height: 22 }}>
                      <span className="ico"><Icon name="Search" size={11} /></span>
                      <input value={pinFilter} onChange={(e) => setPinFilter(e.target.value)} placeholder={t('library.pin')} style={{ height: 18 }} />
                    </div>
                  }
                  flush
                  testId="lib-pin-map"
                >
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t('library.pin')} #</th>
                        <th>{t('common.name')}</th>
                        <th>{t('inspector.type')}</th>
                        <th>{t('library.pad')} #</th>
                        <th>{t('common.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPins.map(({ pin, pad }) => (
                        <tr key={pin.id}>
                          <td className="mono">{pin.number}</td>
                          <td className="mono">{pin.name}</td>
                          <td><span className="badge">{pin.electricalType}</span></td>
                          <td className="mono">{pad ? pad.number : '—'}</td>
                          <td>
                            {pad ? (
                              <span className="badge success"><Icon name="Check" size={10} /> {t('eco.mapping.matched')}</span>
                            ) : (
                              <span className="badge warning"><Icon name="AlertTriangle" size={10} /> {t('eco.mapping.unmatched')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </SectionCard>
              </>
            ) : (
              <SectionCard title={t('library.footprintAssociation')} icon="SquareDashed">
                <EmptyState icon="Package" text={t('library.noResults')} />
              </SectionCard>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

