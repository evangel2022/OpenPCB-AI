// SPDX-License-Identifier: Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from '../app/i18n';
import { Icon } from '../app/icons';
import { DemoBanner, SectionCard } from '../app/ui';
import type { AiProposal, ChatMessage, ProposalState } from '../core/model/entities';

const STATE_ORDER: ProposalState[] = ['draft', 'pending', 'approved', 'executing', 'completed'];

/* Tiny markdown-ish renderer: **bold**, lines, blockquote, numbered list. Safe (no raw HTML). */
export function RichText({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="ai-richtext">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} style={{ height: 6 }} />;
        if (line.startsWith('> ')) {
          return (
            <div key={i} className="ai-quote">
              {line.slice(2)}
            </div>
          );
        }
        const html = renderInline(line);
        return <div key={i} className="ai-line" dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}

function renderInline(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
}

function proposalTone(state: ProposalState): string {
  switch (state) {
    case 'draft':
      return '';
    case 'pending':
      return 'warning';
    case 'approved':
      return 'accent';
    case 'executing':
      return 'purple';
    case 'completed':
      return 'success';
    case 'rejected':
      return 'error';
    case 'failed':
      return 'error';
  }
}

export function AssistantPage() {
  const { t } = useT();
  const conversation = useStore((s) => s.data.conversation);
  const proposals = useStore((s) => s.data.proposals);
  const aiInput = useStore((s) => s.ui.aiInput);
  const aiBusy = useStore((s) => s.ui.aiBusy);
  const selectedProposalId = useStore((s) => s.ui.selectedProposalId);
  const setAiInput = useStore((s) => s.setAiInput);
  const sendAiMessage = useStore((s) => s.sendAiMessage);
  const selectProposal = useStore((s) => s.selectProposal);
  const approveProposal = useStore((s) => s.approveProposal);
  const rejectProposal = useStore((s) => s.rejectProposal);
  const executeProposal = useStore((s) => s.executeProposal);
  const newConversation = useStore((s) => s.newConversation);

  const [expandedMsgId, setExpandedMsgId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const selected = useMemo(() => proposals.find((p) => p.id === selectedProposalId) ?? proposals.find((p) => p.state === 'pending') ?? proposals[0], [proposals, selectedProposalId]);

  useEffect(() => {
    if (selected && selected.id !== selectedProposalId) selectProposal(selected.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversation.messages.length, aiBusy]);

  const submit = () => {
    const text = aiInput.trim();
    if (!text || aiBusy) return;
    void sendAiMessage(text);
  };

  const pendingCount = proposals.filter((p) => p.state === 'pending').length;

  const locate = (loc: NonNullable<ChatMessage['locate']>) => {
    if (loc.kind === 'issue' && loc.id) useStore.getState().locateIssue(loc.id);
    else if (loc.kind === 'doc' && loc.id) useStore.getState().openDocument(loc.id as never);
    else if (loc.kind === 'net' && loc.id) {
      useStore.getState().openDocument('pcb');
      useStore.getState().setActiveNet(loc.id);
    } else if (loc.kind === 'object' && loc.id) {
      useStore.getState().openDocument('pcb');
      useStore.getState().select({ type: 'footprint', ids: [loc.id] });
    }
  };

  return (
    <div className="doc-scroll" data-testid="assistant-page">
      <div className="doc-inner" style={{ maxWidth: 1550 }}>
        <div className="page-head">
          <div className="ph-titles">
            <h1>{t('ai.title')}</h1>
            <div className="ph-sub">{t('ai.subtitle')}</div>
          </div>
          <div className="ph-actions">
            <button className="btn sm" onClick={() => setShowHistory((v) => !v)} data-testid="ai-history-toggle">
              <Icon name="History" size={13} /> {t('ai.history')}
            </button>
            <button className="btn sm" onClick={newConversation} data-testid="ai-new-chat">
              <Icon name="Plus" size={13} /> {t('ai.newChat')}
            </button>
          </div>
        </div>

        <DemoBanner text={t('ai.demoNotice')} testId="ai-demo-banner" />

        <div className="ai-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 12, marginTop: 12, alignItems: 'start' }}>
          {/* Chat column */}
          <div className="ai-chat-card panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 600, maxHeight: 'calc(100vh - 190px)' }} data-testid="ai-chat">
            <div className="panel-head">
              <span style={{ display: 'inline-flex', color: 'var(--purple)' }}><Icon name="Sparkles" size={12} /></span>
              <span className="title">{conversation.title}</span>
              <span className="badge purple"><Icon name="Sparkles" size={10} /> Demo</span>
            </div>

            {showHistory && (
              <div style={{ borderBottom: '1px solid var(--border)', padding: '6px 10px', background: 'var(--bg-1)' }} data-testid="ai-history-panel">
                <div className="insp-title" style={{ marginBottom: 4 }}>
                  <span className="ico"><Icon name="History" size={12} /></span> {t('ai.history')}
                </div>
                <div className="list-rows">
                  <div className="list-row">
                    <Icon name="MessageSquare" size={12} style={{ color: 'var(--accent)' }} />
                    <span className="grow nowrap">{conversation.title}</span>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('ai.historyItem', { n: conversation.messages.length })}</span>
                    <span className="badge demo">{t('common.demo')}</span>
                  </div>
                </div>
                <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 4 }}>
                  {t('ai.history')} — {t('common.demo')} · {t('ai.subtitle')}
                </div>
              </div>
            )}

            <div className="ai-messages" ref={scrollRef} data-testid="ai-messages">
              {conversation.messages.map((msg) => (
                <ChatBubble
                  key={msg.id}
                  msg={msg}
                  expandedThinking={!!expandedThinking[msg.id]}
                  onToggleThinking={() => setExpandedThinking((e) => ({ ...e, [msg.id]: !e[msg.id] }))}
                  expandedTools={expandedMsgId === msg.id}
                  onToggleTools={() => setExpandedMsgId((cur) => (cur === msg.id ? null : msg.id))}
                  onOpenProposal={(pid) => selectProposal(pid)}
                  onLocate={locate}
                  activeProposalId={selectedProposalId}
                />
              ))}
              {aiBusy && (
                <div className="ai-msg assistant" data-testid="ai-thinking">
                  <div className="ai-avatar"><Icon name="Sparkles" size={13} /></div>
                  <div className="ai-bubble">
                    <div className="row gap-6">
                      <span className="spinner" /> <span>{t('ai.thinking')}</span>
                    </div>
                    <div className="ai-thinking-steps">
                      <div>{t('ai.thinkingStep1')}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="ai-suggestions" data-testid="ai-suggestions">
              {[t('ai.suggestion1'), t('ai.suggestion2'), t('ai.suggestion3'), t('ai.suggestion4')].map((sug) => (
                <button key={sug} className="chip clickable" onClick={() => setAiInput(sug)}>
                  <Icon name="Sparkles" size={10} /> {sug}
                </button>
              ))}
            </div>

            <div className="ai-composer">
              <textarea
                value={aiInput}
                data-testid="ai-input"
                placeholder={t('ai.inputPlaceholder')}
                rows={2}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <button className="btn primary" data-testid="ai-send" disabled={aiBusy || !aiInput.trim()} onClick={submit}>
                {aiBusy ? <span className="spinner" /> : <Icon name="Sparkles" size={13} />} {t('ai.send')}
              </button>
            </div>
            <div className="dim" style={{ fontSize: 'var(--fs-xs)', padding: '0 10px 8px' }}>
              {t('ai.demoNotice')}
            </div>
          </div>

          {/* Proposal column */}
          <div style={{ minWidth: 0 }}>
            {pendingCount > 0 && (
              <div className="badge warning" style={{ marginBottom: 8, height: 22 }} data-testid="ai-pending-count">
                <Icon name="AlertTriangle" size={11} /> {t('ai.proposal.pendingN', { n: pendingCount })}
              </div>
            )}
            {selected ? (
              <ProposalCard
                proposal={selected}
                onApprove={() => approveProposal(selected.id)}
                onReject={() => rejectProposal(selected.id)}
                onExecute={() => void executeProposal(selected.id)}
                onLocateNet={(netId) => {
                  useStore.getState().openDocument('pcb');
                  useStore.getState().setActiveNet(netId);
                }}
                onLocateObject={(objId) => {
                  if (objId.startsWith('fpinst:')) {
                    useStore.getState().openDocument('pcb');
                    useStore.getState().select({ type: 'footprint', ids: [objId] });
                  } else if (objId.startsWith('trk:')) {
                    useStore.getState().openDocument('pcb');
                    useStore.getState().select({ type: 'track', ids: [objId] });
                  } else {
                    useStore.getState().openDocument('rules');
                  }
                }}
              />
            ) : (
              <SectionCard title={t('ai.proposal')} icon="Sparkles">
                <div className="empty-state">{t('ai.welcomeHint')}</div>
              </SectionCard>
            )}

            <SectionCard title={t('ai.history')} icon="History" testId="ai-proposals-list">
              <div className="list-rows">
                {proposals.map((p) => (
                  <button
                    key={p.id}
                    className={`list-row clickable ${p.id === selected?.id ? 'selected' : ''}`}
                    style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-soft)', textAlign: 'left', width: '100%', borderRadius: 0 }}
                    data-testid={`ai-proposal-item-${p.id}`}
                    onClick={() => selectProposal(p.id)}
                  >
                    <span className={`badge ${proposalTone(p.state)}`}>{t(`ai.proposalState.${p.state}`)}</span>
                    <span className="grow nowrap">{p.title}</span>
                    <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{p.updatedAt.slice(11, 16)}</span>
                  </button>
                ))}
                {proposals.length === 0 && <div className="empty-state">{t('common.empty')}</div>}
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChatBubble({
  msg,
  expandedThinking,
  onToggleThinking,
  expandedTools,
  onToggleTools,
  onOpenProposal,
  onLocate,
  activeProposalId,
}: {
  msg: ChatMessage;
  expandedThinking: boolean;
  onToggleThinking: () => void;
  expandedTools: boolean;
  onToggleTools: () => void;
  onOpenProposal: (id: string) => void;
  onLocate: (loc: NonNullable<ChatMessage['locate']>) => void;
  activeProposalId: string | null;
}) {
  const { t } = useT();
  if (msg.role === 'user') {
    return (
      <div className="ai-msg user" data-testid="ai-msg-user">
        <div className="ai-bubble">
          <div className="ai-line" style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
        </div>
        <div className="ai-avatar user"><Icon name="MousePointer2" size={12} /></div>
      </div>
    );
  }
  const isWelcome = msg.welcome;
  return (
    <div className="ai-msg assistant" data-testid="ai-msg-assistant">
      <div className="ai-avatar"><Icon name="Sparkles" size={13} /></div>
      <div className="ai-bubble">
        {(msg.thinking || msg.toolCalls || msg.thinkingMs) && (
          <div className="ai-msg-meta">
            {msg.thinkingMs !== undefined && (
              <button className="ai-meta-btn" onClick={onToggleThinking} title={t('ai.thinking')}>
                <Icon name="Clock" size={11} /> {t('ai.thinkingTime', { sec: Math.round(msg.thinkingMs / 100) / 10 })}
                <Icon name={expandedThinking ? 'ChevronUp' : 'ChevronDown'} size={11} />
              </button>
            )}
            {msg.toolCalls && msg.toolCalls.length > 0 && (
              <button className="ai-meta-btn" onClick={onToggleTools} data-testid="ai-tools-toggle">
                <Icon name="Activity" size={11} /> {t('ai.toolCalls')} ({msg.toolCalls.length})
                <Icon name={expandedTools ? 'ChevronUp' : 'ChevronDown'} size={11} />
              </button>
            )}
            <span className="badge demo" style={{ height: 16 }}>{t('common.demo')}</span>
          </div>
        )}
        {expandedThinking && msg.thinking && (
          <div className="ai-thinking-steps" data-testid="ai-thinking-steps">
            {msg.thinking.map((step, i) => (
              <div key={i} className="row gap-6">
                <Icon name="Check" size={11} style={{ color: 'var(--success)' }} /> {step}
              </div>
            ))}
          </div>
        )}
        {expandedTools && msg.toolCalls && (
          <div className="ai-toolcalls" data-testid="ai-toolcalls">
            <div className="insp-title" style={{ marginBottom: 4 }}>
              <span className="ico"><Icon name="Activity" size={11} /></span> {t('ai.toolCalls')}
            </div>
            {msg.toolCalls.map((tc) => (
              <div key={tc.id} className="ai-toolcall">
                <span className={`badge ${tc.state === 'done' ? 'success' : tc.state === 'failed' ? 'error' : 'accent'}`}>
                  <Icon name={tc.state === 'done' ? 'Check' : tc.state === 'failed' ? 'X' : 'Loader2'} size={9} /> {t(`ai.tool.${tc.state}`)}
                </span>
                <span className="mono" style={{ fontSize: 'var(--fs-xs)' }}>{tc.displayName}</span>
                <span className="grow dim nowrap" style={{ fontSize: 'var(--fs-xs)' }}>{tc.summary}</span>
                <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>{tc.durationMs}ms</span>
                <span className="badge demo" style={{ height: 15 }}>Demo</span>
              </div>
            ))}
          </div>
        )}
        <RichText content={isWelcome ? t('ai.welcome') + '\n\n' + t('ai.welcomeHint') : msg.content} />
        <div className="row gap-6" style={{ flexWrap: 'wrap', marginTop: 6 }}>
          {msg.at && <span className="dim mono" style={{ fontSize: 'var(--fs-xs)' }}>{msg.at.slice(11, 16)}</span>}
          {msg.proposalId && (
            <button className="btn xs" data-testid="ai-open-proposal" onClick={() => onOpenProposal(msg.proposalId!)}>
              <Icon name="Sparkles" size={11} /> {t('ai.openProposal')}
            </button>
          )}
          {msg.proposalId && activeProposalId === msg.proposalId && <span className="badge purple" style={{ height: 16 }}>{t('ai.openProposal')}</span>}
          {msg.locate && (
            <button className="btn xs" onClick={() => onLocate(msg.locate!)}>
              <Icon name={msg.locate.kind === 'issue' ? 'ShieldAlert' : msg.locate.kind === 'doc' ? 'FileText' : 'Crosshair'} size={11} /> {msg.locate.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProposalCard({
  proposal,
  onApprove,
  onReject,
  onExecute,
  onLocateNet,
  onLocateObject,
}: {
  proposal: AiProposal;
  onApprove: () => void;
  onReject: () => void;
  onExecute: () => void;
  onLocateNet: (id: string) => void;
  onLocateObject: (id: string) => void;
}) {
  const { t } = useT();
  const state = proposal.state;
  const currentIdx = STATE_ORDER.indexOf(state === 'rejected' || state === 'failed' ? 'approved' : state);
  return (
    <div className="panel proposal-card" data-testid="ai-proposal-card" data-state={state}>
      <div className="panel-head">
        <span style={{ display: 'inline-flex', color: 'var(--purple)' }}><Icon name="Sparkles" size={12} /></span>
        <span className="title">{t('ai.proposal')}</span>
        <span className={`badge ${proposalTone(state)}`} data-testid="ai-proposal-state">{t(`ai.proposalState.${state}`)}</span>
      </div>
      <div className="panel-body">
        <div style={{ fontWeight: 650, fontSize: 'var(--fs-lg)', marginBottom: 2 }}>{proposal.title}</div>
        <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginBottom: 8 }}>
          <span className="insp-id">{proposal.id}</span>
        </div>

        {/* lifecycle stepper */}
        <div className="proposal-steps" data-testid="ai-proposal-steps">
          {['draft', 'pending', 'approved', 'executing', 'completed'].map((st) => {
            const idx = STATE_ORDER.indexOf(st as ProposalState);
            const done = idx < currentIdx || state === 'completed';
            const active = idx === currentIdx && state !== 'completed' && state !== 'rejected' && state !== 'failed';
            const failedHere = (state === 'rejected' && st === 'approved') || (state === 'failed' && st === 'executing');
            return (
              <div key={st} className={`pstep ${done ? 'done' : ''} ${active ? 'active' : ''} ${failedHere ? 'failed' : ''}`}>
                <span className="pdot">
                  {failedHere ? <Icon name="X" size={9} /> : done ? <Icon name="Check" size={9} /> : <Icon name={st === 'executing' ? 'Loader2' : 'CircleDot'} size={9} />}
                </span>
                <span className="plabel">{t(`ai.proposalState.${st}`)}</span>
              </div>
            );
          })}
        </div>
        {(state === 'rejected' || state === 'failed') && (
          <div className="badge error" style={{ marginBottom: 8 }}>{t(`ai.proposalState.${state}`)}</div>
        )}

        <div className="ai-proposal-summary" style={{ fontSize: 'var(--fs-md)', marginBottom: 8 }}>{proposal.summary}</div>
        <div className="dim" style={{ fontSize: 'var(--fs-sm)', marginBottom: 8 }}>{proposal.rationale}</div>

        {state === 'pending' && (
          <div className="row gap-8" style={{ marginBottom: 10 }}>
            <button className="btn success" data-testid="ai-approve" onClick={onApprove}>
              <Icon name="Check" size={13} /> {t('ai.proposal.approve')}
            </button>
            <button className="btn danger" data-testid="ai-reject" onClick={onReject}>
              <Icon name="X" size={13} /> {t('ai.proposal.reject')}
            </button>
          </div>
        )}
        {state === 'approved' && (
          <div className="row gap-8" style={{ marginBottom: 10 }}>
            <button className="btn primary" data-testid="ai-execute" onClick={onExecute}>
              <Icon name="Play" size={13} /> {t('ai.proposal.execute')}
            </button>
            <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{t('ai.proposal.demoNote')}</span>
          </div>
        )}
        {state === 'executing' && (
          <div className="row gap-6" style={{ marginBottom: 10 }}>
            <span className="spinner" /> <span>{t('ai.proposalState.executing')}</span>
          </div>
        )}

        <div className="insp-title">
          <span className="ico"><Icon name="GitBranch" size={12} /></span> {t('ai.proposal.changes')}
        </div>
        <div className="proposal-changes" data-testid="ai-proposal-changes">
          {proposal.changes.map((c) => (
            <div key={c.id} className="proposal-change">
              <div className="row gap-6">
                <span className="badge info">{c.kind}</span>
                <span className="mono" style={{ fontWeight: 600 }}>{c.target}</span>
                <span className="dim" style={{ fontSize: 'var(--fs-xs)' }}>{c.description}</span>
              </div>
              <div className="diff-row">
                <span className="diff-before"><Icon name="Minus" size={10} /> {c.before}</span>
                <Icon name="ChevronRight" size={11} style={{ color: 'var(--text-dim)' }} />
                <span className="diff-after"><Icon name="Plus" size={10} /> {c.after}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="two-col" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10, marginTop: 8 }}>
          <div>
            <div className="insp-title">
              <span className="ico"><Icon name="Boxes" size={12} /></span> {t('ai.proposal.impactObjects')}
            </div>
            <div className="chip-row">
              {proposal.impact.objectIds.map((id, i) => (
                <button key={id} className="chip clickable" onClick={() => onLocateObject(id)} title={id}>
                  {proposal.impact.objectLabels[i] ?? id}
                </button>
              ))}
              {proposal.impact.objectIds.length === 0 && <span className="dim">—</span>}
            </div>
          </div>
          <div>
            <div className="insp-title">
              <span className="ico"><Icon name="Cable" size={12} /></span> {t('ai.proposal.impactNets')}
            </div>
            <div className="chip-row">
              {proposal.impact.netIds.map((id, i) => (
                <button key={id} className="chip clickable" onClick={() => onLocateNet(id)} title={id}>
                  {proposal.impact.netLabels[i] ?? id}
                </button>
              ))}
              {proposal.impact.netIds.length === 0 && <span className="dim">—</span>}
            </div>
          </div>
        </div>

        <div className="insp-title" style={{ marginTop: 8 }}>
          <span className="ico"><Icon name="AlertTriangle" size={12} /></span> {t('ai.proposal.risks')}
        </div>
        <div className="chip-row">
          {proposal.impact.risks.map((r, i) => (
            <span key={i} className={`chip risk-${r.level}`} title={r.text}>
              <Icon name={r.level === 'high' ? 'AlertTriangle' : 'Info'} size={10} /> {r.level} · {r.text}
            </span>
          ))}
        </div>

        <div className="divider" />
        <div className="insp-title">
          <span className="ico"><Icon name="Activity" size={12} /></span> {t('ai.proposal.executionLog')}
        </div>
        {proposal.executionLog.length === 0 ? (
          <div className="dim" style={{ fontSize: 'var(--fs-sm)' }}>{t('ai.proposal.emptyLog')}</div>
        ) : (
          <div className="log-list" data-testid="ai-execution-log">
            {proposal.executionLog.map((l, i) => (
              <div key={i} className="log-row">
                <span className="mono dim" style={{ fontSize: 'var(--fs-xs)' }}>{l.at.slice(11, 19)}</span>
                <span className={`tone-${l.kind}`} style={{ display: 'inline-flex' }}>
                  <Icon name={l.kind === 'success' ? 'Check' : l.kind === 'error' ? 'X' : 'Info'} size={11} />
                </span>
                <span style={{ fontSize: 'var(--fs-sm)' }}>{l.message}</span>
              </div>
            ))}
          </div>
        )}
        {proposal.resultNote && (
          <>
            <div className="divider" />
            <div className="insp-title">
              <span className="ico"><Icon name="Info" size={12} /></span> {t('ai.proposal.resultNote')}
            </div>
            <div className="dim" style={{ fontSize: 'var(--fs-sm)' }}>{proposal.resultNote}</div>
          </>
        )}
        <div className="dim" style={{ fontSize: 'var(--fs-xs)', marginTop: 8, display: 'flex', gap: 4, alignItems: 'center' }}>
          <Icon name="AlertTriangle" size={10} /> {t('ai.proposal.demoNote')}
        </div>
      </div>
    </div>
  );
}


