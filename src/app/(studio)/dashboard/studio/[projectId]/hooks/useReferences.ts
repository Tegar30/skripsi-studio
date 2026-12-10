import { useCallback, useState } from "react";
import { authFetch, createClient } from "@/lib/supabase";
import { parseRefSettings, type RefSettings } from "@/lib/preferences";
import type { Chapter, Project, SubChapter } from "@/lib/types";

export { parseRefSettings as readRefSettings, type RefSettings };

export type ReferenceSourceType = "journal" | "book" | "regulation" | "web";

export interface ReferenceItem {
  id: string;
  file_url?: string | null;
  extracted_text?: string | null;
  metadata?: {
    title?: string;
    authors?: string[];
    year?: number;
    journal?: string;
    doi?: string;
    url?: string;
    sourceType?: ReferenceSourceType;
    fileName?: string;
    verified?: boolean;
    isGoogleNewsRedirect?: boolean;
    redirectNote?: string;
  };
}

export function useReferences({
  projectId,
  project,
  activeChapter,
  activeSubchapter,
}: {
  projectId: string;
  project: Project | null;
  activeChapter?: Chapter;
  activeSubchapter?: SubChapter;
}) {
  const [references, setReferences] = useState<ReferenceItem[]>([]);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [referenceSearching, setReferenceSearching] = useState(false);
  const [referenceError, setReferenceError] = useState("");
  const [referenceType, setReferenceType] =
    useState<ReferenceSourceType>("journal");
  const [refSettings, setRefSettings] = useState<RefSettings>(
    parseRefSettings(undefined)
  );
  const [showRefFilterEdit, setShowRefFilterEdit] = useState(false);
  const [pendingDeleteRefId, setPendingDeleteRefId] = useState<string | null>(
    null
  );

  const refreshReferences = useCallback(async () => {
    try {
      const res = await authFetch(
        `/api/references?projectId=${encodeURIComponent(projectId)}`
      );
      const data = await res.json();
      if (!res.ok) return [];
      const list = (data.references || []) as ReferenceItem[];
      setReferences(list);
      return list;
    } catch {
      return [];
    }
  }, [projectId]);

  const handleReferenceSearch = async () => {
    if (referenceSearching) return;
    setReferenceSearching(true);
    setReferenceError("");
    try {
      const query = [
        project?.title,
        activeChapter?.title,
        activeSubchapter?.title,
      ]
        .filter(Boolean)
        .join(" ");
      const res = await authFetch("/api/references/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          query,
          minYear: refSettings.minYear,
          language: refSettings.language,
          refOrigin: refSettings.refOrigin,
          refSource: refSettings.refSource,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mencari referensi");
      setReferences((data.references || []) as ReferenceItem[]);
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceSearching(false);
    }
  };

  const handleReferenceUpload = async (file?: File) => {
    if (!file) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      let extractRes: Response;
      // File besar (> batas body Vercel 4,5 MB): unggah ke Storage dulu,
      // kirim path-nya saja — body kecil, tidak kena 413.
      if (file.size > 4_000_000) {
        const supabase0 = createClient();
        const { data: auth0 } = await supabase0.auth.getUser();
        if (!auth0.user) {
          throw new Error("Sesi login tidak ditemukan. Silakan masuk kembali.");
        }
        const safeName0 = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
        const tpath = `${auth0.user.id}/extract/${crypto.randomUUID()}-${safeName0}`;
        const up = await supabase0.storage
          .from("reference-docs")
          .upload(tpath, file, { contentType: file.type, upsert: false });
        if (up.error) {
          throw new Error(
            `Gagal mengunggah file besar ke server: ${up.error.message}`
          );
        }
        extractRes = await authFetch("/api/references/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storagePath: tpath }),
        });
      } else {
        const fd = new FormData();
        fd.append("file", file);
        extractRes = await authFetch("/api/references/extract", {
          method: "POST",
          body: fd,
        });
      }
      let extracted;
      try {
        extracted = await extractRes.json();
      } catch {
        throw new Error(
          `Server mengirim respons kosong (${extractRes.status}). Coba ulangi atau gunakan file yang lebih kecil.`
        );
      }
      const extractedText = String(extracted?.extractedText || "");
      if (!extractRes.ok || !extractedText) {
        throw new Error(extracted?.error || "Gagal mengekstrak referensi");
      }

      const suggested = extracted.suggestedMetadata ?? {};
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      let fileUrl: string | undefined;
      if (auth.user) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-");
        const path = `${auth.user.id}/${projectId}/${crypto.randomUUID()}-${safeName}`;
        const { error } = await supabase.storage
          .from("reference-docs")
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          });
        if (!error) fileUrl = path;
      }

      const res = await authFetch("/api/references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          fileUrl,
          extractedText,
          metadata: {
            title: String(
              suggested.title || file.name.replace(/\.[^.]+$/, "")
            ).slice(0, 300),
            authors: Array.isArray(suggested.authors)
              ? suggested.authors.map(String).slice(0, 20)
              : [],
            year: typeof suggested.year === "number" ? suggested.year : null,
            sourceType: referenceType,
            fileName: file.name,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
  };

  const handleReferenceDelete = (id: string) => {
    setPendingDeleteRefId(id);
  };

  const confirmReferenceDelete = async () => {
    const id = pendingDeleteRefId;
    setPendingDeleteRefId(null);
    if (!id) return;
    setReferenceBusy(true);
    setReferenceError("");
    try {
      const res = await authFetch(
        `/api/references?id=${encodeURIComponent(id)}&projectId=${encodeURIComponent(projectId)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus referensi");
      await refreshReferences();
    } catch (error) {
      setReferenceError((error as Error).message);
    } finally {
      setReferenceBusy(false);
    }
  };

  return {
    references,
    setReferences,
    referenceBusy,
    referenceSearching,
    referenceError,
    referenceType,
    setReferenceType,
    refSettings,
    setRefSettings,
    showRefFilterEdit,
    setShowRefFilterEdit,
    pendingDeleteRefId,
    setPendingDeleteRefId,
    refreshReferences,
    handleReferenceSearch,
    handleReferenceUpload,
    handleReferenceDelete,
    confirmReferenceDelete,
  };
}
