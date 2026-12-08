import { createClient } from "./supabase";
import type { Project, Chapter, SubChapter } from "./types";
import { createSupabaseProjectRepository } from "./project-repository";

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

/** Hapus awalan berulang seperti "BAB I:", "BAB 1 -", atau "BAB I" pada judul bab. */
export function normalizeChapterTitle(title: string): string {
  let cleaned = title.trim();
  let previous = "";
  while (previous !== cleaned) {
    previous = cleaned;
    cleaned = cleaned
      .replace(/^bab\s*(?:[IVXLC]+|\d+)\s*[:.\-–—]?\s*/i, "")
      .trim();
  }
  return cleaned;
}

function subchapterLevel(sub: SubChapter): number {
  if (sub.level === 2 || sub.level === 3 || sub.level === 4) return sub.level;
  return sub.parent_id ? 3 : 2;
}

/**
 * Susun ulang ID sub-bab sesuai hierarki (1.1, 1.1.1, 1.1.1.1) berdasarkan
 * parent_id dan order. Mengembalikan peta id lama -> id baru untuk migrasi konten.
 */
export function renumberChapterSubchapters(chapter: Chapter): {
  chapter: Chapter;
  idMap: Record<string, string>;
} {
  const idMap: Record<string, string> = {};
  const childrenOf = new Map<string, SubChapter[]>();
  for (const sub of chapter.subchapters) {
    const key = sub.parent_id ?? "";
    const list = childrenOf.get(key) ?? [];
    list.push(sub);
    childrenOf.set(key, list);
  }
  for (const list of childrenOf.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const orderOf = new Map<string, number>();
  const assign = (parentId: string, prefix: string) => {
    let index = 1;
    for (const sub of childrenOf.get(parentId) ?? []) {
      const nextId = prefix + index;
      if (sub.id !== nextId) idMap[sub.id] = nextId;
      orderOf.set(sub.id, index);
      assign(sub.id, nextId + ".");
      index += 1;
    }
  };
  assign("", chapter.chapter_number + ".");

  // Anak yang orangtuanya sudah hilang tetap diberi nomor agar tidak lenyap.
  const knownIds = new Set(chapter.subchapters.map((sub) => sub.id));
  let orphanIndex = (childrenOf.get("") ?? []).length;
  for (const key of childrenOf.keys()) {
    if (key !== "" && !knownIds.has(key)) {
      for (const sub of childrenOf.get(key) ?? []) {
        orphanIndex += 1;
        const nextId = chapter.chapter_number + "." + orphanIndex;
        if (sub.id !== nextId) idMap[sub.id] = nextId;
        orderOf.set(sub.id, orphanIndex);
      }
    }
  }

  const remap = (sub: SubChapter): SubChapter => ({
    ...sub,
    id: idMap[sub.id] ?? sub.id,
    parent_id: sub.parent_id
      ? (idMap[sub.parent_id] ?? sub.parent_id)
      : sub.parent_id,
    order: orderOf.get(sub.id) ?? sub.order,
  });

  return {
    chapter: { ...chapter, subchapters: chapter.subchapters.map(remap) },
    idMap,
  };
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

function parseChapterSections(content: string): Map<string, string> {
  const sections = new Map<string, string>();
  let title: string | null = null;
  let lines: string[] = [];

  const flush = () => {
    if (title) sections.set(title.trim(), lines.join("\n").trim());
    lines = [];
  };

  for (const line of content.split(/\r?\n/)) {
    const heading = line.match(/^#{2,4}\s+(.+?)\s*$/);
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

export function extractSubchapterContent(
  chapter: Chapter,
  subchapterId: string
): string {
  const sub = chapter.subchapters.find((s) => s.id === subchapterId);
  if (!sub) return "";
  const sections = parseChapterSections(chapter.content);
  return (
    sections.get(sub.title) ??
    sections.get(`${sub.id} ${sub.title}`) ??
    sections.get(sub.id) ??
    ""
  );
}

export function mergeChapterContent(
  chapter: Chapter,
  activeSubchapterId: string,
  activeContent: string,
  localContents: Record<string, string>
): string {
  const stored = parseChapterSections(chapter.content);
  const contentFor = (sub: SubChapter): string => {
    const local = localContents[sub.id];
    const fallback =
      stored.get(sub.title) ??
      stored.get(`${sub.id} ${sub.title}`) ??
      stored.get(sub.id) ??
      "";
    if (sub.id === activeSubchapterId) return activeContent;
    return local && local.trim() ? local : fallback;
  };

  const childrenOf = new Map<string, SubChapter[]>();
  for (const sub of chapter.subchapters) {
    const key = sub.parent_id ?? "";
    const list = childrenOf.get(key) ?? [];
    list.push(sub);
    childrenOf.set(key, list);
  }
  for (const list of childrenOf.values()) {
    list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const blocks: string[] = [];
  const walk = (parentId: string) => {
    for (const sub of childrenOf.get(parentId) ?? []) {
      const level = subchapterLevel(sub);
      const hashes = "#".repeat(Math.min(Math.max(level, 2), 4));
      blocks.push(
        `${hashes} ${sub.id} ${sub.title}\n${contentFor(sub)}`.trimEnd()
      );
      walk(sub.id);
    }
  };
  walk("");

  return blocks.join("\n\n");
}

export function getDefaultChapters(): Chapter[] {
  return [
    {
      id: "bab1",
      chapter_number: 1,
      title: "PENDAHULUAN",
      subchapters: [
        { id: "1.1", title: "Latar Belakang" },
        { id: "1.2", title: "Rumusan Masalah" },
        { id: "1.3", title: "Tujuan Penelitian" },
        { id: "1.4", title: "Manfaat Penelitian" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab2",
      chapter_number: 2,
      title: "TINJAUAN PUSTAKA",
      subchapters: [
        { id: "2.1", title: "Penelitian Terdahulu" },
        { id: "2.2", title: "Landasan Teori" },
        { id: "2.3", title: "Kerangka Pemikiran" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab3",
      chapter_number: 3,
      title: "METODE PENELITIAN",
      subchapters: [
        { id: "3.1", title: "Jenis Penelitian" },
        { id: "3.2", title: "Subjek Penelitian" },
        { id: "3.3", title: "Teknik Pengumpulan Data" },
        { id: "3.4", title: "Analisis Data" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab4",
      chapter_number: 4,
      title: "HASIL DAN PEMBAHASAN",
      subchapters: [
        { id: "4.1", title: "Deskripsi Data" },
        { id: "4.2", title: "Analisis Statistik" },
        { id: "4.3", title: "Pembahasan" },
      ],
      content: "",
      is_locked: false,
    },
    {
      id: "bab5",
      chapter_number: 5,
      title: "KESIMPULAN DAN SARAN",
      subchapters: [
        { id: "5.1", title: "Kesimpulan" },
        { id: "5.2", title: "Saran" },
      ],
      content: "",
      is_locked: false,
    },
  ];
}

export function toRomanNumeral(num: number): string {
  const map: Record<number, string> = {
    1: "I",
    2: "II",
    3: "III",
    4: "IV",
    5: "V",
    6: "VI",
    7: "VII",
    8: "VIII",
    9: "IX",
    10: "X",
  };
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
  {
    label: "Kerangka teori / hipotesis",
    matchers: ["kerangka", "hipotesis", "sintesis teori", "landasan teori"],
  },
  {
    label: "Hasil dan pembahasan",
    matchers: ["hasil", "pembahasan", "temuan"],
  },
];

export function extractPreviousChapterContext(
  project: Project,
  currentChapterNumber: number
): string {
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
      const trimmed = text.trim();
      if (!trimmed) continue;
      const clipped =
        trimmed.length > 550 ? `${trimmed.slice(0, 549)}…` : trimmed;
      contextParts.push(
        `${section.label} (Bab ${chapter.chapter_number}): ${clipped}`
      );
      covered.add(section.label);
    }
  }

  return contextParts.join("\n\n");
}

/**
 * Mengumpulkan seluruh anak sub-bab aktif (`enabled !== false`) di bawah `parentId`
 * secara depth-first terurut berdasarkan `order`.
 */
export function collectDescendantSubchapters(
  subchapters: SubChapter[],
  parentId: string
): SubChapter[] {
  const result: SubChapter[] = [];
  const visited = new Set<string>();

  const walk = (pid: string) => {
    const children = subchapters
      .filter(
        (s) => s.parent_id === pid && s.enabled !== false && !visited.has(s.id)
      )
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const child of children) {
      visited.add(child.id);
      result.push(child);
      walk(child.id);
    }
  };

  walk(parentId);
  return result;
}

function compareSubchapterIds(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10));
  const pb = b.split(".").map((n) => Number.parseInt(n, 10));
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const na = Number.isFinite(pa[i]) ? pa[i] : 0;
    const nb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (na !== nb) return na - nb;
  }
  return a.localeCompare(b);
}

/** Urutkan sub-bab secara hierarkis (depth-first) agar anak selalu tepat di bawah induknya. */
export function sortSubchaptersHierarchically(
  subchapters: SubChapter[]
): SubChapter[] {
  if (!Array.isArray(subchapters) || subchapters.length <= 1) {
    return subchapters ?? [];
  }
  const idSet = new Set(subchapters.map((s) => s.id));
  const byParent = new Map<string, SubChapter[]>();
  const indexMap = new Map(subchapters.map((s, idx) => [s.id, idx]));

  for (const sub of subchapters) {
    const parentKey =
      sub.parent_id && idSet.has(sub.parent_id) ? sub.parent_id : "";
    const list = byParent.get(parentKey) ?? [];
    list.push(sub);
    byParent.set(parentKey, list);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => {
      const idCmp = compareSubchapterIds(a.id, b.id);
      if (idCmp !== 0) return idCmp;
      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return (indexMap.get(a.id) ?? 0) - (indexMap.get(b.id) ?? 0);
    });
  }

  const result: SubChapter[] = [];
  const visited = new Set<string>();
  const visit = (parentKey: string) => {
    const children = byParent.get(parentKey) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push(child);
      visit(child.id);
    }
  };
  visit("");
  return result;
}

/**
 * Pecah hasil AI yang memuat sub-bagian markdown (`### Judul`) menjadi
 * paragraf pengantar + daftar anak sub-bab (minimal 2 sub-bagian berisi).
 */
export function splitGeneratedSubsections(text: string): {
  intro: string;
  subsections: Array<{ title: string; body: string }>;
} | null {
  const lines = text.split(/\r?\n/);
  const introLines: string[] = [];
  const subsections: Array<{ title: string; bodyLines: string[] }> = [];

  for (const line of lines) {
    const match = line.match(/^#{2,4}\s+(.+)$/);
    if (match) {
      const cleanTitle = match[1].replace(/^\d+(?:\.\d+)*\.?\s+/, "").trim();
      if (cleanTitle) {
        subsections.push({ title: cleanTitle, bodyLines: [] });
        continue;
      }
    }
    if (subsections.length === 0) {
      introLines.push(line);
    } else {
      subsections[subsections.length - 1].bodyLines.push(line);
    }
  }

  const valid = subsections
    .map((s) => ({ title: s.title, body: s.bodyLines.join("\n").trim() }))
    .filter((s) => s.body.length > 0);

  if (valid.length < 2) return null;
  return {
    intro: introLines.join("\n").trim(),
    subsections: valid,
  };
}
