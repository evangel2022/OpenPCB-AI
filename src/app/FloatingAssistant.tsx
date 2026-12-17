// SPDX-License-Identifier: Apache-2.0
// Global floating AI assistant: a fixed launcher in the bottom-right corner + a floating,
// draggable panel that hosts the existing demo chat/proposal workflow. The panel is an
// overlay over the workspace (not a document tab) so it never resets the PCB/schematic view.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/state/store';
import { useT } from './i18n';
import { Icon } from './icons';
import { ChatBubble, ProposalCard } from '../pages/AssistantPage';
import type { ChatMessage, ProposalState } from '../core/model/entities';

function toneForState(state: ProposalState): string {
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
    case 'failed':
      return 'error';
  }
}

const PANEL_W = 460;
const PANEL_H = 620;

export function FloatingAssistant() {
  const { t } = useT();
  const aiOpen = useStore((s) => s.ui.aiOpen);
  const aiCollapsed = useStore((s) => s.ui.aiCollapsed);
  const panelX = useStore((s) => s.ui.aiPanelX);
  const panelY = useStore((s) => s.ui.aiPanelY);
  const aiInput = useStore((s) => s.ui.aiInput);
  const aiBusy = useStore((s) => s.ui.aiBusy);
  const conversation = useStore((s) => s.data.conversation);
  const proposals = useStore((s) => s.data.proposals);
  const selectedProposalId = useStore((s) => s.ui.selectedProposalId);
  const toggleAiPanel = useStore((s) => s.toggleAiPanel);
  const closeAiPanel = useStore((s) => s.closeAiPanel);
  const toggleAiCollapsed = useStore((s) => s.toggleAiCollapsed);
  const setAiPanelPos = useStore((s) => s.setAiPanelPos);
  const setAiInput = useStore((s) => s.setAiInput);
  const sendAiMessage = useStore((s) => s.sendAiMessage);
  const selectProposal = useStore((s) => s.selectProposal);
  const approveProposal = useStore((s) => s.approveProposal);
  const rejectProposal = useStore((s) => s.rejectProposal);
  const executeProposal = useStore((s) => s.executeProposal);
  const newConversation = useStore((s) => s.newConversation);

  const [expandedMsgId, setExpandedMsgId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [tab, setTab] = useState<'chat' | 'proposal'>('chat');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  const pendingCount = proposals.filter((p) => p.state === 'pending').length;
  const selected = useMemo(
    () => proposals.find((p) => p.id === selectedProposalId) ?? proposals.find((p) => p.state === 'pending') ?? proposals[0],
    [proposals, selectedProposalId],
  );

  // Keep the panel inside the viewport even after resize; default to the bottom-right corner.
  const [size, setSize] = useState({ w: typeof window !== 'undefined' ? window.innerWidth : 1600, h: typeof window !== 'undefined' ? window.innerHeight : 900 });
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const defaultX = Math.max(16, size.w - PANEL_W - 24);
  const defaultY = Math.max(16, size.h - PANEL_H - 96);
  const effectiveX = panelX || defaultX;
  const effectiveY = panelY || defaultY;
  const clampedX = Math.min(Math.max(8, effectiveX), Math.max(8, size.w - 60));
  const clampedY = Math.min(Math.max(8, effectiveY), Math.max(8, size.h - 60));

  // Escape closes the panel (only when focus is not inside an input/textarea).
  useEffect(() => {
    if (!aiOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // If a modal dialog is open, let its own Escape handler run.
      if (useStore.getState().ui.confirm || useStore.getState().ui.shortcutsOpen || useStore.getState().ui.projectDialogOpen || useStore.getState().ui.addComponentOpen) return;
      e.preventDefault();
      closeAiPanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aiOpen, closeAiPanel]);

  // Autoscroll the message list on new messages.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversation.messages.length, aiBusy, aiOpen, tab]);

  const submit = () => {
    const text = aiInput.trim();
    if (!text || aiBusy) return;
    void sendAiMessage(text);
    setTab('chat');
  };

  const locate = (loc: NonNullable<ChatMessage['locate']>) => {
    if (loc.kind === 'issue' && loc.id) useStore.getState().locateIssue(loc.id);
    else if (loc.kind === 'doc' && loc.id && loc.id !== 'ai') useStore.getState().openDocument(loc.id as never);
    else if (loc.kind === 'net' && loc.id) {
      useStore.getState().openDocument('pcb');
      useStore.getState().setActiveNet(loc.id);
    } else if (loc.kind === 'object' && loc.id) {
      useStore.getState().openDocument('pcb');
      useStore.getState().select({ type: 'footprint', ids: [loc.id] });
    }
  };

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea, select, a')) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    dragRef.current = { dx: sx - clampedX, dy: sy - clampedY };
    const onMove = (ev: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const nx = Math.min(Math.max(8, ev.clientX - d.dx), Math.max(8, window.innerWidth - 60));
      const ny = Math.min(Math.max(8, ev.clientY - d.dy), Math.max(8, window.innerHeight - 60));
      setAiPanelPos(nx, ny);
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <>
      {/* Launcher: fixed bottom-right, above the status bar, never over the main canvas controls. */}
      <button
        className={`ai-fab ${aiOpen ? 'active' : ''}`}
        data-testid="ai-launcher"
        aria-label={t('ai.launcher')}
        aria-expanded={aiOpen}
        title={t('ai.launcher')}
        onClick={toggleAiPanel}
      >
        <span className="ai-fab-icon"><Icon name="Sparkles" size={18} /></span>
        {pendingCount > 0 && !aiOpen && (
          <span className="ai-fab-badge" data-testid="ai-launcher-badge">{pendingCount}</span>
        )}
      </button>

      {aiOpen && (
        <div
          ref={panelRef}
          className={`ai-float ${aiCollapsed ? 'collapsed' : ''}`}
          data-testid="ai-floating-panel"
          data-collapsed={aiCollapsed ? 'true' : 'false'}
          style={{ left: clampedX, top: clampedY, width: PANEL_W, height: aiCollapsed ? undefined : Math.min(PANEL_H, size.h - clampedY - 16) }}
          role="dialog"
          aria-label={t('ai.title')}
        >
          {/* Title bar (drag handle) */}
          <div className="ai-float-head" onMouseDown={startDrag} data-testid="ai-floating-head" title={t('ai.dragHint')}>
            <span className="ai-float-title">
              <Icon name="Sparkles" size={13} />
              <span>{t('ai.title')}</span>
              <span className="badge purple" style={{ height: 16 }}>Demo</span>
            </span>
            <span className="ai-float-actions">
              <button className="ai-icon-btn" data-testid="ai-float-new" title={t('ai.newChat')} onClick={newConversation}>
                <Icon name="Plus" size={13} />
              </button>
              <button className="ai-icon-btn" data-testid="ai-float-collapse" title={aiCollapsed ? t('ai.expand') : t('ai.collapse')} onClick={toggleAiCollapsed}>
                <Icon name={aiCollapsed ? 'ChevronUp' : 'ChevronDown'} size={13} />
              </button>
              <button className="ai-icon-btn" data-testid="ai-float-close" title={t('ai.close')} onClick={closeAiPanel}>
                <Icon name="X" size={13} />
              </button>
            </span>
          </div>

          {!aiCollapsed && (
            <>
              <div className="ai-float-tabs" data-testid="ai-float-tabs">
                <button className={tab === 'chat' ? 'active' : ''} data-testid="ai-float-tab-chat" onClick={() => setTab('chat')}>
                  <Icon name="MessageSquare" size={12} /> {t('ai.tabChat')}
                </button>
                <button className={tab === 'proposal' ? 'active' : ''} data-testid="ai-float-tab-proposal" onClick={() => setTab('proposal')}>
                  <Icon name="Sparkles" size={12} /> {t('ai.proposal')}
                  {pendingCount > 0 && <span className="badge warning" style={{ height: 15 }}>{pendingCount}</span>}
                </button>
                <span style={{ flex: 1 }} />
                <span className="badge demo" style={{ height: 16 }}>{t('ai.demoShort')}</span>
              </div>

              {tab === 'chat' && (
                <>
                  <div className="ai-float-messages" ref={scrollRef} data-testid="ai-messages">
                    {conversation.messages.map((msg) => (
                      <ChatBubble
                        key={msg.id}
                        msg={msg}
                        expandedThinking={!!expandedThinking[msg.id]}
                        onToggleThinking={() => setExpandedThinking((e) => ({ ...e, [msg.id]: !e[msg.id] }))}
                        expandedTools={expandedMsgId === msg.id}
                        onToggleTools={() => setExpandedMsgId((cur) => (cur === msg.id ? null : msg.id))}
                        onOpenProposal={(pid) => {
                          selectProposal(pid);
                          setTab('proposal');
                        }}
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

                  <div className="ai-float-suggestions" data-testid="ai-suggestions">
                    {[t('ai.suggestion1'), t('ai.suggestion2'), t('ai.suggestion3'), t('ai.suggestion4')].slice(0, 3).map((sug) => (
                      <button key={sug} className="chip clickable" onClick={() => setAiInput(sug)}>
                        <Icon name="Sparkles" size={10} /> {sug}
                      </button>
                    ))}
                  </div>

                  <div className="ai-composer ai-float-composer">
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
                  <div className="dim ai-float-foot">{t('ai.demoNotice')}</div>
                </>
              )}

              {tab === 'proposal' && (
                <div className="ai-float-proposal" data-testid="ai-float-proposal">
                  <div className="ai-float-proposal-list" data-testid="ai-proposals-list">
                    {proposals.map((p) => (
                      <button
                        key={p.id}
                        className={`ai-prop-row ${p.id === selected?.id ? 'selected' : ''}`}
                        data-testid={`ai-proposal-item-${p.id}`}
                        onClick={() => selectProposal(p.id)}
                      >
                        <span className={`badge ${toneForState(p.state)}`}>{t(`ai.proposalState.${p.state}`)}</span>
                        <span className="grow nowrap">{p.title}</span>
                        <span className="dim mono" style={{ fontSize: 'var(--fs-xs)' }}>{p.updatedAt.slice(11, 16)}</span>
                      </button>
                    ))}
                    {proposals.length === 0 && <div className="empty-state">{t('common.empty')}</div>}
                  </div>
                  <div className="ai-float-proposal-card">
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
                      <div className="empty-state">{t('ai.welcomeHint')}</div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
