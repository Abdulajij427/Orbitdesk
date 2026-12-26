'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Lock,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import {
  AIReplyResponse,
  Agent,
  Ticket,
  generateAiReply,
  getAgents,
  getTicket,
  postTicketMessage,
  submitAiFeedback,
  updateTicket,
} from '@/lib/api';

export function TicketDetailPage({ ticketId }: { ticketId: string }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [replyBody, setReplyBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState<AIReplyResponse | null>(null);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [ticketData, agentData] = await Promise.all([
        getTicket(ticketId),
        getAgents(),
      ]);
      setTicket(ticketData);
      setAgents(agentData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ticket.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [ticketId]);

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
    if (!ticket || !replyBody.trim()) return;
    setSending(true);
    setError('');
    try {
      const msg = await postTicketMessage(ticket.id, {
        body: replyBody.trim(),
        is_internal: isInternal,
      });
      setTicket({
        ...ticket,
        messages: [...ticket.messages, msg],
        updated_at: msg.created_at,
      });
      setReplyBody('');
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

  async function handleFeedback(rating: 'up' | 'down') {
    if (!ticket || !aiReply) return;
    try {
      setAiReply(await submitAiFeedback(ticket.id, { log_id: aiReply.id, rating }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback.');
    }
  }

  return (
    <AppShell
      title={ticket ? ticket.subject : 'Ticket'}
      subtitle={ticket ? `${ticket.requester_name} · ${ticket.requester_email}` : 'Loading conversation...'}
      action={
        ticket ? (
          <button
            className="button button-primary"
            onClick={handleGenerateAi}
            disabled={aiLoading}
          >
            <Sparkles size={16} />
            {aiLoading ? 'Drafting AI reply...' : 'Generate AI Reply'}
          </button>
        ) : null
      }
    >
      <div className="od-stack">
        <Link href="/tickets" className="od-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: 'fit-content' }}>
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
                    <div key={msg.id} className={`od-thread-item ${msg.is_internal ? 'internal' : ''}`}>
                      <div className="od-thread-head">
                        <div className="od-actions">
                          <strong>{msg.author_name}</strong>
                          {msg.is_internal && (
                            <span className="od-badge open">
                              <Lock size={11} /> Internal note
                            </span>
                          )}
                        </div>
                        <span className="od-muted">{new Date(msg.created_at).toLocaleString()}</span>
                      </div>
                      <p className="od-thread-body">{msg.body}</p>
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
                      <span className="od-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                        <BookOpen size={13} /> CITED SOURCES
                      </span>
                      <div className="od-grid-2">
                        {aiReply.citations.map((cite) => (
                          <div key={`${cite.article_id}-${cite.chunk_index}`} className="od-cite-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                              <strong>[{cite.id}] {cite.title}</strong>
                              <span className="od-muted" style={{ textTransform: 'uppercase' }}>{cite.source_type}</span>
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
                    Public Reply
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

                <div className="od-actions" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="button button-primary" disabled={sending || !replyBody.trim()}>
                    <Send size={15} />
                    {sending ? 'Sending...' : isInternal ? 'Add Note' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>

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
                  onChange={(e) => handleUpdate({ priority: e.target.value as Ticket['priority'] })}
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
                  onChange={(e) => handleUpdate({ assignee: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">Unassigned</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} ({agent.role})
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ borderTop: '1px solid var(--border, rgba(255,255,255,0.08))', paddingTop: 12 }} className="od-muted">
                <div>Created: {new Date(ticket.created_at).toLocaleString()}</div>
                <div>Updated: {new Date(ticket.updated_at).toLocaleString()}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
