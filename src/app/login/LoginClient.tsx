"use client";

import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, BookOpen, CheckCircle2, Loader2 } from "lucide-react";
import {
  signIn,
  signUp,
  signInWithGoogle,
  signInAsGuest,
  requestPasswordReset,
} from "@/lib/supabase";

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials"))
    return "Email atau kata sandi salah.";
  if (lower.includes("email not confirmed"))
    return "Email belum diverifikasi. Periksa kotak masuk email Anda.";
  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered")
  ) {
    return "Email sudah terdaftar. Silakan masuk atau gunakan email lain.";
  }
  if (lower.includes("at least 6 characters"))
    return "Kata sandi minimal 6 karakter.";
  if (
    lower.includes("invalid format") ||
    lower.includes("unable to validate email")
  ) {
    return "Format email tidak valid.";
  }
  if (
    lower.includes("anonymous") &&
    (lower.includes("disabled") || lower.includes("not allowed"))
  ) {
    return "Login tamu (anonymous sign-in) belum diaktifkan di pengaturan Supabase.";
  }
  if (lower.includes("rate limit"))
    return "Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.";
  return message;
}

const inputCls =
  "min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/20";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const safeRedirect =
    redirectParam &&
    redirectParam.startsWith("/") &&
    !redirectParam.startsWith("//")
      ? redirectParam
      : "/dashboard";

  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const switchMode = (next: "login" | "signup" | "forgot") => {
    setMode(next);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (mode === "signup" && !trimmedName) {
      setErrorMsg("Nama lengkap wajib diisi.");
      nameRef.current?.focus();
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg("Masukkan alamat email yang valid.");
      emailRef.current?.focus();
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setErrorMsg("Kata sandi minimal 6 karakter.");
      passwordRef.current?.focus();
      return;
    }
    if (mode !== "forgot" && mode === "login" && !password) {
      setErrorMsg("Kata sandi wajib diisi.");
      passwordRef.current?.focus();
      return;
    }

    setLoading(true);
    try {
      if (mode === "forgot") {
        const { error } = await requestPasswordReset(trimmedEmail);
        if (error) {
          setErrorMsg(mapAuthError(error.message));
          return;
        }
        setSuccessMsg(
          "Tautan reset kata sandi telah dikirim. Periksa kotak masuk email Anda."
        );
        return;
      }

      if (mode === "login") {
        const { error } = await signIn(trimmedEmail, password);
        if (error) {
          setErrorMsg(mapAuthError(error.message));
          return;
        }
        router.refresh();
        router.push(safeRedirect);
        return;
      }

      const { data, error } = await signUp(
        trimmedEmail,
        password,
        trimmedName,
        safeRedirect
      );
      if (error) {
        setErrorMsg(mapAuthError(error.message));
        return;
      }

      if (data.session) {
        router.refresh();
        router.push(safeRedirect);
        return;
      }

      if (data.user) {
        setPassword("");
        setSuccessMsg(
          "Pendaftaran berhasil. Silakan periksa kotak masuk email Anda untuk verifikasi sebelum masuk."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const { error } = await signInWithGoogle(safeRedirect);
    if (error) setErrorMsg(mapAuthError(error.message));
  };

  const handleGuestLogin = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setGuestLoading(true);
    try {
      const { error } = await signInAsGuest();
      if (error) {
        setErrorMsg(mapAuthError(error.message));
        return;
      }
      router.refresh();
      router.push(safeRedirect);
    } finally {
      setGuestLoading(false);
    }
  };

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.85fr)]">
      <section className="hidden flex-col justify-between border-r border-line p-12 lg:flex xl:p-20">
        <div className="flex items-center gap-3">
          <BookOpen
            className="h-6 w-6 text-accent"
            strokeWidth={1.7}
            aria-hidden="true"
          />
          <span className="text-lg font-bold tracking-tight">
            Skripsi Studio
          </span>
        </div>
        <div className="max-w-xl pb-12">
          <p className="max-w-md text-balance text-4xl font-bold leading-[1.15] tracking-[-0.035em] text-ink xl:text-5xl">
            Satu ruang untuk menuntaskan naskah, satu bab pada satu waktu.
          </p>
          <p className="mt-5 max-w-md text-base leading-7 text-muted">
            Susun gagasan, pedoman, referensi, dan tulisan dalam alur kerja yang
            tetap terbaca.
          </p>
        </div>
        <p className="text-sm text-muted">
          Dari gagasan awal hingga dokumen akhir.
        </p>
      </section>

      <section className="flex items-center justify-center bg-paper px-5 py-12 sm:px-10 lg:px-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <BookOpen
              className="h-5 w-5 text-accent"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <span className="font-semibold">Skripsi Studio</span>
          </div>

          <div
            role="tablist"
            aria-label="Mode autentikasi"
            className="mb-8 grid grid-cols-2 rounded-md border border-line bg-canvas p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => switchMode("login")}
              className={`min-h-10 rounded px-3 text-sm font-semibold transition-colors ${
                mode === "login"
                  ? "bg-paper text-ink shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => switchMode("signup")}
              className={`min-h-10 rounded px-3 text-sm font-semibold transition-colors ${
                mode === "signup"
                  ? "bg-paper text-ink shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              Daftar
            </button>
          </div>

          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink">
            {mode === "login"
              ? "Lanjutkan tulisan Anda"
              : mode === "signup"
                ? "Mulai ruang kerja Anda"
                : "Pulihkan akses akun"}
          </h1>
          <p className="mt-3 text-[0.9375rem] leading-6 text-muted">
            {mode === "login"
              ? "Masuk untuk membuka proyek dan naskah terakhir."
              : mode === "signup"
                ? "Buat akun untuk menyimpan proyek skripsi."
                : "Masukkan email akun, kami kirim tautan reset kata sandi."}
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            {errorMsg ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
              >
                {errorMsg}
              </div>
            ) : null}

            {successMsg ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-start gap-2.5 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm leading-6 text-green-800"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{successMsg}</span>
              </div>
            ) : null}

            {mode === "signup" ? (
              <div className="space-y-2">
                <label
                  htmlFor="full_name"
                  className="block text-sm font-semibold"
                >
                  Nama lengkap
                </label>
                <input
                  ref={nameRef}
                  id="full_name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  placeholder="Nama lengkap Anda…"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className={inputCls}
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-semibold">
                Email
              </label>
              <input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className={inputCls}
              />
            </div>

            {mode !== "forgot" ? (
              <div className="space-y-2">
                <label
                  htmlFor="password"
                  className="block text-sm font-semibold"
                >
                  Kata sandi
                </label>
                <input
                  ref={passwordRef}
                  id="password"
                  name="password"
                  type="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  spellCheck={false}
                  minLength={mode === "signup" ? 6 : undefined}
                  placeholder={
                    mode === "signup"
                      ? "Minimal 6 karakter"
                      : "Masukkan kata sandi…"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className={inputCls}
                />
              </div>
            ) : null}

            {mode === "login" ? (
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="-mt-1 self-start text-sm font-semibold text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
              >
                Lupa kata sandi?
              </button>
            ) : null}

            <button
              type="submit"
              disabled={loading || guestLoading}
              aria-busy={loading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ink px-4 text-[0.9375rem] font-semibold text-white hover:bg-accent disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {loading
                ? "Memproses…"
                : mode === "login"
                  ? "Masuk"
                  : mode === "signup"
                    ? "Buat akun"
                    : "Kirim tautan reset"}
              {loading ? null : (
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleGuestLogin}
              disabled={loading || guestLoading}
              aria-busy={guestLoading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md border border-line bg-canvas px-4 text-[0.9375rem] font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50"
            >
              {guestLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {guestLoading ? "Memproses…" : "Masuk sebagai Tamu"}
            </button>
          </form>

          <div className="my-7 flex items-center gap-4" aria-hidden="true">
            <div className="h-px flex-1 bg-line" />
            <span className="text-xs text-muted">atau</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            className="min-h-12 w-full rounded-md border border-line bg-paper px-4 text-[0.9375rem] font-semibold text-ink hover:border-muted/50 hover:bg-canvas"
          >
            Lanjut dengan Google
          </button>

          <p className="mt-8 text-sm leading-6 text-muted">
            {mode === "signup"
              ? "Sudah punya akun?"
              : mode === "forgot"
                ? "Ingat kata sandi Anda?"
                : "Belum punya akun?"}{" "}
            <button
              type="button"
              onClick={() => switchMode(mode === "login" ? "signup" : "login")}
              className="font-semibold text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
            >
              {mode === "login" ? "Daftar sekarang" : "Masuk"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
