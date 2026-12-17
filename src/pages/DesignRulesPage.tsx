// SPDX-License-Identifier: Apache-2.0
import { useMemo, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, NumberField, SectionCard, TextField } from '../app/ui';
import { DesignRuleService } from '../core/services/mockServices';
import type { DesignRule, RuleCategory } from '../core/model/entities';

const CATEGORIES: Array<{ id: RuleCategory | 'all'; key: string }> = [
  { id: 'all', key: 'rules.all' },
  { id: 'clearance', key: 'rules.categories.clearance' },
  { id: 'track', key: 'rules.categories.track' },
  { id: 'via', key: 'rules.categories.via' },
  { id: 'mask', key: 'rules.categories.mask' },
  { id: 'copper', key: 'rules.categories.copper' },
  { id: 'differential', key: 'rules.categories.differential' },
  { id: 'netclass', key: 'rules.categories.netclass' },
];

export function DesignRulesPage() {
  const { t } = useT();
  const rules = useStore((s) => s.data.rules);
  const ruleHistory = useStore((s) => s.data.ruleHistory);
  const updateRule = useStore((s) => s.updateRule);
  const openDoc = useStore((s) => s.openDocument);
  const select = useStore((s) => s.select);

  const [category, setCategory] = useState<RuleCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(rules[0]?.id ?? '');
  const [historyOnlyFor, setHistoryOnlyFor] = useState<string | null>(null);

  const conflicts = useMemo(() => DesignRuleService.ruleConflictIds(rules), [rules]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules.filter((r) => {
      if (category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return [r.name, r.description, r.value, r.categoryLabel, r.scopeLabel, ...r.appliesTo].some((s) => s.toLowerCase().includes(q));
    });
  }, [rules, category, query]);

  const selected = rules.find((r) => r.id === selectedId) ?? null;
  const selectedHistory = ruleHistory.filter((h) => h.ruleId === (historyOnlyFor ?? selectedId));
  const violationCount = useStore((s) => s.data.issues.length);

  const pick = (r: DesignRule) => {
    setSelectedId(r.id);
    setHistoryOnlyFor(null);
    select({ type: 'rule', ids: [r.id] });
  };

  return (
    <div className="doc-scroll" data-testid="rules-page">
      <div className="doc-inner">
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('rules.title')}</h1>
            <div className="ph-sub">{t('rules.subtitle')} · {t('rules.demoConfig')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn" onClick={() => openDoc('netclasses')}>
              <Icon name="Cable" size={13} /> {t('doc.netclasses')}
            </button>
            <button className="btn" onClick={() => openDoc('drc')}>
              <Icon name="ShieldAlert" size={13} /> {t('doc.drc')}
              {violationCount > 0 && <span className="badge error">{violationCount}</span>}
            </button>
          </div>
        </div>

        <DemoBanner text={t('rules.demoConfig')} testId="rules-demo-banner" />

        <div className="rules-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: 12, marginTop: 12 }}>
          <div>
            <div className="row gap-8" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
              <div className="search-input" style={{ flex: 1, minWidth: 180 }}>
                <span className="ico"><Icon name="Search" size={13} /></span>
                <input value={query} data-testid="rules-search" onChange={(e) => setQuery(e.target.value)} placeholder={t('rules.search')} />
              </div>
              <div className="chip-row">
                {CATEGORIES.map((c) => (
                  <button key={c.id} className={`chip clickable ${category === c.id ? 'active' : ''}`} data-testid={`rules-cat-${c.id}`} onClick={() => setCategory(c.id)}>
                    {t(c.key)}
                  </button>
                ))}
              </div>
            </div>

            <SectionCard
              title={`${t('rules.rule')} (${filtered.length})`}
              icon="ListChecks"
              actions={
                <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>
                  {t('rules.summary', { total: rules.length, enabled: rules.filter((r) => r.enabled).length })}
                </span>
              }
              flush
              testId="rules-table-card"
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>{t('rules.enabled')}</th>
                    <th>{t('rules.rule')}</th>
                    <th style={{ width: 130 }}>{t('rules.category')}</th>
                    <th style={{ width: 96 }}>{t('rules.value')}</th>
                    <th style={{ width: 132 }}>{t('rules.scope')}</th>
                    <th style={{ width: 60 }}>{t('rules.priority')}</th>
                    <th style={{ width: 70 }}>{t('rules.severity')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className={`clickable ${selectedId === r.id ? 'selected' : ''} ${!r.enabled ? 'dimmed' : ''}`} data-testid={`rule-row-${r.id}`} onClick={() => pick(r)}>
                      <td>
                        <input
                          type="checkbox"
                          checked={r.enabled}
                          aria-label={`${t('rules.enabled')} ${r.name}`}
                          data-testid={`rule-enabled-${r.id}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateRule(r.id, { enabled: e.target.checked })}
                        />
                      </td>
                      <td>
                        <span className="row gap-6">
                          <span style={{ fontWeight: 550 }}>{r.name}</span>
                          {conflicts.has(r.id) && (
                            <span className="badge warning" title={t('rules.conflictHint', { name: '' })}>
                              <Icon name="AlertTriangle" size={10} /> {t('rules.conflict')}
                            </span>
                          )}
                        </span>
                      </td>
                      <td>{t(`rules.categories.${r.category}`)}</td>
                      <td className="mono">{r.value} {r.unit !== '—' ? r.unit : ''}</td>
                      <td>{r.scopeLabel}</td>
                      <td className="mono">{r.priority}</td>
                      <td>
                        <span className={`badge ${r.severity}`}>{r.severity}</span>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        <div className="empty-state">{t('explorer.noResults')}</div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </SectionCard>
          </div>

          <div>
            {selected && (
              <SectionCard
                title={t('rules.editRule')}
                icon="Settings2"
                actions={<span className="badge demo">Demo</span>}
                testId="rules-editor"
              >
                <div className="prop-row"><span className="k">{t('common.name')}</span><span className="v">{selected.name}</span></div>
                <div className="prop-row"><span className="k">{t('inspector.id')}</span><span className="v"><span className="insp-id">{selected.id}</span></span></div>
                <div className="prop-row"><span className="k">{t('rules.category')}</span><span className="v">{t(`rules.categories.${selected.category}`)}</span></div>
                <div className="prop-row"><span className="k">{t('rules.scope')}</span><span className="v">{selected.scopeLabel}</span></div>
                <div className="prop-row"><span className="k">{t('rules.appliesTo')}</span><span className="v">{selected.appliesTo.join(', ')}</span></div>
                <div className="divider" />

                <div className="field">
                  <label>{t('rules.value')} ({selected.unit})</label>
                  <TextField value={selected.value} testId="rule-value-input" onCommit={(v) => updateRule(selected.id, { value: v }, 'Edited in Design Rules Manager (demo)')} />
                </div>
                <div className="field">
                  <label>{t('rules.description')}</label>
                  <TextField value={selected.description} testId="rule-desc-input" onCommit={(v) => updateRule(selected.id, { description: v }, 'Edited in Design Rules Manager (demo)')} />
                </div>
                <div className="field inline">
                  <label>{t('rules.priority')}</label>
                  <NumberField value={selected.priority} min={1} max={999} step={5} testId="rule-priority-input" onCommit={(v) => updateRule(selected.id, { priority: v }, 'Edited in Design Rules Manager (demo)')} />
                </div>
                <div className="field inline">
                  <label>{t('rules.severity')}</label>
                  <select
                    value={selected.severity}
                    data-testid="rule-severity-select"
                    onChange={(e) => updateRule(selected.id, { severity: e.target.value as DesignRule['severity'] }, 'Edited in Design Rules Manager (demo)')}
                  >
                    <option value="error">error</option>
                    <option value="warning">warning</option>
                    <option value="info">info</option>
                  </select>
                </div>
                <div className="field inline">
                  <label>{t('rules.enabled')}</label>
                  <label className="row gap-6" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
                    <input
                      type="checkbox"
                      checked={selected.enabled}
                      data-testid="rule-enabled-toggle"
                      onChange={(e) => updateRule(selected.id, { enabled: e.target.checked }, 'Edited in Design Rules Manager (demo)')}
                    />
                    {selected.enabled ? t('common.enabled') : t('common.disabled')}
                  </label>
                </div>

                {conflicts.has(selected.id) && (
                  <>
                    <div className="divider" />
                    <div className="demo-banner" style={{ borderRadius: 4, borderBottom: '1px solid rgba(210,153,34,0.25)' }}>
                      <Icon name="AlertTriangle" size={12} />
                      <span style={{ whiteSpace: 'normal' }}>
                        {t('rules.conflict')}: {selected.conflictsWith?.map((id) => rules.find((r) => r.id === id)?.name).filter(Boolean).join(' / ')} — 同范围不同取值，请调整优先级或适用范围（演示提示）。
                      </span>
                    </div>
                  </>
                )}

                <div className="divider" />
                <div className="insp-title">
                  <span className="ico"><Icon name="GitBranch" size={12} /></span> {t('rules.standards')}
                </div>
                <div className="chip-row">
                  {selected.standards.map((s) => {
                    const std = useStore.getState().data.standards.find((x) => x.code === s);
                    return (
                      <button
                        key={s}
                        className="chip clickable"
                        title={std?.note}
                        onClick={() => openDoc('manifest')}
                      >
                        <Icon name="BookOpen" size={11} /> {s}
                      </button>
                    );
                  })}
                  {selected.standards.length === 0 && <span className="dim" style={{ fontSize: 'var(--fs-sm)' }}>—</span>}
                </div>
              </SectionCard>
            )}

            <SectionCard
              title={`${t('rules.history')} — ${historyOnlyFor ? (rules.find((r) => r.id === historyOnlyFor)?.name ?? '') : (selected?.name ?? '')}`}
              icon="History"
              testId="rules-history"
            >
              {selectedHistory.length === 0 ? (
                <div className="empty-state">{t('rules.noHistory')}</div>
              ) : (
                <div className="list-rows">
                  {selectedHistory.map((h) => (
                    <div key={h.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                      <div className="grow">
                        <div>
                          <span className="badge info">{h.field}</span> <span className="mono">{h.from}</span> → <span className="mono tone-warning">{h.to}</span>
                        </div>
                        <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 2 }}>
                          {h.at.replace('T', ' ').slice(0, 19)} · {h.by}
                          {h.note ? ` · ${h.note}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="divider" />
              <button className="btn sm ghost" onClick={() => setHistoryOnlyFor(null)}>
                <Icon name="RefreshCw" size={12} /> {t('common.refresh')}
              </button>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
