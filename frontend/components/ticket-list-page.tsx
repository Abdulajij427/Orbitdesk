'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Ticket, createTicket, getTickets } from '@/lib/api';

const STATUS_TABS = ['all', 'open', 'pending', 'resolved', 'closed'] as const;

export function TicketListPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [status, setStatus] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [subject, setSubject] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [priority, setPriority] = useState<Ticket['priority']>('medium');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  async function loadTickets(currentStatus = status, currentSearch = search) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (currentStatus !== 'all') params.set('status', currentStatus);
      if (currentSearch.trim()) params.set('search', currentSearch.trim());
      const query = params.toString() ? `?${params.toString()}` : '';
      setTickets(await getTickets(query));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [status]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await createTicket({
        subject,
        requester_name: requesterName,
        requester_email: requesterEmail,
        priority,
        body,
      });
      setSubject('');
      setRequesterName('');
      setRequesterEmail('');
      setPriority('medium');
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
      subtitle="Click any ticket to open the conversation thread and draft cited AI replies."
      action={
        <button className="button button-primary" onClick={() => setShowForm((v) => !v)}>
          <Plus size={16} /> New ticket
        </button>
      }
    >
      <div className="od-stack">
        {error && <div className="od-error">{error}</div>}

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
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
                <option value="urgent">Urgent priority</option>
              </select>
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

          <form
            className="od-search-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              loadTickets(status, search);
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

        <div className="od-card od-table-wrap">
          <table className="od-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28 }}>
                    Loading tickets...
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, opacity: 0.7 }}>
                    No tickets found. Create your first ticket above.
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/tickets/${t.id}`} className="od-link">
                        {t.subject}
                      </Link>
                    </td>
                    <td>
                      <div>{t.requester_name}</div>
                      <div className="od-muted">{t.requester_email}</div>
                    </td>
                    <td><span className={`od-badge ${t.status}`}>{t.status}</span></td>
                    <td><span className={`od-badge ${t.priority}`}>{t.priority}</span></td>
                    <td>{t.assignee_name || 'Unassigned'}</td>
                    <td className="od-muted">{new Date(t.updated_at).toLocaleDateString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
