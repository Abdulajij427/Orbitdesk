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
      const res = await generateAiReply(ticket.id);
      setAiReply(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI reply generation failed.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleFeedback(rating: 'up' | 'down') {
    if (!ticket || !aiReply) return;
    try {
      const updated = await submitAiFeedback(ticket.id, {
        log_id: aiReply.id,
        rating,
      });
      setAiReply(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save feedback.');
    }
  }

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Loading ticket...</div>;
  }

  if (!ticket) {
    return (
      <div className="p-6 space-y-3">
        <p className="text-sm text-rose-600">{error || 'Ticket not found.'}</p>
        <Link href="/tickets" className="inline-flex items-center gap-2 text-sm text-indigo-600 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to tickets
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/tickets"
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> Back to tickets
          </Link>
          <h1 className="text-2xl font-semibold text-slate-900">{ticket.subject}</h1>
          <p className="text-sm text-slate-500">
            {ticket.requester_name} · {ticket.requester_email}
          </p>
        </div>
        <button
          onClick={handleGenerateAi}
          disabled={aiLoading}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          {aiLoading ? 'Drafting AI reply...' : 'Generate AI Reply'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Conversation Column */}
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {ticket.messages.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No messages yet. Send a reply or add an internal note below.
              </div>
            ) : (
              ticket.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-5 ${msg.is_internal ? 'bg-amber-50/70' : 'bg-white'}`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">
                        {msg.author_name}
                      </span>
                      {msg.is_internal && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                          <Lock className="h-3 w-3" /> Internal note
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">
                      {new Date(msg.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {msg.body}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* AI Cited Reply Card */}
          {aiReply && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-sm font-semibold text-indigo-950">AI Suggested Reply</h2>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
                    Confidence: {Math.round(aiReply.confidence * 100)}%
                  </span>
                  <span className="text-xs text-slate-500">{aiReply.model}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleFeedback('up')}
                    className={`rounded-md p-1.5 border ${
                      aiReply.rating === 'up'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                    }`}
                    title="Helpful"
                  >
                    <ThumbsUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFeedback('down')}
                    className={`rounded-md p-1.5 border ${
                      aiReply.rating === 'down'
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                    }`}
                    title="Needs work"
                  >
                    <ThumbsDown className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <p className="whitespace-pre-wrap rounded-lg border border-indigo-100 bg-white p-4 text-sm text-slate-800">
                {aiReply.draft}
              </p>

              {aiReply.citations.length > 0 && (
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <BookOpen className="h-3.5 w-3.5" /> Cited Sources
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {aiReply.citations.map((cite) => (
                      <div
                        key={`${cite.article_id}-${cite.chunk_index}`}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 font-medium text-slate-900">
                          <span className="truncate">
                            [{cite.id}] {cite.title}
                          </span>
                          <span className="uppercase text-[10px] text-slate-400">
                            {cite.source_type}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-slate-600">{cite.excerpt}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsInternal(false);
                  setReplyBody(aiReply.draft);
                }}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
              >
                Use in reply composer
              </button>
            </div>
          )}

          {/* Reply Composer */}
          <form
            onSubmit={handleSendMessage}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => setIsInternal(false)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  !isInternal
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Public Reply
              </button>
              <button
                type="button"
                onClick={() => setIsInternal(true)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                  isInternal
                    ? 'bg-amber-500 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Lock className="h-3.5 w-3.5" /> Internal Note
              </button>
            </div>

            <textarea
              rows={5}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={
                isInternal
                  ? 'Write a private note visible only to your team...'
                  : 'Write your reply to the customer...'
              }
              className={`w-full rounded-lg border p-3 text-sm outline-none focus:ring-2 ${
                isInternal
                  ? 'border-amber-200 bg-amber-50/40 focus:ring-amber-300'
                  : 'border-slate-200 focus:ring-indigo-300'
              }`}
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sending || !replyBody.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sending ? 'Sending...' : isInternal ? 'Add Note' : 'Send Reply'}
              </button>
            </div>
          </form>
        </div>

        {/* Properties Sidebar */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Ticket Properties</h2>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-500">Status</span>
              <select
                value={ticket.status}
                onChange={(e) => handleUpdate({ status: e.target.value as Ticket['status'] })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="open">Open</option>
                <option value="pending">Pending</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-500">Priority</span>
              <select
                value={ticket.priority}
                onChange={(e) => handleUpdate({ priority: e.target.value as Ticket['priority'] })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-500">Assignee</span>
              <select
                value={ticket.assignee ?? ''}
                onChange={(e) =>
                  handleUpdate({ assignee: e.target.value ? Number(e.target.value) : null })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Unassigned</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} ({agent.role})
                  </option>
                ))}
              </select>
            </label>

            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 space-y-1">
              <p>Created: {new Date(ticket.created_at).toLocaleString()}</p>
              <p>Updated: {new Date(ticket.updated_at).toLocaleString()}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
