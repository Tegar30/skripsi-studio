import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Skripsi Studio",
  description: "Aplikasi pengelolaan dan penulisan skripsi",
  other: {
    "page-type": "software",
    "site-kind": "software",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="min-h-full bg-white font-sans antialiased antialiased">{children}</body>
    </html>
  );
}