import test from "node:test";
import assert from "node:assert/strict";
import { METHOD_PROFILES, normalizeMethodId } from "../src/lib/academic/methods";
import { getChapterRules } from "../src/lib/academic/chapter-rules";
import { resolveRules } from "../src/lib/academic/rule-resolver";
import { retrieveReferences, type ReferenceContext } from "../src/lib/academic/reference-retriever";
import { validateOutput } from "../src/lib/academic/output-validator";
import { buildPrompt } from "../src/lib/academic/prompt-builder";
import type { Project } from "../src/lib/types";

const project: Project = {
  id: "00000000-0000-4000-8000-000000000001",
  user_id: "00000000-0000-4000-8000-000000000002",
  title: "Pengaruh Layanan terhadap Kepuasan",
  research_type: "Skripsi S1",
  method: "Kuantitatif",
  stage: "full",
  student_name: "A",
  student_nim: "1",
  university_name: "Kampus",
  major: "Manajemen",
  faculty: "Ekonomi",
  citation_style: "APA 7th",
  ref_settings: { minYear: 2022, language: "Indonesia", internetSearch: false },
};

test("registry metode memuat 12 ID dan normalisasi nama lama", () => {
  assert.equal(Object.keys(METHOD_PROFILES).length, 12);
  assert.equal(normalizeMethodId("Kuantitatif"), "kuantitatif_survei");
  assert.equal(normalizeMethodId("Kualitatif"), "kualitatif_deskriptif");
  assert.equal(normalizeMethodId("Eksperimen / Rekayasa"), "eksperimen_rekayasa");
});

test("retriever membatasi jurnal minYear tetapi mengecualikan buku", () => {
  const refs = retrieveReferences({
    references: [
      { id: "1", is_verified: true, metadata: { title: "Jurnal Lama", authors: ["A"], year: 2020, sourceType: "journal" }, extracted_text: "teori layanan" },
      { id: "2", is_verified: true, metadata: { title: "Jurnal Baru", authors: ["B"], year: 2023, sourceType: "journal" }, extracted_text: "teori kepuasan" },
      { id: "3", is_verified: true, metadata: { title: "Buku Klasik", authors: ["C"], year: 1990, sourceType: "book" }, extracted_text: "teori klasik" },
    ],
    chapterTitle: "BAB II",
    subchapterTitle: "Landasan Teori",
    prompt: "teori layanan kepuasan",
    minYear: 2022,
  });

  assert.deepEqual(refs.map((ref) => ref.title), ["Jurnal Baru", "Buku Klasik"]);
  assert.deepEqual(refs.map((ref) => ref.citeKey), ["[REF-1]", "[REF-2]"]);
});

test("validator membersihkan em dash, klise, dan cite key asing", () => {
  const used: ReferenceContext[] = [
    { citeKey: "[REF-1]", title: "Jurnal", authors: ["A"], year: 2020, sourceType: "journal", snippet: "", verified: true },
  ];
  const result = validateOutput({
    text: "Di era digital — penting untuk dicatat [REF-1] dan [REF-9].",
    usedReferences: used,
    minYear: 2022,
  });

  assert.ok(!result.cleanedText.includes("—"));
  assert.ok(result.warnings.some((warning) => warning.toLowerCase().includes("klise")));
  assert.ok(result.warnings.some((warning) => warning.includes("[REF-9]")));
  assert.equal(result.stats.unknownCitationCount, 1);
});

test("rule resolver menaruh integritas terkunci di depan dan menggerbang Bab IV", () => {
  const resolved = resolveRules({
    project,
    guideline: undefined,
    method: normalizeMethodId(project.method),
    chapterNumber: 4,
    subchapterTitle: "Penyajian Data",
    hasData: false,
    hasReferences: false,
    authorInstruction: "",
  });

  assert.equal(resolved.rules[0].source, "integrity");
  assert.ok(resolved.rules[0].locked);
  assert.ok(resolved.rules.some((rule) => rule.text.includes("[PERLU DATA LAPANGAN")));
});

test("chapter rules meminta rumusan masalah berbentuk kalimat tanya", () => {
  const rules = getChapterRules({
    chapterNumber: 1,
    subchapterTitle: "Rumusan Masalah",
    method: METHOD_PROFILES.kuantitatif_survei,
    hasData: true,
  });
  assert.ok(rules.some((rule) => rule.instruction.toLowerCase().includes("kalimat tanya")));
});

test("prompt builder memakai penanda referensi saat korpus kosong", () => {
  const method = METHOD_PROFILES.kuantitatif_survei;
  const rules = getChapterRules({ chapterNumber: 3, subchapterTitle: "Teknik Analisis Data", method, hasData: true });
  const resolved = resolveRules({
    project,
    guideline: undefined,
    method: method.id,
    chapterNumber: 3,
    subchapterTitle: "Teknik Analisis Data",
    hasData: true,
    hasReferences: false,
    authorInstruction: "",
  });
  const bundle = buildPrompt({
    project,
    chapterNumber: 3,
    chapterTitle: "BAB III",
    subchapterTitle: "Teknik Analisis Data",
    prompt: "Tulis metode analisis.",
    action: "generate_content",
    method,
    guideline: undefined,
    hasData: true,
    references: [],
    rules: [...rulesToResolved(rules), ...resolved.rules],
  });

  assert.ok(bundle.userPrompt.includes("[BUTUH REFERENSI: topik]"));
});

test("prompt builder memberi format daftar untuk suggest_subchapters", () => {
  const method = METHOD_PROFILES.kuantitatif_survei;
  const bundle = buildPrompt({
    project,
    chapterNumber: 1,
    chapterTitle: "BAB I",
    subchapterTitle: "Saran struktur sub-bab",
    prompt: "Buat saran.",
    action: "suggest_subchapters",
    method,
    guideline: undefined,
    hasData: true,
    references: [],
    rules: [],
  });

  assert.ok(bundle.userPrompt.includes("5 judul sub-bab"));
  assert.ok(bundle.systemInstruction.includes("jangan menulis paragraf panjang"));
});

test("validator resolves [REF-N] according to active citation style and exempts books from minYear", () => {
  const refs = [
    {
      citeKey: "[REF-1]",
      title: "Metode Penelitian",
      authors: ["Sugiyono"],
      year: 2015,
      sourceType: "book",
      snippet: "Metode kuantitatif dan kualitatif.",
      verified: true,
    },
  ];

  const apa = validateOutput({
    text: "Menurut [REF-1], metode kuantitatif cocok untuk uji hipotesis.",
    usedReferences: refs,
    minYear: 2021,
    citationStyle: "APA 7th",
    chapterNumber: 2,
  });
  assert.ok(apa.cleanedText.includes("(Sugiyono, 2015)"));
  assert.equal(apa.stats.minYearViolations, 0);

  const ieee = validateOutput({
    text: "Menurut [REF-1], metode kuantitatif cocok.",
    usedReferences: refs,
    minYear: 2021,
    citationStyle: "IEEE",
    chapterNumber: 2,
  });
  assert.ok(ieee.cleanedText.includes("[1]"));
});

test("retriever prioritizes matching chunk score > 0 over unrelated verified chunk", () => {
  const results = retrieveReferences({
    references: [
      {
        id: "r1",
        is_verified: true,
        extracted_text: "Pembahasan tentang astronomi dan bintang jauh.",
        metadata: { title: "Astronomi", authors: ["A"], year: 2024, sourceType: "journal" },
      },
      {
        id: "r2",
        is_verified: false,
        extracted_text: "Analisis regresi kualitas layanan terhadap kepuasan pelanggan.",
        metadata: { title: "Kualitas Layanan", authors: ["B"], year: 2024, sourceType: "journal" },
      },
    ],
    chapterTitle: "BAB I",
    subchapterTitle: "Latar Belakang",
    prompt: "kualitas layanan kepuasan pelanggan",
    minYear: 2020,
  });
  assert.equal(results[0]?.id, "r2");
});

function rulesToResolved(rules: ReturnType<typeof getChapterRules>) {
  return rules.map((rule) => ({
    id: rule.id,
    source: "default" as const,
    severity: rule.severity,
    text: rule.instruction,
    locked: rule.severity === "locked",
  }));
}