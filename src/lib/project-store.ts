import { createClient } from "./supabase";
import type { Project } from "./types";
import { createSupabaseProjectRepository } from "./project-repository";
import {
  normalizeChapterTitle,
  renumberChapterSubchapters,
  extractSubchapterContent,
  mergeChapterContent,
  getDefaultChapters,
  toRomanNumeral,
  extractPreviousChapterContext,
  collectDescendantSubchapters,
  sortSubchaptersHierarchically,
  splitGeneratedSubsections,
  isSubchapterLocked,
  canSpawnChildren,
  directChildSubchapters,
  buildGeneratedSubchapters,
} from "./chapter-tree";

const LS_PROJECTS_KEY = "skripsi_projects";
const LS_PROJECT_PREFIX = "project_";

function getLocalProject(id: string): Project | null {
  try {
    const raw = localStorage.getItem(`${LS_PROJECT_PREFIX}${id}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

interface ProjectListEntry {
  id: string;
  title: string;
  method: string;
  stage: string;
  updated_at: string;
}

function getLocalProjects(): ProjectListEntry[] {
  try {
    const raw = localStorage.getItem(LS_PROJECTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function setLocalProject(project: Project) {
  try {
    localStorage.setItem(
      `${LS_PROJECT_PREFIX}${project.id}`,
      JSON.stringify(project)
    );
    const list = getLocalProjects();
    const idx = list.findIndex((p) => p.id === project.id);
    const entry: ProjectListEntry = {
      id: project.id,
      title: project.title,
      method: project.method,
      stage: project.stage,
      updated_at: new Date().toISOString(),
    };
    if (idx >= 0) list[idx] = entry;
    else list.unshift(entry);
    localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(list));
  } catch {
    /* Abaikan QuotaExceededError / private browsing agar cloud save tetap jalan */
  }
}

function getLocalChapterContent(projectId: string, chapterId: string): string {
  try {
    return localStorage.getItem(`content_${projectId}_${chapterId}`) || "";
  } catch {
    return "";
  }
}

function setLocalChapterContent(
  projectId: string,
  chapterId: string,
  content: string
) {
  try {
    localStorage.setItem(`content_${projectId}_${chapterId}`, content);
  } catch {
    /* Abaikan QuotaExceededError / private browsing */
  }
}

export function clearLocalProjectCache() {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key === LS_PROJECTS_KEY ||
        key?.startsWith(LS_PROJECT_PREFIX) ||
        key?.startsWith("content_")
      ) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) localStorage.removeItem(key);
  } catch {
    /* localStorage tidak tersedia */
  }
}

// --- Supabase adapter ---

async function getSupabaseProject(
  id: string,
  supabase = createClient()
): Promise<Project | null> {
  return createSupabaseProjectRepository(supabase).get(id, {
    includeGuideline: true,
  });
}

async function saveSupabaseProject(project: Project): Promise<boolean> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return false;

  // Pilih hanya kolom asli tabel `projects` agar field opsional lama tidak memicu error Postgres.
  const { chapters } = project;
  const projectRow: Record<string, unknown> = {
    id: project.id,
    user_id: auth.user.id,
    guideline_id: project.guideline_id ?? null,
    title: project.title,
    research_type: project.research_type ?? "Skripsi S1",
    method: project.method,
    stage: project.stage,
    custom_outline: project.custom_outline ?? null,
    student_name: project.student_name ?? "",
    student_nim: project.student_nim ?? "",
    university_name: project.university_name ?? "",
    major: project.major ?? "",
    faculty: project.faculty ?? "",
    logo_url: project.logo_url ?? null,
    citation_style: project.citation_style ?? "APA 7th",
    initial_data_text: project.initial_data_text ?? "",
    initial_data_file_url: project.initial_data_file_url ?? null,
    ref_settings: project.ref_settings ?? {},
    research_blueprint: project.research_blueprint ?? null,
    layout_preferences: project.layout_preferences ?? {},
    writing_style_prompts: project.writing_style_prompts ?? {},
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("projects").upsert(projectRow);

  if (error) {
    console.error("saveSupabaseProject error:", error);
    return false;
  }

  if (chapters) {
    try {
      await createSupabaseProjectRepository(supabase).saveChapters(
        project.id,
        chapters
      );
    } catch {
      return false;
    }
  }

  return true;
}

// --- Public interface (the seam) ---

export async function loadProject(id: string): Promise<Project | null> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    clearLocalProjectCache();
    return null;
  }
  const remote = await getSupabaseProject(id, supabase);
  if (remote) {
    setLocalProject(remote);
    return remote;
  }
  return getLocalProject(id);
}

export async function saveProject(project: Project): Promise<boolean> {
  // Salinan lokal selalu diperbarui agar daftar proyek tetap sinkron
  // baik saat Supabase berhasil maupun gagal.
  setLocalProject(project);
  return saveSupabaseProject(project);
}

export async function loadChapterContent(
  projectId: string,
  chapterId: string
): Promise<string> {
  return getLocalChapterContent(projectId, chapterId);
}

export async function saveChapterContent(
  projectId: string,
  chapterId: string,
  content: string
): Promise<void> {
  setLocalChapterContent(projectId, chapterId, content);
}

/**
 * Pindahkan konten lokal ke ID sub-bab baru setelah penomoran ulang hierarki.
 * `removedIds` adalah sub-bab yang dihapus; kontennya dibuang.
 */
export function renameChapterContentKeys(
  projectId: string,
  idMap: Record<string, string>,
  removedIds: string[]
): void {
  try {
    const key = (id: string) => `content_${projectId}_${id}`;
    const saved = new Map<string, string>();
    for (const oldId of Object.keys(idMap)) {
      const value = localStorage.getItem(key(oldId));
      if (value !== null) saved.set(oldId, value);
    }

    for (const oldId of Object.keys(idMap)) localStorage.removeItem(key(oldId));
    for (const removedId of removedIds) localStorage.removeItem(key(removedId));

    for (const [oldId, newId] of Object.entries(idMap)) {
      const value = saved.get(oldId);
      if (value !== undefined && localStorage.getItem(key(newId)) === null) {
        localStorage.setItem(key(newId), value);
      }
    }
  } catch {
    // localStorage tidak tersedia: biarkan editor bekerja dalam memori.
  }
}

// Re-export pure functions from chapter-tree for backward compatibility
export {
  normalizeChapterTitle,
  renumberChapterSubchapters,
  extractSubchapterContent,
  mergeChapterContent,
  getDefaultChapters,
  toRomanNumeral,
  extractPreviousChapterContext,
  collectDescendantSubchapters,
  sortSubchaptersHierarchically,
  splitGeneratedSubsections,
  isSubchapterLocked,
  canSpawnChildren,
  directChildSubchapters,
  buildGeneratedSubchapters,
};
