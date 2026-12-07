import "./globals.css";
import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Source_Serif_4 } from "next/font/google";

const uiFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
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

const themeInitScript = `(function(){try{var m=localStorage.getItem('skripsi_theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');else document.documentElement.classList.remove('dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning className={`h-full antialiased ${uiFont.variable} ${manuscriptFont.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}