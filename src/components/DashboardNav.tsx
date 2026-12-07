"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

function NavItems() {
  const pathname = usePathname();
  const links = [
    { href: "/dashboard", label: "Beranda" },
    { href: "/dashboard/proyek", label: "Proyek" },
    { href: "/dashboard/brainstorming", label: "Brainstorming" },
    { href: "/dashboard/pedoman", label: "Pedoman" },
  ];

  return (
    <nav aria-label="Navigasi utama" className="order-3 flex w-full min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap [-ms-overflow-style:none] [scrollbar-width:none] sm:order-none sm:w-auto sm:flex-1 [&::-webkit-scrollbar]:hidden">
      {links.map(({ href, label }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-3 py-2 text-sm ${active ? "bg-accent-soft font-bold text-ink" : "font-semibold text-muted hover:bg-paper hover:text-ink"}`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function DashboardNav() {
  return (
    <Suspense fallback={<div className="flex h-9 w-48 items-center text-xs text-muted">Memuat menu…</div>}>
      <NavItems />
    </Suspense>
  );
}
