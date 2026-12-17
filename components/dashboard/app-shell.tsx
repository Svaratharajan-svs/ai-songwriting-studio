
import { SidebarNav } from "../sidebar/sidebar-nav";
import { LogoutButton } from "./logout-button";

export function AppShell({
  children,
  email,
  credits,
}: {
  children: React.ReactNode;
  email: string;
  credits: number;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/dashboard">
          ✦ Songcraft
        </a>

        <span className="eyebrow">WORKSPACE</span>

        <SidebarNav />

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
