"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, BookOpen, ChevronDown, CircleHelp, LayoutDashboard, LifeBuoy, Moon, Search, Settings, ShieldCheck, Sun, Users, Zap
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const navItems = [
  { label: "Overview", href: "/", icon: LayoutDashboard },
  { label: "Tickets", href: "/tickets", icon: LifeBuoy, count: "12" },
  { label: "Knowledge base", href: "/knowledge", icon: BookOpen },
  { label: "Team", href: "/settings#team", icon: Users },
  { label: "Settings", href: "/settings", icon: Settings }
];

export function AppShell({ children, title, subtitle, action }: {
  children: ReactNode; title: string; subtitle: string; action?: ReactNode;
}) {
  const pathname = usePathname();
  const [theme, setTheme] = useState<'dark'|'light'>('dark');
  useEffect(() => { const saved = localStorage.getItem('orbitdesk_theme') as 'dark'|'light'|null; if (saved) { setTheme(saved); document.documentElement.dataset.theme = saved; } }, []);
  function toggleTheme() { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); localStorage.setItem('orbitdesk_theme', next); document.documentElement.dataset.theme = next; }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark"><Zap size={19} fill="currentColor" /></span>
          <span>orbit<span className="brand-light">desk</span></span>
        </Link>

        <button className="workspace-switcher">
          <span className="workspace-avatar">T</span>
          <span className="workspace-copy"><strong>TechStore Inc.</strong><small>Free workspace</small></span>
          <ChevronDown size={15} className="muted-icon" />
        </button>

        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href.split("#")[0]);
            return (
              <Link key={item.label} href={item.href} className={`nav-item ${active ? "active" : ""}`}>
                <Icon size={17} strokeWidth={1.8} />
                <span>{item.label}</span>
                {item.count && <span className="nav-count">{item.count}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />
        <div className="ai-usage">
          <div className="usage-top"><span><Zap size={14} /> AI usage</span><strong>68%</strong></div>
          <div className="usage-track"><span /></div>
          <p>680 of 1,000 AI credits used</p>
          <button className="upgrade-link">View usage <span>→</span></button>
        </div>
        <div className="sidebar-bottom">
          <Link href="/settings" className="nav-item"><CircleHelp size={17} /> Help & support</Link>
          <div className="profile-row">
            <div className="avatar avatar-purple">RS</div>
            <div className="profile-copy"><strong>Rahul Sharma</strong><small>Workspace admin</small></div>
            <ChevronDown size={15} className="muted-icon" />
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{title}</strong></div>
          <div className="topbar-actions">
            <button className="search-trigger"><Search size={15} /><span>Search anything...</span><kbd>⌘ K</kbd></button>
            <button className="icon-button" onClick={toggleTheme} aria-label="Toggle colour theme">{theme === 'dark' ? <Sun size={17}/> : <Moon size={17}/>}</button>
            <button className="icon-button" aria-label="Notifications"><Bell size={17} /><i /></button>
            <div className="topbar-divider" />
            <div className="avatar avatar-purple">RS</div>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div><div className="eyebrow">TECHSTORE WORKSPACE</div><h1>{title}</h1><p>{subtitle}</p></div>
            {action}
          </div>
          {children}
          <footer className="footer"><span>© 2026 OrbitDesk</span><span><ShieldCheck size={13} /> Your workspace is secure</span></footer>
        </div>
      </main>
    </div>
  );
}
