import { createBrowserClient, createServerClient } from "@supabase/ssr";
import { type NextRequest, type NextResponse } from "next/server";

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
  const supabase = createClient(request);
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}

export async function signIn(email: string, password: string) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signUp(email: string, password: string) {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signUp({ email, password });
}

export async function signInWithGoogle() {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/dashboard`
      : undefined;
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });
}

export async function signOut() {
  const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return supabase.auth.signOut();
}
