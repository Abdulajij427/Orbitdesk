'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import {
  Ticket,
  bulkUpdateTickets,
  createTicket,
  downloadTicketsCsv,
  getTickets,
} from '@/lib/api';

const STATUS_TABS = ['all', 'open', 'pending', 'resolved', 'closed'] as const;
const SLA_HOURS: Record<Ticket['priority'], number> = {
  urgent: 1,
  high: 4,
  medium: 24,
  low: 48,
};
const PAGE_SIZE = 10;

function getSlaBadge(ticket: Ticket): { label: string; cls: string } {
  if (ticket.status === 'resolved' || ticket.status === 'closed') {
    return { label: 'Met', cls: 'ok' };
  }
  const targetMs = new Date(ticket.created_at).getTime() + SLA_HOURS[ticket.priority] * 3600_000;
  const remainingMin = Math.round((targetMs - Date.now()) / 60_000);
  if (remainingMin < 0) {
    const overdueH = Math.max(1, Math.round(Math.abs(remainingMin) / 60));
    return { label: `Breached ${overdueH}h`, cls: 'breached' };
  }
  if (remainingMin < 120) {
    return { label: `Due ${remainingMin}m`, cls: 'soon' };
  }
  const leftH = Math.round(remainingMin / 60);
  return { label: `${leftH}h left`, cls: 'ok' };
}

export function TicketListPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [status, setStatus] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [subject, setSubject] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [priority, setPriority] = useState<Ticket['priority']>('medium');
  const [tagsInput, setTagsInput] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [page, setPage] = useState(1);

  function buildQuery(currentStatus = status, currentSearch = search, currentPriority = priorityFilter) {
    const params = new URLSearchParams();
    if (currentStatus !== 'all') params.set('status', currentStatus);
    if (currentPriority !== 'all') params.set('priority', currentPriority);
    if (currentSearch.trim()) params.set('search', currentSearch.trim());
    return params.toString() ? `?${params.toString()}` : '';
  }

  async function loadTickets(
    currentStatus = status,
    currentSearch = search,
    currentPriority = priorityFilter
  ) {
    setLoading(true);
    setError('');
    try {
      const data = await getTickets(buildQuery(currentStatus, currentSearch, currentPriority));
      setTickets(data);
      setSelectedIds([]);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets(status, search, priorityFilter);
  }, [status, priorityFilter]);

  const totalPages = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const pagedTickets = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return tickets.slice(start, start + PAGE_SIZE);
  }, [tickets, page]);

  const allPageSelected =
    pagedTickets.length > 0 && pagedTickets.every((t) => selectedIds.includes(t.id));

  function toggleAllOnPage() {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pagedTickets.some((t) => t.id === id)));
    } else {
      const merged = new Set([...selectedIds, ...pagedTickets.map((t) => t.id)]);
      setSelectedIds(Array.from(merged));
    }
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleBulk(payload: { status?: Ticket['status']; priority?: Ticket['priority'] }) {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await bulkUpdateTickets(selectedIds, payload);
      setNotice(`Updated ${res.updated} ticket(s).`);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleExport() {
    setError('');
    try {
      await downloadTicketsCsv(buildQuery());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const tags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await createTicket({
        subject,
        requester_name: requesterName,
        requester_email: requesterEmail,
        priority,
        body,
        ...(tags.length ? { tags } : {}),
      } as Parameters<typeof createTicket>[0]);
      setSubject('');
      setRequesterName('');
      setRequesterEmail('');
      setPriority('medium');
      setTagsInput('');
      setBody('');
      setShowForm(false);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create ticket.');
    }
  }

  return (
    <AppShell
      title="Tickets"
      subtitle="Manage queues, SLA timers, bulk updates, and cited AI replies."
      action={
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="button button-secondary" onClick={handleExport}>
            <Download size={15} /> Export CSV
          </button>
          <button className="button button-primary" onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> New ticket
          </button>
        </div>
      }
    >
      <div className="od-stack">
        {error && <div className="od-error">{error}</div>}
        {notice && <div className="od-alert ok">{notice}</div>}

        {showForm && (
          <form onSubmit={handleCreate} className="od-card od-stack">
            <strong>Create a new ticket</strong>
            <div className="od-grid-3">
              <input
                required
                className="od-input"
                style={{ gridColumn: '1 / -1' }}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ticket subject"
              />
              <input
                required
                className="od-input"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="Customer name"
              />
              <input
                required
                type="email"
                className="od-input"
                value={requesterEmail}
                onChange={(e) => setRequesterEmail(e.target.value)}
                placeholder="Customer email"
              />
              <select
                className="od-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Ticket['priority'])}
              >
                <option value="low">Low priority (48h SLA)</option>
                <option value="medium">Medium priority (24h SLA)</option>
                <option value="high">High priority (4h SLA)</option>
                <option value="urgent">Urgent priority (1h SLA)</option>
              </select>
              <input
                className="od-input"
                style={{ gridColumn: '1 / -1' }}
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Tags (comma-separated, e.g. billing, refund, vip)"
              />
            </div>
            <textarea
              rows={3}
              className="od-textarea"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Initial customer message (optional)"
            />
            <div className="od-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="button button-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="button button-primary">
                Create ticket
              </button>
            </div>
          </form>
        )}

        <div className="od-toolbar">
          <div className="od-tabs">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                className={`od-tab ${status === tab ? 'active' : ''}`}
                onClick={() => setStatus(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="od-select"
              style={{ width: 140 }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <form
              className="od-search-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                loadTickets(status, search, priorityFilter);
              }}
            >
              <Search size={15} />
              <input
                className="od-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search subject or customer..."
              />
            </form>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="od-bulk-bar">
            <strong>{selectedIds.length} selected</strong>
            <div className="od-bulk-actions">
              <button type="button" className="od-chip-btn" disabled={bulkBusy} onClick={() => handleBulk({ status: 'open' })}>
                Open
              </button>
              <button type="button" className="od-chip-btn" disabled={bulkBusy} onClick={() => handleBulk({ status: 'pending' })}>
                Pending
              </button>
              <button type="button" className="od-chip-btn" disabled={bulkBusy} onClick={() => handleBulk({ status: 'resolved' })}>
                Resolve
              </button>
              <button type="button" className="od-chip-btn" disabled={bulkBusy} onClick={() => handleBulk({ status: 'closed' })}>
                Close
              </button>
              <select
                className="od-role-select"
                defaultValue=""
                disabled={bulkBusy}
                onChange={(e) => {
                  if (e.target.value) {
                    handleBulk({ priority: e.target.value as Ticket['priority'] });
                    e.target.value = '';
                  }
                }}
              >
                <option value="">Set priority...</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
        )}

        <div className="od-card od-table-wrap">
          <table className="od-table">
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input type="checkbox" checked={allPageSelected} onChange={toggleAllOnPage} />
                </th>
                <th>Subject</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Priority</th>
                <th>SLA</th>
                <th>Assignee</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28 }}>
                    Loading tickets...
                  </td>
                </tr>
              ) : pagedTickets.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, opacity: 0.7 }}>
                    No tickets found. Create your first ticket above.
                  </td>
                </tr>
              ) : (
                pagedTickets.map((t) => {
                  const sla = getSlaBadge(t);
                  return (
                    <tr key={t.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(t.id)}
                          onChange={() => toggleOne(t.id)}
                        />
                      </td>
                      <td>
                        <Link href={`/tickets/${t.id}`} className="od-link">
                          {t.subject}
                        </Link>
                        {t.tags?.length > 0 && (
                          <div className="od-tags-row">
                            {t.tags.slice(0, 3).map((tag) => (
                              <span key={tag} className="od-tag-chip">{tag}</span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{t.requester_name}</div>
                        <div className="od-muted">{t.requester_email}</div>
                      </td>
                      <td><span className={`od-badge ${t.status}`}>{t.status}</span></td>
                      <td><span className={`od-badge ${t.priority}`}>{t.priority}</span></td>
                      <td><span className={`od-sla ${sla.cls}`}>{sla.label}</span></td>
                      <td>{t.assignee_name || 'Unassigned'}</td>
                      <td className="od-muted">{new Date(t.updated_at).toLocaleDateString()}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {!loading && tickets.length > PAGE_SIZE && (
            <div className="od-pagination">
              <span className="od-muted">
                Page {page} of {totalPages} ({tickets.length} tickets)
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="od-chip-btn"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  className="od-chip-btn"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}