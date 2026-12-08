export interface ReferenceRecord {
  id?: string;
  extracted_text?: string | null;
  metadata?: Record<string, unknown> | null;
  is_verified?: boolean;
}

export interface ReferenceContext {
  citeKey: string;
  id?: string;
  title: string;
  authors: string[];
  year: number | null;
  sourceType: string;
  snippet: string;
  verified: boolean;
}

export interface RetrieveReferencesInput {
  references: ReferenceRecord[];
  chapterTitle: string;
  subchapterTitle: string;
  prompt: string;
  minYear: number;
  maxChars?: number;
}

const STOPWORDS = new Set([
  "yang",
  "dan",
  "di",
  "ke",
  "dari",
  "untuk",
  "dengan",
  "pada",
  "dalam",
  "adalah",
  "atau",
  "ini",
  "itu",
  "sebagai",
  "oleh",
  "akan",
  "tidak",
  "juga",
  "agar",
  "karena",
  "dapat",
  "tentang",
  "terhadap",
  "bab",
  "sub",
  "subbab",
  "penelitian",
  "skripsi",
  "tulis",
]);

const SOURCE_TYPES: Record<string, string> = {
  jurnal: "journal",
  journal: "journal",
  artikel: "journal",
  buku: "book",
  book: "book",
  peraturan: "regulation",
  regulation: "regulation",
  hukum: "regulation",
  web: "web",
  website: "web",
};

function sourceTypeOf(metadata: Record<string, unknown>): string {
  const raw = String(
    metadata.sourceType ?? metadata.type ?? "web"
  ).toLowerCase();
  return SOURCE_TYPES[raw] ?? "web";
}

function readMetadata(metadata: Record<string, unknown> | null | undefined) {
  const raw = metadata || {};
  const authorsValue = Array.isArray(raw.authors)
    ? raw.authors
    : typeof raw.authors === "string"
      ? raw.authors.split(/[,;]/)
      : [];
  const authors = authorsValue
    .map((author) => String(author).trim())
    .filter(Boolean)
    .slice(0, 6);
  const yearValue = Number(raw.year);
  return {
    title: String(raw.title ?? "Tanpa judul").slice(0, 300),
    authors,
    year: Number.isFinite(yearValue) && yearValue > 0 ? yearValue : null,
    sourceType: sourceTypeOf(raw),
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function makeChunks(text: string, maxLength = 1000): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chunks: string[] = [];

  for (const paragraph of paragraphs.length > 0 ? paragraphs : [text]) {
    if (paragraph.length <= maxLength) {
      chunks.push(paragraph);
      continue;
    }
    const sentences = paragraph.split(/(?<=[.!?])\s+/);
    let current = "";
    for (const sentence of sentences) {
      if (sentence.length > maxLength) {
        if (current) {
          chunks.push(current.trim());
          current = "";
        }
        for (let index = 0; index < sentence.length; index += maxLength) {
          chunks.push(sentence.slice(index, index + maxLength));
        }
        continue;
      }
      if ((current + " " + sentence).trim().length > maxLength) {
        if (current) chunks.push(current.trim());
        current = sentence;
      } else {
        current = `${current} ${sentence}`.trim();
      }
    }
    if (current) chunks.push(current.trim());
  }

  return chunks;
}

function scoreChunk(chunk: string, queryTokens: Set<string>): number {
  const tokens = tokenize(chunk);
  let score = 0;
  for (const token of tokens) {
    if (queryTokens.has(token)) score += 1;
  }
  return score;
}

export function retrieveReferences(
  input: RetrieveReferencesInput
): ReferenceContext[] {
  const queryTokens = new Set(
    tokenize(`${input.chapterTitle} ${input.subchapterTitle} ${input.prompt}`)
  );
  const maxChars = input.maxChars ?? 6000;
  const candidates: Array<ReferenceContext & { score: number }> = [];

  for (const reference of input.references) {
    const metadata = readMetadata(reference.metadata);
    const text = String(reference.extracted_text ?? "").trim();
    if (!text) continue;

    if (metadata.sourceType === "journal") {
      if (metadata.year === null || metadata.year < input.minYear) continue;
    }

    const chunks = makeChunks(text);
    const titleBonus = scoreChunk(metadata.title, queryTokens) * 2;
    let bestChunk = "";
    let bestScore = -1;
    for (const chunk of chunks) {
      const score = scoreChunk(chunk, queryTokens) + titleBonus;
      if (score > bestScore) {
        bestScore = score;
        bestChunk = chunk;
      }
    }
    if (!bestChunk || bestScore <= 0) continue;

    candidates.push({
      citeKey: "",
      id: reference.id,
      title: metadata.title,
      authors: metadata.authors,
      year: metadata.year,
      sourceType: metadata.sourceType,
      snippet: bestChunk.slice(0, 1000),
      verified: Boolean(reference.is_verified),
      score: bestScore,
    });
  }

  candidates.sort((a, b) => {
    const aHasMatch = a.score > 0 ? 1 : 0;
    const bHasMatch = b.score > 0 ? 1 : 0;
    if (aHasMatch !== bHasMatch) return bHasMatch - aHasMatch;
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    return b.score - a.score;
  });

  const selected: ReferenceContext[] = [];
  let usedChars = 0;
  for (const candidate of candidates) {
    if (selected.length >= 6) break;
    const cost = candidate.snippet.length;
    if (usedChars + cost > maxChars) continue;
    usedChars += cost;
    selected.push({
      citeKey: `[REF-${selected.length + 1}]`,
      id: candidate.id,
      title: candidate.title,
      authors: candidate.authors,
      year: candidate.year,
      sourceType: candidate.sourceType,
      snippet: candidate.snippet,
      verified: candidate.verified,
    });
  }

  return selected;
}

export function formatReferenceBlock(references: ReferenceContext[]): string {
  if (references.length === 0) return "";
  return references
    .map((reference) => {
      const authors =
        reference.authors.length > 3
          ? `${reference.authors.slice(0, 3).join(", ")}, et al.`
          : reference.authors.join(", ") || "Penulis tidak diketahui";
      return `${reference.citeKey} ${authors} (${reference.year ?? "tanpa tahun"}). ${reference.title}. [${reference.sourceType}]\n${reference.snippet}`;
    })
    .join("\n\n");
}
