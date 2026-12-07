import { NextResponse, type NextRequest } from "next/server";
import { getRouteAuth } from "@/lib/supabase";
import { getCatalogDetail, listCatalog, listLogos } from "@/lib/guidelines/campus-catalog";

export async function GET(request: NextRequest) {
  try {
    const { user } = await getRouteAuth(request);
    if (!user) {
      return NextResponse.json({ error: "Sesi login tidak ditemukan" }, { status: 401 });
    }

    const sp = request.nextUrl.searchParams;
    const slug = sp.get("slug");
    const id = sp.get("id");
    const logos = sp.get("logos");

    if (logos === "1") {
      const q = sp.get("q") ?? "";
      const rawLimit = Number(sp.get("limit"));
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 30;
      return NextResponse.json({ logos: listLogos(q, limit) });
    }

    if (slug || id) {
      const detail = getCatalogDetail({ slug, id });
      if (!detail) {
        return NextResponse.json({ error: "Pedoman kampus tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json(detail);
    }

    const q = sp.get("q") ?? "";
    const jenjang = sp.get("jenjang") ?? "";
    const rawLimit = Number(sp.get("limit"));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 30;

    return NextResponse.json(listCatalog({ q, jenjang, limit }));
  } catch (error) {
    console.error("Guidelines catalog GET error:", error);
    return NextResponse.json({ error: "Gagal memuat katalog pedoman" }, { status: 502 });
  }
}
