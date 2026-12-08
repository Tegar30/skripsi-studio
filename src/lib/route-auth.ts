import { type NextRequest, NextResponse } from "next/server";
import { getRouteAuth } from "./supabase";

type RouteAuthResult = Awaited<ReturnType<typeof getRouteAuth>>;

export type AuthenticatedContext = {
  supabase: RouteAuthResult["supabase"];
  user: NonNullable<RouteAuthResult["user"]>;
};

export type AuthenticatedHandler = (
  request: NextRequest,
  auth: AuthenticatedContext
) => Promise<Response> | Response;

export function withAuth(
  handler: AuthenticatedHandler,
  resolveAuth: (request: NextRequest) => Promise<RouteAuthResult> = getRouteAuth
) {
  return async function (request: NextRequest): Promise<Response> {
    const { supabase, user } = await resolveAuth(request);
    if (!user) {
      return NextResponse.json(
        { error: "Sesi login tidak ditemukan" },
        { status: 401 }
      );
    }
    return handler(request, { supabase, user });
  };
}
