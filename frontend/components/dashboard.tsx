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
  Timer,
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
  const trend = data?.trend_7d ?? [];
  const workload = data?.agent_workload ?? [];
  const maxTrend = Math.max(1, ...trend.flatMap((d) => [d.created, d.resolved]));
  const avgResLabel =
    data?.avg_resolution_hours == null
      ? "—"
      : data.avg_resolution_hours < 1
        ? `${Math.round(data.avg_resolution_hours * 60)}m`
        : `${data.avg_resolution_hours}h`;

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
            Create tickets, automate workflows, deploy your live chat widget, and let OrbitDesk AI resolve confident requests automatically.
          </span>
        </div>
        <Link href="/workflows" className="banner-link">
          Open workflows <ArrowUpRight size={14} />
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
          label="Avg resolution"
          value={avgResLabel}
          foot="Resolved & closed tickets"
          icon={Timer}
          accent="orange"
        />
        <Stat
          label="AI-assisted"
          value={String(data?.ai_assisted_replies ?? "—")}
          foot={`of ${data?.ai_reply_limit ?? 1000} monthly quota`}
          icon={Sparkles}
          accent="purple"
        />
      </div>

      <div className="od-metrics-row">
        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>7-day ticket trend</h2>
              <p>Created vs resolved tickets (live)</p>
            </div>
            <div className="od-legend">
              <span><i className="dot-created" /> Created</span>
              <span><i className="dot-resolved" /> Resolved</span>
            </div>
          </div>
          <div className="od-trend-chart">
            {trend.map((point) => (
              <div
                className="od-trend-col"
                key={point.date}
                title={`${point.date}: ${point.created} created, ${point.resolved} resolved`}
              >
                <div className="od-trend-bars">
                  <span
                    className="od-trend-bar created"
                    style={{ height: `${Math.round((point.created / maxTrend) * 100)}%` }}
                  />
                  <span
                    className="od-trend-bar resolved"
                    style={{ height: `${Math.round((point.resolved / maxTrend) * 100)}%` }}
                  />
                </div>
                <small>{point.label}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>Agent workload</h2>
              <p>{data?.team_count ?? 0} active members</p>
            </div>
            <Link href="/settings#team" className="text-link">
              Manage <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="ticket-table od-compact-table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Open</th>
                  <th>Pending</th>
                  <th>Resolved</th>
                </tr>
              </thead>
              <tbody>
                {workload.length > 0 ? (
                  workload.map((agent) => (
                    <tr key={agent.id}>
                      <td>
                        <strong>{agent.name}</strong>
                        <span className="od-role-mini">{agent.role}</span>
                      </td>
                      <td>{agent.open}</td>
                      <td>{agent.pending}</td>
                      <td>{agent.resolved}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="empty-state">
                      No team members yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="od-metrics-row">
        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>Autonomous AI & CSAT</h2>
              <p>Live v3.0 customer satisfaction & auto-resolution</p>
            </div>
          </div>
          <div className="od-health-grid">
            <div className="od-health-tile good">
              <Sparkles size={17} />
              <strong>{data?.ai_resolved_count ?? 0}</strong>
              <span>Auto-resolved by AI</span>
            </div>
            <div className="od-health-tile">
              <ThumbsUp size={17} />
              <strong>{data?.csat_score != null ? `${data.csat_score}%` : "—"}</strong>
              <span>CSAT score</span>
            </div>
            <div className="od-health-tile good">
              <CheckCircle2 size={17} />
              <strong>{data?.csat_good_count ?? 0}</strong>
              <span>Good ratings</span>
            </div>
            <div className="od-health-tile warn">
              <ThumbsDown size={17} />
              <strong>{data?.csat_bad_count ?? 0}</strong>
              <span>Needs work ratings</span>
            </div>
          </div>
        </section>

        <section className="panel od-metric-card">
          <div className="panel-header">
            <div>
              <h2>Omnichannel intake</h2>
              <p>Tickets by source channel</p>
            </div>
          </div>
          <div className="od-priority-bars">
            {(
              [
                ["portal", "Web Portal"],
                ["widget", "Live Chat Widget"],
                ["email", "Email"],
                ["whatsapp", "WhatsApp"],
                ["api", "Manual / API"],
              ] as const
            ).map(([key, label]) => {
              const count = data?.channel_breakdown?.[key] ?? 0;
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <div className="od-bar-item" key={key}>
                  <div className="od-bar-label">
                    <span>{label}</span>
                    <strong>
                      {count} <small>({pct}%)</small>
                    </strong>
                  </div>
                  <div className="od-bar-track">
                    <span
                      className="od-bar-fill"
                      style={{ width: `${Math.max(pct, count > 0 ? 4 : 0)}%`, background: "#7c3aed" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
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
              <Users size={17} />
              <strong>{data?.team_count ?? "—"}</strong>
              <span>Active team members</span>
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