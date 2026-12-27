"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  History,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AppShell } from "./app-shell";
import {
  getAuditLogs,
  getMe,
  getTeam,
  inviteTeamMember,
  removeTeamMember,
  revokeInvitation,
  token,
  updateMemberRole,
  updateOrganization,
  type Agent,
  type AuditLogEntry,
  type Role,
  type TeamInvitation,
  type UserProfile,
} from "@/lib/api";

function initialsOf(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U"
  );
}

export function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspace, setWorkspace] = useState("");
  const [slug, setSlug] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [aiLimit, setAiLimit] = useState(1000);
  const [brandColor, setBrandColor] = useState("#7c3aed");
  const [planTier, setPlanTier] = useState<"free" | "pro" | "enterprise">("pro");

  const [members, setMembers] = useState<Agent[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [savingOrg, setSavingOrg] = useState(false);
  const [orgMessage, setOrgMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"agent" | "admin">("agent");
  const [invitePassword, setInvitePassword] = useState("");
  const [inviting, setInviting] = useState(false);

  const [teamNotice, setTeamNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [me, team] = await Promise.all([getMe(), getTeam()]);
      setProfile(me);
      if (me.organization) {
        setWorkspace(me.organization.name);
        setSlug(me.organization.slug);
        setTimezone(me.organization.timezone || "Asia/Kolkata");
        setAiLimit(me.organization.ai_reply_limit ?? 1000);
        setBrandColor(me.organization.brand_color || "#7c3aed");
        setPlanTier(me.organization.plan_tier || "pro");
      }
      setMembers(team.members);
      setInvitations(team.invitations);

      if (me.role === "owner" || me.role === "admin") {
        getAuditLogs().then(setAuditLogs).catch(() => {});
      }
    } catch (err) {
      setOrgMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to load workspace settings.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!token()) {
      router.replace("/auth");
      return;
    }
    loadData();
  }, [router, loadData]);

  const canManage = profile?.role === "owner" || profile?.role === "admin";
  const isOwner = profile?.role === "owner";

  async function handleSaveOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setSavingOrg(true);
    setOrgMessage(null);
    try {
      const updated = await updateOrganization({
        name: workspace.trim(),
        slug: slug.trim(),
        timezone,
        ai_reply_limit: Number(aiLimit) || 1000,
        brand_color: brandColor,
        plan_tier: planTier,
      });
      setWorkspace(updated.name);
      setSlug(updated.slug);
      setTimezone(updated.timezone);
      setAiLimit(updated.ai_reply_limit);
      setBrandColor(updated.brand_color || "#7c3aed");
      setPlanTier(updated.plan_tier || "pro");
      setOrgMessage({ type: "ok", text: "Workspace settings saved." });
      window.dispatchEvent(new Event("orbitdesk:org-updated"));
      getAuditLogs().then(setAuditLogs).catch(() => {});
    } catch (err) {
      setOrgMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Could not save organization settings.",
      });
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setInviting(true);
    setTeamNotice(null);
    try {
      const res = await inviteTeamMember({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        role: inviteRole,
        password: invitePassword.trim() || undefined,
      });

      if (res.mode === "created_account") {
        setTeamNotice({ type: "ok", text: `Account created and added for ${inviteEmail.trim()}.` });
      } else if (res.mode === "added_existing") {
        setTeamNotice({ type: "ok", text: `Existing user ${inviteEmail.trim()} added to workspace.` });
      } else {
        setTeamNotice({ type: "ok", text: `Invitation created for ${inviteEmail.trim()}. Copy the invite link below.` });
      }

      setInviteName("");
      setInviteEmail("");
      setInviteRole("agent");
      setInvitePassword("");
      setInviteOpen(false);
      await loadData();
    } catch (err) {
      setTeamNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to invite team member.",
      });
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(member: Agent, newRole: Role) {
    setBusyId(member.id);
    setTeamNotice(null);
    try {
      await updateMemberRole(member.id, newRole);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m)));
      setTeamNotice({ type: "ok", text: `Updated ${member.name}'s role to ${newRole}.` });
      getAuditLogs().then(setAuditLogs).catch(() => {});
    } catch (err) {
      setTeamNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update role.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveMember(member: Agent) {
    if (
      !window.confirm(
        `Remove ${member.name} (${member.email}) from this workspace? Their open tickets will be unassigned.`
      )
    ) {
      return;
    }
    setBusyId(member.id);
    setTeamNotice(null);
    try {
      await removeTeamMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setTeamNotice({ type: "ok", text: `Removed ${member.name} from workspace.` });
      getAuditLogs().then(setAuditLogs).catch(() => {});
    } catch (err) {
      setTeamNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to remove team member.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevoke(inv: TeamInvitation) {
    setBusyId(inv.id);
    setTeamNotice(null);
    try {
      await revokeInvitation(inv.id);
      setInvitations((prev) => prev.filter((item) => item.id !== inv.id));
      setTeamNotice({ type: "ok", text: `Revoked invitation for ${inv.email}.` });
      getAuditLogs().then(setAuditLogs).catch(() => {});
    } catch (err) {
      setTeamNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to revoke invitation.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function copyToken(inv: TeamInvitation) {
    try {
      const inviteUrl = `${window.location.origin}/invite?token=${inv.token}`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setTeamNotice({ type: "err", text: "Could not copy invite link." });
    }
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Manage your workspace preferences, branding, roles, and audit logs."
      action={
        canManage ? (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setInviteOpen((v) => !v)}
          >
            {inviteOpen ? <X size={16} /> : <UserPlus size={16} />}
            {inviteOpen ? "Close invite" : "Invite member"}
          </button>
        ) : undefined
      }
    >
      <section className="panel settings-panel">
        <div className="settings-section">
          <div>
            <h2>Workspace profile</h2>
            <p>Organization branding, plan tier, and regional defaults.</p>
            {!loading && !canManage && (
              <p className="od-inline-hint">
                <Shield size={13} /> Only Owners and Admins can edit workspace settings.
              </p>
            )}
          </div>

          <form className="settings-fields" onSubmit={handleSaveOrg}>
            {orgMessage && (
              <div className={`od-alert ${orgMessage.type === "ok" ? "ok" : "err"}`}>
                {orgMessage.text}
              </div>
            )}

            <label>
              Workspace name
              <input
                value={workspace}
                onChange={(e) => setWorkspace(e.target.value)}
                disabled={loading || !canManage}
                required
              />
            </label>

            <label>
              Workspace URL
              <div className="input-prefix">
                <span>orbitdesk.app/</span>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  disabled={loading || !canManage}
                  required
                />
              </div>
            </label>

            <label>
              Timezone
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                disabled={loading || !canManage}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York (ET)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PT)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
                <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
              </select>
            </label>

            <label>
              Monthly AI reply quota
              <input
                type="number"
                min={50}
                max={100000}
                value={aiLimit}
                onChange={(e) => setAiLimit(Number(e.target.value))}
                disabled={loading || !canManage}
              />
            </label>

            <label>
              Brand color
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  disabled={loading || !canManage}
                  style={{ width: 46, height: 36, padding: 2, cursor: "pointer" }}
                />
                <input
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  disabled={loading || !canManage}
                  placeholder="#7c3aed"
                />
              </div>
            </label>

            <label>
              Plan tier
              <select
                value={planTier}
                onChange={(e) => setPlanTier(e.target.value as "free" | "pro" | "enterprise")}
                disabled={loading || !canManage}
              >
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </label>

            {canManage && (
              <button type="submit" className="button button-primary" disabled={savingOrg || loading}>
                {savingOrg ? <Loader2 size={15} className="od-spin" /> : null}
                {savingOrg ? "Saving..." : "Save changes"}
              </button>
            )}
          </form>
        </div>

        <div className="settings-section" id="team">
          <div>
            <h2>Team members ({members.length})</h2>
            <p>Manage workspace roles, pending invites, and access.</p>
          </div>

          <div className="od-team-column">
            {teamNotice && (
              <div className={`od-alert ${teamNotice.type === "ok" ? "ok" : "err"}`}>
                {teamNotice.text}
              </div>
            )}

            {inviteOpen && canManage && (
              <form className="od-invite-card" onSubmit={handleInvite}>
                <div className="od-invite-grid">
                  <label>
                    Full name
                    <input
                      placeholder="Priya Shah"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                    />
                  </label>
                  <label>
                    Work email
                    <input
                      type="email"
                      required
                      placeholder="priya@company.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  </label>
                  <label>
                    Role
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as "agent" | "admin")}
                    >
                      <option value="agent">Agent</option>
                      {isOwner && <option value="admin">Admin</option>}
                    </select>
                  </label>
                  <label>
                    Temp password (optional)
                    <input
                      type="password"
                      minLength={8}
                      placeholder="Leave blank for invite link"
                      value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                    />
                  </label>
                </div>
                <div className="od-invite-actions">
                  <small>Leave password blank to generate a shareable invite link.</small>
                  <button type="submit" className="button button-primary" disabled={inviting}>
                    {inviting ? "Sending..." : "Add / Invite member"}
                  </button>
                </div>
              </form>
            )}

            <div className="team-settings-list">
              {loading ? (
                <div className="empty-state">Loading team members...</div>
              ) : members.length === 0 ? (
                <div className="empty-state">No team members found.</div>
              ) : (
                members.map((member) => {
                  const isSelf = profile?.user.id === member.id;
                  const canEditMember = canManage && (isOwner || member.role !== "owner");

                  return (
                    <div className="team-settings-row od-team-row" key={member.id}>
                      <span className="avatar avatar-purple">{initialsOf(member.name)}</span>
                      <div className="od-team-meta">
                        <strong>
                          {member.name} {isSelf && <span className="od-you-tag">You</span>}
                        </strong>
                        <small>{member.email}</small>
                      </div>

                      <div className="od-team-controls">
                        {canEditMember ? (
                          <select
                            className="od-role-select"
                            value={member.role}
                            disabled={busyId === member.id}
                            onChange={(e) => handleRoleChange(member, e.target.value as Role)}
                          >
                            {isOwner && <option value="owner">Owner</option>}
                            <option value="admin">Admin</option>
                            <option value="agent">Agent</option>
                          </select>
                        ) : (
                          <span className="role-pill" style={{ textTransform: "capitalize" }}>
                            {member.role}
                          </span>
                        )}

                        {canEditMember && !isSelf && (
                          <button
                            type="button"
                            className="od-icon-btn danger"
                            title="Remove member"
                            disabled={busyId === member.id}
                            onClick={() => handleRemoveMember(member)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {invitations.length > 0 && (
              <div className="od-pending-wrap">
                <h3>Pending invitations ({invitations.length})</h3>
                <div className="team-settings-list">
                  {invitations.map((inv) => (
                    <div className="team-settings-row od-team-row" key={inv.id}>
                      <span className="avatar avatar-purple">{initialsOf(inv.name || inv.email)}</span>
                      <div className="od-team-meta">
                        <strong>{inv.name || inv.email}</strong>
                        <small>
                          {inv.email} · {inv.role}
                        </small>
                      </div>
                      <div className="od-team-controls">
                        <button
                          type="button"
                          className="od-chip-btn"
                          onClick={() => copyToken(inv)}
                          title="Copy invite link"
                        >
                          {copiedId === inv.id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === inv.id ? "Copied" : "Copy link"}
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            className="od-icon-btn danger"
                            title="Revoke invitation"
                            disabled={busyId === inv.id}
                            onClick={() => handleRevoke(inv)}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {canManage && (
          <div className="settings-section" id="audit">
            <div>
              <h2 style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <History size={16} /> Audit logs
              </h2>
              <p>Recent workspace configuration and team access events.</p>
            </div>
            <div className="team-settings-list" style={{ width: "100%" }}>
              {auditLogs.length === 0 ? (
                <div className="empty-state">No audit events recorded yet.</div>
              ) : (
                auditLogs.slice(0, 12).map((log) => (
                  <div className="team-settings-row od-team-row" key={log.id}>
                    <div className="od-team-meta">
                      <strong>{log.action}</strong>
                      <small>
                        {log.actor_name} · {log.target || "Workspace"} ·{" "}
                        {new Date(log.created_at).toLocaleString()}
                      </small>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}