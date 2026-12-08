import type { Chapter, SubChapter } from "@/lib/types";

interface RawSub {
  id: string;
  title: string;
  note: string;
  children?: RawSub[];
}

interface RawBab {
  number: number;
  title: string;
  note: string;
  subs: RawSub[];
}

const RAW_OUTLINE: RawBab[] = [
  {
    number: 1,
    title: "PENDAHULUAN",
    note: "Bab ini menjelaskan dasar dilakukannya penelitian, permasalahan yang diangkat, tujuan yang ingin dicapai, serta gambaran umum alur penelitian.",
    subs: [
      {
        id: "1.1",
        title: "Latar Belakang",
        note: "Menjelaskan alasan dilakukannya penelitian dengan menguraikan kondisi umum, fenomena, fakta di lapangan, permasalahan yang terjadi, kesenjangan antara kondisi ideal dan kondisi aktual, serta urgensi atau pentingnya penelitian dilakukan.",
      },
      {
        id: "1.2",
        title: "Rumusan Masalah",
        note: "Berisi pertanyaan-pertanyaan penelitian yang dirumuskan berdasarkan permasalahan dalam latar belakang. Rumusan masalah menjadi dasar dalam menentukan tujuan dan arah penelitian.",
      },
      {
        id: "1.3",
        title: "Tujuan Penelitian",
        note: "Menjelaskan hasil atau capaian yang ingin diperoleh dari penelitian. Tujuan penelitian harus sesuai dan menjawab setiap rumusan masalah yang telah ditetapkan.",
      },
      {
        id: "1.4",
        title: "Manfaat Penelitian",
        note: "Menjelaskan kontribusi atau kegunaan hasil penelitian bagi pihak-pihak terkait.",
        children: [
          {
            id: "1.4.1",
            title: "Manfaat Teoretis",
            note: "Memberikan kontribusi terhadap pengembangan ilmu pengetahuan, teori, dan kajian akademis.",
          },
          {
            id: "1.4.2",
            title: "Manfaat Praktis",
            note: "Memberikan masukan, rekomendasi, atau solusi bagi pemerintah, masyarakat, instansi, maupun pihak terkait.",
          },
        ],
      },
      {
        id: "1.5",
        title: "Ruang Lingkup Penelitian",
        note: "Menjelaskan batasan penelitian agar pembahasan lebih terarah, fokus, dan tidak terlalu luas.",
        children: [
          {
            id: "1.5.1",
            title: "Ruang Lingkup Wilayah",
            note: "Menjelaskan batas geografis atau lokasi yang menjadi objek penelitian, termasuk batas administrasi dan area pengamatan.",
          },
          {
            id: "1.5.2",
            title: "Ruang Lingkup Materi/Substansi",
            note: "Menjelaskan batasan aspek atau variabel yang dikaji dalam penelitian, termasuk hal-hal yang menjadi fokus pembahasan.",
          },
        ],
      },
      {
        id: "1.6",
        title: "Kerangka Pemikiran",
        note: "Menjelaskan alur logika penelitian mulai dari identifikasi permasalahan, landasan teori, proses analisis, hingga hasil yang diharapkan.",
        children: [
          {
            id: "1.6.1",
            title: "Alur Kerangka Pemikiran",
            note: "Menjelaskan secara naratif tahapan pemikiran penelitian dari latar belakang hingga menghasilkan kesimpulan atau rekomendasi.",
          },
          {
            id: "1.6.2",
            title: "Diagram Kerangka Pemikiran",
            note: "Menampilkan alur penelitian dalam bentuk bagan atau diagram yang menggambarkan hubungan antara permasalahan, tujuan, data, analisis, dan hasil penelitian.",
          },
        ],
      },
      {
        id: "1.7",
        title: "Sistematika Penulisan",
        note: "Menjelaskan susunan penulisan skripsi dari BAB I hingga BAB V secara ringkas agar pembaca memahami isi dan alur pembahasan setiap bab.",
      },
    ],
  },
  {
    number: 2,
    title: "TINJAUAN PUSTAKA",
    note: "Bab ini berisi teori, konsep, standar, kebijakan, dan penelitian terdahulu yang menjadi dasar ilmiah dalam pelaksanaan penelitian.",
    subs: [
      {
        id: "2.1",
        title: "Landasan Teori",
        note: "Menguraikan teori-teori utama yang berhubungan dengan topik penelitian sebagai dasar untuk memahami fenomena dan melakukan analisis.",
        children: [
          {
            id: "2.1.1",
            title: "Teori Utama",
            note: "Menjelaskan teori pokok yang menjadi landasan penelitian.",
          },
          {
            id: "2.1.2",
            title: "Teori Pendukung",
            note: "Menjelaskan teori tambahan yang memperkuat pembahasan dan analisis penelitian.",
          },
          {
            id: "2.1.3",
            title: "Konsep-Konsep Terkait",
            note: "Menjelaskan konsep penting yang berkaitan dengan objek dan permasalahan penelitian.",
          },
        ],
      },
      {
        id: "2.2",
        title: "Konsep dan Definisi Operasional",
        note: "Menjelaskan istilah, konsep, dan variabel yang digunakan dalam penelitian agar memiliki pengertian yang jelas dan terukur.",
        children: [
          {
            id: "2.2.1",
            title: "Definisi Konseptual",
            note: "Menjelaskan pengertian variabel berdasarkan teori atau pendapat para ahli.",
          },
          {
            id: "2.2.2",
            title: "Definisi Operasional",
            note: "Menjelaskan bagaimana suatu variabel diterjemahkan menjadi indikator yang dapat diamati atau diukur.",
          },
          {
            id: "2.2.3",
            title: "Indikator Penelitian",
            note: "Menguraikan indikator yang digunakan untuk menilai atau menganalisis objek penelitian.",
          },
        ],
      },
      {
        id: "2.3",
        title: "Standar, Kebijakan, dan Peraturan Terkait",
        note: "Menguraikan peraturan perundang-undangan, kebijakan pemerintah, pedoman teknis, dan standar yang relevan sebagai dasar penilaian atau acuan.",
        children: [
          {
            id: "2.3.1",
            title: "Peraturan Perundang-undangan",
            note: "Memuat regulasi yang berkaitan dengan topik penelitian.",
          },
          {
            id: "2.3.2",
            title: "Kebijakan Pemerintah",
            note: "Memuat kebijakan atau dokumen perencanaan yang mendukung penelitian.",
          },
          {
            id: "2.3.3",
            title: "Standar dan Pedoman Teknis",
            note: "Memuat standar teknis yang digunakan sebagai dasar evaluasi atau analisis.",
          },
        ],
      },
      {
        id: "2.4",
        title: "Penelitian Terdahulu",
        note: "Membahas hasil penelitian sebelumnya yang memiliki keterkaitan dengan topik penelitian untuk mengetahui perkembangan kajian dan posisi penelitian.",
        children: [
          {
            id: "2.4.1",
            title: "Kajian Penelitian Sejenis",
            note: "Menguraikan penelitian terdahulu yang relevan.",
          },
          {
            id: "2.4.2",
            title: "Perbandingan Penelitian Terdahulu",
            note: "Membandingkan fokus, metode, variabel, dan hasil penelitian sebelumnya.",
          },
          {
            id: "2.4.3",
            title: "Research Gap (Kesenjangan Penelitian)",
            note: "Menjelaskan aspek yang belum dibahas atau masih perlu dikembangkan dari penelitian sebelumnya.",
          },
        ],
      },
      {
        id: "2.5",
        title: "Sintesis Literatur",
        note: "Merangkum dan menggabungkan teori, konsep, standar, serta hasil penelitian terdahulu untuk menentukan landasan analisis yang paling sesuai.",
        children: [
          {
            id: "2.5.1",
            title: "Sintesis Teori",
            note: "Merangkum teori-teori yang digunakan.",
          },
          {
            id: "2.5.2",
            title: "Sintesis Variabel dan Indikator",
            note: "Menentukan variabel serta indikator yang digunakan berdasarkan hasil kajian literatur.",
          },
          {
            id: "2.5.3",
            title: "Landasan Analisis Penelitian",
            note: "Menjelaskan dasar pemilihan metode atau pendekatan analisis berdasarkan kajian pustaka.",
          },
        ],
      },
    ],
  },
  {
    number: 3,
    title: "METODOLOGI PENELITIAN",
    note: "Bab ini menjelaskan pendekatan, metode, sumber data, teknik pengumpulan data, serta teknik analisis yang digunakan untuk menjawab rumusan masalah.",
    subs: [
      {
        id: "3.1",
        title: "Pendekatan Penelitian",
        note: "Menjelaskan pendekatan yang digunakan dalam penelitian (kuantitatif, kualitatif, atau kombinasi/mixed methods) beserta alasan pemilihannya.",
      },
      {
        id: "3.2",
        title: "Lokasi dan Waktu Penelitian",
        note: "Menjelaskan lokasi yang menjadi objek penelitian serta waktu pelaksanaan kegiatan penelitian.",
        children: [
          {
            id: "3.2.1",
            title: "Lokasi Penelitian",
            note: "Menjelaskan letak geografis dan alasan pemilihan lokasi penelitian.",
          },
          {
            id: "3.2.2",
            title: "Waktu Penelitian",
            note: "Menjelaskan periode persiapan, pengumpulan data, pengolahan data, hingga penyusunan hasil penelitian.",
          },
        ],
      },
      {
        id: "3.3",
        title: "Jenis dan Sumber Data",
        note: "Menjelaskan jenis data yang dibutuhkan serta sumber perolehannya.",
        children: [
          {
            id: "3.3.1",
            title: "Data Primer",
            note: "Data yang diperoleh secara langsung dari lapangan melalui observasi, wawancara, kuesioner, atau survei.",
          },
          {
            id: "3.3.2",
            title: "Data Sekunder",
            note: "Data yang diperoleh dari dokumen, instansi, laporan, jurnal, buku, peta, dan sumber resmi lainnya.",
          },
        ],
      },
      {
        id: "3.4",
        title: "Teknik Pengumpulan Data",
        note: "Menjelaskan cara dan prosedur memperoleh data yang dibutuhkan (disesuaikan dengan metode penelitian).",
        children: [
          {
            id: "3.4.1",
            title: "Observasi Lapangan",
            note: "Pengamatan langsung terhadap kondisi objek penelitian.",
          },
          {
            id: "3.4.2",
            title: "Wawancara",
            note: "Pengumpulan informasi melalui komunikasi langsung dengan narasumber.",
          },
          {
            id: "3.4.3",
            title: "Kuesioner",
            note: "Pengumpulan data melalui daftar pertanyaan kepada responden.",
          },
          {
            id: "3.4.4",
            title: "Dokumentasi",
            note: "Pengumpulan data berupa foto, dokumen, peta, laporan, dan bukti pendukung lainnya.",
          },
          {
            id: "3.4.5",
            title: "Studi Literatur",
            note: "Pengumpulan informasi melalui buku, jurnal, artikel ilmiah, dan referensi lainnya.",
          },
        ],
      },
      {
        id: "3.5",
        title: "Populasi dan Sampel",
        note: "Menjelaskan kelompok sasaran penelitian dan teknik pemilihan responden atau sampel (digunakan apabila penelitian memakai responden/sampling).",
        children: [
          {
            id: "3.5.1",
            title: "Populasi Penelitian",
            note: "Menjelaskan keseluruhan objek atau individu yang menjadi sasaran penelitian.",
          },
          {
            id: "3.5.2",
            title: "Teknik Pengambilan Sampel",
            note: "Menjelaskan metode pemilihan sampel, seperti probability sampling atau non-probability sampling.",
          },
          {
            id: "3.5.3",
            title: "Penentuan Jumlah Sampel",
            note: "Menjelaskan dasar atau rumus yang digunakan untuk menentukan jumlah sampel penelitian.",
          },
        ],
      },
      {
        id: "3.6",
        title: "Variabel dan Indikator Penelitian",
        note: "Menjelaskan variabel yang digunakan beserta indikator yang menjadi dasar pengukuran atau penilaian.",
        children: [
          {
            id: "3.6.1",
            title: "Variabel Penelitian",
            note: "Mengidentifikasi variabel yang berkaitan dengan permasalahan penelitian.",
          },
          {
            id: "3.6.2",
            title: "Indikator Penelitian",
            note: "Menjelaskan ukuran atau parameter yang digunakan untuk menilai setiap variabel.",
          },
          {
            id: "3.6.3",
            title: "Definisi Operasional Variabel",
            note: "Menjelaskan cara penerapan variabel dalam proses pengumpulan dan analisis data.",
          },
        ],
      },
      {
        id: "3.7",
        title: "Teknik Analisis Data",
        note: "Menjelaskan metode pengolahan dan analisis data untuk menjawab masing-masing rumusan masalah.",
        children: [
          {
            id: "3.7.1",
            title: "Teknik Pengolahan Data",
            note: "Menjelaskan proses pemeriksaan, pengelompokan, tabulasi, dan penyajian data.",
          },
          {
            id: "3.7.2",
            title: "Metode Analisis Data",
            note: "Menjelaskan metode analisis yang digunakan sesuai kebutuhan penelitian.",
          },
          {
            id: "3.7.3",
            title: "Analisis Berdasarkan Rumusan Masalah",
            note: "Menjelaskan hubungan antara setiap rumusan masalah, kebutuhan data, dan metode analisis yang digunakan.",
          },
        ],
      },
      {
        id: "3.8",
        title: "Tahapan Penelitian",
        note: "Menjelaskan urutan kegiatan penelitian dari tahap awal hingga akhir.",
        children: [
          {
            id: "3.8.1",
            title: "Tahap Persiapan",
            note: "Identifikasi masalah, penentuan topik, studi literatur, dan penyusunan instrumen.",
          },
          {
            id: "3.8.2",
            title: "Tahap Pengumpulan Data",
            note: "Pelaksanaan survei lapangan dan pengumpulan data sekunder.",
          },
          {
            id: "3.8.3",
            title: "Tahap Pengolahan dan Analisis Data",
            note: "Pengolahan data dan pelaksanaan analisis sesuai metode penelitian.",
          },
          {
            id: "3.8.4",
            title: "Tahap Penyusunan Hasil",
            note: "Penyusunan pembahasan, kesimpulan, dan rekomendasi.",
          },
        ],
      },
    ],
  },
  {
    number: 4,
    title: "HASIL DAN PEMBAHASAN",
    note: "Bab ini menyajikan hasil penelitian berdasarkan data yang telah dikumpulkan dan dianalisis, lalu dibahas mengacu pada teori, standar, kebijakan, dan penelitian terdahulu.",
    subs: [
      {
        id: "4.1",
        title: "Gambaran Umum Wilayah Penelitian",
        note: "Menjelaskan kondisi umum wilayah yang menjadi lokasi penelitian sebagai pengantar karakteristik objek penelitian.",
        children: [
          {
            id: "4.1.1",
            title: "Kondisi Geografis dan Administratif",
            note: "Menjelaskan letak, luas, batas wilayah, dan kondisi geografis lokasi penelitian.",
          },
          {
            id: "4.1.2",
            title: "Kondisi Fisik Wilayah",
            note: "Menjelaskan kondisi fisik dan lingkungan di sekitar lokasi penelitian.",
          },
          {
            id: "4.1.3",
            title: "Kondisi Sosial dan Aktivitas Wilayah",
            note: "Menjelaskan karakteristik masyarakat, aktivitas ekonomi, serta kegiatan yang berlangsung di wilayah penelitian.",
          },
        ],
      },
      {
        id: "4.2",
        title: "Karakteristik Objek Penelitian",
        note: "Menguraikan kondisi objek penelitian secara lebih spesifik berdasarkan hasil observasi dan pengumpulan data.",
        children: [
          {
            id: "4.2.1",
            title: "Kondisi Eksisting Objek Penelitian",
            note: "Menjelaskan kondisi aktual objek penelitian di lapangan.",
          },
          {
            id: "4.2.2",
            title: "Karakteristik Aktivitas Objek Penelitian",
            note: "Menguraikan aktivitas yang berlangsung pada objek penelitian.",
          },
          {
            id: "4.2.3",
            title: "Permasalahan dan Potensi Objek Penelitian",
            note: "Menjelaskan permasalahan yang ditemukan serta potensi yang dapat dikembangkan.",
          },
        ],
      },
      {
        id: "4.3",
        title: "Hasil Pengumpulan Data",
        note: "Menyajikan data yang telah diperoleh dari survei primer maupun data sekunder sebagai bahan untuk melakukan analisis.",
        children: [
          {
            id: "4.3.1",
            title: "Hasil Survei Lapangan",
            note: "Menampilkan hasil pengamatan langsung di lokasi penelitian.",
          },
          {
            id: "4.3.2",
            title: "Hasil Wawancara dan Kuesioner",
            note: "Menyajikan informasi dan tanggapan dari responden atau narasumber.",
          },
          {
            id: "4.3.3",
            title: "Hasil Pengumpulan Data Sekunder",
            note: "Menyajikan data yang berasal dari instansi, dokumen, laporan, dan sumber pendukung lainnya.",
          },
        ],
      },
      {
        id: "4.4",
        title: "Analisis Hasil Penelitian",
        note: "Bagian inti penelitian yang berisi pengolahan dan analisis data berdasarkan metode pada BAB III.",
        children: [
          {
            id: "4.4.1",
            title: "Analisis Kondisi Eksisting",
            note: "Menganalisis kondisi aktual berdasarkan data yang diperoleh.",
          },
          {
            id: "4.4.2",
            title: "Analisis Permasalahan",
            note: "Mengidentifikasi dan menganalisis faktor-faktor penyebab permasalahan.",
          },
          {
            id: "4.4.3",
            title: "Analisis Berdasarkan Variabel dan Indikator",
            note: "Menilai objek penelitian berdasarkan variabel dan indikator yang telah ditentukan.",
          },
          {
            id: "4.4.4",
            title: "Hasil Analisis Keseluruhan",
            note: "Menggabungkan hasil analisis untuk memperoleh gambaran menyeluruh mengenai kondisi objek penelitian.",
          },
        ],
      },
      {
        id: "4.5",
        title: "Pembahasan",
        note: "Menginterpretasikan hasil analisis dan menghubungkannya dengan teori, standar, kebijakan, serta penelitian terdahulu.",
        children: [
          {
            id: "4.5.1",
            title: "Interpretasi Hasil Analisis",
            note: "Menjelaskan makna dan implikasi hasil analisis.",
          },
          {
            id: "4.5.2",
            title: "Kesesuaian dengan Teori dan Standar",
            note: "Membandingkan hasil penelitian dengan teori dan ketentuan yang berlaku.",
          },
          {
            id: "4.5.3",
            title: "Perbandingan dengan Penelitian Terdahulu",
            note: "Menjelaskan persamaan, perbedaan, dan kontribusi penelitian.",
          },
          {
            id: "4.5.4",
            title: "Implikasi Hasil Penelitian",
            note: "Menjelaskan dampak atau konsekuensi hasil penelitian terhadap objek yang diteliti.",
          },
        ],
      },
      {
        id: "4.6",
        title: "Temuan Penelitian",
        note: "Merangkum hasil-hasil penting yang ditemukan selama proses penelitian sebagai dasar penyusunan kesimpulan dan rekomendasi.",
        children: [
          {
            id: "4.6.1",
            title: "Temuan Utama",
            note: "Menguraikan hasil paling penting dari penelitian.",
          },
          {
            id: "4.6.2",
            title: "Temuan Pendukung",
            note: "Menjelaskan hasil tambahan yang memperkuat temuan utama.",
          },
        ],
      },
    ],
  },
  {
    number: 5,
    title: "PENUTUP",
    note: "Bab ini merupakan bagian akhir skripsi yang berisi kesimpulan dari hasil penelitian dan saran atau rekomendasi berdasarkan temuan yang diperoleh.",
    subs: [
      {
        id: "5.1",
        title: "Kesimpulan",
        note: "Menjelaskan hasil akhir penelitian secara ringkas, sistematis, dan sesuai tujuan serta rumusan masalah berdasarkan analisis BAB IV, bukan pendapat pribadi.",
        children: [
          {
            id: "5.1.1",
            title: "Kesimpulan Rumusan Masalah Pertama",
            note: "Menyajikan jawaban atas rumusan masalah pertama.",
          },
          {
            id: "5.1.2",
            title: "Kesimpulan Rumusan Masalah Kedua",
            note: "Menyajikan jawaban atas rumusan masalah kedua.",
          },
          {
            id: "5.1.3",
            title: "Kesimpulan Rumusan Masalah Ketiga",
            note: "Menyajikan jawaban atas rumusan masalah ketiga, jika ada.",
          },
        ],
      },
      {
        id: "5.2",
        title: "Saran",
        note: "Memberikan rekomendasi berdasarkan hasil dan kesimpulan penelitian kepada pihak-pihak yang berkepentingan.",
        children: [
          {
            id: "5.2.1",
            title: "Saran bagi Pemerintah atau Instansi Terkait",
            note: "Memberikan masukan untuk kebijakan, perencanaan, atau pengembangan objek penelitian.",
          },
          {
            id: "5.2.2",
            title: "Saran bagi Pengelola atau Masyarakat",
            note: "Memberikan masukan terkait pengelolaan dan peningkatan kondisi objek penelitian.",
          },
          {
            id: "5.2.3",
            title: "Saran bagi Penelitian Selanjutnya",
            note: "Memberikan arahan untuk pengembangan penelitian dengan topik atau pendekatan yang lebih luas.",
          },
        ],
      },
    ],
  },
];

function formatSubNote(sub: RawSub): string {
  if (!sub.children || sub.children.length === 0) return sub.note;
  const childHints = sub.children.map((c) => `${c.title}: ${c.note}`).join(" ");
  return `${sub.note} Cakupan yang dapat diturunkan: ${childHints}`;
}

export function buildUniversalChapters(method?: string): Chapter[] {
  const m = (method || "").toLowerCase();
  const isQual = /kualitatif|studi kasus|fenomenologi/i.test(m);
  const isLit = /pustaka|hukum normatif|literatur/i.test(m);

  return RAW_OUTLINE.map((bab) => {
    const rawSubs =
      bab.number === 3 && (isQual || isLit)
        ? bab.subs
            .filter((s) => !(isLit && s.id === "3.5"))
            .map((s) => {
              if (s.id === "3.4") {
                return {
                  ...s,
                  children: (s.children || []).filter(
                    (c) => !/kuesioner/i.test(c.title)
                  ),
                };
              }
              if (s.id === "3.5" && isQual) {
                return {
                  id: "3.5",
                  title: "Informan Penelitian",
                  note: "Menjelaskan subjek atau informan kunci penelitian serta teknik pemilihan informan (purposive/snowball).",
                };
              }
              return s;
            })
        : bab.subs;

    const subchapters: SubChapter[] = rawSubs.map((sub, idx) => ({
      id: sub.id,
      title: sub.title,
      parent_id: null,
      level: 2,
      enabled: true,
      order: idx + 1,
      guidelineNote: formatSubNote(sub),
    }));

    return {
      id: String(bab.number),
      chapter_number: bab.number,
      title: bab.title,
      subchapters,
      content: "",
      is_locked: false,
      guidelineNote: bab.note,
    };
  });
}

export function buildUniversalCatalogBab() {
  const romans = ["I", "II", "III", "IV", "V"];
  return RAW_OUTLINE.map((bab, idx) => ({
    nomor: romans[idx] ?? String(bab.number),
    judul: bab.title,
    baku: true,
    penjelasan: bab.note,
    subbab: bab.subs.map((s) => ({
      nomor: s.id,
      judul: s.title,
      penjelasan: formatSubNote(s),
    })),
  }));
}
