import test from "node:test";
import assert from "node:assert/strict";
import {
  BLADER_PARAGRAPH_RULES,
  STRUCTURED_LIST_EXCEPTION,
  TABLE_EXCEPTION,
  buildParagraphSystemInstruction,
  sanitizeParagraphOutput,
} from "../src/lib/writing-rules";

test("writing rules have no legacy typos", () => {
  assert.ok(!BLADER_PARAGRAPH_RULES.includes("peneliri"));
  assert.ok(!BLADER_PARAGRAPH_RULES.includes("Hindaii"));
  assert.ok(BLADER_PARAGRAPH_RULES.includes("peneliti"));
  assert.ok(BLADER_PARAGRAPH_RULES.includes("Hindari"));
});

test("structured list exception only appears when enabled", () => {
  const prose = buildParagraphSystemInstruction("base", true);
  const structured = buildParagraphSystemInstruction("base", true, {
    allowStructuredLists: true,
  });
  assert.ok(!prose.includes(STRUCTURED_LIST_EXCEPTION));
  assert.ok(structured.includes(STRUCTURED_LIST_EXCEPTION));
  assert.ok(structured.includes("A., B., C."));
});

test("TABLE_EXCEPTION memuat instruksi [LANDSCAPE]", () => {
  assert.match(TABLE_EXCEPTION, /\[LANDSCAPE\]/);
});

test("sanitize replaces em dash and en dash with comma while preserving numeric ranges", () => {
  assert.equal(sanitizeParagraphOutput("data — hasil"), "data, hasil");
  assert.equal(sanitizeParagraphOutput("data – hasil"), "data, hasil");
  assert.equal(
    sanitizeParagraphOutput("tahun 2020–2024 dan 10–20%"),
    "tahun 2020-2024 dan 10-20%"
  );
});

test("buildParagraphSystemInstruction includes BLADER rules only when isParagraphMode is true", () => {
  const on = buildParagraphSystemInstruction("base", true);
  const off = buildParagraphSystemInstruction("base", false);
  assert.ok(on.includes(BLADER_PARAGRAPH_RULES));
  assert.equal(off, "base");
});
