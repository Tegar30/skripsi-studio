"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Settings, ChevronDown } from "lucide-react";
import { createClient, signOut } from "@/lib/supabase";
import { clearLocalProjectCache } from "@/lib/project-store";

export default function AccountMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [user, setUser] = useState<{ email?: string; name?: string } | null>(
    null
  );
  const menuRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser({
          email: data.user.email,
          name:
            data.user.user_metadata?.full_name ||
            data.user.user_metadata?.name ||
            data.user.email?.split("@")[0],
        });
      }
    });

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [supabase]);

  const handleSignOut = async () => {
    await signOut();
    clearLocalProjectCache();
    router.refresh();
    router.push("/login");
  };

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "?";

  return (
    <div className="relative ml-2" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 rounded-md p-1.5 transition-colors hover:bg-paper ${isOpen ? "bg-paper ring-1 ring-line" : ""}`}
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">
          {initials}
        </div>
        <div className="hidden flex-col items-start text-left sm:flex">
          <span className="max-w-[120px] truncate text-xs font-semibold text-ink">
            {user?.name || "Akun"}
          </span>
          <span className="max-w-[120px] truncate text-[11px] text-muted">
            {user?.email}
          </span>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-xl border border-line bg-paper p-1.5 shadow-pop">
          <div className="mb-1 border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">
              {user?.name || "Akun"}
            </p>
            <p className="truncate text-xs text-muted">{user?.email}</p>
          </div>

          <Link
            href="/dashboard/pengaturan"
            className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-accent-soft"
            onClick={() => setIsOpen(false)}
          >
            <Settings className="h-4 w-4 text-muted" aria-hidden="true" />
            Pengaturan Akun
          </Link>

          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Keluar
          </button>
        </div>
      )}
    </div>
  );
}
