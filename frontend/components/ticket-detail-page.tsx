'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  Lock,
  Paperclip,
  Send,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import {
  AIReplyResponse,
  Agent,
  ProposedAction,
  Ticket,
  approveAction,
  generateAiReply,
  getActions,
  getAgents,
  getTicket,
  postTicketMessage,
  proposeTicketActions,
  rejectAction,
  submitAiFeedback,
  updateTicket,
} from '@/lib/api';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TicketDetailPage({ ticketId }: { ticketId: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [replyBody, setReplyBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState<AIReplyResponse | null>(null);
  const [scanningActions, setScanningActions] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ticketData, agentData, actionData] = await Promise.all([
        getTicket(ticketId),
        getAgents(),
        getActions(`?ticket=${ticketId}`),
      ]);
      setTicket(ticketData);
      setAgents(agentData);
      setActions(actionData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ticket.');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleUpdate(patch: Partial<Pick<Ticket, 'status' | 'priority' | 'assignee'>>) {
    if (!ticket) return;
    setError('');
    try {
      const updated = await updateTicket(ticket.id, patch);
      setTicket(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update ticket.');
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket || (!replyBody.trim() && files.length === 0)) return;
    setSending(true);
    setError('');
    try {
      const msg = await postTicketMessage(ticket.id, {
        body: replyBody.trim() || '(Attachment)',
        is_internal: isInternal,
        files,
      });
      setTicket({
        ...ticket,
        messages: [...ticket.messages, msg],
        updated_at: msg.created_at,
      });
      setReplyBody('');
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleGenerateAi() {
    if (!ticket) return;
    setAiLoading(true);
    setError('');
    try {
      setAiReply(await generateAiReply(ticket.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI reply generation failed.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleScanActions() {
    if (!ticket) return;
    setScanningActions(true);
    setError('');
    try {
      const created = await proposeTicketActions(ticket.id);
      setActions((prev) => [...created, ...prev]);
      window.dispatchEvent(new Event('orbitdesk:org-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan ticket for actions.');
    } finally {
      setScanningActions(false);
    }
  }

  async function handleApproveAction(actionItem: ProposedAction) {
    setBusyActionId(actionItem.id);
    setError('');
    try {
      await approveAction(actionItem.id);
      await loadData();
      window.dispatchEvent(new Event('orbitdesk:org-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleRejectAction(actionItem: ProposedAction) {
    setBusyActionId(actionItem.id);
    setError('');
    try {
      const updated = await rejectAction(actionItem.id);
      setActions((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      window.dispatchEvent(new Event('orbitdesk:org-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleFeedback(rating: 'up' | 'down') {
    if (!ticket || !aiReply) return;
    try {
      setAiReply(await submitAiFeedback(ticket.id, { log_id: aiReply.id, rating }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback.');
    }
  }

  const pendingActions = actions.filter((a) => a.status === 'pending');

  return (
    <AppShell
      title={ticket ? ticket.subject : 'Ticket'}
      subtitle={
        ticket
          ? `${ticket.reference_code ? `[${ticket.reference_code}] ` : ''}${ticket.requester_name} · ${ticket.requester_email}`
          : 'Loading conversation...'
      }
      action={
        ticket ? (
          <div className="od-actions">
            <button
              className="button button-secondary"
              onClick={handleScanActions}
              disabled={scanningActions}
            >
              <ShieldAlert size={15} />
              {scanningActions ? 'Scanning...' : 'Scan Actions'}
            </button>
            <button
              className="button button-primary"
              onClick={handleGenerateAi}
              disabled={aiLoading}
            >
              <Sparkles size={16} />
              {aiLoading ? 'Drafting AI reply...' : 'Generate AI Reply'}
            </button>
          </div>
        ) : null
      }
    >
      <div className="od-stack">
        <Link
          href="/tickets"
          className="od-link"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: 'fit-content' }}
        >
          <ArrowLeft size={15} /> Back to tickets
        </Link>

        {error && <div className="od-error">{error}</div>}

        {loading ? (
          <div className="od-card">Loading conversation...</div>
        ) : !ticket ? (
          <div className="od-card">Ticket not found.</div>
        ) : (
          <div className="od-detail-grid">
            <div className="od-stack">
              <div className="od-card" style={{ padding: 0, overflow: 'hidden' }}>
                {ticket.messages.length === 0 ? (
                  <div style={{ padding: 20, opacity: 0.7 }}>
                    No messages yet. Send a reply or add an internal note below.
                  </div>
                ) : (
                  ticket.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`od-thread-item ${msg.is_internal ? 'internal' : ''}`}
                    >
                      <div className="od-thread-head">
                        <div className="od-actions" style={{ flexWrap: 'wrap' }}>
                          <strong>{msg.author_name}</strong>
                          {msg.is_internal ? (
                            <span className="od-badge open">
                              <Lock size={11} /> Internal note
                            </span>
                          ) : (
                            <span className="od-badge pending" style={{ textTransform: 'uppercase' }}>
                              {msg.direction === 'inbound' ? 'Inbound' : 'Outbound'} · {msg.channel || ticket.channel || 'api'}
                            </span>
                          )}
                          {!msg.is_internal && msg.delivery_status && (
                            <span className="od-muted" style={{ fontSize: 11 }}>
                              ({msg.delivery_status})
                            </span>
                          )}
                        </div>
                        <span className="od-muted">{new Date(msg.created_at).toLocaleString()}</span>
                      </div>
                      <p className="od-thread-body">{msg.body}</p>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                          {msg.attachments.map((att) => (
                            <a
                              key={att.id}
                              href={att.url || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="button button-secondary"
                              style={{ fontSize: 12, padding: '5px 10px', textDecoration: 'none' }}
                            >
                              <Download size={13} />
                              {att.filename} ({formatBytes(att.file_size)})
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {aiReply && (
                <div className="od-ai-card">
                  <div className="od-toolbar">
                    <div className="od-actions">
                      <Sparkles size={16} color="#818cf8" />
                      <strong>AI Suggested Reply</strong>
                      <span className="od-badge pending">
                        Confidence {Math.round(aiReply.confidence * 100)}%
                      </span>
                      <span className="od-muted">{aiReply.model}</span>
                    </div>
                    <div className="od-actions">
                      <button
                        type="button"
                        className={`od-icon-btn ${aiReply.rating === 'up' ? 'up' : ''}`}
                        onClick={() => handleFeedback('up')}
                        title="Helpful"
                      >
                        <ThumbsUp size={15} />
                      </button>
                      <button
                        type="button"
                        className={`od-icon-btn ${aiReply.rating === 'down' ? 'down' : ''}`}
                        onClick={() => handleFeedback('down')}
                        title="Needs work"
                      >
                        <ThumbsDown size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="od-confidence-bar">
                    <div
                      className="od-confidence-fill"
                      style={{ width: `${Math.round(aiReply.confidence * 100)}%` }}
                    />
                  </div>

                  <p className="od-ai-draft">{aiReply.draft}</p>

                  {aiReply.citations.length > 0 && (
                    <div className="od-stack" style={{ gap: 8 }}>
                      <span
                        className="od-muted"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      >
                        <BookOpen size={13} /> CITED SOURCES
                      </span>
                      <div className="od-grid-2">
                        {aiReply.citations.map((cite) => (
                          <div
                            key={`${cite.article_id}-${cite.chunk_index}`}
                            className="od-cite-card"
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 8,
                                marginBottom: 4,
                              }}
                            >
                              <strong>
                                [{cite.id}] {cite.title}
                              </strong>
                              <span className="od-muted" style={{ textTransform: 'uppercase' }}>
                                {cite.source_type}
                              </span>
                            </div>
                            <span className="od-muted">{cite.excerpt}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => {
                        setIsInternal(false);
                        setReplyBody(aiReply.draft);
                      }}
                    >
                      Use in reply composer
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleSendMessage} className="od-card od-stack">
                <div className="od-tabs">
                  <button
                    type="button"
                    className={`od-tab ${!isInternal ? 'active' : ''}`}
                    onClick={() => setIsInternal(false)}
                  >
                    Public Reply {ticket.channel === 'email' ? '(Threaded Email)' : ''}
                  </button>
                  <button
                    type="button"
                    className={`od-tab ${isInternal ? 'active' : ''}`}
                    onClick={() => setIsInternal(true)}
                  >
                    Internal Note
                  </button>
                </div>

                <textarea
                  rows={5}
                  className="od-textarea"
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={
                    isInternal
                      ? 'Write a private note visible only to your team...'
                      : 'Write your reply to the customer...'
                  }
                />

                {files.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {files.map((f, idx) => (
                      <span
                        key={`${f.name}-${idx}`}
                        className="od-badge pending"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        {f.name} ({formatBytes(f.size)})
                        <button
                          type="button"
                          onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                          style={{
                            border: 0,
                            background: 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="od-actions" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const selected = Array.from(e.target.files || []);
                        if (selected.length > 0) setFiles((prev) => [...prev, ...selected]);
                      }}
                    />
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={15} /> Attach files
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={sending || (!replyBody.trim() && files.length === 0)}
                  >
                    <Send size={15} />
                    {sending ? 'Sending...' : isInternal ? 'Add Note' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>

            <div className="od-stack">
              <div className="od-card od-stack">
                <strong>Ticket Properties</strong>

                <label className="od-field">
                  Status
                  <select
                    className="od-select"
                    value={ticket.status}
                    onChange={(e) => handleUpdate({ status: e.target.value as Ticket['status'] })}
                  >
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>

                <label className="od-field">
                  Priority
                  <select
                    className="od-select"
                    value={ticket.priority}
                    onChange={(e) =>
                      handleUpdate({ priority: e.target.value as Ticket['priority'] })
                    }
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>

                <label className="od-field">
                  Assignee
                  <select
                    className="od-select"
                    value={ticket.assignee ?? ''}
                    onChange={(e) =>
                      handleUpdate({ assignee: e.target.value ? Number(e.target.value) : null })
                    }
                  >
                    <option value="">Unassigned</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.name} ({agent.role})
                      </option>
                    ))}
                  </select>
                </label>

                <div
                  style={{
                    borderTop: '1px solid var(--border, rgba(255,255,255,0.08))',
                    paddingTop: 12,
                  }}
                  className="od-muted"
                >
                  <div>Ref: {ticket.reference_code || '—'}</div>
                  <div>Channel: {ticket.channel || 'api'}</div>
                  <div>Created: {new Date(ticket.created_at).toLocaleString()}</div>
                  <div>Updated: {new Date(ticket.updated_at).toLocaleString()}</div>
                </div>
              </div>

              {/* Inline HITL Approvals Card */}
              <div className="od-card od-stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>AI Actions ({pendingActions.length} pending)</strong>
                  <Link href="/approvals" className="od-link" style={{ fontSize: 12 }}>
                    Open queue
                  </Link>
                </div>

                {actions.length === 0 ? (
                  <span className="od-muted" style={{ fontSize: 12 }}>
                    No proposed actions yet. Click <strong>Scan Actions</strong> to detect refund/escalation intents.
                  </span>
                ) : (
                  actions.slice(0, 4).map((act) => (
                    <div
                      key={act.id}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        border: '1px solid var(--border, rgba(255,255,255,0.08))',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{act.title}</div>
                      <div className="od-muted" style={{ fontSize: 11 }}>
                        {act.risk_level.toUpperCase()} · {act.status.replaceAll('_', ' ')}
                      </div>
                      {act.status === 'pending' && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="button button-primary"
                            style={{ flex: 1, fontSize: 12, padding: '5px 8px' }}
                            disabled={busyActionId === act.id}
                            onClick={() => handleApproveAction(act)}
                          >
                            <CheckCircle2 size={12} /> Approve
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            style={{ flex: 1, fontSize: 12, padding: '5px 8px' }}
                            disabled={busyActionId === act.id}
                            onClick={() => handleRejectAction(act)}
                          >
                            <XCircle size={12} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}