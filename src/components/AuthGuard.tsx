"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase";
import { clearLocalProjectCache } from "@/lib/project-store";

const checkingFallback = (
  <div role="status" aria-live="polite" className="flex min-h-dvh items-center justify-center gap-2 bg-canvas text-sm text-muted">
    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
    Memeriksa sesi…
  </div>
);

function AuthGuardInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const supabase = createClient();
      const { data, error } = await supabase.auth.getUser();
      if (cancelled) return;
      if (error || !data.user) {
        clearLocalProjectCache();
        const target = pathname && pathname.startsWith("/") ? pathname : "/dashboard";
        router.replace(`/login?redirect=${encodeURIComponent(target)}`);
        return;
      }
      setAuthorized(true);
    };
    check();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (!authorized) return checkingFallback;

  return <>{children}</>;
}

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={checkingFallback}>{<AuthGuardInner>{children}</AuthGuardInner>}</Suspense>;
}
