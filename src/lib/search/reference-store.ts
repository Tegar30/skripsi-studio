import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDeduplicationSets, filterDuplicates } from "../reference-dedup";
import { sourceToReference } from "./to-reference";
import type { NormalizedSource } from "./types";

export interface PersistReferencesOptions {
  isVerified?: boolean;
  selectColumns?: string;
}

const DEFAULT_SELECT_COLUMNS =
  "id,file_url,url,source_type,extracted_text,metadata,is_verified,created_at";

/**
 * Adapter persistensi bersama untuk menyimpan NormalizedSource ke tabel `project_references`
 * sambil mencegah duplikasi DOI/judul pada proyek yang sama.
 */
export async function persistProjectReferences(
  supabase: SupabaseClient,
  projectId: string,
  sources: NormalizedSource[],
  options: PersistReferencesOptions = {}
): Promise<{ added: number; references: unknown[] }> {
  const isVerified = options.isVerified ?? false;
  const selectColumns = options.selectColumns ?? DEFAULT_SELECT_COLUMNS;

  const { data: existing } = await supabase
    .from("project_references")
    .select("id,metadata")
    .eq("project_id", projectId);

  const existingRows = (existing ?? []) as Array<{
    id: string;
    metadata?: Record<string, unknown> | null;
  }>;

  const { seenDoi, seenTitle } = buildDeduplicationSets(existingRows);
  const toInsert = filterDuplicates(sources, seenDoi, seenTitle)
    .map((s) => sourceToReference(s))
    .map((row) => ({
      project_id: projectId,
      file_url: row.file_url,
      url: row.url,
      source_type: row.source_type,
      extracted_text: row.extracted_text,
      metadata: row.metadata,
      is_verified: isVerified,
    }));

  if (toInsert.length > 0) {
    const { error } = await supabase
      .from("project_references")
      .insert(toInsert);
    if (error) throw error;
  }

  const { data: allRefs, error: listError } = await supabase
    .from("project_references")
    .select(selectColumns)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (listError) throw listError;

  return {
    added: toInsert.length,
    references: allRefs ?? [],
  };
}
