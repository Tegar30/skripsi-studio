import "./globals.css";
import type { Metadata } from "next";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";

const uiFont = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const manuscriptFont = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-manuscript",
  display: "swap",
});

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
    <html lang="id" className={`h-full antialiased ${uiFont.variable} ${manuscriptFont.variable}`}>
      <body className="min-h-full bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}