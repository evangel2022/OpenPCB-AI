// SPDX-License-Identifier: Apache-2.0
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';
import { layerColor } from '../core/state/design';
import { toMm } from '../core/model/geometry';
import { PropRow } from './ui';

export function Inspector() {
  const { t } = useT();
  const focus = useStore((s) => s.ui.inspectorFocus);
  const selection = useStore((s) => s.ui.selection);
  const data = useStore((s) => s.data);
  const pcb = useStore((s) => s.ui.pcb);
  const openDoc = useStore((s) => s.openDocument);
  const select = useStore((s) => s.select);
  const setActiveNet = useStore((s) => s.setActiveNet);

  let title = t('inspector.title');
  let icon = 'Info';
  let content: React.ReactNode;

  const type = focus?.type ?? 'project';
  const fid = focus?.id;

  if (type === 'project' || (!focus && !selection)) {
    const p = data.project;
    title = t('inspector.project');
    icon = 'FolderOpen';
    content = (
      <>
        <PropRow k={t('common.name')}>{p.name}</PropRow>
        <PropRow k={t('inspector.id')} mono>{p.id}</PropRow>
        <PropRow k={t('dashboard.projectType')}>{p.typeLabel}</PropRow>
        <PropRow k={t('dashboard.status')}><span className="badge demo">UI Demo</span></PropRow>
        <PropRow k="Revision" mono>{p.revision}</PropRow>
        <PropRow k={t('dashboard.inputVoltage')}>{p.requirements.inputVoltage}</PropRow>
        <PropRow k={t('dashboard.outputVoltage')}>{p.requirements.outputVoltage}</PropRow>
        <PropRow k={t('dashboard.targetCurrent')}>{p.requirements.targetCurrent}</PropRow>
        <PropRow k={t('dashboard.topology')}>{p.requirements.topology}</PropRow>
        <div style={{ marginTop: 8 }}>
          <div className="demo-banner" style={{ borderRadius: 4, whiteSpace: 'normal' }}>
            <Icon name="AlertTriangle" size={11} />
            <span>{p.demoNotice}</span>
          </div>
        </div>
        <div className="row gap-6" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          <button className="btn xs" onClick={() => openDoc('schematic', { contextId: 'sheet:power-input' })}>
            <Icon name="CircuitBoard" size={11} /> {t('doc.schematic')}
          </button>
          <button className="btn xs" onClick={() => openDoc('pcb')}>
            <Icon name="PenTool" size={11} /> {t('doc.pcb')}
          </button>
        </div>
      </>
    );
  } else if (type === 'footprint' && fid) {
    const fp = data.board.footprints.find((f) => f.id === fid);
    title = t('inspector.footprint.title');
    icon = 'Boxes';
    if (!fp) {
      content = <div className="empty-state">{t('inspector.empty')}</div>;
    } else {
      const nets = fp.pads.map((p) => data.nets.find((n) => n.id === p.netId)?.name).filter(Boolean);
      content = (
        <>
          <PropRow k={t('inspector.reference')}><span className="mono" style={{ fontWeight: 600 }}>{fp.reference}</span></PropRow>
          <PropRow k={t('inspector.value')}>{fp.value}</PropRow>
          <PropRow k={t('inspector.id')} mono>{fp.id}</PropRow>
          <PropRow k={t('inspector.footprint')}>{fp.name}</PropRow>
          <PropRow k={t('inspector.position')} mono>({toMm(fp.x).toFixed(2)}, {toMm(fp.y).toFixed(2)}) mm</PropRow>
          <PropRow k={t('inspector.rotation')} mono>{fp.rotation}°</PropRow>
          <PropRow k={t('inspector.pads')} mono>{fp.pads.length}</PropRow>
          <PropRow k={t('inspector.layer')}>{fp.side === 'top' ? 'F.Cu' : 'B.Cu'}</PropRow>
          <PropRow k="Height">{fp.heightMm} mm (demo)</PropRow>
          <PropRow k="Schematic link">{fp.linked ? t('eco.mapping.matched') : t('eco.mapping.unmatched')}</PropRow>
          <PropRow k="Nets">{nets.join(', ') || '—'}</PropRow>
          <div className="row gap-6" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            <button className="btn xs" onClick={() => { select({ type: 'footprint', ids: [fp.id] }); }}>
              <Icon name="MousePointer2" size={11} /> {t('common.locate')}
            </button>
            <button className="btn xs" onClick={() => openDoc('schematic', { contextId: 'sheet:buck-converter' })}>
              <Icon name="CircuitBoard" size={11} /> {t('eco.locateSch')}
            </button>
          </div>
        </>
      );
    }
  } else if (type === 'net' && fid) {
    const net = data.nets.find((n) => n.id === fid);
    const nc = data.netClasses.find((c) => c.id === net?.classId);
    title = t('inspector.net');
    icon = 'Cable';
    if (!net) {
      content = <div className="empty-state">{t('inspector.empty')}</div>;
    } else {
      const pads = data.board.footprints.flatMap((f) => f.pads.filter((p) => p.netId === net.id).map((p) => `${f.reference}.${p.number}`));
      content = (
        <>
          <PropRow k={t('inspector.name')}><span className="row gap-4"><span style={{ width: 10, height: 10, borderRadius: 2, background: net.color, display: 'inline-block' }} /><span className="mono" style={{ fontWeight: 600 }}>{net.name}</span></span></PropRow>
          <PropRow k={t('inspector.id')} mono>{net.id}</PropRow>
          <PropRow k={t('inspector.class')}>{nc?.name ?? '—'}</PropRow>
          <PropRow k={t('inspector.length')} mono>{net.lengthMm?.toFixed(2) ?? '—'} mm</PropRow>
          <PropRow k={t('inspector.width')} mono>{nc?.trackWidthMm.toFixed(2) ?? '—'} mm</PropRow>
          <PropRow k={t('inspector.clearance')} mono>{nc?.clearanceMm.toFixed(2) ?? '—'} mm</PropRow>
          <PropRow k={t('inspector.unconnected')} mono>{net.unconnectedCount}</PropRow>
          <PropRow k={t('inspector.routed')}>{net.routed ? t('inspector.yes') : t('inspector.no')}</PropRow>
          <PropRow k="Voltage">{net.voltage ?? '—'}</PropRow>
          <PropRow k="Pads">{pads.join(', ') || '—'}</PropRow>
          <div className="row gap-6" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            <button
              className="btn xs"
              onClick={() => {
                setActiveNet(net.id);
                openDoc('pcb');
              }}
            >
              <Icon name="Crosshair" size={11} /> {t('drc.locateNet')}
            </button>
            <button
              className="btn xs"
              onClick={() => {
                const el = data.issues.find((i) => i.netId === net.id);
                if (el) useStore.getState().locateIssue(el.id);
                else openDoc('drc');
              }}
            >
              <Icon name="ShieldAlert" size={11} /> {t('doc.drc')}
            </button>
          </div>
        </>
      );
    }
  } else if (type === 'rule' && fid) {
    const rule = data.rules.find((r) => r.id === fid);
    title = t('inspector.rule');
    icon = 'ListChecks';
    content = rule ? (
      <>
        <PropRow k={t('common.name')}>{rule.name}</PropRow>
        <PropRow k={t('inspector.id')} mono>{rule.id}</PropRow>
        <PropRow k={t('rules.category')}>{t(`rules.categories.${rule.category}`)}</PropRow>
        <PropRow k={t('rules.value')} mono>{rule.value} {rule.unit !== '—' ? rule.unit : ''}</PropRow>
        <PropRow k={t('rules.scope')}>{rule.scopeLabel}</PropRow>
        <PropRow k={t('rules.enabled')}><span className={`badge ${rule.enabled ? 'success' : ''}`}>{rule.enabled ? t('common.enabled') : t('common.disabled')}</span></PropRow>
        <PropRow k={t('rules.severity')}><span className={`badge ${rule.severity}`}>{rule.severity}</span></PropRow>
        <PropRow k={t('rules.priority')} mono>{rule.priority}</PropRow>
        <PropRow k={t('rules.appliesTo')}>{rule.appliesTo.join(', ')}</PropRow>
        <PropRow k={t('rules.standards')}>{rule.standards.join(', ') || '—'}</PropRow>
        <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 6, whiteSpace: 'normal' }}>{rule.description}</p>
        <button className="btn xs" style={{ marginTop: 8 }} onClick={() => openDoc('rules')}>
          <Icon name="Settings2" size={11} /> {t('rules.editRule')}
        </button>
      </>
    ) : (
      <div className="empty-state">{t('inspector.empty')}</div>
    );
  } else if (type === 'issue' && fid) {
    const issue = data.issues.find((i) => i.id === fid);
    title = t('inspector.issue');
    icon = 'ShieldAlert';
    content = issue ? (
      <>
        <PropRow k={t('common.name')}>{issue.title}</PropRow>
        <PropRow k={t('inspector.id')} mono>{issue.id}</PropRow>
        <PropRow k={t('drc.severity')}><span className={`badge ${issue.severity}`}>{issue.severity}</span></PropRow>
        <PropRow k={t('drc.type')}>{issue.typeLabel}</PropRow>
        <PropRow k={t('drc.status')}>{t(`drc.status.${issue.status}`)}</PropRow>
        <PropRow k={t('drc.net')}>{issue.netName ?? '—'}</PropRow>
        <PropRow k={t('drc.layer')}>{issue.layerId ?? '—'}</PropRow>
        <PropRow k={t('drc.rule')}>{issue.ruleName ?? '—'}</PropRow>
        <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 6, whiteSpace: 'normal' }}>{issue.description}</p>
        <button className="btn xs" style={{ marginTop: 8 }} onClick={() => useStore.getState().locateIssue(issue.id)}>
          <Icon name="Crosshair" size={11} /> {t('drc.locate')}
        </button>
      </>
    ) : (
      <div className="empty-state">{t('inspector.empty')}</div>
    );
  } else if (type === 'proposal' && fid) {
    const p = data.proposals.find((x) => x.id === fid);
    title = t('ai.proposal');
    icon = 'Sparkles';
    content = p ? (
      <>
        <PropRow k={t('ai.proposal')}>{p.title}</PropRow>
        <PropRow k={t('inspector.id')} mono>{p.id}</PropRow>
        <PropRow k={t('ai.proposal.state')}><span className="badge purple">{t(`ai.proposalState.${p.state}`)}</span></PropRow>
        <p className="dim" style={{ fontSize: 'var(--fs-sm)', marginTop: 6, whiteSpace: 'normal' }}>{p.summary}</p>
        <button className="btn xs" style={{ marginTop: 8 }} onClick={() => openDoc('ai')}>
          <Icon name="Sparkles" size={11} /> {t('ai.openProposal')}
        </button>
      </>
    ) : (
      <div className="empty-state">{t('inspector.empty')}</div>
    );
  } else if (type === 'layer') {
    const layer = data.board.layers.find((l) => l.id === pcb.activeLayer);
    title = t('inspector.layer.title');
    icon = 'Layers';
    content = layer ? (
      <>
        <PropRow k={t('common.name')}><span className="row gap-4"><span style={{ width: 10, height: 10, borderRadius: 2, background: layerColor(layer.id), display: 'inline-block' }} /><span className="mono" style={{ fontWeight: 600 }}>{layer.id}</span></span></PropRow>
        <PropRow k={t('inspector.type')}>{layer.typeLabel}</PropRow>
        <PropRow k={t('common.status')}>{layer.visible ? t('common.on') : t('common.off')}</PropRow>
        <PropRow k={t('rules.stackOrder')} mono>{layer.order}</PropRow>
        <PropRow k={t('common.notes')}>{layer.description}</PropRow>
        <button className="btn xs" style={{ marginTop: 8 }} onClick={() => openDoc('layerstack')}>
          <Icon name="Layers" size={11} /> {t('doc.layerstack')}
        </button>
      </>
    ) : (
      <div className="empty-state">{t('inspector.empty')}</div>
    );
  } else if (type === 'sheet' && fid) {
    const page = data.pages.find((p) => p.sheet.id === fid);
    title = t('doc.schematic');
    icon = 'CircuitBoard';
    content = page ? (
      <>
        <PropRow k={t('common.name')}>{page.sheet.title}</PropRow>
        <PropRow k={t('inspector.id')} mono>{page.sheet.id}</PropRow>
        <PropRow k={t('sch.componentCount')} mono>{page.instances.length}</PropRow>
        <PropRow k={t('sch.wireCount')} mono>{page.wires.length}</PropRow>
        <PropRow k={t('sch.netCount')} mono>{new Set(page.wires.map((w) => w.netId).filter(Boolean)).size}</PropRow>
        <button className="btn xs" style={{ marginTop: 8 }} onClick={() => openDoc('schematic', { contextId: page.sheet.id })}>
          <Icon name="CircuitBoard" size={11} /> {t('common.open')}
        </button>
      </>
    ) : (
      <div className="empty-state">{t('inspector.empty')}</div>
    );
  } else if (selection && selection.ids.length > 0) {
    title = t('inspector.selection');
    icon = 'MousePointer2';
    const firstId = selection.ids[0];
    const fp = data.board.footprints.find((f) => f.id === firstId);
    if (fp) {
      content = (
        <>
          <PropRow k={t('inspector.type')}>{selection.type}</PropRow>
          <PropRow k={t('inspector.reference')}><span className="mono">{fp.reference}</span></PropRow>
          <PropRow k={t('inspector.value')}>{fp.value}</PropRow>
          <PropRow k={t('inspector.position')} mono>({toMm(fp.x).toFixed(2)}, {toMm(fp.y).toFixed(2)}) mm</PropRow>
          <PropRow k={t('inspector.rotation')} mono>{fp.rotation}°</PropRow>
        </>
      );
    } else if (firstId.startsWith('trk:')) {
      const trk = data.board.tracks.find((x) => x.id === firstId);
      content = trk ? (
        <>
          <PropRow k={t('inspector.type')}>{t('pcb.filter.tracks')}</PropRow>
          <PropRow k={t('pcb.prop.layer')}><span className="row gap-4"><span style={{ width: 10, height: 10, borderRadius: 2, background: layerColor(trk.layer), display: 'inline-block' }} /><span className="mono">{trk.layer}</span></span></PropRow>
          <PropRow k={t('pcb.prop.net')} mono>{data.nets.find((n) => n.id === trk.netId)?.name ?? '—'}</PropRow>
          <PropRow k={t('pcb.prop.width')} mono>{toMm(trk.width).toFixed(2)} mm</PropRow>
          <PropRow k={t('inspector.position')} mono>({toMm(trk.x1).toFixed(2)}, {toMm(trk.y1).toFixed(2)}) → ({toMm(trk.x2).toFixed(2)}, {toMm(trk.y2).toFixed(2)}) mm</PropRow>
        </>
      ) : (
        <div className="empty-state">{t('inspector.empty')}</div>
      );
    } else if (firstId.startsWith('via:')) {
      const via = data.board.vias.find((v) => v.id === firstId);
      content = via ? (
        <>
          <PropRow k={t('inspector.type')}>{t('pcb.filter.vias')}</PropRow>
          <PropRow k={t('pcb.prop.net')} mono>{data.nets.find((n) => n.id === via.netId)?.name ?? '—'}</PropRow>
          <PropRow k={t('inspector.position')} mono>({toMm(via.x).toFixed(2)}, {toMm(via.y).toFixed(2)}) mm</PropRow>
          <PropRow k={t('pcb.prop.width')} mono>{toMm(via.diameter).toFixed(2)} mm</PropRow>
          <PropRow k={t('pcb.prop.drill')} mono>{toMm(via.drill).toFixed(2)} mm</PropRow>
        </>
      ) : (
        <div className="empty-state">{t('inspector.empty')}</div>
      );
    } else if (firstId.startsWith('zone:')) {
      const zone = data.board.zones.find((z) => z.id === firstId);
      content = zone ? (
        <>
          <PropRow k={t('inspector.type')}>{t('pcb.filter.zones')}</PropRow>
          <PropRow k={t('common.name')}>{zone.name}</PropRow>
          <PropRow k={t('pcb.prop.layer')} mono>{zone.layer}</PropRow>
          <PropRow k={t('pcb.prop.net')} mono>{data.nets.find((n) => n.id === zone.netId)?.name ?? '—'}</PropRow>
          <PropRow k={t('rules.priority')} mono>{zone.priority}</PropRow>
        </>
      ) : (
        <div className="empty-state">{t('inspector.empty')}</div>
      );
    } else if (selection.type === 'pad') {
      const pad = data.board.footprints.flatMap((f) => f.pads).find((p) => p.id === firstId);
      content = pad ? (
        <>
          <PropRow k={t('inspector.type')}>{t('pcb.filter.pads')}</PropRow>
          <PropRow k="Pad #" mono>{pad.number}</PropRow>
          <PropRow k={t('pcb.prop.net')} mono>{data.nets.find((n) => n.id === pad.netId)?.name ?? '—'}</PropRow>
          <PropRow k={t('pcb.prop.layer')} mono>{pad.layers}</PropRow>
          <PropRow k={t('pcb.prop.width')} mono>{toMm(pad.width).toFixed(2)} × {toMm(pad.height).toFixed(2)} mm</PropRow>
        </>
      ) : (
        <div className="empty-state">{t('inspector.empty')}</div>
      );
    } else {
      content = (
        <>
          <PropRow k={t('inspector.type')}>{selection.type}</PropRow>
          <PropRow k={t('inspector.id')} mono>{selection.ids.join(', ')}</PropRow>
        </>
      );
    }
  } else {
    content = <div className="empty-state">{t('inspector.empty')}</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, height: '100%' }} data-testid="inspector">
      <div className="panel-header">
        <span className="title">{t('inspector.title')}</span>
        <button className="icon-btn" title="折叠" onClick={() => useStore.setState((s) => ({ ui: { ...s.ui, rightCollapsed: true } }))}>
          <Icon name="PanelRight" size={14} />
        </button>
      </div>
      <div className="inspector-scroll">
        <div className="insp-section">
          <div className="insp-title">
            <span className="ico"><Icon name={icon} size={12} /></span> {title}
          </div>
          {content}
        </div>
        <div className="insp-section">
          <div className="insp-title">
            <span className="ico"><Icon name="Box" size={12} /></span> {t('inspector.selection')}
          </div>
          <PropRow k={t('common.status')}>{selection ? `${selection.type} · ${selection.ids.length}` : t('status.noSelection')}</PropRow>
          <PropRow k={t('pcb.activeLayer')}><span className="row gap-4"><span style={{ width: 10, height: 10, borderRadius: 2, background: layerColor(pcb.activeLayer), display: 'inline-block' }} /><span className="mono">{pcb.activeLayer}</span></span></PropRow>
          <PropRow k={t('pcb.activeNet')} mono>{data.nets.find((n) => n.id === pcb.activeNetId)?.name ?? '—'}</PropRow>
        </div>
      </div>
    </div>
  );
}
