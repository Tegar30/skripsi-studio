/**
 * Modul aturan penulisan paragraf akademik.
 *
 * Aturan ini diterapkan HANYA pada alur penulisan paragraf isi bab dan revisi paragraf
 * di src/app/api/ai/generate/route.ts. BUKAN untuk endpoint brainstorming,
 * saran sub-sub-bab, maupun output JSON.
 *
 * Semua aturan bertujuan membuat output AI lebih bersih, aktif, dan konsisten
 * dengan gaya penulisan akademik Indonesia.
 */

/**
 * BLADER_PARAGRAPH_RULES - Aturan penulisan paragraf akademik bahasa Indonesia
 * hasil adaptasi dari standar Blader/humanizer.
 *
 * - Gunakan kalimat aktif dengan subjek jelas (peneliti, responden, data, regulasi)
 * - Variasikan panjang kalimat: pendek (8-14 kata) dan sedang (15-22 kata)
 * - Tulis paragraf utuh, tanpa daftar poin, penomoran, atau cetak tebal di dalam paragraf
 * - Larang kalimat pasif beruntun
 * - Larang kalimat pembuka/transisi klise: "Di era", "Seiring perkembangan zaman",
 *   "Penting untuk dicatat", "Perlu digarisbawahi", "Tak dapat dipungkiri",
 *   "Pada akhirnya", "Secara keseluruhan"
 * - Larang kata sambung berulang di awal kalimat: "Selain itu", "Lebih lanjut",
 *   "Di samping itu"
 * - Larang kata hiperbolis/inflasi: "komprehensif", "krusial", "vital", "holistik",
 *   "inovatif", "dinamis", "mendalam", "memainkan peran penting",
 *   "menjadi bukti nyata", "tonggak sejarah"
 * - Kata "signifikan" hanya untuk hasil uji statistik (p, t, F, regresi)
 * - Larang antitesis palsu: "bukan hanya X, tetapi juga Y" /
 *   "tidak sekadar X, melainkan Y"
 * - Larang anak kalimat analisis menggantung: "yang mana hal ini menunjukkan pentingnya"
 *   atau "sehingga mencerminkan dampak"
 * - Pertahankan konsistensi istilah teknis & objek penelitian
 * - Larang tanda pisah panjang (em dash) & en dash: gunakan koma atau titik
 * - Larang rangkaian tiga kata sifat beruntun tanpa basis data
 * - Larang kalimat pembuka percakapan: "Berikut adalah paragraf" / catatan penutup
 */
export const PROSE_ONLY_RULE =
  "Tulis dalam bentuk paragraf utuh yang mengalir tanpa daftar poin, penomoran, atau cetak tebal di dalam paragraf.";

export const BLADER_PARAGRAPH_RULES = `
Gunakan kalimat aktif dengan subjek jelas seperti peneliti, responden, data, atau regulasi, serta kata kerja konkret. Hindari kalimat pasif beruntun. Variasikan panjang kalimat antara kalimat pendek (8 sampai 14 kata) dan kalimat analitis sedang (15 sampai 22 kata). Larang kalimat pembuka dan transisi klise seperti "Di era", "Seiring perkembangan zaman", "Penting untuk dicatat", "Perlu digarisbawahi", "Tak dapat dipungkiri", "Pada akhirnya", dan "Secara keseluruhan". Hindari pengulangan kata sambung yang sama di awal kalimat seperti "Selain itu", "Lebih lanjut", atau "Di samping itu". Larang kata hiperbolis dan inflasi makna seperti "komprehensif", "krusial", "vital", "holistik", "inovatif", "dinamis", "mendalam", "memainkan peran penting", "menjadi bukti nyata", dan "tonggak sejarah". Larang kata "signifikan" pada narasi umum. Kata "signifikan" hanya boleh dipakai saat melaporkan hasil uji statistik seperti nilai p, uji t, uji F, atau regresi. Larang pola antitesis palsu seperti "bukan hanya X, tetapi juga Y" atau "tidak sekadar X, melainkan Y", serta larang anak kalimat analisis menggantung di akhir kalimat seperti "yang mana hal ini menunjukkan pentingnya" atau "sehingga mencerminkan dampak". Pertahankan konsistensi istilah teknis dan objek penelitian tanpa menggantinya dengan sinonim demi variasi gaya bahasa, serta hindari rangkaian tiga kata sifat beruntun tanpa dasar data. Larang keras tanda pisah panjang (em dash —) dan en dash (–). Gunakan tanda koma atau titik. Langsung tulis isi paragraf tanpa kalimat pembuka percakapan seperti "Berikut adalah paragraf" atau catatan penutup.`.trim();

/**
 * Pengecualian terukur untuk sub-bab deskriptif/rincian (contoh "2.1.1 Jenis Tanah").
 * Paragraf analitis tetap prosa; rincian boleh bertingkat bila topiknya memang enumeratif.
 */
export const STRUCTURED_LIST_EXCEPTION = `
PENGECUALIAN DAFTAR BERTINGKAT: Jika dan hanya jika sub-bab bersifat deskriptif, klasifikasi, atau rincian (misalnya "Jenis Tanah", "Klasifikasi Iklim", "Komponen Biaya"), susun rincian dengan memprioritaskan penomoran angka (1., 2., 3.) untuk daftar berurutan, atau bullet • dan strip - untuk rincian tidak berhierarki (hindari memakai huruf A., B., C. kecuali memang diminta sub-tingkat). Setiap butir tetap berupa frasa atau kalimat utuh, bukan potongan menggantung. Untuk sub-bab analitis, argumentatif, atau pembahasan, tetap tulis sebagai paragraf prosa tanpa daftar. Jangan mencampur daftar bertingkat dan prosa analitis dalam satu sub-bab.`.trim();

/**
 * buildParagraphSystemInstruction - Menggabungkan base instruction dengan aturan paragraf
 *
 * @param baseInstruction - Instruksi sistem dasar dari preferensi user
 * @param isParagraphMode - Jika true, gabungkan dengan BLADER_PARAGRAPH_RULES
 * @param options.allowStructuredLists - Buka pengecualian daftar bertingkat untuk sub-bab deskriptif
 * @returns Instruksi sistem yang sudah dibatasi aturan paragraf jika isParagraphMode=true,
 *          atau baseInstruction trimmed jika false
 */
export type ParagraphSystemInstruction = string & {
  readonly __brand: "ParagraphSystemInstruction";
};

export const TABLE_EXCEPTION =
  "PENGECUALIAN TABEL: Tabel Markdown atau matriks ringkas diizinkan untuk merangkum perbandingan teori, penelitian terdahulu, definisi operasional, atau desain penelitian. Jika tabel memiliki banyak kolom atau lebih lebar dari area cetak potret, tulis [LANDSCAPE] sendiri di satu baris tepat di atas caption tabel (atau tepat di atas tabelnya jika tidak ada caption).";

export function buildParagraphSystemInstruction(
  baseInstruction: string,
  isParagraphMode: boolean,
  options: { allowStructuredLists?: boolean; allowTables?: boolean } = {}
): ParagraphSystemInstruction {
  if (!isParagraphMode) {
    return baseInstruction.trim() as ParagraphSystemInstruction;
  }
  const parts = [baseInstruction.trim(), BLADER_PARAGRAPH_RULES];
  if (!options.allowStructuredLists && !options.allowTables) {
    parts.push(PROSE_ONLY_RULE);
  }
  if (options.allowStructuredLists) {
    parts.push(STRUCTURED_LIST_EXCEPTION);
  }
  if (options.allowTables) {
    parts.push(TABLE_EXCEPTION);
  }
  return parts.filter(Boolean).join("\n\n") as ParagraphSystemInstruction;
}

/**
 * sanitizeParagraphOutput - Membersihkan output paragraf AI
 *
 * - Membersihkan sisa tanda pisah panjang (em dash) dan en dash menjadi ", "
 * - Menghapus pembuka basa-basi AI di awal teks jika muncul
 * - Melakukan .trim() pada hasil akhir
 *
 * @param text - Output teks dari AI generation
 * @returns Teks yang sudah dibersihkan
 */
export function sanitizeParagraphOutput(text: string): string {
  // Pertahankan rentang angka (misal 2020–2024 atau 10–20%) sebagai tanda hubung biasa "-".
  let result = text.replace(/(\d)\s*\u2013\s*(\d)/g, "$1-$2");
  result = result.replace(/\s*[\u2014\u2013]\s*/g, ", ");
  // Hapus pembuka basa-basi AI umum di awal paragraf
  result = result.replace(
    /^(Berikut adalah|Ini adalah|Ini paragraf|Paragraf ini|Sebagai bahasa|Berikut perihal|Tulisan ini|Dengan ini)[^.\n:]*[:.\n]\s*/i,
    ""
  );
  return result.trim();
}
