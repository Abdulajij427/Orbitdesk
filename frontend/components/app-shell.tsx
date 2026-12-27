"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  ChevronDown,
  CircleHelp,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
  Zap,
  Workflow,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { getDashboard, getMe, logout, token, type Ticket, type UserProfile } from "@/lib/api";

export function AppShell({
  children,
  title,
  subtitle,
  action,
}: {
  children: ReactNode;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [openCount, setOpenCount] = useState<number>(0);
  const [pendingActionsCount, setPendingActionsCount] = useState<number>(0);
  const [aiCount, setAiCount] = useState<number>(0);
  const [creditLimit, setCreditLimit] = useState<number>(1000);
  const [recentTickets, setRecentTickets] = useState<Ticket[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeHash, setActiveHash] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("orbitdesk_theme") as "dark" | "light" | null;
    if (saved) {
      setTheme(saved);
      document.documentElement.dataset.theme = saved;
    }
    const syncHash = () => setActiveHash(window.location.hash || "");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  const refreshShell = useCallback(() => {
    if (!token()) return;
    getMe()
      .then((me) => {
        setProfile(me);
        if (me.organization?.ai_reply_limit) {
          setCreditLimit(me.organization.ai_reply_limit);
        }
      })
      .catch(() => {});
    getDashboard()
      .then((d) => {
        setOpenCount(d.open_tickets);
        setPendingActionsCount(d.pending_actions_count || 0);
        setAiCount(d.ai_assisted_replies);
        if (d.ai_reply_limit) setCreditLimit(d.ai_reply_limit);
        setRecentTickets(d.recent_tickets || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshShell();
    window.addEventListener("orbitdesk:org-updated", refreshShell);
    return () => window.removeEventListener("orbitdesk:org-updated", refreshShell);
  }, [pathname, refreshShell]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("orbitdesk_theme", next);
    document.documentElement.dataset.theme = next;
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSearchOpen(false);
    const q = searchQuery.trim();
    router.push(q ? `/tickets?search=${encodeURIComponent(q)}` : "/tickets");
  }

  const orgName = profile?.organization?.name || "OrbitDesk Workspace";
  const orgInitial = orgName.charAt(0).toUpperCase() || "O";
  const userName = profile
    ? `${profile.user.first_name} ${profile.user.last_name}`.trim() || profile.user.email
    : "Loading...";
  const userInitials =
    userName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U";

  const navItems = [
    { label: "Overview", href: "/", icon: LayoutDashboard },
    {
      label: "Tickets",
      href: "/tickets",
      icon: LifeBuoy,
      count: openCount > 0 ? String(openCount) : undefined,
    },
    {
      label: "Approvals",
      href: "/approvals",
      icon: ShieldAlert,
      count: pendingActionsCount > 0 ? String(pendingActionsCount) : undefined,
    },
    { label: "Knowledge base", href: "/knowledge", icon: BookOpen },
    { label: "Workflows", href: "/workflows", icon: Workflow },
    { label: "Team", href: "/settings#team", icon: Users },
    { label: "Settings", href: "/settings", icon: Settings },
  ];

  const usagePct = Math.min(100, Math.round((aiCount / creditLimit) * 100));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Zap size={19} fill="currentColor" />
          </span>
          <span>
            orbit<span className="brand-light">desk</span>
          </span>
        </Link>

        <Link
          href="/settings"
          className="workspace-switcher"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <span className="workspace-avatar">{orgInitial}</span>
          <span className="workspace-copy">
            <strong>{orgName}</strong>
            <small>{profile?.role ? `${profile.role} workspace` : "Active workspace"}</small>
          </span>
          <ChevronDown size={15} className="muted-icon" />
        </Link>

        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            let active = false;
            if (item.href === "/") {
              active = pathname === "/";
            } else if (item.href === "/settings#team") {
              active = pathname === "/settings" && activeHash === "#team";
            } else if (item.href === "/settings") {
              active = pathname === "/settings" && activeHash !== "#team";
            } else {
              active = pathname.startsWith(item.href);
            }

            return (
              <Link
                key={item.label}
                href={item.href}
                className={`nav-item ${active ? "active" : ""}`}
                onClick={() => {
                  if (item.href.includes("#")) setActiveHash("#team");
                  else setActiveHash("");
                }}
              >
                <Icon size={17} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.count && <span className="nav-count">{item.count}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />
        <div className="ai-usage">
          <div className="usage-top">
            <span>
              <Zap size={14} /> AI replies
            </span>
            <strong>{usagePct}%</strong>
          </div>
          <div className="usage-track">
            <span style={{ width: `${Math.max(usagePct, aiCount > 0 ? 4 : 0)}%` }} />
          </div>
          <p>
            {aiCount} of {creditLimit} AI replies used
          </p>
          <Link href="/approvals" className="upgrade-link" style={{ textDecoration: "none" }}>
            Action guardrails <span>→</span>
          </Link>
        </div>

        <div className="sidebar-bottom">
          <Link href="/settings" className="nav-item">
            <CircleHelp size={17} /> Help & support
          </Link>
          <button
            type="button"
            className="profile-row od-profile-btn"
            onClick={logout}
            title="Sign out"
          >
            <div className="avatar avatar-purple">{userInitials}</div>
            <div className="profile-copy" style={{ textAlign: "left" }}>
              <strong>{userName}</strong>
              <small>Click to sign out</small>
            </div>
            <LogOut size={15} className="muted-icon" />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>{orgName}</span>
            <span className="crumb-slash">/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions" style={{ position: "relative" }}>
            <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
              <Search size={15} />
              <span>Search tickets...</span>
              <kbd>⌘ K</kbd>
            </button>

            <button
              type="button"
              className="icon-button"
              onClick={toggleTheme}
              aria-label="Toggle colour theme"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <div style={{ position: "relative" }}>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setMenuOpen(false);
                }}
                aria-label="Notifications"
              >
                <Bell size={17} />
                {(openCount > 0 || pendingActionsCount > 0) && <i />}
              </button>

              {notifOpen && (
                <div className="od-dropdown">
                  <div className="od-dropdown-head">
                    Recent tickets ({openCount} open · {pendingActionsCount} approvals)
                  </div>
                  {recentTickets.length === 0 ? (
                    <div className="od-dropdown-empty">No recent notifications.</div>
                  ) : (
                    recentTickets.slice(0, 4).map((t) => (
                      <Link
                        key={t.id}
                        href={`/tickets/${t.id}`}
                        className="od-dropdown-item"
                        onClick={() => setNotifOpen(false)}
                      >
                        <strong>{t.subject}</strong>
                        <small>
                          {t.requester_name} · {t.status}
                        </small>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="topbar-divider" />

            <div style={{ position: "relative" }}>
              <button
                type="button"
                className="avatar avatar-purple od-avatar-btn"
                onClick={() => {
                  setMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
              >
                {userInitials}
              </button>

              {menuOpen && (
                <div className="od-dropdown">
                  <div className="od-dropdown-head">
                    <div>{userName}</div>
                    <small style={{ opacity: 0.7 }}>{profile?.user.email}</small>
                  </div>
                  <Link
                    href="/settings"
                    className="od-dropdown-item"
                    onClick={() => setMenuOpen(false)}
                  >
                    <Settings size={14} /> Workspace settings
                  </Link>
                  <button type="button" className="od-dropdown-item danger" onClick={logout}>
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{orgName.toUpperCase()}</div>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
            {action}
          </div>
          {children}
          <footer className="footer">
            <span>© 2026 OrbitDesk</span>
            <span>
              <ShieldCheck size={13} /> Your workspace is secure
            </span>
          </footer>
        </div>
      </main>

      {searchOpen && (
        <div className="od-modal-backdrop" onClick={() => setSearchOpen(false)}>
          <form
            className="od-modal"
            onSubmit={handleSearchSubmit}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Search size={18} />
              <input
                autoFocus
                className="od-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tickets by subject, customer name, or email..."
              />
              <button
                type="button"
                className="od-icon-btn"
                onClick={() => setSearchOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="submit" className="button button-primary">
                Search tickets
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}