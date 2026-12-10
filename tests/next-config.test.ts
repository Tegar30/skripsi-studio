import test from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../next.config";

test("next.config menandai deps native PDF sebagai external", () => {
  const ext = nextConfig.serverExternalPackages ?? [];
  for (const pkg of ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"]) {
    assert.ok(ext.includes(pkg), `${pkg} harus ada di serverExternalPackages`);
  }
});

test("trace route ekstraksi PDF menyertakan binary @napi-rs/canvas", () => {
  const includes = nextConfig.outputFileTracingIncludes ?? {};
  const patterns = includes["/api/references/extract"] ?? [];
  assert.ok(
    patterns.some((p) => p.includes("@napi-rs/canvas")),
    "binary @napi-rs/canvas wajib ikut ter-trace agar pdfjs-dist tidak crash di Vercel"
  );
});
