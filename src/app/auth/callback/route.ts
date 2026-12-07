import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase";
import { safeRedirectPath } from "@/lib/server-validation";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const redirectParam = request.nextUrl.searchParams.get("redirect");
  const safeRedirect = safeRedirectPath(redirectParam, "/dashboard");
  const origin = request.nextUrl.origin;

  if (code) {
    const response = NextResponse.redirect(`${origin}${safeRedirect}`);
    const supabase = createClient(request, response);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return response;
  }
  return NextResponse.redirect(`${origin}/login`);
}
