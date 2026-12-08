import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines";
import { createClient } from "./supabase";
import type { Chapter, Project, SubChapter, WritingGuideline } from "./types";

type SupabaseClientLike = ReturnType<typeof createClient>;

export type ChapterWriteInput = {
  chapter_number: number;
  title: string;
  subchapters: SubChapter[];
  is_locked: boolean;
  content?: string;
};

export type GetProjectOptions = {
  userId?: string;
  includeGuideline?: boolean;
};

export interface ProjectRepository {
  get(projectId: string, options?: GetProjectOptions): Promise<Project | null>;
  saveChapters(projectId: string, chapters: ChapterWriteInput[]): Promise<void>;
}

export function mapChapterRows(rows: unknown): Chapter[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((c: Record<string, unknown>) => ({
      id: c.id as string,
      chapter_number: c.chapter_number as number,
      title: c.title as string,
      subchapters: (c.subchapters as SubChapter[]) || [],
      content: (c.content as string) || "",
      is_locked: (c.is_locked as boolean) || false,
    }))
    .sort((a, b) => a.chapter_number - b.chapter_number);
}

export function createSupabaseProjectRepository(
  supabase: SupabaseClientLike
): ProjectRepository {
  return {
    async get(projectId, options = {}) {
      let query = supabase
        .from("projects")
        .select("*, chapters(*)")
        .eq("id", projectId);

      if (options.userId) {
        query = query.eq("user_id", options.userId);
      }

      const { data: row, error } = await query.maybeSingle();
      if (error || !row) return null;

      const chapters = mapChapterRows(row.chapters);

      if (!options.includeGuideline) {
        return { ...row, chapters } as Project;
      }

      let guideline = DEFAULT_GUIDELINE;
      if (row.guideline_id) {
        const { data: guidelineRow } = await supabase
          .from("writing_guidelines")
          .select(
            "id,campus_name,is_public_template,typography,page_setup,numbering_rules,chapter_templates"
          )
          .eq("id", row.guideline_id as string)
          .maybeSingle();

        if (guidelineRow) {
          guideline = mergeGuideline(
            DEFAULT_GUIDELINE,
            guidelineRow as Partial<WritingGuideline>
          );
        }
      }

      return { ...row, chapters, guideline } as Project;
    },

    async saveChapters(projectId, chapters) {
      if (chapters.length > 0) {
        const normalized = chapters.map((ch) => ({
          project_id: projectId,
          chapter_number: ch.chapter_number,
          title: ch.title,
          subchapters: ch.subchapters,
          is_locked: ch.is_locked,
          ...(ch.content !== undefined ? { content: ch.content } : {}),
        }));

        const { error: upsertErr } = await supabase
          .from("chapters")
          .upsert(normalized, { onConflict: "project_id,chapter_number" });
        if (upsertErr) throw upsertErr;

        const numbers = normalized.map((c) => c.chapter_number);
        const { error: delErr } = await supabase
          .from("chapters")
          .delete()
          .eq("project_id", projectId)
          .not("chapter_number", "in", `(${numbers.join(",")})`);
        if (delErr) throw delErr;
      } else {
        const { error: delErr } = await supabase
          .from("chapters")
          .delete()
          .eq("project_id", projectId);
        if (delErr) throw delErr;
      }
    },
  };
}

export function createInMemoryProjectRepository(
  seed: Project[] = []
): ProjectRepository {
  const store = new Map<string, Project>();
  for (const project of seed) {
    store.set(project.id, structuredClone(project));
  }

  return {
    async get(projectId, options = {}) {
      const project = store.get(projectId);
      if (!project) return null;
      if (
        options.userId &&
        (project as { user_id?: string }).user_id !== options.userId
      ) {
        return null;
      }
      const cloned = structuredClone(project);
      if (options.includeGuideline && !cloned.guideline) {
        cloned.guideline = DEFAULT_GUIDELINE;
      }
      return cloned;
    },

    async saveChapters(projectId, chapters) {
      const project = store.get(projectId);
      if (!project) return;
      const existingByNum = new Map(
        (project.chapters || []).map((ch) => [ch.chapter_number, ch])
      );
      project.chapters = chapters.map((ch) => {
        const prev = existingByNum.get(ch.chapter_number);
        return {
          id: prev?.id ?? `ch-${ch.chapter_number}`,
          chapter_number: ch.chapter_number,
          title: ch.title,
          subchapters: structuredClone(ch.subchapters),
          content: ch.content ?? prev?.content ?? "",
          is_locked: ch.is_locked,
        };
      });
    },
  };
}
