"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, BookOpen, Loader2 } from "lucide-react";
import { signIn, signUp, signInWithGoogle } from "@/lib/supabase";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const safeRedirect = redirectParam && redirectParam.startsWith("/") && !redirectParam.startsWith("//")
    ? redirectParam
    : "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const { error } = mode === "login" ? await signIn(email, password) : await signUp(email, password);
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      router.refresh();
      router.push(safeRedirect);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    const { error } = await signInWithGoogle(safeRedirect);
    if (error) setErrorMsg(error.message);
  };

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.85fr)]">
      <section className="hidden flex-col justify-between border-r border-line p-12 lg:flex xl:p-20">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-accent" strokeWidth={1.7} aria-hidden="true" />
          <span className="text-lg font-semibold tracking-tight">Skripsi Studio</span>
        </div>
        <div className="max-w-xl pb-12">
          <p className="max-w-md text-4xl font-medium leading-[1.15] tracking-[-0.035em] text-ink xl:text-5xl">
            Satu ruang untuk menuntaskan naskah, satu bab pada satu waktu.
          </p>
          <p className="mt-8 max-w-md text-base leading-7 text-muted">
            Susun gagasan, pedoman, referensi, dan tulisan dalam alur kerja yang tetap terbaca.
          </p>
        </div>
        <p className="text-sm text-muted">Dari gagasan awal hingga dokumen akhir.</p>
      </section>

      <section className="flex items-center justify-center bg-paper px-5 py-12 sm:px-10 lg:px-12">
        <div className="w-full max-w-sm">
          <div className="mb-12 flex items-center gap-2.5 lg:hidden">
            <BookOpen className="h-5 w-5 text-accent" strokeWidth={1.7} aria-hidden="true" />
            <span className="font-semibold">Skripsi Studio</span>
          </div>

          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-ink">
            {mode === "login" ? "Lanjutkan tulisan Anda" : "Mulai ruang kerja Anda"}
          </h1>
          <p className="mt-3 text-[0.9375rem] leading-6 text-muted">
            {mode === "login" ? "Masuk untuk membuka proyek dan naskah terakhir." : "Buat akun untuk menyimpan proyek skripsi."}
          </p>

          <form onSubmit={handleSubmit} className="mt-10 space-y-5">
            {errorMsg ? (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
                {errorMsg}
              </div>
            ) : null}
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-semibold">Email</label>
              <input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                placeholder="nama@kampus.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="password" className="block text-sm font-semibold">Kata sandi</label>
              <input
                id="password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="min-h-12 w-full rounded-md border border-line bg-paper px-3.5 text-base text-ink placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-ink px-4 text-[0.9375rem] font-semibold text-white hover:bg-accent disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {loading ? "Memproses…" : mode === "login" ? "Masuk" : "Buat akun"}
              {loading ? null : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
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
            {mode === "login" ? "Belum punya akun?" : "Sudah punya akun?"}{" "}
            <button
              type="button"
              onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErrorMsg(null); }}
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
