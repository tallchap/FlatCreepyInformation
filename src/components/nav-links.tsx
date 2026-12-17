"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";

const resources = [
  { href: "/resources/quotes", label: "Quotes", description: "What people say about AI extinction risk" },
];

const links = [
  { href: "/chat", label: "Chat" },
  { href: "/search", label: "Search" },
  { href: "/browse", label: "Browse" },
  // /transcribe is shelved: the page still exists but is intentionally unlinked.
];

// After the Resources menu. Served by a rewrite to the Snippy Daily Worker, so it must be a full
// navigation, not a client-side Link. The Worker draws its own copy of this bar: keep the two in step
// (tallchap/snippy-daily-clips, site/public).
const daily = { href: "/daily", label: "Daily" };

export function NavLinks() {
  const pathname = usePathname();
  const dailyActive = pathname === daily.href || pathname.startsWith(`${daily.href}/`);

  return (
    <nav className="site-links" aria-label="Main navigation">
      {links.map((link) => {
        const active =
          pathname === link.href || (link.href === "/chat" && pathname === "/");
        const className = active ? "site-link active" : "site-link";
        return (
          <Link
            key={link.href}
            href={link.href}
            className={className}
            aria-current={active ? "page" : undefined}
          >
            {link.label}
          </Link>
        );
      })}
      <ResourcesMenu pathname={pathname} />
      <a
        href={daily.href}
        className={dailyActive ? "site-link active" : "site-link"}
        aria-current={dailyActive ? "page" : undefined}
      >
        {daily.label}
      </a>
    </nav>
  );
}

function ResourcesMenu({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = pathname.startsWith("/resources");
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div className="site-menu" ref={ref} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={active ? "site-link active" : "site-link"}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Resources <ChevronDown size={13} aria-hidden="true" style={{ transform: open ? "rotate(180deg)" : undefined }} />
      </button>
      {open && (
        <div className="site-menu-panel" role="menu">
          {resources.map((r) => (
            <Link key={r.href} href={r.href} role="menuitem" className="site-menu-item" aria-current={pathname === r.href ? "page" : undefined}>
              <strong>{r.label}</strong>
              <span>{r.description}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
