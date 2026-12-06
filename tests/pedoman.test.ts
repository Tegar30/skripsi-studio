import test from "node:test";
import assert from "node:assert/strict";

test("GuidelineUploader exports component", async () => {
  const mod = await import("../src/components/pedoman/GuidelineUploader");
  assert.equal(typeof mod.GuidelineUploader, "function");
});

test("TemplateSelector exports component", async () => {
  const mod = await import("../src/components/pedoman/TemplateSelector");
  assert.equal(typeof mod.TemplateSelector, "function");
});
