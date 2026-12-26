"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, Bot, CheckCircle2, Clock3, MessageSquare, Plus, Ticket as TicketIcon } from "lucide-react";
import { AppShell } from "./app-shell";
import { getDashboard, token, type Ticket } from "@/lib/api";

function Stat({ label, value, icon: Icon, accent }: { label: string; value: string; icon: typeof TicketIcon; accent: string }) {
  return (
    <div className="stat-card">
      <div className="stat-top"><span>{label}</span><span className={`stat-icon ${accent}`}><Icon size={17} /></span></div>
      <div className="stat-value">{value}</div>
      <div className="stat-foot">Live workspace data</div>
    </div>
  );
}

function Badge({ status }: { status: Ticket['status'] }) {
  return <span className={`status-badge status-${status === 'resolved' ? 'solved' : status}`}><i />{status}</span>;
}

export function Dashboard() {
  const [data, setData] = useState<{
    total_tickets: number;
    open_tickets: number;
    pending_tickets: number;
    resolved_tickets: number;
    ai_assisted_replies: number;
    recent_tickets: Ticket[];
  } | null>(null);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    if (!token()) {
      router.replace('/auth');
      return;
    }
    getDashboard()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Connect your workspace to see live support metrics.'));
  }, [router]);

  const recent = data?.recent_tickets ?? [];

  return (
    <AppShell
      title="Overview"
      subtitle="A real-time view of the conversations your team is moving forward."
      action={<Link href="/tickets" className="button button-primary"><Plus size={16} /> Create ticket</Link>}
    >
      <div className="welcome-banner">
        <div className="welcome-orb"><Bot size={23} /></div>
        <div className="welcome-copy">
          <strong>Support intelligence, in one calm workspace.</strong>
          <span>Create tickets, build your private knowledge base, and draft context-aware replies without leaving OrbitDesk.</span>
        </div>
        <Link href="/knowledge" className="banner-link">Open knowledge base <ArrowUpRight size={14} /></Link>
      </div>

      {error && <p className="api-notice">{error}</p>}

      <div className="section-toolbar">
        <div><h2>Support overview</h2><span className="section-hint">Current workspace performance</span></div>
      </div>

      <div className="stats-grid">
        <Stat label="Total tickets" value={String(data?.total_tickets ?? '—')} icon={TicketIcon} accent="blue" />
        <Stat label="Open tickets" value={String(data?.open_tickets ?? '—')} icon={MessageSquare} accent="orange" />
        <Stat label="Pending" value={String(data?.pending_tickets ?? '—')} icon={Clock3} accent="purple" />
        <Stat label="Resolved" value={String(data?.resolved_tickets ?? '—')} icon={CheckCircle2} accent="green" />
      </div>

      <section className="panel ticket-panel">
        <div className="panel-header">
          <div><h2>Recent tickets</h2><p>Latest customer conversations</p></div>
          <Link href="/tickets" className="text-link">View all <ArrowUpRight size={14} /></Link>
        </div>
        <div className="table-wrap">
          <table className="ticket-table">
            <thead>
              <tr><th>Ticket</th><th>Customer</th><th>Priority</th><th>Status</th><th>Assignee</th></tr>
            </thead>
            <tbody>
              {recent.length > 0 ? recent.map((t) => (
                <tr key={t.id}>
                  <td>
                    <Link href={`/tickets/${t.id}`} className="ticket-subject" style={{ textDecoration: 'none', color: 'inherit' }}>
                      <span className="ticket-id">#{t.id.slice(0, 8)}</span>
                      <strong className="od-link">{t.subject}</strong>
                    </Link>
                  </td>
                  <td>{t.requester_name}</td>
                  <td><span className={`priority priority-${t.priority}`}><i />{t.priority}</span></td>
                  <td><Badge status={t.status} /></td>
                  <td>{t.assignee_name || 'Unassigned'}</td>
                </tr>
              )) : (
                <tr><td colSpan={5} className="empty-state">No recent tickets yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
