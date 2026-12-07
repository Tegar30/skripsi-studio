import test from "node:test";
import assert from "node:assert/strict";
import { parseLayoutPreferences, parseWritingStylePrompts, DEFAULT_LAYOUT } from "../src/lib/preferences";

test("parseLayoutPreferences accepts valid object and fills defaults", () => {
  const input = { font_body: "Arial", numbering_style: "roman_dash" };
  const result = parseLayoutPreferences(input);
  assert.equal(result.font_body, "Arial");
  assert.equal(result.numbering_style, "roman_dash");
  assert.equal(result.font_code, DEFAULT_LAYOUT.font_code);
});

test("parseLayoutPreferences rejects unknown numbering_style with default", () => {
  const result = parseLayoutPreferences({ numbering_style: "invalid" });
  assert.equal(result.numbering_style, DEFAULT_LAYOUT.numbering_style);
});

test("parseWritingStylePrompts parses all 4 categories and ignores legacy keys", () => {
  const input = {
    cat1: { enabled: true, text: "custom" },
    cat2: { enabled: false, text: "" },
    cat3: { enabled: true, text: "legacy sitasi" },
    cat5: { enabled: true, text: "legacy kerangka" },
  };
  const result = parseWritingStylePrompts(input);
  assert.equal(result.cat1.enabled, true);
  assert.equal(result.cat1.text, "custom");
  assert.equal(result.cat2.enabled, false);
  assert.ok(result.cat4.enabled);
  assert.equal(result.supervisor.enabled, false);
  assert.equal(result.supervisor.text, "");
});
