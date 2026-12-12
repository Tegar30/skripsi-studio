import test from "node:test";
import assert from "node:assert/strict";

test("WritingPreferences component exists", async () => {
  const mod = await import("../src/components/settings/WritingPreferences");
  assert.ok(mod.WritingPreferencesTab);
  assert.equal(typeof mod.WritingPreferencesTab, "function");
});

test("switch Google Search Grounding hanya untuk Gemini tanpa legacy browsing", async () => {
  const { readFile } = await import("node:fs/promises");
  const ui = await readFile(
    new URL(
      "../src/app/dashboard/pengaturan/PengaturanClient.tsx",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(ui, /Google Search Grounding/);
  assert.doesNotMatch(ui, /Khusus Browsing Google/);
  assert.doesNotMatch(ui, /browsing_provider_id/);
  assert.doesNotMatch(ui, /toggleBrowsingProvider/);
  assert.match(ui, /enable_grounding/);
  assert.match(
    ui,
    /p\.provider_type === "gemini"[\s\S]{0,600}enable_grounding/
  );
  assert.match(ui, /enable_grounding: e\.target\.checked/);
  assert.match(ui, /opsional|kuota/i);
});
