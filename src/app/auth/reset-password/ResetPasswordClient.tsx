"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BookOpen, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase";
import { validatePasswordReset } from "@/lib/auth-recovery";

const inputCls =
  "min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20";

export default function ResetPasswordClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setReady(true);
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const invalid = validatePasswordReset(password, confirm);
    if (invalid) {
      setError(invalid);
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) throw updateError;
      setDone(true);
      setPassword("");
      setConfirm("");
    } catch (err) {
      setError((err as Error).message || "Gagal memperbarui kata sandi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <BookOpen
            className="h-5 w-5 text-accent"
            strokeWidth={1.7}
            aria-hidden="true"
          />
          <span className="font-semibold">Skripsi Studio</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">
          Atur kata sandi baru
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Masukkan kata sandi baru untuk akun Anda.
        </p>

        {!ready ? (
          <p className="mt-8 flex items-center gap-2 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Memeriksa sesi…
          </p>
        ) : !hasSession ? (
          <div className="mt-8 space-y-4">
            <p
              role="alert"
              className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800"
            >
              Tautan reset tidak valid atau kedaluwarsa. Minta tautan baru dari
              halaman masuk.
            </p>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent"
            >
              Kembali ke halaman masuk
            </Link>
          </div>
        ) : done ? (
          <div className="mt-8 space-y-4">
            <p
              role="status"
              className="flex items-start gap-2.5 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm leading-6 text-green-800"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              Kata sandi diperbarui. Silakan lanjut ke dasbor.
            </p>
            <button
              type="button"
              onClick={() => {
                router.refresh();
                router.push("/dashboard");
              }}
              className="inline-flex min-h-11 items-center rounded-md bg-ink px-4 text-sm font-semibold text-white hover:bg-accent"
            >
              Buka dasbor
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-8 space-y-5">
            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
              >
                {error}
              </div>
            ) : null}
            <div className="space-y-2">
              <label
                htmlFor="reset_password"
                className="block text-sm font-semibold"
              >
                Kata sandi baru
              </label>
              <input
                id="reset_password"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className={inputCls}
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="reset_confirm"
                className="block text-sm font-semibold"
              >
                Konfirmasi kata sandi
              </label>
              <input
                id="reset_confirm"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                minLength={6}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ink px-4 text-[0.9375rem] font-semibold text-white hover:bg-accent disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {loading ? "Menyimpan…" : "Simpan kata sandi"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
