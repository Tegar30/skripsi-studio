import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLayoutPreferences,
  parseRefSettings,
  parseWritingStylePrompts,
  DEFAULT_LAYOUT,
} from "../src/lib/preferences";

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

test("parseRefSettings returns defaults for undefined and enforces year bounds and precedence", () => {
  const def = parseRefSettings(undefined);
  assert.equal(def.minYear, 2015);
  assert.equal(def.refOrigin, "Campuran");
  assert.equal(def.refSource, "Umum");
  assert.deepEqual(def.refSources, ["Umum"]);
  assert.equal(def.language, "Indonesia");
  assert.equal(def.internetSearch, true);

  const custom = parseRefSettings(
    { minYear: 1800, refSources: ["Sinta"], internetSearch: false },
    ["Scopus", "Sinta"]
  );
  assert.equal(custom.minYear, 2015);
  assert.deepEqual(custom.refSources, ["Scopus", "Sinta"]);
  assert.equal(custom.refSource, "Scopus");
  assert.equal(custom.internetSearch, false);
});
