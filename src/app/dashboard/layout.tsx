import "../globals.css";

export const metadata = {
  title: "Skripsi Studio",
  description: "Aplikasi pengelolaan skripsi",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-gray-100">
        <nav className="bg-white border-b border-gray-200 shadow-sm">
          <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center">
                <svg
                  className="w-4 h-4 text-white"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 6.253a4.485 4.485 0 0 1 1.757 3.905A4.5 4.5 0 1 1 12 1.753 4.485 4.485 0 0 1 12 6.253Zm.618 2.281A4.5 4.5 0 1 0 12 1.753m7.07 3.153a4.5 4.5 0 1 0-9.001 0 4.5 4.5 0 0 0 9.001ZM12 10.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z"
                  />
                </svg>
              </div>
              <span className="text-xl font-semibold">Skripsi Studio</span>
            </div>
            <div className="hidden md:flex items-center gap-4">
              <a href="/dashboard/pedoman" className="text-sm font-medium text-gray-600 hover:text-gray-900">
                Pedoman
              </a>
              <a href="#" className="text-sm font-medium text-gray-600 hover:text-gray-900">
                Profil
              </a>
            </div>
          </div>
        </nav>

        <main className="max-w-7xl mx-auto p-6">
          {children}
        </main>
      </body>
    </html>
  );
}