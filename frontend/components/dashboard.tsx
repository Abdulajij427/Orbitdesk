"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock3,
  MessageSquare,
  Plus,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Ticket as TicketIcon,
  Users,
} from "lucide-react";
import { AppShell } from "./app-shell";
import { getDashboard, token, type DashboardData, type Ticket } from "@/lib/api";

function Stat({
  label,
  value,
  foot,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string;
  foot: string;
  icon: typeof TicketIcon;
  accent: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`stat-icon ${accent}`}>
          <Icon size={17} />
        </span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-foot">{foot}</div>
    </div>
  );
}

function Badge({ status }: { status: Ticket["status"] }) {
  return (
    <span className={`status-badge status-${status === "resolved" ? "solved" : status}`}>
      <i />
      {status}
    </span>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!token()) {
      router.replace("/auth");
      return;
    }
    getDashboard()
      .then(setData)
      .catch((err) =>
        setError(
          err instanceof Error
            ? err.message
            : "Connect your workspace to see live support metrics."
        )
      );
  }, [router]);

  const recent = data?.recent_tickets ?? [];
  const total = data?.total_tickets ?? 0;
  const priorities = data?.priority_breakdown ?? { low: 0, medium: 0, high: 0, urgent: 0 };

  return (
    <AppShell
      title="Overview"
      subtitle="A real-time view of the conversations your team is moving forward."
      action={
        <Link href="/tickets" className="button button-primary">
          <Plus size={16} /> Create ticket
        </Link>
      }
    >
      <div className="welcome-banner">
        <div className="welcome-orb">
          <Bot size={23} />
        </div>
        <div className="welcome-copy">
          <strong>Support intelligence, in one calm workspace.</strong>
          <span>
            Create tickets, build your private knowledge base, and draft context-aware replies without leaving OrbitDesk.
          </span>
        </div>
        <Link href="/knowledge" className="banner-link">
          Open knowledge base <ArrowUpRight size={14} />
        </Link>
      </div>

      {error && <p className="api-notice">{error}</p>}

      <div className="section-toolbar">
        <div>
          <h2>Support overview</h2>
          <span className="section-hint">Live workspace performance</span>
        </div>
      </div>

      <div className="stats-grid od-stats-6">
        <Stat
          label="Total tickets"
          value={String(data?.total_tickets ?? "—")}
          foot={`${data?.unassigned_tickets ?? 0} unassigned active`}
          icon={TicketIcon}
          accent="blue"
        />
        <Stat
          label="Open tickets"
          value={String(data?.open_tickets ?? "—")}
          foot="Awaiting response"
          icon={MessageSquare}
          accent="orange"
        />
        <Stat
          label="Pending"
          value={String(data?.pending_tickets ?? "—")}
          foot="Waiting on customer"
          icon={Clock3}
          accent="purple"
        />
        <Stat
          label="Resolved"
          value={String(data?.resolved_tickets ?? "—")}
          foot={`${data?.resolution_rate ?? 0}% resolution rate`}
          icon={CheckCircle2}
          accent="green"
        />
        <Stat
          label="AI-assisted"
          value={String(data?.ai_assisted_replies ?? "—")}
          foot={`of ${data?.ai_reply_limit ?? 1000} monthly quota`}
          icon={Sparkles}
          accent="purple"
        />
        <Stat
          label="Team members"
          value={String(data?.team_count ?? "—")}
          foot={
            data?.pending_invites_count
              ? `${data.pending_invites_count} pending invite(s)`
              : "All active members"
          }
          icon={Users}
          accent="blue"
        />
      </div>

      <div className="od-metrics-row">
        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>Priority breakdown</h2>
              <p>Distribution across all workspace tickets</p>
            </div>
          </div>
          <div className="od-priority-bars">
            {(["urgent", "high", "medium", "low"] as const).map((level) => {
              const count = priorities[level];
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <div className="od-bar-item" key={level}>
                  <div className="od-bar-label">
                    <span className={`priority priority-${level}`}>
                      <i />
                      {level}
                    </span>
                    <strong>
                      {count} <small>({pct}%)</small>
                    </strong>
                  </div>
                  <div className="od-bar-track">
                    <span
                      className={`od-bar-fill fill-${level}`}
                      style={{ width: `${Math.max(pct, count > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>AI & knowledge health</h2>
              <p>Live quality signals from cited replies</p>
            </div>
          </div>
          <div className="od-health-grid">
            <div className="od-health-tile">
              <BookOpen size={17} />
              <strong>{data?.article_count ?? "—"}</strong>
              <span>Indexed KB articles</span>
            </div>
            <div className="od-health-tile">
              <CheckCircle2 size={17} />
              <strong>{data?.closed_tickets ?? "—"}</strong>
              <span>Closed tickets</span>
            </div>
            <div className="od-health-tile good">
              <ThumbsUp size={17} />
              <strong>{data?.ai_helpful_count ?? "—"}</strong>
              <span>Helpful AI drafts</span>
            </div>
            <div className="od-health-tile warn">
              <ThumbsDown size={17} />
              <strong>{data?.ai_downvote_count ?? "—"}</strong>
              <span>Flagged drafts</span>
            </div>
          </div>
        </section>
      </div>

      <section className="panel ticket-panel">
        <div className="panel-header">
          <div>
            <h2>Recent tickets</h2>
            <p>Latest customer conversations</p>
          </div>
          <Link href="/tickets" className="text-link">
            View all <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="table-wrap">
          <table className="ticket-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Customer</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Assignee</th>
              </tr>
            </thead>
            <tbody>
              {recent.length > 0 ? (
                recent.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link
                        href={`/tickets/${t.id}`}
                        className="ticket-subject"
                        style={{ textDecoration: "none", color: "inherit" }}
                      >
                        <span className="ticket-id">#{t.id.slice(0, 8)}</span>
                        <strong className="od-link">{t.subject}</strong>
                      </Link>
                    </td>
                    <td>{t.requester_name}</td>
                    <td>
                      <span className={`priority priority-${t.priority}`}>
                        <i />
                        {t.priority}
                      </span>
                    </td>
                    <td>
                      <Badge status={t.status} />
                    </td>
                    <td>{t.assignee_name || "Unassigned"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="empty-state">
                    No recent tickets yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}