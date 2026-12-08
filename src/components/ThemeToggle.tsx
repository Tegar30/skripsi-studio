"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import {
  applyTheme,
  getStoredTheme,
  resolveIsDark,
  THEME_EVENT_NAME,
} from "@/lib/theme";

export default function ThemeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sync = () => setIsDark(resolveIsDark(getStoredTheme()));
    queueMicrotask(() => {
      if (cancelled) return;
      sync();
      setMounted(true);
    });

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (getStoredTheme() === "system") {
        applyTheme("system");
      }
    };
    window.addEventListener(THEME_EVENT_NAME, sync);
    media.addEventListener("change", onSystemChange);
    return () => {
      cancelled = true;
      window.removeEventListener(THEME_EVENT_NAME, sync);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  const toggle = () => {
    const next = isDark ? "light" : "dark";
    applyTheme(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        mounted && isDark ? "Ganti ke tema terang" : "Ganti ke tema gelap"
      }
      title={mounted && isDark ? "Mode Terang" : "Mode Gelap"}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink transition-colors hover:border-accent hover:text-accent"
    >
      {mounted && isDark ? (
        <Sun className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
