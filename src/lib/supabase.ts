import { createBrowserClient, createServerClient } from "@supabase/ssr";
import { type NextRequest, type NextResponse } from "next/server";
import { safeRedirectPath } from "./server-validation";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export function createClient(request?: NextRequest, response?: NextResponse) {
  if (request) {
    return createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response?.cookies.set(name, value, options);
          });
        },
      },
    });
  }
  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}

export async function getRouteAuth(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (token) {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return [];
        },
        setAll() {},
      },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data } = await supabase.auth.getUser(token);
    if (data.user) return { supabase, user: data.user };
  }
  const supabase = createClient(request);
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}

// fetch dengan Authorization: Bearer <access_token> agar sesi terbaca di API route.
export async function authFetch(input: string, init: RequestInit = {}) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session?.access_token) {
    headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }
  return fetch(input, { ...init, headers });
}

export async function signIn(email: string, password: string) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUp(
  email: string,
  password: string,
  fullName?: string,
  redirectPath = "/dashboard"
) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  const safePath = safeRedirectPath(redirectPath, "/dashboard");
  const emailRedirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(safePath)}`
      : undefined;
  const trimmedName = fullName?.trim();

  const result = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo,
      data: trimmedName
        ? { full_name: trimmedName, name: trimmedName }
        : undefined,
    },
  });

  if (!result.error && result.data.session && result.data.user) {
    try {
      await supabase.from("profiles").upsert(
        {
          id: result.data.user.id,
          email: result.data.user.email ?? email,
          full_name: trimmedName ?? "",
        },
        { onConflict: "id" }
      );
    } catch {
      // Abaikan jika tabel public.profiles belum tersedia atau dibatasi RLS.
    }
  }

  return result;
}

export async function signInWithGoogle(redirectPath = "/dashboard") {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  const safePath = safeRedirectPath(redirectPath, "/dashboard");
  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(safePath)}`
      : undefined;
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
}

export async function signInAsGuest() {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signInAnonymously();
}

/** Kirim email reset; tautan kembali lewat /auth/callback agar sesi recovery aktif. */
export async function requestPasswordReset(
  email: string,
  redirectPath = "/auth/reset-password"
) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback?redirect=${encodeURIComponent(safeRedirectPath(redirectPath, "/auth/reset-password"))}`
      : undefined;
  return supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
}

/** Tautkan akun tamu (anonim) ke email + kata sandi agar proyek tidak hilang. */
export async function linkGuestAccount(email: string, password: string) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.updateUser({ email: email.trim(), password });
}

export async function deleteAccount() {
  return authFetch("/api/account", { method: "DELETE" });
}

export async function signOut() {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signOut();
}
