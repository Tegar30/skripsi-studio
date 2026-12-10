import assert from "node:assert/strict";
import {
  DIRECT_UPLOAD_LIMIT_BYTES,
  isOwnStoragePath,
  storagePathFileName,
} from "../src/lib/storage-path";

assert.equal(DIRECT_UPLOAD_LIMIT_BYTES, 4_000_000);
assert.equal(isOwnStoragePath("u1/extract/x-a.pdf", "u1"), true);
assert.equal(isOwnStoragePath("u2/extract/x-a.pdf", "u1"), false);
assert.equal(isOwnStoragePath("u1/../u2/a.pdf", "u1"), false);
assert.equal(isOwnStoragePath("", "u1"), false);
assert.equal(isOwnStoragePath("u1", "u1"), false);
assert.equal(
  storagePathFileName("123e4567-e89b-12d3-a456-426614174000-my-file.pdf"),
  "my-file.pdf"
);
assert.equal(storagePathFileName("u1/extract/plain.docx"), "plain.docx");
assert.equal(storagePathFileName(""), "file");
console.log("storage path tests ok");
