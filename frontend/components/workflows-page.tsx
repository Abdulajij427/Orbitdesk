"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Workflow, Zap } from "lucide-react";
import { AppShell } from "./app-shell";
import {
  createMacro,
  createTrigger,
  deleteMacro,
  deleteTrigger,
  getAgents,
  getMacros,
  getTriggers,
  token,
  updateTrigger,
  type Agent,
  type Macro,
  type Ticket,
  type TriggerRule,
} from "@/lib/api";

export function WorkflowsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"triggers" | "macros">("triggers");
  const [triggers, setTriggers] = useState<TriggerRule[]>([]);
  const [macros, setMacros] = useState<Macro[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Trigger form
  const [tName, setTName] = useState("");
  const [tField, setTField] = useState<TriggerRule["condition_field"]>("subject");
  const [tOp, setTOp] = useState<TriggerRule["condition_operator"]>("contains");
  const [tVal, setTVal] = useState("");
  const [tPriority, setTPriority] = useState<"" | Ticket["priority"]>("");
  const [tStatus, setTStatus] = useState<"" | Ticket["status"]>("");
  const [tTag, setTTag] = useState("");
  const [tAssignee, setTAssignee] = useState<string>("");

  // Macro form
  const [mName, setMName] = useState("");
  const [mBody, setMBody] = useState("");
  const [mStatus, setMStatus] = useState<"" | Ticket["status"]>("");
  const [mPriority, setMPriority] = useState<"" | Ticket["priority"]>("");
  const [mTag, setMTag] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [tr, ma, ag] = await Promise.all([getTriggers(), getMacros(), getAgents()]);
      setTriggers(tr);
      setMacros(ma);
      setAgents(ag);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workflows.");
    }
  }, []);

  useEffect(() => {
    if (!token()) {
      router.replace("/auth");
      return;
    }
    loadAll();
  }, [router, loadAll]);

  async function handleCreateTrigger(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      await createTrigger({
        name: tName.trim(),
        condition_field: tField,
        condition_operator: tOp,
        condition_value: tVal.trim(),
        action_set_priority: tPriority,
        action_set_status: tStatus,
        action_add_tag: tTag.trim(),
        action_assign_to: tAssignee ? Number(tAssignee) : null,
        is_active: true,
      });
      setTName("");
      setTVal("");
      setTPriority("");
      setTStatus("");
      setTTag("");
      setTAssignee("");
      setNotice("Trigger rule created.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create trigger.");
    }
  }

  async function handleToggleTrigger(rule: TriggerRule) {
    try {
      await updateTrigger(rule.id, { is_active: !rule.is_active });
      setTriggers((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, is_active: !r.is_active } : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update trigger.");
    }
  }

  async function handleCreateMacro(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      await createMacro({
        name: mName.trim(),
        body: mBody.trim(),
        set_status: mStatus,
        set_priority: mPriority,
        add_tag: mTag.trim(),
        is_active: true,
      });
      setMName("");
      setMBody("");
      setMStatus("");
      setMPriority("");
      setMTag("");
      setNotice("Macro created.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create macro.");
    }
  }

  return (
    <AppShell
      title="Workflows"
      subtitle="OrbitDesk v2.0 — Automate ticket routing with Trigger rules and 1-click Macros."
    >
      <div className="od-stack">
        {error && <div className="od-alert err">{error}</div>}
        {notice && <div className="od-alert ok">{notice}</div>}

        <div className="od-tabs">
          <button className={`od-tab ${tab === "triggers" ? "active" : ""}`} onClick={() => setTab("triggers")}>
            <Workflow size={14} style={{ marginRight: 6 }} /> Triggers ({triggers.length})
          </button>
          <button className={`od-tab ${tab === "macros" ? "active" : ""}`} onClick={() => setTab("macros")}>
            <Zap size={14} style={{ marginRight: 6 }} /> Macros ({macros.length})
          </button>
        </div>

        {tab === "triggers" && (
          <>
            <form className="panel" style={{ padding: 20 }} onSubmit={handleCreateTrigger}>
              <h2 style={{ marginBottom: 12 }}>New trigger rule</h2>
              <div className="od-invite-grid">
                <label>
                  Rule name
                  <input required value={tName} onChange={(e) => setTName(e.target.value)} placeholder="Escalate refund requests" />
                </label>
                <label>
                  If field
                  <select value={tField} onChange={(e) => setTField(e.target.value as TriggerRule["condition_field"])}>
                    <option value="subject">Subject</option>
                    <option value="body">Message body</option>
                    <option value="requester_email">Customer email</option>
                    <option value="priority">Priority</option>
                  </select>
                </label>
                <label>
                  Operator
                  <select value={tOp} onChange={(e) => setTOp(e.target.value as TriggerRule["condition_operator"])}>
                    <option value="contains">Contains</option>
                    <option value="equals">Equals</option>
                  </select>
                </label>
                <label>
                  Value
                  <input required value={tVal} onChange={(e) => setTVal(e.target.value)} placeholder="refund" />
                </label>
                <label>
                  Set priority (optional)
                  <select value={tPriority} onChange={(e) => setTPriority(e.target.value as "" | Ticket["priority"])}>
                    <option value="">No change</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </label>
                <label>
                  Set status (optional)
                  <select value={tStatus} onChange={(e) => setTStatus(e.target.value as "" | Ticket["status"])}>
                    <option value="">No change</option>
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>
                <label>
                  Add tag (optional)
                  <input value={tTag} onChange={(e) => setTTag(e.target.value)} placeholder="billing" />
                </label>
                <label>
                  Assign to (optional)
                  <select value={tAssignee} onChange={(e) => setTAssignee(e.target.value)}>
                    <option value="">Keep round-robin</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.role})</option>
                    ))}
                  </select>
                </label>
              </div>
              <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="button button-primary">
                  <Plus size={15} /> Create trigger
                </button>
              </div>
            </form>

            <section className="panel" style={{ padding: 20 }}>
              <h2 style={{ marginBottom: 12 }}>Active & paused triggers</h2>
              <div className="team-settings-list">
                {triggers.length === 0 ? (
                  <div className="empty-state">No trigger rules yet. Create one above.</div>
                ) : (
                  triggers.map((rule) => (
                    <div className="team-settings-row od-team-row" key={rule.id}>
                      <div className="od-team-meta">
                        <strong>{rule.name}</strong>
                        <small>
                          If {rule.condition_field} {rule.condition_operator} &quot;{rule.condition_value}&quot;
                          {rule.action_set_priority ? ` → priority: ${rule.action_set_priority}` : ""}
                          {rule.action_set_status ? ` → status: ${rule.action_set_status}` : ""}
                          {rule.action_add_tag ? ` → tag: ${rule.action_add_tag}` : ""}
                          {rule.action_assign_to_name ? ` → assign: ${rule.action_assign_to_name}` : ""}
                          {` · Fired ${rule.execution_count}x`}
                        </small>
                      </div>
                      <div className="od-team-controls">
                        <button type="button" className="od-chip-btn" onClick={() => handleToggleTrigger(rule)}>
                          {rule.is_active ? "Active" : "Paused"}
                        </button>
                        <button
                          type="button"
                          className="od-icon-btn danger"
                          onClick={async () => {
                            await deleteTrigger(rule.id);
                            await loadAll();
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}

        {tab === "macros" && (
          <>
            <form className="panel" style={{ padding: 20 }} onSubmit={handleCreateMacro}>
              <h2 style={{ marginBottom: 12 }}>New 1-click macro</h2>
              <div className="od-invite-grid">
                <label>
                  Macro name
                  <input required value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Refund processed" />
                </label>
                <label>
                  Add tag (optional)
                  <input value={mTag} onChange={(e) => setMTag(e.target.value)} placeholder="refund-done" />
                </label>
                <label>
                  Set status (optional)
                  <select value={mStatus} onChange={(e) => setMStatus(e.target.value as "" | Ticket["status"])}>
                    <option value="">No change</option>
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>
                <label>
                  Set priority (optional)
                  <select value={mPriority} onChange={(e) => setMPriority(e.target.value as "" | Ticket["priority"])}>
                    <option value="">No change</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </label>
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 12, fontSize: 12, fontWeight: 600 }}>
                Reply message body
                <textarea
                  required
                  rows={3}
                  className="od-textarea"
                  value={mBody}
                  onChange={(e) => setMBody(e.target.value)}
                  placeholder="Your refund has been initiated and will appear in 3-5 business days."
                />
              </label>
              <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="button button-primary">
                  <Plus size={15} /> Create macro
                </button>
              </div>
            </form>

            <section className="panel" style={{ padding: 20 }}>
              <h2 style={{ marginBottom: 12 }}>Saved macros</h2>
              <div className="team-settings-list">
                {macros.length === 0 ? (
                  <div className="empty-state">No macros saved yet.</div>
                ) : (
                  macros.map((m) => (
                    <div className="team-settings-row od-team-row" key={m.id}>
                      <div className="od-team-meta">
                        <strong>{m.name}</strong>
                        <small>{m.body.slice(0, 120)}{m.body.length > 120 ? "…" : ""}</small>
                      </div>
                      <div className="od-team-controls">
                        {m.set_status && <span className="role-pill">{m.set_status}</span>}
                        {m.add_tag && <span className="od-tag-chip">{m.add_tag}</span>}
                        <button
                          type="button"
                          className="od-icon-btn danger"
                          onClick={async () => {
                            await deleteMacro(m.id);
                            await loadAll();
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}