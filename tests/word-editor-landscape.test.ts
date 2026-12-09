import test from "node:test";
import assert from "node:assert/strict";
import { AcademicTable } from "@/components/studio/word-editor-extensions";

type Attr = {
  default: unknown;
  parseHTML: (el: { hasAttribute: (n: string) => boolean }) => boolean;
  renderHTML: (attrs: Record<string, unknown>) => Record<string, string>;
};

const landscape = () =>
  (
    (
      AcademicTable.config as unknown as {
        addAttributes: (this: unknown) => Record<string, Attr>;
      }
    ).addAttributes.call(AcademicTable.config) as Record<string, Attr>
  ).landscape;

test("AcademicTable: landscape attribute defaults to false", () => {
  assert.equal(landscape().default, false);
});

test("AcademicTable: parseHTML reads data-landscape", () => {
  const attr = landscape();
  assert.equal(
    attr.parseHTML({ hasAttribute: (n) => n === "data-landscape" }),
    true
  );
  assert.equal(attr.parseHTML({ hasAttribute: () => false }), false);
});

test("AcademicTable: renderHTML only emits data-landscape when true", () => {
  const attr = landscape();
  assert.deepEqual(attr.renderHTML({ landscape: true }), {
    "data-landscape": "true",
  });
  assert.deepEqual(attr.renderHTML({ landscape: false }), {});
  assert.deepEqual(attr.renderHTML({}), {});
});
