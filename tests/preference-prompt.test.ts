import test from "node:test";
import assert from "node:assert/strict";
import { buildSystemInstruction } from "../src/lib/preference-prompt";
import { DEFAULT_LAYOUT, DEFAULT_PROMPTS } from "../src/lib/preferences";

test("buildSystemInstruction includes numbering rule from layout", () => {
  const inst = buildSystemInstruction(DEFAULT_LAYOUT, DEFAULT_PROMPTS);
  assert.ok(
    inst.includes(`Penomoran tabel/gambar: ${DEFAULT_LAYOUT.numbering_style}`)
  );
});

test("buildSystemInstruction reflects custom numbering style", () => {
  const layout = { ...DEFAULT_LAYOUT, numbering_style: "arab_dot" as const };
  const inst = buildSystemInstruction(layout, DEFAULT_PROMPTS);
  assert.ok(inst.includes("Penomoran tabel/gambar: arab_dot"));
});
