import Link from "next/link";

const CATALOGS = [
  { label: "Katalog Kampus", desc: "Pedoman standar dari institusi." },
  { label: "Buat Template", desc: "Susun pedoman penulisan kustom." },
  { label: "Pengaturan", desc: "Tipografi, margin, dan penomoran." },
];

export default function PedomanPage() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <header className="max-w-2xl border-b border-line pb-10">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.035em] sm:text-4xl">Pedoman & katalog</h1>
        <p className="mt-3 text-base leading-7 text-muted">Katalog pedoman sedang disiapkan. Pilih sumber pedoman untuk setiap proyek melalui formulir proyek baru.</p>
        <Link href="/dashboard/proyek-baru" className="mt-5 inline-flex text-sm font-semibold text-accent underline decoration-line underline-offset-4 hover:decoration-accent">
          Buka formulir proyek baru
        </Link>
      </header>

      <section className="mt-10">
        <h2 className="text-lg font-semibold tracking-tight">Layanan tersedia</h2>
        <ul className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-3">
          {CATALOGS.map((item) => (
            <li key={item.label} className="border-t border-line pt-5">
              <h3 className="text-base font-medium text-ink">{item.label}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{item.desc}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}