import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  // @napi-rs/canvas (binary native) dipanggil via require() runtime dari
  // pdfjs-dist; Trace gagal menembus ke sini sehingga lambda Vercel kehilangan
  // binary-nya dan route ekstraksi PDF crash 500.
  outputFileTracingIncludes: {
    "/api/references/extract": [
      "./node_modules/@napi-rs/canvas*/**/*",
      "./node_modules/pdf-parse/**/*",
      "./node_modules/pdfjs-dist/**/*",
    ],
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
