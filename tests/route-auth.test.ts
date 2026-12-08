import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { withAuth } from "../src/lib/route-auth";

test("withAuth returns 401 and does not call handler when user is null", async () => {
  let called = false;
  const wrapped = withAuth(
    async () => {
      called = true;
      return new Response("ok");
    },
    async () => ({ supabase: {} as never, user: null })
  );

  const req = new NextRequest("http://localhost/api/test");
  const res = await wrapped(req);
  assert.equal(res.status, 401);
  const body = await res.json();
  assert.deepEqual(body, { error: "Sesi login tidak ditemukan" });
  assert.equal(called, false);
});

test("withAuth passes supabase and user to handler when authenticated", async () => {
  const fakeSupabase = { from: () => ({}) } as never;
  const fakeUser = { id: "user-123" } as never;

  const wrapped = withAuth(
    async (_req, auth) => {
      assert.equal(auth.supabase, fakeSupabase);
      assert.equal(auth.user, fakeUser);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
    async () => ({ supabase: fakeSupabase, user: fakeUser })
  );

  const req = new NextRequest("http://localhost/api/test");
  const res = await wrapped(req);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
});

test("withAuth propagates errors thrown by handler without swallowing them", async () => {
  const wrapped = withAuth(
    async () => {
      throw new Error("boom");
    },
    async () => ({ supabase: {} as never, user: { id: "user-123" } as never })
  );

  const req = new NextRequest("http://localhost/api/test");
  await assert.rejects(() => wrapped(req), /boom/);
});
