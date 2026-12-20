"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Config, User } from "@/lib/types";
import { api } from "@/lib/api";
import Icon from "./Icon";
const navigation = [
  { href: "/", label: "Overview", icon: "grid" },
  { href: "/reviews", label: "Reviews", icon: "review" },
  { href: "/repositories", label: "Repositories", icon: "repo" },
  { href: "/monitoring", label: "System health", icon: "activity" },
];
export default function AppShell({
  user,
  config,
  children,
}: {
  user: User | null;
  config: Config | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  if (!user) return <>{children}</>;
  const active = navigation.find((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href),
  );
  async function logout() {
    setLeaving(true);
    try {
      await api("/auth/logout", { method: "POST" });
      window.location.assign("/login");
    } catch (err) {
      setError((err as Error).message);
      setLeaving(false);
    }
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link className="brand" href="/">
          <span className="brand-mark">
            <Icon name="shield" size={24} />
          </span>
          CodeSentinel<span className="brand-dot">.</span>
        </Link>
        <div className="workspace-label">
          <span className="workspace-avatar">
            {user.username.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{user.username}&apos;s workspace</strong>
            <small>
              {config?.demo_mode ? "Demo workspace" : "Developer workspace"}
            </small>
          </div>
          <Icon name="settings" size={16} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-item ${active?.href === item.href ? "active" : ""}`}
              aria-current={active?.href === item.href ? "page" : undefined}
            >
              <Icon name={item.icon} />
              {item.label}
              {item.href === "/reviews" && (
                <span className="nav-shortcut" aria-hidden="true">
                  PR
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="eyebrow">A SECOND SET OF EYES</span>
            <p>Ship with a little more confidence.</p>
            <Link href="/guide">
              How CodeSentinel works <Icon name="arrow" size={15} />
            </Link>
          </div>
          <Link
            href="/guide"
            className={`nav-item ${pathname === "/guide" ? "active" : ""}`}
          >
            <Icon name="book" />
            Getting started
          </Link>
          <div className="profile">
            <span className="user-avatar">
              {user.username.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <strong>{user.username}</strong>
              <small>
                {config?.demo_mode ? "Local demo" : "GitHub connected"}
              </small>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              disabled={leaving}
              onClick={logout}
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
          {error && (
            <p role="alert" className="sidebar-error">
              {error}
            </p>
          )}
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" size={13} />
            <strong>{active?.label || "Getting started"}</strong>
          </div>
          <div className="topbar-right">
            <span className="workspace-mode">
              <span />
              {config?.demo_mode ? "Demo environment" : "Review workspace"}
            </span>
            <a
              href="https://github.com/PurposeKnight/CodeSentinel"
              target="_blank"
              rel="noreferrer"
              className="icon-button"
              aria-label="Open CodeSentinel on GitHub"
            >
              <Icon name="code" size={19} />
            </a>
          </div>
        </header>
        {config?.demo_mode && (
          <div className="demo-banner">
            <span>
              <strong>Demo workspace</strong> · Sample reports and simulated
              reviews. Demo data is stored in your browser; sign out to reset
              it.
            </span>
            <Link href="/guide">
              Connect the real thing <Icon name="arrow" size={14} />
            </Link>
          </div>
        )}
        <div id="main-content">{children}</div>
        <footer className="app-footer">
          <span>
            CodeSentinel{" "}
            <span className="muted">
              / Thoughtful reviews. Better releases.
            </span>
          </span>
          <Link href="/guide">
            Documentation <Icon name="external" size={12} />
          </Link>
        </footer>
      </div>
    </div>
  );
}
