import { useCallback, useState } from "react";
import { authFetch, createClient } from "@/lib/supabase";
import type { Chapter, Project, SubChapter } from "@/lib/types";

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
  };
}

export interface RefSettings {
  minYear: number;
  refOrigin: string;
  refSource: string;
  refSources: string[];
  language: string;
}

const REF_ORIGINS = [
  "Campuran (Nasional & Internasional)",
  "Nasional",
  "Internasional",
];
const REF_LANGUAGES = ["Indonesia", "Inggris", "Indonesia + Inggris"];

export function readRefSettings(
  raw: Record<string, unknown> | undefined,
  sumberReferensi?: string[]
): RefSettings {
  const value = raw ?? {};
  const year = Number(value.minYear);
  const fromProject =
    Array.isArray(sumberReferensi) && sumberReferensi.length > 0
      ? sumberReferensi
      : null;
  const fromRaw =
    Array.isArray(value.refSources) && value.refSources.length > 0
      ? value.refSources.map(String)
      : null;
  const single =
    typeof value.refSource === "string" && value.refSource
      ? value.refSource
      : "Umum";
  const refSources = fromProject ?? fromRaw ?? [single];
  return {
    minYear: Number.isFinite(year) && year > 0 ? year : 2015,
    refOrigin:
      typeof value.refOrigin === "string" && value.refOrigin
        ? value.refOrigin
        : REF_ORIGINS[0],
    refSource: refSources[0] || single,
    refSources,
    language:
      typeof value.language === "string" && value.language
        ? value.language
        : REF_LANGUAGES[0],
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
    readRefSettings(undefined)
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
      const fd = new FormData();
      fd.append("file", file);
      const extractRes = await authFetch("/api/references/extract", {
        method: "POST",
        body: fd,
      });
      const extracted = await extractRes.json();
      const extractedText = String(extracted.extractedText || "");
      if (!extractRes.ok || !extractedText) {
        throw new Error(extracted.error || "Gagal mengekstrak referensi");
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
            year:
              typeof suggested.year === "number"
                ? suggested.year
                : new Date().getFullYear(),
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
