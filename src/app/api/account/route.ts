import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/route-auth";
import { deleteAccountRows } from "@/lib/account-deletion";

/**
 * Hapus akun: seluruh data user, lalu identitas auth bila service role tersedia.
 * Tanpa SUPABASE_SERVICE_ROLE_KEY data tetap terhapus (auth.uid row tetap ada,
 * tapi tanpa data apa pun) dan sesi diakhiri oleh klien.
 */
export const DELETE = withAuth(async (_request, { supabase, user }) => {
  try {
    const results = await deleteAccountRows(supabase, user.id);
    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
      console.error("Account delete partial failure:", failed);
      return NextResponse.json(
        { error: "Sebagian data gagal dihapus. Coba lagi." },
        { status: 502 }
      );
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (serviceKey && url) {
      const admin = createAdminClient(url, serviceKey, {
        auth: { persistSession: false },
      });
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) {
        console.error("Auth deleteUser error:", error.message);
        return NextResponse.json(
          { error: "Data terhapus, tetapi identitas login gagal dihapus." },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Account delete error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus akun" },
      { status: 502 }
    );
  }
});
