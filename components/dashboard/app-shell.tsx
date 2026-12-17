import Link from "next/link";
import { LogoutButton } from "./logout-button";
export function AppShell({
  children,
  email,
  credits,
  active,
}: {
  children: React.ReactNode;
  email: string;
  credits: number;
  active?: string;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/dashboard">
          ✦ Songcraft
        </a>
        <span className="eyebrow">WORKSPACE</span>
        <nav>
          <Link
            className={active === "overview" ? "active" : ""}
            href="/dashboard"
          >
            Overview
          </Link>
          <Link className={active === "lyrics" ? "active" : ""} href="/lyrics">
            Lyric generator
          </Link>
          <Link
            className={active === "prompt" ? "active" : ""}
            href="/music-prompt"
          >
            Music prompt
          </Link>
          <Link
            className={active === "history" ? "active" : ""}
            href="/history"
          >
            History
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="credit-card">
            <span className="muted small">AVAILABLE CREDITS</span>
            <strong>{credits}</strong>
            <span className="muted small">Starter balance: 10</span>
          </div>
          <p className="small muted">{email}</p>
          <LogoutButton />
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <span className="muted small">AI SONGWRITING STUDIO</span>
          <span className="credit-pill">{credits} credits</span>
        </header>
        <div className="page-content">{children}</div>
      </main>
    </div>
  );
}
