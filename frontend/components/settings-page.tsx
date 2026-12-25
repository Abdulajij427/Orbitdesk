"use client";

import { useState } from "react";
import { AppShell } from "./app-shell";

export function SettingsPage() {
  const [workspace, setWorkspace] = useState("TechStore Inc.");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  return (
    <AppShell title="Settings" subtitle="Manage your workspace preferences and team access.">
      <section className="panel settings-panel">
        <div className="settings-section"><div><h2>Workspace profile</h2><p>Basic information about your organization.</p></div><div className="settings-fields"><label>Workspace name<input value={workspace} onChange={(e) => setWorkspace(e.target.value)}/></label><label>Workspace URL<div className="input-prefix"><span>orbitdesk.app/</span><input defaultValue="techstore"/></div></label><label>Timezone<select value={timezone} onChange={(e) => setTimezone(e.target.value)}><option value="Asia/Kolkata">Asia/Kolkata (IST)</option><option value="UTC">UTC</option><option value="America/New_York">America/New_York</option></select></label><button className="button button-primary">Save changes</button></div></div>
        <div className="settings-section" id="team"><div><h2>Team members</h2><p>People who can access this workspace.</p></div><div className="team-settings-list">{[["RS","Rahul Sharma","rahul@techstore.com","Admin"],["AM","Amit Mehta","amit@techstore.com","Agent"],["PS","Priya Shah","priya@techstore.com","Agent"],["NK","Neha Kapoor","neha@techstore.com","Agent"]].map(([initials,name,email,role])=><div className="team-settings-row" key={email}><span className="avatar avatar-purple">{initials}</span><div><strong>{name}</strong><small>{email}</small></div><span className="role-pill">{role}</span></div>)}</div></div>
      </section>
    </AppShell>
  );
}
