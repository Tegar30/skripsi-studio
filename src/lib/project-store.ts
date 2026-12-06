import { createClient } from "./supabase";
import type { Project, Chapter, SubChapter, WritingGuideline } from "./types";
import { DEFAULT_GUIDELINE, mergeGuideline } from "./format-guidelines";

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
  localStorage.setItem(`${LS_PROJECT_PREFIX}${project.id}`, JSON.stringify(project));
  const list = getLocalProjects();
  const idx = list.findIndex((p) => p.id === project.id);
  const entry: ProjectListEntry = { id: project.id, title: project.title, method: project.method, stage: project.stage, updated_at: new Date().toISOString() };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(list));
}

function getLocalChapterContent(projectId: string, chapterId: string): string {
  try {
    return localStorage.getItem(`content_${projectId}_${chapterId}`) || "";
  } catch {
    return "";
  }
}

function setLocalChapterContent(projectId: string, chapterId: string, content: string) {
  localStorage.setItem(`content_${projectId}_${chapterId}`, content);
}

// --- Supabase adapter ---

async function getSupabaseProject(id: string): Promise<Project | null> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;

  const { data: row, error } = await supabase
    .from("projects")
    .select("*, chapters(*)")
    .eq("id", id)
    .single();

  if (error || !row) return null;

  const chapters: Chapter[] = (row.chapters || []).map((c: Record<string, unknown>) => ({
    id: c.id as string,
    chapter_number: c.chapter_number as number,
    title: c.title as string,
    subchapters: (c.subchapters as SubChapter[]) || [],
    content: (c.content as string) || "",
    is_locked: (c.is_locked as boolean) || false,
  }));

  let guideline = DEFAULT_GUIDELINE;
  if (row.guideline_id) {
    const { data: guidelineRow } = await supabase
      .from("writing_guidelines")
      .select("id,campus_name,is_public_template,typography,page_setup,numbering_rules,chapter_templates")
      .eq("id", row.guideline_id as string)
      .maybeSingle();

    if (guidelineRow) {
      guideline = mergeGuideline(DEFAULT_GUIDELINE, guidelineRow as Partial<WritingGuideline>);
    }
  }

  return {
    ...row,
    chapters,
    guideline,
  } as Project;
}

async function saveSupabaseProject(project: Project): Promise<boolean> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return false;

  const { chapters, ...projectData } = project;

  const { error } = await supabase.from("projects").upsert({
    ...projectData,
    user_id: auth.user.id,
  });

  if (error) return false;

  if (chapters && chapters.length > 0) {
    for (const ch of chapters) {
      await supabase.from("chapters").upsert({
        project_id: project.id,
        chapter_number: ch.chapter_number,
        title: ch.title,
        subchapters: ch.subchapters,
        content: ch.content,
      }, { onConflict: "project_id,chapter_number" });
    }
  }

  return true;
}

// --- Public interface (the seam) ---

export async function loadProject(id: string): Promise<Project | null> {
  // Try Supabase first, fallback to localStorage
  const remote = await getSupabaseProject(id);
  if (remote) {
    setLocalProject(remote);
    return remote;
  }
  return getLocalProject(id);
}

export async function saveProject(project: Project): Promise<boolean> {
  const remoteSaved = await saveSupabaseProject(project);
  if (!remoteSaved) {
    setLocalProject(project);
  }
  return remoteSaved;
}

export async function loadChapterContent(projectId: string, chapterId: string): Promise<string> {
  return getLocalChapterContent(projectId, chapterId);
}

export async function saveChapterContent(projectId: string, chapterId: string, content: string): Promise<void> {
  setLocalChapterContent(projectId, chapterId, content);
}

function parseChapterSections(content: string): Map<string, string> {
  const sections = new Map<string, string>();
  let title: string | null = null;
  let lines: string[] = [];

  const flush = () => {
    if (title) sections.set(title.trim(), lines.join("\n").trim());
    lines = [];
  };

  for (const line of content.split(/\r?\n/)) {
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) {
      flush();
      title = heading[1];
    } else if (title) {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

export function extractSubchapterContent(chapter: Chapter, subchapterId: string): string {
  const sub = chapter.subchapters.find((s) => s.id === subchapterId);
  if (!sub) return "";
  const sections = parseChapterSections(chapter.content);
  return sections.get(sub.title) ?? sections.get(`${sub.id} ${sub.title}`) ?? sections.get(sub.id) ?? "";
}

export function mergeChapterContent(
  chapter: Chapter,
  activeSubchapterId: string,
  activeContent: string,
  localContents: Record<string, string>
): string {
  const stored = parseChapterSections(chapter.content);

  return chapter.subchapters
    .map((sub) => {
      const local = localContents[sub.id];
      const fallback = stored.get(sub.title) ?? stored.get(`${sub.id} ${sub.title}`) ?? stored.get(sub.id) ?? "";
      const content = sub.id === activeSubchapterId ? activeContent : local && local.trim() ? local : fallback;
      return `### ${sub.title}\n${content}`;
    })
    .join("\n\n");
}

export function getDefaultChapters(): Chapter[] {
  return [
    { id: "bab1", chapter_number: 1, title: "PENDAHULUAN", subchapters: [{ id: "1.1", title: "Latar Belakang" }, { id: "1.2", title: "Rumusan Masalah" }, { id: "1.3", title: "Tujuan Penelitian" }, { id: "1.4", title: "Manfaat Penelitian" }], content: "", is_locked: false },
    { id: "bab2", chapter_number: 2, title: "TINJAUAN PUSTAKA", subchapters: [{ id: "2.1", title: "Penelitian Terdahulu" }, { id: "2.2", title: "Landasan Teori" }, { id: "2.3", title: "Kerangka Pemikiran" }], content: "", is_locked: false },
    { id: "bab3", chapter_number: 3, title: "METODE PENELITIAN", subchapters: [{ id: "3.1", title: "Jenis Penelitian" }, { id: "3.2", title: "Subjek Penelitian" }, { id: "3.3", title: "Teknik Pengumpulan Data" }, { id: "3.4", title: "Analisis Data" }], content: "", is_locked: false },
    { id: "bab4", chapter_number: 4, title: "HASIL DAN PEMBAHASAN", subchapters: [{ id: "4.1", title: "Deskripsi Data" }, { id: "4.2", title: "Analisis Statistik" }, { id: "4.3", title: "Pembahasan" }], content: "", is_locked: false },
    { id: "bab5", chapter_number: 5, title: "KESIMPULAN DAN SARAN", subchapters: [{ id: "5.1", title: "Kesimpulan" }, { id: "5.2", title: "Saran" }], content: "", is_locked: false },
    { id: "bab6", chapter_number: 6, title: "BAB TAMBAHAN", subchapters: [{ id: "6.1", title: "Lampiran" }, { id: "6.2", title: "Glossarium" }, { id: "6.3", title: "Daftar Pustaka Tambahan" }], content: "", is_locked: false },
  ];
}

export function toRomanNumeral(num: number): string {
  const map: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X" };
  return map[num] || String(num);
}

/**
 * Ekstrak konteks bab sebelumnya untuk suntikan ke prompt AI
 * Mengambil: latar belakang, rumusan masalah, tujuan, sasaran, variabel, dan metode analisis
 */
const CONTEXT_SECTIONS: Array<{ label: string; matchers: string[] }> = [
  { label: "Latar belakang", matchers: ["latar", "belakang"] },
  { label: "Rumusan masalah", matchers: ["rumusan", "masalah"] },
  { label: "Tujuan", matchers: ["tujuan"] },
  { label: "Sasaran", matchers: ["sasar"] },
  { label: "Variabel utama", matchers: ["variabel", "variable"] },
  { label: "Metode analisis", matchers: ["metode analisis", "analisis data"] },
];

export function extractPreviousChapterContext(project: Project, currentChapterNumber: number): string {
  if (!project || currentChapterNumber < 2) return "";

  const previousChapters = (project.chapters || [])
    .filter((ch) => ch.chapter_number < currentChapterNumber)
    .sort((a, b) => a.chapter_number - b.chapter_number);

  if (previousChapters.length === 0) return "";

  // Satu label cukup diambil sekali; bab paling awal yang memuatnya menang.
  const contextParts: string[] = [];
  const covered = new Set<string>();

  for (const chapter of previousChapters) {
    const subchapters = chapter.subchapters;
    if (!subchapters || subchapters.length === 0) continue;

    for (const section of CONTEXT_SECTIONS) {
      if (covered.has(section.label)) continue;
      const sub = subchapters.find((s) =>
        section.matchers.some((token) => s.title.toLowerCase().includes(token))
      );
      if (!sub) continue;
      const text = extractSubchapterContent(chapter, sub.id);
      if (!text.trim()) continue;
      contextParts.push(`${section.label} (Bab ${chapter.chapter_number}): ${text}`);
      covered.add(section.label);
    }
  }

  return contextParts.join("\n\n");
}
