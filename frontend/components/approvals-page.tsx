"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  PlugZap,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { AppShell } from "./app-shell";
import {
  approveAction,
  createConnector,
  createProposedAction,
  deleteConnector,
  getActions,
  getConnectors,
  getMe,
  getTickets,
  rejectAction,
  testConnector,
  updateConnector,
  updateOrganization,
  type ActionConnector,
  type Organization,
  type ProposedAction,
  type Ticket,
} from "../lib/api";

const RISK_STYLES: Record<ProposedAction["risk_level"], { bg: string; color: string; label: string }> = {
  low: { bg: "rgba(16, 185, 129, 0.14)", color: "#10b981", label: "LOW RISK" },
  medium: { bg: "rgba(245, 158, 11, 0.15)", color: "#f59e0b", label: "MEDIUM RISK" },
  high: { bg: "rgba(239, 68, 68, 0.15)", color: "#ef4444", label: "HIGH RISK" },
};

const STATUS_LABELS: Record<ProposedAction["status"], string> = {
  pending: "Pending Approval",
  approved: "Approved & Executed",
  rejected: "Rejected",
  auto_executed: "Auto-Executed",
};

export function ApprovalsPage() {
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [connectors, setConnectors] = useState<ActionConnector[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [org, setOrg] = useState<Organization | null>(null);
  const [filter, setFilter] = useState<"all" | ProposedAction["status"]>("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  // Guardrail controls
  const [actionsEnabled, setActionsEnabled] = useState(true);
  const [requireApproval, setRequireApproval] = useState(true);
  const [maxAutoAmount, setMaxAutoAmount] = useState("50");
  const [savingGuardrails, setSavingGuardrails] = useState(false);

  // Manual proposal modal
  const [modalOpen, setModalOpen] = useState(false);
  const [newTicketId, setNewTicketId] = useState("");
  const [newType, setNewType] = useState<ProposedAction["action_type"]>("refund");
  const [newTitle, setNewTitle] = useState("");
  const [newAmount, setNewAmount] = useState("25");
  const [newConfidence, setNewConfidence] = useState("0.90");
  const [newRationale, setNewRationale] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Connector form
  const [connName, setConnName] = useState("");
  const [connType, setConnType] = useState<ActionConnector["connector_type"]>("slack");
  const [connUrl, setConnUrl] = useState("");
  const [creatingConn, setCreatingConn] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [meRes, allActions, ticketList, connList] = await Promise.all([
        getMe(),
        getActions("all"),
        getTickets(),
        getConnectors(),
      ]);
      setOrg(meRes.organization);
      if (meRes.organization) {
        setActionsEnabled(meRes.organization.ai_actions_enabled ?? true);
        setRequireApproval(meRes.organization.ai_action_require_approval ?? true);
        setMaxAutoAmount(String(meRes.organization.ai_action_max_auto_amount ?? 50));
      }
      setActions(allActions);
      setTickets(ticketList);
      setConnectors(connList);
      if (ticketList.length > 0 && !newTicketId) {
        setNewTicketId(ticketList[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load approvals queue.");
    } finally {
      setLoading(false);
    }
  }, [newTicketId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  }

  async function handleSaveGuardrails() {
    setSavingGuardrails(true);
    setError("");
    try {
      const updated = await updateOrganization({
        ai_actions_enabled: actionsEnabled,
        ai_action_require_approval: requireApproval,
        ai_action_max_auto_amount: Math.max(0, Number(maxAutoAmount) || 0),
      });
      setOrg(updated);
      window.dispatchEvent(new Event("orbitdesk:org-updated"));
      notify("Guardrails updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save guardrails.");
    } finally {
      setSavingGuardrails(false);
    }
  }

  async function handleApprove(actionItem: ProposedAction) {
    setBusyId(actionItem.id);
    setError("");
    try {
      const updated = await approveAction(actionItem.id, noteMap[actionItem.id] || "");
      setActions((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      window.dispatchEvent(new Event("orbitdesk:org-updated"));
      notify(`Approved & executed: ${updated.title}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(actionItem: ProposedAction) {
    setBusyId(actionItem.id);
    setError("");
    try {
      const updated = await rejectAction(actionItem.id, noteMap[actionItem.id] || "");
      setActions((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      window.dispatchEvent(new Event("orbitdesk:org-updated"));
      notify(`Rejected: ${updated.title}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rejection failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!newTicketId || !newTitle.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      const created = await createProposedAction({
        ticket: newTicketId,
        action_type: newType,
        title: newTitle.trim(),
        rationale: newRationale.trim(),
        amount: newAmount.trim() ? Number(newAmount) : null,
        confidence: Number(newConfidence) || 0.85,
      });
      setActions((prev) => [created, ...prev]);
      setModalOpen(false);
      setNewTitle("");
      setNewRationale("");
      window.dispatchEvent(new Event("orbitdesk:org-updated"));
      notify(
        created.status === "auto_executed"
          ? "Passed guardrails — auto-executed!"
          : "Queued for human approval."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to propose action.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateConnector(e: React.FormEvent) {
    e.preventDefault();
    if (!connName.trim() || !connUrl.trim()) return;
    setCreatingConn(true);
    setError("");
    try {
      const created = await createConnector({
        name: connName.trim(),
        connector_type: connType,
        endpoint_url: connUrl.trim(),
        is_active: true,
      });
      setConnectors((prev) => [created, ...prev]);
      setConnName("");
      setConnUrl("");
      notify(`Connector "${created.name}" added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add connector.");
    } finally {
      setCreatingConn(false);
    }
  }

  async function handleToggleConnector(c: ActionConnector) {
    try {
      const updated = await updateConnector(c.id, { is_active: !c.is_active });
      setConnectors((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update connector.");
    }
  }

  async function handleTestConnector(c: ActionConnector) {
    setBusyId(c.id);
    setError("");
    try {
      const deliv = await testConnector(c.id);
      notify(
        deliv.success
          ? `Ping OK (${deliv.response_status}) for ${c.name}`
          : `Ping failed (${deliv.response_status ?? "network"}) for ${c.name}`
      );
      setConnectors(await getConnectors());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test ping failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteConnector(c: ActionConnector) {
    try {
      await deleteConnector(c.id);
      setConnectors((prev) => prev.filter((x) => x.id !== c.id));
      notify(`Removed connector "${c.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove connector.");
    }
  }

  const pendingCount = actions.filter((a) => a.status === "pending").length;
  const autoCount = actions.filter((a) => a.status === "auto_executed").length;
  const approvedCount = actions.filter((a) => a.status === "approved").length;
  const rejectedCount = actions.filter((a) => a.status === "rejected").length;

  const visibleActions =
    filter === "all" ? actions : actions.filter((a) => a.status === filter);

  return (
    <AppShell
      title="Action approvals"
      subtitle="Human-in-the-loop safety queue, guardrails, and live HMAC webhook connectors."
      action={
        <button
          type="button"
          className="button button-primary"
          onClick={() => setModalOpen(true)}
          disabled={tickets.length === 0}
        >
          <Plus size={15} /> Propose action
        </button>
      }
    >
      {error && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderColor: "rgba(239,68,68,0.4)",
            color: "#ef4444",
          }}
        >
          {error}
        </div>
      )}

      {toast && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderColor: "rgba(16,185,129,0.45)",
            color: "#10b981",
          }}
        >
          {toast}
        </div>
      )}

      {/* KPI Row */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div className="stat-top">
            <span>Pending approval</span>
            <ShieldAlert size={16} />
          </div>
          <strong>{pendingCount}</strong>
          <small>Waiting for human review</small>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Auto-executed</span>
            <Sparkles size={16} />
          </div>
          <strong>{autoCount}</strong>
          <small>Passed all guardrails</small>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Approved</span>
            <CheckCircle2 size={16} />
          </div>
          <strong>{approvedCount}</strong>
          <small>Executed by your team</small>
        </div>
        <div className="stat-card">
          <div className="stat-top">
            <span>Rejected</span>
            <XCircle size={16} />
          </div>
          <strong>{rejectedCount}</strong>
          <small>Blocked safely</small>
        </div>
      </div>

      {/* Guardrails Control Bar */}
      <div className="card" style={{ padding: 18, marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 16,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
              <ShieldCheck size={17} /> Guardrails & HITL Policy
            </div>
            <small style={{ opacity: 0.72 }}>
              High-risk actions and amounts above the cap always pause for explicit approval.
            </small>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={actionsEnabled}
                onChange={(e) => setActionsEnabled(e.target.checked)}
              />
              AI actions enabled
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
              />
              Always require approval
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              Max auto USD:
              <input
                className="od-input"
                type="number"
                min={0}
                step={5}
                value={maxAutoAmount}
                onChange={(e) => setMaxAutoAmount(e.target.value)}
                style={{ width: 88, padding: "6px 8px" }}
              />
            </label>

            <button
              type="button"
              className="button button-primary"
              onClick={handleSaveGuardrails}
              disabled={savingGuardrails || !org}
            >
              {savingGuardrails ? "Saving..." : "Save policy"}
            </button>
          </div>
        </div>
      </div>

      {/* Filter tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {(
          [
            ["pending", `Pending (${pendingCount})`],
            ["approved", `Approved (${approvedCount})`],
            ["auto_executed", `Auto-executed (${autoCount})`],
            ["rejected", `Rejected (${rejectedCount})`],
            ["all", `All (${actions.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`button ${filter === key ? "button-primary" : ""}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Action Queue */}
      {loading ? (
        <div className="card" style={{ padding: 28, textAlign: "center", opacity: 0.7 }}>
          Loading approvals queue...
        </div>
      ) : visibleActions.length === 0 ? (
        <div className="card" style={{ padding: 28, textAlign: "center", opacity: 0.75 }}>
          No actions in this view yet. Click <strong>Propose action</strong> to test guardrails.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {visibleActions.map((item) => {
            const risk = RISK_STYLES[item.risk_level];
            return (
              <div key={item.id} className="card" style={{ padding: 18 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "flex-start",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 260 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span
                        style={{
                          background: risk.bg,
                          color: risk.color,
                          fontSize: 11,
                          fontWeight: 700,
                          padding: "3px 8px",
                          borderRadius: 999,
                        }}
                      >
                        {risk.label}
                      </span>
                      <span style={{ fontSize: 12, opacity: 0.75 }}>
                        {item.action_type.replaceAll("_", " ").toUpperCase()}
                      </span>
                      <span style={{ fontSize: 12, opacity: 0.75 }}>
                        · {Math.round(item.confidence * 100)}% confidence
                      </span>
                      {item.amount !== null && (
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          · ${item.amount.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <h3 style={{ margin: "8px 0 4px", fontSize: 16 }}>{item.title}</h3>
                    <div style={{ fontSize: 13, opacity: 0.8 }}>
                      Ticket:{" "}
                      <Link href={`/tickets/${item.ticket}`} style={{ textDecoration: "underline" }}>
                        {item.ticket_reference ? `[${item.ticket_reference}] ` : ""}
                        {item.ticket_subject}
                      </Link>{" "}
                      ({item.requester_name})
                    </div>
                    {item.rationale && (
                      <p style={{ margin: "8px 0 4px", fontSize: 13, opacity: 0.85 }}>
                        {item.rationale}
                      </p>
                    )}
                    {item.guardrail_reason && (
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: 12,
                          padding: "6px 10px",
                          borderRadius: 8,
                          background: "rgba(124,58,237,0.12)",
                          display: "inline-block",
                        }}
                      >
                        Guardrail: {item.guardrail_reason}
                      </div>
                    )}
                  </div>

                  <div style={{ minWidth: 220, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.85 }}>
                      Status: {STATUS_LABELS[item.status]}
                    </div>
                    {item.reviewed_by_name && (
                      <small style={{ opacity: 0.7 }}>
                        Reviewed by {item.reviewed_by_name}
                      </small>
                    )}

                    {item.status === "pending" && (
                      <>
                        <input
                          className="od-input"
                          placeholder="Optional review note..."
                          value={noteMap[item.id] || ""}
                          onChange={(e) =>
                            setNoteMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          style={{ padding: "6px 10px", fontSize: 12 }}
                        />
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            className="button button-primary"
                            disabled={busyId === item.id}
                            onClick={() => handleApprove(item)}
                            style={{ flex: 1 }}
                          >
                            <CheckCircle2 size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="button"
                            disabled={busyId === item.id}
                            onClick={() => handleReject(item)}
                            style={{ flex: 1 }}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live External Action Connectors */}
      <div className="card" style={{ padding: 20, marginTop: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <PlugZap size={18} />
          <h3 style={{ margin: 0 }}>Live External Action Connectors (Signed Webhooks)</h3>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 13, opacity: 0.75 }}>
          Whenever an action is approved or auto-executed, OrbitDesk fires an HMAC-SHA256 signed POST with an idempotency key to your active connectors (Slack, Stripe, or custom APIs).
        </p>

        <form
          onSubmit={handleCreateConnector}
          style={{ display: "grid", gridTemplateColumns: "1fr 180px 1.6fr auto", gap: 10, marginBottom: 16 }}
        >
          <input
            className="od-input"
            placeholder="Connector name (e.g., Ops Slack)"
            value={connName}
            onChange={(e) => setConnName(e.target.value)}
            required
          />
          <select
            className="od-input"
            value={connType}
            onChange={(e) => setConnType(e.target.value as ActionConnector["connector_type"])}
          >
            <option value="slack">Slack Webhook</option>
            <option value="stripe">Stripe Webhook</option>
            <option value="generic_webhook">Generic Signed Webhook</option>
          </select>
          <input
            className="od-input"
            type="url"
            placeholder="https://hooks.slack.com/services/..."
            value={connUrl}
            onChange={(e) => setConnUrl(e.target.value)}
            required
          />
          <button type="submit" className="button button-primary" disabled={creatingConn}>
            {creatingConn ? "Adding..." : "Add connector"}
          </button>
        </form>

        {connectors.length === 0 ? (
          <div style={{ fontSize: 13, opacity: 0.7 }}>
            No live connectors configured yet.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {connectors.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 12,
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: "1px solid var(--border, rgba(255,255,255,0.08))",
                }}
              >
                <div>
                  <strong>{c.name}</strong>{" "}
                  <span style={{ fontSize: 12, opacity: 0.7 }}>({c.connector_type})</span>
                  <div style={{ fontSize: 12, opacity: 0.72 }}>{c.endpoint_url}</div>
                  <div style={{ fontSize: 11, opacity: 0.6 }}>
                    Secret: {c.signing_secret_preview} · Last status:{" "}
                    {c.last_status_code ?? "never triggered"}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button
                    type="button"
                    className="button"
                    onClick={() => handleToggleConnector(c)}
                  >
                    {c.is_active ? "Active" : "Paused"}
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busyId === c.id}
                    onClick={() => handleTestConnector(c)}
                  >
                    <Send size={13} /> Test ping
                  </button>
                  <button
                    type="button"
                    className="od-icon-btn"
                    title="Delete connector"
                    onClick={() => handleDeleteConnector(c)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Propose Action Modal */}
      {modalOpen && (
        <div className="od-modal-backdrop" onClick={() => setModalOpen(false)}>
          <form
            className="od-modal"
            onSubmit={handleCreateProposal}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <h3 style={{ margin: 0 }}>Propose guarded action</h3>
              <button
                type="button"
                className="od-icon-btn"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              <label style={{ fontSize: 13 }}>
                Ticket
                <select
                  className="od-input"
                  value={newTicketId}
                  onChange={(e) => setNewTicketId(e.target.value)}
                  required
                  style={{ width: "100%", marginTop: 4 }}
                >
                  {tickets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.subject} ({t.requester_name})
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ fontSize: 13 }}>
                Action type
                <select
                  className="od-input"
                  value={newType}
                  onChange={(e) =>
                    setNewType(e.target.value as ProposedAction["action_type"])
                  }
                  style={{ width: "100%", marginTop: 4 }}
                >
                  <option value="refund">Issue Refund</option>
                  <option value="credit">Apply Account Credit</option>
                  <option value="priority_escalation">Escalate Priority</option>
                  <option value="ticket_resolve">Resolve Ticket</option>
                  <option value="account_update">Update Account Details (High risk)</option>
                  <option value="subscription_cancel">Cancel Subscription (High risk)</option>
                </select>
              </label>

              <label style={{ fontSize: 13 }}>
                Title
                <input
                  className="od-input"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Issue $25 refund for billing issue"
                  required
                  style={{ width: "100%", marginTop: 4 }}
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 13 }}>
                  Amount (USD, optional)
                  <input
                    className="od-input"
                    type="number"
                    min={0}
                    step="0.01"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    style={{ width: "100%", marginTop: 4 }}
                  />
                </label>
                <label style={{ fontSize: 13 }}>
                  Confidence (0–1)
                  <input
                    className="od-input"
                    type="number"
                    min={0}
                    max={1}
                    step="0.05"
                    value={newConfidence}
                    onChange={(e) => setNewConfidence(e.target.value)}
                    style={{ width: "100%", marginTop: 4 }}
                  />
                </label>
              </div>

              <label style={{ fontSize: 13 }}>
                Rationale
                <textarea
                  className="od-input"
                  rows={2}
                  value={newRationale}
                  onChange={(e) => setNewRationale(e.target.value)}
                  placeholder="Why should OrbitDesk run this action?"
                  style={{ width: "100%", marginTop: 4 }}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="button"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={submitting}
                >
                  {submitting ? "Evaluating guardrails..." : "Evaluate & Submit"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}