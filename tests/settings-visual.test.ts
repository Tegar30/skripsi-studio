import test from "node:test";
import assert from "node:assert/strict";

test("WritingPreferences component exists", async () => {
  const mod = await import("../src/components/settings/WritingPreferences");
  assert.ok(mod.WritingPreferencesTab);
  assert.equal(typeof mod.WritingPreferencesTab, "function");
});
