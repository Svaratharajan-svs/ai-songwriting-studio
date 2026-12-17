
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { label: "Overview", href: "/dashboard" },
  { label: "Lyric generator", href: "/lyrics" },
  { label: "Music prompt", href: "/music-prompt" },
  { label: "History", href: "/history" },
];

export function SidebarNav() {
  const pathname = usePathname();

  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);

  // Clear the loading state after navigation completes.
  useEffect(() => {
    pendingRef.current = null;
    setPendingHref(null);
  }, [pathname]);

  function handleNavigation(
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) {
    if (pendingRef.current) {
      e.preventDefault();
      return;
    }

    if (pathname === href) return;

    pendingRef.current = href;
    setPendingHref(href);
  }

  function isActive(href: string) {
    if (href === "/dashboard") {
      return pathname === href;
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <nav className="sidebar-nav">
      {navItems.map((item) => {
        const active = isActive(item.href);
        const pending = pendingHref === item.href;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={(e) => handleNavigation(e, item.href)}
            className={[
              active ? "active" : "",
              pending ? "pending" : "",
              pendingHref && !pending ? "nav-disabled" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-current={active ? "page" : undefined}
            aria-disabled={Boolean(pendingHref)}
            tabIndex={pendingHref ? -1 : 0}
          >
            <span>{item.label}</span>

            {pending && (
              <span className="nav-loading">
                <span className="nav-spinner" />
                Opening...
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
